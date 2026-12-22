import { CELL, cellOf, coastline, coastStart, foldStart, hash, isHaven, keyOf, OPAL_GROTTO, PETAL_DRIFT, TIDAL_HARPS } from './space'

export const HONEYWOOD = 48216
export const PLOT_RADIUS = 4.4
// The side passes leave the near side of the curl and meet the next basin
// at its centre. Keep the low ground and the space between roots aligned.
export const approach = (x: number) => 7.1*(1-Math.abs(x)/(2*CELL))
export interface Plot { x: number; y: number; z: number }

const { abs, floor, max, min, sin } = Math
const SPAN = CELL * 6

// One woodland per large catchment. Its irregular skirt fades out before
// the catchment edge. The same field drives elevation, cover and spawning.
export function woodlandWeight(seed: number, x: number, z: number) {
  const i=floor(x/SPAN+.5), j=floor(z/SPAN+.5)
  let d: number
  if (!i && !j) {
    // Leave the original gorge intact. The first dell opens to the east,
    // with an approach through low banks at the back of Blossom Cove.
    if (x<17 || abs(z)>63) return 0
    const u=(x-57)/49, v=z/51
    d=max(u*u+v*v,(x-65)/25,(42-x)/20.5)
  } else {
    const k=hash(seed^0x63ed7,i,j)
    const a=x-i*SPAN-((k&31)-16), b=z-j*SPAN-((k>>>5&31)-16)
    if (abs(a)>=79 || abs(b)>=79) return 0
    const u=a/(55+(k>>>10&15)), v=b/(54+(k>>>14&15))
    d=u*u+v*v+((k>>>18&1) ? .32 : -.32)*u*v
  }
  if (d>=1.19) return 0
  const ripple=sin(.119*x+.067*z+(seed&31))*sin(.11*z-.049*x)
  const t=max(0,min(1,(1.07+.11*ripple-d)*1.94))
  return t*t*(3-2*t)
}

export function isWood(seed: number, i: number, j: number) {
  return woodlandWeight(seed,i*CELL,j*CELL)>.49
}

const pools = ['crystal','ribbon','amber','drift','grotto'] as const
const inlets = [...pools,'bells','pearl','lantern'] as const

export function coastEnd(seed: number) {
  const first=coastStart(seed)
  return first ? isHaven(first) ? -10 : -4 : 0
}

export function coastalPass(seed: number, i: number, j: number) {
  if (i!==-2 || j>1 || j%2===0) return false
  const end=coastEnd(seed)
  return end<0 && j>end
}

// Three spaces between four forests. Shuffle four such groups together:
// every district has room for all eleven formations and one open hillside.
const formations=[...inlets,'harps','nocturne','citrine',undefined] as const
type Formation=Exclude<typeof formations[number],undefined>
export type Biome=Formation | 'wood' | 'cove'
export interface Place { kind: Biome; x: number; z: number }
interface Basin extends Place {
  kind: Formation
  wide: boolean   // axis of the low approach
  bend: number
  length: number  // zero for inlets with the original square bank
}
interface Neighbourhood { i: number; j: number; basins: Basin[]; core?: Basin; bank?: Basin }

// Positions on the second, continuous octave of the pigment map. Keep
// colour on the actual bed, not on the camera that happens to see it.
export const dyesByPlace: Record<Formation,number>={
  crystal:6.68, ribbon:4.05, amber:2.17, drift:.24, grotto:6.2, bells:.72,
  pearl:7.18, lantern:5.03, harps:7.47, nocturne:5.54, citrine:1.89,
}

export function influence(p: Basin, x: number, z: number) {
  const u=x-p.x, v=z-p.z
  const r=p.wide ? .74*u*u+v*v : u*u+.74*v*v
  const t=min(1,max(0,(42*42-r)/(42*42-18*18)))
  return t*t*(3-2*t)
}

function dealt(seed: number, a: number, b: number) {
  const group=hash(seed^0x298c12,floor(a/4),floor(b/4))
  let n=3*((a&2)/2+(b&2))+(a&1)+2*(b&1)-1
  // Trace just one card backwards through a Fisher-Yates shuffle.
  for (let k=1;k<formations.length;k++) {
    const t=hash(group,k,757)%(k+1)
    if (n===k) n=t
    else if (n===t) n=k
  }
  return formations[n]
}

// Only the saved footprint of an earlier generator keeps its old draws.
// The surrounding countryside still grows by the same rules as a fresh walk.
function oldInlet(seed: number, i: number, j: number) {
  if (max(abs(i),abs(j))<6) return
  const coast=coastStart(seed)
  if (!coast && seed!==PETAL_DRIFT && seed!==OPAL_GROTTO) return
  const n=hash(seed,i,j)
  if (n%11===0 || n%5===0 || isWood(seed,i,j)) return
  if (!coast) return n&1 ? 'drift' : 'grotto'
  const kinds=isHaven(coast) ? inlets : pools
  return kinds[(n>>>8)%kinds.length]
}

export class Land {
  readonly end: number
  readonly first: boolean
  readonly openHome: boolean
  private readonly sectors: { a: number; b: number; basin?: Basin }[]=[]
  private readonly areas: Neighbourhood[]=[]

  constructor(readonly seed: number, readonly kept: ReadonlySet<string>=new Set()) {
    this.openHome=!kept.has('0,0')
    this.end=coastEnd(seed)
    this.first=!!this.end || seed===PETAL_DRIFT || seed===OPAL_GROTTO
  }

  private draw(a: number, b: number): Basin | undefined {
    const {seed}=this
    let i=3*a, j=3*b
    if (this.kept.has(keyOf(a,b))) {
      const kind=oldInlet(seed,i,j)
      return kind && {kind,x:i*CELL,z:j*CELL,wide:false,bend:0,length:0}
    }
    if (!(a&1 || b&1) || (!a && b===-1) || (a===1 && !b)) return
    const k=hash(seed^0x503d9,a,b)
    const west=a===-1 && !b, south=!a && b===1
    let kind: Formation | undefined
    if (west || south) {
      if (this.first) return
      const first=hash(seed,92,319)
      kind=west ? foldStart(seed) ?? inlets[first%8] : inlets[(first+1+(first>>>8)%7)%8]
      i=west ? -2 : 0; j=south ? 2 : 0
    } else {
      kind=dealt(seed,a,b)
      if (!kind) return
      // Jitter only between treelines, never across one. Even diagonal
      // neighbours remain at least two whole beds apart.
      if (a&1) i+=(k>>>3)%3-1
      if (b&1) j+=(k>>>8)%3-1
      if (isWood(seed,i,j)) { i=3*a; j=3*b }
      // Old linked arrivals have their own low passes, never a second core.
      if (this.first && (abs(i+2)<3 && j>=this.end-2 && j<=(this.end ? 4 : 2) ||
          abs(i)<2 && abs(j-2)<2)) return
    }
    const wide=west || (!south && !!(k&1))
    return {kind,x:i*CELL,z:j*CELL,wide,bend:(k&2 ? 1 : -1)*(3+(k>>>17&3)),length:64+(k>>>22&15)}
  }

  private sector(a: number, b: number) {
    const index=(a&15)+16*(b&15), last=this.sectors[index]
    if (last?.a===a && last.b===b) return last.basin
    const basin=this.draw(a,b)
    this.sectors[index]={a,b,basin}
    return basin
  }

  // Thousands of height, root and sky samples share each cell. The caches
  // are bounded and carry full signed keys, independent of visitation order.
  area(i: number, j: number) {
    const index=(i&15)+16*(j&15), last=this.areas[index]
    if (last?.i===i && last.j===j) return last
    const area: Neighbourhood={i,j,basins:[]}
    const a=Math.round(i/3), b=Math.round(j/3)
    for (let v=b-1;v<=b+1;v++) for (let u=a-1;u<=a+1;u++) {
      const p=this.sector(u,v)
      if (!p) continue
      const dx=abs(p.x-i*CELL), dz=abs(p.z-j*CELL)
      if (max(dx,dz)>2*CELL) continue
      area.basins.push(p)
      if (!dx && !dz) area.core=p
      // An open foreground is part of the formation. Keep the intervening
      // ridge and the glade on the opposite side of the valley tall.
      else if (p.length && (p.wide ? !dz && dx===CELL : !dx && dz===CELL)) area.bank=p
    }
    this.areas[index]=area
    return area
  }

  // Fixed starts remain valid links. They no longer limit what lies beyond.
  landing(i: number, j: number) {
    if (this.first) {
      if (!i && j===2) return 'grotto' as const
      if (i===-2) {
        if (this.end && j<=0 && j%2===0 && j>=this.end) return coastline[-j/2]
        if (j===(this.end ? 2 : 0)) return 'drift' as const
      }
    }
  }

  kind(i: number, j: number): Biome | undefined {
    if (!i && !j) return 'cove'
    const pool=this.landing(i,j) ?? this.area(i,j).core?.kind
    if (pool) return pool
    if (coastalPass(this.seed,i,j)) return
    if (isWood(this.seed,i,j)) return 'wood'
    if (!i && j===-2 && this.seed===TIDAL_HARPS) return 'harps'
    if (max(abs(i),abs(j))>=4 && hash(this.seed,i,j)%11===0 &&
        this.kept.has(keyOf(Math.round(i/3),Math.round(j/3)))) return 'harps'
  }

  // The spring, the local light and the guide all read the same shore.
  nearest(x: number, z: number) {
    let best=Infinity, near: Basin | undefined
    for (const p of this.area(cellOf(x),cellOf(z)).basins) {
      const d=(x-p.x)**2+(z-p.z)**2
      if (d<best) { best=d; near=p }
    }
    return near
  }

  nearby(x: number, z: number) {
    const places=new Map<Biome,Place>()
    const dist=(p: Place)=>(p.x-x)**2+(p.z-z)**2
    const add=(p: Place)=>{
      const last=places.get(p.kind)
      if (!last || dist(p)<dist(last)) places.set(p.kind,p)
    }
    add({kind:'cove',x:0,z:0})
    add({kind:'wood',x:2*CELL,z:0})
    const a=Math.round(x/(3*CELL)), b=Math.round(z/(3*CELL))
    const visit=(u: number,v: number)=>{
      const p=this.sector(u,v)
      if (p) add(p)
      else if ((u || v) && !(u&1 || v&1)) add({kind:'wood',x:3*u*CELL,z:3*v*CELL})
    }
    for (let v=b-5;v<=b+5;v++) for (let u=a-5;u<=a+5;u++) visit(u,v)
    for (let j=this.end;j<=2;j+=2) {
      const kind=this.landing(-2,j)
      if (kind) add({kind,x:-2*CELL,z:j*CELL})
    }
    if (this.first) add({kind:'grotto',x:0,z:2*CELL})
    const ridge=this.kind(0,-2)
    if (ridge) add({kind:ridge,x:0,z:-2*CELL})
    // Extensive earlier gardens may occupy even the neighbouring district.
    // Look past them rather than making their world lose an entire biome.
    for (let r=6;places.size<formations.length+1;r++) {
      for (let u=a-r;u<=a+r;u++) { visit(u,b-r); visit(u,b+r) }
      for (let v=b-r+1;v<b+r;v++) { visit(a-r,v); visit(a+r,v) }
    }
    return Array.from(places.values()).sort((a,b)=>dist(a)-dist(b))
  }
}

export function tidalSite(land: Land, i: number, j: number) {
  const site=land.landing(i,j) ?? land.area(i,j).core?.kind
  return site==='harps' || site==='citrine' || site==='nocturne' ? undefined : site
}

// Exact level beds under the floating geometry. The same rim tells a
// downhill stream when it has reached open liquid, on every landscape.
export function poolEdge(land: Land, x: number, z: number) {
  const {end}=land
  let edge=Infinity
  if (land.first) {
    const west=end ? 2*CELL*max(end/2,min(1,Math.round(z/(2*CELL)))) : 0
    edge=min(max(abs(x+2*CELL),abs(z-west)),max(abs(x),abs(z-2*CELL)))
  }
  for (const p of land.area(cellOf(x),cellOf(z)).basins) edge=min(edge,max(abs(x-p.x),abs(z-p.z)))
  return edge
}
