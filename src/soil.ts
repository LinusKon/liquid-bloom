import {
  Color, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, SphereGeometry, Vector3,
  type BufferAttribute, type IUniform, type Scene,
} from 'three'
import { species, type Cutting, type GardenPlot, type Planting } from './collection'
import { pinAt } from './meadow'
import { PLOT_RADIUS } from './habitat'
import { cellOf, hash, keyOf } from './space'
import type { Walk } from './walk'
import ink from './glsl/ink.glsl?raw'
import edgingVertex from './glsl/edging.vert.glsl?raw'
import edgingFragment from './glsl/edging.frag.glsl?raw'

const { sin, cos, abs, max, PI } = Math
const TAU = PI*2

// All six profiles start from one round section. Keep the parts of a plant
// contiguous: leaves share one root, and the cap shares its stem's footing.
function edging(g: InstancedBufferGeometry, seed: number) {
  const bubble = new SphereGeometry(1,9,7)
  g.setIndex(bubble.index)
  g.setAttribute('position',bubble.getAttribute('position'))
  const roots: number[] = [], forms: number[] = [], poses: number[] = []
  let sequence = 0
  const rand = () => hash(seed,++sequence,0x945a)/4294967296
  const agate=0, moss=1, leaf=2, stem=3, cap=4, root=5
  let x=0, z=0, delay=0
  function seat(angle: number, offset: number) {
    x = sin(angle)*(PLOT_RADIUS+offset)
    z = cos(angle)*(PLOT_RADIUS+offset)
    delay = 1.22+.26*rand()+.09*sin(5*angle)
  }
  function place(kind: number, angle: number, w: number, h: number, d: number, lift: number, hue: number) {
    roots.push(x,0,z)
    forms.push(w,h,d,kind)
    poses.push(angle,lift,hue,delay)
  }

  // Broken drifts, with wider gaps between them. X follows the bank and
  // positive Z points out of the garden until a sprig turns to face the sun.
  for (let i=0; i<26; i++) {
    const a = TAU*(i+.46*rand())/26
    const s = .71+.48*rand()
    seat(a,.065*rand()-.02)
    place(root,a+.42*rand()-.21,.42*s,.054*s,.047*s,0,rand())
    seat(a-.043,.01+rand()*.09)
    place(moss,a,.29*s,.104*s,.183*s,-.018,rand())
    seat(a,-.036+rand()*.10)
    place(agate,a-.38+rand()*.76,.19*s,(.09+.1*rand())*s,.145*s,.009,rand())
    const gravel = 2+Math.floor(rand()*4)
    for (let k=0; k<gravel; k++) {
      seat(a+.016+.079*rand(),-.19+rand()*.31)
      const r = (.03+.084*rand())*s
      place(agate,a+rand(),r,.78*r,.74*r,0,rand())
    }
    seat(a-.04,-.111)
    delay+=.23
    const fan = 4+Math.floor(rand()*3)
    for (let k=0; k<fan; k++) {
      const h = s*(.085+.104*rand())
      place(leaf,a+TAU*k/fan+.38*rand(),.33*h,h,.135*h,h-.028,rand())
    }
    if (i%3!==1) continue
    for (let k=0; k<3; k++) {
      const h = (.275-.063*k)*s, r = .37*h
      seat(a-.091+.026*k,k===1 ? .045 : -.093)
      delay+=.45
      const yaw = a+TAU*k/3, hue = rand()
      place(stem,yaw,.25*r,.58*h,.25*r,.42*h,hue)
      place(cap,yaw,r,.74*r,.94*r,h,hue)
    }
  }
  g.instanceCount=roots.length/3
  g.setAttribute('aRoot',new InstancedBufferAttribute(new Float32Array(roots),3))
  g.setAttribute('aForm',new InstancedBufferAttribute(new Float32Array(forms),4))
  g.setAttribute('aPose',new InstancedBufferAttribute(new Float32Array(poses),4))
}

// All banks share their immutable shapes. Only the height of each root and
// the bounding sphere depend on the local terrain and the sculpting history.
class Bank extends Mesh<InstancedBufferGeometry,ShaderMaterial> {
  private plot?: GardenPlot
  private revision = -1
  private readonly floors: number[]=[]

  constructor(material: ShaderMaterial, seed: number, source?: InstancedBufferGeometry) {
    const g=new InstancedBufferGeometry()
    super(g,material)
    if (!source) edging(g,seed)
    else {
      g.setIndex(source.index)
      g.instanceCount=source.instanceCount
      for (const name of ['position','aForm','aPose']) g.setAttribute(name,source.getAttribute(name))
      g.setAttribute('aRoot',source.getAttribute('aRoot').clone())
    }
    g.boundingSphere=new Sphere()
  }

  seat(walk: Walk, plot: GardenPlot) {
    const {world}=walk, {x,y,z}=plot
    this.visible=true
    this.position.set(x-world.origin.x,y,z-world.origin.z)
    if (this.plot===plot && this.revision===world.revision) return
    this.revision=world.revision
    // Only sample the roots again if one of their supports moved. A pour
    // elsewhere (or a settling pull) also advances the global revision.
    const reach=PLOT_RADIUS+.2, right=cellOf(x+reach), front=cellOf(z+reach)
    let moved=this.plot!==plot, k=0
    for (let j=cellOf(z-reach);j<=front;j++) for (let i=cellOf(x-reach);i<=right;i++) {
      const bed=world.cells.get(keyOf(i,j))!.surfaces[0]
      const p=bed.mesh.geometry.getAttribute('position') as BufferAttribute
      if (this.floors[k]!==p.id || this.floors[k+1]!==p.version) moved=true
      this.floors[k++]=p.id
      this.floors[k++]=p.version
    }
    if (!moved) return
    // Preserve the original garden's exact pattern, but vary its orientation
    // at later sites independently of the order in which cells were loaded.
    if (this.plot!==plot) {
      this.plot=plot
      this.rotation.y=plot.order===1 ? 0 : TAU*hash(walk.journal.seed,plot.order,0x7119)/4294967296
    }
    const c=cos(this.rotation.y), s=sin(this.rotation.y)
    const g=this.geometry, roots=g.getAttribute('aRoot')
    let span=0, height=0
    for (let i=0; i<g.instanceCount; i++) {
      const dx=roots.getX(i), dz=roots.getZ(i)
      if (!i || dx!==roots.getX(i-1) || dz!==roots.getZ(i-1)) {
        height=world.groundAt(x+(c*dx+s*dz),z+(c*dz-s*dx))-y
        span=max(span,abs(height))
      }
      roots.setY(i,height)
    }
    roots.needsUpdate=true
    g.boundingSphere!.radius=Math.hypot(PLOT_RADIUS+.82,span+1)
  }
}

// Each path is evaluated on the actual bed fragments, not a horizontal
// billboard. Four overlapping arrivals share one small block of uniforms.
const RUNNERS=4
const absorbed=new Color()
export function runnerUniforms() {
  return {uRunnerCount:{value:0},uRunners:{value:new Float32Array(12*RUNNERS)}}
}

class Runner {
  readonly source=new Vector3()
  readonly goal=new Vector3()
  readonly low=new Color()
  readonly high=new Color()
  from?: Cutting
  to!: Cutting
  fromPin?: Planting
  toPin!: Planting
  born=0
  duration=0

  // Pin identity matters: a plucked flower can already have a new seat
  // before the next render. Never drag its old connection to the new site.
  anchor(walk: Walk) {
    if (this.to.at!==this.toPin || !pinAt(this.toPin.pin!,walk.world,this.goal)) return false
    return !this.from || (this.from.at===this.fromPin && pinAt(this.fromPin!.pin!,walk.world,this.source))
  }

  start(walk: Walk, to: Cutting, origin: Cutting | Vector3) {
    this.born=walk.time
    this.to=to
    this.toPin=to.at!
    this.high.set(species[to.kind].tint)
    if (origin instanceof Vector3) {
      this.from=this.fromPin=undefined
      this.source.copy(origin)
      this.low.fromArray(to.sap!)
      this.high.lerp(this.low,.67)
    } else {
      this.from=origin
      this.fromPin=origin.at
      this.low.set(species[origin.kind].tint)
      if (origin.sap) this.low.lerp(absorbed.fromArray(origin.sap),.58)
      if (to.sap) this.high.lerp(absorbed.fromArray(to.sap),.58)
      if (this.low.equals(this.high)) this.high.set(species[to.kind].rim)
    }
    this.anchor(walk)
    const span=this.source.distanceTo(this.goal)
    this.duration=this.from ? Math.min(1.48,.53+.138*span) : .23+.246*span
    return this.duration
  }

  write(walk: Walk, data: Float32Array, k: number) {
    const age=walk.time-this.born, since=age-this.duration
    if (age<0 || since>1.9 || !this.anchor(walk)) return false
    const {origin}=walk.world
    data[k]=this.source.x-origin.x; data[k+1]=this.source.z-origin.z
    data[k+2]=this.goal.x-origin.x; data[k+3]=this.goal.z-origin.z
    this.low.toArray(data,k+4)
    data[k+7]=age/this.duration
    this.high.toArray(data,k+8)
    data[k+11]=since
    return true
  }
}

export class Soil {
  private readonly material: ShaderMaterial
  private readonly banks: Bank[]=[]
  private readonly runners: Runner[]=[]
  private running=0
  private active=0
  private nearby: readonly GardenPlot[]=[]
  private count=0
  private x=0
  private z=0

  constructor(private readonly scene: Scene, uniforms: Record<string,IUniform>, lighting: string) {
    this.material=new ShaderMaterial({
      uniforms,vertexShader:ink+edgingVertex,fragmentShader:lighting+edgingFragment,
    })
  }

  run(walk: Walk, to: Cutting, source: Cutting | Vector3) {
    let i=this.running
    if (i===RUNNERS) {
      i=0
      for (let j=1;j<RUNNERS;j++) if (this.runners[j].born<this.runners[i].born) i=j
    } else this.running++
    return (this.runners[i] ??= new Runner()).start(walk,to,source)
  }

  reset() {
    this.running=0
    this.material.uniforms.uRunnerCount.value=0
  }

  update(walk: Walk) {
    if (this.running) {
      const {uRunnerCount,uRunners}=this.material.uniforms
      if (walk.reduced) this.reset()
      for (let i=0;i<this.running;) {
        const runner=this.runners[i]
        if (runner.write(walk,uRunners.value,12*i)) i++
        else {
          this.runners[i]=this.runners[--this.running]
          this.runners[this.running]=runner
        }
      }
      uRunnerCount.value=this.running
    }
    const {journal,feet:{x,z},world}=walk, count=journal.collection.plots.length
    if (!count) return
    // Retain only a small neighbourhood. The last five metres cover walking
    // between queries; the edging itself has shrunk away at 32 m.
    if (this.count!==count || abs(x-this.x)>5 || abs(z-this.z)>5) {
      this.nearby=world.plotsIn(x-37,x+37,z-37,z+37)
      this.x=x; this.z=z; this.count=count
    }
    let active=0
    for (const plot of this.nearby) {
      if ((plot.x-x)**2+(plot.z-z)**2>=32*32) continue
      let bank=this.banks[active++]
      if (!bank) {
        bank=new Bank(this.material,journal.seed,this.banks[0]?.geometry)
        this.banks.push(bank)
        this.scene.add(bank)
      }
      bank.seat(walk,plot)
    }
    for (let i=active;i<this.active;i++) this.banks[i].visible=false
    this.active=active
  }
}
