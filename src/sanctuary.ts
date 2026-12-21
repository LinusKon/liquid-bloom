import { CatmullRomCurve3, DoubleSide, ShaderMaterial, Vector3, type BufferGeometry } from 'three'
import { Sculpture, TAU, type Point } from './sculpt'
import { hash, type Sanctuary } from './space'
import ink from './glsl/ink.glsl?raw'
import light from './glsl/light.glsl?raw'
import glass from './glsl/sanctuary.frag.glsl?raw'

const { cos, exp, floor, max, min, PI, sin, sqrt } = Math
const material = {crystal:13, ribbon:14, amber:15}
const bell = (x: number) => exp(-x*x)
const phaseOf = (key: number) => (key & 65535)*TAU/65536

// Each route starts in the mesh with the flower's landing. The first ring
// is collapsed to its centre; vertex 1 belongs to the first full triangle.
// The continuing rings turn down over the lip and become the supporting stem.
function landing(batch: Sculpture, kind: Sanctuary, phase: number, x: number, y: number, z: number, r: number) {
  const cut=kind==='crystal', reef=kind==='amber'
  batch.patch(16,cut ? 24 : 32,[material[kind],phase,.5+.31*sin(phase),0],(u,v) => {
    const a=-TAU*v, t=max(0,(u-.375)*1.6)
    const petal=sin(5*a+phase)+.45*cos(8*a+.4*phase)
    let radius=min(1,u/.375), h=y
    if (cut) {
      radius*=1-.14*t-.055*min(1,t*10)
      h-=(y-2.53)*t
    } else {
      const rim=bell((u-.38)*13)
      radius*=(1+.045*petal)*(1-(reef ? .61 : .4)*sin(PI*t)**2-.15*t)
      h+=rim*(.064+.043*petal)-(y-2.5)*t
    }
    const angle=a+.24*sin(phase)
    // Straight lines between the six corners even on the subdivided cap.
    const scale=cut ? .8660254/cos((v*6-floor(v*6)-.5)*PI/3) : 1
    return [x+radius*r*scale*cos(angle),h,z+radius*r*scale*sin(angle)*(cut ? 1 : .9)]
  },true)
}

// A terminated prism, with an oblique crown and an individually turned cut.
// Keep the six planes planar even on large, brush-resolution stones.
function prism(batch: Sculpture, base: Point, tip: Point, r: number, phase: number, hue: number) {
  const axis=new Vector3(tip[0]-base[0],tip[1]-base[1],tip[2]-base[2])
  const length=axis.length()
  axis.divideScalar(length)
  const across=new Vector3(axis.y,-axis.x,0).normalize()
  const deep=new Vector3().crossVectors(axis,across)
  const rows=length>9 ? 24 : length>4 ? 12 : 8
  const sides=r>1.2 ? 24 : r>.54 ? 12 : 6
  // A nonzero tag distinguishes the crystal from its solid landing. Carry
  // its actual radius so a little shard transmits more than a buttress.
  batch.patch(rows,sides,[13,phase,hue,1+r],(u,v) => {
    const sector=6*v, i=floor(sector), f=sector-i
    const a=phase+TAU*i/6, b=a+TAU/6
    const taper=min(1,4*u,4*(1-u))
    const x=r*taper*((1-f)*cos(a)+f*cos(b)), z=r*taper*((1-f)*sin(a)+f*sin(b))
    const d=length*u+(.47*x-.19*z)*u
    return [base[0]+d*axis.x+x*across.x+z*deep.x,base[1]+d*axis.y+x*across.y+z*deep.y,
      base[2]+d*axis.z+z*deep.z]
  },true)
}

function cluster(batch: Sculpture, x: number, y: number, z: number, size: number, phase: number) {
  for (let i=0;i<8;i++) {
    const a=phase+i*2.4, spread=sqrt(i/7)
    const dx=size*spread*cos(a), dz=size*spread*sin(a)
    const h=size*(.95-.51*spread+.14*cos(3*a))
    prism(batch,[x+.13*dx,y-.21*size,z+.13*dz],[x+.34*dx,y+h,z+.32*dz],
      size*(.128-.065*spread),a,.5+.48*sin(2*a))
  }
}

function cove(batch: Sculpture, phase: number) {
  // Climb the fractured right buttress towards the hanging keystone.
  landing(batch,'crystal',phase,3.65,8.15,-4.9,2.02)
  landing(batch,'crystal',phase+2,4.92,7.08,-2.13,1.68)
  landing(batch,'crystal',phase+4,5.38,6.04,.83,1.75)
  landing(batch,'crystal',phase+1,5.25,4.92,3.74,1.74)
  landing(batch,'crystal',phase+3,4.27,3.86,6.53,1.81)

  // Interlocking blades rather than a solid wall. The inner pair meets
  // above the opening; the other tips comb outwards into the skyline.
  for (const side of [-1,1]) {
    const p=phase+side*1.73, s=sin(p), c=cos(p)
    const blade=(x: number,z: number,tx: number,ty: number,tz: number,r: number,hue: number) =>
      prism(batch,[side*x,1.15,z],[side*tx,ty,tz],r,p+x,hue)
    blade(8.31,-9.4,-1.5,14.4+side*.65+.63*s,-8.98,1.75,.12)
    blade(8.76,-8.7,5.4+s,17.9+1.45*c,-9.3,2.22,.78)
    blade(8.13,-7,11.6+.89*c,12.72+1.8*s,-7.9,1.6,.35)
    blade(10.15,-2.7,8.7+.74*s,13.4+2*c,-3.7,1.84,.08)
    blade(9.12,-1.5,12.37,8.6+1.7*s,.19,1.27,.95)
    blade(9.32,2.92,8.2+.45*c,9.2+s,2.4,1.11,.6)
    for (let k=0;k<4;k++) {
      const dx=2.01+k*1.1, a=p+2.32*k
      const y=12.05-k*.94+.46*sin(a)
      prism(batch,[side*dx,y+.9,-8.85],[side*(dx-.81),y-1.94-.67*cos(a),-7.84],.34+.14*cos(a),a,.29)
    }
    cluster(batch,side*8.85,3,5.23,5.14,p)
    cluster(batch,side*5.71,3,-9.23,5.41,p+1)
  }
  // The pivot is a two-ended, suspended cut. A shaft of daylight remains
  // visible underneath it even from the approach on the opposite bank.
  prism(batch,[-.53,14.32,-8.14],[.27,6.67,-6.68],1.52,phase,.68)
  prism(batch,[.29,6.37,-6.63],[.42,5.58,-6.52],.24,phase+.3,.12)
  prism(batch,[-6.85,1.12,-2.6],[-2.44,11.74+sin(phase),-3.4],1.56,phase+.64,.88)
  prism(batch,[-6.25,1.72,-1.8],[-8.4,14.5+cos(phase),-.1],1.64,phase+1.84,.17)
  cluster(batch,-5.17,3,.53,6.7,phase)
  cluster(batch,-5.74,3,6.74,3.62,phase+3)
  cluster(batch,-3.31,3,-5.52,3.03,phase+1)
  cluster(batch,7.45,3,-1.76,4.71,phase+4)
}

// Solid, pleated ribbons. Transport a broad cross-section perpendicular to
// the path in elevation, then turn it out of plane as the silk falls.
function silk(batch: Sculpture, points: Point[], width: number, phase: number, gold: number,
  rows: number, sides: number, arch=false) {
  const curve=new CatmullRomCurve3(points.map(p=>new Vector3(...p))).getPoints(rows)
  let nx=0, ny=0, span=0, turn=0, dip=0
  batch.patch(rows,sides,[14,phase,gold,arch ? 2 : 1],(u,v) => {
    const k=Math.round(rows*u), center=curve[k]
    if (v===0) {
      const a=curve[max(0,k-1)], b=curve[min(rows,k+1)]
      const d=Math.hypot(b.x-a.x,b.y-a.y)
      nx=(a.y-b.y)/d; ny=(b.x-a.x)/d
      span=width*min(1,k,rows-k)*(.89+.16*sin(9*u+phase)+.4*bell((u-.96)*7))
      const twist=.72*sin(7*u+phase)+.25*cos(13*u+phase)
      turn=cos(twist); dip=sin(twist)
    }
    const a=v*TAU, s=cos(a)
    const pleat=.113*sin(8*s+3*u+phase)+.044*cos(16*s-4*u)
    const thick=pleat+sin(a)*(.145+.036*cos(11*s+phase))
    const edge=span*(s*turn-thick*dip)
    return [center.x+nx*edge,center.y+ny*edge,center.z+span*(s*dip+thick*turn)]
  },true)
  return curve
}

function falls(batch: Sculpture, phase: number) {
  landing(batch,'ribbon',phase,-4.21,7.54,-3.58,1.96)
  // Rolled lip of the bowl doubles as a continuous approach. It comes out
  // of the bed at the near end and curls down inside the prize landing.
  batch.patch(48,28,[14,phase+.4,.47,3],(u,v) => {
    const a=TAU*v, x=sin(a), c=cos(a)
    const rise=min(1,u/.88)
    const w=1.58+.24*cos(8*u)+.13*sin(15*u+phase)
    const h=2.81+3.66*rise+.12*sin(TAU*rise)-.65*max(0,10*u-9)
    const lip=.11*x*x+.037*sin(6*x+5*u)*x
    return [-5.51-1.04*sin(u*4.3)+x*w,h+lip-.49*(1-c),8.57-11.85*u]
  },true)
  const s=sin(phase), c=cos(phase)
  const saddle=silk(batch,[[-9,1.23,-5],[-8.4,10.54,-6.2],[-6.4,15.5+s,-8.2],[-3,14.93,-9.3],
    [1.26,11.62+.54*c,-8.1],[6.8,12.18,-7],[8.42,7,-6],[7.23,1.31,-5]],1.63,phase,.24,64,36,true)
  silk(batch,[[-9.56,1.6,-9.3],[-10.41,12.12,-8.4],[-7.21,16.6+s,-8.9],[-2.51,16.79,-9.7],
    [2,14.62+c,-9.6],[6.83,17.1,-8.9],[9.44,11.51,-8.2],[9.02,1.21,-7.22]],.75,phase+2,.94,54,18,true)
  // Two falls curl out of the high saddle at different depths. Keep a
  // broad gap behind the sunward fall and a dry passage down the middle.
  silk(batch,[[-4.7,15.28,-8.43],[-4.19,12.82,-7.97],[-5.28,9.15,-7.56],
    [-3.67,6.12,-7.28],[-4.6,3.84,-7.16],[-6.21,1.21,-6.73]],1.85,phase+.71,.59,36,32)
  silk(batch,[[4.57,12.21,-7.39],[4.84,10.35,-4.64],[4.39,7.69,-2.9],
    [5.84,4.8,-1.26],[4.81,3.5,.23],[4.23,1.41,1.54]],1.88,phase+1.74,.13,42,36)
  silk(batch,[[6.54,12.21,-6.8],[7.78,8.6,-4.1],[7.77,5.78,-.38],
    [6.03,4.67,2.16],[6.64,1.08,4.26]],1.01,phase-1.53,.91,34,24)
  silk(batch,[[-8.24,13.4,-6.2],[-10.02,11.8,-4.63],[-10.12,6.18,-1.72],
    [-8.87,4.34,1.76],[-9.56,1.12,4.41]],1.44,phase+4.1,.39,34,26)
  // Strands gather under the sag and pinch off into heavy, pendulous beads.
  for (let k=0;k<15;k++) {
    const a=phase+2.4*k, {x,y:top,z}=saddle[29+k]
    const low=9.76-2.82*bell((x-.87)*.63)+.95*cos(a)
    const r=.065+.064*(.5+.5*sin(a))
    batch.patch(16,8,[14,a,.87,1],(u,v) => {
      const radius=r*(.41+1.83*bell(u*6)+1.13*bell((1-u)*8))*min(1,16*(1-u))
      return [x+.14*u*sin(a+4*u)+radius*cos(TAU*v),top+(low-top)*u,z+.19*u+radius*sin(TAU*v)]
    },true)
  }
  for (const [x,y,z,r] of [[4.8,3.52,4.84,2.32],[5.15,4.34,1.95,2.93],[7.96,5.15,-1.61,2.46],
    [7.23,4.1,-6.42,3.14],[-8.56,3.8,-.44,2.47],[-8.26,4.85,-4.21,2.45]]) {
    landing(batch,'ribbon',phase+x+z,x,y,z,r)
  }
}

// A logarithmic ammonite. The plane of the growing mouth rotates towards
// the viewer over the last chamber, then its wall rolls back inside itself.
function shell(batch: Sculpture, phase: number) {
  const offset=.042*sin(phase)
  batch.patch(160,36,[15,phase,.82,1],(u,v) => {
    const t=min(1,u/.875), inner=max(0,(u-.875)*8)
    const a=-.77+offset+(1-t)*TAU*2.18, b=v*TAU
    const c=cos(a), s=sin(a), along=sin(b)
    const size=8.19*exp((t-1)*2.81), face=t**18
    const rib=TAU*28*u+.85*cos(b+.64)+.13*sin(3*b+phase)
    const flare=1+.068*cos(rib)+.034*cos(2*rib)+.18*bell((u-.875)*46)
    const aperture=1-.24*min(1,inner*5)-.76*inner**3
    const radius=size*.432*flare*aperture*min(1,32*t)
    const radial=size+cos(b)*radius, forward=radius*along
    const bend=face*1.43, depth=sin(bend)*forward
    return [2.24+c*radial-s*depth,10.39+s*radial+c*depth,
      -7.93+4.94*face+forward*cos(bend)-3.71*inner]
  },true)
}

// Thick-walled honey coral, each trumpet grown from the bed into a cupped
// hexagonal mouth. The rear of a cup stays closed under oblique views.
function polyp(batch: Sculpture, x: number, y: number, z: number, h: number, w: number,
  lean: number, phase: number, fine: boolean) {
  batch.patch(fine ? 16 : 12,fine ? 12 : 6,[15,phase,.29+.18*sin(phase),2],(u,v) => {
    const t=min(1,u/.625), lip=max(0,(u-.625)/.375)
    const a=TAU*v+.17*sin(phase)+.58*(1-t), face=t*t
    const width=w*(.52+.48*t**3+.24*(1-t)**5+.08*sin(7*t+phase)*(1-t))
    const rim=width*(1-.27*min(1,lip*3)-.73*lip**3)
    const hex=.8660254/cos((v*6-floor(v*6)-.5)*PI/3)
    const lobe=sin(a)*rim*hex
    return [x+lean*face+rim*hex*cos(a),y+h*t-lobe*face*.72-.57*w*lip,
      z+.83*w*face+lobe*(1-.3*face)-.69*w*lip]
  },true)
}

function reef(batch: Sculpture, phase: number) {
  landing(batch,'amber',phase,-3.69,7.54,-3.53,1.93)
  landing(batch,'amber',phase+2,-5.43,6.33,-1.08,1.83)
  landing(batch,'amber',phase-1,-5.65,5.22,1.82,1.82)
  landing(batch,'amber',phase+4,-5.31,4.11,4.76,1.88)
  shell(batch,phase)
  // A fan of open cells tilts into the light behind the steps, tapering
  // out into smaller, swept-back colonies along both sides of the approach.
  for (let k=0;k<15;k++) {
    const row=floor(k/5), col=k%5, p=phase+2.4*k
    const x=-10.18+1.61*col+.73*(row%2)
    const h=8.45+1.98*sin(col*.91+.3)-row*1.74+.39*cos(p)
    polyp(batch,x,2.38,-10.4+row*1.54,h,.88+.12*sin(p),.43*(col-2),p,true)
  }
  for (const [x,z,h] of [[-9.36,-1.54,6.76],[-8.86,4,3.74],[9.91,2.4,4.23],[5.31,4.91,2.95],[3.48,-6.28,3.81]]) {
    for (let k=0;k<7;k++) {
      const a=phase+x+2.4*k, reach=.28*h*sqrt(k/6)
      polyp(batch,x+reach*cos(a),2.56,z+reach*sin(a),h*(1-.076*k),.117*h,.48*reach*cos(a),a,false)
    }
  }
}

export function sanctuary(kind: Sanctuary, seed: number, i: number, j: number): {geometry: BufferGeometry; perch: number} {
  const batch=new Sculpture(), phase=phaseOf(hash(seed,i,j))
  if (kind==='crystal') cove(batch,phase)
  else if (kind==='ribbon') falls(batch,phase)
  else reef(batch,phase)
  return {geometry:batch.geometry(),perch:1}
}

export function outcrop(kind: Sanctuary, key: number, x: number, y: number, z: number): BufferGeometry {
  const batch=new Sculpture(), phase=phaseOf(key)
  if (kind==='crystal') cluster(batch,x,y,z,4.37,phase)
  else if (kind==='ribbon') {
    for (let k=0;k<3;k++) {
      const a=phase+2.4*k, h=3.74+.56*cos(a)-.68*k
      const d=z-.69+.67*k, dx=.28*sin(a)
      silk(batch,[[x-.99,y-.83,d],[x-.92+dx,y+h*.75,d+.12],[x+dx,y+h,d],
        [x+.96,y+h*.65,d-.14],[x+.84,y-.74,d]],.39,a,.5+.43*cos(a),20,14,true)
    }
  } else {
    for (let k=0;k<9;k++) {
      const a=phase+2.4*k, reach=.99*sqrt(k/8)
      polyp(batch,x+.84*reach*cos(a),y-.73,z+reach*sin(a),4.72-.34*k+.48*cos(a),
        .51-.023*k,.52*reach*cos(a),a,false)
    }
  }
  return batch.geometry()
}

export function sanctuaryMaterial(base: ShaderMaterial): ShaderMaterial {
  return new ShaderMaterial({
    uniforms:base.uniforms, side:DoubleSide, vertexShader:base.vertexShader, fragmentShader:ink+light+glass,
  })
}
