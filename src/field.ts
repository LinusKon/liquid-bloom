import {
  GLSL3, HalfFloatType, LinearFilter, NoBlending, RawShaderMaterial, UnsignedByteType, Vector2, Vector4,
  WebGLRenderTarget, type Texture, type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { FIELD_SPAN, type Contact } from './contact'
import type { Transfer } from './transfer'
import stamp from './glsl/stamp.glsl?raw'
import coat from './glsl/coat.glsl?raw'
import pressure from './glsl/field.glsl?raw'
import dye from './glsl/dye.glsl?raw'

const STEP = 1 / 60
const MAX_STEPS = 4
const SETTLE_TIME = 13
const MAX_MARKS = 16
const MAX_FANS = 4
const KIND = { paw: 0, wake: 1, pearl: 2, spray: 3 }
const stampArray = () => new Float32Array(4 * (MAX_MARKS + MAX_FANS))

export class LacquerField {
  // Shared with the visible and shadow geometry. The pulse is in the current
  // floating frame; only the feedback pass needs it relative to the texture.
  readonly pulse = new Vector4(0,0,0,0)
  readonly pulseInfo = new Vector2(2,0)
  readonly uniforms: {
    uField: { value: Texture }
    uDye: { value: Texture | null }
    uCoats: { value: Texture | null }
    uHasDye: { value: boolean }
    uFieldSpan: { value: number }
    uTexel: { value: number }
    uEncoded: { value: number }
    uFieldCenter: { value: Vector2 }
    uSkimPath: { value: Float32Array }
    uFollower: { value: Vector4 }
  }

  private readonly pass: FullScreenQuad
  private readonly tracer: FullScreenQuad
  private read: WebGLRenderTarget
  private write: WebGLRenderTarget
  private dyeRead: WebGLRenderTarget
  private dyeWrite: WebGLRenderTarget
  private dyeLife = 0
  private readonly marks = {
    uMark: { value: stampArray() },
    uAxis: { value: stampArray() },
    uMarkCount: { value: 0 },
    uMarkRange: { value: new Vector4() },
    uFanCount: { value: 0 },
  }
  private readonly film = {
    uTint: { value: stampArray() },
    uFlow: { value: null as Texture | null },
    uFlowLow: { value: null as Texture | null },
    uDyeLow: { value: null as Texture | null },
  }
  private remainder = 0
  private lifetime = 0
  private readonly center = new Vector2()
  private readonly previous = new Vector2()
  private readonly origin = new Vector2()
  private readonly walker = new Vector2()
  private following = false
  private readonly inputs = {
    uSurface: { value: null as Texture | null },
    uDynamics: { value: null as Texture | null },
    uSurfaceLow: { value: null as Texture | null },
    uDynamicsLow: { value: null as Texture | null },
    uTouch: { value: new Float32Array(12) },
    uMotion: { value: new Float32Array(9) },
    uSlide: { value: 0 },
    uBloom: { value: new Vector4() },
    uGrain: { value: new Vector2() },
    uDt: { value: 0 },
    uLag: { value: 0 },
    uReset: { value: false },
    uScroll: { value: new Vector2() },
  }

  constructor(private readonly renderer: WebGLRenderer, size: number) {
    const encoded = !renderer.extensions.has('EXT_color_buffer_float')
    // WebGL2 guarantees four draw buffers. Byte targets keep the rounding residuals
    // separately so a sub-byte velocity or dye decay cannot freeze a trail in place.
    const options = {
      type: encoded ? UnsignedByteType : HalfFloatType,
      count: encoded ? 4 : 2,
      minFilter: LinearFilter, magFilter: LinearFilter,
      depthBuffer: false, generateMipmaps: false,
    } as const
    this.read = new WebGLRenderTarget(size, size, options)
    this.write = new WebGLRenderTarget(size, size, options)
    // Resolve the pads and the tips of a vein at half the wave-cell spacing.
    // Targets are only backed by GPU storage on the first coloured contact.
    const filmOptions = { ...options, count: encoded ? 2 : 1 }
    this.dyeRead = new WebGLRenderTarget(2 * size, 2 * size, filmOptions)
    this.dyeWrite = new WebGLRenderTarget(2 * size, 2 * size, filmOptions)
    this.uniforms = {
      uField: { value: this.read.texture },
      uDye: { value: null }, uCoats: { value: null }, uHasDye: { value: false },
      uFieldSpan: { value: FIELD_SPAN }, uTexel: { value: 1 / size },
      uEncoded: { value: Number(encoded) }, uFieldCenter: { value: new Vector2() },
      uSkimPath: { value: new Float32Array(6 * 4) },
      uFollower: { value: new Vector4(0,0,0,0) },
    }
    const common = {
      ...this.marks, uFieldSpan: this.uniforms.uFieldSpan, uTexel: this.uniforms.uTexel,
      uScroll: this.inputs.uScroll, uLag: this.inputs.uLag, uDt: this.inputs.uDt,
    }
    const quad = {
      glslVersion: GLSL3,
      defines: { BYTE_FIELD: Number(encoded), MAX_MARKS, MAX_FANS },
      vertexShader: `in vec3 position;
        void main() { gl_Position = vec4(position, 1.0); }`,
      depthTest: false, depthWrite: false, blending: NoBlending,
    } as const
    this.pass = new FullScreenQuad(new RawShaderMaterial({
      ...quad, uniforms: { ...common, ...this.inputs }, fragmentShader: stamp + pressure,
    }))
    this.tracer = new FullScreenQuad(new RawShaderMaterial({
      ...quad, fragmentShader: stamp + coat + dye,
      uniforms: { ...common, ...this.film, uCoats: this.uniforms.uCoats,
        uDye: this.uniforms.uDye, uHasDye: this.uniforms.uHasDye },
    }))
    this.reset()
  }

  get dyeMaterial() { return this.tracer.material }

  contextLost() {
    this.read.dispose()
    this.write.dispose()
    this.dyeRead.dispose()
    this.dyeWrite.dispose()
  }

  reset(): void {
    this.pulse.set(0,0,0,0)
    this.pulseInfo.set(2,0)
    this.following = false
    this.uniforms.uFollower.value.set(0,0,0,0)
    this.uniforms.uSkimPath.value.fill(0)
    this.clearBed()
  }

  private clearFilm() {
    this.dyeLife = this.marks.uFanCount.value = 0
    if (!this.uniforms.uHasDye.value) return
    this.uniforms.uHasDye.value = false
    this.uniforms.uDye.value = this.film.uDyeLow.value = null
    // No tracer state survives the last wash. Don't retain two 1024²
    // targets until the next animal or pearl, possibly many valleys away.
    this.dyeRead.dispose()
    this.dyeWrite.dispose()
  }

  private clearBed(): void {
    this.remainder = this.lifetime = 0
    this.clearFilm()
    // Only the front buffer is sampled; the next draw overwrites every back texel.
    this.draw(0, true)
  }

  // Scroll only by whole texels. The previous field is sampled in its own
  // frame on the first fixed step after a move; no re-filtering on slow walks.
  follow(x: number, z: number, originX: number, originZ: number) {
    // Two delayed positions relative to the body. They follow the actual
    // bend in a path, not the direction the walker happens to face now.
    if (this.following) {
      const dx = this.walker.x-x, dz = this.walker.y-z
      const lag = this.uniforms.uFollower.value
      lag.x += dx; lag.y += dz
      lag.z += dx; lag.w += dz
    }
    this.walker.set(x,z)
    this.following = true
    const stride = FIELD_SPAN / 16
    this.center.set(Math.round(x/stride)*stride, Math.round(z/stride)*stride)
    // An empty texture represents flat paint anywhere. The buoyancy survey
    // needs its new footprint immediately, even before the first solver tick.
    if (!this.lifetime) this.previous.copy(this.center)
    // At 120 Hz this frame may sample the old texture without taking a step.
    const path = this.uniforms.uSkimPath.value
    if (path[3] && (originX !== this.origin.x || originZ !== this.origin.y)) {
      for (let i = 0; i < path.length; i += 4) {
        path[i] += this.origin.x - originX
        path[i + 2] += this.origin.y - originZ
      }
    }
    this.origin.set(originX,originZ)
    this.uniforms.uFieldCenter.value.subVectors(this.previous,this.origin)
    this.inputs.uScroll.value.subVectors(this.center,this.previous).multiplyScalar(1/FIELD_SPAN)
  }

  // A floor texture cannot tell a petal from the arch below it. Keep a short
  // 3D centreline in the floating frame, with one live head and five knots.
  private skim(dt: number, foot: Contact, strength: number) {
    const path = this.uniforms.uSkimPath.value
    if (!strength && !path[3]) return
    for (let i = 3; i < path.length; i += 4) path[i] = Math.max(0, path[i] - dt * .55)
    if (!strength) return

    const x = foot.x - this.origin.x, y = foot.y, z = foot.z - this.origin.y
    // Do not bridge a jump to a different level. In continuous contact advance
    // by distance, not by frame count, so high refresh rates keep the same wake.
    if (!path[3] || (x-path[0])**2 + (y-path[1])**2 + (z-path[2])**2 > 1.5**2) {
      path.fill(0)
    } else if (!path[7] || (path[0]-path[4])**2 + (path[1]-path[5])**2 + (path[2]-path[6])**2 >= .76**2) {
      path.copyWithin(4, 0, path.length - 4)
    }
    path[0] = x
    path[1] = y
    path[2] = z
    path[3] = Math.max(path[3], strength)
  }

  // The first slots are this display frame's hits. The tail contains only
  // growing fans, kept in field metres and rebased once before substepping.
  private contacts(paint: Transfer, ticks: number) {
    const marks = this.marks.uMark.value, axes = this.marks.uAxis.value, tint = this.film.uTint.value
    const range = this.marks.uMarkRange.value
    const elapsed = ticks * STEP
    const dx = this.previous.x - this.center.x, dz = this.previous.y - this.center.y
    let fans = 0
    for (let i = 0; i < this.marks.uFanCount.value; ++i) {
      const src = (MAX_MARKS + i) * 4
      const x = marks[src] + dx, z = marks[src + 1] + dz
      const age = marks[src + 3] + elapsed
      if (age > 2.45 || Math.max(Math.abs(x), Math.abs(z)) >= FIELD_SPAN / 2) continue
      const dst = (MAX_MARKS + fans++) * 4
      if (dst !== src) {
        axes.copyWithin(dst, src, src + 4)
        tint.copyWithin(dst, src, src + 4)
      }
      marks[dst] = x
      marks[dst + 1] = z
      marks[dst + 2] = marks[src + 2]
      marks[dst + 3] = age
    }
    this.dyeLife -= elapsed
    this.marks.uMarkCount.value = paint.count
    for (let i = 0; i < paint.count; ++i) {
      const m = paint.marks[i], j = 4 * i
      marks[j] = m.x - this.center.x
      marks[j + 1] = m.z - this.center.y
      marks[j + 2] = m.radius
      marks[j + 3] = m.impact
      const speed = Math.hypot(m.vx, m.vz)
      const phase = (2.31 * m.x - 3.75 * m.z) % (2 * Math.PI)
      axes[j] = speed > .02 ? m.vx / speed : Math.cos(phase)
      axes[j + 1] = speed > .02 ? m.vz / speed : Math.sin(phase)
      axes[j + 2] = Math.min(1, speed / 3)
      axes[j + 3] = KIND[m.kind]
      tint[j + 3] = m.amount
      if (!m.amount) continue
      this.dyeLife = SETTLE_TIME
      if (m.slot>=0) tint[j]=-1-m.slot
      else m.dye.toArray(tint, j)
      if (m.kind !== 'pearl' || m.radius < .45) continue
      // If every tip is still busy, retire the oldest feed, not its paint.
      if (fans === MAX_FANS) {
        const first = 4 * MAX_MARKS
        marks.copyWithin(first, first + 4)
        axes.copyWithin(first, first + 4)
        tint.copyWithin(first, first + 4)
        fans--
      }
      const dst = (MAX_MARKS + fans++) * 4
      marks.copyWithin(dst, j, j + 4)
      axes.copyWithin(dst, j, j + 4)
      tint.copyWithin(dst, j, j + 4)
      axes[dst + 2] = phase
      marks[dst + 3] = 0
    }
    this.marks.uFanCount.value = fans
    if (this.dyeLife <= 0) this.clearFilm()

    // Reject the whole list with four comparisons across empty water.
    range.set(FIELD_SPAN, FIELD_SPAN, -FIELD_SPAN, -FIELD_SPAN)
    for (let i = -fans; i < paint.count; ++i) {
      const j = 4 * (i < 0 ? MAX_MARKS - 1 - i : i)
      const x = marks[j], z = marks[j + 1], r = 2.5 * marks[j + 2]
      range.x = Math.min(range.x, x - r)
      range.y = Math.min(range.y, z - r)
      range.z = Math.max(range.z, x + r)
      range.w = Math.max(range.w, z + r)
    }
  }

  update(dt: number, foot: Contact, brush: Contact, drip: Contact, slide: number, elevatedSlide: number, paint: Transfer): void {
    const lag = this.uniforms.uFollower.value
    const fast = Math.exp(-7.4*dt), slow = Math.exp(-3.45*dt)
    lag.set(lag.x*fast,lag.y*fast,lag.z*slow,lag.w*slow)
    this.skim(dt, foot, elevatedSlide)
    const impact = foot.impact + brush.impact + drip.impact + paint.count
    if (impact + foot.pressure + brush.pressure + drip.pressure > 0) {
      this.lifetime = SETTLE_TIME
    } else if (this.lifetime === 0) return

    this.remainder += Math.min(dt, MAX_STEPS * STEP)
    const steps = Math.floor((this.remainder + 1e-9) / STEP)
    this.remainder -= steps * STEP
    if (!steps && !impact) return
    this.lifetime -= steps * STEP
    if (this.lifetime <= 0) {
      this.clearBed()
      return
    }
    this.inputs.uSlide.value = slide
    const { center, origin, pulse, pulseInfo } = this
    this.inputs.uBloom.value.set(pulse.x + (origin.x-center.x), pulse.z + (origin.y-center.y),
      pulse.w*pulseInfo.y, pulseInfo.x)
    // Phase-reduced in double precision so the shoulders of a slide stay
    // irregular but stationary through a field scroll or an origin change.
    const tau = 2*Math.PI
    this.inputs.uGrain.value.set((2.3*center.x+1.71*center.y)%tau,(3.2*center.y-1.54*center.x)%tau)
    this.bind(0, foot)
    this.bind(1, brush)
    this.bind(2, drip)
    this.contacts(paint, steps)
    // At high refresh rates stamp a hit immediately without advancing the clock.
    this.draw(steps, false)
  }

  private bind(index: number, c: Contact): void {
    const touch = this.inputs.uTouch.value
    const motion = this.inputs.uMotion.value
    const i = index * 4, j = index * 3
    touch[i] = c.x - this.center.x
    touch[i + 1] = c.z - this.center.y
    touch[i + 2] = c.radius
    touch[i + 3] = c.pressure
    motion[j] = c.vx
    motion[j + 1] = c.vz
    motion[j + 2] = c.impact
  }

  private draw(steps: number, reset: boolean): void {
    const { renderer, inputs } = this
    const target = renderer.getRenderTarget()
    const face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel()
    const autoClear = renderer.autoClear, xr = renderer.xr.enabled
    renderer.autoClear = renderer.xr.enabled = false
    inputs.uReset.value = reset
    inputs.uDt.value = steps ? STEP : 0
    try {
      for (let i = Math.max(1, steps) - 1; i >= 0; i--) {
        inputs.uLag.value = i * STEP
        const textures = this.read.textures
        inputs.uSurface.value = reset ? null : textures[0]
        inputs.uDynamics.value = reset ? null : textures[1]
        if (this.uniforms.uEncoded.value) {
          inputs.uSurfaceLow.value = reset ? null : textures[2]
          inputs.uDynamicsLow.value = reset ? null : textures[3]
        }
        renderer.setRenderTarget(this.write)
        this.pass.render(renderer)
        // Use the new velocity and the old tracer. Even a zero-duration
        // impulse scrolls both windows together and deposits exactly once.
        if (this.dyeLife > 0 && (this.uniforms.uHasDye.value || i === 0)) {
          this.film.uFlow.value = this.write.textures[1]
          if (this.uniforms.uEncoded.value) this.film.uFlowLow.value = this.write.textures[3]
          renderer.setRenderTarget(this.dyeWrite)
          this.tracer.render(renderer)
          const prior = this.dyeRead
          this.dyeRead = this.dyeWrite
          this.dyeWrite = prior
          this.uniforms.uHasDye.value = true
          this.uniforms.uDye.value = this.dyeRead.texture
          if (this.uniforms.uEncoded.value) this.film.uDyeLow.value = this.dyeRead.textures[1]
        }
        inputs.uScroll.value.set(0,0)
        const previous = this.read
        this.read = this.write
        this.write = previous
        this.uniforms.uField.value = this.read.texture
      }
      this.previous.copy(this.center)
      this.uniforms.uFieldCenter.value.subVectors(this.previous,this.origin)
    } finally {
      renderer.setRenderTarget(target, face, mip)
      renderer.autoClear = autoClear
      renderer.xr.enabled = xr
    }
  }
}
