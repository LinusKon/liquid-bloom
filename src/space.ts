import type { Point } from './sculpt'

// Mesh coordinates are relative to (cellX * CELL, cellZ * CELL). Persistent
// gestures use double-precision world metres, never renderer coordinates.
export const TIDAL_HARPS = 73091
export const PETAL_DRIFT = 65842
export const OPAL_GROTTO = 21405
export const CRYSTAL_COVE = 94133
export const RIBBON_FALLS = 57608
export const AMBER_REEF = 36104
export const RAINBELL_WOOD = 76319
export const PEARL_TERRACES = 64827
export const LANTERN_VALE = 91247
export type Sanctuary = 'crystal' | 'ribbon' | 'amber'
export type Haven = 'bells' | 'pearl' | 'lantern'

// Each new departure can be walked back to the original coves. Do not
// replace the hills beyond the reef in an older world's saved landscape.
export const coastline = ['crystal','ribbon','amber','bells','pearl','lantern'] as const

// The two original colourways now have their own shapes at the west
// entrance. Other seeds deal these amongst the ordinary basins.
export function foldStart(seed: number) {
  if (seed===183918) return 'nocturne' as const
  if (seed===183922) return 'citrine' as const
}

export function coastStart(seed: number): Sanctuary | Haven | undefined {
  if (seed===CRYSTAL_COVE) return 'crystal'
  if (seed===RIBBON_FALLS) return 'ribbon'
  if (seed===AMBER_REEF) return 'amber'
  if (seed===RAINBELL_WOOD) return 'bells'
  if (seed===PEARL_TERRACES) return 'pearl'
  if (seed===LANTERN_VALE) return 'lantern'
}

export function isHaven(site?: string): site is Haven {
  return site==='bells' || site==='pearl' || site==='lantern'
}

export const CELL = 32
// The large sculptures sink into the distant terrain before a cell leaves.
// Share the exact limits between the vertex pass and its CPU draw bounds.
export const SINK = { start:76, end:109, depth:42 } as const
export const BLOCK = 8
export const cellOf = (p: number) => Math.floor(p / CELL + .5)
export const keyOf = (i: number, j: number) => `${i},${j}`

export interface Stroke {
  kind: 'pull' | 'pour' | 'melt'
  points: Point[] // pull: grab and destination; pour/melt: open path, including single taps
  radius: number
  radii?: number[] // poured radius at each knot, in metres; older strokes are uniform
  pigment: number // pigment map row
  afterPlot?: number | true // number of terraces when grabbed; legacy true means one
  // A melt on open ground digs. Its points are the floor of a channel. False
  // cuts only what is in the air; older melts (undefined) still relax a pull.
  trough?: boolean
}

export function weight(distanceSq: number, radius: number) {
  const t = Math.max(0, 1 - distanceSq / (radius * radius))
  return t * t * (3 - 2 * t)
}

export function hash(seed: number, x: number, z: number) {
  let h = seed ^ Math.imul(x, 0x9e3779b1) ^ Math.imul(z, 0x6c8e9cf5)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return (h ^ (h >>> 16)) >>> 0
}
