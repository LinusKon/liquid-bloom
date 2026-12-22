import { MathUtils, PerspectiveCamera, Raycaster, Vector2, Vector3, Vector4 } from 'three'
import { BloomAudio } from './audio'
import type { Visit } from './collection'
import { contact, stance, strideLength, type Soundscape } from './contact'
import { Controls } from './controls'
import { floatIslands, moor, restOnIsland } from './drift'
import type { Drops } from './drops'
import type { LacquerField } from './field'
import { FALL_Z, heart, roots } from './flower'
import type { Mass } from './form'
import { home, Journal } from './journal'
import { HONEYWOOD, woodlandWeight } from './habitat'
import type { Lenses } from './lenses'
import { Motion } from './motion'
import { CELL, coastline, coastStart, foldStart, OPAL_GROTTO, PETAL_DRIFT, TIDAL_HARPS } from './space'
import { Studio } from './studio'
import { Transfer } from './transfer'
import type { World } from './world'

const { clamp, damp, smoothstep } = MathUtils
const { sin, cos, exp, hypot, max, min, abs } = Math
const down = new Vector3(0,-1,0)
const bloomSamples=[[0,.45],[0,1],[0,.05],[.83,.9],[-.83,.9]]

// Exact damped spring over one camera tick. A change in the target is not
// itself a camera velocity. A cut (dt = 0) always seats the rig immediately.
class Spring {
  private speed = 0
  constructor(public value=0) {}
  follow(goal: number, rate: number, dt: number) {
    if (!dt) {
      this.speed=0
      return this.value=goal
    }
    const offset=this.value-goal, drift=this.speed+rate*offset, decay=exp(-rate*dt)
    this.speed=(this.speed-rate*dt*drift)*decay
    this.value=goal+(offset+dt*drift)*decay
    return this.value
  }
}

export class Walk {
  readonly camera = new PerspectiveCamera(67,1,.043,240)
  readonly controls: Controls
  readonly studio: Studio
  readonly sound = new BloomAudio()
  readonly field: LacquerField
  readonly paint: Transfer
  readonly world: World
  readonly journal: Journal
  readonly gate = new Vector4(.14,0,0,0)
  readonly petals = new Vector4(0,0,0,0)
  readonly touchWorld = new Vector4(0,0,0,0)
  readonly split = {value:0}
  readonly entrance: Vector3
  readonly feet = home.clone()
  readonly local = new Vector3()
  readonly foot = contact(.39)
  readonly imprint = new Vector4(0,0,0,1)
  readonly brush = contact(.56)
  readonly drip = contact(.28)
  readonly motion = new Motion()
  readonly drive = new Vector4(0,-1,0,0)
  readonly flight = new Vector4(0,0,0,0)
  private readonly planted = new Vector3()
  private readonly anchorage = new Vector3()
  private readonly plantedSlope = new Vector2()
  private plantedOnBed = true
  private readonly pulseAt = new Vector3()
  reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  private readonly sing = (degree: number, level: number, pan: number) => this.sound.chime(degree,level,pan)
  private titleAngle = 0
  private nextStrike = 0
  private readonly mix: Soundscape = {canopy:0,falls:0,pan:0,opening:0,stirring:0,run:0,slide:0}
  // The loudest fall of the streams nearby, besides the curtain of the cove.
  readonly rill = {falls:0,pan:0}
  private readonly pick = new Raycaster()
  private readonly pivot = new Vector3()
  private readonly arm = new Vector3()
  private readonly probe = new Vector3()
  readonly touch = new Vector3()
  private stepAge = Infinity
  private bedStep = true
  private tapping = 0
  private pull = 0
  private held = false
  private crossed = false
  private skimming = false
  private sprayDistance = 0
  private baseFov = 67
  private readonly incline = new Spring()
  private readonly boom = new Spring(6.25)
  private readonly speedView = new Spring()
  private readonly lowView = new Spring()
  private readonly suspension = new Spring()
  private readonly elevation = new Spring()
  private lift = 0
  private framing = 0
  gardenView = false
  private restTime = 0
  private overlook = 0
  private tending = 0
  private readonly channelCenter=new Vector3()
  private channelRange=0
  private channelAngle=1.28
  private channelTurn=0
  private bloomView?: { since:number; from:Vector3; to:Vector3; range:number; rise:number; turn:number; yaw:number; pitch:number; zoom:number; taken?:number }
  time = 0

  get pressing() { return this.held }

  get shutter() {
    return this.reduced ? 0 : max(this.motion.run,.78*this.motion.slide)
  }

  constructor(canvas: HTMLCanvasElement, field: LacquerField, world: World, journal: Journal) {
    this.field=field; this.world=world; this.journal=journal
    this.paint=new Transfer(world)
    this.camera.rotation.order='YXZ'
    this.studio=new Studio(canvas,this.camera,world,journal,this.sound)
    this.controls=new Controls(canvas,this.studio,()=>this.halt())
    const coast=coastStart(journal.seed)
    this.entrance=coast ? new Vector3(-2*CELL,3,10.7-2*CELL*coastline.indexOf(coast)) : home
    if (journal.visit) {
      const {x,y,z,yaw,pitch,facing}=journal.visit
      this.feet.set(x,y,z)
      this.motion.heading=facing
      this.controls.look(yaw,pitch)
    } else if (coast) {
      this.feet.copy(this.entrance)
      this.controls.look(0,-.085)
    } else if (journal.seed===OPAL_GROTTO || journal.seed===PETAL_DRIFT) {
      const drift=journal.seed===PETAL_DRIFT
      this.feet.set(drift ? -2*CELL : 0,3,(drift ? 0 : 2*CELL)+10.7)
      this.controls.look(0,drift ? -.27 : -.11)
    } else if (journal.seed===HONEYWOOD) {
      this.feet.set(64,0,7.1)
      this.controls.look(0,-.14)
    } else if (foldStart(journal.seed) && journal.land.area(-2,0).core) {
      this.feet.set(-2*CELL+13.3,3,0)
      this.motion.heading=-Math.PI*.5
      this.controls.look(this.motion.heading,-.035)
    } else if (journal.seed!==Journal.initialSeed) {
      // Enter a freshly requested world on an open bank, looking into its
      // first valley. The origin is always reachable via Back to cove.
      this.feet.set(15.25,0,-56.5)
      this.motion.heading=-1.13
      this.controls.look(this.motion.heading)
    }
    this.arrive()
  }

  private halt(arrived=false) {
    this.motion.stop(arrived)
    this.skimming=false
    this.foot.pressure=this.foot.impact=0
    this.stepAge=Infinity
  }

  private arrive() {
    this.world.follow(this.feet)
    // A short garden trip can leave the destination pads loaded and drifting.
    // Restore the same pose a freshly generated cell would have on arrival.
    for (const cell of this.world.cells.values()) {
      if (cell.site!=='drift' || cell.x!==this.world.origin.x || cell.z!==this.world.origin.z) continue
      for (const surface of cell.surfaces) moor(surface)
    }
    const p=this.local.subVectors(this.feet,this.world.origin)
    p.y=this.feet.y=this.world.shore.height(p.x,p.y,p.z)
    this.incline.follow(0,0,0)
    this.lift=0
    this.halt(true)
    this.flight.set(0,0,0,0)
    this.motion.align(this.world.shore.support,0)
    this.cameraRig(0)
  }

  // Explicit rescue only. A free spot just behind a root can drop the
  // walker straight back into it. Prefer a level exit in view with room
  // for the next stride, tested with the same sweep as an ordinary walk.
  clearGround(): Visit | undefined {
    const {world,feet,controls:{yaw,pitch},motion:{heading:facing}}=this
    const {shore,origin}=world, p=new Vector3(), aheadX=sin(yaw), aheadZ=-cos(yaw)
    let best: Visit | undefined, cost=Infinity
    for (const r of [1.6,2.6,4,6,9,14,21]) {
      if (r>=cost) break
      for (let j=0;j<16;j++) {
        const turn=2.39996*j, angle=yaw+turn
        const x=feet.x+r*sin(angle), z=feet.z-r*cos(angle), y=world.groundAt(x,z)
        let d=r+2*abs(y-feet.y)+1.6*(1-cos(turn))
        if (d>=cost || !shore.clearStep(p.set(x,y,z).sub(origin))) continue
        let room=0
        for (let k=0;k<10 && room<1.4;k++) {
          const px=p.x, pz=p.z
          const next=shore.slide(p,.16*aheadX,.16*aheadZ,false,0)
          const gain=(p.x-px)*aheadX+(p.z-pz)*aheadZ
          if (gain<.02 || next<p.y-.32) break
          p.y=next
          room+=gain
        }
        d+=4*max(0,1.4-room)
        if (d>=cost) continue
        cost=d
        best={x,y,z,yaw,pitch,facing}
        if (cost<2.1) return best
      }
    }
    return best
  }

  relocate(visit?: Visit) {
    this.controls.clear()
    this.gardenView=false
    this.overlook=0
    this.tending=0
    this.studio.framing=0
    this.bloomView=undefined
    if (visit) this.feet.set(visit.x,visit.y,visit.z)
    else this.feet.copy(this.entrance)
    this.motion.heading=visit?.facing ?? 0
    this.controls.look(visit?.yaw,visit?.pitch ?? (coastStart(this.journal.seed) ? -.085 : -.10))
    this.gate.set(.14,0,0,0)
    this.petals.set(0,0,0,0)
    this.touchWorld.w=this.foot.pressure=this.brush.pressure=0
    this.held=this.crossed=false
    this.imprint.w=1
    this.tapping=this.nextStrike=0
    this.world.resonance.reset()
    this.field.reset()
    this.paint.reset()
    this.arrive()
    this.save()
  }

  get restingFeet() {
    // Keep the take-off pad while airborne, even when it drifts out of reach.
    return this.motion.grounded ? restOnIsland(this.world.shore.underfoot,this.feet,this.anchorage) : this.anchorage
  }

  save() {
    this.journal.remember(this.restingFeet,this.controls.yaw,this.controls.pitch,this.motion.heading,true)
  }

  resize(w: number, h: number) {
    this.camera.aspect=w/h
    this.baseFov=clamp(67+24*(1.49-w/h),65,88)
    this.camera.fov=this.lens()
    this.camera.updateProjectionMatrix()
  }

  private lens() {
    const rush=this.reduced ? 0 : 11.5*this.speedView.value+3.2*this.lowView.value
    return this.baseFov+rush*min(1,(104-this.baseFov)/26)
  }

  // Sample the route, not the oscillating height under one foot. A crest
  // starts revealing its far slope just before the runner reaches the top.
  private lookAhead(dt: number) {
    const {local,controls,motion,world}=this
    let slope=0
    if (motion.grounded && world.shore.onBed && motion.pace>.02 && !this.studio.enabled) {
      const reach=3.6+2.4*motion.run
      this.probe.set(local.x+sin(controls.yaw)*reach,max(48,local.y+8),local.z-cos(controls.yaw)*reach)
      world.shore.cast(this.probe,down,100,'ground')
      if (world.shore.target) {
        const rise=(world.shore.point.y-local.y)/reach
        slope=clamp(rise*.55,-.28,.24)*motion.pace*(1-smoothstep(abs(controls.pitch+.1),.12,.49))
      }
    }
    this.incline.follow(slope,9.6,dt)
  }

  private clearance(angle: number, distance: number, yaw: number) {
    const {shore}=this.world
    this.arm.set(-sin(yaw)*cos(angle),sin(angle),cos(yaw)*cos(angle))
    let reach=shore.cast(this.pivot,this.arm,distance+.19,'camera')
    // Cover both edges of the near plane; a thin stem can miss the centre ray.
    for (let sign=-1; sign<=1; sign+=2) {
      this.probe.copy(this.pivot)
      this.probe.x+=sign*.105*cos(yaw)
      this.probe.z+=sign*.105*sin(yaw)
      reach=shore.cast(this.probe,this.arm,reach,'camera')
    }
    return max(.14,reach-.19)
  }

  // Find the lowest unobstructed orbit over a ridge. The upper bound is
  // vertical; testing only the continuous bed avoids chasing moving petals.
  private aboveGround(desired: number, range: number, yaw: number) {
    const {shore}=this.world
    const dx=-sin(yaw), dz=cos(yaw)
    this.probe.copy(this.pivot)
    this.probe.y-=.24
    let low=desired, high=1.552
    for (let i=0;i<=6;i++) {
      const a=i===0 ? low : (low+high)*.5
      this.arm.set(dx*cos(a),sin(a),dz*cos(a))
      shore.cast(this.probe,this.arm,range+.28,'ground')
      if (shore.target) low=a
      else if (i===0) return desired
      else high=a
    }
    return high
  }

  // The water has just reached the roots. Keep the very same focus as the
  // hand lifts off, then lower the camera to meet the rising flower.
  watchBloom({x,y,z}: {x:number; y:number; z:number}, rise: number, subject: Mass) {
    const {yaw,pitch,zoom}=this.controls, {shore,origin}=this.world
    // Frame the new flower below the subtitles, also on a short phone in
    // landscape. The walking camera and the visible horizon stay unchanged.
    const top=this.camera.aspect<1 ? 160 : 106
    const headroom=(rise+3.9)*max(0,top/innerHeight-.1)
    const to=new Vector3(x,y+rise*.5+1.39+headroom,z), range=this.bloomRange(rise)
    // Once per awakening, check sight lines to the foot, middle and
    // future crown. Prefer the player's side and the shortest clear arc.
    let turn=0, best=Infinity
    for (const angle of [0,-.4,.4,-.7,.7,-1,1,-1.3,1.3]) {
      const s=sin(yaw+angle), c=cos(yaw+angle)
      const eye=this.probe.set(-s*cos(.3),sin(.3),c*cos(.3)).multiplyScalar(range).add(to).sub(origin)
      let loss=0
      for (const [side,h] of bloomSamples) {
        const ray=this.arm.set(x+side*c,y+.67+(rise+2.16)*h,z+side*s).sub(origin).sub(eye)
        const length=ray.length()
        shore.cast(eye,ray.multiplyScalar(1/length),length-.23,'camera')
        if (shore.target && shore.target!==subject) loss+=side ? 1 : 3
        if (loss>=best) break
      }
      if (loss<best) { best=loss; turn=angle }
      if (!loss) break
    }
    this.bloomView={since:this.time,from:this.channelCenter.clone(),to,range:this.channelRange,rise,turn,yaw,pitch,zoom}
  }

  private bloomRange(rise: number) {
    const span=max((rise+3.9)/.65,5.7/(.83*this.camera.aspect))
    return max(6,span/(2*Math.tan(this.camera.fov*Math.PI/360)))
  }

  releaseBloom(taking=false) {
    if (taking && this.bloomView && !this.reduced) this.bloomView.taken=this.time
    else this.bloomView=undefined
  }

  private cameraRig(dt: number) {
    const { camera, controls, local, motion }=this
    const {stride,bank}=motion
    const run=this.speedView.follow(this.reduced ? 0 : motion.run,19,this.reduced ? 0 : dt)
    const slide=this.lowView.follow(this.reduced ? 0 : motion.slide,23,this.reduced ? 0 : dt)
    const shake=run*(1-slide)*(1-this.flight.x)
    // The operator feels the foot AFTER it lands. Start and end each
    // impulse at zero, including the transition to a slide or a jump.
    const heel=min(1,this.stepAge*5.5)
    const weight=16*heel*heel*(1-heel)*(1-heel)
    const sway=.028*sin(stride+.23)*shake
    const bounce=shake*(.016*sin(2*stride-.8)-.011*weight)
    const fov=this.lens()
    if (camera.fov!==fov) {
      camera.fov=fov
      camera.updateProjectionMatrix()
    }
    this.lookAhead(dt)
    const portrait=clamp(1-camera.aspect,0,.65)
    // Let the figure rise in the frame. The camera catches up near the apex
    // and absorbs the landing rather than copying the vertical velocity.
    const floating=this.flight.x
    const cushion=this.suspension.follow(this.reduced ? 0 : this.flight.z,29,this.reduced ? 0 : dt)
    const garden=this.gardenView && !this.studio.enabled ? 1 : 0
    this.overlook=this.reduced || !dt ? garden : damp(this.overlook,garden,5.8,dt)
    // Reveal the patch in front of the toes without taking over the orbit.
    // Looking up at a crown, walking away or dropping the bouquet releases it.
    const planting=this.journal.collection.bag.length && controls.active && !this.studio.enabled && !garden && motion.grounded
      ? (1-smoothstep(motion.pace,.28,.82))*(1-smoothstep(abs(controls.pitch+.13),.15,.44)) : 0
    this.tending=this.reduced || !dt ? 0 : damp(this.tending,planting,4.8,dt)
    let range=(6.25+portrait*1.76+.32*run-.56*slide+.24*floating+this.overlook*(2.54+portrait*2.65)+this.tending*.48)*controls.zoom
    const target=local.y+.845-.17*floating-.2*slide
    // Carry the vertical velocity across touchdown. Switching immediately
    // to the walking rate on impact would amplify the last falling step.
    const height=this.elevation.follow(target,motion.vertical>0 ? 12 : 20-4*floating,dt)
    const pivotY=local.y+clamp(height-local.y,.5-.45*floating,1.91)+bounce-.073*cushion
    this.pivot.set(local.x+sway*cos(controls.yaw),pivotY,local.z+sway*sin(controls.yaw))
    const offset=.174+portrait*.12-.039*slide
    const ordinary=offset-controls.pitch-this.incline.value+.4*this.tending
    let desired=min(1.552,ordinary+this.overlook*(max(ordinary,1.04)-ordinary))
    // The two marks and the subsequent unfurling share one pivot. Moving,
    // looking or doing anything else returns the lens to the walker.
    const {studio}=this, line=studio.channel
    let view=this.bloomView
    if (view && (this.time-(view.taken ?? view.since)>(view.taken ? 1.32 : 10) || studio.enabled || garden || !controls.interactive ||
        controls.move.lengthSq() || !motion.grounded || controls.zoom!==view.zoom ||
        abs(view.yaw-controls.yaw)+abs(view.pitch-controls.pitch)>.15 || controls.stirring)) {
      view=this.bloomView=undefined
    }
    const framing=line || view ? 1 : 0
    const k=studio.framing=view?.taken ? 1-smoothstep(this.time-view.taken,.07,1.3) :
      this.reduced || !dt || abs(studio.framing-framing)<.002 ? framing :
      damp(studio.framing,framing,line ? 7 : 3.9,dt)
    if (line) {
      const {from,to}=line
      this.channelCenter.lerpVectors(from,to,.5)
      const width=abs((to.x-from.x)*cos(controls.yaw)+(to.z-from.z)*sin(controls.yaw))
      const span=max(width/(.76*camera.aspect),from.distanceTo(to)/(innerHeight<500 ? .52 : .66))
      this.channelRange=max(6,.9+span/(2*Math.tan(fov*Math.PI/360)))
      this.channelAngle=1.28
      this.channelTurn=0
    } else if (view) {
      const reveal=this.reduced ? 1 : smoothstep(this.time-view.since,0,2.45)
      this.channelCenter.lerpVectors(view.from,view.to,reveal)
      this.channelRange=view.range+reveal*(this.bloomRange(view.rise)-view.range)
      this.channelAngle=1.28-reveal*.98
      this.channelTurn=view.turn*reveal
    }
    if (k) {
      range+=(this.channelRange-range)*k
      this.pivot.lerp(this.probe.subVectors(this.channelCenter,this.world.origin),k)
      if (view?.taken) this.pivot.y+=2.25*sin(k*Math.PI)
      desired+=(this.channelAngle-desired)*k
    }
    const yaw=controls.yaw+this.channelTurn*k
    const lift=this.aboveGround(desired,range,yaw)-desired
    this.lift=dt ? damp(this.lift,lift,lift>this.lift ? 15 : 4,dt) : lift
    let angle=min(1.552,desired+this.lift)
    let free=this.clearance(angle,range,yaw)
    if (free<3.3 && lift>this.lift) {
      this.lift=lift
      angle=desired+lift
      free=this.clearance(angle,range,yaw)
    }
    // A wall directly behind the shoulders would drive the lens inside the
    // character. Ease in, then cut away the foreground, including for picking.
    const stop=min(range,max(3.28,range*k,free))
    // Occluders are cut from the first frame. A leaf crossing for only
    // two or three frames shouldn't yank the lens a metre towards the face.
    const distance=this.boom.follow(stop,stop<this.boom.value ? 13 : 9,k ? 0 : dt)
    // Starting the clearance rays *inside* a cup hits its petals. Leave
    // space for the whole plant, not just the usual shoulder clearance.
    this.world.shore.cut=view ? k*max(0,distance-2.35) : free<distance-.05 ? distance-.29 : 0
    camera.position.copy(this.pivot).addScaledVector(this.arm,distance)
    const margin=this.studio.enabled ? min(.26,86/innerHeight) : !controls.active ? portrait*.17 : 0
    this.framing=dt && !this.reduced ? damp(this.framing,margin,8,dt) : margin
    const frame=(offset*min(1,distance/4.55)-this.framing)*(1-k)-.06*k
    const roll=shake*.005*cos(stride)-bank*(.023*run+.023*slide)
    const impact=.0023*shake*(sin(2*stride)-.62*weight)
    const drift=!controls.active && !this.journal.visit && !this.reduced ? .079*sin(this.time*.18) : 0
    this.titleAngle=this.reduced ? 0 : damp(this.titleAngle,drift,4.2,dt)
    camera.rotation.set(clamp(frame-angle+impact,-1.55,.36),-yaw+this.titleAngle,roll)
    if (!controls.active && !this.journal.visit && this.journal.seed===TIDAL_HARPS && this.world.origin.z===-64) {
      // The bridge is edge-on from the playable approach. See the whole
      // instrument from across the ravine before stepping onto the bank.
      camera.position.set(-12+this.titleAngle*12,33,21)
      camera.lookAt(-5+portrait*7,28,.4)
      this.world.shore.cut=0
    }
    camera.updateMatrixWorld()
  }

  private move(dt: number, drops: Drops) {
    const { controls, motion, feet, local, world }=this
    if (this.studio.enabled && (motion.run>0 || motion.slide>0)) this.halt()
    if (motion.grounded) {
      // A jump a fraction after leaving a ledge pulls on that ledge, not on
      // the floor now visible below it.
      this.planted.copy(feet)
      this.plantedOnBed=world.shore.onBed || world.shore.underfoot?.kind==='pool'
      this.plantedSlope.copy(motion.incline)
    }
    const river=motion.water
    motion.flowing=controls.interactive && !controls.carving && !this.studio.enabled && !this.gardenView &&
      motion.grounded && world.shore.onBed && world.currents.at(feet.x,feet.y,feet.z,river)
    if (motion.flowing) { river.z-=feet.x; river.w-=feet.z }
    const jump=controls.takeJump(motion.canJump,dt)
    const glide=motion.gifts.left.glide>0 && controls.interactive && !this.studio.enabled && !controls.browsing
    const launch=controls.takeSlide(motion.canSlide && !jump,dt,motion.flowing,glide)
    if (launch && glide && !motion.flowing && motion.velocity.lengthSq()<.81 && !controls.move.lengthSq())
      motion.velocity.set(sin(controls.yaw),-cos(controls.yaw))
    const support=motion.grounded ? world.shore.underfoot : undefined
    const travel=motion.advance(dt,local,world.shore,controls.move,launch,jump,controls.leaping)
    if (support && !motion.grounded) restOnIsland(support,this.planted,this.anchorage)
    feet.addVectors(world.origin,local)
    world.follow(feet)
    local.subVectors(feet,world.origin)
    this.drive.set(sin(motion.heading),-cos(motion.heading),motion.run,motion.slide)
    this.contactPaint(dt,travel,drops)
    // Keep a stationary drawing plane even when the stroke moves the floor.
    if (!this.studio.drawing || travel>.0001) this.cameraRig(dt)
    if (controls.active && motion.grounded && (travel>.0001 || motion.landing)) {
      this.journal.remember(this.restingFeet,controls.yaw,controls.pitch,motion.heading)
    }
  }

  private contactPaint(dt: number, travel: number, drops: Drops) {
    const { motion, foot, feet, world, drive }=this
    const { velocity, stride, pace, run, jumped, landing }=motion
    const { pulse, pulseInfo }=this.field
    const skim=motion.sliding && motion.grounded
    const burst=jumped || landing>0
    const liquid=world.shore.onBed || world.shore.underfoot?.kind==='pool'
    this.stepAge+=dt
    foot.impact=0
    if (burst) {
      this.stepAge=0
      this.bedStep=jumped ? !motion.secondJump && this.plantedOnBed : liquid
      const at=this.pulseAt.copy(jumped && !motion.secondJump ? this.planted : feet)
      if (motion.secondJump) this.sound.chime(3,.55,0)
      const power=jumped ? -1+.12*run : .25+.75*landing
      pulse.w=power
      pulseInfo.set(0,this.bedStep ? 1 : 0)
      foot.x=at.x; foot.y=at.y; foot.z=at.z
      foot.vx=velocity.x; foot.vz=velocity.y
      foot.radius=jumped ? .64 : .74+.4*landing
      foot.impact=this.bedStep ? jumped ? .96 : 1.25+.85*landing : 0
      drops.burst(foot,power,jumped ? this.plantedSlope : motion.incline)
      this.sound.burst(power)
      if (landing) world.resonance.strike(feet,power)
    } else if (skim || motion.step) {
      this.stepAge=0
      this.bedStep=liquid
      // Follow the loaded half-cycle even when the toe lands first.
      const half=Math.floor(stride/Math.PI)
      const side=skim ? 0 : (half&1) ? -1 : 1
      const phase=.5*(stride/Math.PI-half)
      const lead=skim ? .13 : .04+(.5*stance(run)-phase)*strideLength(run)*pace
      foot.x=feet.x-drive.y*side*.15+drive.x*lead
      foot.z=feet.z+drive.x*side*.15+drive.y*lead
      // The leading foot can be almost half a metre up the incline. Evaluate
      // the support plane there rather than ejecting paint at the pelvis XZ.
      const slope=motion.incline
      const rise=slope.x*(foot.x-feet.x)+slope.y*(foot.z-feet.z)
      foot.y=feet.y+clamp(rise,-.39,.39)
      foot.vx=velocity.x; foot.vz=velocity.y
      foot.radius=skim ? .73 : .45+.11*run
      if (skim) {
        if (!this.skimming) {
          foot.impact=this.bedStep ? 1 : 0
          this.sound.skim()
          this.sprayDistance=.55
        }
        this.sprayDistance+=travel
        if (this.sprayDistance>=.55) {
          this.sprayDistance%=.55
          drops.skim(foot,.53+.47*run,slope)
        }
      } else {
        const strength=min(1,.57+.37*pace+.1*run)
        foot.impact=this.bedStep ? strength : 0
        drops.splash(foot,strength,side<0 ? 0 : 1,slope)
        this.sound.step(strength,side*.32)
      }
    }
    if (!burst && pulse.w) {
      pulseInfo.x+=dt
      if (pulseInfo.x>=1.6) { pulseInfo.x=2; pulse.w=0 }
    }
    if (pulse.w) {
      pulse.x=this.pulseAt.x-world.origin.x
      pulse.y=this.pulseAt.y
      pulse.z=this.pulseAt.z-world.origin.z
    }
    this.flight.set(damp(this.flight.x,motion.grounded ? 0 : 1,motion.grounded ? 25 : 18,dt),
      clamp(motion.vertical/9,-1,1),max(0,pulse.w)*(1-smoothstep(pulseInfo.x,.012,.36)),
      max(0,-pulse.w)*(1-smoothstep(pulseInfo.x,0,.3)))
    if (this.skimming && !skim && !motion.step && !burst) {
      this.stepAge=.16
      this.sound.cue('slide',.28)
    }
    this.skimming=skim
    // The 2D field belongs to the valley floor. An elevated contact only
    // presses the skin under the character, never the ground below a bridge.
    foot.pressure=this.bedStep && motion.grounded ? skim ? 1 : (1-smoothstep(this.stepAge,.082,.36))*.97 : 0
    this.imprint.set(foot.x-world.origin.x,foot.y,foot.z-world.origin.z,this.bedStep ? 1 : min(1,this.stepAge))
    // Stir the actual pigment under the soles, never the ground below an
    // island. A slow, irregular swell replaces the last walking impression.
    this.restTime=this.controls.resting ? this.restTime+dt : 0
    if (this.restTime>.46 && !this.reduced && motion.grounded && world.shore.onBed) {
      const age=this.restTime-.46
      const wave=.5-.5*cos(.716*age+.17*sin(1.23*age))
      foot.x=feet.x; foot.y=feet.y; foot.z=feet.z
      foot.vx=.23*cos(.55*age); foot.vz=.22*sin(.55*age)
      foot.radius=.47+.72*wave
      foot.pressure=.16*wave
    }
  }

  private stir(dt: number, drops: Drops) {
    const { camera, controls, brush, pick, world, studio }=this
    const {origin,shore}=world
    brush.impact=0
    if (controls.tap) this.tapping=.15
    let pressed=controls.tap || controls.stirring || this.tapping>0
    let floor=false
    if (studio.drawing) {
      pressed=true
      this.touch.copy(studio.tip)
    } else if (pressed) {
      pick.setFromCamera(controls.cursor,camera)
      shore.cast(pick.ray.origin,pick.ray.direction,21,'hand')
      pressed=!!shore.target
      floor=shore.target?.kind==='bed' || shore.target?.kind==='pool'
      this.touch.addVectors(shore.point,origin)
    }
    if (pressed) {
      const engage=!this.held || controls.tap
      const f=engage ? 1 : 1-exp(-16*dt)
      const dx=(this.touch.x-brush.x)*f, dz=(this.touch.z-brush.z)*f
      brush.x+=dx; brush.z+=dz; brush.y+=(this.touch.y-brush.y)*f
      brush.vx=engage ? 0 : dx/dt
      brush.vz=engage ? 0 : dz/dt
      const force=min(1,hypot(brush.vx,brush.vz)*.18)
      brush.radius=engage ? .65 : damp(brush.radius,.84-.18*force,5.6,dt)
      brush.impact=floor && (engage || !brush.pressure) ? 1 : 0
      brush.pressure=floor ? 1 : 0
      this.pull+=engage ? 0 : hypot(dx,dz)
      if (engage || (force>.18 && this.time>=this.nextStrike)) {
        world.resonance.strike(this.touch,.62+.38*force)
        this.nextStrike=this.time+1.95
      }
      if (!studio.drawing && (engage || this.pull>1.26)) {
        this.sound.stroke(.5+.36*force,controls.cursor.x)
        if (floor) drops.splash(brush,engage ? .87 : .45,2)
        this.pull=0
      }
      this.touchWorld.w=engage ? .68 : damp(this.touchWorld.w,1,13,dt)
    } else {
      brush.pressure=0
      this.touchWorld.w*=exp(-2.35*dt)
      if (this.held && !studio.enabled) this.sound.cue('release',.38,controls.cursor.x)
    }
    this.touchWorld.set(brush.x-origin.x,brush.y,brush.z-origin.z,this.touchWorld.w)
    this.held=pressed
    this.tapping-=dt
    controls.tap=false
  }

  private garden(dt: number, drops: Drops) {
    const { controls, feet:p, brush, petals, gate, mix, drip }=this
    const dx=gate.x-p.x, dz=FALL_Z-p.z
    const short=hypot(dx,dz)
    const grip=this.held && !this.studio.enabled && abs(brush.x)<2.95 && abs(brush.z-FALL_Z)<3.95 && abs(dz)>.79
    const x=grip ? brush.x : p.x, z=grip ? brush.z : p.z
    const along=z-FALL_Z
    const seam=.14+.23*sin(along*1.06)
    const near=1-smoothstep(abs(along),.56,2.31)
    const onVein=(1-smoothstep(abs(x-seam),.32,1.15))*(1-smoothstep(abs(along-1.58),1.52,2.76))
    const target=max(near,onVein*.87)*(1-smoothstep(abs(x),2.02,3.15))
    if (target>.03) {
      const center=clamp(x,-1.97,2.22)
      if (gate.z<.032) this.split.value=center
      gate.x=damp(gate.x,center,9.7,dt)
    }
    gate.z=damp(gate.z,target,target>gate.z ? 7.7 : 1.93,dt)
    gate.y=damp(gate.y,target,target>gate.y ? 2.8 : 5.1,dt)
    gate.w=damp(gate.w,gate.z,5.5,dt)
    if (!this.crossed && gate.z>.57) {
      this.crossed=true
      this.sound.cue('gate',.82,mix.pan)
    } else if (this.crossed && gate.z<.41) {
      this.crossed=false
      drops.closeSeam(gate.x)
      this.sound.cue('release',.54,mix.pan)
    }
    for (let i=0;i<roots.length;i++) {
      const root=roots[i]
      const leg=1-smoothstep(hypot(root[0]-p.x,root[2]-p.z),.64,3.28)
      const pull=this.held ? 1-smoothstep(hypot(root[0]-brush.x,root[2]-brush.z),.35,2.95) : 0
      const wave=this.field.pulse.w>0 ? this.field.pulse.w*(1-smoothstep(this.field.pulseInfo.x,.18,.94))
        *(1-smoothstep(hypot(root[0]-this.pulseAt.x,root[2]-this.pulseAt.z),1.25,5.8)) : 0
      const force=max(leg,pull,wave,i===0 ? gate.z*.79 : 0)
      const previous=petals.getComponent(i)
      petals.setComponent(i,damp(previous,force,force>previous ? 3.6 : 1.18,dt))
      if (previous<.62 && petals.getComponent(i)>=.62) this.sound.cue('bloom',.65,.51-i*.27)
    }
    mix.canopy=max(1-smoothstep(hypot(p.x-heart[0],p.z-heart[2]),1.24,7.6),.88*woodlandWeight(this.journal.seed,p.x,p.z))
    mix.falls=1-smoothstep(short,.86,9.73)
    mix.pan=(dx*cos(controls.yaw)+dz*sin(controls.yaw))/max(1.,short)
    if (this.rill.falls>mix.falls) { mix.falls=this.rill.falls; mix.pan=this.rill.pan }
    mix.opening=gate.z
    mix.stirring=this.touchWorld.w
    mix.habitat=this.world.habitat
    mix.rest=Number(controls.resting)
    mix.run=this.motion.run
    mix.slide=this.motion.grounded ? this.motion.slide : 0
    if (drip.impact) {
      const sx=drip.x-p.x, sz=drip.z-p.z
      const d=hypot(sx,sz)
      drops.splash(drip,drip.impact,3)
      this.sound.drop(drip.impact/(1+.087*d),(sx*cos(controls.yaw)+sz*sin(controls.yaw))/max(1.,d))
    }
    this.sound.update(dt,mix)
  }

  private beads(dt: number, lenses: Lenses) {
    const hit=lenses.update(dt,this.time,this.world.origin,this.touchWorld,this.feet,this.motion.landing,this.reduced,this)
    if (!hit) return
    const dx=hit.p.x-this.feet.x, dz=hit.p.z-this.feet.z, d=hypot(dx,dz)
    const pan=(dx*cos(this.controls.yaw)+dz*sin(this.controls.yaw))/max(1,d)
    this.sound.cue('pearl',min(1,hit.size*5)/(1+.11*d),pan)
  }

  update(dt: number, drops: Drops, lenses: Lenses) {
    this.time+=dt
    this.controls.update(dt)
    for (const cell of this.world.cells.values()) {
      if (cell.site==='drift') floatIslands(cell,this,dt)
    }
    this.move(dt,drops)
    this.studio.update(this.controls.cursor,this.controls.active && this.controls.hover,dt)
    this.stir(dt,drops)
    this.drip.impact=0
    drops.nectar(this.time,this.drip,this)
    this.beads(dt,lenses)
    this.world.resonance.update(dt,this.world.origin,this.feet,this.controls.yaw,this.reduced,this.sing)
    this.garden(dt,drops)
    this.field.follow(this.feet.x,this.feet.z,this.world.origin.x,this.world.origin.z)
  }

  // Sample the undisturbed surface only after all hands and paws have
  // chosen their contact, then advance the pressure and dye together.
  flow(dt: number) {
    const pressure=this.skimming ? this.motion.slide : 0
    this.field.update(dt,this.foot,this.brush,this.drip,this.bedStep ? pressure : 0,this.bedStep ? 0 : pressure,this.paint)
    this.paint.count=0
  }
}
