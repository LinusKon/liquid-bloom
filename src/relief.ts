import { BufferAttribute, BufferGeometry } from 'three'
import { approach, PLOT_RADIUS, poolEdge, woodlandWeight, type Land, type Plot } from './habitat'
import { CELL, cellOf, hash } from './space'

const { floor, max, min, abs, sin, sqrt } = Math
const ease = (x: number) => x*x*(3-2*x)
const ramp = (x: number) => ease(max(0, min(1, x)))

// Sample the same lattice on either side of a cell edge. A river is the low
// contour of a warped field, not a collection of valleys placed on a grid.
function noise(key: number, x: number, z: number) {
  const i = floor(x), j = floor(z)
  const a = ease(x-i), b = ease(z-j)
  const u = hash(key,i,j)*(1-a) + hash(key,i+1,j)*a
  const v = hash(key,i,j+1)*(1-a) + hash(key,i+1,j+1)*a
  return (u*(1-b) + v*b) / 2147483648 - 1
}

// The route along the watershed is continuous even where the high trails
// cross it. Split the climb in two: a nearer pass and a much higher prow.
function spine(d: number, tide: number, spring: number) {
  const pass = 28 + 5*tide, pool = 45 + 5*spring
  const climb = 8.45 + 2.5*spring, hollow = 1.7 + 2.2*tide
  const shelf = 10.2 + 5*tide, peak = 26.8 + 6*spring
  return climb*ramp((d-12)/(pass-12)) - (climb-hollow)*ramp((d-pass)/(pool-pass))
    + (shelf-hollow)*ramp((d-pool)/(66-pool))
    + (peak-shelf)*ramp((d-64)/(24+6*tide)) - (peak-9)*ramp((d-94)/32)
}

// Two shoulders on each flank. The first one separates a side trail from
// the slot; the outer shoulder rolls back in over it, then becomes a drop
// as the valley floor itself rises above the surrounding hills.
function narrows(seed: number, x: number, d: number, radius: number, bend: number, fold: number, ripple: number) {
  const key = hash(seed,0,0)
  const tide = (key & 255)/255, spring = (key>>>8 & 255)/255
  const phase = (key>>>16)*.000096
  const y = spine(d,tide,spring), side = x<0 ? -1 : 1
  const flow = sin(.215*d+phase+side*1.36)
  const bank = abs(x) - (3.28 + 1.07*flow + .93*bend + .51*ripple)
  const first = ramp(bank/4.6)
  const shelf = ramp((bank-3.9)/3.2)
  const crest = ramp((bank-4.8+1.7*fold)/9.6)
  const lift = ramp((radius-12)/14)
  const spur = ramp((d-65)/24)
  const split = ramp((d-15)/13)*(1-ramp((d-67)/14))
  const lobe = .5 + .5*sin(.16*d+side*2.1+phase)
  const ledge = (3.7+2.7*lobe+1.35*bend)*first - split*(3.8-1.1*flow)*shelf
  const wall = (12.6+4.8*lobe+3.6*fold+1.48*ripple)*crest
  let channel = y + lift*((ledge+wall)*(1-spur) - (4.6*first+10.6*crest)*spur
    + (1.02*bend+.56*ripple)*ramp((abs(x)-.87)/4.2))
  // A lateral tributary leads down from the alternate arrival point. Cut
  // out a whole slope along its heading, including space behind the camera.
  if (x>0 && d>35 && d<75) {
    const offset = abs(d-63.7+.472*x)
    const cut = ramp(x/9)*(1-ramp((offset-2.1)/8.4))
    const bank = spine(63.7,tide,spring) + .47*x + .67*fold + .26*ripple
    channel += (bank-channel)*cut
  }
  return channel
}

function highland(seed: number, x: number, z: number, cover: number) {
  const r2 = x*x+z*z
  if (r2<=144) return 0
  const radius = sqrt(r2)
  const drift = noise(seed,x*.019,z*.019)
  const bend = noise(seed+9,x*.045,z*.045)
  // The tree line is a change in topography, not just in colour. In a deep
  // grove only broad, walkable ripples remain. Keep the saddles at its edges.
  const glade = cover ? 7.4 + drift*2.1 + bend*.74 + .27*sin(.23*x+.14*z)*sin(.31*z) : 0
  if (cover===1) return glade
  const a = x + 9.5*drift + 2.72*bend, b = z + 7*drift - 2.2*bend
  const fold = noise(seed+13,(a+.47*b)/33,(b-.47*a)/38)
  const ripple = noise(seed+19,(a+.52*b)*.092,(b-.49*a)*.106)

  // Interlaced bands pinch into sharp divides and open at the crossing
  // saddles. Leave a low terrace between the toe and the steeper face.
  const delta = abs(sin(.079*a+.035*b+.68*fold+(seed&255)) + .48*fold + .093*ripple)
  const saddle = .5 + .5*sin(.089*b-.042*a+1.13*fold+(seed>>>8&255))
  const ridge = .24*ramp((delta-.035)/.38) + .76*ramp((delta-.32)/.91)
  const high = 16.3 + 5.4*drift + 8.7*saddle + 2.3*bend
  let land = ramp((radius-12)/23)*(2.5 + 3.8*saddle + high*ridge + 1.44*bend + .84*ripple)
  const d = -z
  if (d>4 && d<136 && abs(x)<37) {
    const weight = ramp((d-4)/8)*(1-ramp((d-102)/34))*(1-ramp((abs(x)-14)/23))
    land += (narrows(seed,x,d,radius,bend,fold,ripple)-land)*weight
  }
  land += (glade-land)*cover
  // Roll the high crests off without clipping a flat tabletop into them.
  return land>34 ? 34 + 4*(land-34)/(land-30) : max(0,land)
}

export function relief(land: Land, x: number, z: number, cover=woodlandWeight(land.seed,x,z)) {
  const {seed,end}=land
  const edge=poolEdge(land,x,z)
  if (edge<=12) return 3
  const bank=highland(seed,x,z,cover)
  let hill=edge>=34 ? bank : 3+(bank-3)*ramp((edge-12)/22)
  // Each new lagoon opens into one long, winding saddle. Cross it and
  // the tall flanks return. The fade ends *inside* the cached two-cell
  // radius. Keep both the first gorge and the bed of the home cove.
  if (edge<80 && hill>3) {
    const free=ramp((max(abs(x),z,-126-z)-15)/9)
    for (const p of land.area(cellOf(x),cellOf(z)).basins) {
      if (!p.length) continue
      const along=p.wide ? x-p.x : z-p.z, side=p.wide ? z-p.z : x-p.x
      if (abs(along)>=p.length || abs(side)>35) continue
      const path=abs(side-p.bend*sin(along*.081))
      const cut=(1-ramp((path-5)/23))*(1-ramp((abs(along)-44)/(p.length-44)))
      hill-=max(0,hill-3.72)*.94*cut*free
    }
  }
  // The three short walks out of the cove share its level floor. The
  // eastern aisle rises under the roots; on the other two, the near rim
  // rolls gently into the lagoon. Preserve the high faces to either side.
  if (land.openHome && z>-8 && z<53 && abs(x)<53) {
    if (abs(x)>7 && z<18) {
      const d=abs(x), east=x>0
      const h=east ? 7.1*ramp((d-11)/24) : 3*ramp((d-11)/18)
      const clear=(1-ramp((abs(z-approach(d))-3.2)/6.5))*ramp((d-7)/4)
      hill+=(h-hill)*clear*(1-ramp((d-(east ? 32 : 41))/11))
    }
    if (z>9 && abs(x)<10) {
      const clear=(1-ramp((abs(x)-2.7)/7))*ramp((z-9)/3)*(1-ramp((z-41)/11))
      hill+=(3*ramp((z-12)/18)-hill)*clear
    }
  }
  // The passes cross high ridges. Roll a low winding saddle through them,
  // leaving their flanks tall and a continuous route for a first visit.
  if (!end || abs(x+2*CELL)>26 || z>2*CELL+23 || z<end*CELL-23) return hill
  const lane=max(abs(x+2*CELL-2.6*sin(z*Math.PI/CELL)),z-2*CELL,end*CELL-z)
  const roll=3+ramp((edge-12)/19)*(1.41+.52*sin(.29*z+.28*x))
  return hill+(roll-hill)*(1-ramp((lane-4)/19))
}

// A shared, regular grid keeps geometry, hit testing and contact in agreement.
// Sample a one-vertex apron so the two sides of a join get the same lighting.
const divisions = 112
const step = CELL / divisions
const side = divisions+1
const pitch = divisions+3
const heights = new Float32Array(pitch*pitch)
const indices = new Uint16Array(divisions*divisions*6)
const grid = new Float32Array(side*side*2)
for (let j=0; j<side; j++) for (let i=0; i<side; i++) {
  const v=2*(j*side+i)
  grid[v]=(i-divisions/2)*step
  grid[v+1]=(j-divisions/2)*step
}
const bedIndex=new BufferAttribute(indices,1), bedUV=new BufferAttribute(grid,2)
let k = 0
for (let z=0; z<divisions; z++) for (let x=0; x<divisions; x++) {
  const i = z*side+x
  indices[k++]=i; indices[k++]=i+side; indices[k++]=i+1
  indices[k++]=i+1; indices[k++]=i+side; indices[k++]=i+side+1
}

export function bedVertex(x: number, z: number) {
  return Math.round((z+CELL/2)/step)*side+Math.round((x+CELL/2)/step)
}

// Use the same diagonal as the rendered triangles, including at the far edge.
export function bedHeight(p: ArrayLike<number>, x: number, z: number) {
  const u=(x+CELL/2)/step, v=(z+CELL/2)/step
  const i=min(divisions-1,floor(u)), j=min(divisions-1,floor(v))
  const a=u-i, b=v-j, k=3*(j*side+i)+1
  return a+b<=1
    ? p[k]*(1-a-b)+p[k+3]*a+p[k+3*side]*b
    : p[k+3+3*side]*(a+b-1)+p[k+3]*(1-b)+p[k+3*side]*(1-a)
}

// The same for one component of a sheared bed, in its untouched coordinates.
export function bedValue(p: ArrayLike<number>, x: number, z: number, component: number) {
  const u=max(0,min(divisions,(x+CELL/2)/step)), v=max(0,min(divisions,(z+CELL/2)/step))
  const i=min(divisions-1,floor(u)), j=min(divisions-1,floor(v))
  const a=u-i, b=v-j, k=3*(j*side+i)+component
  return a+b<=1
    ? p[k]*(1-a-b)+p[k+3]*a+p[k+3*side]*b
    : p[k+3+3*side]*(a+b-1)+p[k+3]*(1-b)+p[k+3*side]*(1-a)
}

// Level water: the cove in every world, the round pools of the coast, the
// drifting garden and the grotto. Loose paint that arrives here has come home.
export function openWater(land: Land, x: number, z: number) {
  if (x*x+z*z<=12.1*12.1) return 0
  if (poolEdge(land,x,z)<=12.1) return 3
}

export const apron = PLOT_RADIUS+2.8
export const shoulder = apron-PLOT_RADIUS-.3
export const bedReach = apron+step // normals take one sample across the cell boundary

export function levelAt(plot: Plot, x: number, z: number) {
  const d2=(x-plot.x)**2+(z-plot.z)**2
  return d2<apron*apron ? ramp((apron-sqrt(d2))/shoulder) : 0
}

// Move low roots with their bank without changing the branching decisions,
// material IDs or face indices of the forest. The crown stays in the sky.
export function seatRoots(g: BufferGeometry, land: Land, x: number, z: number, plots: readonly Plot[]) {
  const p=g.getAttribute('position')
  for (let i=0;i<p.count;i++) {
    const u=x+p.getX(i), v=z+p.getZ(i)
    for (const plot of plots) {
      const level=levelAt(plot,u,v)
      if (!level) continue
      const y=p.getY(i), ground=relief(land,u,v)
      const above=y-ground
      if (above<5.5) p.setY(i,y+level*(plot.y-ground)*(1-ramp((above-1)/4.5)))
      break // aprons never overlap
    }
  }
  g.boundingBox=g.boundingSphere=null
}

// Assign a centre to the whole triangle via its provoking vertex. The apron
// extends well past the last dyed pixel. Use offsets from the current skin so
// a sideways stroke can bring another piece of the bed under a garden.
// Empty cells keep Three's constant (0,0) secondary UV, with no extra buffer.
export function soilCenters(g: BufferGeometry, x: number, z: number, plots: readonly Plot[]) {
  let centers=g.getAttribute('uv1')
  if (!plots.length && !centers) return
  const p=g.getAttribute('position')
  if (!centers) {
    centers=new BufferAttribute(new Float32Array(p.count*2),2)
    g.setAttribute('uv1',centers)
  } else centers.array.fill(0)
  if (plots.length) for (let i=0;i<p.count;i++) {
    const u=p.getX(i), v=p.getZ(i)
    for (const plot of plots) {
      const dx=plot.x-x-u, dz=plot.z-z-v
      if (dx*dx+dz*dz>=apron*apron) continue
      centers.setXY(i,dx+8,dz+8)
      break
    }
  }
  centers.needsUpdate=true
}

export function sampleBed(land: Land, ix: number, iz: number, plots: readonly Plot[]) {
  const {seed}=land
  const x0 = ix*divisions - divisions/2, z0 = iz*divisions - divisions/2
  const woods = new Uint8Array(side*side*2)
  for (let j=0; j<pitch; j++) for (let i=0; i<pitch; i++) {
    const x=(x0+i-1)*step, z=(z0+j-1)*step, cover=woodlandWeight(seed,x,z)
    let h=relief(land,x,z,cover)
    if (plots.length) for (const plot of plots) {
      const level=levelAt(plot,x,z)
      if (!level) continue
      h+=(plot.y-h)*level
      break
    }
    heights[j*pitch+i]=h
    if (i>0 && i<=side && j>0 && j<=side) woods[2*((j-1)*side+i-1)]=Math.round(cover*255)
  }
  const pos = new Float32Array(side*side*3), normal = new Float32Array(pos.length)
  for (let j=0; j<side; j++) for (let i=0; i<side; i++) {
    const v = j*side+i, h = (j+1)*pitch+i+1
    pos[3*v] = grid[2*v]
    pos[3*v+1] = heights[h]
    pos[3*v+2] = grid[2*v+1]
    const dx = heights[h-1]-heights[h+1], dz = heights[h-pitch]-heights[h+pitch]
    const inv = 1/Math.sqrt(dx*dx+dz*dz+4*step*step)
    normal[3*v] = dx*inv
    normal[3*v+1] = 2*step*inv
    normal[3*v+2] = dz*inv
  }
  return {pos,normal,woods}
}

export function bed({pos,normal,woods}: ReturnType<typeof sampleBed>) {
  const geometry = new BufferGeometry()
  geometry.setIndex(bedIndex)
  geometry.setAttribute('position',new BufferAttribute(pos,3))
  geometry.setAttribute('normal',new BufferAttribute(normal,3))
  geometry.setAttribute('uv',bedUV)
  geometry.setAttribute('canopy',new BufferAttribute(woods,2,true))
  return geometry
}
