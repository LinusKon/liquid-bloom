import type { Soundscape } from './contact'
import type { FieldSound, Recordings } from './recordings'

type Habitat = NonNullable<Soundscape['habitat']> | 'bay'
interface Scene {
  calls: [FieldSound, FieldSound, FieldSound]
  pitch: number
  cutoff: number
  gap: number
}

// The first sound belongs to the place. The others answer from further out.
const scenes: Record<Habitat, Scene> = {
  bells:   { calls: ['bell', 'bird', 'stream'],  pitch: 1.08, cutoff: 6200, gap: 5.2 },
  pearl:   { calls: ['pearl', 'stream', 'bell'], pitch: .93,  cutoff: 4800, gap: 6.8 },
  lantern: { calls: ['lamp', 'bird', 'bell'],    pitch: .87,  cutoff: 3700, gap: 8.1 },
  crystal: { calls: ['bell', 'pearl', 'bird'],   pitch: 1.16, cutoff: 7600, gap: 7.3 },
  ribbon:  { calls: ['stream', 'bell', 'lamp'],  pitch: 1.03, cutoff: 5100, gap: 5.7 },
  amber:   { calls: ['lamp', 'pearl', 'stream'], pitch: .96,  cutoff: 3200, gap: 7.7 },
  drift:   { calls: ['bird', 'lamp', 'pearl'],   pitch: 1.06, cutoff: 5500, gap: 9.3 },
  grotto:  { calls: ['pearl', 'bell', 'stream'], pitch: .82,  cutoff: 2150, gap: 8.7 },
  wood:    { calls: ['bird', 'stream', 'lamp'],  pitch: .98,  cutoff: 6800, gap: 6.3 },
  bay:     { calls: ['stream', 'pearl', 'bird'], pitch: 1,    cutoff: 4600, gap: 7.1 },
}
const levels = { bell: .18, pearl: .17, lamp: .19, bird: .135, stream: .14 }

// One distant voice, on the game audio clock. No wall-clock callbacks or
// loop boundary: even water arrives as a swell and recedes into a real gap.
export class Nature {
  private readonly level: GainNode
  private readonly color: BiquadFilterNode
  private readonly pan: AudioParam
  private habitat?: Habitat
  private listening=false
  private waterNext=false
  private source?: AudioBufferSourceNode
  private index = 0
  private end = 0
  private next = 0

  constructor(out: AudioNode, private readonly takes: Recordings) {
    const ctx = out.context
    this.level = ctx.createGain()
    this.color = ctx.createBiquadFilter()
    this.color.Q.value = -4
    const stereo = ctx.createStereoPanner()
    this.pan = stereo.pan
    this.level.connect(this.color).connect(stereo).connect(out)
  }

  hasSpace(t: number, seconds: number) {
    return t > this.end + .75 && t + seconds < this.next - .5
  }

  update(t: number, env: Soundscape) {
    const habitat = env.habitat ?? 'bay'
    const gain = this.level.gain
    if (this.habitat !== habitat) {
      // Leave on a short fade, including mid-swell. Crossing back and forth
      // at a boundary shouldn't retrigger the motif at every footstep.
      if (this.source && t < this.end) {
        const held = gain.value
        gain.cancelScheduledValues(t)
        gain.setValueAtTime(held, t)
        this.end = Math.min(this.end, t + .82)
        gain.linearRampToValueAtTime(0, this.end)
        this.source.stop(this.end)
      }
      this.source = undefined
      this.habitat = habitat
      this.index = 0
      this.next = t + 1.5 + Math.random()
    }
    if (this.listening!==!!env.rest) {
      this.listening=!!env.rest
      this.waterNext=this.listening
      // Finish a bell that's already ringing. If there is silence, bring
      // the brook in as the beat fades instead of waiting out the whole gap.
      if (this.listening) this.next=Math.max(this.end+.43,Math.min(this.next,t+.78))
    }
    if (t < this.next) return

    const scene = scenes[habitat]
    const call = this.waterNext ? 'stream' : scene.calls[this.index]
    const buffer = this.takes.field(call)
    if (this.waterNext) {
      this.waterNext=false
      // In a cave a shell answers instead of a garden bird.
      const bird=scene.calls.indexOf('bird')
      this.index=bird>=0 ? bird : 0
    } else this.index = (this.index + (Math.random() < .5 ? 1 : 2)) % scene.calls.length
    if (!buffer) {
      this.next = t + 1
      return
    }

    const water = call === 'stream'
    const source = this.level.context.createBufferSource()
    source.buffer = buffer
    const rate = (call === 'bird' ? 1 : scene.pitch) * (.93 + .14 * Math.random())
    source.playbackRate.value = rate
    const length = buffer.duration * (water ? .69 + .3 * Math.random() : 1)
    const offset = water ? (buffer.duration - length) * Math.random() : 0
    const span = length / rate
    this.end = t + span
    this.next = this.end + scene.gap * (this.listening ? .67 : 1) * (.74 + .63 * Math.random())

    const side = (Math.random() < .5 ? -1 : 1) * (.27 + .36 * Math.random())
    const position = water ? .48 * side + .4 * env.falls * env.pan : side
    this.pan.cancelScheduledValues(t)
    this.pan.setValueAtTime(position, t)
    this.pan.linearRampToValueAtTime(position + (Math.random() - .5) * (water ? .54 : .16), this.end)
    this.color.frequency.value = scene.cutoff * (1 - .28 * env.canopy + .1 * env.opening)
    const volume = levels[call] * (.78 + .22 * Math.random()) * (water ? 1 - .52 * env.falls : 1)
    gain.setValueAtTime(0, t)
    gain.linearRampToValueAtTime(volume, t + (water ? span * .29 : .012))
    gain.setValueAtTime(volume, this.end - (water ? span * .36 : .07))
    gain.linearRampToValueAtTime(0, this.end)
    source.connect(this.level)
    source.start(t, offset, length)
    this.source = source
  }
}
