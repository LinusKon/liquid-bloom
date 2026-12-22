import { bend, widest, type Path } from './clay'
import type { Extent } from './form'
import type { Land } from './habitat'
import { openWater } from './relief'
import type { Point } from './sculpt'
import type { Stroke } from './space'
import { NODE, type Pond, type Watershed } from './watershed'

const { abs, ceil, cos, floor, hypot, max, min, PI, sin, sqrt }=Math

// What the paint is running over at a node.
export const GROUND=0, STRAND=1, FALL=2, POND=3
// Reach of a sleeping bloom, whatever shape it has taken since. If an open
// petal caught more than a closed bud, a bloom could keep itself awake.
export const ROOTS=1.7, CROWN=1.55, BUD=2.35

const STEP=.24    // one node on the ground
const GAP=.25     // one reading of a strand
const HOP=.34     // a thick coat still creeps over a hump this high
const BUCKET=1.5
const LONGEST=860
const PULL=10.5   // syrup, not water: slower than the walker's own gravity

// Shares of the five pigments that can be poured: Hibiscus, Jade, Lagoon,
// Nectar and Opal, rows two to six of the pigment map.
export const DYES=5
export type Dye = readonly number[]
export const dyes={
  hibiscus:[1,0,0,0,0], jade:[0,1,0,0,0], lagoon:[0,0,1,0,0], nectar:[0,0,0,1,0], opal:[0,0,0,0,1],
} as const satisfies Record<string,Dye>

export interface Source {
  x: number; y: number; z: number
  hx: number; hz: number     // the way it leaves
  speed: number
  dye: Dye
  lead?: readonly Point[]    // over the lip, before it falls freely
  from?: Drinker
}
// Lift is how far a stalk has already carried the crown off the ground.
export interface Drinker { x: number; y: number; z: number; lift: number }
export interface Splash { node: number; x: number; y: number; z: number; force: number; strand: boolean }
export type End = 'root' | 'crown' | 'sea' | 'pond' | 'edge' | 'thin'

export interface Course {
  n: number
  at: Float64Array     // world metres
  up: Float32Array     // out of the skin; along a fall, the way it was heading
  kind: Uint8Array
  curve: Float32Array  // 1 / radius of the strand underneath, 0 on open ground
  time: Float32Array   // seconds from the source to this node
  dye: Float32Array    // DYES shares per node
  ponds: Pond[]
  falls: Splash[]
  end: End
  bloom?: Drinker
  hx: number           // heading at the end: a bloom passes it on
  hz: number
}

// A poured strand after everything that has bent or cut it since. This is the
// stroke itself, not its mesh: the same answer before a cell has streamed in.
interface Rail { n: number; at: Float64Array; cut: Uint8Array; pigment: number; box: Extent }

function rail(stroke: Stroke, index: number, edits: readonly Stroke[]): Rail {
  let path: Path=stroke
  const size=widest(stroke)
  for (let i=index+1;i<edits.length;i++) if (edits[i].kind==='pull') path=bend(path,size,edits[i])
  const {points,radii}=path, at: number[]=[]
  const knot=(i: number) => at.push(points[i][0],points[i][1],points[i][2],radii?.[i] ?? stroke.radius)
  knot(0)
  for (let i=1;i<points.length;i++) {
    const a=points[i-1], b=points[i], ra=radii?.[i-1] ?? stroke.radius, rb=radii?.[i] ?? stroke.radius
    const parts=ceil(hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/GAP)
    for (let k=1;k<parts;k++) {
      const t=k/parts
      at.push(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t,ra+(rb-ra)*t)
    }
    knot(i)
  }
  const n=at.length/4, cut=new Uint8Array(n)
  const box={left:Infinity,right:-Infinity,back:Infinity,front:-Infinity}
  for (let i=0;i<n;i++) {
    const x=at[4*i], z=at[4*i+2], r=at[4*i+3]
    box.left=min(box.left,x-r); box.right=max(box.right,x+r)
    box.back=min(box.back,z-r); box.front=max(box.front,z+r)
  }
  for (let m=index+1;m<edits.length;m++) {
    const melt=edits[m]
    if (melt.kind!=='melt' || melt.trough) continue
    let knife: Path=melt
    for (let i=m+1;i<edits.length;i++) if (edits[i].kind==='pull') knife=bend(knife,melt.radius,edits[i])
    const q=knife.points
    let left=Infinity, right=-Infinity, back=Infinity, front=-Infinity
    for (const [x,,z] of q) {
      left=min(left,x); right=max(right,x)
      back=min(back,z); front=max(front,z)
    }
    if (left-melt.radius>box.right || right+melt.radius<box.left || back-melt.radius>box.front || front+melt.radius<box.back) continue
    for (let i=0;i<n;i++) {
      if (cut[i]) continue
      const x=at[4*i], y=at[4*i+1], z=at[4*i+2], r=at[4*i+3]
      // A shallow notch still carries. The coat runs out where the blade has
      // taken the crest off together with most of the core.
      for (let j=q.length===1 ? 0 : 1;j<q.length;j++) {
        const a=q[max(0,j-1)], b=q[j], dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2]
        const l2=dx*dx+dy*dy+dz*dz
        const t=l2 ? max(0,min(1,((x-a[0])*dx+(y+.5*r-a[1])*dy+(z-a[2])*dz)/l2)) : 0
        if (hypot(x-a[0]-t*dx,y+.5*r-a[1]-t*dy,z-a[2]-t*dz)<melt.radius-.12*r) { cut[i]=1; break }
      }
    }
  }
  return {n,at:Float64Array.from(at),cut,pigment:stroke.pigment,box}
}

interface Exit { index: number; dir: number; type: 'end' | 'cut' | 'sag' | 'dive'; y: number }
interface Grip { rail: Rail; index: number; exit: Exit }

class Draft {
  readonly at: number[]=[]
  readonly up: number[]=[]
  readonly kind: number[]=[]
  readonly curve: number[]=[]
  readonly speed: number[]=[]
  readonly dye: number[]=[]
  readonly ponds: Pond[]=[]
  readonly falls: Splash[]=[]
  readonly tint?: number[]

  constructor(first?: Dye) { if (first) this.tint=[...first] }

  get n() { return this.kind.length }

  add(x: number, y: number, z: number, kind: number, nx=0, ny=1, nz=0, curve=0, speed=0) {
    this.at.push(x,y,z); this.up.push(nx,ny,nz)
    this.kind.push(kind)
    if (this.tint) {
      this.curve.push(curve); this.speed.push(speed)
      this.dye.push(...this.tint)
    }
  }

  // Paint that runs along a strand takes its colour with it.
  soak(row: number, metres: number) {
    if (!this.tint) return
    const k=1-Math.exp(-metres/1.35)
    for (let i=0;i<DYES;i++) this.tint[i]+=(Number(i===row-2)-this.tint[i])*k
  }
}

// Traces one run of paint over whatever is there: bed, pulls, channels,
// poured strands and the air between them. Nothing here is remembered. The
// same shapes give the same course after an undo, a trip or a reload.
export class Rills {
  private near: Rail[]=[]
  private readonly buckets=new Map<number,number[]>()
  private bx=0
  private bz=0
  private drinkers: readonly Drinker[]=[]

  constructor(private readonly shed: Watershed, private readonly land: Land,
    private readonly rails=new WeakMap<Stroke,Rail>()) {}

  // A trial may span several frames. Share the expensive bent strands and
  // their invalidation, not the live index or list of possible drinkers.
  fork() { return new Rills(this.shed,this.land,this.rails) }

  // Later pulls and cuts belong to a strand only where they reach it.
  changed(area: Extent, edits: readonly Stroke[]) {
    for (const stroke of edits) {
      const known=this.rails.get(stroke)
      if (known && known.box.right>=area.left-4 && known.box.left<=area.right+4 &&
          known.box.front>=area.back-4 && known.box.back<=area.front+4) this.rails.delete(stroke)
    }
  }

  // Index every strand that can touch a course starting within reach.
  survey(edits: readonly Stroke[], x: number, z: number, reach: number, drinkers: readonly Drinker[]) {
    this.shed.begin()
    this.drinkers=drinkers
    this.bx=floor(x/BUCKET); this.bz=floor(z/BUCKET)
    this.near=[]
    this.buckets.clear()
    for (let i=0;i<edits.length;i++) {
      const stroke=edits[i]
      if (stroke.kind!=='pour') continue
      const [px,,pz]=stroke.points[0]
      if (abs(px-x)>reach+24 || abs(pz-z)>reach+24) continue
      let r=this.rails.get(stroke)
      if (!r) this.rails.set(stroke,r=rail(stroke,i,edits))
      const id=this.near.push(r)-1
      for (let k=0;k<r.n;k++) {
        if (r.cut[k]) continue
        const key=this.key(r.at[4*k],r.at[4*k+2])
        const list=this.buckets.get(key)
        if (list) list.push(id*8192+k)
        else this.buckets.set(key,[id*8192+k])
      }
    }
  }

  private key(x: number, z: number) {
    return (floor(x/BUCKET)-this.bx+4096)*8192+floor(z/BUCKET)-this.bz+4096
  }

  private around(x: number, z: number, visit: (r: Rail, k: number) => void) {
    if (!this.near.length) return
    const center=this.key(x,z)
    for (let a=-1;a<=1;a++) for (let b=-1;b<=1;b++) {
      const list=this.buckets.get(center+a*8192+b)
      if (list) for (const code of list) visit(this.near[floor(code/8192)],code%8192)
    }
  }

  // A pour lying on the ground is a bank. One hanging above it is a roof.
  private readonly wall=(x: number, z: number, ground: number) => {
    let top=ground
    this.around(x,z,({at},k)=>{
      const r=at[4*k+3], d2=(x-at[4*k])**2+(z-at[4*k+2])**2
      if (d2>=r*r) return
      const half=sqrt(r*r-d2), y=at[4*k+1]
      if (y-half<ground+.16) top=max(top,y+half)
    })
    return top
  }

  private ground(x: number, z: number) {
    const h=this.shed.height(x,z)
    return this.near.length ? this.wall(x,z,h) : h
  }

  // How far can a coat get along a strand from here? It thickens and passes
  // small humps, but never climbs back up. Take the end that lies lower.
  private run({at,cut,n}: Rail, from: number): Exit {
    let best: Exit={index:from,dir:1,type:'sag',y:at[4*from+1]+at[4*from+3]}
    for (const dir of [-1,1]) {
      let low=at[4*from+1]+at[4*from+3], lowAt=from, exit: Exit | undefined
      for (let j=from+dir;!exit;j+=dir) {
        if (j<0 || j>=n) { exit={index:j-dir,dir,type:'end',y:0}; break }
        if (cut[j]) { exit={index:j-dir,dir,type:'cut',y:0}; break }
        const top=at[4*j+1]+at[4*j+3]
        if (this.shed.height(at[4*j],at[4*j+2])>top-.03) { exit={index:j,dir,type:'dive',y:0}; break }
        if (top<low) { low=top; lowAt=j }
        else if (top>low+HOP) exit={index:lowAt,dir,type:'sag',y:0}
      }
      exit.y=at[4*exit.index+1]+at[4*exit.index+3]
      // Both ends equally low: prefer the one that is not the way it came.
      if (exit.y<best.y-.01) best=exit
    }
    return best
  }

  // The strand under a falling thread, or against a stream on the ground.
  private strandAt(x: number, y: number, z: number, side: number, above: number, below: number, skip?: Rail) {
    if (!this.near.length) return
    let found: Grip | undefined
    const nearest=new Map<Rail,[number,number]>()
    this.around(x,z,(r,k)=>{
      if (r===skip) return
      const {at}=r, size=at[4*k+3], d=hypot(x-at[4*k],z-at[4*k+2]), dy=y-at[4*k+1]
      if (d>=size+side || dy>size+above || dy<-size-below) return
      const known=nearest.get(r), gap=d+.4*abs(dy)
      if (!known || gap<known[1]) nearest.set(r,[k,gap])
    })
    for (const [r,[k]] of nearest) {
      const exit=this.run(r,k)
      if (!found || exit.y<found.exit.y) found={rail:r,index:k,exit}
    }
    return found
  }

  private route(source: Source, c: Draft) {
    const standing=new Map<number,Map<number,number>>()
    let {x,y,z,hx,hz}=source
    if (source.lead) for (const [u,v,w] of source.lead) c.add(u,v,w,FALL,hx,0,hz,0,1.2)
    let vx=hx*source.speed, vy=0, vz=hz*source.speed
    let end: End='thin', bloom: Drinker | undefined, left: Rail | undefined
    let airborne=true, ashore=0

    trace: for (let turns=0;turns<48 && c.n<LONGEST;turns++) {
      let grip: Grip | undefined
      if (airborne) {
        // Free fall. Leave the lip with the speed it had on the way there.
        const from=y
        c.add(x,y,z,FALL,hx,0,hz,0,hypot(vx,vy,vz))
        for (let k=0;;k++) {
          const dt=min(.05,.26/max(1,hypot(vx,vy,vz)))
          const before=y
          vy-=PULL*dt
          x+=vx*dt; y+=vy*dt; z+=vz*dt
          for (const b of this.drinkers) {
            const mouth=b.y+b.lift+BUD
            if (b===source.from || before<mouth || y>=mouth || hypot(x-b.x,z-b.z)>CROWN) continue
            // On between the petals, down to the pad in their middle.
            for (let k=0;k<=6;k++) {
              const t=k/6
              c.add(x+(b.x-x)*t*t,mouth-(BUD-.66)*t,z+(b.z-z)*t*t,FALL,hx,0,hz,0,2-vy)
            }
            c.falls.push({node:c.n-1,x:b.x,y:mouth-BUD+.66,z:b.z,force:min(1,(from-y)*.28),strand:true})
            end='crown'; bloom=b
            break trace
          }
          // Clear of the shoulder it slipped off. A lower turn of the same
          // spiral may catch it again.
          if (from-y>1) left=undefined
          grip=this.strandAt(x,y,z,-.02,0,0,left)
          if (grip) {
            const {at}=grip.rail, i=4*grip.index
            y=max(y,at[i+1])
            c.add(x,y,z,FALL,hx,0,hz,0,-vy)
            c.falls.push({node:c.n-1,x,y,z,force:min(1,(from-y)*.28),strand:true})
            break
          }
          const h=this.shed.height(x,z)
          if (h!==h) { end='edge'; break trace }
          if (y<=h || k>400) {
            y=h
            c.add(x,y,z,FALL,hx,0,hz,0,-vy)
            if (from-y>.3) c.falls.push({node:c.n-1,x,y,z,force:min(1,(from-y)*.28),strand:false})
            airborne=false
            break
          }
          c.add(x,y,z,FALL,hx,0,hz,0,hypot(vx,vy,vz))
        }
      }

      if (!airborne) {
        // Over the ground: swing down the fall line, fill what has no outlet.
        const H=(u: number, v: number)=>this.ground(u,v)
        y=this.shed.height(x,z)
        let since=0
        while (c.n<LONGEST) {
          for (const b of this.drinkers) {
            const d=hypot(x-b.x,z-b.z)
            if (d>=ROOTS || abs(y-b.y)>1.5) continue
            if (b===source.from) { end='thin'; break trace }
            // The last steps, in between the toes of the stalk.
            for (let k=0;k<5;k++) {
              const t=k/5*(1-.42/max(.42,d))
              c.add(x+(b.x-x)*t,this.shed.height(x+(b.x-x)*t,z+(b.z-z)*t),z+(b.z-z)*t,GROUND,0,1,0,0,1.2)
            }
            x+=(b.x-x)*(1-.42/max(.42,d)); z+=(b.z-z)*(1-.42/max(.42,d))
            end='root'; bloom=b
            break trace
          }
          if (since>.9) left=undefined
          grip=this.strandAt(x,y,z,.26,.34,.3,left)
          if (grip && grip.exit.y<y-.14 && abs(grip.exit.index-grip.index)>1) break
          grip=undefined
          // Open water is level. Glide out on what momentum is left, unless
          // somebody has dug a channel into the shallows.
          const still=openWater(this.land,x,z)
          if (still!==undefined && abs(y-still)<.1) {
            if ((ashore+=STEP)>2.7) { end='sea'; break trace }
            c.add(x,y,z,GROUND,0,1,0,0,1.15)
            x+=hx*STEP; z+=hz*STEP
            const h=this.shed.height(x,z)
            if (h!==h) { end='edge'; break trace }
            y=h
            since+=STEP
            continue
          }
          ashore=0
          const e=.29, ax=(H(x+e,z)-H(x-e,z))/(2*e), az=(H(x,z+e)-H(x,z-e))/(2*e), m=hypot(ax,az)
          if (m!==m) { end='edge'; break trace }
          const here=H(x,z)
          if (m>.004) {
            const turn=min(1,.3+1.9*m)
            hx=hx*(1-turn)-ax/m*turn; hz=hz*(1-turn)-az/m*turn
            const l=hypot(hx,hz) || 1
            hx/=l; hz/=l
          }
          let nx=x+hx*STEP, nz=z+hz*STEP, next=H(nx,nz)
          if (!(next<here-.0005) && m>.002) {
            nx=x-ax/m*STEP; nz=z-az/m*STEP; next=H(nx,nz)
            if (next<here-.0005) { hx=-ax/m; hz=-az/m }
          }
          if (next<here-.0005) {
            c.add(x,y,z,GROUND,0,1,0,0,max(1.15,min(4.4,1.2+3.7*sqrt((here-next)/STEP))))
            x=nx; z=nz; y=this.shed.height(x,z)
            since+=STEP
            continue
          }
          // A pond may well spread around the roots it was dammed up for.
          const flood=this.shed.flood(x,z,standing,this.near.length ? this.wall : undefined,(u,v,h)=>{
            // The first wet lattice node may already touch a root even
            // though the continuous incoming point is just outside it.
            for (const b of this.drinkers) {
              if (b===source.from || abs(h-b.y)>=1.5 || (u-b.x)**2+(v-b.z)**2>=ROOTS*ROOTS) continue
              bloom=b
              return true
            }
            return false
          })
          if (!flood) { end='edge'; break trace }
          const {pond,route,spills,drunk}=flood
          const pool=pond.depth>.06 && pond.nodes.length>7 ? POND : GROUND
          if (pool===POND) c.ponds.push(pond)
          c.add(x,y,z,GROUND,0,1,0,0,1.2)
          if (!spills) {
            c.add(route[0]*NODE,pond.level,route[1]*NODE,pool,0,1,0,0,1)
            end='pond'
            break trace
          }
          for (let i=2;i<route.length;i+=2) {
            x=route[i]*NODE; z=route[i+1]*NODE
            if (i<route.length-2 || drunk) c.add(x,max(pond.level,this.shed.height(x,z)),z,pool,0,1,0,0,1.15)
          }
          if (drunk) {
            x=route[route.length-2]*NODE; z=route[route.length-1]*NODE
            y=max(pond.level,this.shed.height(x,z))
            end='root'
            break trace
          }
          // Only an overflowing pond can affect another one down this run.
          // Keep lattice coordinates numeric, even far from the origin.
          for (let i=0;i<pond.nodes.length;i+=2) {
            const row=pond.nodes[i+1]
            let wet=standing.get(row)
            if (!wet) standing.set(row,wet=new Map())
            wet.set(pond.nodes[i],pond.level)
          }
          const i=route.length-2
          const dx=route[i]-route[max(0,i-4)], dz=route[i+1]-route[max(1,i-3)], l=hypot(dx,dz) || 1
          hx=dx/l; hz=dz/l
          y=this.shed.height(x,z)
          since+=.3*i/2
        }
        if (!grip) break
      }

      if (grip) {
        // Along the crest of a strand to its lowest reachable point.
        const {rail:r,index,exit}=grip, {at,pigment}=r
        const dir=exit.dir
        const frame=(k: number) => {
          const a=4*max(0,k-1), b=4*min(r.n-1,k+1)
          let tx=(at[b]-at[a])*dir, ty=(at[b+1]-at[a+1])*dir, tz=(at[b+2]-at[a+2])*dir
          const l=hypot(tx,ty,tz) || 1
          tx/=l; ty/=l; tz/=l
          let nx=-tx*ty, ny=1-ty*ty, nz=-tz*ty
          const s=hypot(nx,ny,nz)
          if (s<.12) { nx=-hx; ny=.1; nz=-hz } else { nx/=s; ny/=s; nz/=s }
          return [tx,ty,tz,nx,ny,nz]
        }
        for (let k=index;;k+=dir) {
          const i=4*k, size=at[i+3], [tx,ty,tz,nx,ny,nz]=frame(k)
          c.add(at[i]+nx*size,at[i+1]+ny*size,at[i+2]+nz*size,STRAND,nx,ny,nz,1/size,
            max(1.3,min(4.6,1.5+3.3*sqrt(max(0,-ty)))))
          c.soak(pigment,GAP)
          const flat=hypot(tx,tz)
          if (flat>.05) { hx=tx/flat; hz=tz/flat }
          if (k===exit.index) break
        }
        const i=4*exit.index, size=at[i+3], cx=at[i], cy=at[i+1], cz=at[i+2]
        const [tx,ty,tz,nx,ny,nz]=frame(exit.index)
        left=r
        if (exit.type==='dive') {
          x=cx+hx*.3; z=cz+hz*.3
          airborne=false
          ashore=0
          continue
        }
        // Round the end cap, or slip over one shoulder where a strand sags.
        const sag=exit.type==='sag'
        const sx=sag ? ty*nz-tz*ny : tx, sy=sag ? tz*nx-tx*nz : ty, sz=sag ? tx*ny-ty*nx : tz
        const turn=sag ? PI : .62*PI
        for (let k=1;k<=(sag ? 5 : 3);k++) {
          const a=turn*k/(sag ? 5 : 3), u=sin(a), v=cos(a)
          x=cx+size*(sx*u+nx*v); y=cy+size*(sy*u+ny*v); z=cz+size*(sz*u+nz*v)
          c.add(x,y,z,STRAND,sx*u+nx*v,sy*u+ny*v,sz*u+nz*v,1/size,1.5)
        }
        const h=this.shed.height(x,z)
        if (h!==h) { end='edge'; break }
        airborne=y>h+.22
        if (!airborne) { x+=hx*.2; z+=hz*.2 }
        const speed=sag ? .12 : 1.15
        vx=hx*speed; vy=-.4; vz=hz*speed
        ashore=0
      }
    }
    if (end!=='crown' && end!=='edge') c.add(x,end==='pond' && c.ponds.length ? c.ponds[c.ponds.length-1].level : y,z,
      end==='pond' ? POND : GROUND,0,1,0,0,1.2)
    return {end,bloom,hx,hz}
  }

  // Relax the actual path even on a trial run. Use the draft's up vectors
  // as scratch space for the sideways swing before seating it on the skin.
  private settle(c: Draft) {
    const {n,at}=c
    const loose=(i: number)=>c.kind[i]===GROUND || c.kind[i]===POND
    for (let pass=0;pass<7;pass++) {
      let px=at[0], pz=at[2]
      for (let i=1;i<n-1;i++) {
        const qx=at[3*i], qz=at[3*i+2]
        if (loose(i-1) && loose(i) && loose(i+1)) {
          at[3*i]=.25*px+.5*qx+.25*at[3*i+3]
          at[3*i+2]=.25*pz+.5*qz+.25*at[3*i+5]
        }
        px=qx; pz=qz
      }
    }
    // On gentle ground a stream swings from side to side. Never at the points
    // where something else takes over, and never out of a dug channel.
    let along=0
    for (let i=2,since=0;i<n-2;i++) {
      if (c.kind[i]!==GROUND) { since=0; continue }
      const d=hypot(at[3*i]-at[3*i-3],at[3*i+2]-at[3*i-1])
      along+=d; since+=d
      let left=0
      for (let k=i;k<min(n-1,i+7) && left<1.3;k++) {
        if (c.kind[k+1]!==GROUND) break
        left+=hypot(at[3*k+3]-at[3*k],at[3*k+5]-at[3*k+2])
      }
      const tx=at[3*i+3]-at[3*i-3], tz=at[3*i+5]-at[3*i-1], l=hypot(tx,tz)
      if (l<1e-6) continue
      const swing=.15*min(1,since/1.3)*min(1,left/1.3)*(sin(1.7*along+.9*sin(.61*along))+.3*sin(4.1*along))
      c.up[3*i]=-tz/l*swing; c.up[3*i+2]=tx/l*swing
    }
    for (let i=2;i<n-2;i++) if (c.kind[i]===GROUND) { at[3*i]+=c.up[3*i]; at[3*i+2]+=c.up[3*i+2] }
  }

  // An unfed bud needs a stream that *almost* reaches it. Sample the bed
  // again only at the closest approach; normals, colour and time are unused.
  probe(source: Source, x: number, z: number) {
    const c=new Draft(), {end}=this.route(source,c)
    if (end==='root' || end==='crown') return
    this.settle(c)
    const {at,kind,n}=c
    let miss=Infinity, length=0, near=0
    for (let i=0;i<n;i++) {
      if (i) length+=hypot(at[3*i]-at[3*i-3],at[3*i+2]-at[3*i-1])
      if (kind[i]!==GROUND) continue
      const gap=hypot(at[3*i]-x,at[3*i+2]-z)
      if (gap<miss) { miss=gap; near=3*i }
    }
    const h=this.shed.height(at[near],at[near+2])
    return {miss,length,height:h===h ? h : at[near+1]}
  }

  trace(source: Source): Course {
    const c=new Draft(source.dye), {end,bloom,hx,hz}=this.route(source,c)
    const {n}=c, up=Float32Array.from(c.up)
    this.settle(c)
    const at=Float64Array.from(c.at), time=new Float32Array(n)
    for (let i=0;i<n;i++) {
      if (c.kind[i]===GROUND) {
        const u=at[3*i], v=at[3*i+2], e=.3
        const h=this.shed.height(u,v)
        if (h===h) at[3*i+1]=h
        const gx=(this.shed.height(u+e,v)-this.shed.height(u-e,v))/(2*e)
        const gz=(this.shed.height(u,v+e)-this.shed.height(u,v-e))/(2*e)
        if (gx===gx && gz===gz) {
          const l=1/sqrt(1+gx*gx+gz*gz)
          up[3*i]=-gx*l; up[3*i+1]=l; up[3*i+2]=-gz*l
        }
      }
      if (i) {
        const d=hypot(at[3*i]-at[3*i-3],at[3*i+1]-at[3*i-2],at[3*i+2]-at[3*i-1])
        time[i]=time[i-1]+d/max(.6,.5*(c.speed[i]+c.speed[i-1]))
      }
    }
    return {n,at,up,kind:Uint8Array.from(c.kind),curve:Float32Array.from(c.curve),time,
      dye:Float32Array.from(c.dye),ponds:c.ponds,falls:c.falls,end,bloom,hx,hz}
  }
}

// Nodes two courses have in common, counted from the source. Paint that is
// already on its way does not start again when the far end is redirected.
export function shared(a: Course, b: Course) {
  const n=min(a.n,b.n)
  let i=0
  while (i<n && a.kind[i]===b.kind[i] &&
    abs(a.at[3*i]-b.at[3*i])+abs(a.at[3*i+1]-b.at[3*i+1])+abs(a.at[3*i+2]-b.at[3*i+2])<.09) i++
  return i
}
