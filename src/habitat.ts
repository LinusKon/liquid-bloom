import { CELL, coastline, coastStart, hash, isHaven, OPAL_GROTTO, PETAL_DRIFT } from './space'

export const HONEYWOOD = 48216
export const PLOT_RADIUS = 4.4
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

export function tidalSite(seed: number, i: number, j: number) {
  const coast=coastStart(seed)
  if (!coast && seed!==PETAL_DRIFT && seed!==OPAL_GROTTO) return
  if (i===0 && j===2) return 'grotto'
  if (i===-2) {
    if (coast && j<=0 && j%2===0 && j>=coastEnd(seed)) return coastline[-j/2]
    if (j===(coast ? 2 : 0)) return 'drift'
  }
  if (i%3 || j%3 || max(abs(i),abs(j))<6) return
  const n=hash(seed,i,j)
  if (n%11===0 || n%5===0 || isWood(seed,i,j)) return
  if (!coast) return n&1 ? 'drift' : 'grotto'
  // Keep the old hash table for paint and plants pinned to existing faces.
  const kinds=isHaven(coast) ? inlets : pools
  return kinds[(n>>>8)%kinds.length]
}

// Run the apron through the neighbouring beds so it never ends in a cliff.
// Beyond the initial group a single pool fits in each 3 by 3 catchment.
export function poolEdge(seed: number, x: number, z: number, end=coastEnd(seed)) {
  const west=end ? 2*CELL*max(end/2,min(1,Math.round(z/(2*CELL)))) : 0
  const first=min(max(abs(x+2*CELL),abs(z-west)),max(abs(x),abs(z-2*CELL)))
  if (first<=30) return first
  const i=3*Math.round(x/(3*CELL)), j=3*Math.round(z/(3*CELL))
  const edge=max(abs(x-i*CELL),abs(z-j*CELL))
  return edge<34 && edge<first && tidalSite(seed,i,j) ? edge : first
}
