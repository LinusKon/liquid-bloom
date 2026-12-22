import { Vector3 } from 'three'
import { Collection, riverFlowers, type Visit } from './collection'
import { bounds } from './form'
import { Land, PLOT_RADIUS } from './habitat'
import { CELL, cellOf, keyOf, type Stroke } from './space'
import type { Breed, Site } from './wells'

export const home = new Vector3(-.12, 0, 7.12)

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch (error) {
    if (error instanceof DOMException || error instanceof SyntaxError) return null
    throw error
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    if (!(error instanceof DOMException)) throw error
    document.getElementById('storage')!.hidden = false
  }
}

// Where a spring and its bloom stand, and when the bloom first took each of
// its shapes: r fed at the roots, c into the crown, b both at once.
export type Shape = 'r' | 'c' | 'b'
export interface Water extends Site { grown?: Partial<Record<Shape,number>>; breed?: Breed }

interface Friends {
  walking: string[]
  known: string[]
  spent: number
}

export class Journal {
  static readonly initialSeed = 183917
  readonly seed: number
  readonly land: Land
  private readonly key: string
  readonly strokes: Stroke[]
  readonly undone: Stroke[]
  readonly visit: Visit | null
  readonly collection: Collection
  readonly clearBanks: ReadonlySet<string>
  readonly waters: Record<string,Water> = {}
  awakened = 0
  private checkpoint = 0

  constructor() {
    const tag = new URLSearchParams(location.search).get('seed')
    this.seed = tag && /^\d{1,10}$/.test(tag) && Number(tag)<=0xffffffff ? Number(tag) : Journal.initialSeed
    this.key = `liquid-bloom.1.${this.seed}`
    this.visit = read<Visit>(this.key+'.visit')
    const page = this.key+'.garden'
    this.collection = new Collection(read(page),data=>save(page,data))
    this.strokes = read<Stroke[]>(this.key+'.shapes') ?? []
    this.undone = read<Stroke[]>(this.key+'.redo') ?? []
    // One migration per world. Never introduce a new outcrop in a player's
    // old landing, flower patch or garden. Later visits (including standing
    // on the crystal itself) must not change the scenery or its surface IDs.
    const banks=this.key+'.clearings'
    const reserved=read<string[]>(banks)
    const cells=new Set<string>(Array.isArray(reserved) ? reserved : undefined)
    if (!Array.isArray(reserved)) {
      for (const p of [this.visit,this.collection.trail]) if (p) cells.add(keyOf(cellOf(p.x),cellOf(p.z)))
      for (const key of this.collection.planted.keys()) cells.add(key)
      for (const {x,z} of this.collection.plots) {
        for (let i=cellOf(x-PLOT_RADIUS);i<=cellOf(x+PLOT_RADIUS);i++)
          for (let j=cellOf(z-PLOT_RADIUS);j<=cellOf(z+PLOT_RADIUS);j++) cells.add(keyOf(i,j))
      }
      save(banks,[...cells])
    }
    this.clearBanks=cells
    for (const [id,water] of Object.entries(read<Record<string,Water>>(this.key+'.waters') ?? {})) {
      const {x,z,rise,font,kin}=water ?? {}, spring=font ? [font.x,font.z,font.hx,font.hz,font.tall] : []
      if (![x,z,rise,...spring].every(Number.isFinite)) continue
      this.waters[id]=water
      if (water.grown) this.awakened++
      if (kin && ![kin.x,kin.z,kin.rise].every(Number.isFinite)) delete water.kin
      if (water.breed && !Object.hasOwn(riverFlowers,water.breed)) delete water.breed
      if (water.lip!==undefined && !Number.isFinite(water.lip)) delete water.lip
    }
    const key=this.key+'.oldBanks'
    let kept=read<string[]>(key)
    if (!Array.isArray(kept)) {
      kept=this.earlierBanks()
      save(key,kept)
    }
    this.land=new Land(this.seed,new Set(kept))
  }

  // Snapshot *once*, before the first new bed is made. A neighbouring
  // basin can move a bank or a root: include its jitter, apron and the
  // whole support cell, not just the cell with the saved face index.
  private earlierBanks() {
    const kept=new Set<string>()
    const reserve=(x: number,z: number,right=x,front=z,margin=4)=>{
      for (let a=Math.ceil((cellOf(x)-margin)/3);a<=Math.floor((cellOf(right)+margin)/3);a++)
        for (let b=Math.ceil((cellOf(z)-margin)/3);b<=Math.floor((cellOf(front)+margin)/3);b++) kept.add(keyOf(a,b))
    }
    const slot=(id: string)=>{
      const m=/^(-?\d+),(-?\d+)/.exec(id)
      if (m) reserve(CELL*Number(m[1]),CELL*Number(m[2]))
    }
    const {collection,visit}=this
    for (const p of [visit,collection.trail,...collection.plots]) if (p) reserve(p.x,p.z)
    for (const key of this.clearBanks) slot(key)
    for (const key of collection.planted.keys()) slot(key)
    for (const id of collection.picked.keys()) slot(id)
    const friends=this.readFriends()
    if (friends) for (const id of [...friends.known,...friends.walking]) slot(id)
    for (const list of [this.strokes,this.undone]) for (const s of list) {
      const {left,right,back,front}=bounds(s)
      reserve(left,back,right,front)
    }
    // Water can traverse several cells downstream of its pinned spring.
    for (const s of Object.values(this.waters)) {
      for (const p of [s,s.font,s.kin]) if (p) reserve(p.x,p.z,p.x,p.z,8)
    }
    return [...kept]
  }

  // The landscape decides where a bloom sleeps, until somebody has been there.
  // After that neither a new shape nor a new search may move it. What it is
  // doing is never written down: that follows from the shapes.
  pin(site: Site) {
    if (this.waters[site.id]) return
    this.waters[site.id]={...site}
    save(this.key+'.waters',this.waters)
  }

  // Remember only the first time. What grows along a stream counts from then.
  wake(site: Site, shape: Shape, breed: Breed) {
    this.pin(site)
    this.waters[site.id].breed=breed
    if (!this.waters[site.id].grown) this.awakened++
    const grown=this.waters[site.id].grown ??= {}
    if (grown[shape]) return
    grown[shape]=Date.now()
    save(this.key+'.waters',this.waters)
  }

  // Save the inexpensive pose independently of the geometry journal. Travelling
  // through a thousand empty cells writes no terrain and no visited-cell list.
  remember(feet: Vector3, yaw: number, pitch: number, facing: number, force = false) {
    const now = performance.now()
    if (!force && now < this.checkpoint) return
    this.checkpoint = now+3000
    save(this.key+'.visit',{x:feet.x, y:feet.y, z:feet.z, yaw, pitch, facing})
  }

  // An old save is just a list of walking companions. Those introductions
  // were free; no garden's first drop is retroactively consumed.
  readFriends(): Friends | undefined {
    const data=read<Friends | string[]>(this.key+'.friends')
    if (Array.isArray(data)) return {walking:data,known:[],spent:0}
    if (data && Array.isArray(data.walking) && Array.isArray(data.known) &&
        Number.isSafeInteger(data.spent) && data.spent>=0 && data.spent<=data.known.length) return data
  }

  rememberFriends(group: Friends) {
    // Never debit a garden in a separate write. The balance is the number
    // of gardens ever filled minus the introductions paid for in this book.
    save(this.key+'.friends',group)
  }

  record(stroke: Stroke) {
    if (this.undone.length) {
      this.undone.length = 0
      save(this.key+'.redo',this.undone)
    }
    this.strokes.push(stroke)
    save(this.key+'.shapes',this.strokes)
  }

  rewind(redo: boolean) {
    const from = redo ? this.undone : this.strokes
    const changed = from.pop()
    if (changed) {
      const to = redo ? this.strokes : this.undone
      to.push(changed)
      save(this.key+'.shapes',this.strokes)
      save(this.key+'.redo',this.undone)
    }
    return changed
  }
}
