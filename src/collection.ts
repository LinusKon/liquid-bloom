import { PLOT_RADIUS, type Plot } from './habitat'
import { cellOf, keyOf } from './space'

export const rarities = ['Common','Uncommon','Rare','Mythic'] as const
// Append only: a cutting remembers its index across visits. The journal and
// the living flowers share swatches (shade, body and the thin luminous lip).
export const species = [
  {name:'Sunblush',     points: 5,tier:0,low:'#750b35',tint:'#ff4078',rim:'#ffc3a6'},
  {name:'Tidebell',     points: 7,tier:0,low:'#3d24ad',tint:'#657cff',rim:'#96f6ff'},
  {name:'Pearldrop',    points: 8,tier:1,low:'#9c419f',tint:'#ffd6ed',rim:'#fff9ee'},
  {name:'Fountain fern',points: 6,tier:0,low:'#084c7c',tint:'#26e6bc',rim:'#bbffba'},
  {name:'Ember lily',   points:12,tier:1,low:'#ce290f',tint:'#ff9621',rim:'#ff3522'},
  {name:'Star orchid',  points:40,tier:3,low:'#ffb221',tint:'#fff4dc',rim:'#fff9ec'},
  {name:'Honeycup',     points: 6,tier:0,low:'#f87a09',tint:'#ffe347',rim:'#fffdb1'},
  {name:'Plumcap',      points: 5,tier:0,low:'#651888',tint:'#cd6dfa',rim:'#ffbfe8'},
  {name:'Sea glass',    points:10,tier:1,low:'#007577',tint:'#42ecc1',rim:'#cdfff4'},
  {name:'Foxfire',      points:11,tier:1,low:'#a20f42',tint:'#ff5f29',rim:'#ffdb46'},
  {name:'Velvet plume', points: 9,tier:1,low:'#3c1d93',tint:'#9662f8',rim:'#edbeff'},
  {name:'Heartvine',    points:18,tier:2,low:'#ab0946',tint:'#ff589f',rim:'#ffe1d6'},
  {name:'Moonsail',     points:21,tier:2,low:'#228ca6',tint:'#abfff2',rim:'#fffef3'},
  {name:'Firewheel',    points:23,tier:2,low:'#8d0937',tint:'#ff3629',rim:'#ffbd32'},
  {name:'Dusk moth',    points:45,tier:3,low:'#180b50',tint:'#9749ff',rim:'#54fff7'},
  {name:'Cloud harp',   points:50,tier:3,low:'#2647bc',tint:'#59caff',rim:'#f2ffff'},
  {name:'Prism iris',   points:24,tier:2,low:'#291c98',tint:'#46dfff',rim:'#f2fcff'},
  {name:'Silk lantern', points:25,tier:2,low:'#920954',tint:'#ff8298',rim:'#ffec94'},
  {name:'Coral crown',  points:26,tier:2,low:'#a60c27',tint:'#ff633d',rim:'#ffe68f'},
  {name:'Star geode',   points:55,tier:3,low:'#301062',tint:'#9872ff',rim:'#86fff6'},
  {name:'Cloud koi',    points:60,tier:3,low:'#bd1850',tint:'#fff1dd',rim:'#ffaa36'},
  {name:'Sun nautilus', points:65,tier:3,low:'#aa3d00',tint:'#ffbf31',rim:'#fffac7'},
  {name:'Rain parasol', points:70,tier:3,low:'#092578',tint:'#06ded7',rim:'#aaffee'},
  {name:'Pearl cradle', points:75,tier:3,low:'#652076',tint:'#ffb9cf',rim:'#bafaff'},
  {name:'Phoenix bud',  points:80,tier:3,low:'#370957',tint:'#ff3517',rim:'#ffcd38'},
  {name:'Dew tulip',    points:32,tier:2,low:'#7c1236',tint:'#ff9e33',rim:'#fff7bd'},
  {name:'Prism cup',    points:32,tier:2,low:'#411b86',tint:'#6cbcfa',rim:'#ffcdfa'},
  {name:'Silk star',    points:32,tier:2,low:'#8b2059',tint:'#ff5990',rim:'#c9fff0'},
  {name:'Echo orchid',  points:32,tier:2,low:'#510491',tint:'#c184ff',rim:'#ffdef5'},
  {name:'Sail lily',    points:32,tier:2,low:'#045b7b',tint:'#1edda5',rim:'#fff197'},
  {name:'Charm bells',  points:32,tier:2,low:'#91315b',tint:'#ffac59',rim:'#ffdafa'},
] as const
export const riverFlowers={tulip:25,prism:26,air:27,echo:28,glide:29,chime:30} as const
export const bearsNectar=(kind: number)=>kind>=riverFlowers.tulip && kind<=riverFlowers.chime
export const BOUQUET = 6
export const CAPACITY = 8

// A single absorbed pigment in linear RGB. Animation and travelling roots
// are transient; the colour belongs to the specimen, not to its location.
export type Sap = [number,number,number]
export interface Flower { id: string; kind: number; gene: number; sap?: Sap }
export interface Visit extends Plot { yaw: number; pitch: number; facing: number }
interface Site extends Plot { yaw: number }
interface SavedSite extends Site { filled: boolean }
export interface GardenPlot extends SavedSite { order: number; count: number }
// A permanent skin has stable indices even when a sculpting stroke pulls it.
// A pour, by contrast, is remeshed after every edit, so retain its drop point.
export interface Planting extends Plot {
  pin?: { i: number; j: number; mesh: number; face: number; u: number; v: number }
}
export interface Cutting extends Flower { at?: Planting; awarded: boolean }
interface Page { plot?: Site; plots?: SavedSite[]; home?: number; plants: Cutting[]; trail?: Visit }
const vacant: readonly GardenPlot[] = []

function position(p: Plot) {
  return p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
}

function valid(p: Cutting) {
  if (!p || typeof p.id!=='string' || !Number.isInteger(p.kind) || !species[p.kind] ||
      !Number.isInteger(p.gene) || p.gene<0 || p.gene>0xffffffff || typeof p.awarded!=='boolean') return false
  if (!p.at) return true
  const b=p.at.pin
  return position(p.at) && (!b || (Number.isInteger(b.i) && Number.isInteger(b.j) &&
    Number.isInteger(b.mesh) && Number.isInteger(b.face) && b.mesh>=0 && b.face>=0 &&
    Number.isFinite(b.u) && Number.isFinite(b.v)))
}

export function plantingCell(at: Planting) {
  return at.pin ? keyOf(at.pin.i,at.pin.j) : keyOf(cellOf(at.x),cellOf(at.z))
}

// One record per removed wild specimen. A carried flower has no site; a
// transplanted one never reappears at its source. Points derive from those
// same records, so a saved bag and score cannot get out of step on reload.
export class Collection {
  readonly plots: GardenPlot[] = []
  private readonly sites = new Map<string,GardenPlot[]>()
  private home = 0
  trail?: Visit
  readonly picked = new Map<string,Cutting>()
  readonly planted = new Map<string,Set<Cutting>>()
  readonly bag: Cutting[] = []
  readonly discoveries = new Set<number>()
  points = 0
  // A plot remembers its first full bloom even after a transplant. Count
  // that same durable flag on old saves, never the number of 8/8 visits.
  completed = 0
  private nectarFlowers = 0
  get nectar() { return this.completed+this.nectarFlowers }
  private readonly store: (page:Page)=>void

  constructor(page: Page | null, store: (page:Page)=>void) {
    this.store=store
    if (!page) return
    // The old single garden is always site 1. Rebuild occupancy from rooted
    // cuttings; a full garden on an old save may have more than eight.
    if (Array.isArray(page.plots)) {
      for (const p of page.plots) if (position(p) && Number.isFinite(p.yaw)) this.register(p,p.filled===true)
    } else if (page.plot && position(page.plot) && Number.isFinite(page.plot.yaw)) this.register(page.plot,false)
    this.home=page.home && this.plots[page.home-1] ? page.home : this.plots.length
    if (this.plot && page.trail && position(page.trail) && Number.isFinite(page.trail.yaw) &&
        Number.isFinite(page.trail.pitch) && Number.isFinite(page.trail.facing)) this.trail=page.trail
    if (!Array.isArray(page.plants)) return
    for (const p of page.plants) {
      if (!valid(p) || this.picked.has(p.id)) continue
      if (p.sap!==undefined && (!Array.isArray(p.sap) || p.sap.length!==3 ||
          !p.sap.every(c=>Number.isFinite(c) && c>=0 && c<=16))) delete p.sap
      this.picked.set(p.id,p)
      if (p.awarded) this.credit(p.kind)
      if (p.at) this.root(p,p.at)
      else this.bag.push(p)
    }
  }

  get plot(): GardenPlot | undefined { return this.plots[this.home-1] }
  get canExpand() { return this.plots.at(-1)?.filled===true }

  private register({x,y,z,yaw}: Site, filled: boolean) {
    const plot={x,y,z,yaw,filled,count:0,order:this.plots.length+1}
    this.plots.push(plot)
    if (filled) this.completed++
    const key=keyOf(cellOf(x),cellOf(z))
    const group=this.sites.get(key)
    if (group) group.push(plot)
    else this.sites.set(key,[plot])
    return plot
  }

  plotsInCell(i: number, j: number): readonly GardenPlot[] {
    return this.sites.get(keyOf(i,j)) ?? vacant
  }

  plotAt(x: number, z: number, radius=PLOT_RADIUS) {
    if (!this.plots.length) return
    const here=this.plot
    const r2=radius*radius
    if (here && (x-here.x)**2+(z-here.z)**2<=r2) return here
    if (this.plots.length===1) return
    const right=cellOf(x+radius), front=cellOf(z+radius)
    for (let i=cellOf(x-radius);i<=right;i++) for (let j=cellOf(z-radius);j<=front;j++) {
      for (const p of this.plotsInCell(i,j)) if ((x-p.x)**2+(z-p.z)**2<=r2) return p
    }
  }

  // Mesh zero is the bed. A flower on an arch or a poured bridge directly
  // above a garden never takes a slot, even when the bridge is later melted.
  private gardenOf(at: Planting) {
    return at.pin?.mesh===0 ? this.plotAt(at.x,at.z) : undefined
  }

  private occupy(plot: GardenPlot) {
    if (++plot.count===CAPACITY && !plot.filled) {
      plot.filled=true
      this.completed++
    }
  }

  // A few cuttings may already be growing in the wild here. Don't count
  // native plants or mint points simply by enclosing those earlier finds.
  onSite(x: number, z: number) {
    let count=0
    const right=cellOf(x+PLOT_RADIUS), front=cellOf(z+PLOT_RADIUS)
    for (let i=cellOf(x-PLOT_RADIUS);i<=right;i++) for (let j=cellOf(z-PLOT_RADIUS);j<=front;j++) {
      const patch=this.planted.get(keyOf(i,j))
      if (!patch) continue
      for (const p of patch) {
        const at=p.at!
        if (at.pin?.mesh===0 && (at.x-x)**2+(at.z-z)**2<=PLOT_RADIUS**2) count++
      }
    }
    return count
  }

  grow(site: Site) {
    if (this.plots.length && !this.canExpand) return
    const count=this.onSite(site.x,site.z)
    if (count>CAPACITY) return
    const plot=this.register(site,count===CAPACITY)
    plot.count=count
    this.home=plot.order
    this.save()
    return plot
  }

  visit(plot: GardenPlot) {
    if (this.home===plot.order) return
    this.home=plot.order
    this.save()
  }

  private credit(kind: number) {
    this.discoveries.add(kind)
    this.points+=species[kind].points
    if (bearsNectar(kind)) this.nectarFlowers++
  }

  private root(p: Cutting, at: Planting, garden=this.gardenOf(at)) {
    p.at=at
    if (garden) this.occupy(garden)
    const key=plantingCell(at)
    let patch=this.planted.get(key)
    if (!patch) this.planted.set(key,patch=new Set())
    patch.add(p)
  }

  save() {
    // The order in the player's hand is part of the save. The much larger
    // population of untouched wild plants is never serialized.
    const plants=this.bag.slice()
    for (const patch of this.planted.values()) for (const p of patch) plants.push(p)
    const plots=this.plots.map(({x,y,z,yaw,filled})=>({x,y,z,yaw,filled}))
    this.store({plots,home:this.home,trail:this.trail,plants})
  }

  pick(flower: Flower) {
    if (this.bag.length>=BOUQUET) return false
    let p=this.picked.get(flower.id)
    if (p) {
      if (!p.at) return false
      const garden=this.gardenOf(p.at)
      if (garden) garden.count--
      const key=plantingCell(p.at), patch=this.planted.get(key)!
      patch.delete(p)
      if (!patch.size) this.planted.delete(key)
      p.at=undefined
    } else {
      const {id,kind,gene,sap}=flower
      p={id,kind,gene,awarded:false}
      if (sap) p.sap=sap
      this.picked.set(id,p)
    }
    this.bag.unshift(p)
    this.save()
    return true
  }

  cycle() {
    if (this.bag.length<2) return
    this.bag.push(this.bag.shift()!)
    this.save()
  }

  plant(at: Planting) {
    const garden=this.gardenOf(at)
    if (garden && garden.count>=CAPACITY) return
    const p=this.bag.shift()
    if (!p) return
    this.root(p,at,garden)
    const earn=!p.awarded && !!garden
    if (earn) {
      p.awarded=true
      this.credit(p.kind)
    }
    this.save()
    return earn ? species[p.kind].points : 0
  }
}
