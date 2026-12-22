import { Vector3, Vector4, type BufferGeometry } from 'three'

const MAX_WAVES = 3
const MAX_ANCHORS_PER_GEOM = 48
const WAVE_TAIL = 1.35
const ANCHOR_COOLDOWN = 0.65
const MIN_REPLY_GAP = 0.095
const MERGE_DIST_SQ = 0.45 * 0.45
const MERGE_AGE = 0.14

// Higher numbers win during spatial coalescing of overlapping organs.
const PRIORITY_STRING = 5
const PRIORITY_PETAL = 4
const PRIORITY_SHOOT = 3
const PRIORITY_NECTAR = 2
const PRIORITY_STEM = 1

type Anchor = {
  geometry: BufferGeometry
  cellX: number
  cellZ: number
  vertex: number
  kind: number // signed rounded ink.x: 1, -1, 2, 3, 7
  degree: number // integer 0..3 matching Rhodes voicing
  lastNoteTime: number
}

type RawOrgan = {
  vertex: number
  kind: number
  priority: number
  sector: number
  scale: number
  phase: number
  x: number
  y: number
  z: number
}

type Reply = { anchor: Anchor; lag: number; level: number }
type Choir = { x: number; z: number; voices?: Anchor[] }

class Wave {
  readonly at = new Vector3()
  readonly replies: Reply[] = []
  nextNote = 0
  age = 0
  maxAge = 0
  force = 0
  maxRadius = 0
  speed = 0

  get active() { return this.age < this.maxAge }

  excite(force: number) {
    this.force = force
    this.maxRadius = 6.5 + 6 * force
    this.speed = 4.6 + 1.4 * force
    this.maxAge = this.maxRadius / this.speed + WAVE_TAIL
  }
}

type Candidate = {
  anchor: Anchor
  x: number
  y: number
  z: number
  d2: number
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function priorityOf(kind: number): number {
  if (kind === 7) return PRIORITY_STRING
  if (kind === 1) return PRIORITY_PETAL
  if (kind === -1) return PRIORITY_SHOOT
  if (kind === 3) return PRIORITY_NECTAR
  return PRIORITY_STEM
}

function coalesceRadius(kind: number, scale: number): number {
  if (kind === 7) return 0.38
  if (kind === 1) return Math.max(1.15, Math.min(2.1, 1.45 * Math.min(scale, 1.1)))
  if (kind === -1) return 1.05
  if (kind === 3) return 0.95
  return 1.85
}

function targetU(kind: number): number {
  if (kind === 1) return 0.32
  if (kind === -1) return 0.45
  return 0.5
}

function degreeFromInk(kind: number, phase: number, sector: number): number {
  if (kind === 1 || kind === -1) {
    const s = Math.round(sector)
    if (s >= 0 && s <= 3) return s
  }
  return Math.floor(Math.abs(phase) * 1.7 + Math.abs(sector)) % 4
}

// A patch has a fixed ink tuple. UV.x runs from the foot to the lip and then
// restarts at zero. Keep an index, not a frozen point, so a pulled organ moves.
function voices(geometry: BufferGeometry, x: number, z: number): Anchor[] {
  const pos = geometry.getAttribute('position'), ink = geometry.getAttribute('ink'), uv = geometry.getAttribute('uv')
  const raw: RawOrgan[] = []
  for (let i = 0; i < pos.count;) {
    const first = i, material = ink.getX(i)
    const kind = material===-11 || material===-12 ? -1 : material
    // Only look at patch boundaries when skipping a large arch.
    i++
    while (i < pos.count && uv.getX(i) >= uv.getX(i-1)) i++
    if (kind!==1 && kind!==-1 && kind!==2 && kind!==3 && kind!==7) continue
    const phase = ink.getY(first), scale = ink.getZ(first), sector = ink.getW(first)
    const goal = kind === 7 ? .81 : targetU(kind)
    let vertex = first, best = Infinity
    for (let j = first; j < i; j++) {
      const score = Math.abs(uv.getX(j)-goal) + (kind === 1 ? .35*Math.abs(uv.getY(j)-.5) : 0)
      if (score < best) { best = score; vertex = j }
    }
    raw.push({vertex,kind,priority:priorityOf(kind),sector,scale,phase,
      x:pos.getX(vertex), y:pos.getY(vertex), z:pos.getZ(vertex)})
  }
  // Priority order keeps traversable liquid strings and flower heads over stems.
  raw.sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority
    if (a.kind === 7) return a.x - b.x || a.z - b.z
    return b.scale - a.scale
  })

  const kept: RawOrgan[] = []
  const localAnchors: Anchor[] = []
  let stringIndex = 0

  for (let i = 0; i < raw.length && localAnchors.length < MAX_ANCHORS_PER_GEOM; i++) {
    const cand = raw[i]
    let blocked = false
    const ownRadius = coalesceRadius(cand.kind, cand.scale)

    for (let j = 0; j < kept.length; j++) {
      const prev = kept[j]
      const dx = cand.x - prev.x
      const dy = cand.y - prev.y
      const dz = cand.z - prev.z
      const d2 = dx * dx + dy * dy + dz * dz
      let r = prev.kind === cand.kind ? ownRadius : Math.min(ownRadius, coalesceRadius(prev.kind, prev.scale))
      if (cand.kind === 3 && prev.kind === 1) r = 0.85
      if (cand.kind === 7 && prev.kind !== 7) r = 0.35
      if (cand.kind === 2 && prev.kind !== 2) r = 1.65
      if (d2 < r * r) {
        blocked = true
        break
      }
    }
    if (blocked) continue

    kept.push(cand)
    const degree = cand.kind === 7 ? (stringIndex++ & 3) : degreeFromInk(cand.kind, cand.phase, cand.sector)
    const anchor: Anchor = {
      geometry,
      cellX: x,
      cellZ: z,
      vertex: cand.vertex,
      kind: cand.kind,
      degree,
      lastNoteTime: -10,
    }
    localAnchors.push(anchor)
  }

  return localAnchors
}


// The same age and distance drive both the note and the shader. There are
// never more than three moving fronts; each owns up to five pending notes.
export class Resonance {
  readonly uniforms = {
    uResCount: { value: 0 },
    uResBounds: { value: new Vector4() },
    uResWave: { value: Array.from({length:MAX_WAVES},()=>new Vector4()) },
    uResParams: { value: Array.from({length:MAX_WAVES},()=>new Vector3()) },
    uResMotion: { value: 1 },
    uPluck: { value: new Vector4(0, 2, 0, 0) },
  }
  private readonly attached = new Map<BufferGeometry, Choir>()
  private readonly waves = Array.from({length:MAX_WAVES},()=>new Wave())
  private readonly local = new Vector3()
  private readonly point = new Vector3()
  private readonly lo = new Vector3()
  private readonly hi = new Vector3()
  private clock = 0
  private brushing?: Anchor
  private readonly previous = new Vector3(Infinity,Infinity,Infinity)

  attach(geometry: BufferGeometry, x: number, z: number) {
    this.attached.set(geometry,{x,z})
  }

  detach(geometry: BufferGeometry) {
    this.attached.delete(geometry)
    if (this.brushing?.geometry===geometry) this.brushing=undefined
    for (const {replies} of this.waves) {
      for (let i=replies.length-1;i>=0;i--) if (replies[i].anchor.geometry===geometry) replies.splice(i,1)
    }
  }

  reset() {
    for (const w of this.waves) { w.replies.length=0; w.maxAge=0 }
    for (const group of this.attached.values()) if (group.voices) {
      for (const a of group.voices) a.lastNoteTime=-10
    }
    this.uniforms.uResCount.value=0
    this.uniforms.uPluck.value.y=2
    this.brushing=undefined
    this.previous.setScalar(Infinity)
  }

  strike(at: Vector3, force: number) {
    let slot=this.waves[0]
    for (const w of this.waves) {
      if (w.active && w.age<=MERGE_AGE && at.distanceToSquared(w.at)<MERGE_DIST_SQ) {
        if (force>w.force) {
          w.excite(force)
          w.replies.length=0
          this.scheduleReplies(w)
        }
        return
      }
      if (!w.active || (slot.active && w.age>slot.age)) slot=w
    }
    slot.at.copy(at)
    slot.age=0
    slot.nextNote=0
    slot.replies.length=0
    slot.excite(force)
    this.scheduleReplies(slot)
  }

  private read(a: Anchor) {
    const p=this.point.fromBufferAttribute(a.geometry.getAttribute('position'),a.vertex)
    p.x+=a.cellX; p.z+=a.cellZ
    return p
  }

  private scheduleReplies(wave: Wave) {
    const candidates: Candidate[] = []
    const r2=wave.maxRadius**2
    // Discover a mesh's voices lazily, only when a wave can reach it. A
    // global first-come cap would leave newly streamed gardens silent.
    for (const [geometry,group] of this.attached) {
      const at=this.local.copy(wave.at)
      at.x-=group.x; at.z-=group.z
      if (geometry.boundingBox!.distanceToPoint(at)>wave.maxRadius) continue
      group.voices ??= voices(geometry,group.x,group.z)
      for (const anchor of group.voices) {
        if (this.clock-anchor.lastNoteTime<ANCHOR_COOLDOWN || this.isReplyPending(anchor)) continue
        const p=this.read(anchor), d2=p.distanceToSquared(wave.at)
        if (d2>=r2) continue
        candidates.push({anchor,x:p.x,y:p.y,z:p.z,d2})
      }
    }
    candidates.sort((a,b)=>a.d2-b.d2 || priorityOf(b.anchor.kind)-priorityOf(a.anchor.kind))
    const limit = wave.force < 0.25 ? 3 : wave.force < 0.65 ? 4 : 5
    const picked: Candidate[] = []

    for (let i = 0; i < candidates.length && picked.length < limit; i++) {
      const cand = candidates[i]
      let tooClose = false
      for (let j = 0; j < picked.length; j++) {
        const other = picked[j]
        const dx = cand.x - other.x
        const dy = cand.y - other.y
        const dz = cand.z - other.z
        const minGap = cand.anchor.kind === 7 && other.anchor.kind === 7 ? 0.38 : 1.05
        if (dx * dx + dy * dy + dz * dz < minGap * minGap) {
          tooClose = true
          break
        }
      }
      if (tooClose) continue
      picked.push(cand)
    }

    for (let i = 0; i < picked.length; i++) {
      const item = picked[i]
      const lag = item.anchor.kind === 1 ? .035 : item.anchor.kind === 7 ? .01 : .025
      const voiceGain =
        item.anchor.kind === 7 ? 0.94 :
        item.anchor.kind === 1 ? 0.86 :
        item.anchor.kind === 3 ? 0.72 :
        item.anchor.kind === -1 ? 0.64 :
        0.55
      const taper = 1 - i * 0.09
      const level = (.22 + .68 * wave.force) * voiceGain * taper
      wave.replies.push({anchor:item.anchor,lag,level})
    }
  }

  // The deck is also a keyboard. Contact at the bottom of a string plays
  // once, even if the player stops there. A return pass can play it again.
  private pluck(feet: Vector3, yaw: number, quiet: boolean, note: (degree: number, level: number, pan: number)=>void) {
    const travel=this.previous.distanceToSquared(feet)
    if (travel<.0025) return
    this.previous.copy(feet)
    if (!Number.isFinite(travel)) return
    let nearest: Anchor | undefined
    let radius2=2.64*2.64
    for (const [geometry,group] of this.attached) {
      const hand=this.local.copy(feet)
      hand.x-=group.x; hand.z-=group.z; hand.y+=1.46
      const box=geometry.boundingBox!
      if (box.distanceToPoint(hand)>2.64) continue
      group.voices ??= voices(geometry,group.x,group.z)
      for (const a of group.voices) {
        if (a.kind!==7) continue
        const d=this.point.fromBufferAttribute(geometry.getAttribute('position'),a.vertex).sub(hand)
        const r=d.x*d.x+d.z*d.z+.45*d.y*d.y
        if (r<radius2) { radius2=r; nearest=a }
      }
    }
    if (nearest===this.brushing) return
    this.brushing=nearest
    const pluck=this.uniforms.uPluck.value
    if (!nearest || pluck.y<.097 || this.clock-nearest.lastNoteTime<.48 || this.isReplyPending(nearest)) return
    nearest.lastNoteTime=this.clock
    const ink=nearest.geometry.getAttribute('ink')
    const d=this.read(nearest).sub(feet)
    const pan=(d.x*Math.cos(yaw)+d.z*Math.sin(yaw))/Math.max(.9,Math.hypot(d.x,d.z))
    const gain=.92-.4*radius2/(2.64*2.64)
    pluck.set(ink.getY(nearest.vertex),0,gain,pan)
    note(nearest.degree,gain*(quiet ? .68 : 1),pan)
  }

  private isReplyPending(anchor: Anchor) {
    for (const {replies} of this.waves) for (const r of replies) if (r.anchor===anchor) return true
    return false
  }

  update(dt: number, origin: Vector3, feet: Vector3, yaw: number, quiet: boolean,
    note: (degree: number, level: number, pan: number)=>void) {
    this.clock+=dt
    this.uniforms.uPluck.value.y+=dt
    this.pluck(feet,yaw,quiet,note)
    const {uResCount,uResBounds,uResMotion,uResWave,uResParams}=this.uniforms
    uResMotion.value=Number(!quiet)
    this.lo.setScalar(Infinity); this.hi.setScalar(-Infinity)
    let count=0
    for (const w of this.waves) {
      if (!w.active) continue
      w.age+=dt
      if (!w.active) {
        w.replies.length=0
        continue
      }
      uResWave.value[count].set(w.at.x-origin.x,w.at.y-origin.y,w.at.z-origin.z,w.age)
      uResParams.value[count++].set(w.force,w.maxRadius,w.speed)
      const live=Math.min(w.maxRadius,w.age*w.speed+.35)
      this.lo.min(this.local.copy(w.at).addScalar(-live))
      this.hi.max(this.local.copy(w.at).addScalar(live))
      if (w.age<w.nextNote) continue
      // A pull while the wave travels may change the order, delay or
      // move a petal out of reach. Only inspect the pending voices.
      for (let i=0;i<w.replies.length;i++) {
        const r=w.replies[i], p=this.read(r.anchor)
        const d=p.distanceTo(w.at)
        if (d>=w.maxRadius || w.age<d/w.speed+r.lag) continue
        w.replies.splice(i,1)
        const reach=1-clamp((d/w.maxRadius-.35)/.65,0,1)
        const {x:dx,y:dy,z:dz}=p.sub(feet)
        const distXZ = Math.hypot(dx, dz)
        const dist3D = Math.hypot(dx, dy, dz)
        const pan = (dx*Math.cos(yaw)+dz*Math.sin(yaw))/Math.max(.25,distXZ)
        const listenerFalloff = 1/(1 + Math.max(0,dist3D-3)*.14)
        const level = r.level*reach*listenerFalloff*(quiet ? .72 : 1)
        if (level>.025) {
          r.anchor.lastNoteTime=this.clock
          w.nextNote=w.age+MIN_REPLY_GAP
          note(r.anchor.degree,level,pan)
        }
        break
      }
    }
    uResCount.value=count
    if (!count) return
    const center=this.local.lerpVectors(this.lo,this.hi,.5)
    let radius=0
    for (const w of this.waves) if (w.active) {
      const live=Math.min(w.maxRadius,w.age*w.speed+.35)
      radius=Math.max(radius,center.distanceTo(w.at)+live)
    }
    center.sub(origin)
    uResBounds.value.set(center.x,center.y,center.z,radius*radius)
  }
}
