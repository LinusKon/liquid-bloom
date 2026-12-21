import introduction from './welcome.mp3?url'
import type { Walk } from './walk'

// Times are relative to the first sample of the master. The gaps between
// recordings are handles, not part of a line or a reason to queue the next.
const opening = [
  [0, 'bud', 'Is there somewhere we’re supposed to be?', 'Walk with WASD · Drag to look around', 'Drag left to walk · Drag right to look around'],
  [2.82, 'willow', 'No. Wiggle your toes a little.', 'Hold E to stir the paint', 'Hold a finger still to stir the paint'],
  [5.40, 'bud', 'I’ve got the whole sky on my feet.', 'L · Just listen', 'Tap the leaf to just listen'],
  [8.28, 'willow', 'Try lifting a little paint. See how it makes a hill?', 'Press 2 and drag to lift · B to put the brush away', 'Tap Shape, choose Pull and drag to lift'],
  [12.04, 'bud', 'And if I pick that flower?', 'F · Pick a flower nearby', 'Walk up to a flower and tap Pick'],
  [14.60, 'willow', 'Plant it wherever you like. That’s how a garden starts.', 'G · Start a garden     R · Plant', 'Tap Start a garden, choose a spot, then tap Plant'],
] as const
const moments = {
  pick:     [18.60, 2.32, 'bud', 'Oh, this one’s coming home with us.'],
  friend:   [21.28, 2.20, 'willow', 'I think you’ve made a friend.'],
  planting: [23.84, 1.94, 'bud', 'Oh, it leans towards you.'],
  bed:      [26.14, 2.48, 'willow', 'That little patch of sky is yours now.'],
  yawn:     [28.98, 2.76, 'bud', 'I think that cloud just yawned.'],
  company:  [32.10, 2.84, 'willow', 'Plenty of room here for two.'],
  bells:    [35.30, 2.84, 'bud', 'Listen. It’s raining in the flowers.'],
  pearl:    [38.50, 2.26, 'willow', 'The tide left us a little moon.'],
  lantern:  [41.12, 2.04, 'bud', 'Someone left the lights on for us.'],
  return:   [43.52, 3.08, 'willow', 'Oh, there you are. I saved you a spot.'],
} as const
export type Moment = keyof typeof moments

export class Welcome {
  private readonly card = document.getElementById('welcome')!
  private readonly skip = document.getElementById('skip')!
  private readonly line = document.getElementById('line')!
  private readonly hint = document.getElementById('invitation')!
  private readonly touch = matchMedia('(any-pointer:coarse)')
  private readonly heard = new Set<Moment>()
  private requested = false
  private audio?: AudioBuffer
  private source?: AudioBufferSourceNode
  private gate?: GainNode
  private epoch = 0
  private time = 0
  private waiting = 0
  private index = -1
  private part?: Moment | 'intro'
  private next = 9
  private linger = 0
  private pending?: Moment
  private delay = 0
  private subject?: Moment
  comments = true

  constructor(private readonly walk: Walk) {
    this.skip.addEventListener('click', () => this.end())
  }

  private async load(ctx: BaseAudioContext) {
    this.requested = true
    try {
      const response=await fetch(introduction)
      if (!response.ok) throw new TypeError(`HTTP ${response.status}`)
      this.audio=await ctx.decodeAudioData(await response.arrayBuffer())
    } catch (error) {
      if (!(error instanceof TypeError || error instanceof DOMException)) throw error
      console.warn('Voice recording unavailable. Keeping subtitles.', error)
    }
  }

  private play(part: Moment | 'intro') {
    this.pause()
    this.part=part
    this.time=this.waiting=0
    this.index=-1
    this.pending=undefined
    const intro=part==='intro'
    this.card.classList.toggle('aside', !intro)
    this.skip.setAttribute('aria-label',intro ? 'Skip introduction' : 'Dismiss comment')
    this.hint.hidden=!intro
    if (!intro) {
      this.heard.add(part)
      const [, ,voice,line]=moments[part]
      this.card.dataset.voice=voice
      this.line.textContent=line
    } else this.caption(0)
    this.card.hidden=false
  }

  begin() { this.play('intro') }

  pause() {
    if (!this.source || !this.gate) return
    const t=this.source.context.currentTime
    this.time=Math.max(this.time,t-this.epoch)
    this.gate.gain.setTargetAtTime(0,t,.008)
    this.source.stop(t+.05)
    this.gate=undefined
    this.source=undefined
  }

  end() {
    this.pause()
    this.pending=undefined
    this.linger=0
    this.next=this.part==='intro' ? 12 : 48+this.heard.size*3
    this.card.hidden=true
    this.part=undefined
  }

  // A spoken instruction is still useful after a rest or a trip home.
  // A remark about the place we've just left is not.
  leave() {
    if (this.part==='intro') this.pause()
    else if (this.part) this.end()
    this.pending=undefined
    this.linger=0
    this.next=Math.max(6,this.next)
  }

  // At most one thought about the current moment. Never deliver missed
  // dialogue after closing a book, leaving a place, or returning from rest.
  notice(key: Moment) {
    if (!this.comments || this.next>0 || this.part || this.heard.has(key)) return
    this.pending=key
    this.delay=key==='bed' ? 2.3 : 1.1
  }

  private caption(i: number) {
    this.index=i
    const [,voice,line,keys,tap]=opening[i]
    this.card.dataset.voice=voice
    this.line.textContent=line
    this.hint.textContent=this.touch.matches ? tap : keys
  }

  private observe(dt: number) {
    this.next-=dt
    if (this.next>0) return
    if (this.pending) {
      this.delay-=dt
      if (this.delay<=0) this.play(this.pending)
      return
    }
    const {world,controls,motion}=this.walk
    const site=world.habitat
    const lookingUp=controls.pitch>.11 && motion.pace<.035
    const place=site==='bells' || site==='pearl' || site==='lantern' ? site : undefined
    const key=lookingUp ? 'yawn' : place
    if (this.subject!==key) { this.subject=key; this.linger=0 }
    if (!key || this.heard.has(key)) { this.linger=0; return }
    this.linger+=dt
    if (this.linger>(lookingUp ? 4 : 6)) this.play(key)
  }

  update(dt: number, output: GainNode | undefined, browsing: boolean) {
    const {controls,motion,studio}=this.walk
    if (controls.resting) return
    if (this.part!=='intro') {
      const quiet=!output || !this.comments || !controls.interactive || studio.enabled || browsing
      // Wait for a gentle pace before starting, but never clip a word if
      // the walker takes a step off a shell or decides to jump.
      if (quiet || (!this.part && (!motion.grounded || motion.run>.2 || motion.sliding))) {
        this.linger=0
        this.pending=undefined
        if (this.part) this.end()
        return
      }
    }
    if (output && !this.requested) void this.load(output.context)
    if (!this.part) { this.observe(dt); return }
    const intro=this.part==='intro'
    const clip=this.part==='intro' ? null : moments[this.part]
    const offset=clip ? clip[0] : 0, duration=clip ? clip[1] : 18.24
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
    } else if (!ctx || this.time>0 || (this.waiting+=dt)>2) this.time+=dt
    if (this.time>=duration) this.end()
    else if (intro) {
      let i=this.index
      while (i+1<opening.length && this.time>=opening[i+1][0]) i++
      if (this.index!==i) this.caption(i)
    }
  }
}
