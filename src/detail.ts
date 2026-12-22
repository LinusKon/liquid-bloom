import { Box3, BufferAttribute, BufferGeometry, Frustum, Matrix4, type Camera, type Mesh, type Vector3 } from 'three'
import { CELL, SINK } from './space'
import type { World } from './world'

// Only connectivity changes. Preserve every patch boundary, UV seam and
// end point; keep enough sides to close even the thinnest stems.
export const patchGrids = new WeakMap<BufferGeometry,number[]>()

// In the main pass only thin the long axis of dense ribbons. Keep every
// fold across their width, and always visit the last row, even on odd grids.
function patchIndices(g: BufferGeometry, layout: number[], ribbon: boolean) {
  const along=(i: number)=>ribbon && layout[i]<28 ? 1 : layout[i+2]
  const across=(i: number)=>ribbon && layout[i+1]<56 ? 1 : layout[i+3]
  let size=0
  for (let i=0;i<layout.length;i+=4) {
    size+=6*Math.ceil(layout[i]/along(i))*Math.ceil(layout[i+1]/across(i))
  }
  if (size===g.index!.count) return
  const indices=g.getAttribute('position').count>65535 ? new Uint32Array(size) : new Uint16Array(size)
  let start=0, k=0
  for (let i=0;i<layout.length;i+=4) {
    const rows=layout[i], cols=layout[i+1], dy=along(i), dx=across(i)
    for (let y=0;y<rows;y+=dy) {
      const top=start+y*(cols+1), bottom=start+Math.min(y+dy,rows)*(cols+1)
      for (let x=0;x<cols;x+=dx) {
        const end=Math.min(x+dx,cols)
        indices[k++]=top+x; indices[k++]=bottom+x; indices[k++]=top+end
        indices[k++]=bottom+x; indices[k++]=bottom+end; indices[k++]=top+end
      }
    }
    start+=(rows+1)*(cols+1)
  }
  return indices
}

// Quad fans on the distant bank. Keep *all* the fine edge vertices facing
// another cell so cells can change detail independently without cracking.
function bankIndices(side: number) {
  const n=side-1, step=4, half=step/2
  const indices=new Uint16Array(12*((n/step)**2+n-n/step))
  let k=0
  function edge(center: number, a: number, stride: number, seam: boolean) {
    const width=seam ? 1 : step
    for (let i=0;i<step;i+=width) {
      indices[k++]=center; indices[k++]=a+i*stride; indices[k++]=a+(i+width)*stride
    }
  }
  for (let z=0;z<n;z+=step) for (let x=0;x<n;x+=step) {
    const a=z*side+x, b=a+step*side, c=a+half*(side+1)
    edge(c,a,side,x===0); edge(c,b,1,z+step===n)
    edge(c,b+step,-side,x+step===n); edge(c,a+step,-1,z===0)
  }
  return indices
}

let bank: Uint16Array | undefined
const silhouettes = new WeakMap<BufferGeometry,BufferGeometry>()
const ribbons = new WeakMap<BufferGeometry,BufferGeometry>()
function detail(g: BufferGeometry, bed: boolean, ribbon=false) {
  const cache=ribbon ? ribbons : silhouettes
  const previous=cache.get(g)
  if (previous) return previous
  const layout=patchGrids.get(g)
  if (!bed && !layout) return g
  const indices=layout ? patchIndices(g,layout,ribbon) : bank ??= bankIndices(Math.sqrt(g.getAttribute('position').count))
  if (!indices) {
    cache.set(g,g)
    return g
  }
  const shape=new BufferGeometry()
  shape.attributes=g.attributes
  shape.boundingSphere=g.boundingSphere
  shape.boundingBox=g.boundingBox
  shape.setIndex(new BufferAttribute(indices,1))
  cache.set(g,shape)
  g.addEventListener('dispose',()=>shape.dispose())
  return shape
}

// The patches run along stems, petals and hillsides. Trim only the two
// invisible ends of a batch: one draw call, the same indices in the same
// order. Visit each end lazily, at most once per immutable index buffer.
const span=3*1024
const bounds=new WeakMap<BufferGeometry,Box3[]>()
function segment(g: BufferGeometry, boxes: Box3[], part: number) {
  let box=boxes[part]
  if (!box) {
    const index=g.index!.array, end=Math.min(index.length,(part+1)*span)
    let first=Infinity, last=0
    for (let k=part*span;k<end;k++) {
      first=Math.min(first,index[k]); last=Math.max(last,index[k])
    }
    const p=g.getAttribute('position').array
    box=boxes[part]=new Box3()
    const {min,max}=box
    for (let i=first*3;i<=last*3;i+=3) {
      min.x=Math.min(min.x,p[i]); min.y=Math.min(min.y,p[i+1]); min.z=Math.min(min.z,p[i+2])
      max.x=Math.max(max.x,p[i]); max.y=Math.max(max.y,p[i+1]); max.z=Math.max(max.z,p[i+2])
    }
  }
  return box
}

class DrawList {
  private readonly meshes: Mesh[]=[]
  private readonly originals: BufferGeometry[]=[]

  use(mesh: Mesh, shape: BufferGeometry) {
    if (shape===mesh.geometry) return
    this.meshes.push(mesh)
    this.originals.push(mesh.geometry)
    mesh.geometry=shape
  }

  restore() {
    for (let i=0;i<this.meshes.length;i++) this.meshes[i].geometry=this.originals[i]
    this.meshes.length=this.originals.length=0
  }
}

// Only the render passes see these indices. Picking, planting and sculpting
// always address original faces, including immediately after a camera jump.
export class Detail {
  private readonly secondary=new DrawList()
  private readonly primary=new DrawList()
  private readonly hidden: Mesh[]=[]
  private readonly trimmed: BufferGeometry[]=[]
  private readonly projection=new Matrix4()
  private readonly view=new Frustum()
  private readonly box=new Box3()

  private visible(local: Box3, at: Vector3, bed: boolean, drop: number, water: number, feet: Vector3) {
    const b=this.box.copy(local).translate(at)
    if (bed) {
      // On the outer bank every fine vertex can snap up to a metre to
      // the next node and take its encoded height (0..64 m).
      b.expandByScalar(1.25)
      b.min.y=Math.min(b.min.y,0); b.max.y=Math.max(b.max.y,64)
    } else {
      // Sway, resonance, the opening corolla and falling beads. Keep the
      // full neighbourhood of footsteps and the two delayed shoulders.
      b.expandByScalar(b.distanceToPoint(feet)<6 ? 7 : 3.5)
      if (drop>0) {
        b.min.y=Math.min(b.min.y,-4.01)-drop
        b.max.y-=drop
      }
    }
    return b.max.y>=water-.06 && this.view.intersectsBox(b)
  }

  // Called once per *actual* camera, after Three updates its matrices.
  // The sun doesn't sink any bodies and the mirror clips below water.
  crop(world: World, feet: Vector3, camera: Camera, shadow: boolean, water: number) {
    this.view.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for (const cell of world.cells.values()) {
      const d=shadow ? 0 : Math.hypot(cell.x-world.origin.x-feet.x,cell.z-world.origin.z-feet.z)
      const t=Math.max(0,Math.min(1,(d-SINK.start)/(SINK.end-SINK.start)))
      const drop=SINK.depth*(t*t*(3-2*t))**4
      for (const surface of cell.surfaces) {
        const {mesh,kind}=surface, bed=kind==='bed', g=mesh.geometry
        if (!mesh.visible || (bed ? shadow : kind!=='body')) continue
        if (!bed && d>SINK.end+.001) {
          this.hidden.push(mesh); mesh.visible=false
          continue
        }
        // Moving islands, the parting veil and any hand-shaped surface
        // retain their own live bounds. Never cache a deformed pose.
        if (surface.displaced || (!bed && cell.site==='drift') || !this.view.intersectsObject(mesh)) continue
        const count=g.index!.count, parts=Math.ceil(count/span)
        let start=0, end=parts
        if (!this.visible(g.boundingBox!,mesh.position,bed,drop,water,feet)) end=0
        else if (parts>2) {
          let boxes=bounds.get(g)
          if (!boxes) { boxes=[]; bounds.set(g,boxes) }
          while (start<end && !this.visible(segment(g,boxes,start),mesh.position,bed,drop,water,feet)) start++
          while (end>start+1 && !this.visible(segment(g,boxes,end-1),mesh.position,bed,drop,water,feet)) end--
        }
        if (start===end) {
          this.hidden.push(mesh); mesh.visible=false
        } else if (start || end<parts) {
          this.trimmed.push(g)
          g.setDrawRange(start*span,Math.min(count,end*span)-start*span)
        }
      }
    }
  }

  uncrop() {
    for (const mesh of this.hidden) mesh.visible=true
    for (const g of this.trimmed) g.setDrawRange(0,Infinity)
    this.hidden.length=this.trimmed.length=0
  }

  prepare(world: World, eye: Vector3, light: boolean, secondary: boolean) {
    const range=light ? 11 : 20
    const bankRange=light ? 9 : 14
    for (const cell of world.cells.values()) {
      const x=cell.x-world.origin.x, z=cell.z-world.origin.z
      for (const surface of cell.surfaces) {
        const bed=surface.kind==='bed', mesh=surface.mesh
        if (surface.displaced || (bed && (Math.max(Math.abs(x),Math.abs(z))>2*CELL || mesh.geometry.hasAttribute('uv1')))) continue
        const box=mesh.geometry.boundingBox!
        const dx=Math.max(0,box.min.x+x-eye.x,eye.x-x-box.max.x)
        const dz=Math.max(0,box.min.z+z-eye.z,eye.z-z-box.max.z)
        const g=mesh.geometry
        if (dx*dx+dz*dz>(bed ? bankRange*bankRange : range*range)) {
          this.primary.use(mesh,detail(g,bed))
        } else if (!bed) {
          if (g.index && g.index.count>=18000) this.primary.use(mesh,detail(g,false,true))
          if (secondary) this.secondary.use(mesh,detail(g,false))
        }
      }
    }
  }

  focus() { this.secondary.restore() }

  restore() {
    this.uncrop()
    this.secondary.restore()
    this.primary.restore()
  }
}
