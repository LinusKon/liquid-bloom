import { MathUtils, Vector2, Vector4, type Vector3 } from 'three'
import { SPRINT_SPEED, stance, strideLength, WALK_SPEED } from './contact'
import type { Shore } from './shore'
import { Gifts } from './gifts'

const { clamp, damp, smoothstep } = MathUtils
const { abs, atan2, cos, exp, floor, hypot, max, min, PI, sin } = Math
const GRAVITY = 21.5
const EDGE = .45     // more than a step down

// Motion is in world metres. Only the resolved displacement drives the gait,
// spray and camera; holding Shift against a wall should be perfectly still.
export class Motion {
  readonly velocity = new Vector2()
  readonly incline = new Vector2()
  private grade = 0
  private turnRate = 0
  private airborne = false
  private footing = true
  private grace = 0
  private bounced = false
  private readonly inward = new Vector2()
  vertical = 0
  // Below one where the air carries part of the walker.
  weight = 1
  readonly gifts = new Gifts()
  jumped = false
  secondJump = false
  private echoed = false
  private glide = 0
  // Direction of a live current, then the offset of its centre from our feet.
  readonly water = new Vector4()
  flowing = false
  riding = false
  heading = 0
  pace = 0
  stride = -.71
  run = 0
  slide = 0
  bank = 0
  step = false
  landing = 0

  get canSlide() {
    return this.grounded && this.slide<.09 && !this.sliding && (this.flowing || this.gifts.left.glide>0 || this.velocity.lengthSq()>4.15**2)
  }

  get grounded() { return !this.airborne }
  get canJump() { return this.grounded ? this.footing : this.grace>0 || this.gifts.left.echo>0 && !this.echoed }
  get sliding() { return this.glide > 0 }

  stop(arrived=false) {
    this.velocity.set(0,0)
    this.flowing=this.riding=false
    this.pace = this.run = this.slide = this.bank = this.glide = this.grade = 0
    this.turnRate=0
    this.landing = this.grace = 0
    this.step = this.jumped = this.secondJump = false
    // A pause freezes flight. Only arriving in another place plants the feet.
    if (arrived) {
      this.airborne=this.bounced=this.echoed=false
      this.footing=true
      this.vertical=0
    }
  }

  // Where a path of leaves ends in the air, turn in towards the stem, further
  // with every try. If nothing carries there either, the foot stays.
  private keep(p: Vector3, x: number, z: number, dx: number, dz: number, shore: Shore) {
    const {x: u,y: v}=this.inward, step=hypot(dx,dz), side=u*dz<v*dx ? -1 : 1
    for (const lean of [.35,.8,1.25]) {
      const along=side*cos(lean)*step, back=sin(lean)*step
      p.x=x; p.z=z
      const surface=shore.slide(p,u*back-v*along,v*back+u*along,false,0)
      if (p.y-surface<EDGE) return surface
    }
    p.x=x; p.z=z
    return shore.height(x,p.y,z)
  }

  // Shared world-space height gradient for soles, spray and imprints. Filter
  // once per frame, not per collision substep. Creases still turn gradually.
  align(normal: Vector3, dt: number) {
    const slope=this.incline, scale=this.grounded ? -1/max(.56,normal.y) : 0
    const dx=normal.x*scale-slope.x, dz=normal.z*scale-slope.y
    const follow=dt ? min(1-exp(-18*dt),7*dt/max(.001,hypot(dx,dz))) : 1
    slope.x+=follow*dx
    slope.y+=follow*dz
  }

  private skim(dt: number, input: Vector2) {
    const v = this.velocity
    const speed = v.length(), river=this.water
    // Only a slide picks up the current. Releasing the controls lets a
    // bend carry the rider. Carving, braking and jumping detach at once.
    if (this.flowing && (this.riding || (river.x*v.x+river.y*v.y)>.64*speed)) {
      this.riding=true
      const across=clamp((river.x*river.w-river.y*river.z)*4.7,-2.8,2.8)
      const downstream=max(5.25,min(9.1,5.9-2.7*this.grade))
      const vx=river.x*downstream-river.y*across, vz=river.y*downstream+river.x*across
      v.set(damp(v.x,vx,16,dt),damp(v.y,vz,16,dt))
      this.glide=.73
      return
    }
    this.riding=false
    // Keep momentum after letting go. Lean to carve, pull back to brake.
    let turn = 0, brake = 0
    if (input.lengthSq() > .01) {
      const angle = atan2(v.cross(input),v.dot(input))
      brake = smoothstep(abs(angle),1.82,2.91)
      turn = clamp(angle*4,-1.78,1.78)*dt*(1-brake)
    }
    const resistance = (this.gifts.left.glide>0 ? 1.06 : 3.38) + .121*speed + 11*brake + 7.6*this.grade
    const next = clamp(speed-dt*resistance,0,13)
    const scale = next/speed, c = cos(turn)*scale, s = sin(turn)*scale
    v.set(v.x*c-v.y*s,v.x*s+v.y*c)
    this.glide -= dt*(1+.44*this.grade)
  }

  advance(dt: number, p: Vector3, shore: Shore, input: Vector2, launch: boolean, jump: boolean, leaping: boolean) {
    const v = this.velocity
    // A steep landing still allows traversing or walking down, but cannot
    // reset the jump or grant another takeoff by stepping off its edge.
    if (this.grounded) this.footing=shore.walkable
    this.jumped=jump && this.canJump && shore.headroom(p,.09)>=.09
    this.secondJump=this.jumped && this.airborne && this.grace===0
    if (this.jumped) {
      if (this.secondJump) this.echoed=true
      // Redirect part of an uphill run into lift. Otherwise the rising
      // ground immediately catches a fast jump on the steeper banks.
      const uphill=this.grounded ? clamp(shore.uphill(v.x,v.y),0,6) : 0
      this.vertical=9.18+.67*this.run+(this.sliding ? .38 : 0)+.48*uphill
      v.multiplyScalar(1-.04*uphill)
      this.airborne=true
      this.glide=this.grace=0
    } else if (launch) {
      this.glide = this.gifts.left.glide>0 ? 2.26 : 1.24
      if (this.flowing) { this.riding=true; v.set(this.water.x,this.water.y).multiplyScalar(5.6) }
      else {
        if (v.lengthSq()<.81) {
          if (input.lengthSq()>.01) v.copy(input)
          else v.set(sin(this.heading),-cos(this.heading))
        }
        v.setLength(max(7.6,v.length()+1.48))
      }
    }
    if (this.sliding) this.skim(dt,input)
    else {
      const sprint = input.lengthSq() > WALK_SPEED*WALK_SPEED+.01
      // Keep the slide's momentum off the lip. With no input the viscous
      // air slows the walker only a little; a turn still has authority.
      const response = this.grounded ? sprint ? 6.1 : 10.5 : input.lengthSq()<.01 ? .28 : 3.4
      const a = 1-exp(-response*dt)
      // Ease uphill drive over the last stretch (35–49 degrees). This is
      // a speed target, never the collision limit, and leaves traverses free.
      const climb = .42*max(this.grade,0)+.8*smoothstep(this.grade,.7,1.15)
      const slope = this.airborne ? 1 : 1/(1+climb) + (sprint ? .11*max(0,-this.grade) : 0)
      v.multiplyScalar(1-a).addScaledVector(input,slope*a)
    }

    // Keep each height sample inside a step even at the maximum speed on a
    // long frame. A bridge still wins only when it is below stepping height.
    const x=p.x, y=p.y, z=p.z
    const n = max(1,Math.ceil(max(v.length(),abs(this.vertical))*dt/.16)), h = dt/n
    const strolling=!this.sliding && input.lengthSq()<WALK_SPEED*WALK_SPEED+.01
    this.landing = 0
    for (let i=0; i<n; i++) {
      const dy=(this.vertical-.5*GRAVITY*this.weight*h)*h, u=p.x, w=p.z
      let dx=v.x*h, dz=v.y*h
      // High up on the leaves a walk follows them. A jump or a sprint gets
      // off anywhere.
      const over=strolling && !this.airborne && p.y-shore.bedHeight>=EDGE
        ? shore.underfoot?.hold?.(u+dx,p.y,w+dz,this.inward) : undefined
      if (over!==undefined && over>0) {
        const step=hypot(dx,dz), back=min(over,step)
        dx+=this.inward.x*back; dz+=this.inward.y*back
        // The path is tight. Whatever points along it goes on at full pace.
        const pace=min(2.2,step/max(1e-6,hypot(dx,dz)))
        dx*=pace; dz*=pace
      }
      let surface = shore.slide(p,dx,dz,this.airborne,dy)
      if (over!==undefined && p.y-surface>=EDGE) surface=this.keep(p,u,w,dx,dz,shore)
      if (!this.airborne && p.y-surface>.32) {
        this.airborne=true
        this.grace=this.footing ? .115 : 0
        this.glide=0
      }
      this.footing=shore.walkable
      if (!this.airborne) {
        p.y=surface
        continue
      }
      this.grace=max(0,this.grace-h)
      this.vertical-=GRAVITY*this.weight*h
      if (dy>0) {
        const rise=shore.headroom(p,dy)
        p.y+=rise
        if (rise<dy) this.vertical=0
      } else p.y+=dy
      if (p.y<=surface) {
        p.y=surface
        // A fast rising bank can meet the soles during push-off. Let the
        // walker clear it rather than consuming the jump on the first frame.
        if (this.jumped && this.vertical>0) continue
        // Even a soft touch right at the apex has a single contact frame.
        this.landing=.05+.95*smoothstep(-this.vertical,1.35,10.6)
        // A taut petal returns more than it was given: once by itself, then
        // only to somebody who pushes off again. Otherwise it swings out.
        const spring=this.vertical<-3 && shore.underfoot?.bounce?.(p.x,p.z)
        if (spring) {
          this.echoed=false
          this.vertical=leaping || !this.bounced ? min(spring,3.1-1.13*this.vertical) : -.74*this.vertical
          this.bounced=true
          continue
        }
        this.vertical=this.grace=0
        this.airborne=this.bounced=this.echoed=false
      }
    }
    this.align(shore.support,this.landing ? 0 : dt)
    const dx=p.x-x, dz=p.z-z, travel=hypot(dx,dz), speed=travel/dt
    v.set(dx/dt,dz/dt)
    if (speed<2.55) this.glide=0
    if (!this.sliding || !this.grounded) this.riding=false
    const grade = this.grounded && travel>.003 && !this.landing ? clamp((p.y-y)/travel,-.85,1.15) : 0
    this.grade = damp(this.grade,grade,7,dt)
    this.pace = damp(this.pace,min(1,speed*.43),12,dt)
    // Let the stride lengthen as the velocity builds. Too much lag here
    // squeezes the first two running steps into a very fast shuffle.
    const running=smoothstep(speed,WALK_SPEED-.08,SPRINT_SPEED-.58)
    this.run = damp(this.run,running,running>this.run ? 19 : 11,dt)
    this.slide = damp(this.slide,this.sliding ? 1 : 0,this.sliding ? 21 : 12,dt)
    if (this.pace<.001) this.pace=0
    if (this.run<.001) this.run=0
    if (this.slide<.001) this.slide=0
    // Begin a pivot while braking into a reversal. Waiting for velocity to
    // change sign would leave the torso facing away as the next step lands.
    if (travel>.0001) {
      const pivot=this.grounded && !this.sliding && dx*input.x+dz*input.y<0
      const delta=(pivot ? atan2(input.x,-input.y) : atan2(dx,-dz))-this.heading
      const arc=atan2(sin(delta),cos(delta))
      const limit=11.8-3.3*this.run
      const goal=clamp(arc*10.8,-limit,limit)
      const decay=1-exp(-34*dt)
      this.heading+=goal*dt+(this.turnRate-goal)*(decay/34)
      this.turnRate+=(goal-this.turnRate)*decay
    } else this.turnRate=0
    this.bank=damp(this.bank,clamp(this.turnRate/3.3,-1,1),7.2,dt)
    this.step=false
    if (this.grounded && !this.sliding) {
      // Count only travel along the sole, including the short backstep
      // under a pivot. A retreat loads at toe-off, not at heel strike.
      const forward=dx*sin(this.heading)-dz*cos(this.heading)
      const strike=forward<0 ? 2*PI*stance(this.run) : 0
      const last=floor((this.stride-strike)/PI)
      this.stride+=forward*2*PI/strideLength(this.run)
      this.step=speed>.093 && floor((this.stride-strike)/PI)!==last
    }
    return travel
  }
}
