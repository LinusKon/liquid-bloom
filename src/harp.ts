import { CatmullRomCurve3, Vector3, type BufferGeometry } from 'three'
import { Sculpture, TAU, type Point } from './sculpt'
import { hash, TIDAL_HARPS } from './space'

const { sin, cos, PI, pow, max, min, abs, hypot, atan2 } = Math

const BOUND = 15.45
const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x)
const posPow = (x: number, e: number) => pow(max(0, x), e)

type Frame = { p: Point; t: Point; n: Point; b: Point }

function norm3(x: number, y: number, z: number): Point {
  const len = hypot(x, y, z)
  return len > 1e-6 ? [x / len, y / len, z / len] : [0, 1, 0]
}

function cross3(a: Point, b: Point): Point {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

function dot3(a: Point, b: Point) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

function boundXZ(x: number, z: number): [number, number] {
  return [clamp(x, -BOUND, BOUND), clamp(z, -BOUND, BOUND)]
}

// Parallel-transport frame along a 3D spine so a crest sweeping from vertical
// through horizontal and into a downward curl never flips or twists abruptly.
function buildFrames(points: Vector3[], sideHint: Point, wantCrownUp: boolean): Frame[] {
  const count = points.length
  const frames: Frame[] = []
  const tan = (i: number): Point => {
    const a = points[max(0, i - 1)]
    const b = points[min(count - 1, i + 1)]
    return norm3(b.x - a.x, b.y - a.y, b.z - a.z)
  }

  const t0 = tan(0)
  const d = dot3(sideHint, t0)
  const bx = sideHint[0] - t0[0] * d
  const by = sideHint[1] - t0[1] * d
  const bz = sideHint[2] - t0[2] * d
  let b0 = hypot(bx, by, bz) > 0.1 ? norm3(bx, by, bz) : norm3(-t0[2], 0, t0[0])
  const n0 = norm3(...cross3(b0, t0))
  // Keep basis right-handed: cross(t, n) === b.
  if (dot3(cross3(t0, n0), b0) < 0) b0 = [-b0[0], -b0[1], -b0[2]]

  let n = n0
  let b = b0
  for (let i = 0; i < count; i++) {
    const t = tan(i)
    if (i > 0) {
      const proj = dot3(n, t)
      n = norm3(n[0] - t[0] * proj, n[1] - t[1] * proj, n[2] - t[2] * proj)
      b = norm3(...cross3(t, n))
    }
    frames.push({ p: [points[i].x, points[i].y, points[i].z], t, n, b })
  }

  if (wantCrownUp) {
    const mid = frames[Math.floor(count * 0.5)]
    if (mid.n[1] < 0) {
      for (const f of frames) {
        f.n = [-f.n[0], -f.n[1], -f.n[2]]
        f.b = [-f.b[0], -f.b[1], -f.b[2]]
      }
    }
  }
  return frames
}

function sampleFrame(frames: Frame[], u: number): Frame {
  const maxIdx = frames.length - 1
  const s = clamp(u, 0, 1) * maxIdx
  // All vertices of a regular patch row share a frame. Interpolate only at free attachment points.
  const row = Math.round(s)
  if (abs(row-s) < 1e-8) return frames[row]
  const i = min(maxIdx - 1, Math.floor(s))
  const f = s - i
  const a = frames[i]
  const c = frames[i + 1]
  const t = norm3(a.t[0] + (c.t[0] - a.t[0]) * f, a.t[1] + (c.t[1] - a.t[1]) * f, a.t[2] + (c.t[2] - a.t[2]) * f)
  let n = norm3(a.n[0] + (c.n[0] - a.n[0]) * f, a.n[1] + (c.n[1] - a.n[1]) * f, a.n[2] + (c.n[2] - a.n[2]) * f)
  const proj = dot3(n, t)
  n = norm3(n[0] - t[0] * proj, n[1] - t[1] * proj, n[2] - t[2] * proj)
  const b = norm3(...cross3(t, n))
  return {
    p: [a.p[0] + (c.p[0] - a.p[0]) * f, a.p[1] + (c.p[1] - a.p[1]) * f, a.p[2] + (c.p[2] - a.p[2]) * f],
    t,
    n,
    b,
  }
}

export function harp(seed: number, ix: number, iz: number, floor: (x: number, z: number) => number): BufferGeometry {
  const mesh = new Sculpture()
  const key = hash(seed, ix, iz)
  let draw = 0
  // Keep signed cell coordinates exact inside the integer hash stream so distant
  // coordinates and opposite quadrants stay distinct without float trig drift.
  const pick = (lo: number, hi: number) =>
    lo + (hi - lo) * (hash(key, ++draw, Math.imul(ix, 3) ^ iz) / 4294967296)

  const showcase = seed === TIDAL_HARPS && ix === 0 && iz === -2
  // 0: breaker, 1: lyre, 2: twin-wing, 3: cleft canopy
  const archetype = showcase ? 0 : Math.floor(pick(0, 4))
  const hand = showcase ? 1 : pick(0, 1) < 0.5 ? 1 : -1
  const turn = showcase ? 0 : pick(0, TAU)
  let ca = cos(turn)
  let sa = sin(turn)
  const ox = showcase ? 0 : pick(-0.95, 0.95)
  const oz = showcase ? 0 : pick(-0.95, 0.95)
  const id = pick(0, TAU)

  const toLocal = (x: number, z: number): [number, number] => {
    if (showcase) return boundXZ(x, z)
    return boundXZ(ox + x * ca - z * sa, oz + x * sa + z * ca)
  }

  const deckRows = 62
  const crestRows = 70

  // Small molten enamel drop (kind 3) with outward normals and clean poles.
  function drop([x, y, z]: Point, radius: number, length: number, tone: number, phase: number, sag = 0.36) {
    const r0 = max(0.014, radius)
    const len = max(0.03, length)
    mesh.patch(
      7,
      7,
      [3, phase, tone, 0],
      (u, v) => {
        const a = (u - 0.5) * PI
        const w = r0 * max(0.09, cos(a)) * (1 - sag * sin(a))
        const theta = TAU * v
        const [px, pz] = boundXZ(x + w * cos(theta), z + w * sin(theta))
        return [px, y + len * sin(a), pz]
      },
      true,
    )
  }

  // Sculpted nozzle collar hugging the crest underside (top) or rib socket (bottom).
  function collar(origin: Point, dir: Point, radius: number, length: number, kind: number, tone: number, phase: number, segU: number, segV: number) {
    const d = norm3(dir[0], dir[1], dir[2])
    const ref: Point = abs(d[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0]
    const uVec = norm3(...cross3(d, ref))
    const vVec = norm3(...cross3(d, uVec))
    mesh.patch(
      segU,
      segV,
      [kind, phase, tone, 0],
      (u, v) => {
        const flare = 1 + 0.55 * posPow(1 - u, 2.2) - 0.38 * u + 0.16 * sin(PI * u)
        const r = max(0.015, radius * flare * (1 - 0.25 * u * u))
        const t = TAU * v
        const su = sin(t) * r
        const sv = cos(t) * r
        const along = length * u
        const [px, pz] = boundXZ(
          origin[0] + d[0] * along + uVec[0] * su + vVec[0] * sv,
          origin[2] + d[2] * along + uVec[2] * su + vVec[2] * sv,
        )
        return [px, origin[1] + d[1] * along + uVec[1] * su + vVec[1] * sv, pz]
      },
      true,
    )
  }

  // Flowing permeable liquid filament (kind 7) peeling off a crest lip to the bed.
  function silk([x, y, z]: Point, angle: number, width: number, phase: number) {
    const reach = pick(0.65, 1.55)
    const [fx, fz] = boundXZ(x + reach * cos(angle), z + reach * sin(angle))
    const dx = fx - x
    const dz = fz - z
    const foot = floor(fx, fz) - 0.36
    const tone = pick(0.46, 0.86)
    mesh.patch(
      18,
      6,
      [7, phase, tone, angle],
      (u, v) => {
        const toe = posPow(u, 5.2)
        const waist = sin(PI * u)
        const a = TAU * v + 0.44 * sin(6.5 * u + phase)
        const r = max(0.012, width * (1 - 0.32 * waist + 0.1 * sin(10 * u + phase) + 1.9 * toe))
        const bow = waist * (0.14 + 0.08 * sin(8 * u + phase))
        const [px, pz] = boundXZ(x + dx * toe - dz * bow + r * cos(a), z + dz * toe + dx * bow + r * sin(a))
        return [px, foot + (y - foot) * posPow(1 - u, 1.42), pz]
      },
      true,
    )
  }

  // Sculpted folded enamel petal / leaf fan (kind 1) anchored near banks or roots.
  function petal([x, y, z]: Point, yaw: number, span: number, lift: number, width: number, phase: number, variant: number) {
    const c = cos(yaw)
    const s = sin(yaw)
    const curl = pick(0.24, 0.56)
    mesh.patch(11, 7, [1, phase, 0.56, variant % 4], (u, v) => {
      const f = v * 2 - 1
      const spread = posPow(sin(PI * u) + 0.06, 0.68)
      const ridge = sin(6.2 * f + u * 5.2 + phase) + 0.4 * cos(11 * f - u * 3.8)
      const reach = span * (u - curl * posPow(u, 6.4)) + width * f * 0.14 * spread
      const side = width * spread * (f + 0.05 * ridge)
      const fold = width * spread * (0.32 * f * f + 0.35 * f * sin(4 * u + phase) + 0.075 * ridge)
      const h = lift * u + fold + span * (0.24 * sin(PI * u) - 0.12 * sin(TAU * u))
      // Tangent along (c, s) crossed with lateral (s, -c) gives upward (+Y) normals.
      const [px, pz] = boundXZ(x + c * reach + s * side, z + s * reach - c * side)
      return [px, y + h, pz]
    })
  }

  // Playable supple bank shoots (negative ink IDs fold away when brushed).
  function tuft(x: number, z: number, size: number, allowStem: boolean, allowShoot: boolean) {
    const [tx, tz] = boundXZ(x, z)
    const y = floor(tx, tz)
    const dx = floor(tx - 0.48, tz) - floor(tx + 0.48, tz)
    const dz = floor(tx, tz - 0.48) - floor(tx, tz + 0.48)
    const steep = dx * dx + dz * dz > 0.55
    const yaw = steep ? atan2(dz, dx) : pick(0, TAU)
    const raised = allowStem && pick(0, 1) < (steep ? 0.85 : 0.55)
    const neck = raised ? size * pick(0.28, 0.62) : -0.06
    const sx = raised ? 0.36 * size * cos(yaw) : 0
    const sz = raised ? 0.36 * size * sin(yaw) : 0

    if (raised) {
      mesh.patch(
        7,
        5,
        [-2, yaw, 0.72, 0],
        (u, v) => {
          const r = max(0.018, size * (0.048 + 0.11 * posPow(1 - u, 3.6) + 0.05 * posPow(u, 6)))
          const reach = u * u * (1 + 0.35 * sin(PI * u))
          const a = TAU * v
          const [px, pz] = boundXZ(tx + sx * reach + r * cos(a), tz + sz * reach + r * sin(a))
          return [px, y - 0.42 + u * (neck + 0.42), pz]
        },
        true,
      )
    }

    const blades = 3 + (pick(0, 1) < 0.5 ? 1 : 0)
    const curl = pick(-0.42, 0.52)
    for (let j = 0; j < blades; j++) {
      const fan = j / (blades - 1) - 0.5
      const angle = yaw + fan * (steep ? 2.4 : 4.1) + pick(-0.22, 0.22)
      const c = cos(angle)
      const s = sin(angle)
      const phase = pick(0, TAU)
      const length = size * pick(0.54, 1.24)
      const width = length * pick(0.18, 0.38)
      const reach = length * (allowShoot ? 0.68 : 1.02)
      const lift = length * ((allowShoot ? 0.92 : steep ? -0.18 : 0.46) + curl + 0.38 * fan)
      mesh.patch(8, 5, [-1, phase, 0.52 + 0.14 * (j % 2), j % 4], (u, v) => {
        const f = 2 * v - 1
        const belly = sin(PI * u)
        const side = width * ((0.06 + posPow(belly, 0.66)) * f + 0.48 * sin(4 * u + phase) * u)
        const along = reach * (u - (0.2 + 0.1 * curl) * posPow(u, 5.5) + 0.05 * f * belly)
        const h = lift * u + length * (0.34 * belly - 0.12 * sin(TAU * u)) + width * belly * (0.48 * f * f + f * fan)
        const [px, pz] = boundXZ(tx + sx + c * along + s * side, tz + sz + s * along - c * side)
        return [px, y + neck + h, pz]
      })
    }

    if (allowShoot) {
      const phase = pick(0, TAU)
      mesh.patch(
        9,
        5,
        [-3, phase, 0.68, 0],
        (u, v) => {
          const r = max(0.014, size * (0.032 + 0.125 * pow(sin(PI * posPow(u, 3.4)), 2)) * (1 - 0.78 * posPow(u, 16)))
          const sway = size * 0.34 * sin(3.8 * u) * u
          const a = TAU * v
          const [px, pz] = boundXZ(tx + sway * cos(yaw) + r * cos(a), tz + sway * sin(yaw) + r * sin(a))
          return [px, y + size * 1.48 * u - 0.07, pz]
        },
        true,
      )
    }
  }

  // Tapered grounded tube following a 3D spline (used for buttresses & flank stays).
  function groundedTube(points: Point[], r0: number, r1: number, segU: number, segV: number, kind: number, tone: number, phase: number) {
    const curve = new CatmullRomCurve3(points.map(p => new Vector3(...p)))
    const spine = curve.getPoints(segU)
    const frames = buildFrames(spine, [0, 0, 1], false)
    mesh.patch(
      segU,
      segV,
      [kind, phase, tone, 0],
      (u, v) => {
        const f = sampleFrame(frames, u)
        const swell = 1 + 0.14 * sin(PI * u * 2.5 + phase) + 0.18 * posPow(1 - u, 4)
        const r = max(0.04, (r0 + (r1 - r0) * u) * swell)
        const t = TAU * v
        const sn = sin(t) * r * (1 + 0.09 * sin(4 * t + 7 * u + phase))
        const sb = cos(t) * r * (1 + 0.09 * sin(4 * t + 7 * u + phase))
        const [px, pz] = boundXZ(
          f.p[0] + f.n[0] * sn + f.b[0] * sb,
          f.p[2] + f.n[2] * sn + f.b[2] * sb,
        )
        return [px, f.p[1] + f.n[1] * sn + f.b[1] * sb, pz]
      },
      true,
    )
  }

  // Traversable raised bowed lower ribbon (the aqueduct / soundboard)
  const bowRise = showcase ? 2.65 : archetype === 1 ? pick(2.35, 3.65) : archetype === 3 ? pick(1.85, 2.95) : pick(2.15, 3.45)
  const deckHalfWidth = showcase ? 2.15 : pick(1.88, 2.38)
  const deckDepth = showcase ? 1.12 : pick(0.92, 1.32)

  let deckCtrl: [number, number][]
  if (showcase) {
    // Low entrance right at x=10, z=5; sweeps left-forward into (-X, -Z) frame
    // so the camera at (15.25, 7.5) looking along (-0.90, 0, -0.43) sees an open
    // inviting approach and the full harp crest splayed broadside behind it.
    deckCtrl = [
      [10.2, 5.1],
      [5.2, 3.58],
      [0.0, 1.22],
      [-5.6, -1.5],
      [-10.8, -4.8],
    ]
  } else {
    const halfSpan = archetype === 1 ? pick(10.6, 11.8) : pick(9.9, 11.6)
    const bow = pick(2.0, 4.1) * -hand
    const skew = pick(-1.2, 1.2)
    const sCurve = archetype === 3 ? pick(-2.1, 2.1) : pick(-1.0, 1.0)
    // Across a steep hillside the short wall sweep can hit the ramp
    // before a foot reaches it. Site the harp along a contour instead.
    const guide: [number,number][] = [
      [halfSpan, -0.45 * bow],
      [halfSpan * 0.5, 0.42 * bow + skew * 0.4 + sCurve * 0.45],
      [0, 0.92 * bow + skew],
      [-halfSpan * 0.5, 0.36 * bow + skew * 0.4 - sCurve * 0.45],
      [-halfSpan, -0.55 * bow],
    ]
    let best=Infinity, selected=turn, scale=1, offset=0
    function align(width: number, shift: number) {
      const span=halfSpan*width
      for (let i=0; i<24 && best>.8; i++) {
        const theta=turn+i*5*PI/12
        ca=cos(theta); sa=sin(theta)
        const left=floor(...toLocal(span,guide[0][1]+shift)), right=floor(...toLocal(-span,guide[4][1]+shift))
        let grade=abs(right-left)/(2*span)
        for (let k=1;k<16 && grade<best;k++) {
          const j=k>>2, f=k/4-j, a=guide[j], b=guide[j+1]
          const h=floor(...toLocal((a[0]+(b[0]-a[0])*f)*width,a[1]+(b[1]-a[1])*f+shift))
          const at=h+sin(k*PI/16)*(.58+.55*bowRise)
          grade=max(grade,(at-left)*8/(span*k),(at-right)*8/(span*(16-k)))
        }
        if (grade<best) { best=grade; selected=theta; scale=width; offset=shift }
      }
    }
    align(1,0)
    // A ridge can bury one end at every angle. Tuck a shorter arc into
    // the hillside instead of demanding a vertical climb to the deck.
    if (best>1) align(.76,bow)
    ca=cos(selected); sa=sin(selected)
    deckCtrl=guide.map(([x,z])=>toLocal(x*scale,z+offset))
  }

  const deckCurveXZ = new CatmullRomCurve3(deckCtrl.map(([x, z]) => new Vector3(x, 0, z)))
  const deckPlan = deckCurveXZ.getPoints(deckRows)
  const deckBed = deckPlan.map(p => floor(p.x, p.z))
  const deckY: number[] = new Array(deckRows + 1)

  const hStart = deckBed[0]
  const hEnd = deckBed[deckRows]
  for (let i = 0; i <= deckRows; i++) {
    const u = i / deckRows
    const lin = hStart + (hEnd - hStart) * u
    const arch = bowRise * posPow(sin(PI * u), 1.28)
    const clear = deckBed[i] + 0.58 * sin(PI * u)
    deckY[i] = max(lin + arch, clear + arch * 0.55)
  }
  // Carry a high point towards both banks rather than leaving a vertical
  // seam. Bound the grade again from each fixed shore for the last metres.
  const rises = new Float32Array(deckRows)
  for (let i=0;i<deckRows;i++) rises[i]=1.08*deckPlan[i].distanceTo(deckPlan[i+1])
  for (let i=1;i<deckRows;i++) deckY[i]=max(deckY[i],deckY[i-1]-rises[i-1])
  for (let i=deckRows-1;i>0;i--) deckY[i]=max(deckY[i],deckY[i+1]-rises[i])
  for (let i=1;i<deckRows;i++) deckY[i]=min(deckY[i],deckY[i-1]+rises[i-1])
  for (let i=deckRows-1;i>0;i--) deckY[i]=min(deckY[i],deckY[i+1]+rises[i])
  for (let pass = 0; pass < 3; pass++) {
    let before = deckY[0]
    for (let i = 1; i < deckRows; i++) {
      const old = deckY[i]
      deckY[i] = (before + 2 * old + deckY[i + 1]) * .25
      before = old
    }
  }
  // Bury the lip on gentle ground. On a steep bank the exposed strip of
  // hillside would interrupt the last stride, so rest the lip just above it.
  // The cross-section dips another 3 cm along the centre of the deck.
  function land(i: number, next: number) {
    const {x,z}=deckPlan[i]
    const dx=floor(x+.2,z)-floor(x-.2,z), dz=floor(x,z+.2)-floor(x,z-.2)
    const rise=clamp((hypot(dx,dz)-.28)*1.5,0,.24)
    const reach=.96*deckPlan[i].distanceTo(deckPlan[next])
    deckY[i]=clamp(deckBed[i]-.08+rise,deckY[next]-reach,deckY[next]+reach)
  }
  land(0,1)
  land(deckRows,deckRows-1)

  // Horizontal left normal L = (+tz, 0, -tx)/hlen gives cross(T, L) = +Up.
  const deckLeft: [number, number][] = []
  for (let i = 0; i <= deckRows; i++) {
    const a = deckPlan[max(0, i - 1)]
    const b = deckPlan[min(deckRows, i + 1)]
    const len = max(1e-4, hypot(b.x - a.x, b.z - a.z))
    deckLeft.push([(b.z - a.z) / len, (a.x - b.x) / len])
  }

  // Harp side relative to deck walking tangent: +1 = right side (-L), -1 = left side (+L).
  const ribSideSign = showcase ? -1 : -hand // vector multiplier on deckLeft

  function deckPoint(u: number, v: number): Point {
    const s = clamp(u, 0, 1) * deckRows
    const i = min(deckRows - 1, Math.floor(s))
    const f = s - i
    const cx = deckPlan[i].x + (deckPlan[i + 1].x - deckPlan[i].x) * f
    const cz = deckPlan[i].z + (deckPlan[i + 1].z - deckPlan[i].z) * f
    const cy = deckY[i] + (deckY[i + 1] - deckY[i]) * f
    const lx = deckLeft[i][0] + (deckLeft[i + 1][0] - deckLeft[i][0]) * f
    const lz = deckLeft[i][1] + (deckLeft[i + 1][1] - deckLeft[i][1]) * f
    const llen = max(1e-4, hypot(lx, lz))
    const nx = lx / llen
    const nz = lz / llen

    const t = TAU * v
    const across = sin(t)
    const vert = cos(t)
    const endBlend = min(1, 10 * u * (1 - u))
    const midSwell = sin(PI * u)
    const width = deckHalfWidth * (0.76 + 0.28 * midSwell + 0.055 * sin(9 * u + id)) * (0.86 + 0.14 * endBlend)
    const ripple = 0.036 * sin(6 * t + 12 * u + id) + 0.018 * cos(9 * t - 14 * u)
    const ribMask = across * ribSideSign > 0.25 ? 1 : 0.4
    const flute = 0.032 * ribMask * cos(28 * u + id) * max(0, abs(across) - 0.55)
    const side = width * across * (1 + ripple)

    // Keep the top center lane flat/gently crowned for easy walking, with subtle
    // sculpted enamel ribs rising near |across| ≈ 0.85 to seat the liquid strings.
    // Smoothly blend top and belly across vert = 0 so side seams are C0 continuous.
    const endDip = -0.06 * (1 - endBlend) * (1 - vert * 0.5)
    const topMask = clamp(vert * 3.5, 0, 1)
    const curb = posPow(max(0, (abs(across) - 0.6) / 0.34), 1.7) * (1 - posPow(max(0, (abs(across) - 0.95) / 0.12), 2)) * topMask
    const harpBoost = across * ribSideSign > 0 ? 1.38 : 0.82
    const lipTaper = 0.28 + 0.72 * endBlend
    const topShape = curb * (0.18 * harpBoost + flute) * lipTaper - 0.06 * (1 - vert) * endBlend * topMask
    const belly = deckDepth * (0.42 + 0.58 * midSwell + 0.1 * cos(11 * u + id)) * (1 + 0.08 * sin(3 * t + 10 * u + id))
    const h = (vert >= 0 ? topShape - 0.1 * (1 - vert) * (1 - topMask) : belly * vert - 0.1 * (1 - abs(vert))) + endDip

    const [px, pz] = boundXZ(cx + side * nx, cz + side * nz)
    return [px, cy + h, pz]
  }

  mesh.patch(deckRows, 26, [0, id + 0.7, 0.56, 0], deckPoint, true)

  // Compute deck center reference height and nearest deck parameter helper.
  const deckMidY = deckY[Math.floor(deckRows * 0.5)]
  function nearestDeckU(x: number, z: number): number {
    let best = 0
    let bestD = Infinity
    for (let i = 0; i <= deckRows; i++) {
      const dx = deckPlan[i].x - x
      const dz = deckPlan[i].z - z
      const d = dx * dx + dz * dz
      if (d < bestD) {
        bestD = d
        best = i / deckRows
      }
    }
    return best
  }

  function deckTopY(u: number): number {
    const s = clamp(u, 0, 1) * deckRows
    const i = min(deckRows - 1, Math.floor(s))
    const f = s - i
    return deckY[i] + (deckY[i + 1] - deckY[i]) * f
  }

  // Spectacular billowing wave-leaf-harp arch (11-22m high)
  const targetHeight = showcase
    ? 18.0
    : archetype === 1
      ? pick(16.0, 21.6)
      : archetype === 3
        ? pick(11.6, 16.4)
        : pick(12.8, 19.6)

  let crestCtrl: Point[]
  let crestWidth: number
  let crestThick: number
  let planeSideHint: Point

  if (showcase) {
    // Broadside 3/4 tidal harp soaring from the far right-back flank (-7.2, -9.8)
    // high over the center of the bowed aqueduct to a curling leaf-wave tip.
    const rootBed = floor(-7.2, -9.8)
    const refY = deckMidY
    crestCtrl = [
      [-7.2, rootBed - 1.5, -9.8],
      [-5.9, refY + 6.8, -6.3],
      [-3.5, refY + 14.4, -2.5],
      [-0.3, refY + 18.0, 1.0],
      [2.8, refY + 15.1, 3.2],
      [4.9, refY + 12.0, 4.4],
      [5.5, refY + 11.2, 5.1],
    ]
    crestWidth = 1.92
    crestThick = 1.18
    planeSideHint = norm3(0.75, 0, -0.66)
  } else {
    const [rx, rz] = toLocal(-6.8, -8.8 * hand)
    const rootBed = floor(rx, rz)
    const refY = deckMidY
    const leanFwd = pick(3.6, 5.8)
    const curlDrop = archetype === 0 ? pick(0.58, 0.72) : archetype === 1 ? pick(0.68, 0.84) : pick(0.54, 0.68)
    const [p1x, p1z] = toLocal(-5.2, -5.6 * hand)
    const [p2x, p2z] = toLocal(-2.6, -2.2 * hand)
    const [p3x, p3z] = toLocal(0.5, 0.8 * hand)
    const [p4x, p4z] = toLocal(leanFwd * 0.68, 2.4 * hand)
    const [p5x, p5z] = toLocal(leanFwd * 0.96, 3.4 * hand)
    const [p6x, p6z] = toLocal(leanFwd * 1.08, (archetype === 1 ? 4.4 : 3.9) * hand)

    const peakBoost = archetype === 1 ? 1.06 : 1.0
    crestCtrl = [
      [rx, rootBed - 1.5, rz],
      [p1x, refY + targetHeight * (archetype === 1 ? 0.44 : 0.38), p1z],
      [p2x, refY + targetHeight * 0.82, p2z],
      [p3x, refY + targetHeight * peakBoost, p3z],
      [p4x, refY + targetHeight * (archetype === 3 ? 0.8 : 0.84), p4z],
      [p5x, refY + targetHeight * curlDrop, p5z],
      [p6x, refY + targetHeight * max(0.52, curlDrop - 0.08), p6z],
    ]
    crestWidth = archetype === 3 ? pick(2.15, 2.55) : archetype === 1 ? pick(1.48, 1.88) : pick(1.75, 2.18)
    crestThick = archetype === 3 ? pick(0.95, 1.2) : pick(1.02, 1.32)
    planeSideHint = norm3(ca + hand * sa, 0, sa - hand * ca)
  }

  const crestCurve = new CatmullRomCurve3(crestCtrl.map(p => new Vector3(...p)))
  const crestPts = crestCurve.getPoints(crestRows)

  // The broad lower fold can hang across the lane well before the first
  // string. Open a smooth arch over the higher of the ribbon and terrain.
  const riseStart = Math.floor(crestRows * .08)
  for (let i = riseStart; i <= crestRows; i++) {
    const u = i / crestRows
    const near = Math.round(nearestDeckU(crestPts[i].x, crestPts[i].z)*deckRows)
    const opening = clamp((u-.08)/.135,0,1)
    const minClear = u > .84 ? 5.2 : 5.8 + 1.03*crestWidth
    const needed = max(deckY[near],deckBed[near]) + minClear
    crestPts[i].y += max(0,needed-crestPts[i].y)*opening*opening*(3-2*opening)
  }
  for (let pass = 0; pass < 2; pass++) {
    const ys = crestPts.map(p => p.y)
    for (let i = riseStart; i < crestRows; i++) {
      crestPts[i].y = (ys[i - 1] + 2 * ys[i] + ys[i + 1]) * 0.25
    }
  }

  const crestFrames = buildFrames(crestPts, planeSideHint, true)
  const ribFreq = showcase ? 16 : 13 + Math.floor(pick(0, 6))
  // Curl the viewer-facing wing downward on the showcase so the breaking lip
  // and pearls read directly inside the silhouette.
  const wingBias = showcase ? -0.45 : pick(0.28, 0.56) * hand
  const crestId = id + 1.4

  // +N points outward/dorsal (top wave back), -N points underside (nozzle keel).
  function crestPoint(u: number, v: number): Point {
    const f = sampleFrame(crestFrames, u)
    const t = TAU * v
    const nDir = sin(t)
    const bDir = cos(t)
    const body = posPow(sin(PI * clamp(u, 0.008, 0.992)), 0.52)
    const rootFlare = 0.82 * posPow(1 - u, 4.6)
    const tipMin = 0.14 * posPow(u, 6)
    const spanScale = max(0.11, body * (1 + 0.14 * sin(7.5 * u + crestId)) + rootFlare + tipMin)
    const ripple = 0.048 * sin(5 * t + 7.2 * u + crestId) + 0.024 * cos(9 * t - 5.4 * u)

    // Wide fluted tropical-leaf mantle with asymmetric wave-crest curl on one wing
    // and rhythmic harp-rib scallops tucked along the underside keel.
    const leafWing = 1.55 + 0.72 * sin(PI * u) * (archetype === 3 ? 1.24 : 1.0)
    const cleft = archetype === 3 ? 0.12 * cos(2 * t + crestId) * sin(PI * u) : 0
    const waveCurl = max(0, bDir * (wingBias >= 0 ? 1 : -1)) * (0.42 + 0.34 * sin(PI * u))
    const undersideRib = nDir < 0 ? 0.095 * abs(nDir) * (0.5 + 0.5 * cos(ribFreq * TAU * u)) : 0
    const keel = nDir < -0.5 ? 0.24 * posPow((-nDir - 0.5) / 0.5, 1.5) * body : 0

    let nOff = crestThick * spanScale * (nDir * (1 + ripple + cleft) - keel - undersideRib)
    let bOff = crestWidth * spanScale * leafWing * bDir * (1 + ripple * 0.85)
    // Roll the leading wave wing smoothly downward like a breaking surf lip.
    nOff -= waveCurl * crestThick * spanScale * 0.78
    bOff += (wingBias >= 0 ? -1 : 1) * waveCurl * crestWidth * 0.22 * spanScale

    // Slight tip leaf-hook twist so the far end unfurls dynamically.
    const twist = 0.38 * sin(PI * u * 1.15) * (archetype === 2 ? -hand : hand)
    const ct = cos(twist)
    const st = sin(twist)
    const rn = nOff * ct - bOff * st
    const rb = nOff * st + bOff * ct

    const [px, pz] = boundXZ(f.p[0] + f.n[0] * rn + f.b[0] * rb, f.p[2] + f.n[2] * rn + f.b[2] * rb)
    return [px, f.p[1] + f.n[1] * rn + f.b[1] * rb, pz]
  }

  mesh.patch(crestRows, 40, [0, crestId, 0.74, 0], crestPoint, true)

  // Secondary counter-wing (twin archetype) or basal unfurling wave collar
  let wingFrames: Frame[]
  let wingWidth = 0
  let wingThick = 0
  const wingId = crestId + 2.1

  function wingPoint(u: number, v: number): Point {
    const f = sampleFrame(wingFrames, u)
    const t = TAU * v
    const nDir = sin(t)
    const bDir = cos(t)
    const body = max(0.08, posPow(sin(PI * clamp(u, 0.01, 0.99)), 0.56) + 0.55 * posPow(1 - u, 4.5))
    const ripple = 0.045 * sin(5 * t + 6.5 * u + wingId) + 0.022 * cos(8 * t - 4 * u)
    const nOff = wingThick * body * nDir * (1 + ripple)
    const bOff = wingWidth * body * (1.35 + 0.45 * sin(PI * u)) * bDir * (1 + ripple * 0.8)
    const [px, pz] = boundXZ(f.p[0] + f.n[0] * nOff + f.b[0] * bOff, f.p[2] + f.n[2] * nOff + f.b[2] * bOff)
    return [px, f.p[1] + f.n[1] * nOff + f.b[1] * bOff, pz]
  }

  if (archetype === 2) {
    // Opposing tide horn rising on the far-opposite flank (clear of entrance).
    const [wx0, wz0] = toLocal(-4.5, 9.2 * hand)
    const [wx1, wz1] = toLocal(-3.2, 6.2 * hand)
    const [wx2, wz2] = toLocal(-1.2, 3.0 * hand)
    const [wx3, wz3] = toLocal(1.4, 0.8 * hand)
    const wBed = floor(wx0, wz0)
    const wTop = deckMidY + targetHeight * pick(0.56, 0.72)
    const wPts = new CatmullRomCurve3([
      new Vector3(wx0, wBed - 1.3, wz0),
      new Vector3(wx1, wBed + (wTop - wBed) * 0.55, wz1),
      new Vector3(wx2, wTop, wz2),
      new Vector3(wx3, max(deckTopY(0.5) + 5.6, wTop - 2.2), wz3),
    ]).getPoints(30)
    wingFrames = buildFrames(wPts, norm3(0.5 * ca + 0.5 * hand * sa, 0, 0.5 * sa - 0.5 * hand * ca), true)
    wingWidth = 1.02
    wingThick = 0.64
    mesh.patch(30, 18, [0, wingId, 0.68, 1], wingPoint, true)
  } else {
    // Sweeping lower basal wave-collar echoing the breaking crest behind the root.
    const rootPt = crestPts[Math.floor(crestRows * 0.14)]
    const rootBase = floor(rootPt.x, rootPt.z)
    const outAngle = showcase ? atan2(-0.78, -0.62) : atan2(crestCtrl[0][2] - deckPlan[deckRows/2].z, crestCtrl[0][0] - deckPlan[deckRows/2].x)
    const ox0 = cos(outAngle)
    const oz0 = sin(outAngle)
    const px0 = -oz0 * hand
    const pz0 = ox0 * hand
    const [b1x, b1z] = boundXZ(rootPt.x + ox0 * 1.6 + px0 * 1.2, rootPt.z + oz0 * 1.6 + pz0 * 1.2)
    const [b2x, b2z] = boundXZ(rootPt.x + ox0 * 2.5 + px0 * 2.8, rootPt.z + oz0 * 2.5 + pz0 * 2.8)
    const [b3x, b3z] = boundXZ(rootPt.x + ox0 * 1.3 + px0 * 3.9, rootPt.z + oz0 * 1.3 + pz0 * 3.9)
    const wPts = new CatmullRomCurve3([
      new Vector3(rootPt.x, rootBase - 0.9, rootPt.z),
      new Vector3(b1x, rootBase + targetHeight * 0.24, b1z),
      new Vector3(b2x, rootBase + targetHeight * 0.34, b2z),
      new Vector3(b3x, rootBase + targetHeight * 0.22, b3z),
    ]).getPoints(30)
    wingFrames = buildFrames(wPts, [ox0, 0, oz0], true)
    wingWidth = 1.18
    wingThick = 0.62
    mesh.patch(30, 18, [0, wingId, 0.62, 1], wingPoint, true)
  }

  // Grounded root buttresses (sample floor along entire toe length)
  const rootAnchor = crestPts[Math.floor(crestRows * 0.12)]
  const bedY = floor(rootAnchor.x, rootAnchor.z)
  const rootCenter: Point = [rootAnchor.x, max(bedY + 2.2, rootAnchor.y * 0.65 + bedY * 0.35), rootAnchor.z]
  const awayAngle = atan2(rootAnchor.z - deckPlan[deckRows/2].z, rootAnchor.x - deckPlan[deckRows/2].x)
  const buttressAngles = [-1.05, -0.35, 0.38, 1.08]
  for (let i = 0; i < buttressAngles.length; i++) {
    const a = awayAngle + buttressAngles[i] + pick(-0.14, 0.14)
    const reach = pick(2.7, 3.9)
    const bend = pick(-0.42, 0.42)
    const pts: Point[] = []
    for (let s = 0; s <= 4; s++) {
      const u = s / 4
      const [bx, bz] = boundXZ(
        rootCenter[0] + reach * u * cos(a + bend * sin(PI * u)),
        rootCenter[2] + reach * u * sin(a + bend * sin(PI * u)),
      )
      const bed = floor(bx, bz)
      const by = u === 0 ? rootCenter[1] : bed + (rootCenter[1] - bed) * posPow(1 - u, 2.4) - 0.55 * posPow(u, 4)
      pts.push([bx, by, bz])
    }
    groundedTube(pts, i === 1 || i === 2 ? 0.64 : 0.46, 0.14, 15, 9, i === 3 ? 2 : 0, 0.65, id + i * 1.1)
  }

  // Structural flank stays backing the flying arch (never crossing approach)
  const stayCount = archetype === 1 || archetype === 3 || showcase ? 2 : 1
  const ribV = ribSideSign > 0 ? 0.175 : 0.825
  for (let i = 0; i < stayCount; i++) {
    const uCrest = i === 0 ? 0.34 : 0.5
    const tDeck = i === 0 ? 0.84 : 0.68
    const top = crestPoint(uCrest, 0.78)
    const outerDeck = deckPoint(tDeck, ribV)
    // Seat the stay cleanly into the outer flank or ground pier beyond the deck.
    const deckMid = deckPlan[Math.round(tDeck * deckRows)]
    const dx = outerDeck[0] - deckMid.x
    const dz = outerDeck[2] - deckMid.z
    const dlen = max(1e-4, hypot(dx, dz))
    const outX = dx / dlen
    const outZ = dz / dlen
    const [footX, footZ] = i === 0
      ? boundXZ(outerDeck[0] + outX * 1.45, outerDeck[2] + outZ * 1.45)
      : boundXZ(outerDeck[0] + outX * 0.18, outerDeck[2] + outZ * 0.18)
    const footY = i === 0 ? floor(footX, footZ) - 0.65 : outerDeck[1] - 0.28
    const midX = (top[0] + footX) * 0.5 + outX * 1.15
    const midZ = (top[2] + footZ) * 0.5 + outZ * 1.15
    const midY = (top[1] + footY) * 0.5 + 0.6
    groundedTube([top, [midX, midY, midZ], [footX, footY, footZ]], 0.28 - i * 0.06, 0.34 - i * 0.05, 20, 9, 2, 0.72, id + 3.4 + i)
  }

  // Taut falling liquid harp strings (kind 7, ALWAYS permeable)
  //    Grouped into distinct choirs with staggered widths, nozzles, and sockets.
  type StringSpec = { top: Point; bot: Point; out: Point }
  const specs: StringSpec[] = []
  const groups = showcase
    ? [5, 5, 4]
    : archetype === 1
      ? [6, 5, 4]
      : archetype === 2
        ? [5, 5, 2]
        : [4, 5, 4]

  const uRanges: [number, number][] = [
    [0.34, 0.48],
    [0.54, 0.7],
    [0.75, 0.89],
  ]
  const tRanges: [number, number][] = [
    [0.82, 0.66],
    [0.6, 0.43],
    [0.37, 0.22],
  ]

  for (let g = 0; g < groups.length; g++) {
    const count = groups[g]
    const [uA, uB] = uRanges[g]
    const [tA, tB] = tRanges[g]
    for (let j = 0; j < count; j++) {
      const f = count > 1 ? j / (count - 1) : 0.5
      const uC = uA + (uB - uA) * f
      const tD = tA + (tB - tA) * f
      const staggerV = 0.75 + (j % 2 === 0 ? -0.024 : 0.024)
      const top = crestPoint(uC, staggerV)
      // Tuck top slightly inside the underside keel so boss & string fuse seamlessly.
      const fCrest = sampleFrame(crestFrames, uC)
      top[0] += fCrest.n[0] * 0.1
      top[1] += fCrest.n[1] * 0.1
      top[2] += fCrest.n[2] * 0.1

      const ribTargetV = ribV + (g - 1) * 0.012 + (j % 2 === 0 ? 0.01 : -0.01)
      const bot = deckPoint(tD, ribTargetV)
      bot[1] -= 0.12

      specs.push({ top, bot, out: fCrest.b })
    }
  }

  // Twin archetype adds 3 crisp treble strings from its opposing horn curl.
  if (archetype === 2) {
    const oppRibV = ribSideSign > 0 ? 0.825 : 0.175
    for (let j = 0; j < 3; j++) {
      const f = j / 2
      const top = wingPoint(0.62 + 0.16 * f, 0.75)
      const bot = deckPoint(0.46 - 0.1 * f, oppRibV)
      bot[1] -= 0.12
      specs.push({ top, bot, out: sampleFrame(wingFrames, 0.62 + 0.16 * f).b })
    }
  }

  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i]
    const dx = sp.bot[0] - sp.top[0]
    const dy = sp.bot[1] - sp.top[1]
    const dz = sp.bot[2] - sp.top[2]
    const length = max(0.5, hypot(dx, dy, dz))
    const dir: Point = [dx / length, dy / length, dz / length]

    // Monotonic pitch mapping (longer strings = lower pitch, thicker & richer).
    const pitch = clamp((length - 5.2) / 12.2, 0, 1)
    const rBase = 0.036 + 0.072 * posPow(pitch, 1.32) + (i % 3 === 0 ? 0.012 : 0)
    const bowAmt = 0.09 + 0.2 * pitch
    const flowAngle = atan2(sp.out[2], sp.out[0])
    const pitchPhase = (pitch * 5.2 + i * 0.27 + (showcase ? 0.15 : pick(0, 0.4))) % TAU
    const tone = 0.48 + 0.44 * pitch

    const ref: Point = abs(dir[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0]
    const uVec = norm3(...cross3(dir, ref))
    const vVec = norm3(...cross3(dir, uVec))

    // Taut permeable liquid string (kind = 7).
    mesh.patch(
      18,
      7,
      [7, pitchPhase, tone, flowAngle],
      (s, v) => {
        const bow = bowAmt * sin(PI * s)
        const swell = 1 - 0.19 * sin(PI * s) + 0.48 * posPow(1 - s, 10) + 0.36 * posPow(s, 9)
        const pulse = 0.06 * sin(14 * s + pitchPhase)
        const r = max(0.018, rBase * (swell + pulse))
        const a = TAU * v
        const su = sin(a) * r
        const sv = cos(a) * r
        const [px, pz] = boundXZ(
          sp.top[0] + dx * s + sp.out[0] * bow + uVec[0] * su + vVec[0] * sv,
          sp.top[2] + dz * s + sp.out[2] * bow + uVec[2] * su + vVec[2] * sv,
        )
        return [px, sp.top[1] + dy * s + sp.out[1] * bow + uVec[1] * su + vVec[1] * sv, pz]
      },
      true,
    )

    // Lively molten nozzle boss hugging the crest underside.
    collar(sp.top, dir, rBase * 2.15, 0.38 + 0.32 * pitch, 0, 0.84, pitchPhase, 6, 7)
    // Compact inset socket collar seating the string cleanly into the aqueduct rib.
    collar([sp.bot[0], sp.bot[1] + 0.06, sp.bot[2]], [-dir[0], -dir[1], -dir[2]], rBase * 1.85, 0.24 + 0.1 * pitch, 2, 0.66, pitchPhase, 5, 5)

    // Quivering hanging pearl beneath the 4 heaviest bass nozzles.
    if (i < 8 && i % 2 === 0) {
      const pearlPos: Point = [
        sp.top[0] + sp.out[0] * (rBase * 2.4 + 0.06) + dir[0] * 0.42,
        sp.top[1] + sp.out[1] * (rBase * 2.4 + 0.06) + dir[1] * 0.42,
        sp.top[2] + sp.out[2] * (rBase * 2.4 + 0.06) + dir[2] * 0.42,
      ]
      drop(pearlPos, rBase * 1.05, rBase * 1.9, 0.9, pitchPhase + 0.6)
    }
  }

  // Crest lip droplets & slender falling silk filament(s)
  for (let i = 0; i < 6; i++) {
    const u = 0.62 + i * 0.064
    const edgeV = wingBias >= 0 ? 0.04 + 0.02 * (i % 2) : 0.46 - 0.02 * (i % 2)
    const lp = crestPoint(u, edgeV)
    const size = i === 5 ? 0.19 : 0.095 + 0.055 * (i % 3)
    drop([lp[0], lp[1] - size * 1.15, lp[2]], size, size * (1.55 + 0.35 * (i % 2)), 0.88, id + i * 0.8)
  }

  // Peeling liquid silk falling from the outer crest lip onto the bank outside the deck.
  const silkCount = archetype === 0 || archetype === 2 ? 2 : 1
  for (let i = 0; i < silkCount; i++) {
    const u = showcase ? (i === 0 ? 0.66 : 0.54) : i === 0 ? 0.92 : 0.78
    const lp = crestPoint(u, wingBias >= 0 ? 0.03 : 0.47)
    const angle = atan2(lp[2] - deckPlan[28].z, lp[0] - deckPlan[28].x)
    const nearIdx = Math.round(nearestDeckU(lp[0], lp[2]) * deckRows)
    const dToDeck = hypot(lp[0] - deckPlan[nearIdx].x, lp[2] - deckPlan[nearIdx].z)
    if (dToDeck > deckHalfWidth + 0.9) {
      silk(lp, angle, 0.085 + 0.025 * i, id + 4.1 + i * 0.7)
    }
  }

  // Folded sculptural petals cradling the root bank & opposite shoulder
  const rootPetalCount = archetype === 2 ? 4 : 3
  for (let i = 0; i < rootPetalCount; i++) {
    const a = awayAngle + (i - (rootPetalCount - 1) * 0.5) * 0.92 + pick(-0.18, 0.18)
    const dist = pick(2.4, 3.8)
    const [px, pz] = boundXZ(rootAnchor.x + cos(a) * dist, rootAnchor.z + sin(a) * dist)
    petal([px, floor(px, pz) - 0.12, pz], a, pick(2.3, 3.6), pick(0.75, 1.55), pick(0.68, 1.08), id + i * 1.3, i)
  }

  // Small playable loose shoots & folded petals near the banks (negative IDs)
  const bankColonies: [number, number, boolean, boolean][] = []
  if (showcase) {
    // Frame the showcase approach warmly on the flanks while keeping the direct
    // entrance corridor around x=10, z=5 and camera ray completely clear.
    bankColonies.push(
      [11.4, 9.2, false, true],
      [7.6, -0.4, true, false],
      [-0.8, 7.6, true, true],
      [-11.8, -0.2, false, true],
      [-9.2, -9.8, true, false],
      [-13.4, -7.2, false, false],
    )
  } else {
    const pStart = deckPlan[0]
    const pEnd = deckPlan[deckRows]
    const lStart = deckLeft[0]
    const lEnd = deckLeft[deckRows]
    bankColonies.push(
      [pStart.x + lStart[0] * 4.4, pStart.z + lStart[1] * 4.4, false, true],
      [pStart.x - lStart[0] * 4.6, pStart.z - lStart[1] * 4.6, true, false],
      [pEnd.x + lEnd[0] * 4.1, pEnd.z + lEnd[1] * 4.1, true, true],
      [pEnd.x - lEnd[0] * 4.2, pEnd.z - lEnd[1] * 4.2, false, true],
      [deckPlan[22].x + deckLeft[22][0] * 5.2, deckPlan[22].z + deckLeft[22][1] * 5.2, true, false],
      [deckPlan[40].x - deckLeft[40][0] * 5.6, deckPlan[40].z - deckLeft[40][1] * 5.6, false, false],
    )
  }

  for (let i = 0; i < bankColonies.length; i++) {
    const [bx, bz, stem, shoot] = bankColonies[i]
    tuft(bx, bz, pick(1.05, 1.85), stem, shoot)
  }

  return mesh.geometry()
}
