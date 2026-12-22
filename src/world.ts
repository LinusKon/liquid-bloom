import { Vector3, type BufferGeometry, type Color, type Material, type Mesh, type Scene } from 'three'
import { clay } from './clay'
import type { GardenPlot } from './collection'
import { Currents } from './current'
import type { Pond } from './watershed'
import { launchPad, moor } from './drift'
import { bounds, Mass, overlaps, type Extent, type Kind } from './form'
import type { Land, Plot, tidalSite } from './habitat'
import type { Journal } from './journal'
import { landscape, unpackBank, type PackedBank } from './landscape'
import { wildflowers } from './meadow'
import { apron, bed, bedHeight, bedReach, levelAt, relief, seatRoots, soilCenters } from './relief'
import { Resonance } from './resonance'
import { outcrop } from './sanctuary'
import { Shore } from './shore'
import { BLOCK, CELL, cellOf, hash, keyOf, type Stroke } from './space'

const down = new Vector3(0,-1,0)
const noPlots: readonly GardenPlot[] = []
const bankKinds = ['amber','crystal','ribbon','amber','ribbon','crystal'] as const

export interface Cell {
  x: number
  z: number
  wood: boolean
  site: ReturnType<typeof tidalSite>
  perch: number
  surfaces: Mass[]
  casts: Map<string,Mass>
}

// Paint that has gathered on the ground, thick enough to stand on.
export interface Float {
  readonly level: number
  readonly x: number
  readonly z: number
  readonly depth: number
  readonly color: Color
  readonly pond: Pond
  readonly mass: Mass
  holds(x: number, z: number): boolean
}

interface PendingBank { i: number; j: number; bank?: PackedBank }

// Use the original roots even after a pick or sideways pull. A visit must
// not change the order of surfaces that transplants are anchored to.
function rootNearby(land: Land, cell: Cell, x: number, z: number) {
  for (const {mesh,vertex} of wildflowers(land,cell)) {
    const p=cell.surfaces[mesh].restPositions, offset=3*vertex
    if ((p[offset]-x)**2+(p[offset+2]-z)**2<2.3**2) return true
  }
  return false
}

// The camera never sees the edge of the residency window. Order the next ring
// near to far; on ordinary walking frames only one distant cell is constructed.
const offsets: [number,number][] = []
for (let i=-3; i<=3; i++) for (let j=-3; j<=3; j++) if (i*i+j*j<=13) offsets.push([i,j])
offsets.sort(([a,b],[c,d])=>a*a+b*b-c*c-d*d)

// Backwards dependency walk: an earlier pour can have been pulled across an
// arbitrary number of block boundaries. Include its entire chain, in order.
function nearby(x: number, z: number, edits: readonly Stroke[], boxes: Extent[]) {
  let left=x, right=x+BLOCK, back=z, front=z+BLOCK, hasClay=false
  const relevant: Stroke[] = []
  for (let i=edits.length-1; i>=0; i--) {
    const box=boxes[i], stroke=edits[i]
    if (stroke.trough || !overlaps(box,left,right,back,front)) continue
    if (stroke.kind==='pull') {
      left=Math.min(left,box.left); right=Math.max(right,box.right)
      back=Math.min(back,box.back); front=Math.max(front,box.front)
    }
    if (stroke.kind==='pour') hasClay=true
    relevant.push(stroke)
  }
  return hasClay ? relevant.reverse() : null
}

export class World {
  readonly origin = new Vector3()
  readonly shore = new Shore()
  readonly resonance = new Resonance()
  readonly cells = new Map<string,Cell>()
  habitat?: Cell['site'] | 'wood'
  revision = 0
  private readonly probe = new Vector3()
  private readonly scene: Scene
  private readonly journal: Journal
  private readonly shell: Material
  private readonly sheet: Material
  private readonly veil: Mesh['onBeforeRender']
  private readonly pending: PendingBank[] = []
  private worker?: Worker
  private working?: PendingBank
  private previewArea?: Extent
  // Whatever runs over the ground or along a pour has to look again.
  onShape?: (area: Extent, draft?: Stroke) => void
  // Roots of springs and blooms. Small plants and garden beds keep off them.
  readonly fixtures: {x: number; z: number; r: number}[] = []
  readonly floats = new Set<Float>()
  readonly currents = new Currents()

  constructor(scene: Scene, journal: Journal, shell: Material, sheet: Material, veil: Mesh['onBeforeRender'],
    private readonly opal: Material, private readonly mineral: Material, private readonly evening: Material,
    private readonly prism: Mesh['onBeforeRender']) {
    this.scene=scene; this.journal=journal; this.shell=shell; this.sheet=sheet; this.veil=veil
    this.startWorker(journal.land)
  }

  private startWorker({seed,kept}: Land) {
    if (typeof Worker==='undefined') return
    let worker: Worker
    try {
      worker=new Worker(new URL('./bank-worker.ts',import.meta.url),{type:'module'})
    } catch (error) {
      if (error instanceof DOMException && error.name==='SecurityError') return
      throw error
    }
    worker.onmessage=({data}: MessageEvent<PackedBank | null>)=>{
      if (!data) this.worker=worker
      else {
        // A turn or trip can already have retired this exact ticket. Never
        // match a late reply to a new visit just because its coordinates fit.
        this.working!.bank=data
        this.working=undefined
      }
      this.prepareBank()
    }
    worker.onerror=worker.onmessageerror=()=>{
      this.worker=this.working=undefined
      worker.terminate()
    }
    worker.postMessage({seed,kept})
  }

  private bedPlots(i: number,j: number) {
    const x=i*CELL,z=j*CELL,r=CELL/2+bedReach
    return this.plotsIn(x-r,x+r,z-r,z+r)
  }

  // One build in flight and at most two banks ahead. No graphics context
  // in the worker, no speculative land outside the existing 45-cell window.
  private prepareBank() {
    if (!this.worker || this.working) return
    const next=this.pending[0]?.bank ? this.pending[1] : this.pending[0]
    if (!next || next.bank) return
    const {i,j}=next
    const plots=this.bedPlots(i,j).map(({x,y,z})=>({x,y,z}))
    this.working=next
    this.worker.postMessage({i,j,plots})
  }

  // A plot lives in its centre cell only. Query the full footprint, including
  // crowns growing out of another cell and pulls whose grip crossed a seam.
  plotsIn(left: number, right: number, back: number, front: number, since=0): readonly GardenPlot[] {
    const {collection}=this.journal
    if (since>=collection.plots.length) return noPlots
    let found: GardenPlot[] | undefined
    const endX=cellOf(right), endZ=cellOf(front)
    for (let j=cellOf(back);j<=endZ;j++) for (let i=cellOf(left);i<=endX;i++) {
      for (const plot of collection.plotsInCell(i,j)) {
        if (plot.order<=since || plot.x<left || plot.x>right || plot.z<back || plot.z>front) continue
        (found ??= []).push(plot)
      }
    }
    return found ?? noPlots
  }

  private readonly laterPlots = (stroke: Stroke) => {
    const since=Number(stroke.afterPlot ?? 0)
    if (stroke.trough) {
      const {left,right,back,front}=bounds(stroke)
      return this.plotsIn(left-apron,right+apron,back-apron,front+apron,since)
    }
    const [x,,z]=stroke.points[0], r=stroke.radius+apron
    return this.plotsIn(x-r,x+r,z-r,z+r,since)
  }

  private surfacePlots(g: BufferGeometry, x: number, z: number) {
    if (!g.boundingBox) g.computeBoundingBox()
    const {min,max}=g.boundingBox!
    return this.plotsIn(x+min.x-apron,x+max.x+apron,z+min.z-apron,z+max.z+apron)
  }

  private mount(g: BufferGeometry, x: number, z: number, kind: Kind, material=kind==='bed' ? this.sheet : this.shell) {
    if (kind==='body' && this.journal.collection.plots.length) {
      const plots=this.surfacePlots(g,x,z)
      if (plots.length) seatRoots(g,this.journal.land,x,z,plots)
    }
    const mass = new Mass(g,material,x,z,kind,this.laterPlots)
    mass.mesh.position.set(x-this.origin.x,0,z-this.origin.z)
    if (kind==='veil') mass.mesh.onBeforeRender = this.veil
    if (kind!=='cast' && this.journal.strokes.length) mass.reshape(this.journal.strokes)
    if (kind==='body') this.resonance.attach(g,x,z)
    this.shore.surfaces.add(mass)
    this.scene.add(mass.mesh)
    return mass
  }

  private mineralBody(g: BufferGeometry, x: number, z: number, crystal: boolean) {
    const body=this.mount(g,x,z,'body',this.mineral)
    if (crystal) {
      // Colour and depth are still opaque. Read the sunlit landscape after
      // the horizon (4), but before the veil (6) takes its own snapshot.
      body.mesh.renderOrder=5
      body.mesh.onBeforeRender=this.prism
    }
    return body
  }

  remove(mass: Mass) {
    if (mass.kind==='body') this.resonance.detach(mass.mesh.geometry)
    this.shore.surfaces.delete(mass)
    this.scene.remove(mass.mesh)
    const g=mass.mesh.geometry
    if (mass.kind==='bed') {
      // These two GPU buffers belong to the entire lattice, not this bank.
      // Three releases every attached attribute when a geometry is retired.
      g.setIndex(null)
      g.deleteAttribute('uv')
    }
    g.dispose()
  }

  // Blooms and pools change with the paint that reaches them. They hold the
  // walker like any other mass, but are never one of a cell's numbered faces.
  raise(g: BufferGeometry, x: number, z: number, kind: 'bloom' | 'pool', material: Material) {
    const mass=new Mass(g,material,x,z,kind,this.laterPlots)
    mass.mesh.position.set(x-this.origin.x,0,z-this.origin.z)
    this.shore.surfaces.add(mass)
    this.scene.add(mass.mesh)
    return mass
  }

  private load(i: number, j: number, casts?: Cell['casts'], bank?: PackedBank) {
    const x=i*CELL, z=j*CELL, {seed,land,strokes}=this.journal
    const plots=this.bedPlots(i,j)
    // A cold start, teleport or late worker must never leave a hole, change
    // surface order, or postpone the arrival of terrain at the horizon.
    const {site,pass,wood,perch,soil,bodies}=bank ? unpackBank(bank) : landscape(land,i,j,plots)
    const cell: Cell={x,z,site,wood,perch,surfaces:[],casts:casts ?? new Map()}
    const cellKey=keyOf(i,j)
    this.cells.set(cellKey,cell)
    const ground=bed(soil)
    const base=this.mount(ground,x,z,'bed')
    soilCenters(ground,x,z,base.displaced ? this.surfacePlots(ground,x,z) : plots)
    cell.surfaces.push(base)
    for (const {geometry,skin,buoy} of bodies) {
      if (buoy) launchPad(geometry,buoy)
      if (skin==='mineral') cell.surfaces.push(this.mineralBody(geometry,x,z,site==='crystal'))
      else cell.surfaces.push(this.mount(geometry,x,z,skin==='veil' ? 'veil' : 'body',
        skin==='opal' || skin==='evening' ? this[skin] : this.shell))
    }
    // Append rather than insert: saved gardens can refer to a face by
    // its surface number. On the coast the two banks preview the next pair.
    if (!site && !wood && (i || j) && !this.journal.clearBanks.has(cellKey)) {
      const k=hash(seed^0x7165,i,j)
      if (pass || (k%4===0 && Math.abs(i)>=2 && !land.area(i,j).bank && !land.area(i,j).core)) {
        const floor=(u: number,v: number)=>relief(land,u+x,v+z)
        // At the northern end the other neighbour is a floating garden.
        for (let n=pass && j===1 ? 1 : 0;n<(pass ? 2 : 1);n++) {
          const key=hash(k,n,4)
          const u=(8+(key&7)*.49)*(pass ? (n ? 1 : -1) : key&8 ? 1 : -1)
          const v=pass ? (n ? -7.3 : 7.3) : (key>>>9&255)*.09-11.5
          const h=floor(u,v)
          if (!pass && (Math.abs(floor(u+.9,v)-h)>.57 || Math.abs(floor(u,v+.9)-h)>.57)) continue
          if (rootNearby(land,cell,u,v)) continue
          const kind=pass ? bankKinds[(j+11)/2-n]
            : h<9 ? 'amber' : h<18 ? 'ribbon' : 'crystal'
          cell.surfaces.push(this.mineralBody(outcrop(kind,key,u,h,v),x,z,kind==='crystal'))
        }
      }
    }
    if (!casts && strokes.some(s=>s.kind==='pour')) this.recast(cell,strokes,strokes.map(bounds))
  }

  private naturalGround(x: number, z: number) {
    const h=relief(this.journal.land,x,z)
    const plot=this.journal.collection.plotAt(x,z,apron)
    return plot ? h+(plot.y-h)*levelAt(plot,x,z) : h
  }

  // Ground for light-footed residents. An untouched bed is a regular grid;
  // a sideways grab breaks that assumption, so use the actual mesh there.
  groundAt(x: number, z: number) {
    const cell=this.cells.get(keyOf(cellOf(x),cellOf(z)))
    if (!cell) return this.naturalGround(x,z)
    const ground=cell.surfaces[0]
    if (!ground.displaced) return bedHeight(ground.mesh.geometry.getAttribute('position').array,x-cell.x,z-cell.z)
    this.probe.set(x-this.origin.x,Math.max(58,ground.mesh.geometry.boundingBox!.max.y+1),z-this.origin.z)
    this.shore.cast(this.probe,down,this.probe.y+80,'ground')
    return this.shore.target ? this.shore.point.y : this.naturalGround(x,z)
  }

  // The paint under a paw, if some has gathered here, or the ground itself.
  afloat(x: number, z: number, ground=this.groundAt(x,z)) {
    let y=ground
    for (const pool of this.floats) if (pool.level>y && pool.holds(x,z)) y=pool.level
    return y
  }

  terrace(plot: Plot) {
    // Rebuild the skins as on re-entry. Neighbouring roots may straddle the
    // edge even when the bed of that cell is just outside the garden.
    const area={left:plot.x-bedReach,right:plot.x+bedReach,back:plot.z-bedReach,front:plot.z+bedReach}
    for (let k=0;k<this.pending.length;k++) {
      const {i,j}=this.pending[k]
      if (Math.abs(i*CELL-plot.x)<=CELL/2+bedReach && Math.abs(j*CELL-plot.z)<=CELL/2+bedReach) {
        this.pending[k]={i,j}
      }
    }
    for (const cell of this.cells.values()) {
      if (!cell.surfaces.some(surface=>surface.touches(area))) continue
      for (const mass of cell.surfaces) this.remove(mass)
      // A poured body is independent of the supporting skin.
      this.load(cell.x/CELL,cell.z/CELL,cell.casts)
    }
    this.revision++
    this.onShape?.(area)
  }

  follow(feet: Vector3) {
    const ix=cellOf(feet.x), iz=cellOf(feet.z)
    if (!this.cells.size || ix*CELL!==this.origin.x || iz*CELL!==this.origin.z) {
      this.origin.set(ix*CELL,0,iz*CELL)
      this.pending.length = 0
      for (const [key,cell] of this.cells) {
        const dx=ix-cell.x/CELL, dz=iz-cell.z/CELL
        if (dx*dx+dz*dz<=13) continue
        for (const mass of cell.surfaces) this.remove(mass)
        for (const mass of cell.casts.values()) this.remove(mass)
        this.cells.delete(key)
      }
      for (const mass of this.shore.surfaces) {
        mass.mesh.position.set(mass.x-this.origin.x,0,mass.z-this.origin.z)
      }
      for (const [dx,dz] of offsets) {
        const x=ix+dx, z=iz+dz
        if (this.cells.has(keyOf(x,z))) continue
        if (Math.max(Math.abs(dx),Math.abs(dz))<=2) this.load(x,z)
        else this.pending.push({i:x,j:z})
      }
      this.prepareBank()
      const center=this.cells.get(keyOf(ix,iz))!
      this.habitat=center.site ?? (center.wood ? 'wood' : undefined)
      // The complete inner ring is ready. Leave the first outer cell off
      // the frame that also uploads the new height strip and both light views.
      return
    }
    const next=this.pending.shift()
    if (next) {
      this.prepareBank()
      this.load(next.i,next.j,undefined,next.bank)
    }
  }

  private recast(cell: Cell, edits: readonly Stroke[], boxes: Extent[], dirty?: Extent) {
    for (let z=cell.z-CELL/2; z<cell.z+CELL/2; z+=BLOCK) {
      for (let x=cell.x-CELL/2; x<cell.x+CELL/2; x+=BLOCK) {
        if (dirty && !overlaps(dirty,x,x+BLOCK,z,z+BLOCK)) continue
        const key = keyOf(x,z), old = cell.casts.get(key)
        const list = nearby(x,z,edits,boxes)
        if (old) {
          this.remove(old)
          cell.casts.delete(key)
        }
        if (!list) continue
        const mesh = clay(x,z,list)
        if (mesh) cell.casts.set(key,this.mount(mesh,x,z,'cast'))
      }
    }
  }

  // History stays untouched while a gesture is live. Each preview replaces
  // the previous one, so cancelling and undoing also restore its old footprint.
  shape(change: Stroke, preview: boolean) {
    this.revision++
    const edits = preview ? [...this.journal.strokes,change] : this.journal.strokes
    const boxes = change.trough ? undefined : edits.map(bounds)
    const area = bounds(change), previous = this.previewArea
    this.previewArea = preview ? area : undefined
    const dirty = previous ? {
      left:Math.min(area.left,previous.left), right:Math.max(area.right,previous.right),
      back:Math.min(area.back,previous.back), front:Math.max(area.front,previous.front),
    } : area
    for (const cell of this.cells.values()) {
      if (change.kind!=='pour') {
        for (const surface of cell.surfaces) {
          if (change.trough && surface.kind!=='bed' || !surface.touches(dirty)) continue
          const wasDisplaced=surface.displaced
          if (cell.site==='drift' && surface.kind==='body') moor(surface)
          surface.reshape(edits)
          if (surface.kind==='bed' && (wasDisplaced || surface.displaced)) {
            const g=surface.mesh.geometry
            soilCenters(g,cell.x,cell.z,this.surfacePlots(g,cell.x,cell.z))
          }
          this.shore.changed(surface)
        }
      }
      if (boxes && overlaps(dirty,cell.x-CELL/2,cell.x+CELL/2,cell.z-CELL/2,cell.z+CELL/2))
        this.recast(cell,edits,boxes,dirty)
    }
    this.onShape?.(dirty,preview ? change : undefined)
  }

  // The nearest fixed root whose own ground comes within reach.
  rootedAt(x: number, z: number, reach=0) {
    return this.fixtures.some(f=>(f.x-x)**2+(f.z-z)**2<(f.r+reach)**2)
  }

  hideBed(hidden: boolean) {
    for (const cell of this.cells.values()) cell.surfaces[0].mesh.visible = !hidden
  }
}
