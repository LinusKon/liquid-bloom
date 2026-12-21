import { Vector3, type BufferGeometry, type Material, type Mesh, type Scene } from 'three'
import { haven } from './afterglow'
import { clay } from './clay'
import type { GardenPlot } from './collection'
import { drift, moor } from './drift'
import { blossom, buds, threads } from './flower'
import { bounds, Mass, overlaps, type Extent, type Kind, type Settling } from './form'
import { garden } from './gardens'
import { grotto } from './grotto'
import { coastalPass, isWood, tidalSite, type Plot } from './habitat'
import type { Journal } from './journal'
import { wildflowers } from './meadow'
import { apron, bed, bedHeight, bedReach, levelAt, relief, seatRoots, soilCenters } from './relief'
import { Resonance } from './resonance'
import { outcrop, sanctuary } from './sanctuary'
import { coast, tide } from './sculpt'
import { Shore } from './shore'
import { BLOCK, CELL, cellOf, hash, isHaven, keyOf, type Stroke } from './space'
import { woodland } from './woodland'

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

// A bloom on the highest folded lip gives the hills a second kind of prize.
// Select before replaying edits: pulling the lip must move this same flower.
function summit(g: BufferGeometry) {
  const p=g.getAttribute('position'), ink=g.getAttribute('ink')
  let peak=4.8, vertex=-1
  for (let i=0;i<p.count;i++) {
    const y=p.getY(i)
    if (y>peak && ink.getX(i)===0) { peak=y; vertex=i }
  }
  return vertex
}

// Use the original roots even after a pick or sideways pull. A visit must
// not change the order of surfaces that transplants are anchored to.
function rootNearby(seed: number, cell: Cell, x: number, z: number) {
  for (const {mesh,vertex} of wildflowers(seed,cell)) {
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
    if (!overlaps(box,left,right,back,front)) continue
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
  private readonly pending: [number,number][] = []
  private previewArea?: Extent
  private pourTail?: { start: number; area: Extent }

  constructor(scene: Scene, journal: Journal, shell: Material, sheet: Material, veil: Mesh['onBeforeRender'],
    private readonly opal: Material, private readonly mineral: Material, private readonly evening: Material,
    private readonly prism: Mesh['onBeforeRender']) {
    this.scene=scene; this.journal=journal; this.shell=shell; this.sheet=sheet; this.veil=veil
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
    const [x,,z]=stroke.points[0], r=stroke.radius+apron
    return this.plotsIn(x-r,x+r,z-r,z+r,Number(stroke.afterPlot ?? 0))
  }

  private surfacePlots(g: BufferGeometry, x: number, z: number) {
    if (!g.boundingBox) g.computeBoundingBox()
    const {min,max}=g.boundingBox!
    return this.plotsIn(x+min.x-apron,x+max.x+apron,z+min.z-apron,z+max.z+apron)
  }

  private mount(g: BufferGeometry, x: number, z: number, kind: Kind, material=kind==='bed' ? this.sheet : this.shell) {
    if (kind==='body' && this.journal.collection.plots.length) {
      const plots=this.surfacePlots(g,x,z)
      if (plots.length) seatRoots(g,this.journal.seed,x,z,plots)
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

  private remove(mass: Mass) {
    if (mass.kind==='body') this.resonance.detach(mass.mesh.geometry)
    this.shore.surfaces.delete(mass)
    this.scene.remove(mass.mesh)
    mass.mesh.geometry.dispose()
  }

  private load(i: number, j: number, casts?: Cell['casts']) {
    const x=i*CELL, z=j*CELL, { seed, strokes } = this.journal
    const site=tidalSite(seed,i,j)
    const pass=coastalPass(seed,i,j)
    const cell: Cell = { x,z,site,wood:!site && !pass && isWood(seed,i,j),perch:-1,surfaces:[],casts:casts ?? new Map() }
    const cellKey=keyOf(i,j)
    this.cells.set(cellKey,cell)
    const r=CELL/2+bedReach
    const plots=this.plotsIn(x-r,x+r,z-r,z+r)
    const ground=bed(seed,i,j,plots)
    const base=this.mount(ground,x,z,'bed')
    soilCenters(ground,x,z,base.displaced ? this.surfacePlots(ground,x,z) : plots)
    cell.surfaces.push(base)
    if (i===0 && j===0) {
      for (const make of [tide,blossom,buds,threads,coast]) {
        const geometry=make()
        if (make===tide) cell.perch=summit(geometry)
        cell.surfaces.push(this.mount(geometry,0,0,make===threads ? 'veil' : 'body'))
      }
    } else if (site==='drift') {
      const group=drift(seed,i,j)
      cell.perch=group.perch
      for (const hull of group.bodies) cell.surfaces.push(this.mount(hull,x,z,'body'))
    } else if (site==='grotto') {
      cell.surfaces.push(this.mount(grotto(seed,i,j),x,z,'body',this.opal))
    } else if (isHaven(site)) {
      const landing=haven(site,seed,i,j)
      cell.perch=landing.perch
      cell.surfaces.push(this.mount(landing.geometry,x,z,'body',this.evening))
    } else if (site) {
      const landing=sanctuary(site,seed,i,j)
      cell.perch=landing.perch
      cell.surfaces.push(this.mineralBody(landing.geometry,x,z,site==='crystal'))
    } else {
      const floor=(u: number,v: number)=>relief(seed,u+x,v+z)
      if (cell.wood) {
        const grove=woodland(seed,i,j,floor,ground.getAttribute('canopy').array as Uint8Array)
        cell.perch=grove.perch
        cell.surfaces.push(this.mount(grove.geometry,x,z,'body'))
      } else {
        if (!pass) {
          const geometry=garden(seed,i,j,floor)
          if (hash(seed^0x1ef5,i,j)%13===0) cell.perch=summit(geometry)
          cell.surfaces.push(this.mount(geometry,x,z,'body'))
        }
        // Append rather than insert: saved gardens can refer to a face by
        // its surface number. On the coast the two banks preview the next pair.
        const k=hash(seed^0x7165,i,j)
        if ((pass || (k%4===0 && Math.abs(i)>=2)) && !this.journal.clearBanks.has(cellKey)) {
          // At the northern end the other neighbour is a floating garden.
          for (let n=pass && j===1 ? 1 : 0;n<(pass ? 2 : 1);n++) {
            const key=hash(k,n,4)
            const u=(8+(key&7)*.49)*(pass ? (n ? 1 : -1) : key&8 ? 1 : -1)
            const v=pass ? (n ? -7.3 : 7.3) : (key>>>9&255)*.09-11.5
            const h=floor(u,v)
            if (!pass && (Math.abs(floor(u+.9,v)-h)>.57 || Math.abs(floor(u,v+.9)-h)>.57)) continue
            if (rootNearby(seed,cell,u,v)) continue
            const kind=pass ? bankKinds[(j+11)/2-n]
              : h<9 ? 'amber' : h<18 ? 'ribbon' : 'crystal'
            cell.surfaces.push(this.mineralBody(outcrop(kind,key,u,h,v),x,z,kind==='crystal'))
          }
        }
      }
    }
    if (!casts && strokes.length) this.recast(cell,strokes,strokes.map(s=>bounds(s)))
  }

  private naturalGround(x: number, z: number) {
    const h=relief(this.journal.seed,x,z)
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

  terrace(plot: Plot) {
    // Rebuild the skins as on re-entry. Neighbouring roots may straddle the
    // edge even when the bed of that cell is just outside the garden.
    const area={left:plot.x-bedReach,right:plot.x+bedReach,back:plot.z-bedReach,front:plot.z+bedReach}
    for (const cell of this.cells.values()) {
      if (!cell.surfaces.some(surface=>surface.touches(area))) continue
      for (const mass of cell.surfaces) this.remove(mass)
      // A poured body is independent of the supporting skin.
      this.load(cell.x/CELL,cell.z/CELL,cell.casts)
    }
    this.revision++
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
        else this.pending.push([x,z])
      }
      const center=this.cells.get(keyOf(ix,iz))!
      this.habitat=center.site ?? (center.wood ? 'wood' : undefined)
      // The complete inner ring is ready. Leave the first outer cell off
      // the frame that also uploads the new height strip and both light views.
      return
    }
    const next = this.pending.shift()
    if (next) this.load(next[0],next[1])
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
  shape(change: Stroke, preview: boolean, settling?: Settling) {
    this.revision++
    const edits = preview ? [...this.journal.strokes,change] : this.journal.strokes
    const boxes = edits.map(s=>bounds(s))
    let area = preview ? boxes[boxes.length-1] : bounds(change), previous = this.previewArea
    this.previewArea = preview ? area : undefined
    // Once the bead has passed, the rest of a pour is immutable. Only re-cast
    // the old and new wet end. Cancel/commit still cover the whole gesture.
    if (preview && change.kind==='pour') {
      const start=Math.max(0,change.points.length-2)
      if (this.pourTail) {
        area=bounds(change,Math.min(start,this.pourTail.start))
        previous=this.pourTail.area
      }
      this.pourTail={start, area:bounds(change,start)}
    } else this.pourTail=undefined
    const dirty = previous ? {
      left:Math.min(area.left,previous.left), right:Math.max(area.right,previous.right),
      back:Math.min(area.back,previous.back), front:Math.max(area.front,previous.front),
    } : area
    for (const cell of this.cells.values()) {
      if (change.kind!=='pour') {
        for (const surface of cell.surfaces) {
          if (!surface.touches(dirty)) continue
          const wasDisplaced=surface.displaced
          if (cell.site==='drift' && surface.kind==='body') moor(surface)
          surface.reshape(edits,settling)
          if (surface.kind==='bed' && (wasDisplaced || surface.displaced)) {
            const g=surface.mesh.geometry
            soilCenters(g,cell.x,cell.z,this.surfacePlots(g,cell.x,cell.z))
          }
          this.shore.changed(surface)
        }
      }
      if (overlaps(dirty,cell.x-CELL/2,cell.x+CELL/2,cell.z-CELL/2,cell.z+CELL/2)) {
        this.recast(cell,edits,boxes,dirty)
        if (settling) for (const mass of cell.casts.values()) mass.wetLip(change,settling)
      }
    }
  }

  hideBed(hidden: boolean) {
    for (const cell of this.cells.values()) cell.surfaces[0].mesh.visible = !hidden
  }
}
