import {
  Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, MathUtils, Mesh, ShaderMaterial, Sphere, Vector3,
  type Texture, type Vector2, type Vector4,
} from 'three'
import vertexShader from './glsl/lens.vert.glsl?raw'
import fragmentShader from './glsl/lens.frag.glsl?raw'
import { sweepDrop } from './drops'
import type { Walk } from './walk'

const { cos, exp, max, min, sin, sqrt, PI }=Math
const tau=2*PI, goldenAngle=2.399963229728653
const spiral=32, spray=spiral+24, scoops=6, stride=20
const off=0, held=1, released=2, crown=3

// Positions stay in the absolute double-precision frame until the instance upload.
class Pearl {
  readonly birth=new Vector3()
  readonly p=new Vector3()
  readonly v=new Vector3()
  state=off
  level=0
  minor=false
  radius=0
  size=0
  fade=0
  stretch=0
  seed=0
  phase=0
  rate=0
  accent=0
  age=0
  life=0
  tier=0
  angle=0
  bob=0
  delay=0
  falling=0
  settle=0

  rise(state: number, radius: number, seed: number, phase: number) {
    this.state=state
    this.size=radius
    this.seed=seed
    this.phase=phase*tau
    this.age=this.delay=this.falling=this.settle=0
    this.p.copy(this.birth)
    this.level=this.birth.y
  }

  release(delay: number) {
    this.state=released
    this.delay=delay
    // A just-detached bead must not swell back up to its adult size on contact.
    this.size=this.radius
  }
}

class Tinted extends Pearl {
  readonly dye=new Color(0)
}

// A new stroke or shower must never steal an in-flight delivery.
class Scoop extends Tinted {
  readonly goal=new Vector3()
  pinch=0
}

export class Lenses {
  private readonly cups=Array.from({length:scoops},()=>new Scoop())
  private readonly pool=[
    ...Array.from({length:spiral},()=>new Pearl()),
    ...Array.from({length:spray-spiral},()=>new Tinted()),
    ...this.cups,
  ]
  private readonly data=new InstancedInterleavedBuffer(new Float32Array((this.pool.length+scoops)*stride),stride).setUsage(DynamicDrawUsage)
  private readonly anchor=new Vector3()
  private readonly prevTouch=new Vector3()
  private readonly handSpeed=new Vector3()
  private readonly delta=new Vector3()
  private readonly target=new Vector3()
  private readonly reduced={value:0}
  private readonly seed: number
  private rng: number
  private touching=false
  private stirring=false
  private carried?: Scoop
  private cup=0
  private next=0
  private cursor=0
  private angle=0
  readonly mesh: Mesh<InstancedBufferGeometry,ShaderMaterial>

  constructor(background: Texture, pixel: Vector2, seed: number) {
    this.rng=this.seed=seed
    const g=new InstancedBufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0],3))
    g.setIndex([0,1,2,0,2,3])
    g.setAttribute('aPos',new InterleavedBufferAttribute(this.data,3,0))
    g.setAttribute('aVel',new InterleavedBufferAttribute(this.data,3,3))
    g.setAttribute('aParams',new InterleavedBufferAttribute(this.data,4,6))
    g.setAttribute('aAnim',new InterleavedBufferAttribute(this.data,4,10))
    g.setAttribute('aOrigin',new InterleavedBufferAttribute(this.data,3,14))
    g.setAttribute('aDye',new InterleavedBufferAttribute(this.data,3,17))
    this.mesh=new Mesh(g,new ShaderMaterial({vertexShader,fragmentShader,
      uniforms:{uGlass:{value:background},uPixel:{value:pixel},uReduced:this.reduced},
    }))
    // Only the main camera sees layer 2. Draw after the veil so its two moving
    // curtains, not just the sky behind them, pass through each glass core.
    this.mesh.layers.set(2)
    this.mesh.renderOrder=7
    g.boundingSphere=new Sphere()
    this.reset()
  }

  reset() {
    this.rng=this.seed
    for (const bead of this.pool) bead.state=off
    this.touching=this.stirring=false
    this.carried=undefined
    this.cursor=this.cup=0
    this.angle=this.random()*tau
    this.mesh.geometry.instanceCount=0
    this.mesh.visible=false
  }

  private random() {
    let t=this.rng=(this.rng+0x6d2b79f5)>>>0
    t=Math.imul(t^(t>>>15),t|1)
    t^=t+Math.imul(t^(t>>>7),t|61)
    return ((t^(t>>>14))>>>0)/4294967296
  }

  private slot(from: number, to: number) {
    let best=this.pool[from], score=-Infinity
    for (let i=from;i<to;i++) {
      const b=this.pool[i]
      if (b.state===off) return b
      if (b.state===held) continue
      const rank=b.falling+(1-b.fade)*4
      if (rank>score) { score=rank; best=b }
    }
    return best
  }

  private scoop(walk: Walk, quiet: boolean) {
    const b=this.cups[this.cup]
    const {x,y,z}=walk.touch
    walk.paint.cancel(b.dye)
    b.dye.setRGB(0,0,0)
    if (!walk.paint.dip(x,y,z,b.dye)) return
    this.cup=(this.cup+1)%scoops
    this.carried=b
    b.birth.copy(walk.touch)
    b.rise(held,.372+this.random()*.035,this.random(),this.random())
    b.v.set(0,0,0)
    b.radius=.075
    b.fade=.2
    b.stretch=b.pinch=0
    b.rate=quiet ? .25 : .69
    b.accent=1
  }

  // Measure room from the picked surface, not from above a possible deck.
  private lift(b: Scoop, height: number, walk: Walk) {
    b.level=this.prevTouch.y
    const goal=b.goal.copy(this.prevTouch)
    goal.y+=height
    this.delta.copy(this.prevTouch).y+=.006
    if (sweepDrop(walk,this.delta,goal)) goal.y-=min(b.radius,(goal.y-b.level)*.36)
  }

  private carry(b: Scoop, dt: number, quiet: boolean, walk: Walk) {
    const {p,v,goal}=b
    const rise=MathUtils.smoothstep(b.age,0,.47)
    b.radius=b.size*(.27+.73*MathUtils.smoothstep(b.age,0,.34))
    b.fade=min(1,b.age/.09)
    // Bring the scoop just above a companion's ears. The upward sweep
    // still stops it below any solid overhang.
    const high=(quiet ? 1.08 : 1.36)+sin(b.phase*2.5)*(quiet ? .009 : .042)
    this.lift(b,.085+(high-.085)*rise,walk)
    // A little lateral slip is welcome; a buried pearl on a steep rise isn't.
    this.target.copy(p)
    const slip=this.delta.subVectors(p,goal).multiplyScalar(exp(-dt*(quiet ? 20 : 12)))
    slip.clampLength(0,quiet ? .18 : .45)
    slip.y=MathUtils.clamp(slip.y,-.14,.16)
    p.copy(goal).add(slip)
    p.y=max(p.y,this.prevTouch.y+.04)
    v.subVectors(p,this.target).divideScalar(dt).clampLength(0,4)
    const tension=max(b.age/.54,p.distanceTo(b.birth)/1.28)
    b.pinch=max(b.pinch,MathUtils.smoothstep(tension,.44,1))
    b.stretch+=((.43*(1-b.pinch)+min(.25,v.length()*.093))*(quiet ? .46 : 1)-b.stretch)*(1-exp(-dt*14))
  }

  private peel(quiet: boolean) {
    const b=this.slot(0,spiral), index=this.cursor++
    const minor=this.random()<.3
    const r=.04+this.random()*.11
    const a=this.angle+index*goldenAngle+(this.random()-.5)*.45
    b.birth.copy(this.prevTouch)
    b.birth.x+=cos(a)*r; b.birth.z+=sin(a)*r
    const radius=minor ? .03+this.random()*.034 : .038+this.random()*.052
    b.rise(held,radius,this.random(),this.random())
    b.minor=minor
    b.p.y+=.018
    b.v.set(cos(a)*.16,(.28+this.random()*.36)*(quiet ? .62 : 1),sin(a)*.16)
    b.v.x+=this.handSpeed.x*.35; b.v.z+=this.handSpeed.z*.35
    b.radius=radius*.16; b.fade=.05; b.stretch=quiet ? .12 : .34
    b.rate=(.92+this.random()*.48)*(quiet ? .32 : 1)
    b.life=6+this.random()*3.8
    b.tier=minor ? .16+this.random()*.38 : .18+(index*.37)%.8
    b.angle=index*goldenAngle+(minor ? PI*.85 : 0)+(this.random()-.5)*.38
    b.bob=this.random()*tau
  }

  private splash(at: Vector3, power: number, quiet: boolean, sx: number, sz: number, dye?: Color) {
    const count=Math.round(((quiet ? 5 : 8)+power*(quiet ? 4 : 8))*(dye ? .57 : 1))
    const angle=this.random()*tau, scale=(quiet ? .55 : 1)*(.52+.6*power)
    for (let i=0;i<count;i++) {
      const b=this.slot(spiral,spray) as Tinted
      if (dye) b.dye.copy(dye)
      else b.dye.setRGB(0,0,0)
      const a=angle+(i+(this.random()-.5)*.62)*tau/count
      const r=.08+this.random()*.09, speed=(1.10+this.random()*1.15)*scale
      const lead=(dye || power>.75) && i===0
      const dx=cos(a)*r, dz=sin(a)*r
      b.birth.set(at.x+dx,at.y+MathUtils.clamp(dx*sx+dz*sz,-r,r),at.z+dz)
      b.rise(crown,lead ? .056+this.random()*.016 : .022+this.random()*(.024+.012*power),this.random(),this.random())
      b.p.y+=.024
      b.v.set(cos(a)*speed,(.92+this.random()*.82)*scale,sin(a)*speed)
      b.radius=b.size*.35; b.fade=.25; b.stretch=.22
      b.rate=(1+this.random()*.6)*(quiet ? .35 : 1)
      b.accent=lead ? .45 : 0
    }
  }

  private steer(dt: number, walk: Walk, quiet: boolean) {
    // The shader's touch pressure lingers after pointer-up. A held gesture
    // doesn't: sample exactly once, keep the last hit across a gap in the sky.
    const stirring=walk.controls.stirring && !walk.studio.enabled
    const on=walk.pressing || (stirring && this.touching)
    const point=walk.pressing ? walk.touch : this.prevTouch
    if (stirring && !this.stirring && walk.pressing && walk.brush.pressure) this.scoop(walk,quiet)
    if (!stirring && this.carried) {
      const b=this.carried
      // Even releasing just after the hold threshold should finish the lift.
      if (b.age<.27) this.lift(b,.45,walk)
      b.release(b.age<.27 ? .21 : .12)
      b.size=max(.21,b.size)
      b.v.copy(this.handSpeed).multiplyScalar(.29)
      b.v.y=0
      this.carried=undefined
    }
    this.stirring=stirring && on
    const jump=this.prevTouch.distanceToSquared(point)>4.84
    if (this.touching && (!on || jump)) {
      for (const b of this.pool) if (b.state===held && b!==this.carried) {
        const height=MathUtils.clamp((b.p.y-b.birth.y)/1.1,0,1)
        b.release((height*.19+this.random()*.08)*(quiet ? .65 : 1))
      }
    }
    if (on) {
      if (!this.touching || jump) {
        this.anchor.copy(point)
        this.handSpeed.set(0,0,0)
        this.next=.035
      } else {
        const delta=this.delta.subVectors(point,this.anchor).multiplyScalar(1-exp(-dt*(quiet ? 12.5 : 8.8)))
        this.anchor.add(delta)
        this.handSpeed.lerp(delta.divideScalar(max(dt,.008)).clampLength(0,4.2),1-exp(-dt*10))
      }
      this.prevTouch.copy(point)
      const speed=Math.hypot(this.handSpeed.x,this.handSpeed.z)
      this.angle+=dt*((quiet ? .16 : .68)+min(.45,speed*(quiet ? .04 : .14)))
      this.next-=dt
      if (this.next<=0) {
        let count=0
        for (let i=0;i<spiral;i++) if (this.pool[i].state===held) count++
        const cap=quiet ? 18 : 24
        if (count<cap && walk.pressing) this.peel(quiet)
        this.next=(.09+.13*count/cap)*(quiet ? 1.45 : 1)*(.82+this.random()*.36)
      }
    }
    this.touching=on
  }

  // Each height has a different angular speed. Neighbours repel over a short
  // distance, then pull into temporary pairs further out in the spiral.
  private swirl(h: number, time: number, pressure: number, quiet: boolean) {
    const tiltX=sin(time*(quiet ? .14 : .34))*(quiet ? .05 : .18)
    const tiltZ=cos(time*(quiet ? .11 : .29))*(quiet ? .05 : .18)
    for (let i=0;i<spiral;i++) {
      const b=this.pool[i]
      if (b.state!==held) continue
      const {tier:t,minor}=b
      const a=b.angle+this.angle*(1-.38*t)-(minor ? .35*t : 0)
      const asym=1+.22*sin(a-this.angle*.4+b.seed*3)
      const reach=(minor ? .16+.26*t : .22+.36*t*t+.52*t)*asym
      const height=minor ? .18+.34*t : .24+.86*t
      const breathe=sin(time*(quiet ? .45 : 1.05)+b.bob)*.055*(quiet ? .35 : 1)
      const rise=MathUtils.smoothstep(b.age,0,.7)
      const r=max(.06,reach*(.85+.3*pressure)*(.22+.78*rise))
      this.target.set(cos(a)*r+tiltX*t,(height*(quiet ? .58 : 1)+breathe)*rise+.08*(1-rise),sin(a)*r+tiltZ*t)
        .add(this.anchor).sub(b.p)
      const spring=(6.4+3*(1-t))*(quiet ? .78 : 1)
      b.v.multiplyScalar(exp(-h*4.2)).addScaledVector(this.target,spring*h)
        .addScaledVector(this.handSpeed,(.28+.22*t)*h)
    }
    for (let i=0;i<spiral;i++) {
      const a=this.pool[i]
      if (a.state!==held) continue
      for (let j=i+1;j<spiral;j++) {
        const b=this.pool[j]
        if (b.state!==held) continue
        const diff=this.delta.subVectors(b.p,a.p), d2=diff.lengthSq()
        const sep=(a.size+b.size)*1.48+.04, range=sep*3.1
        if (d2>range*range || d2<1e-8) continue
        const d=sqrt(d2)
        let force=(d/sep-1)*(quiet ? 2.4 : 3.6)
        if (d>=sep) {
          const wave=sin(time*(quiet ? .25 : .62)+a.seed*17.3+b.seed*29.1)
          if (wave<=.12) continue
          const u=(d-sep)/(range-sep)
          force=wave*u*(1-u)*4*(quiet ? .28 : .92)
        }
        diff.multiplyScalar(force*h/d)
        a.v.add(diff)
        b.v.sub(diff)
      }
    }
  }

  // Finish the last few centimetres of hand slip before letting gravity take
  // over. The release column belongs to the final pick, never to the pickup.
  private fall(b: Pearl, dt: number, quiet: boolean, walk: Walk) {
    const {p,v}=b
    const splash=b.state===crown, hero=b instanceof Scoop
    b.falling+=dt
    const before=this.delta.copy(p)
    if (hero) {
      if (b.falling-dt<b.delay) {
        p.lerp(b.goal,min(1,dt/max(.00001,b.delay-b.falling+dt)))
        b.radius=min(b.size,b.radius+dt*.87)
        b.fade=min(1,b.fade+dt*9)
        b.pinch=max(b.pinch,MathUtils.smoothstep(b.falling,0,b.delay))
        return false
      }
      v.y-=dt*(quiet ? 5.8 : 7.2)
      p.y+=dt*v.y
      // Sweep to the advancing lip, not the already submerged centre.
      p.y-=.79*b.radius
    } else {
      if (splash) {
        const drag=exp(-dt*.92)
        v.x*=drag; v.z*=drag; v.y-=dt*(quiet ? 6.4 : 9)
        const grow=min(1,b.age/.045)
        b.radius=b.size*(.35+.65*grow)
        b.fade=min(grow,1-max(0,b.falling-2.5)*3.5)
      } else if (b.falling<b.delay) v.multiplyScalar(exp(-dt*3.8))
      else {
        v.y-=dt*(quiet ? 3.1 : 4.25)
        v.multiplyScalar(exp(-dt*1.28))
      }
      p.addScaledVector(v,dt)
    }
    const hit=sweepDrop(walk,before,p)
    if (!hit) {
      if (hero) p.y+=.79*b.radius
      return false
    }
    b.level=p.y
    if (hero && hit==='bloom' && v.y<=0) walk.paint.onFeed?.(p.x,p.y,p.z,b.dye)
    if ((hit==='bed' || hit==='pool') && v.y<=0 && walk.world.shore.normal.y>0) {
      if (hero) {
        const {dye}=b
        const normal=walk.world.shore.normal
        // Only the parent pearl raises a crown. Its children can make a
        // small pressure mark on their own return, never another crown.
        this.splash(p,.48,quiet,-normal.x/normal.y,-normal.z/normal.y,dye)
        walk.paint.stamp('pearl',p.x,p.y,p.z,v.x,v.z,.67+.7*b.size,.9,
          dye.r+dye.g+dye.b>0 ? dye : undefined)
      } else if (b.size>=(splash ? .054 : .076) && v.y<-.34) {
        walk.paint.stamp('spray',p.x,p.y,p.z,v.x,v.z,.15+b.size,.12+.08*min(1,-v.y))
      }
    }
    return true
  }

  // Pressure is emitted at each real bed contact. Only the strongest glass
  // bead is returned for sound; a spray return cannot launch another burst.
  update(dt: number, time: number, origin: Vector3, touch: Vector4, at: Vector3, power: number, quiet: boolean, walk: Walk) {
    if (!this.mesh.visible && !walk.pressing && !this.touching && !power) return
    this.reduced.value=Number(quiet)
    this.steer(dt,walk,quiet)
    if (power>0) this.splash(at,.25+.75*power,quiet,walk.motion.incline.x,walk.motion.incline.y)
    if (this.touching) this.swirl(dt,time,MathUtils.clamp((touch.w-.5)*2,0,1),quiet)
    const stretch=1-exp(-dt*11), data=this.data.array
    const bounds=this.mesh.geometry.boundingSphere!.makeEmpty()
    let padding=0
    let n=0, hit: Pearl | undefined
    for (const b of this.pool) {
      if (b.state===off) continue
      const {p,v}=b, hero=b instanceof Scoop
      b.age+=dt
      b.phase+=dt*b.rate
      if (b.state===held) {
        if (hero) this.carry(b,dt,quiet,walk)
        else {
          p.addScaledVector(v,dt)
          const grow=MathUtils.smoothstep(b.age,0,.34)
          const breath=sin(time*(quiet ? .65 : 1.6)+b.seed*tau)*(quiet ? .018 : .055)
          b.radius=b.size*(.14+.86*grow)*(1+breath)
          b.fade=min(1,b.age/.14)
          const peel=max(0,1-b.age/.42)*(quiet ? .14 : .38)
          const pulse=sin(b.phase*1.15)*(quiet ? .02 : .065)
          b.stretch+=(peel+pulse+min(.24,v.length()*.12)*(quiet ? .35 : 1)-b.stretch)*stretch
          if (b.age>=b.life) b.release(0)
        }
      } else {
        const splash=b.state===crown
        const joined=!b.settle && this.fall(b,dt,quiet,walk)
        if (joined || b.settle>0) {
          if (joined && !splash && (!hit || b.size>hit.size)) hit=b
          b.settle+=dt
          const t=b.settle/(splash ? .12 : hero ? .34 : .24)
          if (t>=1) { b.state=off; continue }
          b.radius=b.size*(1-(splash ? .55 : .72)*t)
          b.fade=(1-t)**2
          b.stretch+=(-.32-b.stretch)*stretch
          p.y=b.level+b.radius*(hero ? .74*(1-t)**3 : .16)
        } else {
          const drop=splash ? min(.55,v.length()*.2-.06) : min(.68,.14+v.length()*.30)
          b.stretch+=(drop*(quiet ? .42 : 1)-b.stretch)*stretch
          if (!splash && b.falling>6) b.fade-=dt*3.5
          if (b.fade<=.004) { b.state=off; continue }
        }
      }
      const j=n++*stride
      this.delta.subVectors(p,origin).toArray(data,j)
      bounds.expandByPoint(this.delta)
      padding=max(padding,b.radius)
      v.toArray(data,j+3)
      data[j+6]=b.radius; data[j+7]=b.fade; data[j+8]=b.stretch; data[j+9]=Number(b.state===crown)
      data[j+10]=b.seed; data[j+11]=b.phase; data[j+12]=b.accent
      data[j+13]=b.settle ? 1 : MathUtils.clamp(1-(p.y-b.level)/.45,0,1)
      this.delta.subVectors(b.birth,origin).toArray(data,j+14)
      if (b instanceof Tinted) {
        data[j+17]=b.dye.r; data[j+18]=b.dye.g; data[j+19]=b.dye.b
        if (hero && b.pinch<1) {
          bounds.expandByPoint(this.delta)
          data.copyWithin(j+stride,j,j+stride)
          data[j+stride+8]=b.pinch
          data[j+stride+9]=2
          n++
        }
      } else data[j+17]=data[j+18]=data[j+19]=0
    }
    this.mesh.visible=n>0
    this.mesh.geometry.instanceCount=n
    if (n) {
      bounds.radius+=2.5*padding+.03
      this.data.needsUpdate=true
    }
    return hit
  }
}
