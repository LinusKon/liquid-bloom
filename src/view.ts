import {
  BackSide, BoxGeometry, DataArrayTexture, DataTexture, DepthTexture, DoubleSide, FramebufferTexture, HalfFloatType, Line, LinearFilter,
  LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Points, Scene, ShaderMaterial,
  UnsignedByteType, Vector2, Vector3, Vector4, WebGLRenderTarget, WebGLRenderer, type Texture,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { havenMaterial } from './afterglow'
import type { Visit } from './collection'
import { Detail } from './detail'
import { bankFragment, bankVertex, Distance, recede } from './distance'
import { Drops, pollen } from './drops'
import { LacquerField } from './field'
import { Garden, growingSeason } from './garden'
import { bath, Immersion, opalMaterial } from './grotto'
import { Journal } from './journal'
import { Lenses } from './lenses'
import type { Settings } from './menu'
import { Marbler } from './marbler'
import { Parch } from './parch'
import { pigmentMaps } from './pigments'
import { sanctuaryMaterial } from './sanctuary'
import { type Biome, influence } from './habitat'
import { CELL } from './space'
import { World } from './world'
import { Springs } from './springs'
import { sculptVertex, Sunlight } from './sunlight'
import { Walk } from './walk'
import ink from './glsl/ink.glsl?raw'
import light from './glsl/light.glsl?raw'
import skyShader from './glsl/sky.glsl?raw'
import sculptFragment from './glsl/sculpt.frag.glsl?raw'
import woodDye from './glsl/woodland.glsl?raw'
import soilDye from './glsl/soil.glsl?raw'
import groundVertex from './glsl/ground.vert.glsl?raw'
import groundFragment from './glsl/ground.frag.glsl?raw'
import finish from './glsl/finish.glsl?raw'
import bloom from './glsl/sunbeams.glsl?raw'

const lighting = ink+light
const passVertex = `varying vec2 vUv;
void main() { vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`

export class Cove {
  readonly walk: Walk
  readonly springs: Springs
  readonly garden: Garden
  private readonly renderer: WebGLRenderer
  private readonly scene = new Scene()
  private readonly parch: Parch
  private readonly latent: Mesh
  private readonly maps: (DataTexture | DataArrayTexture)[]=[]
  private readonly mirrored = new PerspectiveCamera()
  private readonly marbler: Marbler
  private readonly phase = new Vector4()
  private readonly weather = new Vector3()
  private readonly dusk = new Vector3()
  // Cloud, skylight, reflection and ground fog share the same weather.
  private addSky(kind: Biome | undefined, amount: number) {
    const d=this.dusk
    switch (kind) {
      case 'bells': case 'crystal': d.x+=amount; break
      case 'drift': d.x+=.57*amount; d.y+=.18*amount; break
      case 'pearl': d.y+=amount; break
      case 'citrine': d.y+=.66*amount; break
      case 'lantern': d.z+=.82*amount; break
      case 'nocturne': d.z+=amount; break
      case 'grotto': d.x+=.34*amount; d.z+=.64*amount; break
    }
  }
  private readonly lamps = new Vector2()
  private readonly region = new Vector2()
  private readonly level = {value:0}
  private readonly cut = {value:0}
  private readonly leftFoot = new Vector3()
  private readonly rightFoot = new Vector3()
  private readonly sunlight: Sunlight
  private readonly distance: Distance
  private readonly drops: Drops
  private readonly lenses: Lenses
  private readonly immersion: Immersion
  private mode: Settings['quality'] = 'auto'
  private readonly sceneMap: WebGLRenderTarget
  private readonly reflection: WebGLRenderTarget
  private readonly surroundings: {value:Texture | null} = {value:null}
  private readonly through = new FramebufferTexture(1,1)
  private readonly glass: {value:Texture | null} = {value:null}
  private lastGlass=0
  private glassReady = false
  private reflectionAge = 0
  private readonly light = {value:false}
  private readonly bright: WebGLRenderTarget
  private readonly glow: WebGLRenderTarget
  private readonly extract: FullScreenQuad
  private readonly vertical: FullScreenQuad
  private readonly output: FullScreenQuad
  private readonly clock = { value: 0 }
  private readonly height = { value: 1 }
  private readonly mirror = { value: 0 }
  private readonly pixel = new Vector2()
  private readonly shutter = {value:0}
  private readonly studio = {value:false}
  private readonly reprojection = new Matrix4()
  private readonly previousView = new Matrix4()
  private readonly reflectedView = new Matrix4()
  private shadowAge=0
  private readonly previousOrigin = new Vector3()
  private readonly detail = new Detail()
  private hasView = false
  private primed = false
  private readonly mistDrift = new Vector2()
  private readonly horizontalStride = new Vector2()
  private readonly verticalStride = new Vector2()
  private readonly mobile = matchMedia('(pointer:coarse)').matches
  private readonly software: boolean
  private scale = 1
  private samples = 0
  private missed = 0
  private cooldown = 90

  constructor(canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    const renderer = this.renderer = new WebGLRenderer({canvas,context,alpha:false,antialias:false})
    // A CPU rasterizer can take seconds per frame. Start within its budget
    // rather than queuing dozens of full-resolution frames before Auto reacts.
    const debug=context.getExtension('WEBGL_debug_renderer_info')
    this.software=!!debug && /SwiftShader|llvmpipe|softpipe|Microsoft Basic Render Driver/i.test(
      context.getParameter(debug.UNMASKED_RENDERER_WEBGL))
    const field = new LacquerField(renderer,this.software ? 160 : this.mobile ? 352 : 512)
    const journal = new Journal()
    const hdr = renderer.extensions.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType
    this.reflection = new WebGLRenderTarget(1,1,{
      type:hdr, minFilter:LinearMipmapLinearFilter, generateMipmaps:true,
    })
    this.through.type = hdr
    this.through.minFilter = this.through.magFilter = LinearFilter
    this.sceneMap = new WebGLRenderTarget(1,1,{type:hdr,depthTexture:new DepthTexture(1,1)})
    this.bright = new WebGLRenderTarget(1,1,{type:hdr,depthBuffer:false})
    this.glow = new WebGLRenderTarget(1,1,{type:hdr,depthBuffer:false})
    const lacquer = new ShaderMaterial({
      side:DoubleSide,vertexShader:recede(sculptVertex),fragmentShader:lighting+woodDye+sculptFragment,
    })
    const sheet = new ShaderMaterial({
      side:DoubleSide,vertexShader:ink+bankVertex(groundVertex),fragmentShader:lighting+soilDye+bankFragment(groundFragment),
    })
    const resolve: Mesh['onBeforeRender'] = (_r,_,camera)=>{
      if (camera===this.walk.camera) this.captureGlass()
    }
    const opal=opalMaterial(lacquer), mineral=sanctuaryMaterial(lacquer), evening=havenMaterial(lacquer)
    const center=new Vector3(), cove=this
    const prism: Mesh['onBeforeRender'] = function(this: Mesh,_r,_,camera,geometry,material) {
      if (cove.glassReady || camera!==cove.walk.camera || material!==mineral) return
      const sphere=geometry.boundingSphere!
      center.copy(sphere.center).applyMatrix4(this.matrixWorld)
      if (center.distanceToSquared(camera.position)>(sphere.radius+40)**2) return
      cove.captureGlass()
      cove.glassReady=true
    }
    const world = new World(this.scene,journal,lacquer,sheet,resolve,opal,mineral,evening,prism)
    const walk = this.walk = new Walk(canvas,field,world,journal)
    const animation = {
      ...world.resonance.uniforms,
      uTime:this.clock, uGate:{value:walk.gate}, uPetals:{value:walk.petals}, uTouchWorld:{value:walk.touchWorld},
      uSplit:walk.split, uWalker:{value:walk.local}, uOrigin:{value:world.origin},
      uPhase:{value:this.phase}, uClimate:{value:this.region}, uNib:{value:walk.studio.nib},
      uWeather:{value:this.weather}, uLevel:this.level, uEye:{value:walk.camera.position}, uCut:this.cut,
      uLeftFoot:{value:this.leftFoot}, uRightFoot:{value:this.rightFoot}, uImprint:{value:walk.imprint},
      uDrive:{value:walk.drive}, uSkimPath:field.uniforms.uSkimPath,
      uFlight:{value:walk.flight}, uPulse:{value:field.pulse}, uPulseInfo:{value:field.pulseInfo},
      uFollower:field.uniforms.uFollower, uSeed:{value:new Vector2(journal.seed & 65535,journal.seed >>> 16)},
      uCoast:{value:-CELL*journal.land.end}, uDusk:{value:this.dusk}, uLamps:{value:this.lamps},
    }
    this.sunlight = new Sunlight(this.software ? 512 : this.mobile ? 1024 : 2048,animation)
    const pigments=pigmentMaps(), parch=this.parch=new Parch({...animation,...pigments})
    const uniforms = {
      ...animation, ...pigments, ...field.uniforms, ...this.sunlight.uniforms, ...growingSeason(), ...parch.uniforms,
      ...walk.motion.gifts.uniforms,
      uBanks:{value:world.currents.banks},
      uHeight:this.height, uMirror:this.mirror, uReflection:this.surroundings, uReflectedView:{value:this.reflectedView},
      uThrough:this.glass, uPixel:{value:this.pixel},
    }
    const sky = new Mesh(new BoxGeometry(2,2,2),new ShaderMaterial({
      uniforms, side:BackSide, depthWrite:false,
      vertexShader:`varying vec3 vRay;
        void main() {
          vRay=position;
          gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
        }`,
      fragmentShader:lighting+skyShader,
    }))
    sky.frustumCulled = false
    sky.renderOrder = 3
    this.distance = new Distance(journal.land,uniforms,lighting)
    lacquer.uniforms = sheet.uniforms = opal.uniforms = mineral.uniforms = evening.uniforms = uniforms
    this.immersion=new Immersion(this.scene,uniforms,lighting,resolve)
    walk.paint.bind(uniforms,lighting+soilDye+groundFragment)
    this.springs = new Springs(this.scene,uniforms,lighting,walk,lacquer,parch)
    // Compile the *same* position/normal variants used by late coasts and
    // pools, and the raw dye program. No extra draw or early dye allocation.
    this.latent=new Mesh(sky.geometry,[opal,mineral,evening,...this.springs.latentMaterials,field.dyeMaterial])
    this.marbler = new Marbler(uniforms,lighting)
    this.drops = new Drops(uniforms,lighting,world.origin)
    this.lenses = new Lenses(this.through,this.pixel,journal.seed)
    this.lenses.mesh.onBeforeRender = resolve
    this.scene.add(this.lenses.mesh)
    const motes = pollen(uniforms)
    motes.frustumCulled = false
    this.scene.add(sky,this.distance.mesh,this.marbler.root,this.drops.mesh,motes,walk.studio.edge)
    this.garden=new Garden(this.scene,uniforms,lighting,walk,this.springs,visit=>this.travel(visit))
    this.scene.onBeforeRender=(_,scene,camera)=>{
      this.detail.crop(world,walk.local,camera,scene.overrideMaterial!==null,camera===this.mirrored ? this.level.value : -Infinity)
    }
    this.scene.onAfterRender=()=>this.detail.uncrop()
    for (const {value} of Object.values(uniforms)) {
      if (value instanceof DataTexture || value instanceof DataArrayTexture) this.maps.push(value)
    }

    const blur = (source: WebGLRenderTarget, stride: Vector2, extract: boolean) => new FullScreenQuad(new ShaderMaterial({
      uniforms:{
        ...this.sunlight.uniforms, uWorld:{value:walk.camera.matrixWorld}, uInverseProjection:{value:walk.camera.projectionMatrixInverse},
        uDepth:{value:this.sceneMap.depthTexture}, uSource:{value:source.texture}, uStride:{value:stride},
        uNoise:uniforms.uNoise, uMistDrift:{value:this.mistDrift},
        uStudio:this.studio, uLight:this.light,
      },
      defines:extract ? {EXTRACT:1} : {},
      vertexShader:passVertex,fragmentShader:bloom,depthTest:false,depthWrite:false,
    }))
    this.extract = blur(this.sceneMap,this.horizontalStride,true)
    this.vertical = blur(this.bright,this.verticalStride,false)
    this.output = new FullScreenQuad(new ShaderMaterial({
      uniforms: {
        uScene:{value:this.sceneMap.texture}, uGlow:{value:this.glow.texture}, uPixel:{value:this.pixel},
        uDepth:{value:this.sceneMap.depthTexture}, uPrevious:{value:this.reprojection}, uShutter:this.shutter,
        uBath:lacquer.uniforms.uBath, uTime:this.clock, uStudio:this.studio, uLight:this.light, uDusk:{value:this.dusk},
        uWorld:{value:walk.camera.matrixWorld}, uInverseProjection:{value:walk.camera.projectionMatrixInverse},
      },
      vertexShader:passVertex,fragmentShader:bath+finish,depthTest:false,depthWrite:false,
    }))
    this.resize()
  }

  travel(visit?: Visit) {
    this.walk.relocate(visit)
    this.springs.reset()
    this.garden.reset(visit !== undefined)
    this.drops.reset()
    this.lenses.reset()
    this.hasView=false
  }

  // Only visible pearls, threads, prisms and the bath read this copy.
  // Binding it to ordinary lacquer would allocate it even in a dry grove.
  private captureGlass() {
    this.renderer.copyFramebufferToTexture(this.through)
    this.glass.value=this.through
    this.lastGlass=this.clock.value
  }

  private releaseGlass() {
    this.glass.value=null
    this.through.dispose()
  }

  // None of these targets carries simulation state. Rebuild both secondary
  // views when the tab returns, without erasing dye, waves or the terrain.
  releaseViews() {
    this.hasView=false
    this.sunlight.release()
    this.sceneMap.dispose()
    this.reflection.dispose()
    this.bright.dispose()
    this.glow.dispose()
    this.releaseGlass()
  }

  // Detach Three's disposal callbacks while they still refer to the lost
  // context. Resizing, growing a flower batch or streaming out a cell after
  // restoration must not delete an old handle through the new context.
  contextLost() {
    this.primed=false
    this.releaseViews()
    this.walk.paint.contextLost()
    this.garden.wildlife.clearCoats()
    this.walk.field.contextLost()
    for (const texture of this.maps) texture.dispose()
    this.output.dispose() // The fullscreen quads share one triangle.
    this.parch.contextLost()
    this.scene.traverse(object=>{
      if (object instanceof Mesh || object instanceof Points || object instanceof Line) object.geometry.dispose()
    })
  }

  quality(mode: Settings['quality']) {
    if (mode===this.mode) return false
    this.mode=mode
    this.scale=mode==='light' ? .72 : 1
    this.resize()
    return true
  }

  resize() {
    const w = innerWidth, h = innerHeight
    const limit = (this.software ? 96_000 : this.mobile ? 1_180_000 : 2_550_000) * (this.mode==='fine' ? 1.45 : 1)
    const dpi = Math.min(Math.max(devicePixelRatio,1.25),1.9,Math.sqrt(limit/(w*h))) * this.scale
    const width = Math.max(2,Math.round(w*dpi)), height = Math.max(2,Math.round(h*dpi))
    const factor = this.mode==='light' || this.software ? .33 : this.mode==='fine' ? .72 : this.mobile ? .4 : .55
    const mirrorWidth=Math.ceil(width*factor), mirrorHeight=Math.ceil(height*factor)
    const resize=width!==this.sceneMap.width || height!==this.sceneMap.height
    const light=this.software || this.mode==='light' || this.scale<.86
    if (!resize && this.primed && mirrorWidth===this.reflection.width && mirrorHeight===this.reflection.height &&
        this.walk.camera.aspect===w/h && this.light.value===light) return false
    if (resize) this.renderer.setSize(width,height,false)
    this.walk.resize(w,h)
    this.hasView = false
    this.sceneMap.setSize(width,height)
    if (width!==this.through.image.width || height!==this.through.image.height) {
      this.releaseGlass()
      this.through.image.width = width
      this.through.image.height = height
      this.through.needsUpdate = true
    }
    this.reflection.setSize(mirrorWidth,mirrorHeight)
    this.bright.setSize(Math.ceil(width/4),Math.ceil(height/4))
    this.glow.setSize(Math.ceil(width/4),Math.ceil(height/4))
    this.pixel.set(1/width,1/height)
    this.height.value = height
    this.horizontalStride.set(5.8/width,0)
    this.verticalStride.set(0,5.8/height)
    this.light.value=light
    this.cooldown = 18
    this.missed = this.samples = 0
    return true
  }

  private budget(dt: number) {
    if (this.cooldown > 0) { this.cooldown--; return }
    if (dt > .021) this.missed++
    this.samples++
    // A consistently missed refresh needs relief now. A one-off shader
    // compile or chunk upload must not knock the whole scene down a tier.
    const heavy=this.samples===15 && this.missed>=10
    const slow=this.samples===42 && this.missed>=12
    if (!heavy && !slow && this.samples<132) return
    const change=heavy ? -.18 : slow ? -.1 : this.missed<4 ? .05 : 0
    this.missed = this.samples = 0
    const scale=Math.max(.62,Math.min(1,this.scale+change))
    if (Math.abs(scale-this.scale)<.001) return
    this.scale=scale
    this.resize()
  }

  private climate() {
    const {feet, world, journal} = this.walk
    const {x,z} = world.origin
    const cycle = Math.PI*2
    // The two pigment bands have unrelated periods. Reduce the double precision
    // phases before sending them to GLSL, even very far from the starting bay.
    this.phase.set((x/53)%cycle,(z/53)%cycle,(x/17.3)%cycle,(z/17.3)%cycle)
    const seed = journal.seed
    this.region.set((x/33+(seed&255))%256,(z/33+((seed>>>8)&255))%256)
    // Keep the narrow columns of pollen fixed in world space through a
    // rebase. Only the wind moves them, not the projection or the player.
    const drift=this.walk.reduced ? 0 : this.clock.value*.027
    this.mistDrift.set((x+drift)%256,(z+drift*.4)%256)
    const far = Math.min(1,Math.max(0,(Math.hypot(feet.x,feet.z)-12)/19))
    const sun = Math.sin(feet.x*.037+feet.z*.062+(seed%641))
    const mint = Math.cos(feet.z*.04-feet.x*.053+(seed%811))
    this.weather.set(far*(.5+.5*sun),far*(.5+.5*mint),far)
    const i=x/CELL, j=z/CELL, site=journal.land.landing(i,j)
    const extent=Math.max(Math.abs(feet.x-x),Math.abs(feet.z-z))
    const lobe=Math.min(1,Math.max(0,(16-extent)*.20))
    const air=lobe*lobe*(3-2*lobe)
    const dusk=this.dusk
    dusk.setScalar(0)
    this.addSky(site,air)
    this.lamps.setScalar(site==='lantern' ? 0 : 500)
    for (const p of journal.land.area(i,j).basins) {
      const w=influence(p,feet.x,feet.z)
      if (!w) continue
      this.addSky(p.kind,w)
      if (p.kind==='lantern') this.lamps.set(p.x-x,p.z-z)
    }
    dusk.divideScalar(Math.max(1,dusk.x+dusk.y+dusk.z))
    // Follow the actual bed under an arc or a trellis. Neither the soles nor
    // the top deck should lift all the reflections out of the valley.
    this.level.value = Math.max(0,world.shore.bedHeight*far)
  }

  // Current clip -> previous clip. Cancel any change of local origin before
  // projection, otherwise crossing a cell reads as 32 metres of camera travel.
  private expose(dt: number) {
    const {camera, world:{origin}, shutter} = this.walk
    this.shutter.value=0
    if (shutter>0 && this.hasView && dt>0 && dt<.075) {
      const x=origin.x-this.previousOrigin.x, z=origin.z-this.previousOrigin.z
      this.reprojection.makeTranslation(x,0,z).multiply(camera.matrixWorld)
        .multiply(camera.projectionMatrixInverse).premultiply(this.previousView)
      this.shutter.value=shutter*Math.min(2.35,.019/dt)
    }
    this.previousView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    this.previousOrigin.copy(origin)
    this.hasView=true
  }

  frame(dt: number, shot?: (walk: Walk)=>void) {
    const { renderer, walk, mirrored, scene } = this
    if (!this.primed) {
      // Start linking before surveying the first spring. Use the same output
      // colour space as the game, including when a context just reconnected.
      renderer.setRenderTarget(this.sceneMap)
      renderer.compile(this.latent,walk.camera,scene)
      walk.paint.prime(renderer,walk.camera)
      renderer.compile(scene,walk.camera)
      // compile() links but defers log, attribute and uniform queries. Do
      // these blocking driver calls before the first frame, not mid-slide.
      for (const program of renderer.info.programs!) program.getUniforms()
      renderer.setRenderTarget(null)
      this.primed=true
    }
    if (dt>0) {
      if (this.mode==='auto') this.budget(dt)
      // A software rasterizer can spend seconds on a single picture. Let
      // roots and feet catch up, still testing every short step for contact.
      const ticks=this.software ? Math.min(4,Math.ceil(dt/.065)) : 1
      const step=Math.min(.065,dt/ticks)
      for (let i=0;i<ticks;i++) {
        this.garden.advance(step)
        walk.update(step,this.drops,this.lenses)
        this.springs.update(step,this.drops)
      }
    }
    this.clock.value = walk.time
    this.climate()
    const {camera, world, motion} = walk
    // A travelling camera must be in place before culling, reflections and
    // the previous-frame transform, not just before the final colour pass.
    shot?.(walk)
    // Reproject onto the plane of the last mirror. An eased running lens
    // can use it for one more display frame; a cut, turn or edit cannot.
    this.reflectionAge+=dt
    this.shadowAge+=dt
    const live=!!shot || dt<=0 || this.mode==='fine' || !this.hasView || !world.origin.equals(this.previousOrigin) ||
      walk.pressing || walk.studio.enabled || !motion.grounded || motion.sliding
    const refresh=live || this.reflectionAge>=.031 ||
      Math.abs(mirrored.position.x-camera.position.x)+Math.abs(mirrored.position.z-camera.position.z)+
      Math.abs(mirrored.position.y+camera.position.y-2*this.level.value)>.256 ||
      Math.abs(mirrored.rotation.x+camera.rotation.x)+Math.abs(mirrored.rotation.y-camera.rotation.y)+
      Math.abs(mirrored.rotation.z+camera.rotation.z)>.009 ||
      Math.abs(mirrored.projectionMatrix.elements[5]-camera.projectionMatrix.elements[5])>.012
    // Alternate the two secondary views without decimating input, fluid,
    // contact or the visible animation. Depth and light matrix stay paired.
    const shade=live || this.shadowAge>=.031 || (!refresh && this.shadowAge>=.014)
    this.expose(dt)
    this.marbler.update(Math.min(dt,.065),walk.time,walk.local,motion.heading,motion.pace,motion.stride,
      walk.touchWorld,motion.run,motion.slide,motion.incline)
    this.marbler.sole(-1,this.leftFoot)
    this.marbler.sole(1,this.rightFoot)
    this.garden.update(Math.min(dt,.065))
    this.parch.draw(renderer)
    if (dt>0) {
      walk.paint.capture(renderer,camera,walk.time)
      walk.flow(Math.min(dt,.065))
    }
    this.immersion.update(walk)
    this.cut.value=world.shore.cut
    const {portrait}=this.garden
    this.studio.value=portrait.active
    if (portrait.active) {
      this.shutter.value=0
      this.hasView=false
      portrait.draw(walk,this.garden.wildlife)
      this.sunlight.cast(renderer,portrait.scene,walk.local)
      renderer.setRenderTarget(this.sceneMap)
      renderer.render(portrait.scene,portrait.camera)
    } else {
      try {
        if (this.mode!=='fine') this.detail.prepare(world,camera.position,this.light.value,shade || refresh)
        if (shade) {
          this.sunlight.cast(renderer,scene,walk.local)
          this.shadowAge=0
        }
        if (refresh) {
          this.reflectedView.copy(this.previousView)
          mirrored.position.copy(camera.position)
          mirrored.position.y = 2*this.level.value-camera.position.y
          mirrored.rotation.set(-camera.rotation.x,camera.rotation.y,-camera.rotation.z,'YXZ')
          mirrored.projectionMatrix.copy(camera.projectionMatrix)
          mirrored.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
          this.distance.reflect(world.origin)
          this.mirror.value = 1
          this.surroundings.value=null
          world.hideBed(true)
          renderer.setRenderTarget(this.reflection)
          renderer.render(scene,mirrored)
          this.reflectionAge=0
          this.mirror.value = 0
        }
        this.detail.focus()
        this.surroundings.value=this.reflection.texture
        this.distance.foreground(world)
        this.glassReady=false
        renderer.setRenderTarget(this.sceneMap)
        renderer.render(scene,camera)
      } finally {
        this.mirror.value = 0
        this.detail.restore()
        world.hideBed(false)
      }
    }
    renderer.setRenderTarget(this.bright)
    this.extract.render(renderer)
    renderer.setRenderTarget(this.glow)
    this.vertical.render(renderer)
    renderer.setRenderTarget(null)
    this.output.render(renderer)
    if (dt>0) walk.paint.finish(renderer)
    // Keep the allocation through short camera turns and repeated touches.
    if (this.glass.value && this.clock.value-this.lastGlass>6) this.releaseGlass()
  }
}
