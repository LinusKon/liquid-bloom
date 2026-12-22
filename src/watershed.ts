import { bedHeight, bedValue } from './relief'
import { CELL, cellOf, keyOf } from './space'
import type { Cell, World } from './world'

const { abs, floor, max, min }=Math
export const NODE=CELL/112 // the bed's own vertices, on one lattice across all cells
const REACH=64, SIDE=2*REACH+1
const LAKE=2600 // nodes, about 210 m²
const VOLUME=24/NODE**2 // a spring holds 24 m³ before it stops rising
const SPILL=.012

export interface Pond {
  level: number
  depth: number
  nodes: number[] // lattice x, z pairs under the surface
}
export interface Flood {
  pond: Pond
  route: number[] // from the lowest point over the saddle; lattice x, z pairs
  spills: boolean
  drunk: boolean  // it touched a thirsty root before it found a way out
}

type Obstacle = (x: number, z: number, ground: number) => number

// Where loose paint would run. Reads the vertices that carry the walker,
// including pulls, channels and garden terraces. No second height map.
export class Watershed {
  private i=NaN
  private j=NaN
  private cell?: Cell
  private readonly heights=new Float32Array(SIDE*SIDE)
  private readonly parents=new Int32Array(SIDE*SIDE)
  private readonly order=new Int32Array(SIDE*SIDE)
  private readonly heap: number[]=[]

  constructor(private readonly world: World) {}

  // Cells come and go between two readings. Never hold on to one of them.
  begin() { this.i=NaN }

  private at(x: number, z: number) {
    const i=cellOf(x), j=cellOf(z)
    if (i!==this.i || j!==this.j) {
      this.i=i; this.j=j
      this.cell=this.world.cells.get(keyOf(i,j))
    }
    return this.cell
  }

  // NaN outside the loaded landscape. A sideways pull shears the grid, also
  // across a seam: walk back to the untouched coordinates of the triangle that
  // now covers this point, then read the height there.
  height(x: number, z: number, frozen?: Map<Cell,ArrayLike<number>>): number {
    const cell=this.at(x,z)
    if (!cell) return NaN
    const u=x-cell.x, v=z-cell.z, inner=CELL/2-1.7
    let sheared=cell.surfaces[0].displaced
    if (!sheared && (abs(u)>inner || abs(v)>inner)) {
      for (let a=-1;a<=1 && !sheared;a+=2) {
        sheared=!!this.world.cells.get(keyOf(cellOf(x+a*1.7),cellOf(z)))?.surfaces[0].displaced ||
          !!this.world.cells.get(keyOf(cellOf(x),cellOf(z+a*1.7)))?.surfaces[0].displaced
      }
    }
    if (!sheared) return bedHeight(this.skin(cell,frozen),u,v)
    let px=x, pz=z
    for (let k=0;k<6;k++) {
      const c=this.at(px,pz)
      if (!c) return NaN
      const bed=c.surfaces[0]
      if (!bed.displaced) { if (k) break; else continue }
      const p=this.skin(c,frozen), rest=bed.restPositions, a=px-c.x, b=pz-c.z
      const nx=x-(bedValue(p,a,b,0)-bedValue(rest,a,b,0)), nz=z-(bedValue(p,a,b,2)-bedValue(rest,a,b,2))
      const change=abs(nx-px)+abs(nz-pz)
      px=nx; pz=nz
      if (change<.002) break
    }
    const c=this.at(px,pz)
    return c ? bedValue(this.skin(c,frozen),px-c.x,pz-c.z,1) : NaN
  }

  private skin(cell: Cell, frozen?: Map<Cell,ArrayLike<number>>) {
    return frozen?.get(cell) ?? cell.surfaces[0].mesh.geometry.getAttribute('position').array
  }

  // The ground as it was before a stroke. Digging lowers it under the brush;
  // reading that floor again would sink the same line deeper on every sample.
  freeze(x: number, z: number, reach: number) {
    const copies=new Map<Cell,ArrayLike<number>>()
    for (const cell of this.world.cells.values()) {
      if (abs(cell.x-x)>reach+CELL/2 || abs(cell.z-z)>reach+CELL/2) continue
      copies.set(cell,cell.surfaces[0].mesh.geometry.getAttribute('position').array.slice())
    }
    return (px: number, pz: number) => this.height(px,pz,copies)
  }

  // Fill a hollow from its lowest point. Always wet the lowest neighbour next,
  // so the first node below the current level lies beyond the true outlet.
  // Water already standing in an earlier pond counts at its own level.
  flood(x: number, z: number, standing: Map<number,Map<number,number>>, wall?: Obstacle,
    thirsty?: (x: number, z: number, ground: number) => boolean): Flood | undefined {
    const {heights,parents,order,heap}=this
    const cx=Math.round(x/NODE), cz=Math.round(z/NODE)
    heights.fill(NaN); parents.fill(-1); order.fill(0)
    heap.length=0
    const read=(k: number) => {
      const known=heights[k]
      if (known===known) return known
      const gx=cx+k%SIDE-REACH, gz=cz+floor(k/SIDE)-REACH
      let h=this.height(gx*NODE,gz*NODE)
      if (h!==h) h=Infinity
      else {
        if (wall) h=max(h,wall(gx*NODE,gz*NODE,h))
        const still=standing.get(gz)?.get(gx)
        if (still!==undefined) h=max(h,still)
      }
      return heights[k]=h
    }
    // Start in the lowest corner of the square the bead came to rest in.
    let start=REACH*SIDE+REACH
    for (let a=-1;a<=1;a++) for (let b=-1;b<=1;b++) {
      const k=start+a*SIDE+b
      if (read(k)<read(start)) start=k
    }
    const push=(k: number) => {
      const h=heights[k]
      let i=heap.length
      heap.push(k)
      while (i) {
        const up=(i-1)>>1
        if (heights[heap[up]]<=h) break
        heap[i]=heap[up]; i=up
      }
      heap[i]=k
    }
    const pop=() => {
      const top=heap[0], last=heap.pop()!
      const n=heap.length
      if (n) {
        const h=heights[last]
        let i=0
        for (;;) {
          let c=2*i+1
          if (c>=n) break
          if (c+1<n && heights[heap[c+1]]<heights[heap[c]]) c++
          if (heights[heap[c]]>=h) break
          heap[i]=heap[c]; i=c
        }
        heap[i]=last
      }
      return top
    }
    const visited: number[]=[]
    let level=read(start), saddle=0, end=-1, volume=0, drunk=false
    if (level===Infinity) return
    parents[start]=start
    push(start)
    while (heap.length && visited.length<LAKE) {
      const k=pop(), h=heights[k]
      if (h===Infinity) break
      if (h>level) {
        const rise=(h-level)*visited.length
        if (volume+rise>VOLUME) {
          // A deep valley keeps a pool at the bottom, not a lake to the brim.
          level+=(VOLUME-volume)/visited.length
          break
        }
        volume+=rise
        level=h
        saddle=visited.length
      }
      else if (h<level-SPILL) {
        // A node inside the hollow can only be this low before its rim is
        // reached. Afterwards it lies on the outward side of the last saddle.
        if (visited.length>saddle && this.beyond(k,visited,saddle)) { end=k; visited.push(k); break }
      }
      visited.push(k)
      order[k]=visited.length
      const a=k%SIDE, b=floor(k/SIDE)
      if (thirsty?.((cx+a-REACH)*NODE,(cz+b-REACH)*NODE,h)) { end=k; drunk=true; break }
      if (!a || !b || a===SIDE-1 || b===SIDE-1) break
      for (let dz=-1;dz<=1;dz++) for (let dx=-1;dx<=1;dx++) {
        const n=k+dz*SIDE+dx
        if (parents[n]!==-1) continue
        parents[n]=k
        read(n)
        push(n)
      }
    }
    const spills=end>=0
    const route: number[]=[], nodes: number[]=[]
    for (let k=spills ? end : visited[visited.length-1];;k=parents[k]) {
      route.push(cx+k%SIDE-REACH,cz+floor(k/SIDE)-REACH)
      if (parents[k]===k) break
    }
    // Stored from the end; hand it over in the direction of flow.
    for (let a=0,b=route.length-2;a<b;a+=2,b-=2) {
      const u=route[a], v=route[a+1]
      route[a]=route[b]; route[a+1]=route[b+1]; route[b]=u; route[b+1]=v
    }
    let low=level
    const wet=spills && !drunk ? saddle : visited.length
    for (let i=0;i<wet;i++) {
      const k=visited[i]
      if (heights[k]>level-.004) continue
      low=min(low,heights[k])
      nodes.push(cx+k%SIDE-REACH,cz+floor(k/SIDE)-REACH)
    }
    return {pond:{level,depth:level-low,nodes},route,spills,drunk}
  }

  // Follow the discovery back. Paint got here over the last saddle, not from
  // a corner of the hollow that merely had not been wetted yet.
  private beyond(k: number, visited: number[], saddle: number) {
    const {parents,order}=this, rim=visited[saddle]
    for (let n=parents[k];;n=parents[n]) {
      if (n===rim) return true
      if (order[n]<=saddle || parents[n]===n) return false
    }
  }
}
