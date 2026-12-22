import type { Haven, Sanctuary } from './space'

// Positions and radii in metres, velocities in m/s. The bay is centred at (0, 0).
export const FIELD_SPAN = 36
export const WALK_SPEED = 2.45
export const SPRINT_SPEED = 8.85

// One cycle is two footfalls. Shorter support at speed leaves time for flight.
export const strideLength = (run: number) => 1.65 + 2.26 * run
export const stance = (run: number) => .45 - .208 * run

export interface Contact {
  x: number
  y: number
  z: number
  vx: number
  vz: number
  radius: number
  pressure: number // sustained load, 0–1
  impact: number   // one display frame: ordinary stroke 0–1, landing up to 2.1
}

export function contact(radius: number): Contact {
  return { x: 0, y: 0, z: 0, vx: 0, vz: 0, pressure: 0, impact: 0, radius }
}

// Continuous values in [0,1]; pan is relative to the listener, -1 left to +1 right.
export interface Soundscape {
  habitat?: Haven | Sanctuary | 'drift' | 'grotto' | 'wood'
  rest?: number
  canopy: number
  falls: number
  pan: number
  opening: number
  stirring: number
  run: number
  slide: number
}
