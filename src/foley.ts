import type { Soundscape } from './contact'
import { Recordings } from './recordings'
import type { Score } from './score'
import { Nature } from './soundscape'

export type Cue = 'pour' | 'pull' | 'melt' | 'release' | 'undo' | 'redo' | 'select' | 'bloom' | 'gate' | 'pearl' | 'button' | 'slide' | 'root' | 'pluck' | 'nectar' | 'sip' | 'pet'
const intervals = {
  step: .09, lift: .12, land: .12, skim: .21, stroke: .16, drop: .18,
  pour: .17, pull: .15, melt: .24, release: .12, undo: .085, redo: .085, select: .063,
  bloom: .38, gate: .65, pearl: .11, button: .046, slide: .24, pluck: .10, root: .16,
  nectar:.76, sip:.54, pet:.35,
}
type Action = keyof typeof intervals
const random = (lo: number, hi: number) => lo + Math.random() * (hi - lo)

export class Foley {
  private readonly noise: AudioBuffer
  private readonly glaze: PeriodicWave
  private readonly petal: PeriodicWave
  private readonly close: GainNode
  private readonly takes: Recordings
  private readonly nature: Nature
  get ready() { return this.takes.ready }
  private readonly reflected: GainNode
  private readonly streams: { level: AudioParam; pan: AudioParam; cutoff: AudioParam }[] = []
  private readonly next: Partial<Record<Action, number>> = {}
  private last = 0
  private credits = 8
  private nextAir = 0
  private nextBead = 0
  private bead = 0
  private depth = 0

  constructor(private readonly ctx: BaseAudioContext, private readonly score: Score,
    effects: AudioNode, private readonly ambience: AudioNode) {
    this.glaze = ctx.createPeriodicWave(new Float32Array(4), new Float32Array([0, 1, .21, .072]))
    this.petal = ctx.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, .052, .26, .024, .093]))
    this.noise = ctx.createBuffer(1, 3 * 22050, 22050)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = random(-1, 1)

    // Early reflections off the cupped petals. Return to the effects fader,
    // never the atmosphere: turning down one category also silences its tails.
    this.close = ctx.createGain()
    this.close.connect(effects)
    this.takes = new Recordings(this.close)
    this.nature = new Nature(ambience, this.takes)
    this.reflected = ctx.createGain()
    this.reflected.gain.value = .135
    const filter = ctx.createBiquadFilter()
    filter.frequency.value = 2300
    this.close.connect(filter).connect(this.reflected)
    for (const side of [-1, 1]) {
      const tap = ctx.createDelay(.2)
      tap.delayTime.value = side === 1 ? .127 : .073
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = side * .64
      this.reflected.connect(tap).connect(stereo).connect(effects)
    }

    // Two spatially separate threads of a fall, two lips of the moving wake.
    // These are the only perpetual sources. All four are silent at rest away
    // from water, and motion never puts anything on the ambience bus.
    for (let i = 0; i < 4; i++) {
      const source = ctx.createBufferSource()
      source.buffer = this.noise
      source.loop = true
      source.playbackRate.value = .67 + i * .103
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.Q.value = i < 2 ? .62 : 1.04
      const level = ctx.createGain()
      level.gain.value = 0
      const stereo = ctx.createStereoPanner()
      source.connect(band).connect(level).connect(stereo).connect(i < 2 ? ambience : effects)
      source.start(0, random(0, 3))
      this.streams.push({ level: level.gain, cutoff: band.frequency, pan: stereo.pan })
    }
  }

  update(t: number, env: Soundscape) {
    const { canopy, falls, opening, pan, slide, run, stirring } = env
    this.depth = canopy * (1 - opening)
    this.reflected.gain.setTargetAtTime(.083 + .143 * this.depth, t, .22)
    for (let i = 0; i < 4; i++) {
      const layer = this.streams[i]
      const high = i % 2 === 1
      const swell = Math.sin(t * (high ? .69 : .43) + i * 2)
      const edge = slide * (1 + .21 * Math.sin(22 * t + i) + .13 * Math.sin(37 * t))
      const level = i < 2 ? falls * (high ? .057 : .092) * (1 + .16 * swell)
        : (.05 * stirring + .04 * run) * (1 + .27 * swell) + (high ? .073 : .17) * edge
      const air = (high ? 1510 : 542) * (1 + .17 * swell - .42 * this.depth)
      const cutoff = i < 2 ? air : (air + 410 * run + 260 * stirring) * (1 - slide) + slide * ((high ? 850 : 237) + 93 * edge)
      layer.level.setTargetAtTime(level, t, i < 2 ? .21 : .073)
      layer.pan.setTargetAtTime((high ? 1 : -1) * .29 + (i < 2 ? .69 * pan : .09 * swell), t, .09)
      layer.cutoff.setTargetAtTime(cutoff, t, .091)
    }
    // Leave room around the calls. A soft harmonic can surface in a long
    // gap, still following the keys even when music is faded out.
    this.nature.update(t, env)
    if (t >= this.nextAir && this.nature.hasSpace(t, 3.7)) {
      const side = random(-.8, .8)
      const level = .023 + .013 * canopy + .007 * opening
      const note = this.score.pitch(t, this.depth > .45 ? 2 : 4)
      this.ring(t, note * .991, note, .52, level, 3.3, side, .38, this.petal, this.ambience)
      this.ring(t + .19, note * 1.991, note * 2, .72, level * .37, 2.1, -side, .51, this.glaze, this.ambience)
      this.nextAir = t + random(9, 17) - 1.6 * canopy
    }
    if (falls > .1 && t >= this.nextBead) {
      const f = this.score.pitch(t, 3 + Math.floor(random(0, 3)))
      this.ring(t, f * .76, f * 2, .054, .046 * falls, .43, pan * .74 + random(-.23, .23), .009, this.glaze, this.ambience)
      this.nextBead = t + random(1.12, 3.26) / (.5 + falls)
    }
  }

  private envelope(out: AudioNode, t: number, level: number, attack: number, decay: number, pan: number) {
    const amp = this.ctx.createGain()
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(level, t + attack)
    amp.gain.exponentialRampToValueAtTime(level * .001, t + attack + decay)
    if (pan) {
      const stereo = this.ctx.createStereoPanner()
      stereo.pan.value = Math.max(-1, Math.min(1, pan))
      amp.connect(stereo).connect(out)
    } else amp.connect(out)
    return amp
  }

  private ring(t: number, from: number, to: number, glide: number, level: number, decay: number, pan: number,
    attack = .005, wave = this.glaze, out: AudioNode = this.close) {
    const source = this.ctx.createOscillator()
    source.setPeriodicWave(wave)
    source.frequency.setValueAtTime(from, t)
    source.frequency.exponentialRampToValueAtTime(to, t + glide)
    source.connect(this.envelope(out, t, level, attack, decay, pan))
    source.start(t)
    source.stop(t + attack + decay)
  }

  private brush(t: number, from: number, to: number, level: number, decay: number, pan: number, attack = .006) {
    const source = this.ctx.createBufferSource()
    source.buffer = this.noise
    const band = this.ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.Q.value = 1.23 + .4 * this.depth
    band.frequency.setValueAtTime(from, t)
    band.frequency.exponentialRampToValueAtTime(to, t + attack + decay * .42)
    source.connect(band).connect(this.envelope(this.close, t, level, attack, decay, pan))
    source.start(t, random(0, 1.5))
    source.stop(t + attack + decay)
  }

  chime(degree: number, intensity: number, pan: number) {
    const t=this.ctx.currentTime
    const f=this.score.pitch(t,degree+2)
    const weight=.082*intensity
    if (intensity>.54) this.takes.play('plip',.108*intensity,pan,1.18+.07*degree)
    this.ring(t,f*.965,f,.035,weight,1.91,pan,.016,this.petal)
    this.ring(t+.026,f*2.04,f*2.001,.083,weight*.42,1.26,pan*.81,.034)
    this.brush(t,1850,830,.14*intensity,.33,pan,.008)
  }

  // A soft, damp hit sits under the root. The answer finishes as the flower
  // unfolds, with an extra glass overtone for each step up in rarity.
  harvest(tier: number) {
    const t = this.ctx.currentTime
    const bass = this.score.pitch(t, 1)
    this.takes.touch('plant', t, .28, -.08, .88 + .045 * tier)
    this.takes.play('tread', .22, -.08, .79)
    this.takes.play('plip', .32, .11, .94 + tier * .055)
    this.ring(t, bass * 1.54, bass * .47, .116, .191, .48, 0, .011)
    this.brush(t, 1760, 246, .32, .32, .1, .007)
    this.brush(t + .086, 450, 3150, .156, .57, -.17, .142)
    for (let i = 0; i < 3 + tier; i++) {
      const at = t + .081 + i * .091 + .003 * i * i
      const f = this.score.pitch(t, 2 + (i % 4)) * (i < 3 ? 1 : 2)
      const pan = Math.sin(i * 2.47 - .62) * .38
      const amp = .132 / (1 + i * .23)
      this.ring(at, f * .76, f, .034, amp, 1.56, pan, .013, this.petal)
      this.ring(at + .019, f * 2.039, f * 2.002, .064, amp * .37, .98, -pan, .024)
    }
    this.ring(t + .32, bass * 1.976, bass * 2, .19, .079, 2.49, 0, .094, this.glaze)
  }

  // Separate entry and arrival cues: pausing before the crossing or leaving
  // a world never schedules the second half against the wrong place.
  crossing(arrived: boolean, reduced: boolean) {
    const t = this.ctx.currentTime
    const f = this.score.pitch(t, 2)
    if (reduced) {
      this.ring(t, f * .96, f, .064, .057, .84, arrived ? .16 : -.16, .041)
      return
    }
    this.takes.play(arrived ? 'petal' : 'veil', .29, 0, arrived ? .87 : .75)
    for (let i = 0; i < 4; i++) {
      const at = t + i * .148
      const p = (i % 2 ? 1 : -1) * (arrived ? .23 + .14*i : .72 - .15*i)
      const note = this.score.pitch(t, arrived ? 5-i : 2+i)
      this.brush(at, arrived ? 1400 : 217, arrived ? 170 : 1830, .26, .69, p, .15)
      this.ring(at, note * (arrived ? 1.62 : .5), note, .216, .075, 1.43, p, .13, this.petal)
    }
    this.ring(t, f * (arrived ? .95 : .29), f * .5, .58, .12, 1.55, 0, .16)
  }

  play(kind: Action, intensity: number, pan: number) {
    const t = this.ctx.currentTime
    if (!(intensity > 0) || t < (this.next[kind] ?? 0)) return
    // Per-gesture refractory periods plus a shared budget for simultaneous
    // contacts. No unbounded voice registry, event queue or end callbacks.
    this.credits = Math.min(8, this.credits + (t - this.last) * 18)
    this.last = t
    if (this.credits < 1) return
    this.credits--
    this.next[kind] = t + intervals[kind]
    const w = Math.sqrt(Math.min(1.7, intensity))
    const f = this.score.pitch(t, 2 + Math.floor(random(0, 3)))
    const p = Math.max(-1, Math.min(1, pan))
    switch (kind) {
      case 'step': {
        this.takes.play('tread', .235*w, p, 1.11-.17*w)
        const body = random(149, 179) + p * 9
        this.ring(t, body, 77 + p * 7, .079, .139 * w, .28, p)
        this.brush(t, random(950, 1280), 295, .19 * w, .31, p, .014)
        this.ring(t + random(.078, .12), f * .65, f, .046, .041 * w, .39, p * .65)
        break
      }
      case 'lift':
      case 'pull':
        if (kind === 'pull') this.takes.touch('shape', t, .26*w, p, 1.18 - .16*w)
        this.takes.play(kind, (kind==='lift' ? .27 : .19)*w, p, 1.07-.13*w)
        this.brush(t, 273, 1600, .24 * w, .27, p, .031)
        this.ring(t + .019, f * .38, f, .143, .094 * w, .4, p, .047)
        this.ring(t + .155, f * .86, f * 2, .043, .042 * w, .23, p - .13)
        break
      case 'land':
        this.next.step = t + .14
        this.takes.play('land', .34*w, p, 1.18-.26*w)
        this.ring(t, 164, 53, .117, .205 * w, .43, p, .009)
        this.brush(t, 1100, 220, .42 * w, .52, p, .016)
        for (const side of [-1, 1]) {
          const at = t + .093 + side * .034
          this.brush(at, 1460, 510, .17 * w, .39, side * .52, .042)
          this.ring(at + .026, f * .68, f * (side > 0 ? 1 : .5), .082, .065 * w, .66, side * .46)
        }
        break
      case 'slide':
      case 'skim':
        this.takes.play('glide', .213*w, p, 1.08)
        this.ring(t, kind === 'skim' ? 154 : 211, 58, .19, .128 * w, .49, p, .019)
        this.brush(t, 1380, 318, .43 * w, .62, p, .032)
        this.brush(t + .091, 370, 162, .36 * w, .54, p + .22, .084)
        break
      case 'stroke':
      case 'pour':
        this.takes.play(kind, (kind==='pour' ? .29 : .145)*w, p, 1.06-.21*w)
        this.brush(t, 420, 1200 + w * 580, .24 * w, .78, p, .057)
        this.ring(t + .012, 206, 84, .106, .077 * w, .38, p, .022)
        this.ring(t, f * .46, f * .5, .21, .091 * w, 1.11, p, .095)
        if (kind === 'pour') {
          this.takes.touch('shape', t, .16*w, p, .93)
          this.ring(t + .084, f * 1.38, f, .084, .064 * w, .43, p + .11)
          this.ring(t + .167, f * .68, f * 2, .066, .044 * w, .34, p - .17)
        }
        break
      case 'melt':
        this.takes.touch('shape', t, .21*w, p, .79)
        this.takes.play('melt', .26*w, p, .81)
        this.brush(t, 1740, 136, .32 * w, .88, p, .06)
        this.ring(t, f * 1.036, f * .25, .44, .097 * w, .95, p, .064)
        this.ring(t + .14, f, f * .5, .32, .052 * w, .84, p + .25, .082)
        break
      case 'drop':
      case 'pearl':
      case 'release': {
        this.takes.play(kind==='release' ? 'unstick' : 'bead', .174*w, p, kind==='pearl' ? 1.27 : .94)
        const note = kind === 'drop' ? f : this.score.pitch(t, 2 + this.bead++ % 4)
        this.brush(t, 1440, 587, .094 * w, .18, p)
        this.ring(t, note * .61, note * 2, .042, .082 * w, .26, p)
        this.ring(t + .04, note * 1.027, note, .083, .078 * w, kind === 'release' ? .72 : 1.91, p * .75, .023)
        break
      }
      case 'bloom':
      case 'gate': {
        const gate = kind === 'gate'
        this.takes.play(gate ? 'veil' : 'petal', (gate ? .34 : .22)*w, p, gate ? .74 : .89)
        this.brush(t, 239, gate ? 719 : 1973, .21 * w, 1.02, p, .19)
        for (let i = 0; i < 4; i++) {
          const at = t + i * (gate ? .102 : .074)
          const note = this.score.pitch(at, i + 2) * (gate ? .5 : 1)
          this.ring(at, note * (gate ? .91 : .978), note, .135, .078 * w, gate ? 2.75 : 1.62,
            p + (i - 1.5) * .19, gate ? .109 : .053, this.petal)
        }
        if (gate) this.ring(t, f * .25, f * .5, .29, .123 * w, 2.4, p, .142)
        break
      }
      case 'nectar': {
        // Answer the last plucked note as the droplet lifts free.
        const lift=t+.48
        this.brush(lift,720,3260,.112*w,.83,-.18,.156)
        for (let i=0;i<4;i++) {
          const at=lift+i*(.144+.018*i), note=this.score.pitch(at,2+i)*2
          this.ring(at,note*.68,note,.078,.084*w,1.93,.35*Math.sin(i*2),.026,this.petal)
          this.ring(at+.025,note*2.028,note*2,.105,.031*w,1.18,0,.039)
        }
        break
      }
      case 'pet':
        // The animal has its own pitched reply. Keep the hand low and soft.
        this.takes.play('soft', .15*w, p, .9)
        this.brush(t, random(780, 1090), 264, .18*w, .36, p, .018)
        this.takes.touch('pet', t + .045, .45*w, p, .97)
        break
      case 'sip':
        // Follow the bead into the little muzzle rather than the camera.
        this.takes.touch('pet', t + .45, .22*w, p, .91)
        this.takes.play('bead',.18*w,p*.4,1.13)
        this.ring(t+.19,f*.66,f*1.2,.19,.091*w,.63,p*.7,.08)
        this.brush(t+.31,2240,396,.132*w,.31,p,.047)
        this.ring(t+.39,f*1.8,f,.067,.099*w,.8,p,.019,this.petal)
        break
      case 'pluck':
        // A short sticky break, then the much lighter ring of the petal.
        this.takes.play('unstick',.16*w,p,1.23)
        this.brush(t,970,3940,.12*w,.14,p,.015)
        this.ring(t+.036,f*.68,f,.051,.092*w,.64,p,.012,this.petal)
        this.ring(t+.13,f*1.94,f*2,.024,.038*w,.71,p+.16,.011)
        break
      case 'root':
        this.takes.touch('plant', t, .26*w, p, 1.12 - .3*w)
        this.takes.play('tread',.15*w,p,.72)
        this.takes.play('petal',.15*w,p,1.13)
        this.ring(t,172,69,.1,.123*w,.37,p,.019)
        this.brush(t,1316,287,.21*w,.48,p,.008)
        if (intensity >= 1) {
          this.takes.play('pour',.34,0,.72)
          this.brush(t,210,1230,.33,1.79,-.32,.36)
          this.brush(t+.32,362,1620,.28,1.42,.41,.48)
          this.ring(t+.04,68,123,.65,.135,2.11,0,.18)
          for (let i=0;i<4;i++) {
            const start=t+.42+.29*i, note=this.score.pitch(start,2+i)
            this.ring(start,note*.94,note,.083,.088,1.68,.34*(i-1.5),.041,this.petal)
          }
        } else this.ring(t+.082,f*.76,f,.062,.09*w,.86,p,.012,this.petal)
        break
      case 'undo':
      case 'redo': {
        const reverse = kind === 'undo'
        this.takes.play(reverse ? 'unstick' : 'soft', .14*w, p, reverse ? .83 : 1.24)
        this.brush(t, reverse ? 1700 : 390, reverse ? 390 : 1700, .154 * w, .22, p, .026)
        this.ring(t, f, f * (reverse ? .5 : 2), .103, .069 * w, .39, p, .017)
        break
      }
      case 'select':
      case 'button': {
        this.takes.play('bead', .094*w, p, kind==='button' ? 1.28 : 1.55)
        const note = kind === 'button' ? f * .5 : this.score.pitch(t, 2 + this.bead++ % 4)
        this.brush(t, 1920, 730, .138 * w, .11, p)
        this.ring(t, note * 1.87, note, .034, .096 * w, .23, p)
        this.ring(t + .028, note * .85, note * 2, .023, .037 * w, .18, p + .08)
      }
    }
  }
}
