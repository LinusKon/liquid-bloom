import { Vector4 } from 'three'
import type { Springs } from './springs'
import type { Walk } from './walk'
import type { Breed } from './wells'

export const gifts=['air','echo','glide'] as const
export type Gift=typeof gifts[number]
export const duration=120
export const blooms={
  tulip: {name:'Dew Tulip',    note:'Climb the leaves',            glow:0},
  prism: {name:'Prism Bloom',  note:'Follow its three streams',   glow:0},
  air:   {name:'Gravity Flower',note:'Jump in the glow to float', glow:1},
  echo:  {name:'Echo Orchid',  note:'Jump in the glow, then again in mid-air', glow:2},
  glide: {name:'Glider Lily',  note:'Step into the glow to slide from a standstill', glow:3},
  chime: {name:'Bell Choir',   note:'Walk around the lights to play eight notes', glow:4},
} satisfies Record<Breed,{name:string;note:string;glow:number}>
export const abilities={air:'Float',echo:'Double jump',glide:'Glide'}
const { abs, atan2, cos, hypot, max, min, PI, sin }=Math
const radius=5.3, turn=2*PI

// The flower lends its power. The cutting and the nectar belong to the
// garden; neither is consumed or needed here. All three gifts can overlap.
export class Gifts {
  readonly left={air:0,echo:0,glide:0}
  readonly uniforms={uGift:{value:new Vector4()},uKeys:{value:new Vector4()}}
  onGift?: (kind: Gift)=>void
  private site?: string
  private inside=false
  private foot=-1
  private hand=-1
  private lastNote=-Infinity

  update(dt: number, walk: Walk, p: Springs['blooming']) {
    const {motion,world,feet,controls,studio}=walk, {origin}=world
    const playing=controls.interactive && !studio.enabled && !controls.browsing
    if (playing) for (const kind of gifts) if (this.left[kind]>0) this.left[kind]=max(0,this.left[kind]-dt)
    const glow=this.uniforms.uGift.value, keys=this.uniforms.uKeys.value
    if (!p?.spilling || !blooms[p.breed].glow || !walk.journal.waters[p.site.id]?.grown) {
      glow.w=0
      this.site=undefined
      return
    }
    const {breed,bloom,site:{id,x,z}}=p
    if (id!==this.site) {
      this.foot=this.hand=-1; this.inside=false; this.site=id
      keys.set(-1,0,radius,0)
    }
    glow.set(x-origin.x,z-origin.z,bloom.yaw,blooms[breed].glow)
    keys.y=max(0,keys.y-dt*1.22)
    keys.w=min(1,keys.w+dt*2.1)
    if (!playing) return
    const x0=feet.x-x, z0=feet.z-z, r=p.distance
    const above=feet.y<p.drinker.y+bloom.rim[1]+1.35 && feet.y>p.drinker.y-3.7
    const inside=r<=radius && above
    if (breed==='chime') {
      // The wedges on the ground use these same eight angular sectors.
      // A landing can strike the same bell again; a still foot cannot.
      const foot=inside && r>1 && motion.grounded ? this.sector(x0,z0,bloom.yaw) : -1
      let hand=-1
      if (walk.pressing) {
        const tip=walk.brush, dx=tip.x-x, dz=tip.z-z, d=hypot(dx,dz)
        if (d>1 && d<radius && abs(tip.y-p.drinker.y)<5) hand=this.sector(dx,dz,bloom.yaw)
      }
      const strike=hand>=0 && hand!==this.hand ? hand : foot!==this.foot || motion.landing ? foot : -1
      if (strike>=0 && walk.time-this.lastNote<.095) return
      this.foot=foot; this.hand=hand
      if (strike>=0) {
        this.lastNote=walk.time
        const pan=cos(bloom.yaw+turn*strike/8-controls.yaw)
        walk.sound.chime(strike,.57+.14*motion.landing,.54*pan)
        bloom.drink.z=.82
        keys.x=strike; keys.y=1
      }
      return
    }
    const step=inside && motion.grounded
    const take=breed==='glide' ? step && !this.inside : inside && motion.jumped && !motion.secondJump
    this.inside=step
    if (!take || (breed!=='air' && breed!=='echo' && breed!=='glide')) return
    const renewed=this.left[breed]>duration-12
    this.left[breed]=duration
    keys.y=1
    bloom.drink.z=.88
    if (!renewed) {
      walk.sound.chime(blooms[breed].glow,.74,.1*sin(bloom.yaw))
      this.onGift?.(breed)
    }
  }

  private sector(x: number,z: number,yaw: number) {
    return Math.round((atan2(z,x)-yaw)*8/turn)&7
  }
}
