import { Ray, Triangle, Vector3, type BufferGeometry } from 'three'
import type { Mass } from './form'
import { CELL } from './space'

const BIN = .68
const STEP_HEIGHT = .37
const RADIUS = .235
const HEAD = 1.51
const MIN_UP = Math.cos(50*Math.PI/180)
const face = new Vector3()
const a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3()
const ray = new Ray()
const down = new Vector3(0,-1,0)
const up = new Vector3(0,1,0)
const bary = new Vector3()

// Project just the part of a triangle between the knees and the head onto
// the ground. A thin, diagonal root can pass between any two horizontal rays.
// Clipping a triangle against two planes leaves at most five corners.
const rim = Array.from({length:5},()=>new Vector3())
function clip(a: Vector3, b: Vector3, low: number, high: number, count: number) {
  if (a.y>=low && a.y<=high) rim[count++].copy(a)
  const first=a.y<b.y ? low : high, last=a.y<b.y ? high : low
  if ((a.y-first)*(b.y-first)<0) rim[count++].lerpVectors(a,b,(first-a.y)/(b.y-a.y))
  if ((a.y-last)*(b.y-last)<0) rim[count++].lerpVectors(a,b,(last-a.y)/(b.y-a.y))
  return count
}

// Nearest point on the clipped polygon to the walker's vertical axis.
// Work in walker space, so the origin lies inside iff every edge agrees.
function nearest(low: number, high: number) {
  let n=clip(a,b,low,high,0)
  n=clip(b,c,low,high,n)
  n=clip(c,a,low,high,n)
  let left=false, right=false, best=Infinity
  for (let i=0,j=n-1;i<n;j=i++) {
    const u=rim[j], v=rim[i], x=v.x-u.x, z=v.z-u.z
    const cross=u.x*v.z-u.z*v.x
    if (cross>0) left=true
    if (cross<0) right=true
    const length=x*x+z*z
    const t=length ? Math.max(0,Math.min(1,-(u.x*x+u.z*z)/length)) : 0
    const dx=u.x+x*t, dz=u.z+z*t, d=dx*dx+dz*dz
    if (d<best) { best=d; hit.lerpVectors(u,v,t) }
  }
  return left===right ? best : 0
}

// Reuse the vertex-to-bin projection across the two passes and across meshes.
let projected = new Int32Array(0)

// Acceleration is lazy: only surfaces actually visited or picked get an index.
// Bucket contents reference the same triangles used for rendering, including
// overhangs, islands, arches and holes in a poured volume.
class Bins {
  readonly nx: number
  readonly nz: number
  readonly offsets: Uint32Array
  readonly triangles: Uint32Array

  constructor(g: BufferGeometry) {
    const {min,max} = g.boundingBox!
    this.nx = 1+Math.floor((max.x-min.x)/BIN)
    this.nz = 1+Math.floor((max.z-min.z)/BIN)
    const p=g.getAttribute('position').array, index=g.index!.array
    const size=p.length/3*2
    if (projected.length<size) projected=new Int32Array(size)
    for (let i=0,k=0;i<p.length;i+=3,k+=2) {
      projected[k]=Math.floor((p[i]-min.x)/BIN)
      projected[k+1]=Math.floor((p[i+2]-min.z)/BIN)*this.nx
    }
    // Count memberships, then fill each range backwards from its end. This
    // leaves the starts in offsets and preserves face order, including ties.
    const offsets=this.offsets=new Uint32Array(this.nx*this.nz+1)
    this.fill(index)
    for (let i=1;i<offsets.length;i++) offsets[i]+=offsets[i-1]
    this.triangles=new Uint32Array(offsets[offsets.length-1])
    this.fill(index,this.triangles)
  }

  private fill(index: ArrayLike<number>, triangles?: Uint32Array) {
    const p=projected
    for (let j=index.length-3; j>=0; j-=3) {
      const i=2*index[j], k=2*index[j+1], l=2*index[j+2]
      const x0=Math.min(p[i],p[k],p[l]), x1=Math.max(p[i],p[k],p[l])
      const z0=Math.min(p[i+1],p[k+1],p[l+1]), z1=Math.max(p[i+1],p[k+1],p[l+1])
      for (let z=z0;z<=z1;z+=this.nx) for (let cell=z+x0;cell<=z+x1;cell++) {
        if (triangles) triangles[--this.offsets[cell]]=j
        else this.offsets[cell]++
      }
    }
  }
}

// Only the XZ lattice and face order matter to the partition. Check both
// once per new or reshaped bed: even a local pull can leave its bounds intact,
// and a custom bed need not have the usual grid or diagonal.
function bedGrid(g: BufferGeometry) {
  const {min,max}=g.boundingBox!
  if (min.x!==-CELL/2 || min.z!==-CELL/2 || max.x!==CELL/2 || max.z!==CELL/2) return
  const p=g.getAttribute('position').array, index=g.index!.array
  const side=Math.sqrt(p.length/3), divisions=side-1
  if (!Number.isInteger(side) || !divisions || index.length!==6*divisions*divisions) return
  const step=CELL/divisions
  for (let z=0,i=0,j=0;z<side;z++) {
    const v=Math.fround((z-divisions/2)*step)
    for (let x=0;x<side;x++,i++) {
      if (p[3*i]!==Math.fround((x-divisions/2)*step) || p[3*i+2]!==v) return
      if (x===divisions || z===divisions) continue
      if (index[j]!==i || index[j+1]!==i+side || index[j+2]!==i+1 ||
          index[j+3]!==i+1 || index[j+4]!==i+side || index[j+5]!==i+side+1) return
      j+=6
    }
  }
  return side
}

type Test = 'brush' | 'hand' | 'ground' | 'solid' | 'wall' | 'camera'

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
  private readonly beds = new Map<number,Bins>()
  private readonly probe = new Vector3()
  private readonly planes: number[] = []

  private index(mass: Mass) {
    const g=mass.mesh.geometry
    let bins=this.bins.get(g)
    if (!bins) {
      const grid=mass.kind==='bed' ? bedGrid(g) : undefined
      if (grid) bins=this.beds.get(grid)
      if (!bins) {
        bins=new Bins(g)
        if (grid) this.beds.set(grid,bins)
      }
      this.bins.set(g,bins)
    }
    return bins
  }

  changed(mass: Mass) {
    this.bins.delete(mass.mesh.geometry)
  }

  // Ray and result are in the current floating frame. The per-mesh index stays
  // in cell space, so a change of origin does not require rebuilding anything.
  cast(start: Vector3, direction: Vector3, limit: number, test: Test) {
    this.target = undefined
    let nearest = limit
    const picking=test==='brush' || test==='hand'
    ray.direction.copy(direction)
    const stepX = Math.sign(direction.x), stepZ = Math.sign(direction.z)
    const dtX = BIN/Math.abs(direction.x), dtZ = BIN/Math.abs(direction.z)
    for (const mass of this.surfaces) {
      if (test==='ground' && mass.kind!=='bed') continue
      if (test==='wall' && mass.kind==='bed') continue
      if (!picking && mass.kind==='veil') continue
      // Hands stir water, but a tool still shapes the bed underneath it.
      if (test!=='solid' && test!=='hand' && mass.kind==='pool') continue
      const g = mass.mesh.geometry, box = g.boundingBox!
      ray.origin.subVectors(start,mass.mesh.position)
      let t = 0
      if (!box.containsPoint(ray.origin)) {
        if (!ray.intersectBox(box,hit)) continue
        t = hit.distanceTo(ray.origin)
        if (t>=nearest) continue
      }
      const bins = this.index(mass)
      const p = g.getAttribute('position').array, index = g.index!.array
      const ink = g.getAttribute('ink')?.array
      const sx = ray.origin.x-box.min.x, sz = ray.origin.z-box.min.z
      let ix = Math.max(0,Math.min(bins.nx-1,Math.floor((sx+t*direction.x)/BIN)))
      let iz = Math.max(0,Math.min(bins.nz-1,Math.floor((sz+t*direction.z)/BIN)))
      let crossX = stepX ? ((ix+(stepX>0 ? 1 : 0))*BIN-sx)/direction.x : Infinity
      let crossZ = stepZ ? ((iz+(stepZ>0 ? 1 : 0))*BIN-sz)/direction.z : Infinity
      while (t<nearest && ix>=0 && iz>=0 && ix<bins.nx && iz<bins.nz) {
        const cell=iz*bins.nx+ix
        for (let k=bins.offsets[cell];k<bins.offsets[cell+1];k++) {
          const j=bins.triangles[k]
          const ia=index[j], ib=index[j+1], ic=index[j+2]
          // Shoots and liquid threads yield to the walker. A hollow rainbell
          // can swallow the entire lens, so its skirt still pushes the camera.
          if (!picking && ink) {
            const kind=ink[4*ia]
            if (kind===7 || (kind<0 && !(test==='camera' && kind===-21))) continue
            if (test==='wall' && mass.airy && kind!==2) continue
          }
          a.fromArray(p,3*ia); b.fromArray(p,3*ib); c.fromArray(p,3*ic)
          if (!ray.intersectTriangle(a,b,c,false,hit)) continue
          const dist = hit.distanceTo(ray.origin)
          if (dist>=nearest) continue
          if (picking && dist<this.cut && mass.kind!=='bed' && mass.kind!=='veil') continue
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
    const head=HEAD-.38
    const reach=this.cast(this.probe,up,head+rise,'wall')
    return this.target ? Math.max(0,reach-head) : rise
  }

  // One local query for the whole step. Each closest point gives a tangent
  // plane: staying on our side of it keeps the entire swept disc clear, even
  // on a glancing approach. A contour behind the walker costs no extra rays.
  private walls(p: Vector3, step: number, airborne: boolean) {
    // Leave the rounded top to the upward head sweep. Touching a ceiling
    // on a jump doesn't mean the shoulders are buried inside that ceiling.
    const top=step ? HEAD-RADIUS : HEAD, reach=RADIUS+step, low=airborne ? .07 : STEP_HEIGHT
    const planes=this.planes
    planes.length=0
    surfaces: for (const mass of this.surfaces) {
      if (mass.kind==='bed' || mass.kind==='veil' || mass.kind==='pool') continue
      const {geometry:g,position}=mass.mesh, {min,max}=g.boundingBox!
      const x=p.x-position.x, z=p.z-position.z, y=p.y-position.y
      if (x+reach<min.x || x-reach>max.x || z+reach<min.z || z-reach>max.z ||
          y+top<min.y || y+low>max.y) continue
      const start=planes.length
      let clearance=RADIUS
      const bins=this.index(mass), index=g.index!.array
      const v=g.getAttribute('position').array, ink=g.getAttribute('ink')?.array
      const x0=Math.max(0,Math.floor((x-reach-min.x)/BIN)), x1=Math.min(bins.nx-1,Math.floor((x+reach-min.x)/BIN))
      const z0=Math.max(0,Math.floor((z-reach-min.z)/BIN)), z1=Math.min(bins.nz-1,Math.floor((z+reach-min.z)/BIN))
      for (let iz=z0;iz<=z1;iz++) for (let ix=x0;ix<=x1;ix++) {
        const cell=iz*bins.nx+ix
        for (let t=bins.offsets[cell];t<bins.offsets[cell+1];t++) {
          const j=bins.triangles[t]
          if (ink) {
            const kind=ink[4*index[j]]
            if (kind===7 || kind<0 || (mass.airy && kind!==2)) continue
          }
          const i=3*index[j], k=3*index[j+1], l=3*index[j+2]
          if (Math.max(v[i+1],v[k+1],v[l+1])<y+low || Math.min(v[i+1],v[k+1],v[l+1])>y+top) continue
          a.set(v[i]-x,v[i+1]-y,v[i+2]-z)
          b.set(v[k]-x,v[k+1]-y,v[k+2]-z)
          c.set(v[l]-x,v[l+1]-y,v[l+2]-z)
          const d2=nearest(low,top)
          if (d2>=reach*reach) continue
          // Don't block the uphill continuation of a walkable ramp. The
          // height test still checks the actual rise under the next foot.
          if (mass.kind==='cast' || (!airborne && hit.y<=low+1e-8)) {
            Triangle.getNormal(a,b,c,face)
            const side=face.dot(a)
            // Pours are closed and wound outwards. An enclosing pour must
            // let us cross its exit face, not the entry face on the far side.
            if (step && mass.kind==='cast' && side>0) continue
            if (!airborne && hit.y<=low+1e-8 && Math.abs(face.y)>=MIN_UP && side*face.y<0) continue
          }
          if (!step) return false
          if (d2<1e-12) {
            // This skin already crosses our centreline (e.g. on reload).
            // Let the input get us out; other solids must still block us.
            planes.length=start
            continue surfaces
          }
          const d=Math.sqrt(d2)
          clearance=Math.min(clearance,d)
          planes.push(hit.x/d,hit.z/d,d)
        }
      }
      // If a moving surface already overlaps our radius, allow separation
      // at the existing clearance. Grow back to full size as we walk out.
      for (let i=start+2;i<planes.length;i+=3) planes[i]-=clearance
    }
    return true
  }

  // Apply only the component of the input the wall allows. At a crease a
  // projection may meet a second face. Never creep through the first one.
  private sweep(p: Vector3, dx: number, dz: number, airborne: boolean) {
    this.walls(p,Math.hypot(dx,dz),airborne)
    const planes=this.planes
    for (let pass=0;planes.length;pass++) {
      let push=1e-10, nx=0, nz=0
      for (let i=0;i<planes.length;i+=3) {
        const x=planes[i], z=planes[i+1], overlap=dx*x+dz*z-planes[i+2]
        if (overlap>push) { push=overlap; nx=x; nz=z }
      }
      if (!nx && !nz) break
      if (pass===3) return this.probe.set(0,0,0)
      dx-=nx*push; dz-=nz*push
    }
    return this.probe.set(dx,0,dz)
  }

  // A recovery landing needs dry bed, clearance across the whole body,
  // and an unobstructed way out to open air. The latter rejects even the
  // hollow centre of a large trunk whose skin misses every nearby probe.
  clearStep(p: Vector3) {
    this.probe.set(p.x,p.y+HEAD,p.z)
    this.cast(this.probe,down,HEAD+.02,'solid')
    if (this.target?.kind!=='bed' || Math.abs(this.point.y-p.y)>.02 || face.y<MIN_UP ||
        !this.walls(p,0,false)) return false
    this.probe.set(p.x,p.y+.9,p.z)
    for (let i=0;i<5;i++) {
      ray.direction.set(i===1 ? 1 : i===2 ? -1 : 0,1,i===3 ? 1 : i===4 ? -1 : 0).normalize()
      this.cast(this.probe,ray.direction,100,'wall')
      if (!this.target) return true
    }
    return false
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
      if (dx*dx+dz*dz<1e-10) return this.height(p.x,p.y,p.z,airborne)
      const move=this.sweep(p,dx,dz,airborne)
      dx=move.x; dz=move.z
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
      // Across a crease the destination plane needn't pass through p.
      // Sliding parallel to it can leave a small uphill step and pin the
      // foot. Project down to the actual contour instead, then re-sweep.
      let trim=-into
      if (!airborne && this.onBed && !this.walkable) trim=Math.max(trim,rise*n.y)
      const push=trim/(n.x*n.x+n.z*n.z)
      // Don't lengthen the step or turn the input backwards.
      if (trim>-2*into || dx*dx+dz*dz+into*push<0) break
      dx+=n.x*push; dz+=n.z*push
    }
    return this.height(p.x,p.y,p.z,airborne)
  }
}
