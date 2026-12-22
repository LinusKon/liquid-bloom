import { Mesh, type BufferAttribute, type BufferGeometry, type Material, type Vector2 } from 'three'
import type { Plot } from './habitat'
import { apron, shoulder } from './relief'
import { weight, type Stroke } from './space'

export type Kind = 'bed' | 'body' | 'veil' | 'cast' | 'bloom' | 'pool'
export type Extent = { left:number; right:number; back:number; front:number }
type LaterPlots = (stroke: Stroke) => readonly Plot[]

export function bounds(stroke: Stroke): Extent {
  let left=Infinity, right=-Infinity, back=Infinity, front=-Infinity
  for (let i=0; i<stroke.points.length; i++) {
    const [x,,z] = stroke.points[i], radius=stroke.radii?.[i] ?? stroke.radius
    left=Math.min(left,x-radius); right=Math.max(right,x+radius)
    back=Math.min(back,z-radius); front=Math.max(front,z+radius)
  }
  // A grab can move a capsule centre and its existing melt cuts together.
  // The banks of a channel lean out as far as its floor lies below them.
  const r = stroke.kind === 'pull' ? 3.8 : stroke.trough ? 2.2 : .65
  return {left:left-r,right:right+r,back:back-r,front:front+r}
}

export function overlaps(a: Extent, left: number, right: number, back: number, front: number) {
  return a.right>=left && a.left<=right && a.front>=back && a.back<=front
}

// For p' = p + delta * weight(p), transport the normal by the cofactor
// of I + delta ⊗ grad(weight). Unlike recomputing from one side's triangles,
// this preserves both a closed tube's UV join and a neighbouring tile's slope.
function tilt(n: Float32Array, i: number, gradient: number, x: number, y: number, z: number,
  dx: number, dy: number, dz: number) {
  const a=1+gradient*(x*dx+y*dy+z*dz)
  const b=gradient*(n[i]*dx+n[i+1]*dy+n[i+2]*dz)
  const nx=a*n[i]-b*x, ny=a*n[i+1]-b*y, nz=a*n[i+2]-b*z
  const length=Math.sqrt(nx*nx+ny*ny+nz*nz)
  if (length>1e-8) {
    n[i]=nx/length
    n[i+1]=ny/length
    n[i+2]=nz/length
  }
}

// A grab is a 3-D displacement field, not a modification of the projected
// silhouette. Vertices duplicated at a seam receive exactly the same motion.
function bend(positions: Float32Array, rest: Float32Array, normals: Float32Array, original: Float32Array,
  x: number, z: number, stroke: Stroke, ground: boolean, laterPlots: LaterPlots) {
  const { points, radius } = stroke
  const [ax,ay,az] = points[0]
  const r2 = radius*radius
  const x0 = ax-x, z0 = az-z
  let moved = false
  if (stroke.kind === 'pull') {
    const [bx,by,bz] = points[1]
    const dx = bx-ax, dy = by-ay, dz = bz-az
    // Keep enough of the original footprint for a slope to climb. Vertical
    // and overhanging extensions are built with the volumetric pour.
    const lateral = ground ? Math.min(1,.38*radius/Math.max(.001,Math.hypot(dx,dz))) : 1
    let plots: readonly Plot[] | undefined
    vertex: for (let i=0; i<positions.length; i+=3) {
      const px=positions[i]-x0, py=positions[i+1]-ay, pz=positions[i+2]-z0
      const d2 = px*px+py*py+pz*pz
      if (d2>=r2) continue
      const r=d2/r2
      let f=weight(d2,radius), gradient=-12*r*(1-r)/r2, gx=0, gz=0
      // The terrace already contains the height of the ground at founding.
      // Fade older displacements out over the same apron, normal included.
      plots ??= laterPlots(stroke)
      for (const plot of plots) {
        if (!ground && rest[i+1]>=plot.y+1) continue
        const u=x+positions[i]-plot.x, v=z+positions[i+2]-plot.z
        const d=Math.sqrt(u*u+v*v)
        if (d>=apron) continue
        if (d<=apron-shoulder) continue vertex
        const t=(apron-d)/shoulder, gain=1-t*t*(3-2*t)
        const derivative=f*6*t*(1-t)/(shoulder*d)
        f*=gain
        gradient*=gain
        gx=u*derivative
        gz=v*derivative
        break
      }
      tilt(normals,i,1,px*gradient+gx,py*gradient,pz*gradient+gz,dx*lateral,dy,dz*lateral)
      positions[i] += dx*f*lateral
      positions[i+1] += dy*f
      positions[i+2] += dz*f*lateral
      moved = true
    }
  } else {
    // Melt anneals the source skin towards its original rest pose. Evaluate
    // the whole swept volume once so the result does not depend on event rate.
    for (let i=0; i<positions.length; i+=3) {
      if (positions[i]===rest[i] && positions[i+1]===rest[i+1] && positions[i+2]===rest[i+2]) continue
      const px=x+positions[i], py=positions[i+1], pz=z+positions[i+2]
      let rx=px-ax, ry=py-ay, rz=pz-az
      let d2 = rx*rx+ry*ry+rz*rz
      for (let j=1; j<points.length; j++) {
        const a = points[j-1], b = points[j]
        const dx = b[0]-a[0], dy = b[1]-a[1], dz = b[2]-a[2]
        const u = px-a[0], v = py-a[1], w = pz-a[2]
        const t = Math.min(1,Math.max(0,(u*dx+v*dy+w*dz)/(dx*dx+dy*dy+dz*dz+1e-10)))
        const sx=u-dx*t, sy=v-dy*t, sz=w-dz*t
        const dist=sx*sx+sy*sy+sz*sz
        if (dist<d2) { rx=sx; ry=sy; rz=sz; d2=dist }
      }
      if (d2>=r2) continue
      const f = Math.min(1,weight(d2,radius)*1.5), r=d2/r2
      for (let k=i; k<i+3; k++) normals[k]+=(original[k]-normals[k])*f
      if (f<1) tilt(normals,i,-18*r*(1-r)/r2,rx,ry,rz,
        rest[i]-positions[i],rest[i+1]-positions[i+1],rest[i+2]-positions[i+2])
      for (let k=i; k<i+3; k++) positions[k] += (rest[k]-positions[k])*f
      moved = true
    }
  }
  return moved
}

// The valley swept by a melt on open ground: a round floor whose banks keep
// the slope they have at the brush radius. Take the lower of this and the
// paint already there. Digging a line twice changes nothing, and two tiles
// find the same bank without knowing about each other.
const BANK=1.24, LIP=.17
function channel(positions: Float32Array, normals: Float32Array, x: number, z: number, stroke: Stroke, laterPlots: LaterPlots) {
  const {points,radius}=stroke, bowl=.5*BANK/radius, box=bounds(stroke)
  const left=box.left-x, right=box.right-x, back=box.back-z, front=box.front-z
  let moved=false, plots: readonly Plot[] | undefined
  for (let i=0;i<positions.length;i+=3) {
    const u=positions[i], w=positions[i+2]
    if (u<left || u>right || w<back || w>front) continue
    const px=x+u, pz=z+w, y=positions[i+1]
    let floor=Infinity, gx=0, gz=0
    for (let j=points.length===1 ? 0 : 1;j<points.length;j++) {
      const a=points[Math.max(0,j-1)], b=points[j]
      const dx=b[0]-a[0], dz=b[2]-a[2], length2=dx*dx+dz*dz
      const t=length2 ? Math.min(1,Math.max(0,((px-a[0])*dx+(pz-a[2])*dz)/length2)) : 0
      const ex=px-a[0]-dx*t, ez=pz-a[2]-dz*t, d2=ex*ex+ez*ez
      const fall=b[1]-a[1], base=a[1]+fall*t
      if (base>=floor) continue
      const d=Math.sqrt(d2)
      const h=base+(d<radius ? bowl*d2 : BANK*(d-.5*radius))
      if (h>=floor) continue
      floor=h
      const lean=d<radius ? 2*bowl : BANK/d, run=t>0 && t<1 ? fall/length2 : 0
      gx=ex*lean+dx*run; gz=ez*lean+dz*run
    }
    if (floor>=y+LIP) continue
    const keep=Math.max(0,Math.min(1,.5+.5*(floor-y)/LIP))
    const n=Math.max(.05,normals[i+1]), sx=-normals[i]/n, sz=-normals[i+2]/n
    let drop=floor+(y-floor)*keep-LIP*keep*(1-keep)-y
    let ox=(1-keep)*(gx-sx), oz=(1-keep)*(gz-sz)
    // A garden founded later has already been levelled across this channel.
    plots ??= laterPlots(stroke)
    let buried=false
    for (const plot of plots) {
      const e=px-plot.x, f=pz-plot.z, d=Math.sqrt(e*e+f*f)
      if (d>=apron) continue
      if (d<=apron-shoulder) { buried=true; break }
      const t=(apron-d)/shoulder, gain=1-t*t*(3-2*t), derivative=6*t*(1-t)/(shoulder*d)
      ox=ox*gain+drop*e*derivative; oz=oz*gain+drop*f*derivative
      drop*=gain
      break
    }
    if (buried) continue
    positions[i+1]=y+drop
    const nx=-(sx+ox), nz=-(sz+oz), inverse=1/Math.sqrt(nx*nx+1+nz*nz)
    normals[i]=nx*inverse; normals[i+1]=inverse; normals[i+2]=nz*inverse
    moved=true
  }
  return moved
}

export class Mass {
  readonly mesh: Mesh
  readonly x: number
  readonly z: number
  readonly kind: Kind
  // Take-off speed at a point of the floating frame, where a skin is taut.
  bounce?: (x: number, z: number) => number
  // Everything but the stem carries a walker from above and lets one pass
  // from below.
  airy = false
  // It can also be a path. How far a point lies beyond its outer edge, and the
  // way back; undefined where there is none.
  hold?: (x: number, y: number, z: number, inward: Vector2) => number | undefined
  private rest?: Float32Array
  private normals?: Float32Array
  private readonly footprint: Extent

  constructor(geometry: BufferGeometry, material: Material, x: number, z: number, kind: Kind,
    private readonly laterPlots: LaterPlots) {
    this.x = x; this.z = z; this.kind = kind
    this.mesh = new Mesh(geometry,material)
    this.mesh.renderOrder = kind==='veil' ? 6 : kind==='bed' ? 2 : 1
    if (kind!=='bed' && kind!=='pool') this.mesh.layers.enable(1)
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    const {min,max} = geometry.boundingBox!
    this.footprint = {left:min.x+x,right:max.x+x,back:min.z+z,front:max.z+z}
  }

  get displaced() { return this.rest!==undefined }

  get restPositions() { return this.rest ?? this.mesh.geometry.getAttribute('position').array }

  touches(area: Extent) {
    const {min,max} = this.mesh.geometry.boundingBox!
    const box = this.footprint
    return overlaps(area,Math.min(box.left,this.x+min.x),Math.max(box.right,this.x+max.x),
      Math.min(box.back,this.z+min.z),Math.max(box.front,this.z+max.z))
  }

  // Only touched skins keep a rest copy. Replaying from there also makes undo
  // identical to unloading the cell, travelling back and regenerating it.
  reshape(edits: readonly Stroke[]) {
    const g = this.mesh.geometry
    const p=g.getAttribute('position') as BufferAttribute, n=g.getAttribute('normal') as BufferAttribute
    const vertices = p.array as Float32Array, normals=n.array as Float32Array
    if (this.rest) {
      vertices.set(this.rest)
      normals.set(this.normals!)
    }
    let deformed = false
    const bed=this.kind==='bed'
    for (const edit of edits) {
      const digs=edit.trough===true
      if (edit.kind==='pour' || (digs && !bed) || (edit.trough===false && bed)) continue
      if (edit.kind==='melt' && !digs && !deformed) continue
      if (digs) {
        const {left,right,back,front}=bounds(edit)
        if (!overlaps(this.footprint,left,right,back,front)) continue
      } else if (!deformed) {
        const [x,y,z]=edit.points[0], r=edit.radius
        if (!overlaps(this.footprint,x-r,x+r,z-r,z+r)) continue
        if (!this.rest && (y-r>g.boundingBox!.max.y || y+r<g.boundingBox!.min.y)) continue
      }
      this.rest ??= vertices.slice()
      this.normals ??= normals.slice()
      if (digs) {
        deformed = channel(vertices,normals,this.x,this.z,edit,this.laterPlots) || deformed
        continue
      }
      deformed = bend(vertices,this.rest,normals,this.normals,this.x,this.z,edit,bed,this.laterPlots) || deformed
    }
    if (!this.rest) return
    p.clearUpdateRanges(); n.clearUpdateRanges()
    p.needsUpdate = n.needsUpdate = true
    if (!deformed) this.rest = this.normals = undefined
    g.computeBoundingBox()
    g.computeBoundingSphere()
    g.boundingSphere!.radius += 1.8
  }
}
