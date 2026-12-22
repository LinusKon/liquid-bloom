import { DoubleSide, ShaderMaterial, type BufferGeometry } from 'three'
import { Sculpture, TAU, type Ink, type Point } from './sculpt'
import { hash, type Haven } from './space'
import ink from './glsl/ink.glsl?raw'
import light from './glsl/light.glsl?raw'
import glaze from './glsl/afterglow.frag.glsl?raw'

const { cos, exp, max, min, PI, sin, sqrt } = Math
const peak = (x: number) => exp(-x*x)

// The sign separates the pliant parts from the ones that bear weight.
// Ink 26 has a rigid flight path in the shared colour and shadow vertex pass.
function mote(batch: Sculpture, x: number, y: number, z: number, r: number, phase: number, seed: boolean) {
  batch.patch(6,8,[-26,phase,seed ? 1 : 0,y],(u,v) => {
    const h=cos(PI*u), w=r*sin(PI*u)*(1-.37*h)
    return [x+w*cos(TAU*v),y+r*h*(seed ? 1.22 : 2.13),z+w*sin(TAU*v)]
  },true)
}

// A folded blade, tapering to a point at both ends. The droop along the
// midrib is independent of the twist from one edge to the other.
function blade(batch: Sculpture, at: Point, a: number, reach: number, rise: number, width: number,
  phase: number, night: boolean) {
  const c=cos(a), s=sin(a)
  batch.patch(10,6,[-23,phase,.5+.49*sin(phase),night ? 1 : 0],(u,v) => {
    const side=2*v-1, swell=sin(PI*u)
    const cross=width*swell*(side+.22*sin(4*u+phase))
    const curve=reach*u-.12*width*side*side*swell
    const fold=width*swell*(.58+.28*side*side+side*.41*sin(5*u+phase))
    return [at[0]+c*curve-s*cross,at[1]+rise*u+fold,at[2]+s*curve+c*cross]
  })
}

// Walkable, cupped leaves. The top starts on the axis (vertex 1 is the
// centre of the first non-degenerate triangle), turns, and closes underneath.
function pad(batch: Sculpture, at: Point, r: number, slope: number, phase: number, night: boolean) {
  batch.patch(16,32,[23,phase,2,night ? 1 : 0],(u,v) => {
    const a=-TAU*v, t=min(1,2*u), back=max(0,2*u-1)
    const w=r*t*(1-back*back)*(1+.08*cos(3*a+phase)+.032*sin(7*a))
    const x=w*cos(a), z=w*sin(a)*(night ? 1.22 : .94)
    const cup=.13*t*t*(1-back)*(.74+.26*cos(4*a+phase))
    return [at[0]+x,at[1]-slope*z+cup-.59*back,at[2]+z]
  },true)
}

function bough(batch: Sculpture, path: Point[], r: number, phase: number, night: boolean) {
  const rows=path.length*5
  batch.strand(path,[1.42*r,.9*r,.71*r,.36*r,.094*r],[20,phase,.5+.45*cos(phase),night ? 1 : 0],
    rows,r>.65 ? 14 : 8)
}

// The skirt is open: from below one sees the inner folds and a long
// suspended anther. The near lip tips upwards to show the same cavity on entry.
function rainbell(batch: Sculpture, at: Point, size: number, phase: number) {
  const [x,y,z]=at, dx=.19*size*cos(phase), dz=.25*size
  const large=size>1.12, h=size*(2.47+.22*sin(phase))
  batch.patch(large ? 18 : 12,large ? 36 : 24,[-21,phase,.5+.46*sin(phase),0],(u,v) => {
    const a=TAU*v+.22*sin(4*u+phase), flute=cos(6*TAU*v)
    const bell=.66*sqrt(max(0,1-(1-u)**7))+.26*u**3+.17*peak((u-.92)*10)
    const w=size*bell*(1+.093*flute+.047*sin(3*a+phase))
    const skirt=size*u**3*(.17*flute+.32*sin(a))
    return [x+dx*u*u+w*cos(a),y-h*u+skirt,z+dz*u*u+w*sin(a)]
  },true)
  // A gold thread swells at the point of release. Secondary filaments stop
  // at different levels so their descending drops never form a picket fence.
  const count=large ? 3 : 1
  for (let k=0;k<count;k++) {
    const a=phase+k*2.4, side=k ? .47 : 0
    const end=h+size*(k ? .17+.23*sin(a) : .59)
    const px=dx+size*side*cos(a), pz=dz+size*side*sin(a)
    batch.patch(14,8,[-22,a,k ? .45 : 1,0],(u,v) => {
      const w=size*(k ? .025 : .041)*(1+2.63*peak((u-.916)*17))*min(1,14*(1-u))
      return [x+px*u+w*cos(TAU*v),y-end*u,z+pz*u+w*sin(TAU*v)]
    },true)
    if (y-end>4.6 && (Math.abs(x+px)>2 || y-end>7.8)) {
      mote(batch,x+px,y-end-.81,z+pz,.038+.017*size,a,false)
    }
  }
  for (let k=0;k<3;k++) {
    const a=phase+TAU*k/3
    blade(batch,at,a,.96*size,-.84*size,.29*size,a,false)
  }
}

function rainwood(batch: Sculpture, phase: number) {
  pad(batch,[4.45,7.38,-4.65],1.83,0,phase,false)
  // The broad root emerges from the paint and rolls flat just inside the
  // crown. The whole way up is continuous, including the last step.
  batch.patch(56,24,[20,phase,.91,0],(u,v) => {
    const a=TAU*v, rise=min(1,u/.84), width=1.35+.39*cos(7*u)+.09*sin(14*u+phase)
    const x=4.45+1.46*sin(PI*u)-.56*sin(TAU*u)
    const y=2.81+4.48*rise+.09*sin(TAU*rise)
    return [x+width*sin(a),y-.87*(1-cos(a))+.074*sin(a*3)*sin(7*u),8.65-13.3*u]
  },true)
  bough(batch,[[5.6,1.2,-5.4],[4.27,4.3,-5.1],[4.4,6.6,-4.7],[5.55,6.91,-4.65]],1.22,phase,false)

  // Forks cross at different depths. Leave a shaft of sky between the two
  // crowns instead of hanging a continuous canopy across the sun.
  const s=sin(phase), c=cos(phase)
  const limb=(r: number, ...path: Point[])=>bough(batch,path,r,phase+path[0][0],false)
  limb(1.64,[-7.2,1.1,1.4],[-8.52,6.4,.17],[-7.15,11.5,-1.4],[-4.3,12.6+s,-2],[-1.47,11.2,-2.8])
  limb(1.16,[-9.8,1.3,-4.1],[-7.76,6.49,-1.3],[-8.6,10.4,1.2],[-6.81,14.7,1],[-4.53,14.22,.43])
  limb(1.87,[9.21,1.33,-6.4],[8.26,7.1,-8.6],[9.39,12.4,-8],[5.84,16.7+c,-8.1],[1.38,15.3,-8.7])
  limb(1.38,[-8.2,1.6,-9.2],[-9.64,8.3,-8.6],[-7.42,14.44,-10.7],[-3.34,17.79,-11.4],[3.7,16.32,-10.3],[6.83,13.86,-9.5])
  limb(1.19,[9.42,1.5,4.3],[9.8,7.25,1.68],[8.42,12.4,.1],[5.9,14.1,1],[3.72,12.32,1.41])
  limb(.76,[-8.31,6.1,.35],[-7,8,3.48],[-5.33,8.92,5.15],[-4.45,8.04,5.42])
  limb(.48,[-7.8,6.4,.41],[-6.68,7.96,-.78],[-5.1,8.18,-.57],[-4.1,7.39,-.49])
  limb(.66,[-9.1,8.41,-8.7],[-7.32,11.34,-7.7],[-5.64,10.46,-7.21])
  limb(.46,[-7.13,11.36,-1.58],[-6.52,12.93,-3],[-3.51,12.64,-3.77],[-2.26,13.4,-5.17])
  limb(.73,[8.4,7.4,-8.27],[7.87,11.43,-6.35],[6.34,12.6,-5.28],[5.22,12.3,-5.51])
  limb(.48,[8.31,8.6,-8.37],[6.42,9.63,-9.47],[3.72,9.12,-9.66])
  limb(.51,[9.8,7.26,1.69],[9.1,8.62,3.84],[8.07,7.55,5.66])
  limb(.46,[9.28,1.72,6.7],[8.23,5.1,7.9],[6.8,5.97,8.27],[6.04,5.37,7.91])
  limb(.51,[-6.35,2.07,7.3],[-5.47,4.7,7.21],[-4.34,5.15,8],[-3.67,4.94,8.41])
  for (const [x,y,z,r] of [
    [-1.47,11.2,-2.8,1.41],[-4.53,14.22,.43,1.08],[1.38,15.3,-8.7,1.94],[6.83,13.86,-9.5,1.27],
    [3.72,12.32,1.41,1.42],[-4.45,8.04,5.42,1.26],[-4.1,7.39,-.49,1.03],[-5.64,10.46,-7.21,1.54],
    [-2.26,13.4,-5.17,.81],[5.22,12.3,-5.51,.95],[3.72,9.12,-9.66,1.16],[8.07,7.55,5.66,1.14],
    [6.04,5.37,7.91,.63],[-3.67,4.94,8.41,.54],[-5.33,8.92,5.15,.77],[5.9,14.1,1,.92],
  ]) rainbell(batch,[x,y,z],r,phase+x+z)
  for (const [x,z] of [[-6.3,7.5],[-6.52,1.19],[9.1,5.2],[8.63,-5.6],[-7.27,-7.18]]) {
    for (let k=0;k<7;k++) {
      const a=phase+x+2.4*k
      blade(batch,[x,2.81,z],a,1.4+.72*cos(a),1.3+.97*sin(3*a),.5+.14*sin(a),a,false)
    }
  }
}

// Pearls sit just inside the water, not tangent to it. The water height
// identifies their basin, including the pairs caught in the same lip.
const pearlLayout = [
  [6.36,6.46,-5.58,2.77,1],[-8.13,7.4,-8.15,1.82,.04],[8.74,5.44,.3,1.44,.07],
  [5.96,4.18,4.11,1.19,.16],[4.69,4.18,4.83,.52,.93],[-8.84,5.23,2.91,1.09,.91],
  [4.44,3.51,7.91,.64,.97],[3.78,3.51,7.52,.24,.19],[-6.08,3.84,6.36,.36,.18],
  [4.31,4.42,-9.24,1.02,.89],[-8.56,4.12,6.67,.68,.11],[-7.46,4.12,6.85,.45,.66],
]

// A pool, the rounded water line and its fluted support are one closed
// section. The ledge height varies only a little, even on a large oyster.
function basin(batch: Sculpture, x: number, y: number, z: number, r: number, phase: number) {
  const broad=r>2.1
  const ink: Ink=[24,phase,4,0]
  const seats=pearlLayout.filter(seat=>seat[1]===y)
  batch.patch(broad ? 20 : 16,broad ? 50 : 40,ink,(u,v) => {
    const a=-TAU*v, top=min(1,u/.5), skirt=max(0,2*u-1)
    const flute=cos(10*a+.37*sin(3*a+phase))
    const lobes=.083*cos(3*a+phase)+.028*flute
    const depth=(y-2.38)*skirt
    const w=r*top*(1+lobes)*(.97+.046*peak((u-.5)*12)-.57*sin(2.36*skirt))
    const lip=peak((u-.494)*13)*(.19+.037*flute+.044*cos(4*a+phase))
    const px=x+w*cos(a), pz=z+.93*w*sin(a)
    // patch copies ink per point. Bake squared distance in pearl radii
    // so the contact shadow travels with the paint, even when sculpted.
    ink[2]=4
    if (u<=.5) for (const seat of seats) {
      ink[2]=min(ink[2],((px-seat[0])**2+(pz-seat[2])**2)/(seat[3]*seat[3]))
    }
    return [px,y+lip-depth,pz]
  },true)
}

// A fan grows up from the hinge behind its pearl. Flutes turn towards the
// rim; the outer layer rolls round the crest into a separate convex back.
function valve(batch: Sculpture, x: number, y: number, z: number, size: number, lean: number, phase: number) {
  batch.patch(size>7 ? 28 : 20,60,[24,phase,.75,1],(u,v) => {
    const a=(v-.5)*2.46, r=sin(PI*u), b=cos(PI*u)
    const rib=cos(12*TAU*v+.29*sin(4*a+phase))
    const h=size*r*(1-.24*a*a+.031*rib+.043*cos(4*a+phase))
    const across=.79*h*sin(a), rise=h*cos(a)
    const hollow=size*r*(.23*a*a-.21*(1-r)+.084*b*(1-(2*v-1)**8)+.037*rib)
    return [x+across+lean*rise,y+rise-lean*across,z-.42*rise+hollow]
  })
}

function spill(batch: Sculpture, x: number, y: number, z: number, r: number, a: number, phase: number) {
  batch.patch(18,16,[24,phase,.42,2],(u,v) => {
    const side=sin(TAU*v), bend=a+(.13*side+.04*sin(5*u))*(1+.72*u*u)
    const w=r*(1+.083*cos(3*bend+phase)+.13*sin(1.6*PI*u)-.19*peak(9*u))
    const film=w+.065*cos(TAU*v)+.064*sin(10*side+4*u+phase)
    return [x+film*cos(bend),y+.27-.31*peak(10*u)-(y-2.44)*u*u,z+.93*film*sin(bend)]
  },true)
}

function pearls(batch: Sculpture, phase: number) {
  // Low shell steps run up the left bank. Open water in each centre leaves
  // a wide aiming point when jumping the uneven lips in either direction.
  for (const [x,y,z,r] of [
    [-4.8,7.85,-4.25,1.97],[-5.84,6.84,-1.27,1.81],[-5.04,5.82,1.43,1.84],[-4.29,4.82,4.16,1.81],[-4.87,3.84,6.85,1.95],
    [6.46,6.46,-5.73,3.98],[8.63,5.44,-.82,3.14],[5.43,4.18,4.3,2.82],[4.15,3.51,7.82,1.69],
    [-8.42,7.4,-8.2,3.87],[-8.97,5.23,2.13,2.57],[-8.5,4.12,6.75,1.81],[4.32,4.42,-9.47,1.98],
  ]) basin(batch,x,y,z,r,phase+x+z)
  valve(batch,6.68,5.59,-7.24,11.59,-.28,phase)
  valve(batch,-8.84,6.26,-9.05,7.66,.43,phase+1)
  valve(batch,8.41,4.27,-.39,6.78,.51,phase+2)
  valve(batch,-9.12,4.13,1.77,4.65,-.38,phase+4)
  spill(batch,6.46,6.46,-5.73,3.98,2.45,phase+.73)
  spill(batch,6.46,6.46,-5.73,3.98,.96,phase+.73)
  spill(batch,-8.42,7.4,-8.2,3.87,.94,phase-16.62)
  spill(batch,5.43,4.18,4.3,2.82,2.03,phase+9.73)
  for (const [x,y,z,r,fire] of pearlLayout) {
    const steps=r>1.6 ? 24 : r>.85 ? 16 : 10
    batch.patch(steps,steps*2,[25,phase+x,fire,r],(u,v) => {
      const w=r*sin(PI*u)
      return [x+w*cos(TAU*v),y+r*(.89+cos(PI*u)),z+w*sin(TAU*v)]
    },true)
  }
}

// Ten pleats converge in a pointed silk husk. The ridges wind along with
// the fruit; their UVs remain fixed to the seams as the paint is pulled.
function lantern(batch: Sculpture, at: Point, r: number, phase: number) {
  const [x,y,z]=at, length=r*(2.54+.25*cos(phase)), tilt=.27*r*sin(phase)
  const large=r>1.2
  batch.patch(large ? 22 : 14,large ? 40 : 30,[27,phase,.5+.49*sin(2*phase),0],(u,v) => {
    const a=TAU*v, bend=a+.19*sin(4*u+phase)
    const seam=(.5+.5*cos(10*a))**2
    const profile=sin(PI*u)**.69*(1.27-.51*u-.34*u**3)
    const w=r*profile*(1-.175*seam+.058*cos(5*a+phase))
    return [x+tilt*u+w*cos(bend),y-length*u+.12*r*seam*sin(PI*u),z+w*sin(bend)+.21*r*u*u]
  },true)
  for (let k=0;k<5;k++) {
    const a=TAU*k/5+.19*sin(phase)
    blade(batch,at,a,r*1.13,-.8*r,.41*r,a+phase,true)
  }
  const count=large ? 6 : 3
  for (let k=0;k<count;k++) {
    const a=phase+2.4*k, d=r*(.41+.19*k)
    const mx=x+tilt+d*cos(a), low=Math.abs(mx)<2.4 ? 6.7 : 3.65
    mote(batch,mx,max(low,y-length-.67+1.23*sin(3*a)+.3*k),
      z+.21*r+d*sin(a),.036+.018*cos(2*a),a,true)
  }
}

function vale(batch: Sculpture, phase: number) {
  // The tip of the first leaf dips into the paint. The gap between the
  // leaves grows towards the last jump, where the path hooks back inwards.
  for (const [x,y,z,r,grade] of [
    [4.25,8.58,-4.36,1.87,0],[5.51,7.26,-.74,1.71,.12],[5.27,5.87,2.55,1.68,.23],[4.45,4.1,6.63,1.93,.52],
  ]) {
    pad(batch,[x,y,z],r,grade,phase+x,true)
    bough(batch,[[x+2.56,1.72,z-.93],[x+1.88,y-1.61,z+.26],[x,y-.32,z]],.52,phase+z,true)
  }
  // Each stem reels out past its fruit before turning down. Several forks
  // share the same root; one high fruit crosses the skyline above the pass.
  const hang=(r: number, ...path: Point[])=>{
    const end=path[path.length-1], a=phase+end[0]+end[2]
    bough(batch,path,.39*r,a,true)
    lantern(batch,end,r,a)
    const bend=path[path.length-3]
    blade(batch,bend,a,1.8*r,.9*r,.67*r,a,true)
    blade(batch,bend,a+2.67,1.4*r,-.75*r,.54*r,a+1,true)
  }
  hang(2.38,[-8.18,1.43,-.5],[-9.1,6.4,-1.82],[-7.15,13.4,-4.1],[-4.03,14.41,-3.42],[-3.71,12.6,-2.85])
  hang(1.53,[-8.23,2,1],[-8.49,6.31,3.45],[-6.22,9.43,4.74],[-4.54,9.18,5.67],[-4.45,7.89,5.72])
  hang(.72,[-8.54,6.36,3.41],[-6.77,6.48,4.71],[-6.48,5.74,5.12])
  hang(.68,[-6.8,2,7.3],[-5.76,5.98,8.15],[-3.76,5.41,8.68])
  hang(1.38,[-8.44,1.14,-8.37],[-10.49,7.35,-9.43],[-8.44,11.2,-10.35],[-6.42,9.08,-9.24])
  hang(1.79,[-8.44,1.14,-8.37],[-7.85,9.21,-10.56],[-5.68,16.69,-10.7],[-2.46,16.2,-10.81],[-2.25,14.81,-10.41])
  hang(2.83,[9.76,1.53,-7.75],[8.17,8.3,-10.31],[8.4,15.55,-9.6],[4.01,19.42,-10.81],[2.84,17.41,-9.21])
  hang(1.28,[8.13,8,-10.36],[6.75,10.86,-9.74],[4.71,10.1,-10.58],[4.67,9.18,-10.32])
  hang(1.53,[10.59,1.47,-2.1],[9.35,10.77,-3.49],[8.86,14.85,-5.3],[7.13,13.72,-4.48])
  hang(1.87,[10.31,1.33,4.15],[9.57,6.6,2.92],[11.24,12.26,1.16],[8.42,14.29,.25],[8.19,12.82,1.32])
  hang(1.17,[9.57,6.6,2.92],[9.42,9.66,4.57],[8.03,9.34,5.91],[8.18,8.41,5.73])
  hang(.9,[8.01,1.64,8.12],[8.76,5.92,7.93],[7.08,6.18,8.41],[6.91,5.62,8.57])
  for (const [x,z] of [[-6.52,7.3],[-7.61,1.39],[-8.53,-6.2],[9.3,4.52],[8.48,-7.75]]) {
    for (let k=0;k<6;k++) {
      const a=phase+z+2.4*k
      blade(batch,[x,2.81,z],a,1.3+.83*cos(a),1.76+1.42*sin(3*a),.73+.22*sin(a),a,true)
    }
  }
}

export function haven(kind: Haven, seed: number, i: number, j: number): {geometry: BufferGeometry; perch: number} {
  const batch=new Sculpture(), phase=(hash(seed,i,j)&65535)*TAU/65536
  if (kind==='bells') rainwood(batch,phase)
  else if (kind==='pearl') pearls(batch,phase)
  else vale(batch,phase)
  return {geometry:batch.geometry(),perch:1}
}

export function havenMaterial(base: ShaderMaterial): ShaderMaterial {
  return new ShaderMaterial({
    uniforms:base.uniforms, side:DoubleSide, vertexShader:base.vertexShader, fragmentShader:ink+light+glaze,
  })
}
