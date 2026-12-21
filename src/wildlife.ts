import { Color, MathUtils, Vector3, type IUniform, type Scene } from 'three'
import { Critters } from './critter'
import { isWood, tidalSite } from './habitat'
import type { Journal } from './journal'
import { CELL, hash, keyOf } from './space'
import type { Walk } from './walk'
import type { World } from './world'

const { clamp,damp,smoothstep }=MathUtils
const { abs,atan2,cos,exp,hypot,max,min,PI,sin }=Math
export const animalKinds: readonly string[]=[
  'Petal hare','Ember fox','Tide newt','Toffee pup','Ringtail panda','Bumble fawn','Cloud lamb','Calico kitten',
]
export const MAX_FRIENDS=5
const stride=[.67,.876,.63,.76,.71,.96,.79,.65]
// Pad radius (the newt uses its belly) and loading at a walking pace.
const pad=[.163,.122,.45,.149,.176,.103,.118,.105]
const weight=[.65,.37,.26,.55,.66,.52,.57,.31]
const markLimit=8, dipLimit=2
const bells=[[2,3],[1,2],[0,1],[0,3],[1,3],[3,2],[0,2],[2,1]]
const names=[
  ['Mallow','Peony','Lulu','Sorbet','Pipkin','Puff','Bramble','Peach'],
  ['Saffron','Ginger','Maple','Cider','Ember','Pecan','Russet','Fig'],
  ['Ripple','Dew','Tide','Minnow','Nori','Pebble','Taffy','Sprig'],
  ['Truffle','Waffle','Butter','Button','Muffin','Dumpling','Churro','Biscuit'],
  ['Juniper','Clove','Plum','Boba','Miso','Mochi','Bean','Pickle'],
  ['Clover','Pollen','Floss','Honey','Lemon','Blossom','Poppy','Sunny'],
  ['Bonbon','Marshmallow','Pearl','Coconut','Bubbles','Wisp','Vanilla','Snowdrop'],
  ['Tango','Tinsel','Dottie','Milk','Sesame','Pudding','Mango','Daisy'],
]

// The portrait shares this history, not the standing pose. Read into a
// separate swatch: a new request mustn't bleach a still-drying coat.
class Soak {
  readonly sample=new Color(0)
  readonly pigment=new Color(0)
  requested=-Infinity
  dipped=-Infinity
  pressed=-Infinity
  charge=0
  wet=0
  stain=0

  dry(time:number) {
    const {sample}=this
    if (sample.r+sample.g+sample.b>0) {
      this.pigment.lerp(sample,1-.18*this.stain)
      sample.setRGB(0,0,0)
      this.charge=1
      this.dipped=time
    }
    this.wet=1-smoothstep(time-this.pressed,.58,5.6)
    this.stain=1-smoothstep(time-this.dipped,5,23)
  }
}

// The immutable home slot determines identity. A formation position is
// transient and independent of both birth order and the last petting order.
export class Animal {
  readonly id:string
  readonly kind:number
  readonly rank:number
  homeX:number
  homeZ:number
  parent?:Animal
  station=-1
  stranded=0
  recall=0
  readonly name:string
  readonly phase:number
  readonly dye:number
  readonly size:number
  readonly side:number
  x:number
  z:number
  y=0
  slopeX=0
  slopeZ=0
  vx=0
  vz=0
  yaw:number
  turn=0
  look=0
  interest=0
  sniff=0
  pace=0
  stride=0
  across=0
  along=0
  swivel=0
  step=0
  swing=0
  jump=0
  pop=0
  onBed=true
  wake=0
  skim=0
  readonly soak=new Soak()
  petAge=2
  alarm=0
  planIn=0
  ready=false
  blocked=false

  constructor(id:string,kind:number,key:number,rank:number,homeX:number,homeZ:number,yaw:number) {
    this.id=id; this.kind=kind; this.rank=rank
    this.homeX=homeX; this.homeZ=homeZ
    const gene=hash(key,rank,kind)
    this.name=names[kind][(key+rank*3)&7]
    this.dye=(gene&255)/255
    this.phase=((gene>>>8)&255)*.02454
    this.size=(rank ? .64+.09*(rank-1) : 1.04)+.08*((gene>>>16)/65535-.5)
    this.side=rank ? (rank%2 ? -1 : 1) : (key&1 ? -1 : 1)
    this.x=homeX; this.z=homeZ; this.yaw=yaw
  }
}

interface Residents { i:number; j:number; animals:Animal[] }

function settle(seed:number,i:number,j:number):Residents {
  const key=hash(seed^0xa5f259,i,j), animals:Animal[]=[]
  const x=i*CELL, z=j*CELL, prefix=keyOf(i,j)+':'
  const add=(kind:number,gene:number,rank:number,u:number,v:number,yaw:number)=>{
    animals.push(new Animal(prefix+animals.length,kind,gene,rank,x+u,z+v,yaw))
  }
  const site=tidalSite(seed,i,j)
  if (site && site!=='drift' && site!=='grotto') {
    // Keep the middle of the inlet open. The pair lives on the bank
    // opposite the rare flower so approaching it never hides the plant.
    const kind=site==='crystal' ? 6 : site==='ribbon' ? 5 : site==='bells' ? 0 :
      site==='pearl' ? 2 : site==='lantern' ? 7 : 1
    add(kind,key,0,1.73,8.87,-.83)
    add(kind,key,1,2.77,8.1,-.49)
  } else if (i===2 && !j) {
    // Leave the sight line through the grove open, with one kit tucked up
    // against each adult. Even the narrow camera can see both greetings.
    add(0,key,0,-1.21,5.43,.57)
    add(0,key,1,-2.08,5.06,.79)
    add(0,key,2,-2.79,4.14,.64)
    add(1,key>>>5,0,1.48,4.78,-.57)
    add(1,key>>>5,1,2.38,4.37,-.72)
    add(2,key>>>8,0,1.13,-.53,-.25)
    add(5,key>>>9,0,-1.38,2.83,.42)
    add(4,key>>>13,0,1.54,2.41,-.28)
    add(6,key>>>16,0,-2.74,6.96,1.12)
    add(7,key>>>19,0,-1.79,.39,.27)
  } else if (!i && !j) {
    add(2,key,0,5.42,7.69,-1.9)
    add(3,key>>>5,0,-1.74,6.7,1.04)
    add(7,key>>>8,0,2.28,7.13,-1.17)
    add(5,key>>>11,0,-1.23,3.29,.36)
    if (key&1) add(0,key,0,-5.48,8.72,1.78)
  } else {
    const wood=isWood(seed,i,j)
    if (wood || key%10<4) {
      const k=hash(key,19,27), kind=k%animalKinds.length, angle=(k>>>16)*.00009587
      const count=wood ? 2+(key>>>5)%3 : (key>>>5)%4 ? 1 : 3
      const r=wood ? 2.1+(key&7)*.56 : 2+(key&7)*.85
      const cx=r*cos(angle), cz=r*sin(angle)
      for (let n=0;n<count;n++) {
        const t=angle+n*2.4, gap=n ? 1.23+.19*n : 0
        add(kind,k,n,cx+gap*sin(t),cz+gap*cos(t),angle)
      }
    }
  }
  return {i,j,animals}
}

export class Wildlife {
  readonly critters:Critters
  private readonly residents:Residents[]=[]
  private readonly herd:Animal[]=[]
  private readonly troupe:Animal[]=[]
  private readonly known=new Set<string>()
  private spent=0
  private welcomeAfter=0
  private journal?:Journal
  private heading=0
  private readonly start=new Vector3()
  private readonly ray=new Vector3()
  private ix=Infinity
  private iz=Infinity
  private calm=0
  private revision=-1
  private near?:Animal
  private walk?:Walk
  private marks=0
  private dips=0

  constructor(scene:Scene,uniforms:Record<string,IUniform>,lighting:string) {
    this.critters=new Critters(scene,uniforms,lighting)
  }

  get friends(): readonly Animal[] { return this.troupe }

  private enlist(a:Animal,w:Walk) {
    // Prefer the free seat nearest the side the animal came from.
    const yaw=w.controls.yaw
    const left=(a.x-w.feet.x)*cos(yaw)+(a.z-w.feet.z)*sin(yaw)<0
    let seat=0
    while (seat<MAX_FRIENDS-1) {
      const candidate=left ? seat : seat^1
      if (!this.troupe.some(b=>b.station===candidate)) { seat=candidate; break }
      seat++
    }
    a.station=seat
    a.parent=undefined
    this.known.add(a.id)
    this.troupe.push(a)
  }

  private restore(w:Walk) {
    const {journal}=w
    this.journal=journal
    this.troupe.length=0
    this.known.clear()
    this.spent=0
    const saved=journal.readFriends()
    if (!saved || saved.walking.length>MAX_FRIENDS) return
    this.spent=saved.spent
    for (const id of saved.known) if (typeof id==='string') this.known.add(id)
    for (const id of saved.walking) {
      if (typeof id!=='string' || this.troupe.some(a=>a.id===id)) continue
      const parts=/^(-?\d{1,14}),(-?\d{1,14}):(\d)$/.exec(id)
      if (!parts) continue
      const a=settle(journal.seed,+parts[1],+parts[2]).animals[+parts[3]]
      if (a?.id===id) this.enlist(a,w)
    }
  }

  private dismiss(a:Animal) {
    this.troupe.splice(this.troupe.indexOf(a),1)
    if (this.near===a) this.near=undefined
    a.station=-1
    a.onBed=true
    a.skim=a.wake=0
    a.x=a.homeX; a.z=a.homeZ
    a.vx=a.vz=a.pace=a.planIn=a.interest=a.recall=a.stranded=0
    a.across=a.along=a.swivel=a.turn=a.look=0
    a.petAge=2
    a.ready=false
  }

  release(friend:Animal):void {
    if (!this.troupe.includes(friend)) return
    this.dismiss(friend)
    this.regroup()
    this.remember()
  }

  private remember() {
    this.journal!.rememberFriends({walking:this.troupe.map(a=>a.id),known:[...this.known],spent:this.spent})
  }

  get nectar() { return max(0,(this.journal?.collection.completed ?? 0)-this.spent) }

  get visitor() {
    const w=this.walk
    if (!w || !w.controls.interactive || w.gardenView || w.studio.enabled ||
        !w.motion.grounded || w.motion.sliding || w.motion.run>.6) return
    return this.near
  }

  get companion() { return this.visitor?.name ?? null }

  get invitation() {
    const a=this.visitor
    if (!a || a.station>=0 || this.troupe.length>=MAX_FRIENDS || this.walk!.time<this.welcomeAfter) return
    if (this.known.has(a.id)) return 'return'
    if (this.nectar) return 'gift'
  }

  invite(recipient: Animal) {
    const mode=this.invitation, w=this.walk
    if (!mode || !w || recipient!==this.near) return
    if (mode==='gift') this.spent++
    // A double tap in a herd mustn't be a gift to the next sibling.
    this.welcomeAfter=w.time+1
    this.enlist(recipient,w)
    this.regroup()
    this.remember()
    this.greet(recipient,w,mode==='gift')
    return mode
  }

  pet() {
    const a=this.visitor, w=this.walk
    if (!a || !w || a.petAge<.85) return
    this.greet(a,w,false)
    return a
  }

  private greet(a:Animal,w:Walk,gift:boolean) {
    a.petAge=0
    a.planIn=0
    const pan=this.pan(a,w)
    w.sound.cue(gift ? 'sip' : 'pet',gift ? .85 : .24,pan)
    w.sound.chime(bells[a.kind][0],gift ? .66 : .44,pan)
  }

  reset() {
    this.ix=this.iz=Infinity
    this.near=this.walk=undefined
    this.welcomeAfter=0
    this.calm=this.residents.length=this.herd.length=0
    for (const a of this.troupe) {
      a.ready=false
      a.petAge=2
      a.recall=a.stranded=0
    }
    this.critters.begin()
    this.critters.end()
  }

  private pan(a:Animal,w:Walk) {
    const dx=a.x-w.feet.x, dz=a.z-w.feet.z, yaw=w.controls.yaw
    return (dx*cos(yaw)+dz*sin(yaw))/max(1,hypot(dx,dz))
  }

  private regroup() {
    this.herd.length=0
    this.herd.push(...this.troupe)
    // Only a home key, never a name or an object reference, suppresses a
    // birth on revisiting a cell. The oldest sibling left takes the lead.
    for (const cell of this.residents) {
      let leader:Animal|undefined
      for (const a of cell.animals) {
        if (!a.rank) leader=undefined
        if (this.troupe.some(b=>b.id===a.id)) continue
        a.parent=leader
        leader??=a
        this.herd.push(a)
      }
    }
  }

  private follow(w:Walk) {
    const ix=w.world.origin.x/CELL, iz=w.world.origin.z/CELL
    if (this.ix===ix && this.iz===iz) return
    this.ix=ix; this.iz=iz
    for (let k=this.residents.length-1;k>=0;k--) {
      const r=this.residents[k]
      if (abs(r.i-ix)>1 || abs(r.j-iz)>1) this.residents.splice(k,1)
    }
    for (let i=ix-1;i<=ix+1;i++) for (let j=iz-1;j<=iz+1;j++) {
      if (!this.residents.some(cell=>cell.i===i && cell.j===j))
        this.residents.push(settle(w.journal.seed,i,j))
    }
    this.regroup()
  }

  // A ledge is only a home if there is room to stand under its canopy.
  // Short wall casts use the existing triangle bins; hanging paint and loose
  // fronds yield just as they do to the walker. Only do this at first sight.
  private place(a:Animal,world:World) {
    const {origin,shore}=world
    for (let i=0;i<13;i++) {
      const r=i ? .64+.32*i : 0, t=a.phase+i*2.4
      const x=a.homeX+r*cos(t), z=a.homeZ+r*sin(t), y=world.groundAt(x,z)
      const sx=(world.groundAt(x+.29,z)-world.groundAt(x-.29,z))/.58
      const sz=(world.groundAt(x,z+.29)-world.groundAt(x,z-.29))/.58
      if (sx*sx+sz*sz>.32) continue
      let clear=true
      for (const other of this.herd) {
        if (other.ready && (x-other.x)**2+(z-other.z)**2<(.51*(a.size+other.size))**2) {
          clear=false
          break
        }
      }
      if (!clear) continue
      this.start.set(x-origin.x,y+.087,z-origin.z)
      shore.cast(this.start,this.ray.set(0,1,0),.91*a.size,'wall')
      if (shore.target) continue
      this.start.y=y+.4*a.size
      this.start.x-=.42*a.size
      shore.cast(this.start,this.ray.set(1,0,0),.84*a.size,'wall')
      if (shore.target) continue
      a.x=a.homeX=x; a.z=a.homeZ=z; a.y=y
      a.slopeX=sx; a.slopeZ=sz
      a.ready=true
      return
    }
    a.blocked=true
  }

  // Pick a short, walkable next segment, not a distant point through a tree.
  // The two siblings try opposite detours. Replan much less often than pose.
  private steer(a:Animal,w:Walk,d:number,dx:number,dz:number) {
    const {world,time,feet}=w, {shore,origin}=world
    const parent=a.parent?.ready ? a.parent : undefined
    const alone=!parent, side=a.side, t=time+a.phase
    const cove=abs(a.homeX)<14 && abs(a.homeZ)<14
    const alert=a.alarm>0, still=this.calm>.54
    const nursery=abs(a.homeX-2*CELL)<5 && abs(a.homeZ)<9
    const radius=cove || nursery ? 3.67 : 5.35
    const visitor=d<radius && abs(feet.y-a.y)<1.55
    const approach=visitor && still && (alone || d<2.35)
    const rest=.5+.5*cos(.81*t+.72*sin(1.14*t))
    const range=cove || nursery ? .89 : 2.73
    let tx=a.homeX+range*sin(.256*t), tz=a.homeZ+range*cos(.337*t+.48)
    let speed=.53+.24*a.dye
    if (parent) {
      const phi=a.rank*2.37+.68*sin(.621*t), gap=.94+.2*a.rank
      tx=parent.x+gap*cos(phi)
      tz=parent.z+gap*sin(phi)
      speed=hypot(tx-a.x,tz-a.z)>1.7 ? 1.47 : .85
    }
    const leash=hypot(a.x-a.homeX,a.z-a.homeZ)
    const pause=rest>.62 && (alone || hypot(tx-a.x,tz-a.z)<1.36)
    if (pause || (visitor && d<2.7 && !approach) || !w.controls.active) {
      tx=a.x; tz=a.z
    }
    if (approach && leash<6.7 && w.controls.active) {
      // Leave a wedge between the two scouts. Their muzzles face the hand,
      // rather than all of the little bodies converging at the visitor's feet.
      const gap=1.89+.18*a.dye
      const reach=max(0,d-gap)/max(.01,d)
      tx=a.x+dx*reach; tz=a.z+dz*reach
      if (!parent) {
        const c=cos(w.controls.yaw), s=sin(w.controls.yaw)
        const lateral=dx*c+dz*s
        const nudge=clamp(1.12-abs(lateral)*(1-reach),0,.73)*(lateral>0 ? -1 : 1)
        tx+=nudge*c; tz+=nudge*s
      }
      speed=.87
    }
    if (visitor && d<.89 && !alert) {
      tx=feet.x-dx/max(.01,d); tz=feet.z-dz/max(.01,d)
      if (d<.01) tx+=side
      speed=1.45
    }
    // Leave the seed bed and the player's hand in view. After a greeting
    // the scouts settle beside the walker, with the kits just behind them.
    const {plot,bag}=w.journal.collection
    if (d<4.9 && abs(a.y-feet.y)<1.55 && (w.gardenView || bag.length || (plot &&
        (feet.x-plot.x)**2+(feet.z-plot.z)**2<25))) {
      const c=cos(w.controls.yaw), s=sin(w.controls.yaw)
      const lateral=(tx-feet.x)*c+(tz-feet.z)*s, forward=dz*c-dx*s
      const side=dx*c+dz*s>0 ? -1 : 1, gap=parent ? 2.44 : 1.92
      if (lateral*side<gap && forward>-.94) {
        const open=side*gap-lateral
        tx+=open*c; tz+=open*s
        speed=1.34
      }
    }
    if (alert) {
      tx=a.x-dx+.68*side*dz; tz=a.z-dz-.68*side*dx
      speed=2.61+.73*a.dye
    }
    if (leash>7.4 || (cove && abs(a.homeX)>4 && abs(a.x)<4 && abs(feet.x)<1.25)) {
      tx=a.homeX; tz=a.homeZ
      speed=1.27
    }
    // Soft shoulder space. Do not let a small kit push the adult away from
    // an outstretched hand or slide a stationary parent around in a circle.
    for (const b of this.herd) {
      if (b===a || !b.ready) continue
      const x=a.x-b.x, z=a.z-b.z, span=.702*(a.size+b.size)
      const dist=x*x+z*z
      if (dist>=span*span) continue
      const push=(1-dist/(span*span))*(b===parent ? 2.31 : 1.2)
      tx+=push*x; tz+=push*z
    }
    a.planIn=(alert ? .089 : d<8 ? .14 : .32)+.035*a.dye
    const vx=tx-a.x, vz=tz-a.z, reach=hypot(vx,vz)
    const prev=hypot(a.vx,a.vz)
    a.vx=a.vz=0
    if (reach<.094) return
    speed=min(speed,reach*2.61,prev+a.planIn*(alert ? 18 : 3.5))
    const ahead=.38*a.size+speed*a.planIn, yaw=atan2(vx,vz)
    this.start.set(a.x-origin.x,a.y+.397*a.size,a.z-origin.z)
    for (let i=0;i<3;i++) {
      const turn=yaw+(i===0 ? 0 : i===1 ? side : -side)*1.13
      const x=sin(turn), z=cos(turn)
      if (abs(world.groundAt(a.x+x*ahead,a.z+z*ahead)-a.y)>ahead*.63) continue
      shore.cast(this.start,this.ray.set(x,0,z),ahead,'wall')
      if (shore.target) continue
      a.vx=x*speed; a.vz=z*speed
      return
    }
  }

  // Use a step-height cast rather than Shore.height: height changes the
  // player's support state. A poured bridge should win over the bed underneath.
  private land(a:Animal,w:Walk,x:number,z:number,arriving:boolean) {
    const {origin,shore}=w.world
    const y=arriving ? w.feet.y : a.y
    this.start.set(x-origin.x,y+(arriving ? .88 : .37),z-origin.z)
    shore.cast(this.start,this.ray.set(0,-1,0),arriving ? 2.16 : .87,'solid')
    if (!shore.target || shore.normal.y<.51) return false
    const h=shore.point.y, sx=-shore.normal.x/shore.normal.y, sz=-shore.normal.z/shore.normal.y
    const bed=shore.target.kind==='bed'
    if (arriving) {
      this.start.y=h+.09
      shore.cast(this.start,this.ray.set(0,1,0),.88*a.size,'wall')
      if (shore.target) return false
      this.start.y=h+.4*a.size
      this.start.x-=.38*a.size
      shore.cast(this.start,this.ray.set(1,0,0),.76*a.size,'wall')
      if (shore.target) return false
    }
    a.x=x; a.z=z; a.y=h
    a.onBed=bed
    a.slopeX=clamp(sx,-.93,.93); a.slopeZ=clamp(sz,-.93,.93)
    return true
  }

  private arrive(a:Animal,w:Walk,tx:number,tz:number) {
    const {feet}=w
    // On a narrow perch try the near side of the deck first, then fan
    // around the player. A calyx with room for one may have no second seat.
    let placed=false
    for (let i=0;i<15;i++) {
      const angle=this.heading+a.phase+i*2.4, r=.92+.23*(i%5)
      const x=i ? feet.x+r*cos(angle) : tx, z=i ? feet.z+r*sin(angle) : tz
      const forward=(x-feet.x)*sin(w.controls.yaw)-(z-feet.z)*cos(w.controls.yaw)
      if (forward>.58) continue
      let free=true
      for (const b of this.troupe) {
        if (b!==a && b.ready && (x-b.x)**2+(z-b.z)**2<(.598*(b.size+a.size))**2) {
          free=false
          break
        }
      }
      if (free && this.land(a,w,x,z,true)) {
        placed=true
        break
      }
    }
    if (!placed) {
      a.x=tx; a.z=tz
      a.y=w.world.groundAt(tx,tz)
      a.onBed=true
      a.slopeX=a.slopeZ=0
    }
    a.ready=true
    a.vx=a.vz=a.planIn=a.pace=a.look=0
    a.across=a.along=a.swivel=a.turn=0
    a.skim=a.wake=a.step=a.swing=0
    // If the visitor is on a needle of glass, wait below rather than
    // blinking in and out on every frame of the climb.
    a.stranded=placed ? 0 : -3
    a.yaw=atan2(feet.x-a.x,feet.z-a.z)
  }

  private escort(a:Animal,w:Walk,dt:number) {
    const {world,motion,feet}=w
    const c=cos(this.heading), s=sin(this.heading), seat=a.station
    const side=seat%2 ? 1 : -1
    const flank=side*(seat<2 ? 1.37 : seat<4 ? 2.57 : 1.22)
    const back=(seat<2 ? .11 : seat<4 ? .87 : 1.77)+motion.pace*(.58+.14*seat)
    const tx=feet.x+flank*c-back*s, tz=feet.z+flank*s+back*c
    if (!a.ready) this.arrive(a,w,tx,tz)
    if (a.recall>0) {
      a.recall-=dt
      if (a.recall<=0) {
        a.ready=false
        this.arrive(a,w,tx,tz)
        a.recall=-.24
      }
      return
    }
    a.recall=min(0,a.recall+dt)
    const dx=feet.x-a.x, dz=feet.z-a.z, d=hypot(dx,dz)
    const gap=hypot(tx-a.x,tz-a.z), dy=abs(feet.y-a.y)
    if (motion.grounded && (d>7.4 || (dy>2.45 && a.stranded>.42) || (d>2.95 && a.stranded>.85))) {
      a.recall=.17
      return
    }
    let vx=(tx-a.x)*3.83+motion.velocity.x, vz=(tz-a.z)*3.83+motion.velocity.y
    if (a.petAge<.74 && motion.pace<.1 && d>.84 && !w.journal.collection.bag.length) vx=vz=0
    // Keep a lane open to the hand and drift around shoulders, not through
    // them. Only five seats ever take part in this separation pass.
    for (const b of this.troupe) {
      if (b===a || !b.ready || abs(b.y-a.y)>1) continue
      const x=a.x-b.x, z=a.z-b.z, span=.667*(a.size+b.size)
      const q=(x*x+z*z)/(span*span)
      if (q<1) { vx+=8*x*(1-q); vz+=8*z*(1-q) }
    }
    const speed=hypot(vx,vz), ease=1-exp(-dt*13)
    const power=speed<.22 ? 0 : min(1,(3.7+9.8*motion.run+6*motion.slide+min(5,gap))/speed)
    a.vx+=(vx*power-a.vx)*ease
    a.vz+=(vz*power-a.vz)*ease
    if (abs(a.vx)+abs(a.vz)<.057) a.vx=a.vz=0
    let x=a.x+a.vx*dt, z=a.z+a.vz*dt
    if (dy<1.05) {
      const r=.38+.578*a.size, dist=hypot(x-feet.x,z-feet.z)
      if (dist<r) {
        const tangent=atan2(x-feet.x,z-feet.z)+side*(r-dist)
        x=feet.x+r*sin(tangent); z=feet.z+r*cos(tangent)
      }
      if (w.gardenView || w.journal.collection.bag.length) {
        const u=cos(w.controls.yaw), v=sin(w.controls.yaw)
        const mx=feet.x+1.46*v+.54*u, mz=feet.z-1.46*u+.54*v
        const clearance=hypot(x-mx,z-mz)
        if (clearance<1.04) {
          const push=min(1.04-clearance,dt*5)
          x+=push*((x-mx)/max(.01,clearance)-.38*v)
          z+=push*((z-mz)/max(.01,clearance)+.38*u)
        }
      }
    }
    const step=hypot(x-a.x,z-a.z)
    if (!step && world.revision===this.revision) {
      if (dy<=2.45) a.stranded=0
      else if (a.stranded>=0 && motion.grounded) a.stranded+=dt
      return
    }
    a.planIn-=dt
    if (step && a.planIn<=0) {
      a.planIn=.073
      const {shore,origin}=world
      this.start.set(a.x-origin.x,a.y+.39*a.size,a.z-origin.z)
      const reach=shore.cast(this.start,this.ray.set((x-a.x)/step,0,(z-a.z)/step),.33*a.size+step+speed*a.planIn,'wall')
      if (shore.target) {
        a.planIn=0
        const available=max(0,reach-.33*a.size)
        const ratio=min(1,available/step)
        x=a.x+ratio*(x-a.x); z=a.z+ratio*(z-a.z)
        if (ratio<.1) {
          a.vx=a.vz=0
          a.stranded+=dt
          return
        }
      }
    }
    if (!this.land(a,w,x,z,false)) {
      if (world.revision!==this.revision) {
        this.arrive(a,w,tx,tz)
        return
      }
      a.vx=a.vz=a.planIn=0
      a.stranded+=dt
    } else if (dy>2.45) a.stranded+=dt
    else a.stranded=0
  }

  private roam(a:Animal,w:Walk,dt:number,d:number) {
    const {world,motion,feet}=w
    const dx=feet.x-a.x, dz=feet.z-a.z, dy=abs(feet.y-a.y)
    const startled=d<4.42 && dy<1.94 && (motion.run>.26 || motion.slide>.22 || motion.landing>.46)
    if (startled && !a.alarm) a.planIn=0
    a.alarm=startled ? .84+.31*a.dye : max(0,a.alarm-dt)
    a.planIn-=dt
    if (a.planIn<=0) {
      this.steer(a,w,d,dx,dz)
      const sx=(world.groundAt(a.x+.25,a.z)-world.groundAt(a.x-.25,a.z))*2
      const sz=(world.groundAt(a.x,a.z+.25)-world.groundAt(a.x,a.z-.25))*2
      a.slopeX=clamp(sx,-.69,.69); a.slopeZ=clamp(sz,-.69,.69)
    }
    a.x+=a.vx*dt; a.z+=a.vz*dt
    if (a.vx || a.vz || world.revision!==this.revision) a.y=world.groundAt(a.x,a.z)
  }

  // The central support alone isn't enough at a bridge lip or on a fold.
  // Probe each sole at its posed height without changing Shore.support.
  private press(a:Animal,w:Walk,across:number,along:number,radius:number,force:number,amount:number) {
    if (this.marks>=markLimit) return
    const {world:{shore,origin},paint,time}=w, {size,soak}=a
    const s=sin(a.yaw), c=cos(a.yaw)
    const dx=size*(across*c+along*s), dz=size*(along*c-across*s)
    const x=a.x+dx, z=a.z+dz, y=a.y+dx*a.slopeX+dz*a.slopeZ
    this.start.set(x-origin.x,y+.112,z-origin.z)
    shore.cast(this.start,this.ray.set(0,-1,0),.224,'solid')
    if (shore.target?.kind!=='bed' || shore.normal.y<.51) return
    const h=shore.point.y, wake=a.kind===2 || a.skim>.4
    const speed=wake ? 0 : max(.55,hypot(a.vx,a.vz))
    paint.stamp(wake ? 'wake' : 'paw',x,h,z,wake ? a.vx : s*speed,wake ? a.vz : c*speed,
      radius*size,min(1,force*size)*(w.reduced ? .7 : 1),amount>0 ? soak.pigment : undefined,amount)
    this.marks++
    // Simultaneous feet share a single pickup and discharge. Print the
    // previous bed's colour first; each successive landing leaves less.
    if (soak.pressed===time) return
    soak.pressed=time
    soak.wet=1
    soak.charge=max(0,soak.charge-.25)
    if (this.dips<dipLimit && (soak.charge===0 || time-soak.dipped>5) && time-soak.requested>.84 &&
        paint.dip(x,h,z,soak.sample)) {
      this.dips++
      soak.requested=time
    }
  }

  private paw(a:Animal,w:Walk,side:number,front:number,force:number,amount:number) {
    const kind=a.kind
    // Match the leg groups and toe bridge in critter.vert. A begging
    // animal holds its forepaws above the surface even after the jump.
    const pair=kind===0 ? -front : kind===6 ? front : kind===4 ? side : front*side
    if (a.skim>.07 || pair*a.swing>.04 || (front>0 && a.petAge<1.9)) return
    const x=side*(front>0 ? .232 : .268), z=front>0 ? .363 : -.305
    const stroke=pair*a.step
    this.press(a,w,x+(a.across+z*a.swivel)*stroke,z+(a.along-x*a.swivel)*stroke,pad[kind],force,amount)
  }

  private tracks(a:Animal,w:Walk,travel:number,previousSwing:number,landed:boolean) {
    const {soak,kind}=a
    if (!a.onBed || a.recall || a.jump>0 || !w.controls.active) {
      a.wake=0
      return
    }
    if (!landed && (!travel || a.pace<.14)) return
    const wait=w.time-soak.pressed
    const amount=.89*soak.charge*(1-smoothstep(w.time-soak.dipped,1.6,5.1))
    const force=landed ? .88 : weight[kind]*(.75+.41*a.pace)
    if (kind===2 || a.skim>.4) {
      // A low, continuous belly wake rather than four independent toes.
      a.wake+=travel
      if (!landed && (a.wake<.24*a.size || wait<.072)) return
      a.wake=0
      this.press(a,w,.044*a.step,-.118,kind===2 ? pad[kind] : .55,
        kind===2 ? force : .32*a.skim,amount*.61)
      return
    }
    a.wake=0
    if (wait<.076) return
    const beat=previousSwing>0 && a.swing<=0 ? 1 : previousSwing<0 && a.swing>=0 ? -1 : 0
    if (landed || kind===0 || kind===6) {
      if ((!landed && beat!==1) || this.marks+2>markLimit) return
      const fore=landed || kind===0 ? -1 : 1
      this.paw(a,w,-1,fore,force,amount)
      this.paw(a,w,1,fore,force,amount)
    } else if (beat) {
      // Fox and kitten register in a single narrow set of tracks. The
      // panda ambles on one side; pup and fawn trot on opposite diagonals.
      if (kind===1 || kind===7) {
        if (a.petAge<1.9) this.paw(a,w,-beat,-1,force,amount)
        else this.paw(a,w,beat,1,force,amount)
      } else {
        this.paw(a,w,beat,1,force,amount)
        this.paw(a,w,kind===4 ? beat : -beat,-1,.83*force,.84*amount)
      }
    }
  }

  private pose(a:Animal,w:Walk,dt:number,d:number) {
    const dx=w.feet.x-a.x, dz=w.feet.z-a.z, dy=abs(w.feet.y-a.y)
    if (a.petAge<2) {
      const age=a.petAge
      a.petAge+=dt
      if (age<.37 && a.petAge>=.37 && w.controls.active && d<4) w.sound.chime(bells[a.kind][1],.33,this.pan(a,w))
    }
    const speed=hypot(a.vx,a.vz), k=a.kind
    const attention=(1-smoothstep(d,2.28,5.44))*(1-smoothstep(dy,1.32,2.31))
    a.interest=damp(a.interest,a.alarm ? 0 : attention,5.8,dt)
    const visitor=atan2(dx,dz), facing=speed>.1 ? atan2(a.vx,a.vz) : a.yaw
    // A kit can sidestep towards a visitor without snapping between a
    // walking and a looking direction each time its steering plan changes.
    const limit=a.station===-1 ? 1.3 : .45
    const watch=smoothstep(a.interest,.24,.58)*(1-smoothstep(speed,.67*limit,1.17*limit))
    const toward=visitor-facing
    const angle=facing-a.yaw+watch*atan2(sin(toward),cos(toward))
    const yaw=atan2(sin(angle),cos(angle))
    const response=a.alarm ? 12 : 6.3, rate=clamp(yaw*response,-7.6,7.6)
    a.yaw+=rate*(1-exp(-response*dt))/response
    a.turn=damp(a.turn,clamp(yaw,-1,1),9,dt)
    // Even a turn in place makes the pads walk around the chest. Fade
    // out the tiny final correction instead of shuffling at rest.
    const pivot=rate*smoothstep(abs(rate),.27,1.2)
    const travel=hypot(speed,.42*a.size*pivot)
    a.pace=damp(a.pace,min(1,1.13*travel),12,dt)
    if (!travel && a.pace<.01) a.pace=0

    // On a fast slide the ringtail tucks its paws into its belly and
    // coasts with the walker. Don't carry that pose over an edge.
    if (a.kind===4) {
      const slide=a.station>=0 && speed>2.4 && a.petAge>=1.9 ? w.motion.slide : 0
      a.skim=a.onBed ? damp(a.skim,slide,16,dt) : 0
    }
    // A planted pad travels backwards at the speed of the ground. At a
    // gallop shorten support instead of stretching the leg through the hip.
    // The same signed stroke drives the mesh, contact shadow and wet print.
    const gait=a.pace*(1-.92*a.skim)
    const cycle=stride[k]+.25*max(0,travel-1)/a.size
    a.stride=(a.stride+dt*2*PI*travel/(cycle*a.size))%(2*PI)
    const beat=a.stride/PI+.5, half=Math.floor(beat), phase=beat-half
    const reach=min(.222,.25*cycle), support=max(.29,4*reach/cycle)
    if (travel>0) {
      const s=sin(a.yaw), c=cos(a.yaw), span=reach/travel
      a.across=damp(a.across,clamp((c*a.vx-s*a.vz)*span,-.119,.119),19,dt)
      a.along=damp(a.along,(s*a.vx+c*a.vz)*span,19,dt)
      a.swivel=damp(a.swivel,clamp(a.size*pivot*span,-.266,.266),19,dt)
    }
    const stroke=clamp(1-2*phase/support,-1,1)
    // Round over just the heel and toe; the middle of support stays linear.
    const end=max(0,abs(stroke)-.81)
    a.step=(half%2 ? 1 : -1)*stroke*(1-2.3*end*end)*smoothstep(a.pace,0,.58)*(1-.92*a.skim)
    a.swing=cos(a.stride)*gait
    const motion=w.reduced ? .22 : 1
    const leap=a.petAge<.14 || a.petAge>.68 ? 0 : (a.petAge-.14)/.54
    a.pop=4*leap*(1-leap)*motion
    const flight=phase>support ? 4*(phase-support)*(1-phase)/(1-support) : 0
    const bound=k===0 || k===6 ? (k===0 ? .124 : .087)*max(0,a.swing) : 0
    const spring=k===2 ? 0 : (k===5 ? .218 : k===3 || k===4 ? .106 : .159)*flight*gait
    a.jump=(k===5 ? .411 : k===6 ? .334 : .285)*a.pop+max(bound,spring)*motion
    a.soak.dry(w.time)
    let glance=0
    if (a.interest>.01) {
      // Keep the chest aimed at the hand. A curious head can tip back a
      // little further to catch the eye of the visitor behind it.
      const camera=w.camera.position, origin=w.world.origin
      const eye=atan2(camera.x+origin.x-a.x,camera.z+origin.z-a.z)
      const attentionToLens=a.petAge<1.8 ? .84 : .57
      glance=sin(visitor-a.yaw)*(1-attentionToLens)+sin(eye-a.yaw)*attentionToLens
    }
    const lead=.29*a.turn*gait*(1-a.interest)*motion
    a.look=damp(a.look,clamp(glance*a.interest+lead,-.59,.59),9,dt)
    const sniff=max(0,sin(1.81*w.time+a.phase))**3
    a.sniff=damp(a.sniff,sniff*(1-a.pace)*(1-a.interest),6,dt)
  }

  update(dt:number,walk:Walk) {
    if (this.journal!==walk.journal) {
      this.reset()
      this.restore(walk)
    }
    this.walk=walk
    const {world,motion,feet}=walk
    const heading=motion.pace>.26 && !walk.gardenView ? motion.heading : walk.controls.yaw
    const turn=heading-this.heading
    this.heading=this.ix===Infinity ? heading : this.heading+atan2(sin(turn),cos(turn))*(1-exp(-7*dt))
    this.follow(walk)
    this.calm=motion.grounded && motion.pace<.08 ? this.calm+dt : 0
    const previous=this.near
    const target=walk.controls.interactive && this.companion && !walk.gardenView ? previous : undefined
    this.near=undefined
    let best=Infinity, remote=false
    this.marks=this.dips=0
    this.critters.begin()
    for (const a of this.herd) {
      const x=a.x, z=a.z, swing=a.swing, pop=a.pop, present=a.ready && !a.recall
      if (world.revision!==this.revision) a.blocked=false
      let d=hypot(a.x-feet.x,a.z-feet.z)
      if (a.station>=0) this.escort(a,walk,dt)
      else {
        if (d>=34 || a.blocked) continue
        if (!a.ready) {
          if (d>18 && remote) continue
          if (d>18) remote=true
          this.place(a,world)
          if (!a.ready) continue
          d=hypot(a.x-feet.x,a.z-feet.z)
        }
        this.roam(a,walk,dt,d)
      }
      d=hypot(a.x-feet.x,a.z-feet.z)
      this.pose(a,walk,dt,d)
      if (present && dt>0 && d<11 && this.marks<markLimit) {
        const travel=hypot(a.x-x,a.z-z)
        if (travel<=dt*(hypot(a.vx,a.vz)+1.5))
          this.tracks(a,walk,travel,swing,pop>0 && !a.pop)
      }
      if (d<30) {
        const scale=a.recall>0 ? smoothstep(a.recall,0,.17) : 1-smoothstep(-a.recall,0,.24)
        if (scale>.005) this.critters.show(a,walk,scale*(1-smoothstep(d,23,30)),a===target)
      }
      if (d>=2.22 || !motion.grounded || walk.studio.enabled || a.alarm>0 || a.recall || abs(a.y-feet.y)>.76) continue
      // Keep a freshly petted visitor for the follow-up gift, as long as
      // it stays in reach and in sight. A new escort yields to wild siblings.
      const greeting=a===previous && a.station<0 && a.petAge<.85
      const reach=greeting ? -1 : d+(a.station>=0 ? 1.04 : 0)-(a===previous ? .13 : 0)
      if (reach>=best) continue
      this.start.copy(walk.local); this.start.y+=.77
      this.ray.set(a.x-feet.x,a.y+.55*a.size-this.start.y,a.z-feet.z)
      const length=this.ray.length()
      world.shore.cast(this.start,this.ray.normalize(),length,'wall')
      if (world.shore.target) continue
      best=reach
      this.near=a
    }
    this.revision=world.revision
    this.critters.end()
  }
}
