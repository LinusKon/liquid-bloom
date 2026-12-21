import { Mesh, type BufferAttribute, type BufferGeometry, type Material } from 'three'
import type { Plot } from './habitat'
import { apron, shoulder } from './relief'
import { weight, type Stroke } from './space'

export type Kind = 'bed' | 'body' | 'veil' | 'cast'
export type Settling = { lift: number; wet: ((load: number)=>void)[] }
export type Extent = { left:number; right:number; back:number; front:number }
type LaterPlots = (stroke: Stroke) => readonly Plot[]

export function bounds(stroke: Stroke, start = 0): Extent {
  let left=Infinity, right=-Infinity, back=Infinity, front=-Infinity
  for (let i=start; i<stroke.points.length; i++) {
    const [x,,z] = stroke.points[i], radius=stroke.radii?.[i] ?? stroke.radius
    left=Math.min(left,x-radius); right=Math.max(right,x+radius)
    back=Math.min(back,z-radius); front=Math.max(front,z+radius)
  }
  // A grab can move a capsule centre and its existing melt cuts together.
  const r = stroke.kind === 'pull' ? 3.8 : .65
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
  x: number, z: number, stroke: Stroke, ground: boolean, laterPlots: LaterPlots, wet?: number[]) {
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
      // Reuse the actual grip weights, even when a sideways pull reaches the
      // bed's travel limit. No second brush at the (more distant) cursor.
      if (wet) wet.push(i,positions[i+1],normals[i],normals[i+1],normals[i+2],f,gradient,px,py,pz)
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

// A cast block can contain several separate objects. Only the new bead and
// its lowered neck should settle, never an older post across an air gap.
function onNeck(stroke: Stroke, x: number, y: number, z: number) {
  const {points,radii}=stroke, last=points.length-1
  let left=1.8*radii![last]
  for (let i=last;i>=0;i--) {
    const a=points[i], b=points[Math.max(0,i-1)]
    const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2]
    const d2=dx*dx+dy*dy+dz*dz, length=Math.sqrt(d2)
    const px=x-a[0], py=y-a[1], pz=z-a[2]
    const t=d2 ? Math.max(0,Math.min(1,left/length,(px*dx+py*dy+pz*dz)/d2)) : 0
    // Half a voxel of tolerance for the interpolated isosurface.
    const radius=radii![i]+t*(radii![Math.max(0,i-1)]-radii![i])+.0625
    if ((px-dx*t)**2+(py-dy*t)**2+(pz-dz*t)**2<=radius*radius) return true
    left-=length
    if (left<=0 || i<=1) break
  }
  return false
}

export class Mass {
  readonly mesh: Mesh
  readonly x: number
  readonly z: number
  readonly kind: Kind
  private rest?: Float32Array
  private normals?: Float32Array
  private readonly footprint: Extent

  constructor(geometry: BufferGeometry, material: Material, x: number, z: number, kind: Kind,
    private readonly laterPlots: LaterPlots) {
    this.x = x; this.z = z; this.kind = kind
    this.mesh = new Mesh(geometry,material)
    this.mesh.renderOrder = kind==='veil' ? 6 : kind==='bed' ? 2 : 1
    if (kind!=='bed') this.mesh.layers.enable(1)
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

  // Casts are rebuilt from an implicit volume, so they have no persistent
  // vertex indices across the gesture. Locate the fresh surface after meshing.
  wetLip(stroke: Stroke, settling: Settling) {
    const g=this.mesh.geometry, box=g.boundingBox!
    const last=stroke.points.length-1, end=stroke.points[last]
    const x=end[0]-this.x, y=end[1], z=end[2]-this.z
    const radius=stroke.radii ? 2.15*stroke.radii[last] : 1.08*stroke.radius
    if (x+radius<box.min.x || x-radius>box.max.x || z+radius<box.min.z || z-radius>box.max.z ||
        y+radius<box.min.y || y-radius>box.max.y) return
    const p=g.getAttribute('position'), n=g.getAttribute('normal')
    const vertices=p.array as Float32Array, normals=n.array as Float32Array
    const affected: number[] = [], r2=radius*radius
    for (let i=0; i<vertices.length; i+=3) {
      const dx=vertices[i]-x, dy=vertices[i+1]-y, dz=vertices[i+2]-z
      const d2=dx*dx+dy*dy+dz*dz
      if (d2>=r2) continue
      if (stroke.radii && !onNeck(stroke,dx+end[0],dy+y,dz+end[2])) continue
      const t=d2/r2
      affected.push(i,vertices[i+1],normals[i],normals[i+1],normals[i+2],
        weight(d2,radius),-12*t*(1-t)/r2,dx,dy,dz)
    }
    this.relax(affected,settling)
  }

  // Only Y moves, so Shore's XZ bins remain valid. Restore exact Float32
  // data at rest, including at duplicated cell and block edges.
  private relax(affected: number[], {lift,wet}: Settling) {
    if (!affected.length) return
    const g=this.mesh.geometry, box=g.boundingBox!
    const p=g.getAttribute('position') as BufferAttribute, n=g.getAttribute('normal') as BufferAttribute
    const vertices=p.array as Float32Array, normals=n.array as Float32Array
    const first=affected[0], count=affected[affected.length-10]+3-first
    const top=box.max.y
    box.max.y+=lift
    if (!g.boundingSphere) g.computeBoundingSphere()
    const reach=g.boundingSphere!.radius
    g.boundingSphere!.radius+=lift
    wet.push(load => {
      const amount=load*lift
      for (let j=0; j<affected.length; j+=10) {
        const i=affected[j]
        vertices[i+1]=affected[j+1]+amount*affected[j+5]
        normals[i]=affected[j+2]; normals[i+1]=affected[j+3]; normals[i+2]=affected[j+4]
        if (amount) tilt(normals,i,amount*affected[j+6],affected[j+7],affected[j+8],affected[j+9],0,1,0)
      }
      // Don't overwrite a full reshape still waiting for its first render.
      if (!p.updateRanges.length) p.addUpdateRange(first,count)
      if (!n.updateRanges.length) n.addUpdateRange(first,count)
      p.needsUpdate=n.needsUpdate=true
      if (!load) {
        box.max.y=top
        g.boundingSphere!.radius=reach
      }
    })
  }

  // Only touched skins keep a rest copy. Replaying from there also makes undo
  // identical to unloading the cell, travelling back and regenerating it.
  reshape(edits: readonly Stroke[], settling?: Settling) {
    const g = this.mesh.geometry
    const p=g.getAttribute('position') as BufferAttribute, n=g.getAttribute('normal') as BufferAttribute
    let affected: number[] | undefined
    const vertices = p.array as Float32Array, normals=n.array as Float32Array
    if (this.rest) {
      vertices.set(this.rest)
      normals.set(this.normals!)
    }
    let deformed = false
    for (const edit of edits) {
      if (edit.kind==='pour' || (edit.kind==='melt' && !deformed)) continue
      if (!deformed) {
        const [x,y,z]=edit.points[0], r=edit.radius
        if (!overlaps(this.footprint,x-r,x+r,z-r,z+r)) continue
        if (!this.rest && (y-r>g.boundingBox!.max.y || y+r<g.boundingBox!.min.y)) continue
      }
      this.rest ??= vertices.slice()
      this.normals ??= normals.slice()
      if (settling && edit===edits[edits.length-1]) affected=[]
      deformed = bend(vertices,this.rest,normals,this.normals,this.x,this.z,edit,this.kind==='bed',this.laterPlots,affected) || deformed
    }
    if (!this.rest) return
    p.clearUpdateRanges(); n.clearUpdateRanges()
    if (affected?.length) {
      p.addUpdateRange(0,vertices.length)
      n.addUpdateRange(0,normals.length)
    }
    p.needsUpdate = n.needsUpdate = true
    if (!deformed) this.rest = this.normals = undefined
    g.computeBoundingBox()
    g.computeBoundingSphere()
    g.boundingSphere!.radius += 1.8
    if (settling && affected) this.relax(affected,settling)
  }
}
