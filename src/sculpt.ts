import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Vector3 } from 'three'
import { patchGrids } from './detail'

const { sin, cos, PI, max, pow } = Math
export const TAU = PI * 2
export type Point = [number, number, number]
export type Ink = [number, number, number, number]

interface Patch {
  length: number
  width: number
  closed: boolean
  positions: Float32Array
  inks: Float32Array
}

// Match Three's area-weighted normals as faces are emitted, without rereading
// the index buffer. Keep (C - B) × (A - B) and round each sum through Float32.
function addFaceNormal(p: Float32Array, n: Float32Array, a: number, b: number, c: number) {
  a *= 3; b *= 3; c *= 3
  const x = p[c] - p[b], y = p[c+1] - p[b+1], z = p[c+2] - p[b+2]
  const u = p[a] - p[b], v = p[a+1] - p[b+1], w = p[a+2] - p[b+2]
  const nx = y*w - z*v, ny = z*u - x*w, nz = x*v - y*u
  n[a] += nx; n[a+1] += ny; n[a+2] += nz
  n[b] += nx; n[b+1] += ny; n[b+2] += nz
  n[c] += nx; n[c+1] += ny; n[c+2] += nz
}

// Parameter u follows the flow; v crosses it. One static batch per silhouette
// keeps the thin flutes, stems and their own droplets in the same draw call.
export class Sculpture {
  private readonly patches: Patch[] = []
  private vertices = 0
  private indexCount = 0

  patch(length: number, width: number, ink: Ink, point: (u: number, v: number) => Point, closed = false) {
    // Sample now: callbacks can advance the procedural stream and change ink per vertex.
    const count = (length + 1) * (width + 1)
    const positions = new Float32Array(count * 3), inks = new Float32Array(count * 4)
    let p = 0, k = 0
    for (let i = 0; i <= length; i++) {
      const u = i / length
      for (let j = 0; j <= width; j++) {
        const xyz = point(u, j / width)
        positions[p++] = xyz[0]; positions[p++] = xyz[1]; positions[p++] = xyz[2]
        inks[k++] = ink[0]; inks[k++] = ink[1]; inks[k++] = ink[2]; inks[k++] = ink[3]
      }
    }
    this.patches.push({ length, width, closed, positions, inks })
    this.vertices += count
    this.indexCount += length * width * 6
  }

  strand(points: Point[], radii: number[], ink: Ink, rows = 26, sides = 8) {
    const path = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
    const frames = path.computeFrenetFrames(rows, false)
    const curve = path.getSpacedPoints(rows)
    const pos = new Vector3()
    this.patch(rows, sides, ink, (u, v) => {
      const k = Math.round(u * rows)
      const t = u * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(t))
      const radius = radii[i] + (radii[i + 1] - radii[i]) * (t - i)
      pos.copy(curve[k]).addScaledVector(frames.normals[k], radius * cos(v * TAU))
        .addScaledVector(frames.binormals[k], radius * sin(v * TAU))
      return [pos.x, pos.y, pos.z]
    }, true)
  }

  bead(p: Point, r: number, length: number, ink: Ink, sag = 0) {
    const detail = r > .08 ? 16 : 8
    this.patch(detail, detail, ink, (u, v) => {
      const a = (u - .5) * PI
      const width = r * cos(a) * (1 - sag * sin(a))
      return [p[0] + width * cos(v * TAU), p[1] + length * sin(a), p[2] + width * sin(v * TAU)]
    }, true)
  }

  geometry() {
    // Only the samples need staging. Emit UVs and faces directly into the final buffers.
    const positions = new Float32Array(this.vertices * 3), inks = new Float32Array(this.vertices * 4)
    const coords = new Float32Array(this.vertices * 2), normals = new Float32Array(positions.length)
    const indices = this.vertices > 65535 ? new Uint32Array(this.indexCount) : new Uint16Array(this.indexCount)
    const layout: number[] = []
    let start = 0, uv = 0, k = 0
    for (const patch of this.patches) {
      const { length, width, closed } = patch
      layout.push(length,width,length>=5 ? 2 : 1,width>=(closed ? 8 : 5) ? 2 : 1)
      positions.set(patch.positions, start * 3)
      inks.set(patch.inks, start * 4)
      for (let i = 0; i <= length; i++) {
        const u = i / length
        for (let j = 0; j <= width; j++) {
          coords[uv++] = u
          coords[uv++] = j / width
        }
      }
      for (let i = 0; i < length; i++) {
        const top = start + i * (width + 1), bottom = top + width + 1
        for (let j = 0; j < width; j++) {
          const a = top + j, b = bottom + j
          indices[k++] = a; indices[k++] = b; indices[k++] = a + 1
          indices[k++] = b; indices[k++] = b + 1; indices[k++] = a + 1
          addFaceNormal(positions, normals, a, b, a + 1)
          addFaceNormal(positions, normals, b, b + 1, a + 1)
        }
      }
      start += (length + 1) * (width + 1)
    }

    const mesh = new BufferGeometry()
    mesh.setAttribute('position', new BufferAttribute(positions, 3))
    mesh.setIndex(new BufferAttribute(indices, 1))
    mesh.setAttribute('uv', new BufferAttribute(coords, 2))
    mesh.setAttribute('ink', new BufferAttribute(inks, 4))
    const n = new BufferAttribute(normals, 3)
    mesh.setAttribute('normal', n)
    mesh.normalizeNormals()
    n.needsUpdate = true
    const a = new Vector3(), b = new Vector3()
    start = 0
    for (const { length, width, closed } of this.patches) {
      const end = start + (length + 1) * (width + 1)
      if (closed) for (let left = start; left < end; left += width + 1) {
        const right = left + width
        a.fromBufferAttribute(n, left).add(b.fromBufferAttribute(n, right)).normalize()
        n.setXYZ(left, a.x, a.y, a.z)
        n.setXYZ(right, a.x, a.y, a.z)
      }
      start = end
    }
    mesh.computeBoundingSphere()
    mesh.boundingSphere!.radius += 1.8
    patchGrids.set(mesh,layout)
    return mesh
  }
}

// Cross section in the plane of the breaker: foot, shoulder, crown, turned lip.
// A deep, pleated section gives the wave a roof the player can walk underneath.
const curl = new CatmullRomCurve3([
  [-1.09,-.32,.19], [-4.1,.04,.41], [-6.28,.95,1.07], [-7.42,3.21,1.72],
  [-6.68,5.28,1.94], [-4.81,6.31,1.84], [-2.79,6.47,1.34], [-1.27,5.57,1.09],
  [-1.13,4.54,.69], [-1.73,4.03,.33], [-2.33,4.09,.012],
].map(([x, y, r]) => new Vector3(x, y, r)))

function breaker(batch: Sculpture, at: Point, scale: number, turn: number, mirror: number, seed: number) {
  const [ox, oy, oz] = at
  const main = scale === 1
  const cx = cos(turn), sz = sin(turn)
  const count = main ? 148 : 68
  const bend = curl.getPoints(count)
  const tangent = bend.map((_, i) => curl.getTangent(i / count))
  function sample(u: number, v: number): Point {
    const i = Math.round(u * count)
    const c = bend[i], t = tangent[i]
    const theta = v * TAU + .49 * sin(u * 4.1) + u * .78
    const rolls = .085 * sin(theta * 5 + u * 8.3) + .057 * cos(theta * 9 - u * 6.1 + seed)
      + .028 * sin(theta * 16 + sin(u * 8) * 1.1) + .011 * cos(theta * 23 + 7 * u)
    const radius = c.z * (1 + rolls)
    const dx = radius * cos(theta) / Math.hypot(t.x, t.y)
    const d = sin(theta) * radius
    const x = (c.x - t.y * dx - .34 * d * d + .32 * d * sin(u * 7.5)) * scale * mirror
    const y = (c.y + t.x * dx + .23 * d * cos(u * 6.2) - .085 * d * d) * scale
    const z = (d * (1.76 + .57 * sin(PI * u)) + .75 * sin(u * 7.25 + .54) - .32 * u) * scale
    return [ox + cx * x - sz * z, oy + y, oz + sz * x + cx * z]
  }
  batch.patch(count, main ? 132 : 48, [0,seed,scale,0], sample, true)
  if (!main) return
  for (let i = 0; i < 7; i++) {
    const p = sample(.859 + .015 * sin(i * 4), .45 + i * .036)
    const h = .24 + .39 * (1 + sin(i * 2.52)), w = .045 + h * .098
    const end: Point = [p[0] + .11, p[1] - h, p[2]]
    batch.strand([p,[p[0] + .09,p[1] - h * .45,p[2]],end], [w * 1.27,.016,w * .48], [3,i,.85,0], 14)
    batch.bead(end, w, w * 1.55, [3,i,.85,0], .43)
  }
}

export function tide(openHome: boolean) {
  const batch = new Sculpture()
  breaker(batch, [-.63,0,-.68], 1, .026, 1, .64)
  breaker(batch, [3.65,-.05,4.33], .18, .42, -1, .25)
  // Lower, wind-combed shoals at the waterline. Ridges run along the current,
  // unlike the hollow curl above them.
  for (const [x,z,span,rise,angle] of [
    [-8.4,3.26,6.25,1.55,-.51],[-9.2,-3.82,5.31,1.73,.12],
    [8.21,3.96,4.31,.93,.46],[9.35,-7.68,6.1,3.4,.87],
    [11.7,5.24,5.2,2.17,-1.31],[-7.6,10.98,6.2,1.57,.57],
    [-7.85,-11.12,6.42,2.33,-.36],[9.9,10.96,6.09,1.47,.59],
  ]) {
    batch.patch(60,36,[0,angle,.52,0],(u,v) => {
      const theta = v*PI, swell = pow(max(0,sin(PI*u)),1.68)
      const duct = span*(u*2-1) + rise*.51*sin(theta)*swell
      const bank = cos(theta)*rise*(.34+.59*swell) + .35*sin(7.22*u+z)
      const y = rise*swell*sin(theta)*(.87+.19*sin(9.7*u+z)+.07*cos(18*v+11*u))-.126
      const px=x+duct*cos(angle)-bank*sin(angle), pz=z+duct*sin(angle)+bank*cos(angle)
      const t=openHome && px>3 ? Math.min(1,max(0,(Math.abs(pz-5.95)-1.64)/1.78)) : 1
      return [px,(y+.126)*t*t*(3-2*t)-.126,pz]
    })
  }
  return batch.geometry()
}

export function coast() {
  const hills = new Sculpture()
  for (const [x,y,z,span,seed] of [
    [-12,7.4,-22,2.53,.6],[14,5.77,-17.22,1.64,3.9],[17,9,8,2.35,1.63],
    [4.6,6.97,22.22,3.63,4.4],[-11.2,5.58,20.7,1.93,2.7],[-16.63,4.5,-6.87,1.06,3.8],
  ]) {
    // A suspended pool, drawn down by its own weight into a long paint drop.
    hills.patch(44,54,[0,seed,.66,0],(u,v) => {
      const a = TAU*v+u*1.83
      const rim = sin(PI*u)*(.093+1.05*pow(u,3.71))*(1+.15*cos(5*a+seed+u*4.1)+.049*sin(9*a+u*13))
      const r = span*rim*3.04
      return [x+r*cos(a)+span*.28*sin(4.6*u),y+span*(u-.5+rim*.42*sin(3*a+seed)),z+r*sin(a)*.81]
    },true)
    hills.bead([x-.03,y-span*.61,z],span*.035,span*.067,[0,seed,.44,0],.26)
  }
  return hills.geometry()
}
