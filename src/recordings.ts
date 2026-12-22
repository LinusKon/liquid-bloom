import reel from './lacquer.mp3?url'
import bell from './sounds/bell.mp3?url'
import pearl from './sounds/pearl.mp3?url'
import lamp from './sounds/lamp.mp3?url'
import plant from './sounds/plant.mp3?url'
import pet from './sounds/pet.mp3?url'
import shape from './sounds/shape.mp3?url'
import stream from './sounds/stream.mp3?url'
import bird from './sounds/bird.mp3?url'

const tracks = { reel, bell, pearl, lamp, plant, pet, shape, stream, bird }
type Track = keyof typeof tracks
type Touch = 'plant' | 'pet' | 'shape'
export type FieldSound = 'bell' | 'pearl' | 'lamp' | 'stream' | 'bird'

// One gapless mono reel. [offset, length] in milliseconds, with baked fades
// and 55 ms of silence between cuts. Stereo placement belongs to the contact.
const cuts = {
  tread:   [[55,431], [541,318], [914,350], [1319,381]],
  lift:    [[1755,350], [2160,329]],
  land:    [[2544,983]],
  glide:   [[3582,1180], [4817,1543]],
  bead:    [[6415,429], [6899,235], [7189,462]],
  pour:    [[7706,558], [8319,519], [8893,520], [9468,701]],
  pull:    [[10224,350], [10629,480], [11164,371]],
  melt:    [[11590,510], [12155,511], [12721,692]],
  petal:   [[13468,1226], [14749,556], [15360,592]],
  veil:    [[16007,940], [17002,831], [17888,581]],
  unstick: [[18524,310], [18889,319]],
  plip:    [[19263,348], [19666,465]],
  stroke:  [[20186,510], [20751,481], [21287,541]],
  soft:    [[21883,359], [22297,408]],
} as const

type Material = keyof typeof cuts

export class Recordings {
  readonly ready: Promise<void>
  private readonly buffers: Partial<Record<Track, AudioBuffer>> = {}
  private readonly previous: Partial<Record<Material, number>> = {}
  private readonly next: Partial<Record<Touch, number>> = {}

  constructor(private readonly out: AudioNode) {
    // Procedural attacks are immediately playable, including during download.
    this.ready=this.load()
    void this.ready.catch((error: unknown) => {
      if (!(error instanceof TypeError || error instanceof DOMException)) throw error
      console.warn('Material recordings unavailable:', error.message)
    })
  }

  private async load() {
    // Publish each take as soon as it decodes. Only the offline renderer
    // waits for the entire bank; never replay a missed gesture on arrival.
    await Promise.all((Object.keys(tracks) as Track[]).map(async name => {
      const res = await fetch(tracks[name])
      if (!res.ok) throw new DOMException(`${name} returned HTTP ${res.status}`, 'NetworkError')
      this.buffers[name] = await this.out.context.decodeAudioData(await res.arrayBuffer())
    }))
  }

  field(name: FieldSound) {
    return this.buffers[name]
  }

  // The long texture can answer again only after its natural release. The
  // short sync layer below and the synthesized attack stay live on every tap.
  touch(kind: Touch, t: number, volume: number, pan: number, pitch: number) {
    const buffer = this.buffers[kind]
    if (!buffer || t < (this.next[kind] ?? 0)) return
    const rate = pitch * (.94 + .12 * Math.random())
    const gap = kind === 'pet' ? .8 : kind === 'shape' ? .43 : .14
    this.next[kind] = t + buffer.duration / rate + gap * (.7 + Math.random())
    this.cut(buffer, t, 0, buffer.duration, volume * (.9 + .1 * Math.random()), pan, rate)
  }

  play(kind: Material, volume: number, pan: number, pitch = 1) {
    if (!this.buffers.reel || volume < .004) return
    const choices = cuts[kind]
    const last = this.previous[kind]
    let index = Math.floor(Math.random() * (last === undefined ? choices.length : choices.length - 1))
    if (last !== undefined && index >= last && choices.length > 1) index++
    this.previous[kind] = index
    const [offset, length] = choices[index]
    this.cut(this.buffers.reel, this.out.context.currentTime, offset / 1000, length / 1000,
      volume, pan, pitch * (.93 + .14 * Math.random()))
  }

  private cut(buffer: AudioBuffer, t: number, offset: number, length: number, volume: number, pan: number, rate: number) {
    const ctx = this.out.context
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const gain = ctx.createGain()
    const end = t + length / rate
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(volume, t + .003)
    gain.gain.setValueAtTime(volume, end - .015)
    gain.gain.linearRampToValueAtTime(0, end)
    source.connect(gain)
    if (Math.abs(pan) > .02) {
      const stereo = ctx.createStereoPanner()
      stereo.pan.value = Math.max(-1, Math.min(1, pan))
      gain.connect(stereo).connect(this.out)
    } else gain.connect(this.out)
    source.start(t, offset, length)
  }
}
