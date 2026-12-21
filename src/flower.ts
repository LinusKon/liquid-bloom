import { Sculpture, TAU, type Ink, type Point } from './sculpt'

const { sin, cos, PI, max, pow, abs } = Math

export const heart: Point = [5.21, 5.21, -2.66]
const stem = [6.2, -1.35] as const
export const roots: Point[] = [[1.48,.01,1.8], [4.49,.02,2.72], [7.6,.02,.94], [7.43,.01,-4.3]]
export const FALL_Z = -3.12
export const pendants: Point[] = []

// Keep the original faces in order: a planting can be pinned to any of them.
// The return skins are sewn on last. They share the same motion coordinates
// right up to the seam, and thin to zero at the four edges of each blade.
export class Corolla extends Sculpture {
  private vertexCount=0
  private readonly backs: (()=>void)[] = []
  private readonly seams: number[] = []

  override patch(rows: number, cols: number, ink: Ink, point: (u: number,v: number)=>Point, closed=false) {
    super.patch(rows,cols,ink,point,closed)
    this.vertexCount+=(rows+1)*(cols+1)
  }

  lamina(rows: number, cols: number, ink: Ink, depth: number, point: (u: number,v: number)=>Point) {
    if (!depth) return this.patch(rows,cols,ink,point)
    const start=this.vertexCount, skin: Point[] = []
    this.patch(rows,cols,ink,(u,v)=>{
      const p=point(u,v)
      skin.push(p)
      return p
    })
    this.backs.push(()=>this.patch(rows,cols,ink,(u,v)=>{
      const stride=cols+1, k=Math.round(u*rows)*stride+Math.round(v*cols)
      const p=skin[k]
      if (u===0 || u===1 || v===0 || v===1) {
        this.seams.push(start+k,this.vertexCount+k)
        return p
      }
      // A local normal, not a fixed vertical offset: the return must also
      // follow the recurved tip of a lily and the tilted wings of an orchid.
      const a=skin[k-stride], b=skin[k+stride], c=skin[k-1], d=skin[k+1]
      const x=b[0]-a[0], y=b[1]-a[1], z=b[2]-a[2]
      const i=d[0]-c[0], j=d[1]-c[1], l=d[2]-c[2]
      const nx=y*l-z*j, ny=z*i-x*l, nz=x*j-y*i
      const f=2*v-1, belly=16*u*(1-u)*v*(1-v)
      const vein=.65+.35/(1+52*f*f)
      const h=depth*vein*Math.sqrt(belly)/max(1e-9,Math.hypot(nx,ny,nz))
      return [p[0]-h*nx,p[1]-h*ny,p[2]-h*nz]
    }))
  }

  override geometry() {
    for (const back of this.backs) back()
    this.backs.length=0
    const mesh=super.geometry()
    // Contact and resonance move vertices along their normals. Matching
    // positions alone would let the two lips unzip under a finger.
    const n=mesh.getAttribute('normal')
    for (let i=0;i<this.seams.length;i+=2) {
      const j=this.seams[i]
      n.setXYZ(this.seams[i+1],n.getX(j),n.getY(j),n.getZ(j))
    }
    this.seams.length=0
    return mesh
  }
}

// The stretched left petal and the upper ends of the pour share this edge.
function hem(x: number): Point {
  return [x, 4.26 + .38*cos(x*1.43+.54) + .12*sin(3.25*x) + .037*x, FALL_Z + .27*sin(1.21*x) + .14*x]
}

// Bell of the blossom. Each lobe has its own twist and a separate path from the
// central cup to the upturned outer edge. The same sector drives it and its root.
function openFlower(b: Corolla, at: Point, scale: number, angle: number, seed: number) {
  const [cx, cy, cz] = at
  const big = scale === 1
  const count = big ? 9 : 6
  const yaw = cos(angle), side = sin(angle)
  const local = (x: number, y: number, z: number): Point => [
    cx + scale * (yaw * x + side * z), cy + scale * y, cz + scale * (yaw * z - side * x),
  ]
  for (let j = 0; j < count + (big ? 6 : 3); j++) {
    const inside = j >= count
    const a = TAU * ((inside ? (j - count + .62) / (big ? 6 : 3) : j / count) + .026) + .093 * sin(j * 4.67)
    const id = j * 3.92 + seed
    const length = (inside ? 2.18 : 4.53) * (1 + .18 * sin(id)) * (sin(a) < -.44 ? .64 : 1.)
    const width = (inside ? 1.12 : 1.98) * (1.03 + .14 * cos(j * 2.5))
    const sector = Math.min(3, Math.floor(2.05 + 1.9 * cos(a)))
    b.lamina(big ? 46 : 15, big ? 38 : 10, [1,id,scale,sector], width*.057*scale, (u,v) => {
      const f = 2 * v - 1, w = max(0,sin(PI * (.022 + .978 * u)))
      const ridge = .68 * sin(f * 8.2 + u * 3.5 + id) + .28 * sin(f * 14.3 - u * 4.5 - id) + .13 * cos(f * 28. + u * 4. + id)
      const curl = sin(a + 1.9) * .38 * u + .16 * sin(PI * u) + .15 * sin(id) * f * u
      const theta = a + curl
      const s = sin(theta), c = cos(theta)
      const breadth = width * (f + .037 * ridge) * pow(w, inside ? .68 : .57) * (.41 + 1.05 * u)
      const dist = length * pow(u,.92) + .12 + .16 * ridge * u * w
      const fold = width * pow(w,.72) * (.34 * f * f + .091 * ridge + .48 * f * sin(u * 3.47 + id))
      const depth = (inside ? .21 : -.1) + u * (inside ? 2.25 : .88) + .55 * sin(PI * u) - .36 * sin(TAU * u)
        + .63 * u * sin(id + .3) + fold + .23 * dist * sin(a)
      const droop = .46 * u * u - .135 * abs(breadth) * sin(id)
      const x = dist*c - breadth*s
      const lift = big ? max(0,-x-1.1)*1.02 : 0
      return local(x,dist*s + breadth*c - droop + lift,depth)
    })
  }
  b.bead(local(0,0,.45), .58*scale, .53*scale, [3,seed,1.,0])
  // Fine pollen filaments and heavier hanging drops are distinct silhouettes.
  for (let j = 0; j < (big ? 41 : 7); j++) {
    const a = j * 2.39996
    const r = .35 + .82 * (.5 + .5 * sin(j * 13.82))
    const p = local(r*cos(a),r*sin(a),1.28 + .44 * sin(5.1 * j))
    const w = scale * (.03 + .024 * (1 + sin(j * 4.35)))
    b.strand([local(.18*cos(a), .18*sin(a), .29),local(.56 * r * cos(a), .75 * r * sin(a), 1.1),p],
      [.034*scale,.017*scale,.012*scale],[3,j,1,0],big ? 12 : 6,5)
    b.bead(p,w,w*1.43,[3,j,1.1,0],.16)
  }
  if (!big) return
  for (let i = 0; i < 9; i++) {
    const x = -.53 - .185 * i
    const y = -1.33 - .82 * sin(i * .68) - .26 * cos(i * 2.1)
    const z = .96 + .35 * sin(i * 3.6)
    const r = .052 + .06 * (1 + cos(i * 2.83))
    const tip = local(x,y,z)
    pendants[i] = tip
    b.strand([local(.1,0,.36),local(x*.72, -.28,z),local(x,-.71,z+.12),tip],
      [.052,.032,.019,.016,.032],[3,i,.96,0])
    b.bead(tip,r,1.6*r,[3,i,1.24,0],.53)
  }
}

export function blossom() {
  const b = new Corolla()
  const [sx, sz] = stem
  const base: Point = [sx,-.26,sz]
  const shoulder: Point = [6.3,2.82,-2.85]
  // Tuck the stem into the cup. A flared open end crosses the moving petals
  // and shows as a dark wedge when sprinting past the flower from the side.
  b.strand([base,[6.53,.88,-1.86],shoulder,[5.64,3.78,-3.28],heart],
    [1.03,.53,.59,.45,.29],[2,.25,1,0],58,38)
  for (let k = 0; k < 17; k++) {
    const a = k * TAU / 17, x = cos(a), z = sin(a)
    const p: Point = [sx + 1.71*x,.04,sz + 1.62*z]
    const r = .066 + .05 * cos(k*2.2)
    b.strand([p,[sx+.77*x,.46,sz+.7*z],[6.53+.55*x,1.43,-2.08+.56*z],
      [6.3+.46*x,2.82,-2.85+.46*z],[5.61+.37*x,3.72,-3.2+.38*z],heart],
      [.006,r*1.21,r,.62*r,.75*r,.02],[k%4===1 ? 3 : 2, k*.17,.79,0],40,7)
  }
  for (let i = 0; i < roots.length; i++) {
    const goal = roots[i]
    for (let j = -3; j <= 3; j++) {
      const n = j + 3 + i * 9
      const x = goal[0] + j * .25 - .27 * sin(j * 4.5)
      const z = goal[2] - .28 * j + .37 * cos(j * 4.7)
      const spread = j * .11
      const start: Point = [sx+.54*sin(n),1.2+.36*cos(j*2.93),sz-.52+.51*cos(n)]
      const h = .2 + .095 * (1 + cos(n * 3.39))
      const end: Point = [x,-.025,z]
      const mid: Point = [sx + .42*(x-sx) + spread,.074 + .042 * cos(n),sz + .46*(z-sz)]
      const r = .035 + .056 * (1 - abs(j)/3)
      b.strand([start,[sx+(x-sx)*.18+spread,h,sz+(z-sz)*.22],mid,
        [x*.77+mid[0]*.23,.047,z*.78+mid[2]*.22+spread],end],
        [r*.41,r,r*.81,r*.44,.002],[j%3===0 ? 3 : 2, n,1.,i],30,8)
      b.strand([mid,[mid[0]-.32,.06,mid[2]+.55],[x+.38*sin(n),-.047,z+.62*cos(n+.2)]],
        [r*.6,r*.29,.002],[3,n,.81,i],14,5)
    }
  }
  openFlower(b,heart,1,-.43,.632)
  b.patch(72,96,[1,11.28,1.01,0],(u,v) => {
    const [x,y,z] = hem(.14+4.9*(v-.5))
    const arch = sin(u*PI)
    const roll = sin(8*v+1.4*u)+.14*sin(23*v+2.6*u)
    const bow = arch*(1.31+roll*.49)
    return [heart[0]*(1-u)+x*u-.24*arch,heart[1]*(1-u)+y*u+bow,
      heart[2]*(1-u)+z*u+arch*(1.31+1.69*(.5-v)+.23*roll)]
  })
  // A fluted stigma projects beyond the ring of fine anthers. Lobes curl
  // back into a darker nectar well; the pollen is concentrated on the lips.
  const axis = (r: number, a: number, h: number): Point => [
    heart[0]+.909*r*cos(a)-.417*h, heart[1]+r*sin(a)+.16*h,
    heart[2]+.417*r*cos(a)+.909*h,
  ]
  b.patch(22,36,[3,.632,1.18,0],(u,v)=>{
    const a=TAU*v+.81*u
    const r=(.078+.156*(1-u)**5+.154*sin(PI*u**6))*(1+.18*cos(6*a-u*4))*(1-u**19)
    return axis(r,a,.69+1.33*u-.19*u**12)
  },true)
  for (let i=0;i<30;i++) {
    const a=i*TAU/30
    const w=.026+.011*sin(i*3.8)
    b.bead(axis(.206+.036*cos(6*a-3.6),a,1.835+.023*sin(i*4)),w,1.3*w,[3,i,1.1,0])
  }
  return b.geometry()
}

export function buds() {
  const b = new Corolla()
  for (const [x,z,scale,angle] of [[6.55,3.88,.17,-1.12],[6.13,4.2,.082,-.73],[-5.24,1.62,.12,.41],
    [-5.85,-2.25,.25,1.4],[6.52,-6.6,.42,2.4],[-3.06,10.1,.16,2.3]]) {
    const center: Point = [x,4.94*scale,z]
    b.strand([[x+.28,-.1,z+.13],[x-.16,scale*2.31,z-.1],center],[.19,.052,.12],[2,x,scale,0],12,8)
    openFlower(b,center,scale,angle,1.635+z)
  }
  return b.geometry()
}

export function threads() {
  const b = new Sculpture()
  // Unlike a wall of alpha-blended quads, each thread has a cross section and
  // turns forward on the floor. Wide outer folds merge with the petal lip.
  const count = 65
  // A round, uneven meniscus hides the cross sections at the edge. The
  // fine filaments start inside it, so the opening reads from either side.
  b.patch(124,22,[6,.27,1,0],(u,v) => {
    const [x,y,z] = hem(.14+5.08*(u-.5))
    const a = v*TAU
    const roll = .136+.045*cos(12.6*x)+.036*sin(7.2*x)
    const r = roll*pow(max(0,sin(PI*u)),.29)
    return [x,y+r*cos(a)*1.14,z+r*sin(a)]
  },true)
  for (let i = 0; i < count; i++) {
    const x = (i / (count - 1) - .5) * 4.6 + .14
    const t = i * 2.39996
    const side = abs(x) * .43
    const width = (.016 + .032 * (.5+.5*sin(i*2.6)) + .065*side*side) * (i%5===1 ? 1.45 : .89)
    const [,height,depth] = hem(x)
    b.patch(50, 7, [4,i,x,width], (u, v) => {
      const angle = TAU * v + .56*sin(u*6.+t)
      const foot = max(0,(u-.67)/.33)
      const top = pow(1-u,8)
      const r = width*(1+.29*sin(4*u+t)+1.37*foot)*(1-.72*foot*foot)*(1-top*.95)
        + .064*sin(top*PI)
      const dx = (.05*sin(x*3.1+u*5.8) + .034*sin(i+u*8.2))*(1-top)
      const y = height*pow(1-u,1.87) + .029*top - .197*foot*foot + foot*r*sin(angle)
      const z = depth + (1-top)*.123*cos(t) + (1.29+1.33*(.5+.5*cos(x*3.63)))*foot*foot + (1-foot)*r*sin(angle)
      return [x+dx+cos(angle)*r+foot*foot*(.31*sin(x*3.12)+.29*x),y,z]
    },true)
  }
  return b.geometry()
}
