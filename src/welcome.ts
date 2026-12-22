import recording from './welcome.mp3?url'
import { lines } from './dialogue'
import { blooms } from './gifts'
import { bearsNectar, BOUQUET, CAPACITY } from './collection'
import type { Garden } from './garden'
import type { Springs } from './springs'
import type { Walk } from './walk'

type Line = keyof typeof lines
export type Moment = 'nectar' | 'friend' | 'full'

const optional = new Set<Line>(['leaves','bounce','paint','ride'])

export class Welcome {
  private readonly card = document.getElementById('welcome')!
  private readonly skip = document.getElementById('skip')!
  private readonly line = document.getElementById('line')!
  private readonly hint = document.getElementById('invitation')!
  private readonly touch = matchMedia('(pointer:coarse)')
  private readonly heard = new Set<Line>()
  private readonly named = new Set<string>()
  private spokenSite?: string
  private readonly firstBloom: boolean
  private requested = false
  private audio?: AudioBuffer
  private source?: AudioBufferSourceNode
  private gate?: GainNode
  private epoch = 0
  private time = 0
  private waiting = 0
  private part?: Line
  private subject?: Line
  private linger = 0
  private quiet = 0
  comments = true

  constructor(private readonly walk: Walk, private readonly garden: Garden, private readonly springs: Springs) {
    this.firstBloom=walk.journal.awakened===0
    // Keep the introduction for a real reveal, not for every reload
    // beside an open flower. A dry root is eligible to speak again.
    for (const water of Object.values(walk.journal.waters)) if (water.grown && water.breed) this.named.add(water.id)
    this.skip.addEventListener('click', () => {
      this.end()
      document.getElementById('bay')!.focus({preventScroll:true})
    })
  }

  private get intro() { return this.part==='grey' || this.part==='roots' }

  private async load(ctx: BaseAudioContext) {
    this.requested=true
    try {
      const response=await fetch(recording)
      if (!response.ok) throw new TypeError(`HTTP ${response.status}`)
      this.audio=await ctx.decodeAudioData(await response.arrayBuffer())
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof DOMException)) throw error
      console.warn('Voice recording unavailable. Keeping subtitles.',error)
    }
  }

  // Only discoveries are events. A suggestion is derived from what would
  // work *now*, never queued up to play when the walker has moved on.
  private suggest(): Line | undefined {
    const {studio,motion,journal}=this.walk, {collection}=journal
    const {field,wildlife}=this.garden, {thirsty,blooming}=this.springs
    if (studio.enabled) {
      if (studio.channel || thirsty) return studio.instruction
      return
    }
    const mode=this.garden.pickMode(), part=this.part, held=collection.bag[0]
    if (part==='friend' || part==='full' && collection.canExpand || part==='nectar' && wildlife.nectar) return part
    if (thirsty && !thirsty.preview) this.named.delete(thirsty.site.id)
    if (blooming) {
      const {site:{id},breed,spilling,shape}=blooming
      if (part==='rising' && this.spokenSite===id) return part
      if (!spilling && shape!=='c' && !this.heard.has('rising') && !this.named.has(id)) return 'rising'
      if (spilling && journal.waters[id]?.grown?.[shape] && (!this.named.has(id) || part===breed && this.spokenSite===id)) {
        if (breed!=='tulip' || shape!=='c') return breed
      }
    }
    if (mode==='take' && collection.bag.length<BOUQUET) {
      return this.firstBloom && journal.awakened===1 ? 'take' : 'little'
    }
    if (thirsty?.preview) return 'sip'
    if (held && !held.awarded && bearsNectar(held.kind)) {
      if (!collection.plot) return 'grow'
      if (collection.plot.count<CAPACITY || field.inBed && !field.full) return 'plant'
      if (collection.canExpand) return 'full'
    }
    if (wildlife.invitation==='gift' && (part==='share' || !this.heard.has('share'))) return 'share'
    if (mode==='wake' && thirsty) {
      if (journal.waters[thirsty.site.id]?.grown) return 'dry'
      return thirsty.spring ? 'near' : 'kin'
    }
    if (field.focus && 'at' in field.focus) return 'paint'
    if (blooming?.spilling && blooming.distance<7.4 && !blooms[blooming.breed].glow)
      return blooming.shape==='r' ? 'leaves' : 'bounce'
    if (motion.flowing && !motion.sliding) return 'ride'
  }

  private action(part: Line) {
    const tap=this.touch.matches
    switch (part) {
      case 'grey': return tap ? 'Drag left to walk · Right to look' :
        this.walk.controls.mouseLook ? 'WASD · Mouse to look · Tab for cursor' : 'WASD · Drag to look'
      case 'echo': return tap ? 'Jump twice · 2 min' : 'Space, then Space · 2 min'
      case 'air': return tap ? 'Jump · Float for 2 min' : 'Space · Float for 2 min'
      case 'glide': return tap ? 'Glide · 2 min' : 'Z · Glide for 2 min'
      case 'chime': return 'Play all eight lights'
      case 'roots':
        if (this.garden.pickMode()==='find') return 'Walk to the grey flower'
        if (this.garden.pickMode()!=='wake') return 'Explore · Choose a sleeping flower'
        return tap ? 'Wake bloom' : 'F · Wake bloom'
      case 'dry': case 'kin': case 'near': return tap ? 'Wake bloom' : 'F · Wake bloom'
      case 'take': case 'little': return tap ? 'Take the flower' : 'F · Take the flower'
      case 'grow': return tap ? 'Grow garden' : 'G · Grow garden'
      case 'nectar':
        switch (this.walk.controls.lookCue) {
          case 'tab': return '+1 nectar · Press Tab to look around for an animal'
          case 'click': return '+1 nectar · Click to look around for an animal'
          default: return '+1 nectar · Find a wild animal'
        }
      case 'share': return tap ? 'Give nectar' : 'Y · Give nectar'
      case 'full': return tap ? 'New garden' : 'N · New garden'
      case 'ride': return tap ? 'Ride' : 'Z · Ride'
      case 'plant':
        if (this.garden.field.inBed) {
          if (!this.garden.field.room) return 'Move the ring onto clear soil'
          return tap ? 'Plant' : 'R · Plant'
        }
        if (this.garden.near) return 'Walk into the garden'
        return tap ? 'Go to garden' : 'G · Go to garden'
      default: return ''
    }
  }

  private play(part: Line, action=this.action(part)) {
    this.pause()
    this.part=part
    this.spokenSite=this.springs.blooming?.site.id
    if (part in blooms && this.spokenSite) this.named.add(this.spokenSite)
    else this.heard.add(part)
    this.time=this.waiting=0
    this.card.classList.toggle('aside',!this.intro)
    this.skip.setAttribute('aria-label',this.intro ? 'Skip introduction' : 'Skip hint')
    const [, ,voice,line]=lines[part]
    this.card.dataset.voice=voice
    this.line.textContent=line
    this.hint.textContent=action
    this.hint.hidden=!action
    this.card.hidden=false
  }

  begin() { this.play('grey') }

  notice(key: Moment, detail?: string) {
    if (!this.comments || this.heard.has(key)) return false
    this.play(key,detail)
    return true
  }

  pause() {
    if (!this.source || !this.gate) return
    const t=this.source.context.currentTime
    this.time=Math.max(this.time,t-this.epoch)
    this.gate.gain.setTargetAtTime(0,t,.008)
    this.source.stop(t+.05)
    this.gate=undefined
    this.source=undefined
    this.walk.sound.speaking(false)
  }

  end() {
    this.pause()
    this.card.hidden=true
    this.part=this.subject=undefined
    this.linger=this.quiet=0
  }

  leave() {
    if (this.intro) this.pause()
    else this.end()
  }

  private observe(dt: number) {
    const suggestion=this.suggest()
    if (this.part) {
      if (this.part===suggestion) return
      this.end()
    }
    this.quiet+=dt
    if (suggestion!==this.subject) { this.subject=suggestion; this.linger=0 }
    if (!suggestion || this.heard.has(suggestion)) return
    const {motion}=this.walk
    if (optional.has(suggestion) && (this.quiet<16 || motion.sliding || motion.run>.2)) return
    this.linger+=dt
    if (this.linger>=(suggestion==='rising' || suggestion in blooms ? .12 : optional.has(suggestion) ? 2.8 : .72))
      this.play(suggestion)
  }

  update(dt: number, output: GainNode | undefined, browsing: boolean) {
    const {controls,studio}=this.walk
    if (controls.resting) return
    if (browsing || !controls.interactive || !this.comments && !this.intro) {
      this.linger=0
      if (this.part) this.end()
      return
    }
    if (this.intro && studio.enabled) this.end()
    if (output && !this.requested) void this.load(output.context)
    if (!this.intro && this.comments) this.observe(dt)
    const part=this.part
    if (!part) return
    if (part==='roots' || part==='plant' || part==='nectar') {
      const next=this.action(part)
      if (this.hint.textContent!==next) this.hint.textContent=next
    }
    const [offset,length]=lines[part]
    const duration=part==='grey' ? lines.roots[0] : length
    const ctx=output?.context
    if (this.source && !output) this.pause()
    if (this.source) this.time=this.source.context.currentTime-this.epoch
    else if (ctx && output && this.audio && ctx.state==='running' && this.time<duration) {
      const t=ctx.currentTime
      this.gate=ctx.createGain()
      this.gate.gain.setValueAtTime(0,t).linearRampToValueAtTime(1,t+.012)
      this.source=ctx.createBufferSource()
      this.source.buffer=this.audio
      this.source.connect(this.gate).connect(output)
      this.source.start(t,offset+this.time,duration-this.time)
      this.epoch=t-this.time
      this.walk.sound.speaking(true)
    } else {
      // Until the recording starts, don't burn through unseen captions in a
      // single stalled frame. Once playing, the audio clock above owns time.
      const visible=Math.min(dt,.25)
      if (!ctx || this.time>0 || (this.waiting+=visible)>2) this.time+=visible
    }
    if (this.time>=duration) {
      if (part==='grey') this.play('roots')
      else this.end()
    }
  }
}
