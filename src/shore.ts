import { Ray, Triangle, Vector3, type BufferGeometry } from 'three'
import type { Mass } from './form'

const BIN = .68
const STEP_HEIGHT = .37
const RADIUS = .235
const MIN_UP = Math.cos(50*Math.PI/180)
const face = new Vector3()
const a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3()
const ray = new Ray()
const down = new Vector3(0,-1,0)
const up = new Vector3(0,1,0)
const bary = new Vector3()

// Acceleration is lazy: only surfaces actually visited or picked get an index.
// Bucket contents reference the same triangles used for rendering, including
// overhangs, islands, arches and holes in a poured volume.
class Bins {
  readonly nx: number
  readonly nz: number
  readonly cells: (number[] | undefined)[]

  constructor(g: BufferGeometry) {
    const {min,max} = g.boundingBox!
    this.nx = 1+Math.floor((max.x-min.x)/BIN)
    this.nz = 1+Math.floor((max.z-min.z)/BIN)
    this.cells = new Array(this.nx*this.nz)
    const p = g.getAttribute('position').array, index = g.index!.array
    for (let j=0; j<index.length; j+=3) {
      const i=3*index[j], k=3*index[j+1], l=3*index[j+2]
      const x0 = Math.floor((Math.min(p[i],p[k],p[l])-min.x)/BIN)
      const x1 = Math.floor((Math.max(p[i],p[k],p[l])-min.x)/BIN)
      const z0 = Math.floor((Math.min(p[i+2],p[k+2],p[l+2])-min.z)/BIN)
      const z1 = Math.floor((Math.max(p[i+2],p[k+2],p[l+2])-min.z)/BIN)
      for (let z=z0; z<=z1; z++) for (let x=x0; x<=x1; x++) {
        (this.cells[z*this.nx+x] ??= []).push(j)
      }
    }
  }
}

type Test = 'brush' | 'ground' | 'solid' | 'wall' | 'camera'

export class Shore {
  readonly surfaces = new Set<Mass>()
  readonly normal = new Vector3()
  // Last supporting triangle. Look-ahead, brush and camera rays reuse normal.
  readonly support = new Vector3(0,1,0)
  private readonly floor = new Vector3(0,1,0)
  get walkable() { return this.floor.y>=MIN_UP }

  // Launch from the plane under the soles. Smoothed lighting normals can
  // lean into the next ridge while both feet are still on a level path.
  uphill(vx: number, vz: number) {
    return -(vx*this.floor.x+vz*this.floor.z)/Math.max(this.floor.y,MIN_UP)
  }
  readonly point = new Vector3()
  target?: Mass
  underfoot?: Mass
  triangle = 0
  cut = 0
  onBed = true
  bedHeight = 0
  private readonly bins = new WeakMap<BufferGeometry,Bins>()
  private readonly probe = new Vector3()
  private readonly motion = new Vector3()

  changed(mass: Mass) {
    this.bins.delete(mass.mesh.geometry)
  }

  // Ray and result are in the current floating frame. The per-mesh index stays
  // in cell space, so a change of origin does not require rebuilding anything.
  cast(start: Vector3, direction: Vector3, limit: number, test: Test) {
    this.target = undefined
    let nearest = limit
    ray.direction.copy(direction)
    const stepX = Math.sign(direction.x), stepZ = Math.sign(direction.z)
    const dtX = BIN/Math.abs(direction.x), dtZ = BIN/Math.abs(direction.z)
    for (const mass of this.surfaces) {
      if (test==='ground' && mass.kind!=='bed') continue
      if (test==='wall' && mass.kind==='bed') continue
      if (test!=='brush' && mass.kind==='veil') continue
      const g = mass.mesh.geometry, box = g.boundingBox!
      ray.origin.subVectors(start,mass.mesh.position)
      let t = 0
      if (!box.containsPoint(ray.origin)) {
        if (!ray.intersectBox(box,hit)) continue
        t = hit.distanceTo(ray.origin)
        if (t>=nearest) continue
      }
      let bins = this.bins.get(g)
      if (!bins) {
        bins = new Bins(g)
        this.bins.set(g,bins)
      }
      const p = g.getAttribute('position').array, index = g.index!.array
      const ink = g.getAttribute('ink')?.array
      const sx = ray.origin.x-box.min.x, sz = ray.origin.z-box.min.z
      let ix = Math.max(0,Math.min(bins.nx-1,Math.floor((sx+t*direction.x)/BIN)))
      let iz = Math.max(0,Math.min(bins.nz-1,Math.floor((sz+t*direction.z)/BIN)))
      let crossX = stepX ? ((ix+(stepX>0 ? 1 : 0))*BIN-sx)/direction.x : Infinity
      let crossZ = stepZ ? ((iz+(stepZ>0 ? 1 : 0))*BIN-sz)/direction.z : Infinity
      while (t<nearest && ix>=0 && iz>=0 && ix<bins.nx && iz<bins.nz) {
        const tris = bins.cells[iz*bins.nx+ix]
        if (tris) for (const j of tris) {
          const ia=index[j], ib=index[j+1], ic=index[j+2]
          // Shoots and liquid threads yield to the walker. A hollow rainbell
          // can swallow the entire lens, so its skirt still pushes the camera.
          if (test!=='brush' && ink) {
            const kind=ink[4*ia]
            if (kind===7 || (kind<0 && !(test==='camera' && kind===-21))) continue
          }
          a.fromArray(p,3*ia); b.fromArray(p,3*ib); c.fromArray(p,3*ic)
          if (!ray.intersectTriangle(a,b,c,false,hit)) continue
          const dist = hit.distanceTo(ray.origin)
          if (dist>=nearest) continue
          if (test==='brush' && dist<this.cut && mass.kind!=='bed' && mass.kind!=='veil') continue
          nearest = dist
          // Interpolate only for soles and paint. A Pull can leave a nearly
          // vertical triangle between two gently tilted vertex normals.
          if (direction===down) {
            Triangle.getNormal(a,b,c,face)
            if (face.y<0) face.negate()
            Triangle.getBarycoord(hit,a,b,c,bary)
            const n=g.getAttribute('normal').array
            this.normal.copy(a.fromArray(n,3*ia)).multiplyScalar(bary.x)
              .addScaledVector(b.fromArray(n,3*ib),bary.y)
              .addScaledVector(c.fromArray(n,3*ic),bary.z).normalize()
          } else this.normal.crossVectors(b.sub(a),c.sub(a)).normalize()
          if (this.normal.dot(direction)>0) this.normal.negate()
          this.target = mass
          this.triangle = j
        }
        if (crossX<crossZ) { t=crossX; crossX+=dtX; ix+=stepX }
        else { t=crossZ; crossZ+=dtZ; iz+=stepZ }
      }
    }
    this.point.copy(start).addScaledVector(direction,nearest)
    return nearest
  }

  private plant() {
    this.underfoot=this.target
    this.support.copy(this.normal)
    this.floor.copy(face)
  }

  // Look down from step height, not from the sky: walking underneath an arch
  // must not place the walker on top of it. Raised ground still lifts the feet.
  height(x: number, y: number, z: number, airborne=false) {
    this.probe.set(x,y+(airborne ? .07 : STEP_HEIGHT),z)
    this.cast(this.probe,down,100,'solid')
    if (this.target) this.plant()
    else this.underfoot=undefined
    this.onBed = this.target?.kind==='bed'
    if (this.onBed) {
      this.bedHeight=this.point.y
      return this.bedHeight
    }
    const top = this.target ? this.point.y : -Infinity
    this.probe.y = Math.max(48,y+8)
    this.cast(this.probe,down,Math.max(100,this.probe.y+24),'ground')
    this.bedHeight = this.target ? this.point.y : y
    this.onBed = this.bedHeight>=top
    if (this.onBed && this.target) this.plant()
    return Math.max(top,this.bedHeight)
  }

  // Sweep the head on the way up. Measuring from the shoulders also catches
  // a low overhang entered from the side. Threads and curtains are permeable.
  headroom(p: Vector3, rise: number) {
    this.probe.set(p.x,p.y+.38,p.z)
    const head=1.13
    const reach=this.cast(this.probe,up,head+rise,'wall')
    return this.target ? Math.max(0,reach-head) : rise
  }

  // A rolled lip (e.g. the rim of a floating pad) can have a steep bevel
  // even though the top is a single step away. Require a real tread on
  // that same surface, within reach of the original feet, not a per-frame
  // allowance for climbing a continuous bank.
  private tread(x: number, y: number, z: number, feet: number) {
    const n=this.floor, reach=RADIUS/Math.hypot(n.x,n.z)
    this.probe.set(x-n.x*reach,feet+STEP_HEIGHT,z-n.z*reach)
    this.cast(this.probe,down,STEP_HEIGHT,'solid')
    return this.target===this.underfoot && this.point.y>=y && face.y>=MIN_UP
  }

  // Commit only a legal displacement and return its support. A projected
  // move can cross a crease or hit another solid; sweep and sample it again.
  slide(p: Vector3, dx: number, dz: number, airborne: boolean, lift: number) {
    for (let pass=0;pass<3;pass++) {
      for (let i=0;i<3;i++) {
        const d=Math.hypot(dx,dz)
        if (d<.00001) return this.height(p.x,p.y,p.z,airborne)
        this.motion.set(dx/d,0,dz/d)
        this.probe.set(p.x,p.y+(i===1 ? 1.21 : airborne ? .07 : STEP_HEIGHT),p.z)
        const reach=this.cast(this.probe,this.motion,d+RADIUS,'wall')
        if (!this.target) continue
        const n=this.normal
        // Don't mistake the continuation of a walkable ramp inside the
        // toe radius for a wall. Keep the shoulder and airborne sweeps.
        if (!airborne && i!==1 && n.y>=MIN_UP) continue
        const flat=n.x*n.x+n.z*n.z
        if (flat<.0001) continue
        const overlap=Math.min(d,d+RADIUS-reach)
        const push=-overlap*this.motion.dot(n)/flat
        dx+=n.x*push; dz+=n.z*push
      }
      const x=p.x+dx, z=p.z+dz
      const y=this.height(x,p.y,z,airborne), rise=y-p.y
      // No minimum rise: even a millimetre allowance per substep would
      // become a ladder at high refresh rates. A jump may clear a bank,
      // but the bank must never supply extra lift.
      const ceiling=airborne ? lift : STEP_HEIGHT
      if (rise<=1e-10 || (rise<=ceiling && (this.walkable || (!airborne && this.tread(x,y,z,p.y))))) {
        p.x=x; p.z=z
        return y
      }
      const n=this.floor, into=dx*n.x+dz*n.z
      if (into>=0) break
      const push=-into/(n.x*n.x+n.z*n.z)
      dx+=n.x*push; dz+=n.z*push
    }
    return this.height(p.x,p.y,p.z,airborne)
  }
}
