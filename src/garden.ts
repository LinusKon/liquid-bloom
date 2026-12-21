import { Vector3, Vector4, type IUniform, type Scene } from 'three'
import { Portrait } from './portrait'
import { BOUQUET, CAPACITY, rarities, species, type Flower, type GardenPlot, type Visit } from './collection'
import { Fieldbook, labelFlower } from './fieldbook'
import { Flora } from './flora'
import { PLOT_RADIUS } from './habitat'
import { Meadow } from './meadow'
import { Nectar } from './nectar'
import { apron } from './relief'
import { Ritual } from './ritual'
import { Seedlight } from './seedlight'
import { Soil, runnerUniforms } from './soil'
import type { Walk } from './walk'
import type { Moment } from './welcome'
import { type Animal, MAX_FRIENDS, Wildlife } from './wildlife'
import './harvest.css'

const {sin,cos,abs,min}=Math
const button=(id: string)=>document.querySelector<HTMLButtonElement>('#'+id)!
const element=(id: string)=>document.getElementById(id)!
const actions={KeyG:'garden',KeyN:'new-garden',KeyF:'pluck',KeyR:'plant',KeyQ:'hand',KeyT:'pet'} as const
const offset=1.75

interface Journey { phase: number; destination: Visit; trail?: Visit; garden?: GardenPlot }

export function growingSeason() {
  return {uPlot:{value:new Vector4(0,0,0,0)},uSoilTime:{value:10},...runnerUniforms()}
}

export class Garden {
  onMoment?: (key: Moment) => void
  get browsing() { return this.preview || this.reading || this.portrait.active }
  readonly field=new Meadow()
  readonly wildlife: Wildlife
  readonly portrait: Portrait
  private readonly flora: Flora
  private readonly soil: Soil
  private readonly light: Seedlight
  private readonly ritual: Ritual
  private readonly nectar: Nectar
  private readonly book: Fieldbook
  private journey?: Journey
  private readonly center=new Vector3()
  private readonly heading=new Vector3()
  private readonly page=element('garden-page')
  private readonly friendsPage=element('friends-page')
  private readonly friends=button('friends')
  private readonly shortcut=button('menu-garden').querySelector('span')!
  private friendCount=-1
  private stock=-1
  private readonly art=element('garden-note')
  private readonly tools=element('harvest')
  private readonly plotForm=element('plot-form')
  private readonly garden=button('garden')
  private readonly extra=button('new-garden')
  private readonly mark=this.garden.querySelector('span')!
  private readonly hand=button('hand')
  private readonly pick=button('pluck')
  private readonly plant=button('plant')
  private readonly pet=button('pet')
  private readonly offer=button('offer')
  private readonly touch=matchMedia('(pointer:coarse)')
  private preview=false
  private reason=''
  private until=0
  private near=false
  private lastFocus?: Flower
  private visitor?: Animal
  private invitation?: Wildlife['invitation']
  private willEarn=-1
  private lastRoom=false
  private lastFull=false
  private lastSpot=false
  private sawOrchid=false
  private readonly walk: Walk
  private readonly travel: (visit: Visit)=>void
  private readonly uniforms: Record<string,IUniform>

  constructor(scene: Scene, uniforms: Record<string,IUniform>, lighting: string, walk: Walk, travel: (visit: Visit)=>void) {
    this.walk=walk
    this.travel=travel
    this.uniforms=uniforms
    this.book=new Fieldbook(walk.journal.seed)
    this.flora=new Flora(scene,uniforms,lighting)
    this.soil=new Soil(scene,uniforms,lighting)
    walk.paint.onFeed=(x,y,z,dye)=>this.field.feed(walk,this.soil,x,y,z,dye)
    this.portrait=new Portrait(uniforms)
    this.wildlife=new Wildlife(this.portrait.scene,uniforms,lighting)
    scene.add(this.portrait.scene)
    this.light=new Seedlight(scene,uniforms)
    this.ritual=new Ritual(scene,uniforms)
    this.nectar=new Nectar(scene)
    this.near=this.inGarden()
    this.inventory()
    // All actions use the same checks for keyboard, mouse and touch. A click
    // returns focus to the game, not to a button that might just have vanished.
    let recipient: Animal | undefined
    this.offer.addEventListener('pointerdown',()=>{ recipient=this.visitor })
    element('nursery').addEventListener('click',e=>{
      const target=(e.target as Element).closest('button')
      if (!target || target.id==='shape' || target.id==='portrait-close') return
      // A roaming sibling can pass between pointer-down and pointer-up.
      if (target===this.offer && e.detail && recipient!==this.visitor) return
      if (target.dataset.portrait!==undefined) {
        const sitter=this.wildlife.friends.find(a=>a.id===target.dataset.portrait)
        if (sitter) {
          this.walk.controls.clear()
          this.portrait.open(sitter,target)
          walk.sound.cue('pearl',.33)
        }
        return
      }
      if (target.dataset.site!==undefined) {
        const {collection}=walk.journal
        const plot=collection.plots[Number(target.dataset.site)-1]
        if (plot && this.reading && walk.controls.interactive && plot!==collection.plot) this.returnTo(plot,collection.trail)
      } else if (target.dataset.release!==undefined) {
        const friend=this.wildlife.friends.find(a=>a.id===target.dataset.release)
        if (!friend) return
        this.wildlife.release(friend)
        // Keep the seat until the page closes. A double tap should never
        // send the next animal in the list home too.
        target.disabled=true
        target.parentElement!.querySelector<HTMLButtonElement>('[data-portrait]')!.disabled=true
        delete target.dataset.release
        target.textContent='Heading home'
        target.setAttribute('aria-label',`${friend.name} is heading home`)
        walk.sound.cue('pearl',.4)
      } else this.act(target.id)
      element('bay').focus({preventScroll:true})
    })
    window.addEventListener('keydown',e=>{
      if (!walk.controls.interactive || walk.studio.enabled || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
      if (e.target instanceof HTMLInputElement) return
      if (e.code==='Escape') {
        if (!this.preview && !this.reading) return
        this.close()
      } else {
        // A printed Z on QWERTZ is physical KeyY. Never spend a drop on a slide.
        const command=!e.shiftKey && e.key.toLowerCase()==='y' ? 'offer' : actions[e.code as keyof typeof actions]
        if (!command) return
        this.act(command)
      }
      e.preventDefault()
    })
  }

  private message(text: string, duration=2.55) {
    this.art.textContent=text
    this.art.hidden=false
    this.until=this.walk.time+duration
    this.art.classList.add('arrive')
  }

  private inventory() {
    const {collection}=this.walk.journal
    const {bag}=collection
    this.hand.hidden=bag.length===0
    if (bag.length) {
      labelFlower(this.hand,bag[0].kind,false)
      this.hand.querySelector('.amount')!.textContent=`${bag.length}/${BOUQUET}`
      this.hand.querySelector('kbd')!.hidden=bag.length<2
      this.hand.disabled=bag.length<2
      if (bag.length>1) this.hand.title+=' · Next flower (Q)'
      this.hand.setAttribute('aria-label',this.hand.title)
    }
    this.book.collection(collection)
    this.updateTitle()
  }

  private updateTitle() {
    const {plot,points,canExpand}=this.walk.journal.collection
    this.extra.hidden=!canExpand
    this.shortcut.textContent=!plot ? 'Start a garden' : this.near ? 'My gardens' : 'Back to garden'
    this.mark.textContent=plot && this.near ? `Garden · ${plot.count}/${CAPACITY}` : this.shortcut.textContent
    this.garden.title=!plot ? 'Choose a spot for your garden (G)' : this.near
      ? `Garden ${plot.order} · ${plot.count} of ${CAPACITY} planted · ${points} pts (G)` : `Return to Garden ${plot.order} (G)`
  }

  private get reading() { return !this.page.hidden || !this.friendsPage.hidden }

  private close() {
    if (this.portrait.active) this.portrait.close()
    this.preview=false
    this.walk.gardenView=false
    this.page.hidden=this.friendsPage.hidden=this.plotForm.hidden=true
    this.garden.setAttribute('aria-expanded','false')
    this.friends.setAttribute('aria-expanded','false')
    this.art.hidden=true
  }

  reset(throughPortal: boolean) {
    if (!throughPortal && this.journey) this.finishJourney()
    this.close()
    this.wildlife.reset()
    this.field.reset()
    this.flora.reset()
    this.soil.reset()
    this.light.reset()
    this.ritual.reset()
    this.nectar.reset()
    this.book.reset()
    this.sawOrchid=false
    this.near=this.inGarden()
    this.updateTitle()
  }

  private inGarden() {
    const {journal:{collection},feet,world}=this.walk
    const plot=collection.plotAt(feet.x,feet.z,PLOT_RADIUS+.55)
    if (!plot || (!world.shore.onBed && abs(feet.y-plot.y)>=2.2)) return false
    if (plot!==collection.plot) {
      collection.visit(plot)
      this.uniforms.uSoilTime.value=10
    }
    return true
  }

  // Preview and confirmation use actual ground samples, including pulls. The
  // centre is a step ahead, so the walker doesn't hide what is being planted.
  private placement() {
    const {controls:{yaw},feet,motion,world}=this.walk
    this.center.set(feet.x+offset*sin(yaw),feet.y,feet.z-offset*cos(yaw))
    if (!motion.grounded || motion.sliding || !world.shore.onBed) return 'Stand on open ground'
    const {collection}=this.walk.journal
    const {x,z}=this.center
    if (collection.plotAt(x,z,apron*2+.5)) return 'Walk a little further from your other garden'
    if (collection.onSite(x,z)>CAPACITY) return 'Choose a spot with fewer planted flowers'
    for (let i=0;i<13;i++) {
      const angle=i*Math.PI/6, r=i===12 ? 0 : PLOT_RADIUS
      const x=this.center.x+r*sin(angle), z=this.center.z+r*cos(angle)
      if (abs(world.groundAt(x,z)-feet.y)>(i===12 ? 1.8 : 3.25)) return 'Find a gentler slope'
    }
    // Reject a wall across the heart of the plot, but allow overhead foliage.
    this.heading.set(sin(yaw),0,-cos(yaw))
    const p=this.center.sub(world.origin).addScaledVector(this.heading,-offset)
    p.y+=.78
    world.shore.cast(p,this.heading,offset+.6,'wall')
    p.add(world.origin).addScaledVector(this.heading,offset)
    p.y=feet.y
    return world.shore.target ? 'Choose a spot clear of the roots' : ''
  }

  private previewSite() {
    const reason=this.placement()
    if (this.reason!==reason || this.plotForm.hidden) {
      this.reason=reason
      this.plotForm.hidden=false
      element('plot-help').textContent=reason || 'Walk to position your garden'
      button('ground-here').disabled=!!reason
    }
  }

  private settle() {
    this.previewSite()
    if (this.reason) return
    const {world,journal:{collection},controls,sound}=this.walk
    const {x,y,z}=this.center
    const site=collection.grow({x,y,z,yaw:controls.yaw})
    if (!site) return
    world.terrace(site)
    this.uniforms.uSoilTime.value=0
    this.ritual.grow(this.center)
    this.close()
    this.near=true
    this.inventory()
    this.walk.save()
    sound.cue('root',1)
    this.onMoment?.('bed')
    world.resonance.strike(this.center,.82)
    this.light.scatter(this.center,false)
    if (site.filled) this.fullBloom(this.center)
    else this.message(site.order===1 ? (this.touch.matches ? 'Pick a flower, then tap Plant' : 'F to pick · R to plant')
      : `Garden ${site.order} · ${CAPACITY-site.count} open spots`,4)
  }

  private fullBloom(at: Vector3) {
    this.walk.sound.cue('nectar')
    this.nectar.collect(at)
    this.message('Garden full · +1 nectar. Give it to a wild animal to make a friend.',5.2)
  }

  fromMenu() {
    if (!this.walk.controls.interactive) return
    this.close()
    this.goGarden()
  }

  private chooseSite() {
    this.close()
    this.preview=this.walk.gardenView=true
    this.garden.setAttribute('aria-expanded','true')
    this.previewSite()
    this.walk.sound.cue('select',.64)
  }

  private goGarden() {
    const {journal:{collection},controls,motion,sound}=this.walk
    if (this.preview) { this.settle(); return }
    if (!this.friendsPage.hidden) this.close()
    if (!collection.plot) this.chooseSite()
    else if (this.inGarden()) {
      this.page.hidden=!this.page.hidden
      if (!this.page.hidden) this.book.sites(collection)
      this.garden.setAttribute('aria-expanded',String(!this.page.hidden))
      this.walk.gardenView=!this.page.hidden
      this.art.hidden=true
      sound.cue('select',.45)
    } else {
      const {x,y,z}=this.walk.restingFeet
      this.returnTo(collection.plot,{x,y,z,yaw:controls.yaw,pitch:controls.pitch,facing:motion.heading})
    }
  }

  private returnTo(garden: GardenPlot, trail?: Visit) {
    if (!this.walk.motion.grounded) { this.message('Land before returning to your garden'); return }
    const {x,y,z,yaw}=garden
    this.depart({x:x-offset*sin(yaw),y,z:z+offset*cos(yaw),yaw,pitch:-.29,facing:yaw},trail,garden)
  }

  private depart(destination: Visit, trail?: Visit, garden?: GardenPlot) {
    const {controls,sound,reduced}=this.walk
    this.close()
    this.book.reset()
    this.nectar.reset()
    this.journey={phase:0,destination,trail,garden}
    controls.clear()
    controls.travelling=true
    element('game').classList.add('travelling')
    sound.crossing(false,reduced)
  }

  private finishJourney() {
    this.journey=undefined
    this.walk.controls.travelling=false
    element('game').classList.remove('travelling')
  }

  // Run before the camera, weather and actors sample their origin. No change
  // to the saved trail until the same frame that actually changes the world.
  advance(dt: number) {
    const trip=this.journey
    if (!trip) return
    const {reduced,sound,journal:{collection}}=this.walk
    const next=trip.phase+dt/(reduced ? .42 : 1.85)
    if (trip.phase<.5 && next>=.5) {
      trip.phase=.5
      collection.trail=trip.trail
      collection.save()
      this.travel(trip.destination)
      this.inventory()
      sound.crossing(true,reduced)
    } else if (next>=1) {
      this.finishJourney()
      if (trip.garden) this.onMoment?.('return')
      this.message(trip.garden ? `Garden ${trip.garden.order} · ${trip.garden.count}/${CAPACITY} planted` : 'Back on the trail')
    } else trip.phase=next
  }

  private act(action: string) {
    const {walk,field}=this
    const {studio,controls,journal:{collection},sound,world}=walk
    if (!controls.interactive || studio.enabled) return
    if (action==='fold-site' || action==='fold' || action==='fold-friends') { this.close(); return }
    if (action==='garden' || action==='ground-here') { this.goGarden(); return }
    if (this.preview) return
    if (action==='new-garden') {
      if (collection.canExpand) this.chooseSite()
      else if (collection.plot) this.message(`Fill Garden ${collection.plots.length} to start another`)
      else this.chooseSite()
      return
    }
    if (action==='friends') {
      const opening=this.friendsPage.hidden
      this.close()
      if (opening) {
        this.book.friends(this.wildlife)
        this.friendsPage.hidden=false
        this.friends.setAttribute('aria-expanded','true')
      }
      sound.cue('select',.45)
      return
    }
    if (action==='trail' && collection.trail) {
      this.depart(collection.trail)
      return
    }
    if (this.reading) return
    if (action==='pet' || action==='offer') {
      const a=this.visitor
      if (!a || a!==this.wildlife.visitor) return
      const {friends,invitation}=this.wildlife
      if (action==='offer' && invitation) {
        const welcome=this.wildlife.invite(a)
        if (!welcome) return
        if (welcome==='gift') this.nectar.share(a)
        this.onMoment?.('friend')
        this.message(welcome==='gift' ? `${a.name} loved the nectar and will walk with you` : `Welcome back, ${a.name}`,3)
      } else {
        if (action==='pet' && !this.wildlife.pet()) return
        if (action==='pet') this.onMoment?.('company')
        if (a.station>=0) this.message(`${a.name} settles in beside you`,1.9)
        else if (friends.length>=MAX_FRIENDS) this.message('Your group is full. Say goodbye to a friend to make room.',3.5)
        else if (invitation==='return') this.message(`${a.name} remembers you. Invite them back for free.`)
        else if (invitation==='gift') this.message(`${a.name} likes you. Offer a drop of nectar to walk together.`)
        else if (!this.wildlife.nectar) this.message(`Fill a garden to earn a drop of nectar for ${a.name}.`,3.35)
      }
      return
    }
    if (action==='hand') {
      if (collection.bag.length<2) return
      collection.cycle()
      this.inventory()
      sound.cue('select',.54)
      const {name,tier}=species[collection.bag[0].kind]
      this.message(`${name} · ${rarities[tier]}`,1.6)
      return
    }
    // Resolve again for back-to-back inputs; a flower can only be removed once.
    field.update(walk,true)
    if (action==='pluck') {
      const flower=field.focus
      if (!flower) { this.message(field.high ? 'Shape a path up to the star orchid' : 'Move closer to a flower'); return }
      if (!collection.pick(flower)) { this.message('Your bouquet is full · Plant one first'); return }
      this.field.uproot(flower)
      this.light.scatter(field.closest,true)
      sound.cue('pluck',.8)
      this.onMoment?.('pick')
      const {name,tier}=species[flower.kind]
      this.message(`${name} · ${rarities[tier]} · ${collection.bag.length} of ${BOUQUET} in hand`,1.9)
    } else if (action==='plant') {
      const flower=collection.bag[0]
      if (!flower) { this.message('Pick a flower first'); return }
      if (field.full) { this.message('Garden full · Pick a flower to make room'); return }
      if (!field.room) { this.message('Find an open patch for the roots'); return }
      const completed=collection.completed
      const points=field.plant(walk,flower,this.soil)
      if (points===undefined) return
      this.onMoment?.('planting')
      const {name,tier}=species[flower.kind]
      this.light.scatter(field.spot,false,points ? flower.kind : undefined)
      world.resonance.strike(field.spot,points ? .69 : .36)
      if (points) {
        sound.harvest(tier)
        this.book.earn(flower.kind,field.spot,walk.time)
      } else sound.cue('root',.58)
      if (collection.completed>completed) this.fullBloom(field.spot)
      else if (points) {
        this.message(`+${points} pts · ${name} · ${collection.points} total`)
      } else this.message(`${name} ${field.inBed ? 'replanted' : 'planted in the wild'}`)
    }
    this.inventory()
  }

  private prompts() {
    const {field,walk}=this
    const {bag}=walk.journal.collection
    const near=this.inGarden()
    if (near!==this.near) {
      this.near=near
      if (!near && !this.page.hidden) this.close()
      this.updateTitle()
    }
    if (!this.art.hidden && walk.time>=this.until) {
      this.art.hidden=true
      this.art.classList.remove('arrive')
    }
    if (!field.high) this.sawOrchid=false
    else if (!this.sawOrchid && this.art.hidden && !this.preview && !this.reading) {
      this.sawOrchid=true
      this.message(this.touch.matches ? 'Star orchid above · Lift the ground with Shape → Pull, then jump' : 'Star orchid above · Press 2 to lift the ground, then jump',4.7)
    }
    if (this.friendCount!==this.wildlife.friends.length || this.stock!==this.wildlife.nectar) {
      this.friendCount=this.wildlife.friends.length
      this.stock=this.wildlife.nectar
      this.book.friendTally(this.wildlife)
    }
    const hide=this.preview || this.reading || walk.motion.run>.6 || !walk.motion.grounded || walk.motion.sliding
    if (this.tools.hidden!==hide) this.tools.hidden=hide
    if (hide) return
    if (field.focus!==this.lastFocus) {
      this.lastFocus=field.focus
      this.pick.hidden=!field.focus
      if (field.focus) labelFlower(this.pick,field.focus.kind,true)
    }
    const {visitor,invitation}=this.wildlife
    if (visitor!==this.visitor || invitation!==this.invitation) {
      this.visitor=visitor
      this.invitation=invitation
      this.pet.hidden=!visitor
      this.offer.hidden=!invitation
      if (visitor) {
        this.pet.setAttribute('aria-label','Pet '+visitor.name)
        element('pet-label').textContent='Pet '+visitor.name
        if (invitation) {
          const gift=invitation==='gift'
          this.offer.dataset.mode=invitation
          const label=this.offer.querySelector('span')!
          const recipient=document.createElement('b')
          recipient.textContent=visitor.name+' '
          label.replaceChildren(gift ? 'Give ' : 'Invite ',recipient,gift ? 'nectar' : 'back')
          this.offer.title=gift ? `Give ${visitor.name} one drop of nectar` : `Invite ${visitor.name} back for free`
          this.offer.setAttribute('aria-label',this.offer.title)
        }
      }
    }
    const earn=!bag.length ? -1 : field.inBed && !bag[0].awarded ? species[bag[0].kind].points : 0
    if (earn!==this.willEarn || this.lastRoom!==field.room || this.lastSpot!==field.hasSpot || this.lastFull!==field.full) {
      this.willEarn=earn
      this.lastFull=field.full
      this.lastRoom=field.room
      this.lastSpot=field.hasSpot
      this.plant.hidden=earn<0
      this.plant.disabled=!field.room
      this.plant.querySelector('span')!.textContent=field.full ? 'Full' : !field.room ? field.hasSpot ? 'No room' : 'Find soil' :
        earn>0 ? `Plant +${earn}` : 'Plant'
    }
  }

  update(dt: number) {
    const {walk,uniforms,field}=this
    const {origin}=walk.world, plot=walk.journal.collection.plot
    const active=walk.controls.interactive && !walk.studio.enabled
    if (!active && (this.preview || this.reading)) this.close()
    if (this.preview) this.previewSite()
    const site=this.preview ? this.center : plot
    const uPlot: Vector4=uniforms.uPlot.value
    if (site && abs(site.x-walk.feet.x)<84 && abs(site.z-walk.feet.z)<84) {
      uPlot.set(site.x-origin.x,site.y,site.z-origin.z,this.preview ? this.reason ? -1 : 1 : 2)
    } else uPlot.w=0
    uniforms.uSoilTime.value=walk.reduced ? 10 : min(10,uniforms.uSoilTime.value+dt)
    this.wildlife.update(dt,walk)
    field.update(walk,active && !this.preview && !this.reading)
    this.soil.update(walk)
    field.draw(this.flora,walk)
    this.light.update(walk,field,dt)
    this.ritual.update(walk,dt,this.journey?.phase ?? -1)
    this.nectar.update(walk,dt)
    this.book.update(walk)
    if (active) this.prompts()
  }
}
