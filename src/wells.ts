import { Vector3 } from 'three'
import { species } from './collection'
import { coastalPass, HONEYWOOD, PLOT_RADIUS, tidalSite, woodlandWeight, type Land } from './habitat'
import { home, type Journal } from './journal'
import { wildflowers } from './meadow'
import { openWater } from './relief'
import { BUD, dyes, type Drinker, type Dye, type Rills, type Source } from './rill'
import type { Point } from './sculpt'
import { CELL, cellOf, coastline, coastStart, hash, keyOf, OPAL_GROTTO, PETAL_DRIFT } from './space'
import type { Watershed } from './watershed'
import type { World } from './world'

const { abs, cos, floor, hypot, max, min, PI, sin }=Math
const TAU=2*PI
const up=new Vector3(0,1,0), eye=new Vector3(), ray=new Vector3()

export const LIP=1.72      // height of a spring's spout over the ground
export const THROW=.78     // and how far it leans out
export const STALK=4.3     // a bloom fed at the root rises this much

// A spring, the way it leans, and how much taller than usual it has grown.
export interface Font { x: number; z: number; hx: number; hz: number; tall: number }
// A pale place: one bloom asleep, and a spring whose paint just misses it. A
// second bloom nearby has no spring of its own. It can only drink what the
// first one lets go. Only the plan is kept; heights are those of the moment.
export interface Site {
  id: string
  x: number; z: number       // the sleeping bloom
  rise: number               // room for its stalk
  font?: Font
  kin?: Site
  lip?: number               // overflow bearing; old flowers follow the incoming paint
}

// Out of the throat, over the lip and down. The lip leans out by THROW.
export function outlet({x,z,hx,hz,tall}: Font, y: number, dye: Dye=dyes.nectar): Source {
  const lead=[[-.02,1.83],[.2,1.86],[.42,1.79],[THROW-.14,LIP+.03]].map(([a,h]): Point=>[x+a*hx,y+tall+h,z+a*hz])
  return {x:x+hx*THROW,y:y+tall+LIP,z:z+hz*THROW,hx,hz,speed:.75,dye,lead}
}

// A bloom fed at the roots climbs towards the height its paint came from.
export const climb=(room: number, head: number)=>max(1.5,min(room,.45+.6*head))

// Species and local dye are independent. Keep the historic species of
// bloomed plants: even changing the petal count could divert a saved spill.
export type Breed = 'tulip' | 'prism' | 'air' | 'echo' | 'glide' | 'chime'

// What stands here and what its spring gives, from the place alone.
export function nature(land: Land, {id,x,z}: Site): { breed: Breed; dye: Dye } {
  const {seed,end}=land
  if (woodlandWeight(seed,x,z)>.35) return {breed:'air',dye:dyes.hibiscus}
  const near=land.nearest(x,z)
  const cove=end && abs(x+2*CELL)<44 && z<60 && z>CELL*(end-2) ? coastline[max(0,floor(-z/(2*CELL)))] :
    near?.length && hypot(near.x-x,near.z-z)<46 ? near.kind : undefined
  if (cove) {
    if (cove==='crystal' || cove==='pearl' || cove==='grotto') return {breed:'prism',dye:dyes.opal}
    if (cove==='drift' || cove==='nocturne') return {breed:'air',dye:dyes.jade}
    if (cove==='harps' || cove==='citrine') return {breed:'prism',dye:dyes.hibiscus}
    if (cove==='bells') return {breed:'air',dye:dyes.lagoon}
    if (cove==='lantern') return {breed:'air',dye:dyes.nectar}
    return {breed:'tulip',dye:cove==='amber' ? dyes.lagoon : dyes.nectar}
  }
  if (seed===OPAL_GROTTO && hypot(x,z-2*CELL)<46) return {breed:'prism',dye:dyes.opal}
  if (seed===PETAL_DRIFT && hypot(x+2*CELL,z)<46) return {breed:'air',dye:dyes.jade}
  if (id==='0,0') return {breed:'tulip',dye:dyes.nectar}
  const key=hash(seed^0x77a1,...id.replace('+','').split(',').map(Number) as [number,number])
  if (key%5===0) return {breed:'prism',dye:dyes.opal}
  if (key%5===1) return {breed:'air',dye:dyes.jade}
  return {breed:'tulip',dye:[dyes.nectar,dyes.hibiscus,dyes.lagoon][(key>>>8)%3]}
}

// Neighbours share their paint, not their silhouette. The choir's second
// bud also offers a double jump in a world with a historic tulip in the cove.
const nextBloom: Record<Breed,Breed>={air:'tulip',echo:'chime',glide:'prism',prism:'glide',chime:'echo',tulip:'air'}
export function variety(land: Land, site: Site, native: Breed, parent?: Breed): Breed {
  if (parent) return nextBloom[parent]
  if (site.id==='1,-1') return 'chime'
  if (site.id==='0,0') return 'echo'
  if (site.id==='0,-2') return 'glide'
  if (site.id==='2,0') return native
  const {x,z}=site, key=hash(land.seed^0x4be2,cellOf(x),cellOf(z))
  const near=land.nearest(x,z)
  if (near && hypot(x-near.x,z-near.z)<44) {
    if (near.kind==='bells' || near.kind==='harps') return 'chime'
    if (near.kind==='ribbon' || near.kind==='drift') return 'glide'
    if (near.kind==='lantern') return 'echo'
  }
  if (native==='prism') return native
  const v=key%7
  return v===0 ? 'echo' : v===1 ? 'glide' : v===2 ? 'chime' : native
}

type Spot = [x: number, z: number, reach: number]
interface Quest { id: string; key: number; spots: Spot[]; first: boolean }

// One place in most squares of 64 metres, plus one near every arrival. The
// named coves stay as they are: theirs lies in the pass behind the bay.
export function quest(land: Land, i: number, j: number): Quest | undefined {
  const {seed}=land
  const id=keyOf(i,j), key=hash(seed^0x3b1d77,i,j)
  const place=(first: boolean, ...spots: Spot[]): Quest => ({id,key,spots,first})
  const x=i*CELL, z=j*CELL, coast=coastStart(seed)
  if (!i && !j) return place(true,[0,-18.8,4.2])
  if (coast) {
    const start=-2*coastline.indexOf(coast)
    if (i===-2 && (j===start-1 || j===start+1)) return place(true,[x,z,10])
    if (coastalPass(seed,i,j)) return key%3 ? place(false,[x,z,10]) : undefined
  } else if (seed===PETAL_DRIFT && i===-2 && !j) return place(true,[x+10,8.6,3.4],[x-10,8.6,3.4])
  else if (seed===OPAL_GROTTO && !i && j===2) return place(true,[9.4,z+9.4,3.4],[-9.4,z+9.4,3.4])
  else if (seed!==HONEYWOOD && !i && j===-2) return place(true,[1,-61,9],[-3,-70,9])
  if (i===2 && !j) return place(true,[x+3,-8,8],[x-6,-6,8])
  if (i===1 && j===-1) return place(true,[x,z,9])
  // Search the flanks of a generated inlet. A fall there can reach the
  // mirror or the bloom, without replacing its floating or playable centre.
  const basin=land.area(i,j).core
  if (basin?.length) {
    // Some shores are left to the harps, shells or floating pads. On
    // others a stream enters from a side valley, not always stage right.
    if (i===-2 && !j && (basin.kind==='nocturne' || basin.kind==='citrine')) {
      return place(true,[x+3,19,5.4],[x+3,-19,5.4])
    }
    if (key%4===1) return
    const side=key&8 ? 1 : -1, rear=key&16 ? 1 : -1
    const dx=side*(basin.wide ? 5 : 21), dz=rear*(basin.wide ? 21 : 5)
    return place(false,[x+dx,z+dz,6.1],[x-dx,z-dz,6.1])
  }
  if (max(abs(i),abs(j))<2 || tidalSite(land,i,j) || land.end && i===-2 && j<=1 && j>=land.end) return
  const square=hash(seed^0x51c6e3,floor(i/2),floor(j/2))
  if ((i&1)!==(square&1) || (j&1)!==(square>>>1&1) || (square>>>2)%6===0) return
  const a=(key&1023)/1023*TAU
  return place(false,[x,z,9],[x+11*cos(a),z+11*sin(a),8],[x-11*cos(a),z-11*sin(a),8])
}

// Blooms that are already there, and how near any running paint comes.
export interface Neighbours {
  readonly drinkers: Drinker[]
  gap(x: number, z: number): number
}

// The search looks at the landscape as it stands. An untouched world gives the
// same answer to everybody; once somebody has built here, the plan is pinned.
export class Prospector {
  // Where somebody may be standing before anything else has loaded: the first
  // step into each of the worlds, and the last one taken in this one.
  private readonly arrivals: [number,number][]=[[home.x,home.z],[15.25,-56.5],[2*CELL,7.1],[0,2*CELL+10.7]]

  constructor(private readonly world: World, private readonly journal: Journal,
    private readonly shed: Watershed, private readonly rills: Rills, private readonly others: Neighbours) {
    for (let k=0;k<coastline.length;k++) this.arrivals.push([-2*CELL,10.7-2*CELL*k])
    if (journal.visit) this.arrivals.push([journal.visit.x,journal.visit.z])
  }

  private slope(x: number, z: number, r: number) {
    const {shed}=this, y=shed.height(x,z)
    let steepest=0
    for (let k=0;k<6;k++) steepest=max(steepest,abs(shed.height(x+r*cos(k*TAU/6),z+r*sin(k*TAU/6))-y))
    return steepest/r
  }

  // Free height, and free space around the waist of whatever will stand here.
  private room(x: number, y: number, z: number, height: number, radius: number) {
    const {origin,shore}=this.world
    eye.set(x-origin.x,y+.35,z-origin.z)
    const top=shore.cast(eye,up,height,'wall')
    eye.y=y+1.15
    let blocked=0
    for (let k=0;k<8;k++) {
      const reach=shore.cast(eye,ray.set(cos(k*PI/4),0,sin(k*PI/4)),radius,'wall')
      if (reach<.62*radius) return 0
      if (reach<radius-.01 && ++blocked>2) return 0
    }
    return top+.35
  }

  private untouched(x: number, z: number, y: number, clear: number) {
    const {journal:{collection,strokes,land},world}=this
    // A bloom keeps its distance from the next place, a spring only its feet.
    if (collection.plotAt(x,z,PLOT_RADIUS+clear+2.2) || world.rootedAt(x,z,clear>1 ? 8 : 2.4)) return false
    if (clear>1 && this.others.gap(x,z)<3.2) return false
    for (const [u,v] of this.arrivals) if ((u-x)**2+(v-z)**2<4.6**2) return false
    for (let a=-1;a<=1;a++) for (let b=-1;b<=1;b++) {
      const key=keyOf(cellOf(x)+a,cellOf(z)+b), cell=world.cells.get(key)
      // Common plants make way under the sepals. Keep the rare ones in reach.
      if (cell) for (const flower of wildflowers(land,cell)) {
        if (flower.mesh || species[flower.kind].tier<2) continue
        const p=cell.surfaces[0].mesh.geometry.getAttribute('position')
        if ((cell.x+p.getX(flower.vertex)-x)**2+(cell.z+p.getZ(flower.vertex)-z)**2<1.9**2) return false
      }
      const planted=collection.planted.get(key)
      if (planted) for (const {at} of planted) if (at && (at.x-x)**2+(at.z-z)**2<2.4**2) return false
    }
    // Leave a player's own bridge or statue standing in its own space.
    for (const {kind,points} of strokes) {
      if (kind!=='pour') continue
      for (const p of points) if ((p[0]-x)**2+(p[2]-z)**2<(clear+2.1)**2 && abs(p[1]-y)<9) return false
    }
    return true
  }

  *search(q: Quest): Generator<undefined,Site | undefined> {
    for (let k=0;k<q.spots.length;k++) {
      const site=yield* this.look(q,k)
      if (!site) continue
      if (q.first || q.key%5<3) site.kin=yield* this.relative(site,q.key)
      if (site.kin) site.lip=Math.atan2(site.kin.z-site.z,site.kin.x-site.x)
      return site
    }
  }

  // Somewhere a strand from the top of the first bloom can reach, in plain
  // sight of it, and out of the way of the spring's own stream.
  private *relative({id,x,z,rise,font}: Site, key: number): Generator<undefined,Site | undefined> {
    const {shed,rills,journal:{strokes,land},world:{shore,origin}}=this
    shed.begin()
    const base=shed.height(x,z), away=Math.atan2(z-font!.z,x-font!.x)
    const lift=climb(rise,shed.height(font!.x,font!.z)+LIP+font!.tall-base)
    let best: Site | undefined, least=Infinity
    for (let n=0;n<44;n++) {
      const a=away+(n&1 ? 1 : -1)*(.35+.052*n), r=10.6+6.2*(hash(key,n,71)/4294967296)
      const u=x+r*cos(a), v=z+r*sin(a)
      // The middle of a cove belongs to whatever already floats there.
      if (openWater(land,u,v)!==undefined) continue
      shed.begin()
      const y=shed.height(u,v)
      // The overflow has already fallen to the *ground* before it can
      // enter a channel. The next roots must be level or downhill.
      if (!(y>base-7 && y<base+.12)) continue
      const lean=this.slope(u,v,1.7)
      if (!(lean<.62)) continue
      const cost=1.9*lean+.19*abs(r-12.6)+.22*max(0,y-base)+.05*max(0,base-y)+.9*(hash(key,n,83)/4294967296)
      if (cost>=least) continue
      const room=this.room(u,y,v,BUD+STALK+3.4,2.8)
      yield
      if (room<BUD+3 || !this.untouched(u,v,y,1.5)) continue
      eye.set(x-origin.x,base+lift+1.9,z-origin.z)
      ray.set(u-x,y+BUD+1-eye.y,v-z)
      const reach=ray.length()
      shore.cast(eye,ray.divideScalar(reach),reach,'wall')
      if (shore.target) continue
      // A pool can reach well past the nearest node of a narrow stream.
      rills.survey(strokes,x,z,34,[{x:u,y,z:v,lift:0}])
      const foot=shed.height(font!.x,font!.z)
      const run=rills.probe(outlet(font!,foot),u,v)
      if (!run || run.miss<2.6) continue
      least=cost
      best={id:id+'+',x:u,z:v,rise:min(STALK,room-BUD-1.7)}
    }
    return best
  }

  // Yields between samples, so a search never costs a visible frame.
  private *look({id,key,spots,first}: Quest, spot: number): Generator<undefined,Site | undefined> {
    const {shed,rills,journal:{strokes}}=this, [qx,qz,reach]=spots[spot]
    const pick=(n: number, k: number) => hash(key+spot*977,n,k)/4294967296
    const beds: {x: number; y: number; z: number; lift: number; rise: number; cost: number}[]=[]
    for (let n=0;n<56;n++) {
      const r=reach*Math.sqrt((n+.5)/56), a=n*2.39996+pick(1,1)*TAU
      const x=qx+r*cos(a), z=qz+r*sin(a)
      shed.begin()
      const y=shed.height(x,z)
      if (y!==y) continue
      const lean=this.slope(x,z,1.7)
      if (!(lean<.6)) continue
      const room=this.room(x,y,z,BUD+STALK+3.4,3)
      yield
      if (room<BUD+3.4 || !this.untouched(x,z,y,1.6)) continue
      const rise=min(STALK,room-BUD-1.9)
      beds.push({x,y,z,lift:0,rise,cost:.09*r+(first ? 1.3 : 2.7)*lean+.5*(STALK-rise)+.7*pick(n,2)})
    }
    beds.sort((a,b)=>a.cost-b.cost)
    // At an entry, teach with one short gesture. Further out, some
    // springs call for a longer curve across the slope.
    const gap=first ? 4.3 : 3.5+5.7*pick(0,6), headroom=first ? 4 : 1+6*pick(0,7)
    let best: Site | undefined, least=Infinity
    // All penalties are non-negative. Even a perfect stream cannot save
    // a bed (sorted by cost) or a spout already more costly than the best.
    for (let i=0;i<min(beds.length,first ? 12 : 7);i++) {
      const bed=beds[i]
      if (bed.cost>=least) break
      rills.survey(strokes,bed.x,bed.z,34,[bed,...this.others.drinkers])
      for (let n=0;n<26;n++) {
        const a=n*2.39996+pick(3,3)*TAU, d=7.8+10*pick(n,4)
        const distanceCost=.1*abs(d-12)
        if (bed.cost+distanceCost>=least) continue
        const sx=bed.x+d*cos(a), sz=bed.z+d*sin(a)
        shed.begin()
        const y=shed.height(sx,sz), head=y-bed.y, heightCost=.3*abs(head-headroom)
        if (!(head>.15 && head<8.4) || bed.cost+distanceCost+heightCost>=least || !(this.slope(sx,sz,.8)<1)) continue
        const e=1.1
        let hx=shed.height(sx-e,sz)-shed.height(sx+e,sz), hz=shed.height(sx,sz-e)-shed.height(sx,sz+e)
        const l=hypot(hx,hz)
        if (!(l>.02)) continue
        hx/=l; hz/=l
        // A taller spring on level ground gives the stalk room to rise.
        const tall=max(0,BUD+1.7-LIP-head), room=this.room(sx,y,sz,3.6+tall,1.5)
        yield
        if (room<3.4+tall || !this.untouched(sx,sz,y,.9)) continue
        const font={x:sx,z:sz,hx,hz,tall}, run=rills.probe(outlet(font,y),bed.x,bed.z)
        if (!run) continue
        const {miss,length,height}=run
        // Close enough to see that it nearly gets there. A stream that passes
        // below would need a pump, not a channel.
        if (miss<2.9 || miss>max(8.2,gap+2) || height-bed.y<-.12) continue
        const cost=bed.cost+.62*abs(miss-gap)+distanceCost+heightCost+(length<9 ? 1.6 : 0)
        if (cost>=least) continue
        least=cost
        best={id,x:bed.x,z:bed.z,rise:bed.rise,font}
      }
      if (least<(first ? 1.3 : 2.6)) break
    }
    return best
  }
}
