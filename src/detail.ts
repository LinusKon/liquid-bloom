import { BufferAttribute, BufferGeometry, type Mesh, type Vector3 } from 'three'
import { CELL } from './space'
import type { World } from './world'

// Only connectivity changes. Preserve every patch boundary, UV seam and
// end point; keep enough sides to close even the thinnest stems.
const grids = new WeakMap<BufferGeometry,number[]>()
export function registerPatches(g: BufferGeometry, layout: number[]) {
  grids.set(g,layout)
}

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
  const layout=grids.get(g)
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
    this.secondary.restore()
    this.primary.restore()
  }
}
