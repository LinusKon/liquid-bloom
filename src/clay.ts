import { BufferGeometry, Float32BufferAttribute } from 'three'
import type { Point } from './sculpt'
import { BLOCK, weight, type Stroke } from './space'

const { abs, ceil, floor, max, min, round, sqrt } = Math
const RATE = 8 // samples per metre, anchored to the world, including Y
const SIZE = BLOCK * RATE, WIDTH = SIZE + 2
const BAND = 4, BLEND = 1.5 // voxels; leave at least a cell diagonal beyond the blend
const RECIPES = 8 // saved pour rows; the upper octave belongs to the landscape
export type Path = Pick<Stroke,'points'|'radii'> & { rest?: Point[] }

// Move both the material and the cuts made in it. Subdivide *before* pulling,
// including where a grab hits the middle of a long straight segment.
export function bend(source: Path, radius: number, pull: Stroke): Path {
  const {points:path, radii, rest=path}=source
  const [x, y, z] = pull.points[0], to = pull.points[pull.points.length - 1]
  const r = pull.radius + radius * .75
  let moved: Point[] | undefined, sizes: number[] | undefined, original: Point[] | undefined
  function startMoving(i: number) {
    moved ??= path.slice(0,i)
    sizes ??= radii?.slice(0,i)
    original ??= rest.slice(0,i)
  }
  function drag(p: Point, i: number, f=1) {
    const dx = p[0] - x, dy = p[1] - y, dz = p[2] - z
    const w = weight(dx * dx + dy * dy + dz * dz, r)
    if (w) {
      startMoving(i)
      moved!.push([p[0] + (to[0] - x) * w, p[1] + (to[1] - y) * w, p[2] + (to[2] - z) * w])
    } else moved?.push(p)
    // New knots inherit their material point on the *unpulled* strand.
    if (original) {
      const b=rest[i]
      if (f===1) original.push(b)
      else {
        const a=rest[i-1]
        original.push([a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f])
      }
    }
    if (sizes && radii) {
      let size=f===1 ? radii[i] : radii[i-1]*(1-f)+radii[i]*f
      if (w && path.length>1) {
        // Drawing a strand out of a bead spends cross-section. Estimate axial
        // stretch from the same displacement gradient as the sculpted skins.
        const a=path[max(0,i-1)], b=path[max(1,i)]
        const u=b[0]-a[0], v=b[1]-a[1], s=b[2]-a[2]
        const t=(dx*dx+dy*dy+dz*dz)/(r*r)
        const gradient=-12*t*(1-t)*(dx*u+dy*v+dz*s)/(r*r)
        const ux=u+gradient*(to[0]-x), vy=v+gradient*(to[1]-y), sz=s+gradient*(to[2]-z)
        const stretch=(ux*ux+vy*vy+sz*sz)/max(1e-10,u*u+v*v+s*s)
        if (stretch>1) size=max(.17,size*max(.67,1/sqrt(sqrt(stretch))))
      }
      sizes.push(size)
    }
  }
  drag(path[0], 0)
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i]
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
    const lengthSq = dx * dx + dy * dy + dz * dz
    if (lengthSq > .25 * .25) {
      const t = ((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / lengthSq
      const u = x - a[0] - t * dx, v = y - a[1] - t * dy, w = z - a[2] - t * dz
      const span = r * r - u * u - v * v - w * w
      if (span > 0) {
        const dt = sqrt(span / lengthSq), start = max(0, t - dt), end = min(1, t + dt)
        if (start < end) {
          startMoving(i)
          const count = max(2, ceil((end - start) * sqrt(lengthSq) / .25))
          for (let j = start === 0 ? 1 : 0; j <= count; j++) {
            const f = start + (end - start) * j / count
            if (f < 1) drag([a[0] + f * dx, a[1] + f * dy, a[2] + f * dz], i, f)
          }
        }
      }
    }
    drag(b, i)
  }
  return moved ? {points:moved,radii:sizes,rest:original} : source
}

// Sparse YZ scanlines. X and Z sample -1..SIZE (array slots 0..SIZE+1).
// No volume between disconnected strokes, no dependence on their altitude.
class Row {
  field = new Float32Array(WIDTH).fill(BAND)
  distance = new Float32Array(WIDTH).fill(Infinity)
  depth = new Float32Array(WIDTH) // signed depth in the pour, before subtraction
  pigment = new Uint8Array(WIDTH)
  mixture?: Float32Array // only at joins; pigment == RECIPES marks a mixed sample
  slice?: Uint8Array
  drag?: Float32Array // nearest segment's inverse displacement during this sweep
  offset?: Float32Array // inverse displacement of the combined material
  first = WIDTH
  last = 0
  vertices?: Int32Array

  lay(x: number, id: number, d: number, old: number) {
    // The outer contact is narrow; deeper overlapping pours make a thicker
    // stack. Retain proportions, never an average of palette indices.
    const prior = old===-BAND ? min(old,-this.depth[x]) : old
    // A smooth union bridges at most BLEND/2 of air. Do not stain a
    // separate strand with the nearest colour across a larger gap.
    const width = .5*BLEND+max(0,-min(prior,d))
    const refill = d<=0 && prior>0 && this.slice?.[x]===255
    const feed = prior>=BAND || refill ? 1 : min(1,.5+.5*(prior-d)/width)
    if (feed<=0) return
    this.depth[x] += (-d-this.depth[x])*feed
    if (feed===1) this.pigment[x]=id
    else if (this.pigment[x]!==id) {
      const layers=this.mixture ??= new Float32Array(WIDTH*RECIPES)
      const start=x*RECIPES
      if (this.pigment[x]!==RECIPES) {
        layers.fill(0,start,start+RECIPES)
        layers[start+this.pigment[x]]=1
        this.pigment[x]=RECIPES
      }
      for (let i=start;i<start+RECIPES;i++) layers[i]*=1-feed
      layers[start+id]+=feed
    }
    if (this.drag || this.offset) {
      const offset=this.offset ??= new Float32Array(WIDTH*3)
      for (let k=x*3;k<x*3+3;k++) offset[k]+=((this.drag?.[k] ?? 0)-offset[k])*feed
    }
  }
}

// Exact round-ended cone between two beads. Only subdivide work boxes, not
// the field itself: taking the minimum first keeps dense paths from swelling.
function sweep(rows: Map<number, Row>, touched: Row[], cx: number, cz: number, a: Point, b: Point,
  ra: number, rb: number, pour: boolean, profiled: boolean, from: Point, to: Point) {
  const ax = (a[0] - cx) * RATE, ay = a[1] * RATE, az = (a[2] - cz) * RATE
  const dx = (b[0] - a[0]) * RATE, dy = (b[1] - a[1]) * RATE, dz = (b[2] - a[2]) * RATE
  const lengthSq = dx * dx + dy * dy + dz * dz, inv = lengthSq ? 1 / lengthSq : 0
  const dr=rb-ra, reach=max(ra,rb)+BAND
  // If one sphere contains the other there is no common tangent, just a bead.
  const bead=dr*dr>=lengthSq
  const slope=sqrt(max(0,1-dr*dr*inv))
  const shift=slope ? dr*inv/slope : 0
  const low = -1 - reach, high = SIZE + reach
  if (ax + max(0, dx) < low || ax + min(0, dx) > high || az + max(0, dz) < low || az + min(0, dz) > high) return
  const start = max(0, dx ? ((dx > 0 ? low : high) - ax) / dx : 0, dz ? ((dz > 0 ? low : high) - az) / dz : 0)
  const end = min(1, dx ? ((dx > 0 ? high : low) - ax) / dx : 1, dz ? ((dz > 0 ? high : low) - az) / dz : 1)
  if (start > end) return
  const pulled=pour && (from!==a || to!==b)
  const ox=from[0]-a[0], oy=from[1]-a[1], oz=from[2]-a[2]
  const ux=to[0]-b[0]-ox, uy=to[1]-b[1]-oy, uz=to[2]-b[2]-oz
  function backtrace(drag: Float32Array, index: number, t: number) {
    drag[index]=ox+ux*t
    drag[index+1]=oy+uy*t
    drag[index+2]=oz+uz*t
  }
  const count = max(1, ceil((end - start) * sqrt(lengthSq) / (2 * reach)))
  for (let i = 0; i < count; i++) {
    const t = start + (end - start) * i / count, u = start + (end - start) * (i + 1) / count
    const x0 = max(-1, ceil(ax + min(t * dx, u * dx) - reach)), x1 = min(SIZE, floor(ax + max(t * dx, u * dx) + reach))
    const y0 = ceil(ay + min(t * dy, u * dy) - reach), y1 = floor(ay + max(t * dy, u * dy) + reach)
    const z0 = max(-1, ceil(az + min(t * dz, u * dz) - reach)), z1 = min(SIZE, floor(az + max(t * dz, u * dz) + reach))
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) {
      const key = y * WIDTH + z + 1
      let row = rows.get(key)
      if (!row) {
        if (!pour) continue
        row = new Row()
        rows.set(key, row)
      }
      if (row.first === WIDTH) touched.push(row)
      row.first = min(row.first, x0 + 1)
      row.last = max(row.last, x1 + 1)
      const v = y - ay, w = z - az, dot = v * dy + w * dz
      if (pulled) row.drag ??= new Float32Array(WIDTH*3)
      const drag=pour ? row.drag : undefined
      // Uniform cuts and legacy pours compare squared distances. Take the
      // square root only once, after finding the nearest capsule.
      if (!profiled) {
        for (let x=x0; x<=x1; x++) {
          const h=x-ax, f=max(0,min(1,(h*dx+dot)*inv))
          const px=h-f*dx, py=v-f*dy, pz=w-f*dz
          const sq=px*px+py*py+pz*pz
          if (sq<row.distance[x+1]) {
            row.distance[x+1]=sq
            if (drag) backtrace(drag,3*(x+1),f)
          }
        }
        continue
      }
      const a2=v*v+w*w, b2=(v-dy)*(v-dy)+(w-dz)*(w-dz)
      for (let x=x0; x<=x1; x++) {
        const h=x-ax, u=(h*dx+dot)*inv
        let d: number, f: number
        if (bead || (u<=0 && dr<=0) || (u>=1 && dr>=0)) {
          f=(bead ? dr<=0 : u<=0) ? 0 : 1
          d=f===0 ? sqrt(h*h+a2)-ra : sqrt((h-dx)*(h-dx)+b2)-rb
        } else {
          const px=h-u*dx, py=v-u*dy, pz=w-u*dz
          const across=sqrt(px*px+py*py+pz*pz)
          f=u+shift*across
          d=f<=0 ? sqrt(h*h+a2)-ra : f>=1 ? sqrt((h-dx)*(h-dx)+b2)-rb : across*slope-ra-u*dr
        }
        if (d<row.distance[x+1]) {
          row.distance[x+1]=d
          if (drag) backtrace(drag,3*(x+1),max(0,min(1,f)))
        }
      }
    }
  }
}

// Base the grip on the recorded stroke, not on the result of earlier bends:
// a distant pull may have been culled in the neighbouring block.
export function widest({radius,radii}: Stroke) {
  let size=radius
  if (radii) for (const r of radii) size=max(size,r)
  return size
}

export function clay(cx: number, cz: number, strokes: readonly Stroke[]): BufferGeometry | null {
  const rows = new Map<number, Row>(), touched: Row[] = []
  const pulls = strokes.filter(s => s.kind === 'pull')
  let next = 0
  for (const stroke of strokes) {
    if (stroke.kind === 'pull') { next++; continue }
    const pour = stroke.kind === 'pour'
    if (!pour && !rows.size) continue
    let path: Path = stroke
    if (next<pulls.length) {
      const size=widest(stroke)
      for (let i=next; i<pulls.length; i++) path=bend(path,size,pulls[i])
    }
    const {points,radii,rest=points}=path
    for (let i = points.length === 1 ? 0 : 1; i < points.length; i++) {
      const j=max(0,i-1)
      sweep(rows, touched, cx, cz, points[j], points[i],
        (radii?.[j] ?? stroke.radius)*RATE,(radii?.[i] ?? stroke.radius)*RATE,pour,!!radii,rest[j],rest[i])
    }
    // Smooth union, or its dual (smooth difference) for a melt.
    const sign = pour ? 1 : -1, radius=stroke.radius*RATE
    const limit=radii ? BAND : (radius+BAND)**2
    for (const row of touched) {
      for (let x = row.first; x <= row.last; x++) {
        const distance = row.distance[x]
        row.distance[x] = Infinity
        if (distance >= limit) continue
        const d=radii ? distance : sqrt(distance)-radius, old=row.field[x]*sign
        const overlap = max(0, BLEND - abs(d - old))
        row.field[x] = sign * max(-BAND, min(old, d) - overlap * overlap / (4 * BLEND))
        if (pour) row.lay(x,stroke.pigment,d,old)
        // Transport the smooth CSG's own surface ownership. A cutter never
        // supplies dye, and refilling a hole buries its exposed face.
        if ((!pour || row.slice) && d<old+BLEND) {
          const slice=row.slice ??= new Uint8Array(WIDTH)
          const influence=min(1,.5+.5*(old-d)/BLEND)
          slice[x]=round(slice[x]+((pour ? 0 : 255)-slice[x])*influence)
        }
      }
      row.first = WIDTH
      row.last = 0
    }
    touched.length = 0
  }
  return surface(rows)
}

// One vertex per crossed cell, at the mean of its edge intersections. The
// gradient comes from the same eight samples on either side of a block seam.
function surface(rows: Map<number, Row>) {
  const positions: number[] = [], normals: number[] = [], inks: number[] = [], uv: number[] = [], indices: number[] = []
  const layers: number[] = [], corners: Row[] = []
  const field = new Float32Array(8), weight = new Float32Array(8), recipe = new Float32Array(RECIPES)
  // Four six-bit coverages fit exactly in a float. Use Three's optional uv1
  // pair (defaults to zero on every non-cast) and unpack before interpolation.
  function pack(start: number, count: number) {
    let value=0
    for (let i=start+3;i>=start;i--) value=value*64+round(63*recipe[i]/count)
    return value
  }
  function vertex(key: number, x: number) {
    const row = rows.get(key)!
    const cache = row.vertices ??= new Int32Array(WIDTH)
    if (cache[x]) return cache[x] - 1
    const index = positions.length / 3
    cache[x] = index + 1
    for (let i = 0; i < 8; i += 2) {
      const r = rows.get(key + (i & 2 ? WIDTH : 0) + (i >> 2))!
      field[i] = r.field[x]; field[i + 1] = r.field[x + 1]
      corners[i]=corners[i+1]=r
    }
    weight.fill(0)
    let sx = 0, sy = 0, sz = 0, count = 0
    for (let a = 0; a < 7; a++) for (let bit = 1; bit <= 4; bit *= 2) {
      if (a & bit) continue
      const b = a | bit, d = field[a], e = field[b]
      if ((d < 0) === (e < 0)) continue
      const f = max(.001, min(.999, d / (d - e)))
      sx += bit === 1 ? f : a & 1
      sy += bit === 2 ? f : (a >> 1) & 1
      sz += bit === 4 ? f : a >> 2
      weight[a]+=1-f
      weight[b]+=f
      count++
    }
    const y = floor(key / WIDTH), z = key - y * WIDTH - 1
    // Quantise the fractional part so local Float32 positions translate exactly by BLOCK.
    const px = (x - 1 + round(sx / count * 65536) / 65536) / RATE
    const pz = (z + round(sz / count * 65536) / 65536) / RATE
    const py=(y+sy/count)/RATE
    positions.push(px,py,pz)
    // Sample at precisely the edge crossings used to build the surface.
    // Both sides of a block edge see the same stack, including a Melt cap.
    let dx=0, dy=0, dz=0, depth=0, slice=0
    recipe.fill(0)
    for (let i=0;i<8;i++) {
      const w=weight[i]
      if (!w) continue
      const r=corners[i], k=x+(i&1), id=r.pigment[k]
      if (id===RECIPES) {
        for (let j=0;j<RECIPES;j++) recipe[j]+=r.mixture![k*RECIPES+j]*w
      } else recipe[id]+=w
      if (r.offset) {
        dx+=r.offset[k*3]*w
        dy+=r.offset[k*3+1]*w
        dz+=r.offset[k*3+2]*w
      }
      depth+=r.depth[k]*w
      if (r.slice) slice+=r.slice[k]*w
    }
    // Store only the offset: adding it after the block translation preserves
    // identical Float32 coordinates on either side of a pulled seam.
    uv.push(dx/count,dz/count)
    inks.push(8,py+dy/count,depth/(RATE*count),slice/(255*count))
    layers.push(pack(0,count),pack(4,count))
    const nx = field[1] - field[0] + field[3] - field[2] + field[5] - field[4] + field[7] - field[6]
    const ny = field[2] - field[0] + field[3] - field[1] + field[6] - field[4] + field[7] - field[5]
    const nz = field[4] - field[0] + field[5] - field[1] + field[6] - field[2] + field[7] - field[3]
    const length = sqrt(nx * nx + ny * ny + nz * nz)
    if (length) normals.push(nx / length, ny / length, nz / length)
    else normals.push(0, 1, 0)
    return index
  }

  // Only the block containing an edge's lower endpoint emits its quad.
  // Cyclic axis order gives outward winding when leaving negative material.
  function face(a: number, b: number, c: number, d: number, inside: boolean) {
    if (inside) indices.push(a, b, c, a, c, d)
    else indices.push(a, d, c, a, c, b)
  }
  for (const [k, row] of rows) {
    const z = k - floor(k / WIDTH) * WIDTH - 1
    if (z < 0 || z >= SIZE) continue
    const up = rows.get(k + WIDTH), back = rows.get(k + 1)
    if (!up || !back) continue
    for (let x = 1; x <= SIZE; x++) {
      const inside = row.field[x] < 0
      if (inside !== (row.field[x + 1] < 0)) {
        face(vertex(k, x), vertex(k - WIDTH, x), vertex(k - WIDTH - 1, x), vertex(k - 1, x), inside)
      }
      if (inside !== (up.field[x] < 0)) {
        face(vertex(k, x), vertex(k - 1, x), vertex(k - 1, x - 1), vertex(k, x - 1), inside)
      }
      if (inside !== (back.field[x] < 0)) {
        face(vertex(k, x), vertex(k, x - 1), vertex(k - WIDTH, x - 1), vertex(k - WIDTH, x), inside)
      }
    }
  }
  if (!indices.length) return null
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(positions, 3))
  mesh.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  mesh.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  mesh.setAttribute('uv1', new Float32BufferAttribute(layers, 2))
  mesh.setAttribute('ink', new Float32BufferAttribute(inks, 4))
  mesh.setIndex(indices)
  return mesh
}
