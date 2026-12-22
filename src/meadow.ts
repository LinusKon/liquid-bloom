import { MathUtils, Triangle, Vector3, type Color } from 'three'
import { CAPACITY, species, type Cutting, type Flower, type GardenPlot, type Planting, type Sap } from './collection'
import type { Flora } from './flora'
import type { Mass } from './form'
import { woodlandWeight, type Land } from './habitat'
import { bedVertex, relief } from './relief'
import type { Soil } from './soil'
import { CELL, hash, keyOf } from './space'
import type { Springs } from './springs'
import type { Walk } from './walk'
import type { Animal } from './wildlife'
import type { Cell, World } from './world'

const { abs, cos, min, max, sin }=Math
const down=new Vector3(0,-1,0)
const a=new Vector3(), b=new Vector3(), c=new Vector3()
const point=new Vector3(), along=new Vector3(), eye=new Vector3()
const PLANT_GAP=.66
const GIFT_SIZE=.87

interface Sprout extends Flower { mesh: number; vertex: number }

// Related plants share a colour patch. A rare sport can interrupt the patch,
// never multiply through it. Read unedited habitat, not today's garden level.
const shade={common:[7,3,7,0,6],uncommon:[9,10,2,9,4],rare:11}
const shore={common:[1,0,3,1,6],uncommon:[8,2,8,4],rare:12}
const slope={common:[6,0,1,3,6],uncommon:[4,10,2,8],rare:13}

function nativeKind(cover: number, h: number, family: number, variant: number, founder: boolean) {
  const school=cover>.48 ? shade : h<8 ? shore : slope
  const roll=variant>>>16
  if (founder && roll<650) {
    if (cover>.9) return 14
    if (h>22) return 15
  }
  if (roll<3932) return school.rare
  const mix=(variant&3)===0 ? variant>>>2 : family
  const kinds=mix%100<32 ? school.uncommon : school.common
  return kinds[(mix>>>8)%kinds.length]
}

function gentleBank(land: Land, x: number, z: number, h: number) {
  return abs(relief(land,x+.52,z)-h)<.36 && abs(relief(land,x-.52,z)-h)<.36 &&
    abs(relief(land,x,z+.52)-h)<.36 && abs(relief(land,x,z-.52)-h)<.36
}

// Stable names come from the candidate, not from the order of successful
// placements. A harvested plant cannot rename its neighbours on re-entry.
const native = new WeakMap<Cell,Sprout[]>()
export function wildflowers(land: Land, cell: Cell) {
  const {seed}=land
  const patch=native.get(cell)
  if (patch) return patch
  const {x,z,wood,perch,site}=cell
  const prefix=keyOf(x/CELL,z/CELL)+':'
  const key=hash(seed^0x473152,x/CELL,z/CELL)
  const plants: Sprout[]=[]
  const add=(slot: number,kind: number,vertex: number,mesh=0)=> {
    plants.push({id:prefix+slot,kind,gene:hash(key,slot,x+7*z),mesh,vertex})
  }
  // Leave -1 to the original perches. Each new haven offers the matching
  // coast's rare variety below and its own mythic above, on separate slots.
  const coast=site==='crystal' ? 16 : site==='ribbon' ? 17 : site==='amber' ? 18 : 0
  const haven=site==='bells' ? 22 : site==='pearl' ? 23 : site==='lantern' ? 24 : 0
  if (coast) {
    add(-33,coast,bedVertex(-1.7,6.2))
    if (perch>=0) add(-34,coast+3,perch,1)
  } else if (haven) {
    add(-36,haven-6,bedVertex(-1.7,6.2))
    if (perch>=0) add(-37,haven,perch,1)
  } else if (perch>=0) add(-1,site==='drift' ? 12 : 5,perch,1)
  const bay=!x && !z, glade=x===2*CELL && !z
  if (bay || glade) {
    // Two small groups bracket the first walk. Leave both the visitor and
    // their first planting spot silhouetted against a quiet stretch of paint.
    const clusters=glade ? [
      [1.78,7.46,0],[-1.85,5.48,1],[-2.66,5.12,2],[2.71,3.68,3],[3.48,3.39,1],
      [-3.61,1.53,4],[-3.23,2.26,2],[-2.72,1.42,0],[1.14,-1.76,2],[1.92,-2.12,3],
      [-4.28,3.7,3],[3.5,7.5,4],[-3.68,7.89,0],[-4.21,7.22,0],[-4.38,6.78,2],
      [3.5,1.7,9],[4.4,1.6,7],[3.2,.6,10],[-1.72,-1.4,11],
    ] : [
      [1.02,6,0],[1.87,5.7,1],[-1.85,4.65,2],[-2.39,5.46,3],[-2.69,4.22,0],
      [2.17,2.75,1],[2.69,2.07,4],[3.52,2.04,0],[-2.45,8.29,0],[-3.29,8.79,2],
      [2.81,9.22,3],[3.22,8.36,1],[-1.37,-6.1,4],[1.67,-7,3],[2.1,-7.8,2],
      [-3.7,3.1,6],[-4.5,3.6,8],[.2,-7.7,12],
    ]
    for (let i=0;i<clusters.length;i++) {
      const [u,v,kind]=clusters[i]
      add(-2-i,kind,bedVertex(u,v))
    }
  }
  // A reliable, walkable find on each trail: behind the forest nest, on
  // the first pass, and under the high arch on the watershed respectively.
  const find=glade ? [14,-.86,-10.2] : !x && z===-CELL ? [13,1.45,4] :
    !x && z===-3*CELL ? [15,0,4] : undefined
  if (find) add(-32,find[0],bedVertex(find[1],find[2]))
  // A single windborne seed, never a whole colony. Reject it against the
  // original candidates (even if picked) rather than the edited terrain.
  const wind=hash(key,713,911)
  const sx=((wind&4095)/4095-.5)*24, sz=((wind>>>12&4095)/4095-.5)*24
  let sport=!site && !bay && !glade && !find && (wind>>>31)===0
  // A second, independent drift reaches even the oldest worlds. Stay in
  // the middle lane: outcrops check roots within 2.3 m of |x| >= 8 before
  // mounting their saved surfaces. New roots must never veto an old face.
  const drift=hash(key,397,641)
  const tx=((drift&4095)/4095-.5)*10, tz=((drift>>>12&4095)/4095-.5)*22
  let seedling=!site && !bay && !glade && !find && (drift>>>24)<42
  const count=wood ? 22 : 13
  for (let group=0;group<count;group++) {
    const k=hash(key,group,432), family=hash(key,group,113)
    const u0=((k&65535)/65535-.5)*27.5, v0=((k>>>16)/65535-.5)*27.5
    const n=wood ? 3+(k&1) : 2+(k&1)
    for (let j=0;j<n;j++) {
      const slot=group*4+j, variant=hash(k,j,239)
      const t=j*2.4+(k%483)*.013, dist=j ? .83+.21*j : 0
      const u=u0+cos(t)*dist, v=v0+sin(t)*dist
      if (bay && abs(u)<8 && v>-10 && v<10.5) continue
      if (glade && abs(u)<5.6 && v>-3 && v<9.1) continue
      if (find && (u-find[1])**2+(v-find[2])**2<1.8) continue
      if ((coast || haven) && (u+1.7)**2+(v-6.2)**2<2.56) continue
      const cover=woodlandWeight(seed,x+u,z+v), h=relief(land,x+u,z+v,cover)
      if (abs(relief(land,x+u+.42,z+v)-h)>.38 || abs(relief(land,x+u,z+v+.42)-h)>.38) continue
      const kind=nativeKind(cover,h,family,variant,j===0)
      add(slot,kind,bedVertex(u,v))
      if (sport && (u-sx)**2+(v-sz)**2<3.24) sport=false
      if (seedling && (u-tx)**2+(v-tz)**2<3.24) seedling=false
    }
  }
  if (sport) {
    const px=x+sx, pz=z+sz
    const cover=woodlandWeight(seed,px,pz), h=relief(land,px,pz,cover)
    if (gentleBank(land,px,pz,h)) {
      const native=cover>.48 ? 17 : h<10 ? 18 : 16
      add(-35,native+((wind>>>24&7)===0 ? 3 : 0),bedVertex(sx,sz))
      if (seedling && (sx-tx)**2+(sz-tz)**2<3.24) seedling=false
    }
  }
  if (seedling) {
    const px=x+tx, pz=z+tz
    const cover=woodlandWeight(seed,px,pz), h=relief(land,px,pz,cover)
    if (gentleBank(land,px,pz,h)) {
      const kind=cover>.48 ? 22 : h<10 ? 23 : 24
      add(-38,kind,bedVertex(tx,tz))
    }
  }
  native.set(cell,plants)
  return plants
}

function facePoint(mass: Mass, face: number) {
  const mesh=mass.mesh.geometry, p=mesh.getAttribute('position'), t=mesh.index!.array
  if (face+2>=t.length) return false
  a.fromBufferAttribute(p,t[face]); b.fromBufferAttribute(p,t[face+1]); c.fromBufferAttribute(p,t[face+2])
  return true
}

// Record barycentric coordinates on the *same triangle* as the marker. Use
// absolute positions for the journal, including beyond Float32 world range.
function seat(world: World, mass: Mass, face: number, where: Vector3): Planting {
  const {x,y,z}=where, site: Planting={x,y,z}
  if (mass.kind==='cast' || mass.kind==='bloom') return site
  const i=mass.x/CELL, j=mass.z/CELL
  const mesh=world.cells.get(keyOf(i,j))!.surfaces.indexOf(mass)
  point.copy(where).sub(world.origin).sub(mass.mesh.position)
  if (facePoint(mass,face) && Triangle.getBarycoord(point,a,b,c,along)) {
    site.pin={i,j,mesh,face,u:along.y,v:along.z}
  }
  return site
}

// The cell key owns the triangle, but not its current world transform. A
// drifting island can translate as well as tilt or deform under a pull.
export function pinAt(pin: NonNullable<Planting['pin']>, world: World, out: Vector3,
  cell=world.cells.get(keyOf(pin.i,pin.j))) {
  const mass=cell?.surfaces[pin.mesh]
  if (!mass || !facePoint(mass,pin.face)) return false
  out.copy(a).multiplyScalar(1-pin.u-pin.v).addScaledVector(b,pin.u).addScaledVector(c,pin.v)
    .add(mass.mesh.position).add(world.origin)
  return true
}

function openPath(walk: Walk, p: Vector3) {
  eye.copy(walk.local); eye.y+=.85
  along.subVectors(p,walk.world.origin).sub(eye)
  along.y+=.34
  const d=along.length()
  if (d<.38) return true
  walk.world.shore.cast(eye,along.multiplyScalar(1/d),d-.16,'solid')
  return !walk.world.shore.target
}

class Stem {
  readonly at=new Vector3()
  flower!: Flower
  scale=1
  yaw=0
  growth=1
}

interface Bloom { planted: number; drinking: number; before?: Sap }

// A wild plant that somebody's stream has raised on its bank.
export interface Seedling extends Flower { x: number; y: number; z: number; growth: number }

// Floating heads part for a body in the water, returning to their roots
// when it passes. Keep the picking position and the visible flower together.
function part(at: Vector3, x: number, y: number, z: number, amount: number) {
  const dx=at.x-x, dz=at.z-z, dy=at.y-y
  const wake=max(0,1-(dx*dx+dz*dz+dy*dy)/2.56)
  const drift=amount*wake*wake*wake
  at.x+=dx*drift
  at.z+=dz*drift
}

export class Meadow {
  private readonly onPour = new WeakMap<Planting,{y:number;revision:number}>()
  private readonly visible: Stem[]=[]
  private count=0
  private mount?: Mass
  private face=0
  private readonly blooms=new Map<Flower,Bloom>()
  private readonly splash=new Vector3()
  readonly spot=new Vector3()
  readonly normal=new Vector3(0,1,0)
  readonly closest=new Vector3()
  private carried?: { id: string; from: Vector3; growth: number; time: number }
  constructor(private readonly springs: Springs) {}
  swimmers: readonly Animal[]=[]
  focus?: Flower
  high=false
  room=false
  private site?: GardenPlot
  get inBed() { return !!this.site }
  get full() { return !!this.site && this.site.count>=CAPACITY }

  private rooted(at: Planting, cell: Cell, world: World) {
    const pin=at.pin
    if (pin && pinAt(pin,world,point,cell)) return
    let found=this.onPour.get(at)
    if (!found || found.revision!==world.revision) {
      // A remeshed or melted pedestal can disappear. Let its flower come to
      // rest on the surface immediately below, never on an overhead branch.
      const {origin,shore}=world
      point.set(at.x-origin.x,at.y+1.35,at.z-origin.z)
      shore.cast(point,down,100,'solid')
      found={y:shore.target ? shore.point.y : world.groundAt(at.x,at.z),revision:world.revision}
      this.onPour.set(at,found)
    }
    point.set(at.x,found.y,at.z)
  }

  private include(walk: Walk, flower: Flower, growth=1) {
    const {feet}=walk
    const d2=(point.x-feet.x)**2+(point.z-feet.z)**2
    const tier=species[flower.kind].tier
    const far=tier===3 ? 54 : tier===2 ? 38 : 31
    if (d2>=far*far) return
    const stem=this.visible[this.count] ??= new Stem()
    this.count++
    stem.at.copy(point)
    stem.flower=flower
    // Flat-backed blooms turn into the north wind, never billboard at the
    // eye. Radial crowns can present any side to the trail.
    const kind=flower.kind
    const broad=(kind>=14 && kind<=17) || kind===20 || kind===21 || kind===23
    stem.yaw=broad ? ((flower.gene&1023)-512)*.00112 : (flower.gene&1023)*.006135923
    let size=tier===3 ? 1.08 : .81+.32*(flower.gene>>>24)/255
    // A wild flower floats when a hollow fills. Bring the flowerhead
    // to the surface and tuck the stem away: it can still be picked.
    if (d2<400 && walk.world.floats.size && !('at' in flower)) {
      const wet=walk.world.afloat(point.x,point.z,point.y)-point.y
      if (wet>0) {
        const lift=1-MathUtils.smoothstep(d2,289,400)
        const tuck=MathUtils.smoothstep(wet,0,.19)*lift
        size*=1-.34*tuck
        stem.at.y+=wet*lift-.13*tuck
        part(stem.at,feet.x,feet.y,feet.z,tuck)
        for (const a of this.swimmers) part(stem.at,a.x,a.y,a.z,1.45*tuck*a.swim)
      }
    }
    stem.scale=size*(1-MathUtils.smoothstep(d2,(far-6)**2,far*far))
    stem.growth='mesh' in flower ? this.springs.growth(point) : growth
  }

  update(walk: Walk, active: boolean) {
    const {world,feet,journal:{collection,land},motion,controls}=walk
    this.count=0
    for (const [key,cell] of world.cells) {
      if (abs(cell.x-feet.x)>73 || abs(cell.z-feet.z)>73) continue
      for (const flower of wildflowers(land,cell)) {
        if (collection.picked.has(flower.id)) continue
        const {mesh}=cell.surfaces[flower.mesh]
        point.fromBufferAttribute(mesh.geometry.getAttribute('position'),flower.vertex)
        point.add(mesh.position).add(world.origin)
        if (!flower.mesh && world.rootedAt(point.x,point.z)) continue
        this.include(walk,flower)
      }
      const saved=collection.planted.get(key)
      if (saved) for (const flower of saved) {
        this.rooted(flower.at!,cell,world)
        this.include(walk,flower)
      }
    }
    for (const sprout of this.springs.seedlings) {
      if (sprout.growth<=0 || collection.picked.has(sprout.id)) continue
      point.set(sprout.x,sprout.y,sprout.z)
      this.include(walk,sprout,sprout.growth)
    }
    this.mount=this.focus=undefined
    this.site=undefined
    this.high=this.room=false
    if (!active || !motion.grounded || motion.sliding) return
    const dx=sin(controls.yaw), dz=-cos(controls.yaw)
    if (collection.bag.length) {
      this.aim(walk,dx,dz,.54)
      // A wild stem can already occupy the ring in a brand new garden.
      // Offer the other hand, but never move a planting out of the bed.
      if (!this.room && this.site && !this.full) this.aim(walk,dx,dz,-.38)
    }
    let best=Infinity
    for (let i=0;i<this.count;i++) {
      const {at,flower}=this.visible[i]
      const x=at.x-feet.x, y=at.y-feet.y, z=at.z-feet.z
      const d2=x*x+z*z
      // Saved cuttings can always be moved, even in a very old garden
      // where nobody has led the paint to a sleeping bloom yet.
      if (!walk.journal.awakened && !('at' in flower)) continue
      if (flower.kind===5 && d2<83 && y>1.5 && dx*x+dz*z>-.5) this.high=true
      // No picking the crown through the ground, from a jump, or through a
      // turned-back wall. Looking at a neighbour favours it over one behind.
      if (abs(y)>1.17 || d2>4.25 || d2+y*y>4.75 || this.visible[i].growth<1) continue
      const rank=d2+1.28*y*y-1.17*(dx*x+dz*z)
      if (rank>=best || !openPath(walk,at)) continue
      this.focus=flower
      this.closest.copy(at)
      best=rank
    }
  }

  private aim(walk: Walk, dx: number, dz: number, side: number) {
    const {local,world:{origin,shore},journal:{collection}}=walk
    point.set(local.x+dx*1.46-dz*side,local.y+1.03,local.z+dz*1.46+dx*side)
    shore.cast(point,down,2.55,'solid')
    if (!shore.target) return
    point.addVectors(shore.point,origin)
    const site=shore.target.kind==='bed' ? collection.plotAt(point.x,point.z) : undefined
    if (this.site && this.site!==site) return
    this.site=site
    this.mount=shore.target
    this.face=shore.triangle
    this.spot.copy(point)
    this.normal.copy(shore.normal)
    if (this.full || this.normal.y<=.53) return
    for (let i=0;i<this.count;i++) {
      const {at}=this.visible[i]
      if (abs(at.y-point.y)<.81 && (at.x-point.x)**2+(at.z-point.z)**2<PLANT_GAP*PLANT_GAP) return
    }
    this.room=openPath(walk,this.spot)
  }

  get hasSpot() { return this.mount!==undefined }

  gather(id: string, from: Vector3, growth: number, time: number) {
    this.carried={id,from:from.clone(),growth,time}
  }

  reset() {
    this.carried=undefined
    this.blooms.clear()
    this.focus=undefined
  }

  uproot(flower: Flower) {
    this.blooms.delete(flower)
  }

  // Only on planting and pearl impacts. Resolve pins afresh: two inputs can
  // land in the same frame, and a pulled bed can cross a cell boundary.
  private nearest(walk: Walk, p: Vector3, plot?: GardenPlot, skip?: Cutting) {
    const {world,journal:{collection}}=walk
    let limit=plot ? Infinity : 1.35**2, nearest: Cutting | undefined
    for (const [key,cell] of world.cells) {
      const patch=collection.planted.get(key)
      if (!patch) continue
      for (const flower of patch) {
        const at=flower.at!
        if (flower===skip || at.pin?.mesh!==0) continue
        if (plot && collection.plotAt(at.x,at.z)!==plot) continue
        if (!pinAt(at.pin,world,point,cell)) continue
        const d2=p.distanceToSquared(point)
        if (d2<=limit) { nearest=flower; limit=d2 }
      }
    }
    return nearest
  }

  feed(walk: Walk, soil: Soil, x: number, y: number, z: number, dye: Color) {
    const flower=this.nearest(walk,this.splash.set(x,y,z))
    if (!flower) return
    const before=flower.sap
    flower.sap=[dye.r,dye.g,dye.b]
    walk.journal.collection.save()
    if (!walk.reduced) {
      const drinking=walk.time+soil.run(walk,flower,this.splash)
      const planted=this.blooms.get(flower)?.planted ?? -Infinity
      this.blooms.set(flower,{planted,drinking,before})
    }
    walk.sound.cue('bloom',.42)
  }

  plant(walk: Walk, flower: Cutting, soil: Soil) {
    const at=seat(walk.world,this.mount!,this.face,this.spot)
    const points=walk.journal.collection.plant(at)
    if (points!==undefined && !walk.reduced) {
      this.blooms.set(flower,{planted:walk.time,drinking:-Infinity})
      if (this.site && this.site.count>1) {
        const neighbour=this.nearest(walk,this.spot,this.site,flower)
        if (neighbour) soil.run(walk,flower,neighbour)
      }
    }
    return points
  }

  draw(flora: Flora, walk: Walk) {
    const {world:{origin},motion,local,journal:{collection:{bag}},time}=walk
    flora.begin(walk.camera)
    if (this.blooms.size) for (const [flower,bloom] of this.blooms) {
      if (walk.reduced || time>max(bloom.planted+2.45,bloom.drinking+1.95)) this.blooms.delete(flower)
    }
    for (let i=0;i<this.count;i++) {
      const {at,flower,scale,yaw,growth:sprouted}=this.visible[i]
      const bloom=this.blooms.size ? this.blooms.get(flower) : undefined
      const age=bloom ? time-bloom.planted : Infinity
      const glow=flower===this.focus ? 1 : max(0,1-age*.59)
      const growth=min(sprouted,.045+age/(1.86+.53*(flower.gene&255)/255))
      const uptake=bloom ? min(1.3,(time-bloom.drinking)*.72) : 1.3
      flora.add(flower,at.x-origin.x,at.y-.047,at.z-origin.z,scale,yaw,glow,false,growth,uptake,bloom?.before)
    }
    for (const p of this.springs.places.values()) {
      if (!p.offering || p.distance>38) continue
      flora.add(p.flower,p.site.x-origin.x,p.giftY,p.site.z-origin.z,
        GIFT_SIZE,0,p.distance<12 ? .76 : 0,true,max(.045,p.shoot))
    }
    if (this.carried && (walk.reduced || bag[0]?.id!==this.carried.id || time-this.carried.time>=1.32)) this.carried=undefined
    if (bag.length && walk.controls.active && !walk.studio.enabled) {
      // The bundle rides at the right hip, leaving the face and hands free.
      const s=sin(motion.heading), c=cos(motion.heading)
      const bob=walk.reduced ? 0 : .026*sin(2.07*time)+motion.pace*.05*sin(motion.stride)
      for (let i=0;i<min(3,bag.length);i++) {
        const f=bag[i], side=i===2 ? .26 : i===1 ? .47 : .38, back=.12+i*.048
        point.set(local.x+c*side-s*back,local.y+.35+bob-.16*motion.slide,local.z+s*side+c*back)
        let arc=0, turn=0, size=i ? .38 : .61, growth=1
        if (!i && this.carried) {
          const elapsed=time-this.carried.time, t=MathUtils.smoothstep(elapsed,0,1.32)
          arc=sin(Math.PI*t); turn=(1-t)*(2*Math.PI+Math.atan2(s,c))
          size+=(1-t)*(GIFT_SIZE-size)+.2*arc
          growth=max(.045,min(1,this.carried.growth+2.4*elapsed))
          point.lerp(this.splash.subVectors(this.carried.from,origin),1-t)
          point.x+=.79*c*arc; point.z+=.79*s*arc; point.y+=1.54*arc
        }
        flora.add(f,point.x,point.y,point.z,
          size*(species[f.kind].tier===3 ? .75 : 1),-motion.heading+i*1.91+turn,i ? .12 : .54+.43*arc,true,growth)
      }
    }
    flora.end()
  }
}
