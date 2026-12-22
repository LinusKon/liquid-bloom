import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Mesh, ShaderMaterial, Vector2,
  type IUniform, type Scene, type Vector3,
} from 'three'
import { pigment } from './current'
import type { Mass } from './form'
import { DYES, FALL, POND, shared, STRAND, type Course } from './rill'
import { NODE, type Pond, type Watershed } from './watershed'
import type { Float, World } from './world'
import ink from './glsl/ink.glsl?raw'
import pour from './glsl/pour.glsl?raw'
import vertex from './glsl/brook.vert.glsl?raw'
import fragment from './glsl/brook.frag.glsl?raw'

const { abs, cos, hypot, max, min, PI, sin, sqrt }=Math
// Nine points across the paint. Two more on either side lie on the ground and
// carry nothing but its contact shadow.
const CORE=9, SKIRT=2, SIDES=CORE+2*SKIRT
const PACE=1.75    // new paint finds its way faster than the settled stream

const BANDS=SIDES-3
interface Section { round: number; wrap: number; thick: number; land: number }
export interface BrookMaterials { strip: ShaderMaterial; pool: ShaderMaterial }

// One strip along a course: a lens on the ground, a sleeve around a strand
// and a closed thread in the air, with the same nine points across.
class Strip {
  readonly run=new Vector2(0,-1)
  readonly mesh: Mesh
  private readonly geometry=new BufferGeometry()
  private room=0
  x=0
  z=0

  constructor(private readonly scene: Scene, material: ShaderMaterial) {
    this.mesh=new Mesh(this.geometry,material)
    this.mesh.frustumCulled=false
    this.mesh.renderOrder=2.5
    this.mesh.visible=false
    // Streams come and go with the landscape. They share one material and
    // differ in nothing but where their head and tail are.
    this.mesh.onBeforeRender=()=>{
      material.uniforms.uRun.value=this.run
      material.uniformsNeedUpdate=true
    }
    this.reserve(4)
    scene.add(this.mesh)
  }

  remove() {
    this.scene.remove(this.mesh)
    this.geometry.dispose()
  }

  private reserve(nodes: number) {
    if (nodes<=this.room) return
    this.geometry.dispose()
    this.room=max(nodes,this.room*2)
    const n=this.room*SIDES
    for (const [name,size] of [['position',3],['normal',3],['flow',4],['dye',4],['film',1]] as const) {
      this.geometry.setAttribute(name,new BufferAttribute(new Float32Array(n*size),size))
    }
    const index=new Uint32Array((this.room-1)*BANDS*6)
    for (let i=0,k=0;i<this.room-1;i++) for (let j=0;j<SIDES-1;j++) {
      // The inner edge of the shadow is under the paint, not joined to it.
      if (j===SKIRT-1 || j===SIDES-SKIRT-1) continue
      const a=i*SIDES+j, b=a+SIDES
      index[k++]=a; index[k++]=b; index[k++]=a+1; index[k++]=a+1; index[k++]=b; index[k++]=b+1
    }
    this.geometry.setIndex(new BufferAttribute(index,1))
  }

  // How the paint sits at a node. In a channel it fills the hollow between
  // the banks; in the air it draws out as it speeds up.
  private section({at,up,kind,curve,time,n}: Course, i: number, shed: Watershed): Section {
    const k=kind[i]
    if (k===FALL) {
      const a=max(0,i-1), b=min(n-1,i+1)
      const d=hypot(at[3*b]-at[3*a],at[3*b+1]-at[3*a+1],at[3*b+2]-at[3*a+2])
      const speed=d/max(.01,time[b]-time[a])
      return {round:0,wrap:PI,thick:max(.075,min(.21,.27/sqrt(max(.6,speed)))),land:0}
    }
    if (k===STRAND) {
      const round=1/curve[i]
      return {round,wrap:max(.72,min(1.95,.68/round)),thick:.07,land:0}
    }
    if (k===POND) return {round:1.5,wrap:.3,thick:.015,land:0}
    const a=max(0,i-1), b=min(n-1,i+1)
    let tx=at[3*b]-at[3*a], tz=at[3*b+2]-at[3*a+2]
    const l=hypot(tx,tz) || 1
    tx/=l; tz/=l
    const x=at[3*i], z=at[3*i+2], h=at[3*i+1], e=.4
    const slope=-(up[3*i]*tz-up[3*i+2]*tx)/max(.2,up[3*i+1])
    const left=shed.height(x+tz*e,z-tx*e)-h-slope*e, right=shed.height(x-tz*e,z+tx*e)-h+slope*e
    const banks=Number.isFinite(left+right) ? max(0,min(.42,.5*(left+right))) : 0
    return {round:1.25+8*banks,wrap:(.55+.2*banks)/(1.25+8*banks),thick:.13+.75*banks,land:1}
  }

  lay(course: Course, shed: Watershed, origin: Vector3) {
    const {n,at,up,kind,time,dye}=course
    this.reserve(n)
    this.x=origin.x; this.z=origin.z
    const g=this.geometry
    const p=g.getAttribute('position').array, q=g.getAttribute('normal').array, f=g.getAttribute('flow').array
    const most=g.getAttribute('dye').array, film=g.getAttribute('film').array
    let last: Section | undefined, run=0
    // On level paint a stream fans out and is gone.
    const loose=course.end==='sea' || course.end==='pond' || course.end==='edge'
    for (let i=0;i<n;i++) {
      const a=max(0,i-1), b=min(n-1,i+1)
      let tx=at[3*b]-at[3*a], ty=at[3*b+1]-at[3*a+1], tz=at[3*b+2]-at[3*a+2]
      const l=hypot(tx,ty,tz) || 1
      tx/=l; ty/=l; tz/=l
      let nx=up[3*i], ny=up[3*i+1], nz=up[3*i+2]
      if (kind[i]===FALL) {
        // The upper side of a thread is the one that faced the sky before
        // it tipped over the edge. This keeps the sleeve from twisting.
        const down=abs(ty)
        nx*=down; ny=1-down; nz*=down
      }
      const along=nx*tx+ny*ty+nz*tz
      nx-=tx*along; ny-=ty*along; nz-=tz*along
      const s=hypot(nx,ny,nz)
      if (s<.001) { nx=0; ny=1; nz=0 } else { nx/=s; ny/=s; nz/=s }
      const bx=ty*nz-tz*ny, by=tz*nx-tx*nz, bz=tx*ny-ty*nx
      let c=this.section(course,i,shed)
      // Ease from one support to the next over a couple of nodes.
      if (last) c={round:.5*(c.round+last.round),wrap:.5*(c.wrap+last.wrap),thick:.5*(c.thick+last.thick),land:.5*(c.land+last.land)}
      last=c
      // It gathers behind every small rise and pulls thin after it.
      if (i) run+=hypot(at[3*i]-at[3*i-3],at[3*i+1]-at[3*i-2],at[3*i+2]-at[3*i-1])
      const gather=1+c.land*(.24*sin(1.9*run+.7*sin(.83*run))+.13*sin(4.7*run+1.3))
      const left=loose ? min(1,(time[n-1]-time[i])/1.9) : 1
      c={...c,wrap:c.wrap*gather*(1+.9*c.land*(1-left)**2),thick:c.thick*(.55+.45*gather)*sqrt(left)}
      const x=at[3*i]-origin.x, y=at[3*i+1], z=at[3*i+2]-origin.z
      const half=(c.round+c.thick)*sin(min(PI/2,c.wrap))
      for (let s=0;s<2*SKIRT;s++) {
        const side=s<SKIRT ? -1 : 1, out=s===0 || s===2*SKIRT-1
        const k=i*SIDES+(s<SKIRT ? s : CORE+s)
        const px=at[3*i]+side*bx*(half*(out ? 1 : .86)+(out ? .34 : 0)), pz=at[3*i+2]+side*bz*(half*(out ? 1 : .86)+(out ? .34 : 0))
        const h=c.land>.6 ? shed.height(px,pz) : NaN, on=h===h
        p[3*k]=on ? px-origin.x : x; p[3*k+1]=on ? h+.012 : y; p[3*k+2]=on ? pz-origin.z : z
        q[3*k]=0; q[3*k+1]=1; q[3*k+2]=0
        f[4*k]=time[i]; f[4*k+1]=side*(out ? 3 : 2); f[4*k+2]=0; f[4*k+3]=on ? 1 : 0
        film[k]=0
        for (let e=0;e<4;e++) most[4*k+e]=dye[DYES*i+e]
      }
      for (let j=0;j<CORE;j++) {
        const v=2*j/(CORE-1)-1, angle=v*c.wrap, u=sin(angle), w=cos(angle)
        const closed=c.wrap/PI, lens=(1-v*v)*(1-closed*closed)+closed*closed
        const thick=c.thick*sqrt(max(0,lens))-(1-lens)*.02
        const mx=nx*w+bx*u, my=ny*w+by*u, mz=nz*w+bz*u, r=c.round+thick
        const k=i*SIDES+SKIRT+j
        p[3*k]=x-nx*c.round+mx*r; p[3*k+1]=y-ny*c.round+my*r; p[3*k+2]=z-nz*c.round+mz*r
        // Paint between this point and whatever carries it.
        const bed=c.land>.6 ? shed.height(p[3*k]+origin.x,p[3*k+2]+origin.z) : NaN
        // The path to a pond's outlet tracks time, not a thread laid on
        // top of the pool. End the two strips inside the wet margin.
        film[k]=kind[i]===POND ? -.09 : bed===bed ? p[3*k+1]-bed : closed>.9 ? 1 : c.thick*lens
        q[3*k]=mx; q[3*k+1]=my; q[3*k+2]=mz
        f[4*k]=time[i]; f[4*k+1]=v; f[4*k+2]=thick; f[4*k+3]=c.land
        for (let e=0;e<4;e++) most[4*k+e]=dye[DYES*i+e]
      }
    }
    for (const name of ['position','normal','flow','dye','film']) {
      const attribute=g.getAttribute(name) as BufferAttribute
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0,n*SIDES*attribute.itemSize)
      attribute.needsUpdate=true
    }
    g.setDrawRange(0,(n-1)*BANDS*6)
    this.mesh.visible=true
  }
}

const spot=(gx: number, gz: number)=>(gx+0x8000)*0x10000+gz+0x8000

// A standing pool behind a dam, in a dug basin or a natural hollow. Thick
// paint bears weight: the surface lifts whoever stands in it while it fills.
class Pool implements Float {
  readonly mass: Mass
  readonly x: number
  readonly z: number
  readonly color: Color
  level: number
  fill: number
  private readonly wet=new Set<number>()

  constructor(private readonly world: World, readonly pond: Pond, readonly time: number, course: Course,
    shed: Watershed, material: ShaderMaterial, fill: number) {
    const {nodes,level}=pond, index=new Map<number,number>()
    const x0=world.origin.x, z0=world.origin.z
    for (let i=0;i<nodes.length;i+=2) this.wet.add(spot(nodes[i],nodes[i+1]))
    let low=Infinity, x=nodes[0], z=nodes[1]
    const p: number[]=[], flow: number[]=[], faces: number[]=[]
    const vertex=(gx: number, gz: number) => {
      const key=spot(gx,gz)
      let k=index.get(key)
      if (k===undefined) {
        const h=shed.height(gx*NODE,gz*NODE)
        if (h<low && this.wet.has(key)) { low=h; x=gx; z=gz }
        index.set(key,k=p.length/3)
        p.push(gx*NODE-x0,level,gz*NODE-z0)
        flow.push(time,0,h===h ? level-h : 0,0)
      }
      return k
    }
    const done=new Set<number>()
    for (let i=0;i<nodes.length;i+=2) for (let a=-1;a<=0;a++) for (let b=-1;b<=0;b++) {
      const gx=nodes[i]+a, gz=nodes[i+1]+b, key=spot(gx,gz)
      if (done.has(key)) continue
      done.add(key)
      const k=vertex(gx,gz), l=vertex(gx+1,gz), m=vertex(gx,gz+1), o=vertex(gx+1,gz+1)
      faces.push(k,m,l,l,m,o)
    }
    let entry=0
    while (entry<course.n-1 && course.time[entry]<time) entry++
    this.x=x*NODE; this.z=z*NODE
    this.color=pigment(course.dye,entry,new Color())
    const n=p.length/3, normal=new Float32Array(3*n), dye=new Float32Array(4*n)
    for (let i=0;i<n;i++) {
      normal[3*i+1]=1
      for (let e=0;e<4;e++) dye[4*i+e]=course.dye[DYES*entry+e]
    }
    const g=new BufferGeometry()
    g.setAttribute('position',new BufferAttribute(Float32Array.from(p),3))
    g.setAttribute('normal',new BufferAttribute(normal,3))
    g.setAttribute('flow',new BufferAttribute(Float32Array.from(flow),4))
    g.setAttribute('dye',new BufferAttribute(dye,4))
    g.setIndex(faces)
    g.computeBoundingSphere()
    this.mass=world.raise(g,x0,z0,'pool',material)
    this.mass.mesh.renderOrder=2.4
    world.floats.add(this)
    this.fill=fill
    this.level=level
    this.settle()
  }

  settle() {
    this.mass.mesh.position.y=-(1-this.fill)*(this.pond.depth+.09)
    this.level=this.pond.level+this.mass.mesh.position.y
  }

  get depth() { return max(0,this.pond.depth+this.mass.mesh.position.y) }

  holds(x: number, z: number) { return this.wet.has(spot(Math.round(x/NODE),Math.round(z/NODE))) }

  remove() {
    this.world.floats.delete(this)
    this.world.remove(this.mass)
  }
}

export function brookMaterials(uniforms: Record<string,IUniform>, lighting: string): BrookMaterials {
  // Blended, but drawn among the opaque skins: the threads of the curtain
  // refract whatever is already in the picture when their turn comes.
  const make=(own: Record<string,IUniform>, defines: Record<string,number>) => new ShaderMaterial({
    uniforms:{...uniforms,...own}, defines, side:DoubleSide, blending:CustomBlending,
    vertexShader:ink+vertex, fragmentShader:lighting+pour+fragment,
  })
  return {strip:make({uRun:{value:new Vector2()}},{}),pool:make({},{POOL:1})}
}

// An identical course can still carry a new dye, or flood a wider basin.
function samePaint(a: Course,b: Course) {
  if (a.bloom!==b.bloom || a.end!==b.end || a.ponds.length!==b.ponds.length) return false
  for (let i=0;i<DYES*a.n;i++) if (a.dye[i]!==b.dye[i]) return false
  for (let i=0;i<a.n;i++) if (a.time[i]!==b.time[i] || a.curve[i]!==b.curve[i]) return false
  for (let i=0;i<a.ponds.length;i++) {
    const p=a.ponds[i], q=b.ponds[i]
    if (p.level!==q.level || p.depth!==q.depth || p.nodes.length!==q.nodes.length) return false
    for (let j=0;j<p.nodes.length;j++) if (p.nodes[j]!==q.nodes[j]) return false
  }
  return true
}

// The visible stream of one source. A new course keeps the paint that is
// already under way; what the change has cut off runs dry behind its tail.
export class Brook {
  private live: Strip
  private dry: Strip
  private pools: Pool[]=[]
  course?: Course
  front=0
  private drained?: Course

  constructor(scene: Scene, private readonly world: World, private readonly shed: Watershed,
    private readonly materials: BrookMaterials) {
    this.live=new Strip(scene,materials.strip)
    this.dry=new Strip(scene,materials.strip)
  }

  // Whether the head of the paint has come all the way.
  get arrived() { return !!this.course && this.front>=this.course.time[this.course.n-1] }

  set(course: Course | undefined, instant: boolean) {
    const before=this.course, {origin}=this.world
    let kept=0
    if (before && course) {
      const n=shared(before,course)
      kept=n ? before.time[n-1] : 0
      // Nothing moved: keep the strip, its pools and the running head.
      if (n===before.n && n===course.n && samePaint(before,course)) return
    }
    if (before && !this.drained && this.front>kept+.4) {
      // Let the abandoned branch run out. During a live stroke only the
      // first one matters; each further preview replaces an unseen course.
      const strip=this.dry
      this.dry=this.live
      this.live=strip
      this.dry.run.set(this.front,course ? kept : 0)
      this.drained=before
    }
    this.course=course
    this.world.currents.change(this,course)
    if (!course) {
      this.live.mesh.visible=false
      this.front=0
      this.drain([])
      return
    }
    this.front=instant ? course.time[course.n-1]+9 : min(this.front,kept)
    this.live.lay(course,this.shed,origin)
    this.live.run.set(this.front,-9)
    this.drain(course.ponds,instant)
  }

  // Match pools by their place, so a dam raised by a few centimetres lifts
  // the same water instead of emptying and refilling it.
  private drain(ponds: Pond[], full=false) {
    const {course}=this, before=this.pools
    this.pools=[]
    for (const pond of ponds) {
      const old=before.find(({pond:{nodes}})=>hypot(nodes[0]-pond.nodes[0],nodes[1]-pond.nodes[1])*NODE<2.4)
      let time=course!.time[course!.n-1]
      for (let i=0;i<course!.n;i++) {
        if (hypot(course!.at[3*i]-pond.nodes[0]*NODE,course!.at[3*i+2]-pond.nodes[1]*NODE)<1) { time=course!.time[i]; break }
      }
      const depth=pond.depth+.09
      const fill=full ? 1 : old ? max(0,min(1,1-(pond.level-old.level)/depth)) : 0
      this.pools.push(new Pool(this.world,pond,time,course!,this.shed,this.materials.pool,fill))
    }
    for (const pool of before) pool.remove()
  }

  update(dt: number) {
    const {course,world:{origin}}=this
    if (course) {
      const end=course.time[course.n-1]
      if (this.front<end+4) this.front+=dt*PACE
      this.live.run.x=this.front
      for (const pool of this.pools) {
        if (pool.fill<1 && this.front>=pool.time) pool.fill=min(1,pool.fill+dt*min(.9,1.1/(pool.pond.depth+.1)))
        pool.settle()
      }
    }
    if (this.drained) {
      const {run,mesh}=this.dry, end=this.drained.time[this.drained.n-1]
      run.x+=dt; run.y+=dt*1.35
      mesh.visible=run.y<min(end,run.x)
      if (!mesh.visible) this.drained=undefined
    }
    for (const strip of [this.live,this.dry]) strip.mesh.position.set(strip.x-origin.x,0,strip.z-origin.z)
  }

  remove() {
    this.world.currents.change(this)
    for (const part of [...this.pools,this.live,this.dry]) part.remove()
  }
}
