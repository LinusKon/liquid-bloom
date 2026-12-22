import { DynamicDrawUsage, type BufferAttribute, type BufferGeometry, type Vector3 } from 'three'
import { FIELD_SPAN } from './contact'
import { Corolla } from './flower'
import type { Mass } from './form'
import { PLOT_RADIUS } from './habitat'
import { TAU, type Ink, type Point } from './sculpt'
import { hash } from './space'
import type { Walk } from './walk'
import type { Cell } from './world'

const { abs, cos, max, min, PI, sin, sqrt }=Math
const limit=(x: number, bound: number)=>max(-bound,min(bound,x))
const waterline=3

// Draw the bead and its taper as one tube. The free end can then bend away
// from a passing shoulder without leaving a detached kernel in mid-air.
function filament(b: Corolla, root: Point, end: Point, width: number, id: number, pendant: boolean) {
  const sign=pendant ? -1 : 1
  const neck=end[1]-root[1]-sign*1.22*width
  b.patch(14,7,[-3,id,pendant ? .86 : 1.12,0],(u,v)=>{
    const stem=min(1,u*1.75), head=max(0,(14*u-8)/6)
    const t=pendant ? stem*(2-stem) : stem*stem
    const radius=(1-head)*(.014+width*.58*(1-stem)**3)+width*sin(PI*head)**.65
    return [
      root[0]+(end[0]-root[0])*t+radius*sin(TAU*v),
      root[1]+neck*stem+sign*2.44*width*head,
      root[2]+(end[2]-root[2])*t+radius*cos(TAU*v),
    ]
  },true)
}

// A broad landing with a rolled rim and a hollow undercut. The archipelago
// rises away from the visitor: the near lip of the first pad is a low step.
function cushion(b: Corolla, x: number, y: number, z: number, r: number, phase: number, pitch: number) {
  const small=r<1, lobes=6+Math.floor(phase*.47)
  const top=small ? 4 : 13, roll=small ? 2 : 5, bottom=small ? 3 : 7
  const rows=top+roll+bottom, cols=lobes*(small ? 4 : 10)
  const depth=y>5.5 ? .81 : y-waterline+.15
  const lip=small ? .035 : .108
  function sample(row: number, a: number): Point {
    const home=min(1,row/top), turn=PI*max(0,min(1,(row-top)/roll))
    const keel=max(0,(row-top-roll)/bottom)
    const span=home*(1-keel**1.57)
    const angle=a+.18*span+.035*sin(3*a+phase)*span
    const s=sin(angle), c=cos(angle), scallop=cos(a*lobes+.34*sin(3*a+phase))
    const edge=1+.055*scallop-.022*scallop**2+.041*sin(3*a+phase)+.026*cos(2*a-phase)
    const radius=span*(r*edge+lip*sin(turn))
    const curl=(.112+.048*scallop+.04*sin(2*a-phase))*s*s+.03*scallop
    const fold=span**2*(.012*sin(2*lobes*a+phase)+curl*span**3)
    const level=y-pitch*c*span+min(r,2.7)*fold-lip*(1-cos(turn))-(depth-2*lip)*keel**.72
    return [x+radius*s,level,z+radius*c*.94]
  }
  b.patch(rows,cols,[10,phase,1,0],(u,v)=>sample(Math.round(u*rows),TAU*v),true)
  if (small) return

  // A thin carmine band doubles back around the cross-section. Each pendant
  // grows from a real point on that return, not from a radial approximation.
  b.patch(3,cols,[6,phase,.8,0],(u,v)=>{
    const a=v*TAU, p=sample(top+roll*(.13+.59*u),a)
    const d=.018+.006*sin(3*a+phase)
    return [p[0]+d*sin(a),p[1]+.012*cos(PI*u),p[2]+d*cos(a)]
  },true)
  if (y<3.55) return
  for (let k=0;k<lobes;k++) {
    const a=TAU*k/lobes, id=phase+2.4*k
    const root=sample(top+roll*.73,a)
    const length=min(root[1]-waterline+.07,(.51+.27*cos(id))*(y-waterline))
    const width=.047+.018*sin(id*1.73)
    const end: Point=[root[0]+.066*sin(a),root[1]-length,root[2]+.066*cos(a)]
    filament(b,root,end,width,id,true)
  }
}

// The backs of the tall petals are real skins. Fold the blade across its
// midrib first, then sweep that section along a hook, rolling the tip out.
function blade(b: Corolla, root: Point, a: number, length: number, rise: number,
  width: number, id: number, kind: number, detail: number) {
  const phase=sin(id), roll=cos(id*1.43)
  const ink: Ink=[kind,id,kind===-11 ? .52 : .74,Math.floor(abs(id))%4]
  b.lamina(detail,detail<9 ? 5 : 10,ink,detail>=13 ? width*.074 : 0,(u,v)=>{
    const f=2*v-1, belly=sin(PI*u), tip=u**5
    const pleat=.12*sin(f*7+id+u*3.4)+.043*cos(f*16+id-u*2.1)
    const spread=width*belly**.67*(.55+.86*u)
    const across=spread*(f+.04*pleat)+.21*width*sin(u*PI)*phase
    const fold=spread*(.38*f*f+.31*roll*f*(u+.3)+pleat)
    const angle=a+.28*phase*u+.09*sin(PI*u)
    const radius=length*(.89*u+.11*tip+.12*belly)-fold*.72
    const y=rise*(u+.16*belly-.21*tip)+fold*.72+.19*width*tip*roll
    return [root[0]+radius*sin(angle)+across*cos(angle),root[1]+y,root[2]+radius*cos(angle)-across*sin(angle)]
  })
}

function corolla(b: Corolla, x: number, y: number, z: number, r: number, phase: number, fan: number) {
  const small=r<1, high=fan>=3
  const spokes=small ? 8 : high ? 11 : 6
  // On the large blooms the fan grows on one side only. Its low, open
  // throat faces the next landing; no wall between the camera and the feet.
  const axis=(high ? PI : x>0 ? 1.82 : -1.82)+.22*sin(phase)
  for (let k=0;k<spokes;k++) {
    const f=2*k/(spokes-1)-1, id=phase+k*2.4
    const a=small ? k*TAU/spokes+.36*phase : axis+f*(high ? 1.87 : 1.08)
    const radius=small ? .06*r : r*(.62+.075*sin(id))
    const root: Point=[x+radius*sin(a),y-.047,z+radius*cos(a)]
    const opening=.81+.17*sin(id)
    const rise=small ? r*(k%2 ? .48 : .95) : fan*(1-.68*f*f)*(1.12+.16*cos(id))
    const length=small ? r*opening : r*opening*(high ? 1.14 : .72)
    const width=small ? r*.36 : r*(high ? .44 : .31)
    blade(b,root,a,length,rise,width,id,k%3===1 ? -12 : -1,small ? 6 : high ? 17 : 10)
    if (!small && k%2===0) {
      blade(b,root,a+.21,length*1.12,rise*.47,width*.84,id+4.3,-11,9)
    }
  }
  if (small) {
    b.bead([x,y+.053,z],r*.15,r*.19,[3,phase,1.1,1])
    return
  }
  if (high) {
    // A second, tighter whorl cups the orchid without obscuring the find.
    for (let k=-2;k<=2;k++) {
      const a=PI+k*.58, id=phase+2.38*k
      const root: Point=[x+1.21*sin(a),y-.06,z+1.21*cos(a)]
      blade(b,root,a,1.55+.25*sin(id),2.91+.52*cos(id),.89,id,-12,15)
    }
  }
  for (let k=0;k<(high ? 15 : 5);k++) {
    const id=phase+2.4*k, a=axis+1.33*sin(id)
    const reach=(.59+.12*cos(3.7*k))*r, h=fan*(.38+.14*sin(1.71*k))
    const root: Point=[x+.41*r*sin(a),y-.04,z+.41*r*cos(a)]
    const head: Point=[x+reach*sin(a),y+h,z+reach*cos(a)]
    filament(b,root,head,.065,id,false)
  }
}

const islands=new WeakMap<BufferGeometry,Island>()

export type Buoy = [x: number, z: number, r: number, y: number, phase: number]

export function launchPad(g: BufferGeometry, buoy: Buoy) {
  for (const name of ['position','normal']) (g.getAttribute(name) as BufferAttribute).setUsage(DynamicDrawUsage)
  islands.set(g,new Island(...buoy))
}

export function drift(seed: number, i: number, j: number) {
  const key=hash(seed^0x9c372,i,j), side=key&1 ? 1 : -1
  const bodies: {geometry: BufferGeometry; buoy: Buoy}[]=[]
  function pad(x: number, z: number, r: number, height: number, pitch: number, fan: number) {
    x*=side
    const phase=TAU*hash(key,bodies.length,29)/4294967296
    const b=new Corolla(), y=waterline+height
    cushion(b,x,y,z,r,phase,pitch)
    corolla(b,x,y,z,r,phase,fan*(1+.13*cos(phase)))
    bodies.push({geometry:b.geometry(),buoy:[x,z,r,y,phase]})
  }
  // The first vertex is the heart of the top skin. Keep this ordering for
  // saved native and transplanted flowers, including on procedural repeats.
  pad(.42,-5.05,3.12,1.69,.24,5.78)
  pad(-.14,6.72,2.35,.28,.16,.89)
  pad(-.57,1.25,2.56,.84,.22,1.42)
  pad(-6.68,4.61,2.08,.46,.19,1.27)
  pad(-7.13,-2.1,2.54,1.38,.23,2.64)
  pad(6.62,.56,2.67,.63,.26,2.23)
  pad(6.87,-6.34,2.26,2.93,.26,2.51)
  // Loose, independently buoyant flowers in the sheltered channels.
  for (const [x,z,r] of [[-3.57,8.6,.63],[2.46,9.1,.47],[3.34,7.98,.76],[-4.57,.86,.47],
    [3.58,3.66,.58],[8.4,6.43,.86],[-6.04,-7.14,.84],[.84,-10.54,.61]]) pad(x,z,r,.115,.018,0)
  return {bodies,perch:0}
}

// A separate rest pose is only needed near the player. All consumers read
// these same vertices: Shore, brush rays, Resonance and barycentric plant pins.
class RestPose {
  readonly position
  readonly normal
  readonly points
  readonly normals
  readonly bounds

  constructor(g: BufferGeometry) {
    this.position=g.getAttribute('position') as BufferAttribute
    this.normal=g.getAttribute('normal') as BufferAttribute
    this.points=this.position.array.slice()
    this.normals=this.normal.array.slice()
    this.bounds=g.boundingBox!.clone()
  }
}

class Island {
  private rest?: RestPose
  private moving=false
  private planted?: boolean
  private dx=0
  private dz=0
  private heave=0
  private sx=0
  private sz=0
  private speed=0
  private roll=0
  private pitch=0

  constructor(private readonly x: number, private readonly z: number, private readonly r: number,
    private readonly y: number, private readonly phase: number) {}

  restPoint(body: Mass, point: Vector3) {
    if (!this.moving) return
    point.x-=this.dx
    point.z-=this.dz
    const px=point.x-(body.x+this.x), pz=point.z-(body.z+this.z)
    point.y-=this.heave+this.sx*px+this.sz*pz
  }

  // Studio and persistent grabs operate in the authored frame. Undo can free
  // an island again; never take a transient tilt as the base of an edit.
  moor(g: BufferGeometry) {
    const rest=this.rest
    if (!rest || !this.moving) return
    rest.position.array.set(rest.points)
    rest.normal.array.set(rest.normals)
    rest.position.needsUpdate=rest.normal.needsUpdate=true
    g.boundingBox!.copy(rest.bounds)
    this.moving=false
    this.dx=this.dz=this.heave=this.sx=this.sz=this.speed=this.roll=this.pitch=0
  }

  update(body: Mass, walk: Walk, dt: number) {
    const {world,feet,motion,paint,brush,local}=walk
    const g=body.mesh.geometry, r=this.r, cx=body.x+this.x, cz=body.z+this.z
    const aboard=motion.grounded && world.shore.underfoot===body
    const px=feet.x-cx-this.dx, pz=feet.z-cz-this.dz
    if (body.displaced) return
    if (walk.studio.enabled) {
      if (aboard) {
        this.restPoint(body,feet)
        local.subVectors(feet,world.origin)
      }
      this.moor(g)
      return
    }
    if (px*px+pz*pz>36*36) return
    // Terracing remounts affected bodies. Pin an overlapping pad to its new
    // bank instead of sweeping through the soil and uprooting a saved plot.
    this.planted ??= !!walk.journal.collection.plotAt(cx,cz,PLOT_RADIUS+1.15*r+.54)
    if (this.planted) return
    const x=cx+this.dx, z=cz+this.dz, arm=.82*r
    let level=0, across=0, along=0
    if (max(abs(px),abs(pz))<FIELD_SPAN/2+arm) {
      const west=paint.surface(x-arm,z), east=paint.surface(x+arm,z)
      const near=paint.surface(x,z+arm), far=paint.surface(x,z-arm)
      level=(east+west+near+far+2*paint.surface(x,z))/6
      across=east-west; along=near-far
    }
    const tide=walk.time*.24+this.phase, loose=r<1, quiet=walk.reduced ? .23 : 1
    // At the shore the liquid already supports part of the sole. Let the
    // weight transfer gradually instead of repeatedly submerging a low lip.
    const freeboard=feet.y-waterline-this.heave-this.sx*px-this.sz*pz
    const pressure=aboard ? min(1,max(0,freeboard*3.6)) : 0, weight=pressure*(loose ? .043 : .096)
    const handX=x-brush.x, handZ=z-brush.z
    const d2=handX*handX+handZ*handZ+(this.y-brush.y)**2
    const nudge=walk.touchWorld.w*max(0,1-d2/((r+.89)**2))*(loose ? .45 : .09)
    const sway=loose ? .39 : .205
    // Long eddies carry the pad. A travelling crest or a stirring hand can
    // briefly push it off that course. The return takes longer than the dip.
    const dx=quiet*(sway*sin(tide)+limit(handX*nudge-across*.86,.27))
    const dz=quiet*(sway*.77*cos(tide*.79)+limit(handZ*nudge-along*.86,.27))
    const h=quiet*(.027*sin(tide*2.32)+limit(level,.085)-.06*nudge)-weight
    const tx=quiet*(limit(.5*across,.084)+.018*cos(2.6*tide))-weight*limit(px/r,1)
    const tz=quiet*(limit(.5*along,.084)+.018*sin(2.1*tide))-weight*limit(pz/r,1)
    const load=pressure*quiet*(.73*motion.landing+(motion.step ? .11 : 0))
    this.speed-=load
    this.roll-=load*limit(px/r,1)*.66
    this.pitch-=load*limit(pz/r,1)*.66
    const step=min(.05,dt), follow=1-Math.exp(-step*(loose ? 3.4 : 1.78))
    const ax=(dx-this.dx)*follow, az=(dz-this.dz)*follow
    // Damped spring coordinates are metres at the centre and each probe.
    const drag=Math.exp(-7.8*step)
    this.speed=this.speed*drag+(h-this.heave)*69*step
    this.roll=this.roll*drag+(tx-this.sx*arm)*54*step
    this.pitch=this.pitch*drag+(tz-this.sz*arm)*54*step
    const dy=this.speed*step, tiltX=this.roll*step/arm, tiltZ=this.pitch*step/arm
    this.dx+=ax; this.dz+=az; this.heave+=dy; this.sx+=tiltX; this.sz+=tiltZ
    if (aboard) {
      const rise=dy+tiltX*px+tiltZ*pz
      feet.x+=ax; feet.y+=rise; feet.z+=az
      local.x+=ax; local.y+=rise; local.z+=az
    }
    this.move(g)
  }

  private move(g: BufferGeometry) {
    const {position,normal,points,normals,bounds}=this.rest ??= new RestPose(g)
    this.moving=true
    const p=position.array, n=normal.array
    const {dx,dz,heave,sx,sz}=this
    for (let k=0;k<p.length;k+=3) {
      const x=points[k], z=points[k+2]
      p[k]=x+dx; p[k+1]=points[k+1]+heave+sx*(x-this.x)+sz*(z-this.z); p[k+2]=z+dz
      // Inverse transpose of the vertical shear (no horizontal rotation).
      const b=normals[k+1], a=normals[k]-sx*b, c=normals[k+2]-sz*b
      const inv=1/sqrt(max(1e-12,a*a+b*b+c*c))
      n[k]=a*inv; n[k+1]=b*inv; n[k+2]=c*inv
    }
    position.needsUpdate=normal.needsUpdate=true
    // Shore's bins are indexed relative to min.xz. Translating those limits
    // with the triangles keeps the existing broad phase valid on every tide.
    const box=g.boundingBox!, lo=bounds.min, hi=bounds.max
    const span=abs(sx)*max(this.x-lo.x,hi.x-this.x)+abs(sz)*max(this.z-lo.z,hi.z-this.z)
    box.min.set(Math.fround(lo.x+dx),lo.y+heave-span,Math.fround(lo.z+dz))
    box.max.set(Math.fround(hi.x+dx),hi.y+heave+span,Math.fround(hi.z+dz))
  }
}

// A visit records the point on the resting hull, not its transient tide.
// Apply the inverse shear at that exact point, including off-centre landings.
export function restOnIsland(support: Mass | undefined, at: Vector3, out: Vector3): Vector3 {
  out.copy(at)
  if (support) islands.get(support.mesh.geometry)?.restPoint(support,out)
  return out
}

export function moor(surface: Mass) {
  const g=surface.mesh.geometry
  islands.get(g)?.moor(g)
}

export function floatIslands(cell: Cell, walk: Walk, dt: number) {
  for (let i=1;i<cell.surfaces.length;i++) {
    const body=cell.surfaces[i]
    islands.get(body.mesh.geometry)!.update(body,walk,dt)
  }
}
