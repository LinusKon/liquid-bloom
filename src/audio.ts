import type { Soundscape } from './contact'
import { Foley, type Cue } from './foley'
import { Score } from './score'

// A blocked or interrupted context can be requested again on the next gesture.
function unavailable(error: unknown) {
  if (!(error instanceof DOMException)) throw error
}

// Exact silence after the de-zipper, including on browsers without cancelAndHoldAtTime.
function fade(param: AudioParam, value: number, t: number, time = .009) {
  param.cancelScheduledValues(t)
  param.setTargetAtTime(value, t, time)
  param.setValueAtTime(value, t + 7 * time)
}

class Sound {
  readonly master: GainNode
  readonly music: GainNode
  readonly effects: GainNode
  readonly ambience: GainNode
  readonly voices: GainNode
  readonly score: Score
  readonly foley: Foley
  private readonly keys: GainNode
  private readonly rhythm: GainNode
  private rest = 0
  private nextSpace = 0

  constructor(readonly ctx: AudioContext, music: number, effects: number, ambience: number, voices: number) {
    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.music = ctx.createGain()
    this.music.gain.value = music
    this.effects = ctx.createGain()
    this.effects.gain.value = effects
    this.ambience = ctx.createGain()
    this.ambience.gain.value = ambience
    this.voices = ctx.createGain()
    this.voices.gain.value = voices

    // A memoryless safety limiter. Linear below .66, with a soft knee up to
    // the ceiling. A loud landing can't duck the other buses or delay a tap.
    const limiter = ctx.createWaveShaper()
    const curve = new Float32Array(1025)
    for (let i = 0; i < curve.length; i++) {
      const x = i / 512 - 1
      curve[i] = Math.abs(x) <= .66 ? x : Math.sign(x) * (.66 + .28 * Math.tanh((Math.abs(x) - .66) / .28))
    }
    limiter.curve = curve
    this.music.connect(limiter)
    this.effects.connect(limiter)
    this.ambience.connect(limiter)
    this.voices.connect(limiter)
    limiter.connect(this.master).connect(ctx.destination)
    // Keep the transport running under the fade. Both returns, including
    // the piano's stereo delay, stay upstream of the player's music fader.
    this.keys = ctx.createGain()
    this.rhythm = ctx.createGain()
    this.keys.connect(this.music)
    this.rhythm.connect(this.music)
    this.score = new Score(ctx, this.keys, this.rhythm)
    this.foley = new Foley(ctx, this.score, this.effects, this.ambience)
  }

  update(env: Soundscape) {
    const t = this.ctx.currentTime
    this.score.schedule(.46)
    // The audio clock also throttles automation while a mobile context is
    // interrupted, even if the game's animation frames continue to arrive.
    if (t < this.nextSpace) return
    this.nextSpace = t + .05
    const rest = env.rest ?? 0
    if (rest !== this.rest) {
      const time = rest > this.rest ? .55 : .24
      fade(this.rhythm.gain, 1 - rest, t, time)
      fade(this.keys.gain, 1 - .6 * rest, t, time)
      this.rest = rest
    }
    this.score.space(t, env.canopy, env.opening)
    this.foley.update(t, env)
  }
}

export class BloomAudio {
  private sound?: Sound
  private active = false
  private suspendTimer?: number
  private music = .8
  private effects = .85
  private ambience = .72
  private voices = .92
  private talking = false

  get narration() { return this.active ? this.sound?.voices : undefined }

  // Make room for the words, without losing the beat or the sound of
  // paint arriving. Subtitles alone never touch the player's mix.
  speaking(talking: boolean) {
    this.talking=talking
    const s=this.sound
    if (s) fade(s.music.gain,this.music*(talking ? .65 : 1),s.ctx.currentTime,talking ? .065 : .27)
  }

  setMix(music: number, effects: number, ambience: number, voices: number): void {
    this.music = Math.min(1, Math.max(0, music))
    this.effects = Math.min(1, Math.max(0, effects))
    this.ambience = Math.min(1, Math.max(0, ambience))
    this.voices = Math.min(1, Math.max(0, voices))
    const s = this.sound
    if (!s) return
    const t = s.ctx.currentTime
    fade(s.music.gain, this.music*(this.talking ? .65 : 1), t)
    fade(s.effects.gain, this.effects, t)
    fade(s.ambience.gain, this.ambience, t)
    fade(s.voices.gain, this.voices, t)
  }

  private device() {
    if (!this.sound) {
      if (!globalThis.AudioContext) return
      let ctx: AudioContext
      try {
        ctx = new AudioContext({ latencyHint: 'interactive' })
      } catch (error) {
        unavailable(error)
        return
      }
      this.sound = new Sound(ctx, this.music, this.effects, this.ambience, this.voices)
      ctx.onstatechange = () => {
        if (this.active && (ctx.state as string) === 'interrupted') void ctx.resume().catch(unavailable)
      }
    }
    return this.sound
  }

  // Menu feedback must never open the paused world mix, in particular its
  // looping falls and any reverb tails that were suspended with the game.
  feedback() {
    if (!this.effects) return
    const s = this.device()
    if (!s) return
    const {ctx} = s
    window.clearTimeout(this.suspendTimer)
    void ctx.resume().catch(unavailable)
    const t = ctx.currentTime
    const drop = ctx.createOscillator()
    const gain = ctx.createGain()
    drop.frequency.setValueAtTime(346,t)
    drop.frequency.exponentialRampToValueAtTime(643,t+.038)
    drop.frequency.exponentialRampToValueAtTime(586,t+.11)
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(.073*this.effects,t+.006)
    gain.gain.exponentialRampToValueAtTime(.0001,t+.132)
    drop.connect(gain).connect(ctx.destination)
    drop.start(t)
    drop.stop(t+.135)
    this.suspendTimer = window.setTimeout(()=>{ void ctx.suspend().catch(unavailable) },260)
  }

  setActive(active: boolean): void {
    if (!active && !this.sound) return
    const s = this.device()
    if (!s) return
    const { ctx, master, score } = s
    this.active = active
    window.clearTimeout(this.suspendTimer)
    fade(master.gain, active ? 1 : 0, ctx.currentTime, active ? .028 : .016)
    if (active) {
      // Keep resume inside the gesture, even if a preceding suspend is pending.
      void ctx.resume().catch(unavailable)
      score.schedule(1.5)
    } else {
      this.suspendTimer = window.setTimeout(() => { void ctx.suspend().catch(unavailable) }, 140)
    }
  }

  update(_dt: number, env: Soundscape): void {
    if (this.active) this.sound?.update(env)
  }

  chime(degree: number, intensity: number, pan: number) {
    if (this.active) this.sound?.foley.chime(degree,intensity,pan)
  }

  cue(kind: Cue, intensity = 1, pan = 0): void {
    if (this.active) this.sound?.foley.play(kind, intensity, pan)
  }

  harvest(tier: number): void {
    if (this.active) this.sound?.foley.harvest(tier)
  }

  crossing(arrived: boolean, reduced: boolean): void {
    if (this.active) this.sound?.foley.crossing(arrived, reduced)
  }

  step(intensity: number, pan: number): void {
    if (this.active) this.sound?.foley.play('step', intensity, pan)
  }

  burst(power: number): void {
    if (this.active) this.sound?.foley.play(power < 0 ? 'lift' : 'land', Math.abs(power), 0)
  }

  skim(): void {
    if (this.active) this.sound?.foley.play('skim', 1, 0)
  }

  stroke(intensity: number, pan: number): void {
    if (this.active) this.sound?.foley.play('stroke', intensity, pan)
  }

  drop(intensity: number, pan: number): void {
    if (this.active) this.sound?.foley.play('drop', intensity, pan)
  }
}
