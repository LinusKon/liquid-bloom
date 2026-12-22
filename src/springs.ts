import { Color, MathUtils, Vector3, Vector4, type IUniform, type Points, type Scene, type ShaderMaterial } from 'three'
import { Brook, brookMaterials, type BrookMaterials } from './brook'
import { contact } from './contact'
import { riverFlowers, type Flower, type Sap } from './collection'
import { pigment } from './current'
import { updraft, type Drops } from './drops'
import type { Extent, Mass } from './form'
import type { Shape } from './journal'
import type { Seedling } from './meadow'
import type { Parch } from './parch'
import { pitcher } from './pitcher'
import { relief } from './relief'
import { BUD, DYES, dyes, FALL, GROUND, POND, Rills, type Course, type Drinker, type Dye, type Source, type Splash } from './rill'
import type { Point } from './sculpt'
import { Sleeper, sleeperMaterial, STAIR } from './sleeper'
import { CELL, cellOf, hash, keyOf, type Stroke } from './space'
import type { Channel, Streams } from './studio'
import type { Walk } from './walk'
import { Watershed } from './watershed'
import { climb, nature, outlet, Prospector, quest, variety, type Breed, type Font, type Neighbours, type Site } from './wells'

const { abs, cos, exp, floor, hypot, max, min, PI, sin, sqrt }=Math
const TAU=2*PI
const WAVE=2.7       // the beat of the slugs, as in the stream's shader
const PALE=8.6, FAINT=5.9 // reach of a dry place with a spring, and without
// Each pigment on its crest and in its body, linear. As in pour.glsl.
const glints=[[1.35,.62,.42],[.72,1.2,.42],[.42,1.15,1.3],[1.5,1.12,.42],[1.25,1.12,.98]]
// What comes up beside a stream, by the way its bloom is fed. The last two
// need hours, not minutes: they are there when somebody comes back.
const nursery: Record<Shape,readonly number[]>={
  r:[9,4,10,9,13,18,24], c:[8,2,1,8,12,17,22], b:[11,16,4,2,16,11,20],
}
const MINUTE=60_000
const tint=new Color()
function sap(course: Course, i: number): Sap {
  pigment(course.dye,i,tint)
  return [tint.r,tint.g,tint.b]
}
// White paint over a prism, petal by petal.
const spectrum=[dyes.hibiscus,dyes.nectar,dyes.lagoon]
const shine=(dye: ArrayLike<number>,c: number)=>{ let sum=0; for (let e=0;e<DYES;e++) sum+=dye[e]*glints[e][c]; return sum }

interface Spring { at: Font; mass: Mass; stream: Brook; foot: number; dye: Dye }

class Place {
  readonly drinker: Drinker
  // A single cutting from the mother, independent of how she was fed.
  readonly flower: Flower
  offering=false
  shoot=0
  spring?: Spring
  fade=0
  idle=Infinity
  preview=0
  rise=0
  open=0
  vigour=0            // of the fall into its crown
  course?: Course     // what feeds it: the later of root and crown
  shape: Shape='r'
  spilling=false
  distance=0
  bank?: { x: number; z: number }
  raised: Seedling[]=[]
  tended=0
  late=false          // something rare has come up in the meantime

  constructor(readonly site: Site, readonly breed: Breed, readonly bloom: Sleeper, readonly spills: readonly Brook[],
    readonly reach: number, y: number) {
    this.drinker={x:site.x,y,z:site.z,lift:0}
    this.flower={id:site.id+'~',kind:riverFlowers[breed],gene:hash(0xde77,floor(site.x),floor(site.z))}
  }

  // The little flower lifts clear of the mother's petals. Picking starts
  // at this same height, including halfway through the reveal.
  get giftY() {
    const {heart,rim}=this.bloom, t=this.shoot
    return heart+t*t*(3-2*t)*max(.12,this.drinker.y+rim[1]+.12-heart)
  }

  get awake() { return this.idle<1.2 }
  // Nobody has seen it yet. There is nothing to be gained from pretending
  // that its paint set out just now.
  get unseen() { return this.fade===0 || this.distance>52 }
}

// Springs, the paint that runs from them and the blooms waiting for it. The
// player only ever changes the ground and the strands; who gets to drink is
// read off the shapes that are there, after every edit and every visit.
export class Springs implements Streams, Neighbours {
  readonly places=new Map<string,Place>()
  readonly seedlings: Seedling[]=[]
  readonly banks: { x: number; z: number }[]=[]
  // First full growth at this place by this way of feeding.
  onBloom?: (shape: Shape, flower: Flower, breed: Breed) => void
  // Somebody has come back to a stream after hours, and there is more to find.
  onLate?: () => void
  sleeping?: Place
  blooming?: Place
  offering?: Place
  private readonly pale: Place[]=[]
  get thirsty() {
    const p=this.sleeping
    return p && p.distance<8.3 && abs(p.drinker.y-this.walk.feet.y)<7 ? p : undefined
  }
  private readonly plans=new Map<string,Site | null>()
  private surveyed=-1
  private readonly shed: Watershed
  private readonly rills: Rills
  private readonly prospector: Prospector
  private readonly materials: BrookMaterials
  private readonly petals: ShaderMaterial
  private search?: { id: string; run: Generator<undefined,Site | undefined> }
  private readonly stale=new Set<Place>()
  private draft?: Stroke
  private indexed=false
  private eager=true
  private rested=0
  private settled=Infinity
  private channelChanged=false
  private readonly origin=new Vector3(NaN,0,NaN)
  private readonly splash=contact(.34)
  private readonly struck=new WeakSet<Splash>()
  private readonly sip=new Vector4()
  private readonly air=new Vector4()
  private readonly airDye=new Vector3()
  private readonly seeds: Points

  constructor(private readonly scene: Scene, uniforms: Record<string,IUniform>, lighting: string,
    private readonly walk: Walk, private readonly shell: ShaderMaterial, private readonly parch: Parch) {
    const {world,journal}=walk
    this.shed=new Watershed(world)
    this.rills=new Rills(this.shed,journal.land)
    this.prospector=new Prospector(world,journal,this.shed,this.rills.fork(),this)
    this.materials=brookMaterials(uniforms,lighting)
    this.petals=sleeperMaterial(shell,lighting)
    this.seeds=updraft({...uniforms,uAir:{value:this.air},uAirDye:{value:this.airDye}})
    this.seeds.frustumCulled=false
    scene.add(this.seeds)
    world.onShape=(area,draft)=>this.shaped(area,draft)
    walk.studio.streams=this
  }

  get latentMaterials() { return [this.materials.strip,this.materials.pool,this.petals] }

  private *running() {
    for (const {spring,spills} of this.places.values()) {
      if (spring) yield spring.stream
      yield* spills
    }
  }

  get drinkers() { return Array.from(this.places.values(),place=>place.drinker) }

  gap(x: number, z: number) {
    let nearest=Infinity
    for (const {course} of this.running()) if (course) for (let i=0;i<course.n;i++) {
      nearest=min(nearest,(course.at[3*i]-x)**2+(course.at[3*i+2]-z)**2)
    }
    return sqrt(nearest)
  }

  // Pick an actual point on the running stream, preferably slightly above
  // the roots. The two glints suggest a cut; the player's trough and the
  // slope, not the glints, decide if this bud drinks.
  channel(id=this.thirsty?.site.id): Channel | undefined {
    const p=id && this.places.get(id)
    if (!p) return
    const {drinker:q}=p, parent=this.places.get(p.site.id.slice(0,-1))
    const from=new Vector3()
    const look=(streams: Iterable<Brook>, approach=0)=>{
      let best=Infinity
      for (const {course,front} of streams) {
        if (!course) continue
        for (let i=0;i<course.n && course.time[i]<=front+approach;i++) {
          if (course.kind[i]!==GROUND && course.kind[i]!==POND) continue
          const x=course.at[3*i], y=course.at[3*i+1], z=course.at[3*i+2], d=hypot(x-q.x,z-q.z)
          if (d>16 || d<2 || y<q.y-.45) continue
          const cost=d+6*max(0,q.y+.32-y)+(course.kind[i]===POND ? 3 : 0)
          if (cost>=best) continue
          best=cost
          from.set(x,y,z)
        }
      }
      return best<Infinity
    }
    // If a previous cut drained the main course, or an old bud sits
    // uphill of its parent, try the other actual streams in this hollow.
    // During the reveal the overflow may still be falling. Mark where
    // it lands, not the inlet which would starve the first flower.
    if (!look(p.spring ? [p.spring.stream] : parent?.spills ?? [],6) && !look(this.running())) return
    const to=new Vector3(q.x,q.y,q.z).lerp(from,.79/hypot(from.x-q.x,from.z-q.z))
    this.shed.begin()
    to.y=this.shed.height(to.x,to.z)
    return {id:p.site.id,from,to}
  }

  // Wild heads in a pale hollow fold inward. They open from the centre
  // out, with the colour front. A pearl opens the mother, not her meadow.
  growth({x,y,z}: Vector3) {
    let growth=1
    for (const p of this.pale) {
      const q=p.drinker, r=p.reach, d=(q.x-x)**2+(q.z-z)**2
      if (d>=r*r || abs(y-q.y)>5) continue
      const t=sqrt(d)/r, closed=1-MathUtils.smoothstep(t,.64,1)
      const age=p.preview ? 0 : p.bloom.wake
      growth=min(growth,1-.56*p.fade*closed*(1-.96*MathUtils.smoothstep(age,t*.6,.4+t*.6)))
    }
    return growth
  }

  freeze(x: number, z: number, reach: number) {
    this.shed.begin()
    return this.shed.freeze(x,z,reach)
  }

  surfaceAt(x: number, z: number) {
    let nearest=.95**2, y: number | undefined
    for (const {course,front} of this.running()) {
      if (!course) continue
      const {at,kind,time,n}=course
      for (let i=0;i<n && time[i]<front;i++) {
        if (kind[i]!==GROUND && kind[i]!==POND) continue
        const d=(at[3*i]-x)**2+(at[3*i+2]-z)**2
        if (d<nearest) { nearest=d; y=at[3*i+1] }
      }
    }
    return y
  }

  // After a trip there is a curtain in front of the new place. Use it.
  reset() { this.eager=true }

  private shaped(area: Extent, draft?: Stroke) {
    const {journal,time}=this.walk
    this.draft=draft
    this.indexed=false
    this.surveyed=-1
    // A bed preview never moves or cuts an old strand.
    if (!draft?.trough && draft?.kind!=='pour') this.rills.changed(area,journal.strokes)
    for (const place of this.places.values()) this.stale.add(place)
    if (draft) return
    this.search=undefined
    // Somebody has built around here. From now on this place stays put, even
    // if its search would find a better one between the new shapes.
    for (const site of this.plans.values()) {
      if (site && site.x>area.left-48 && site.x<area.right+48 && site.z>area.back-48 && site.z<area.front+48) journal.pin(site)
    }
    this.settled=time+1.05
    this.channelChanged=!!this.walk.studio.channel
  }

  private index() {
    if (this.indexed) return
    const {world,journal}=this.walk
    const edits=this.draft && !this.draft.trough ? [...journal.strokes,this.draft] : journal.strokes
    this.rills.survey(edits,world.origin.x,world.origin.z,104,this.drinkers)
    this.indexed=true
  }

  // A remembered bloom, its spring and the downstream bud may straddle
  // three different cells. Load and retire them together, with their beds.
  private resident(site: Site) {
    const {shed}=this, {font,kin}=site
    shed.begin()
    return Number.isFinite(shed.height(site.x,site.z)) &&
      (!font || Number.isFinite(shed.height(font.x,font.z))) &&
      (!kin || Number.isFinite(shed.height(kin.x,kin.z)))
  }

  // One search at a time, a slice per frame. Its nine cells have to be there,
  // or the answer would depend on the direction somebody arrived from.
  private explore(budget: number) {
    const {world,journal}=this.walk
    if (this.surveyed===world.cells.size) return
    const until=performance.now()+budget, i0=world.origin.x/CELL, j0=world.origin.z/CELL
    do {
      if (!this.search) {
        let next: ReturnType<typeof quest>, nearest=Infinity
        for (let a=-2;a<=2;a++) for (let b=-2;b<=2;b++) {
          const i=i0+a, j=j0+b, id=keyOf(i,j), near=a*a+b*b
          if (near>=nearest || this.places.has(id)) continue
          const plan=this.plans.get(id)
          if (plan===null) continue
          const known=plan ?? journal.waters[id]
          if (known) {
            if (!this.resident(known)) continue
            this.found(known)
            if (performance.now()>until) return
            continue
          }
          const q=quest(journal.land,i,j)
          if (!q) { this.plans.set(id,null); continue }
          let ready=true
          for (let u=-1;u<=1;u++) for (let v=-1;v<=1;v++) ready&&=world.cells.has(keyOf(i+u,j+v))
          if (ready) { next=q; nearest=near }
        }
        if (!next) {
          this.surveyed=world.cells.size
          return
        }
        this.search={id:next.id,run:this.prospector.search(next)}
      }
      const {id,run}=this.search
      const step=run.next()
      if (!step.done) continue
      this.search=undefined
      if (step.value) this.found(step.value)
      else this.plans.set(id,null)
      // At an arrival, finish the nearest search behind the curtain. Otherwise
      // planting the first bed can restart it on different ground on a slow CPU.
    } while (performance.now()<until || this.eager && !this.places.size && this.search)
  }

  private found(site: Site) {
    this.plans.set(site.id,site)
    const {font,x,z}=site, {land}=this.walk.journal
    // In a glade or a lagoon leave the canopy and the main landmark in
    // colour. The pale part belongs to the small hollow around the bud.
    const hollow=site.id!=='0,0' && (land.nearest(x,z) || land.kind(cellOf(x),cellOf(z))==='wood')
    const place=this.plant(site,hollow ? 5.75 : PALE)
    if (font) {
      const {scene,shed,shell,walk:{world,journal}}=this
      const mass=world.raise(pitcher(font),font.x,font.z,'bloom',shell)
      place.spring={at:font,mass,stream:new Brook(scene,world,shed,this.materials),foot:0,dye:nature(journal.land,site).dye}
      world.fixtures.push({x:font.x,z:font.z,r:1.05})
    }
    if (site.kin) this.plant(site.kin,hollow ? 4.2 : FAINT,place.breed)
    // A newly loaded neighbour can be the missing link of a longer chain. The
    // next search has to know where this one runs.
    this.indexed=false
    this.run(place)
    for (const other of this.places.values()) if (other!==place) this.stale.add(other)
  }

  private plant(site: Site, reach: number, parent?: Breed) {
    const {scene,petals,shed,walk:{world,journal}}=this, {id,x,z}=site
    const native=nature(journal.land,site).breed, prior=journal.waters[id]
    const breed=prior?.grown ? prior.breed ?? native : variety(journal.land,site,native,parent)
    shed.begin()
    // The stairs begin on the uphill side, as the landscape was made: digging
    // here must not turn the plant around.
    const lie=(u: number,v: number)=>relief(journal.land,x+u,z+v)
    const y=shed.height(x,z), yaw=Math.atan2(lie(0,1.3)-lie(0,-1.3),lie(1.3,0)-lie(-1.3,0))-STAIR
    const bloom=new Sleeper(world,petals,x,y,z,yaw,breed)
    const spills=Array.from({length:breed==='prism' ? spectrum.length : 1},()=>new Brook(scene,world,shed,this.materials))
    const place=new Place(site,breed,bloom,spills,reach,y)
    bloom.mass.bounce=(u,v)=>bloom.open>.8 && hypot(u+world.origin.x-x,v+world.origin.z-z)<3.1 ? 14.4+1.9*place.vigour : 0
    bloom.mass.hold=(u,h,v,inward)=>{
      const r=inward.set(x-world.origin.x-u,z-world.origin.z-v).length()
      inward.divideScalar(r || 1)
      return h<bloom.heart-.25 ? r-1.25 : undefined
    }
    this.places.set(id,place)
    world.fixtures.push({x,z,r:1.55})
    return place
  }

  private leave(id: string, {spring,spills,bloom,site,raised}: Place) {
    const {world}=this.walk, {fixtures}=world
    for (const spill of spills) spill.remove()
    bloom.remove()
    if (spring) { spring.stream.remove(); world.remove(spring.mass) }
    for (let i=fixtures.length-1;i>=0;i--) {
      const {x,z}=fixtures[i]
      if ((x===site.x && z===site.z) || (spring && x===spring.at.x && z===spring.at.z)) fixtures.splice(i,1)
    }
    for (const sprout of raised) this.seedlings.splice(this.seedlings.indexOf(sprout),1)
    this.stale.delete(this.places.get(id)!)
    this.places.delete(id)
    this.indexed=false
  }

  // Trace a spring and, if its bloom is full, what runs over the rim.
  private run(place: Place) {
    this.index()
    const {site,bloom,spring,drinker,unseen}=place, {shed,rills}=this
    const y=shed.height(site.x,site.z), foot=shed.height(...bloom.stair)
    if (y===y) { drinker.y=y; bloom.seat(y,foot===foot ? foot-y : 0) }
    if (spring) {
      const {at,mass}=spring, foot=shed.height(at.x,at.z)
      if (foot===foot && abs(foot-spring.foot)>.0005) {
        mass.mesh.geometry.translate(0,foot-spring.foot,0)
        mass.mesh.geometry.computeBoundingBox()
        this.walk.world.shore.changed(mass)
        spring.foot=foot
      }
      spring.stream.set(rills.trace(outlet(at,spring.foot,spring.dye)),unseen)
    }
    this.spill(place)
  }

  private spill(place: Place) {
    place.spills.forEach((brook,k)=>brook.set(place.spilling ? this.rills.trace(this.overflow(place,k)) : undefined,place.unseen))
  }

  // One petal tips towards the neighbouring bud. Historic channels
  // keep their direction, even where the bud is higher up the hill.
  private overflow({bloom,course,drinker,breed,site}: Place, k: number): Source {
    const {n,dye,hx,hz}=course!, {yaw,rim,girth,sector}=bloom
    const lip=site.lip ?? Math.atan2(hz,hx)
    const angle=yaw+sector*(k+Math.round((lip-yaw)/sector)), c=cos(angle), s=sin(angle)
    const mixed=Array.from(dye.subarray(DYES*(n-1)))
    const at=(r: number, h: number): Point => [drinker.x+c*r,drinker.y+h,drinker.z+s*r]
    const [r,h]=rim, [q,g]=girth, pad=bloom.heart-drinker.y
    const lead=[at(.1,pad+.03),at(.5*q,.5*(pad+g)+.05),at(q,g+.06),at(.55*(q+r),.5*(g+h)+.08),at(r,h+.09)]
    // Only white paint holds all three. Coloured on the way, it stays that way.
    const white=breed==='prism' ? mixed[DYES-1] : 0
    return {x:drinker.x+c*(r+.12),y:drinker.y+h+.06,z:drinker.z+s*(r+.12),hx:c,hz:s,speed:.7,lead,from:drinker,
      dye:white>.5 ? spectrum[k] : mixed}
  }

  // A single pearl opens the dish long enough to play on it. Nothing
  // changes hands downstream and nothing is earned or saved for a taste.
  taste(x: number, y: number, z: number, dye: Color) {
    let nearest=2.35**2, bud: Place | undefined
    for (const p of this.places.values()) {
      const q=p.drinker, distance=(x-q.x)**2+(z-q.z)**2
      if (p.awake || distance>=nearest || y<q.y-1.4 || y>q.y+BUD+1.1) continue
      nearest=distance; bud=p
    }
    if (!bud) return false
    const white=min(dye.r,dye.g,dye.b)
    const gold=min(dye.r-white,2.1*(dye.g-white))
    const red=dye.r-white-gold, green=dye.g-white-.47*gold, blue=dye.b-white
    const weight=max(.001,red+green+blue+gold+white)
    bud.bloom.dye.set(red/weight,green/weight,blue/weight,gold/weight)
    bud.preview=7.2
    bud.open=1
    bud.bloom.drink.z=1
    this.walk.sound.cue('bloom',.58)
    return true
  }

  private drink(place: Place, dt: number) {
    const {bloom,drinker,site,unseen}=place, {walk}=this
    let root: Course | undefined, crown: Course | undefined
    for (const brook of this.running()) {
      if (brook.course?.bloom!==drinker || !brook.arrived) continue
      if (brook.course.end==='root') root=brook.course
      else crown=brook.course
    }
    const before=place.awake, course=crown ?? root
    if (course) {
      if (course!==place.course) place.flower.sap=sap(course,course.n-1)
      place.course=course
      place.shape=root ? crown ? 'b' : 'r' : 'c'
      place.idle=0
      place.preview=0
      // A spring on raised ground, or the rim of another bloom, pushes a
      // longer stalk.
      place.rise=root ? climb(site.rise,root.at[1]-drinker.y) : 0
      place.open=crown ? 1 : .5
      if (crown) place.vigour=min(1,crown.falls.at(-1)!.force)
      const k=unseen || !bloom.wake ? 1 : 1-exp(-1.7*dt), o=DYES*(course.n-1), {dye}=course
      bloom.dye.lerp(this.sip.set(dye[o],dye[o+1],dye[o+2],dye[o+3]),k)
    } else {
      place.idle+=dt
      // Never fold away under somebody's feet.
      const {feet,world,motion}=walk
      const aboard=hypot(feet.x-drinker.x,feet.z-drinker.z)<4 && feet.y>drinker.y+.5 &&
        (!motion.grounded || world.shore.underfoot===bloom.mass)
      if (!aboard) place.preview=max(0,place.preview-dt)
      if (!place.awake && !aboard && !place.preview) place.rise=place.open=0
    }
    if (drinker.lift!==(root ? place.rise : 0)) {
      drinker.lift=root ? place.rise : 0
      for (const other of this.places.values()) this.stale.add(other)
    }
    if (walk.motion.landing>.2 && walk.world.shore.underfoot===bloom.mass) bloom.drink.z=walk.motion.landing
    bloom.grow(dt,place.rise,place.open,place.awake || place.preview>0,unseen)
    if (place.awake && !before && !unseen) {
      const {feet,controls:{yaw}}=walk, x=site.x-feet.x, z=site.z-feet.z, d=max(1,hypot(x,z))
      walk.sound.cue('bloom',1/(1+.03*d),(x*cos(yaw)+z*sin(yaw))/d)
    }
    const full=place.awake && !!course && bloom.wake===1 && bloom.rise===place.rise && bloom.open===place.open
    if (full!==place.spilling) {
      place.spilling=full
      place.tended=0
      this.index()
      this.spill(place)
    }
  }

  // Wild plants along the way somebody has found for the paint: beside a
  // channel, or on the ground underneath a strand. Another way of feeding the
  // same bloom raises other kinds, and each of them only once.
  private tend(place: Place, dt: number) {
    const {site,spilling,spills,raised,shape,drinker,unseen}=place, {walk:{journal,time,world},shed}=this
    for (let k=raised.length-1;k>=0;k--) {
      const sprout=raised[k], gone=!spilling || !sprout.id.startsWith(site.id+shape)
      sprout.growth=gone ? sprout.growth-dt*1.6 : unseen ? 1 : min(1,sprout.growth+dt*.45)
      if (gone && sprout.growth<=0) {
        raised.splice(k,1)
        this.seedlings.splice(this.seedlings.indexOf(sprout),1)
      }
    }
    place.offering=false
    if (!spilling) return
    // A long drag or a second finger cancelling it must not unlock picking.
    // Wait for the real geometry and its downstream courses to settle.
    if (!journal.waters[site.id]?.grown?.[shape] && (this.draft || this.stale.size || this.settled!==Infinity)) return
    place.offering=!journal.collection.picked.has(place.flower.id)
    if (time<place.tended) return
    // A chain can finish beyond the mist. Let it flow there, but don't
    // spend the first discovery and its hint before the walker arrives.
    if (unseen && !journal.waters[site.id]?.grown?.[shape]) { place.offering=false; return }
    place.tended=time+15
    if (!journal.waters[site.id]?.grown?.[shape]) {
      journal.wake(site,shape,place.breed)
      this.onBloom?.(shape,place.flower,place.breed)
    }
    const age=Date.now()-journal.waters[site.id].grown![shape]!
    const count=age>360*MINUTE ? 7 : age>40*MINUTE ? 5 : age>3*MINUTE ? 4 : 3
    const key=hash(0x5b1d,cellOf(site.x),floor(4*site.z)), grown=raised.filter(({id})=>id.startsWith(site.id+shape))
    let k=0
    place.bank=undefined
    shed.begin()
    // The next plant, in the colour that the paint has at a node.
    const root=(x: number, z: number, course: Course, i: number) => {
      const y=shed.height(x,z), id=`${site.id}${shape}${k}`
      if (!(abs(shed.height(x+.4,z)-y)<.3 && abs(shed.height(x,z+.4)-y)<.3) || world.rootedAt(x,z,.2) ||
          journal.collection.plotAt(x,z) || grown.some(s=>s.id!==id && (s.x-x)**2+(s.z-z)**2<1.1)) return false
      if (!grown.some(s=>s.id===id)) {
        const sprout: Seedling={id,kind:nursery[shape][k],gene:hash(key,k,shape.charCodeAt(0)),
          sap:sap(course,i),x,y,z,growth:unseen ? 1 : -.35*(k+1)}
        for (const list of [grown,raised,this.seedlings]) list.push(sprout)
        // Those two take hours. Say so once, when somebody comes back to them.
        place.late||=k>4 && !journal.collection.picked.has(id)
      }
      k++
      return true
    }
    // A few steps apart, on alternate sides.
    const line=(course: Course, upstream: boolean) => {
      const {n,at,kind}=course
      let run=0, next=1.9
      for (let s=1;s<n-1 && k<count && run<34;s++) {
        const i=upstream ? n-1-s : s, j=upstream ? i+1 : i-1
        run+=hypot(at[3*i]-at[3*j],at[3*i+2]-at[3*j+2])
        if (kind[i]===FALL || kind[i]===POND || run<next) continue
        next=run+.55
        const tx=at[3*i+3]-at[3*i-3], tz=at[3*i+5]-at[3*i-1], l=hypot(tx,tz)
        if (l<.01) continue
        const gene=hash(key,k,91), side=k&1 ? 1 : -1, out=side*(kind[i]===GROUND ? .92 : .55)*(1+.3*(gene&255)/255)
        if (!place.bank && kind[i]===GROUND) place.bank={x:at[3*i]-tz/l*1.8*side,z:at[3*i+2]+tx/l*1.8*side}
        if (root(at[3*i]-tz/l*out,at[3*i+2]+tx/l*out,course,i)) next=run+2.1+1.1*((gene>>>8&255)/255)
      }
    }
    // Back up along the paint that feeds the bloom, on down what runs over its
    // rim, and at last around its own foot. A short stream has room as well.
    const feed=place.course!
    line(feed,true)
    for (const {course} of spills) if (course) line(course,false)
    for (let n=0;n<40 && k<count;n++) {
      const a=key+n*2.39996, r=2+.09*n
      root(drinker.x+r*cos(a),drinker.z+r*sin(a),feed,feed.n-1)
    }
    for (const sprout of raised) sprout.y=shed.height(sprout.x,sprout.z)
    place.bank??={x:drinker.x+2.4*cos(key),z:drinker.z+2.4*sin(key)}
  }

  // The pigment sets a chord tone. The fall height transposes it and
  // the time between landings gives a sequence of pours its rhythm.
  private ring({course,front}: Brook, before: number, drops: Drops) {
    if (!course) return
    const {walk,splash}=this, {feet,rill,controls:{yaw}}=walk
    for (const impact of course.falls) {
      const {node,x,y,z,force,strand}=impact
      const at=course.time[node], dx=x-feet.x, dz=z-feet.z, d=hypot(dx,dz,y-feet.y)
      const across=dx*dx+dz*dz, high=abs(y-feet.y-.85)
      if (across>2.9**2 || high>4.1) this.struck.delete(impact)
      if (front<at || d>26) continue
      const level=force/(1+.16*d), pan=(dx*cos(yaw)+dz*sin(yaw))/max(1,d)
      if (level>rill.falls) { rill.falls=level; rill.pan=pan }
      const beat=(t: number) => floor((t-at)*WAVE/TAU+.25)
      // Walk back through a staircase of pours and hear the notes in
      // reverse. At rest the quieter beat belongs to travelling droplets.
      const pass=across<1.85**2 && high<3.3 && walk.motion.pace>.12 && !this.struck.has(impact)
      if (pass) this.struck.add(impact)
      if (!pass && beat(walk.time)===beat(before)) continue
      if (force>.18) {
        const {dye}=course, k=DYES*node
        const tone=Math.round(2*dye[k]+dye[k+1]+3*dye[k+2]+dye[k+4])
        const degree=(min(3,floor(force*3.6))+tone)%4
        walk.sound.chime(degree,pass ? .29+.68*level : .44*level,pan)
      }
      if (d<15 && !strand) {
        splash.x=x; splash.y=y; splash.z=z
        drops.splash(splash,.4+.5*force,3)
      }
    }
  }

  update(dt: number, drops: Drops) {
    const {walk,places}=this, {world,feet,time,rill,journal}=walk
    if (!world.origin.equals(this.origin)) {
      this.origin.copy(world.origin)
      this.indexed=false
      // Its cells may just have gone. Look again from here, or later.
      this.search=undefined
      for (const [id,place] of places) {
        if (!place.spring || this.resident(place.site)) continue
        const {kin}=place.site
        if (kin) this.leave(kin.id,places.get(kin.id)!)
        this.leave(id,place)
      }
      // Beyond this window the untouched wells are reproducible. Pinned
      // blooms, channels and their growth remain in the player's journal.
      for (const id of this.plans.keys()) if (!world.cells.has(id) && !places.has(id)) this.plans.delete(id)
      this.surveyed=-1
    }
    if (!this.draft) this.explore(this.eager ? 150 : 1)
    if (time>=this.settled) {
      this.settled=Infinity
      this.indexed=false
      for (const place of places.values()) this.stale.add(place)
    }
    if (this.eager) {
      // Arrive in a world that has been going on: springs first, then what
      // each full bloom hands to the next.
      for (let pass=0;pass<5 && this.stale.size;pass++) for (const place of this.stale) {
        this.stale.delete(place)
        this.run(place)
        for (const other of places.values()) this.drink(other,0)
      }
      this.eager=false
    }
    // While a stroke is live, follow it ten times a second at the place it
    // is most likely meant for. Everybody else looks again when it is done.
    if (this.stale.size && (!this.draft || time-this.rested>.095)) {
      this.rested=time
      let next: Place | undefined, nearest=Infinity
      const tip=this.draft?.points.at(-1)
      for (const place of this.stale) {
        const {site:{x,z},spring}=place, u=tip ? tip[0] : feet.x, v=tip ? tip[2] : feet.z
        const d=min(hypot(x-u,z-v),spring ? hypot(spring.at.x-u,spring.at.z-v) : Infinity)
        if (d<nearest) { nearest=d; next=place }
      }
      this.stale.delete(next!)
      this.run(next!)
    }
    rill.falls=0
    let lift=0, breeze=70
    this.sleeping=this.offering=this.blooming=undefined
    this.pale.length=this.banks.length=0
    for (const place of places.values()) {
      const {drinker:{x,y,z},spring,spills}=place
      place.distance=hypot(x-feet.x,z-feet.z)
      spring?.stream.update(dt)
      for (const spill of spills) spill.update(dt)
      this.drink(place,dt)
      this.tend(place,dt)
      place.shoot=!place.offering ? 0 : place.unseen || walk.reduced ? 1 : min(1,place.shoot+dt*1.18)
      if (spring) this.ring(spring.stream,time-dt,drops)
      for (const spill of spills) this.ring(spill,time-dt,drops)
      if (place.breed==='air' && place.bloom.wake && place.distance<breeze) {
        // Half the weight in the middle, the usual one twelve metres out.
        const {wake,shares}=place.bloom, t=min(1,max(0,(12-place.distance)/6))
        breeze=place.distance
        lift=wake*t*t*(3-2*t)
        this.air.set(x-world.origin.x,y,z-world.origin.z,wake)
        this.airDye.set(shine(shares,0),shine(shares,1),shine(shares,2))
      }
      if (place.spilling && place.bank) this.banks.push(place.bank)
      place.fade=min(1,place.fade+dt*.6)
      if (place.late && place.distance<17) {
        place.late=false
        this.onLate?.()
      }
      if (place.distance<24 && !place.site.id.endsWith('+')) journal.pin(place.site)
      if (place.idle===0 && place.distance<15 && (!this.blooming || place.distance<this.blooming.distance)) this.blooming=place
      if (!place.spilling && place.distance<54+place.reach) this.pale.push(place)
      if (place.offering && (!this.offering || place.distance<this.offering.distance)) this.offering=place
      if (!place.awake && (spring || places.get(place.site.id.slice(0,-1))?.spilling) &&
          (!this.sleeping || place.distance<this.sleeping.distance)) this.sleeping=place
    }
    const {studio}=walk
    if (studio.channel && !studio.drawing) {
      const target=places.get(studio.channel.id)
      if (!target || target.distance>12) studio.toggle()
      else if (!this.stale.size && this.settled===Infinity) {
        if (target.awake && target.idle===0) {
          studio.toggle()
          walk.watchBloom(target.drinker,target.rise,target.bloom.mass)
        } else if (this.channelChanged) {
          this.channelChanged=false
          let headed=false
          for (const stream of this.running()) if (stream.course?.bloom===target.drinker) headed=true
          studio.followStream(headed,headed ? undefined : this.channel(target.site.id))
        }
      }
    } else if (!studio.channel) this.channelChanged=false
    world.currents.draw(world.origin,world.floats)
    const {motion}=walk
    motion.gifts.update(dt,walk,this.blooming)
    // Let the last long jump finish, even if the borrowed lift runs out.
    const weight=motion.gifts.left.air ? .40 : 1-.56*lift
    motion.weight=!motion.grounded && motion.weight===.40 ? .40 : weight
    this.seeds.visible=breeze<70
    this.tint()
  }

  // The places that are still pale, or just getting over it. One colour is
  // enough for the fronts: two blooms hardly ever wake in the same breath.
  private tint() {
    const {parch,walk:{world:{origin}}}=this
    let n=0, brightest=0
    for (const {drinker,bloom,fade,reach} of this.places.values()) {
      const {wake,shares}=bloom
      if ((wake===1 && fade===1) || n===parch.room) continue
      const front=-1.4+(reach+2.2)*max(wake*wake*(3-2*wake),(1-fade)**2), glow=1.5*sqrt(wake*(1-wake))
      parch.set(n++,drinker.x-origin.x,drinker.y,drinker.z-origin.z,front,reach,glow)
      if (glow<=brightest) continue
      brightest=glow
      parch.uniforms.uTide.value.set(shine(shares,0),shine(shares,1),shine(shares,2))
    }
    parch.show(n)
  }
}
