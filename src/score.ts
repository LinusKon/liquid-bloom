// Four beats at 72 BPM, two bars to a chord. Eighteen eight-bar phrases
// make one 480-second orbit. The transport never resets at the seam.
const tick = 60 / 72 / 4
const hz = (note: number) => 440 * 2 ** ((note - 69) / 12)

// Sub, left hand, right hand, then the high colour of the chord.
const D = [38, 54, 57, 61, 64, 69] // Dmaj9
const B = [35, 50, 57, 61, 64, 66] // Bm11
const F = [30, 52, 57, 61, 64, 69] // F#m7
const G = [31, 50, 55, 59, 66, 69] // Gmaj9
const E = [40, 50, 55, 59, 66, 71] // Em9
const A = [33, 52, 55, 59, 62, 69] // A9sus
const C = [36, 52, 55, 59, 62, 67] // Cmaj9, borrowed from D minor
const H = [34, 50, 53, 57, 60, 65] // Bbmaj9
const L = [33, 52, 57, 61, 66, 71] // A6/9
const S = [38, 55, 59, 62, 64, 71] // G6/D

// Each answer is played in the second bar of a change. Pairs are sixteenth
// offset and voice index; the harmony reharmonises the same little gestures.
const bud = [6, 4, 11, 5, 14, 3]
const eddy = [1, 5, 3, 4, 6, 3, 12, 2]
const arch = [2, 2, 5, 3, 8, 5, 10, 4, 14, 3]
const rain = [4, 5, 9, 4, 10, 3, 13, 4]
const hush = [7, 4, 12, 3]
const phrases = [
  // One bar of keys alone, then the soft half-time pocket.
  { chords: [D, B, G, A], drums: 1, reply: hush },
  { chords: [D, F, G, L], drums: 2, reply: bud },
  { chords: [B, F, G, A], drums: 2, reply: bud },
  { chords: [B, E, S, L], drums: 3, reply: eddy },
  { chords: [G, F, E, D], drums: 2, reply: arch },
  { chords: [G, F, C, A], drums: 1, reply: rain },
  // A descending middle eight opens out into a suspended, almost beatless pool.
  { chords: [C, B, H, A], drums: 3, reply: eddy },
  { chords: [G, D, E, L], drums: 2, reply: hush },
  { chords: [S, D, C, G], drums: 0, reply: rain },
  { chords: [E, F, G, A], drums: 1, reply: arch },
  { chords: [B, F, G, A], drums: 3, reply: bud },
  { chords: [B, F, E, L], drums: 2, reply: rain },
  { chords: [G, F, B, S], drums: 1, reply: eddy },
  { chords: [C, G, H, A], drums: 2, reply: arch },
  { chords: [D, F, G, E], drums: 3, reply: rain },
  { chords: [B, A, G, L], drums: 3, reply: bud },
  { chords: [G, F, E, A], drums: 2, reply: eddy },
  { chords: [D, B, S, A], drums: 1, reply: hush },
]
const cycle = phrases.length * 128
const kicks = [[0, 7, 10], [0, 6, 13], [0, 10, 14], [0, 3, 11]]

// The score's microtiming and sampled noise repeat, independent of player input.
function grain(seed: number) {
  const x = Math.imul(seed ^ 0x14a9, 0x45d9f3b)
  return (Math.imul(x ^ (x >>> 16), 0x45d9f3b) >>> 0) / 4294967296
}

function instrument(ctx: BaseAudioContext, seconds: number, wave: (t: number, i: number) => number) {
  const buffer = ctx.createBuffer(1, Math.ceil(seconds * 24000), 24000)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) {
    const t = i / buffer.sampleRate
    data[i] = wave(t, i) * Math.min(1, i / 36, (data.length - i - 1) / 250)
  }
  return buffer
}

// A3 electric piano: felt attack, a brief inharmonic tine and two pickups
// beating slowly against each other. The shorter reed voice answers it.
function piano(ctx: BaseAudioContext) {
  return instrument(ctx, 4.5, (t, i) => {
    const p = 440 * Math.PI * t + .14 * Math.sin(10 * t)
    const bark = .53 * Math.exp(-5 * t) * Math.sin(2.003 * p)
    const hammer = t < .08 ? (grain(i) - .5) * .14 * Math.exp(-95 * t) : 0
    const bell = t < .65 ? .12 * Math.exp(-11 * t) * Math.sin(5.94 * p) : 0
    return Math.exp(-1.04 * t) * (.67 * Math.sin(p + bark) + .22 * Math.sin(.997 * p)
      + .19 * Math.sin(2.001 * p) + .09 * Math.exp(-2 * t) * Math.sin(3.009 * p) + bell + hammer)
  })
}

export class Score {
  private start = Infinity
  private next = 0
  private readonly keys: BiquadFilterNode
  private readonly tine: AudioBuffer
  private readonly reed: AudioBuffer
  private readonly rim: AudioBuffer
  private readonly hat: AudioBuffer
  private readonly kick: AudioBuffer
  private readonly sub: PeriodicWave

  constructor(private readonly ctx: BaseAudioContext, out: AudioNode, private readonly rhythm: AudioNode = out) {
    this.keys = ctx.createBiquadFilter()
    this.keys.frequency.value = 2550
    this.keys.Q.value = -3
    this.keys.connect(out)
    // A quiet dotted-eighth answer off each bank. Only the pitched instruments
    // feed the taps; the short 808 and the rim stay close to the listener.
    for (const side of [-1, 1]) {
      const echo = ctx.createDelay(1)
      echo.delayTime.value = (side < 0 ? 2 : 3) * tick
      const send = ctx.createGain()
      send.gain.value = side < 0 ? .105 : .14
      const pan = ctx.createStereoPanner()
      pan.pan.value = side * .63
      this.keys.connect(echo).connect(send).connect(pan).connect(out)
    }
    this.tine = piano(ctx)
    this.reed = instrument(ctx, 1.7, t => {
      const p = 440 * Math.PI * t + .065 * Math.sin(27 * t)
      return Math.min(1, 44 * t) * Math.exp(-2.9 * t) * (Math.sin(p) + .29 * Math.sin(p * 2.01)
        + .36 * Math.exp(-18 * t) * Math.sin(4.9 * p))
    })
    this.kick = instrument(ctx, .55, (t, i) => {
      const p = 2 * Math.PI * (47 * t + 2.62 * (1 - Math.exp(-39 * t)))
      return Math.exp(-10 * t) * Math.tanh(1.52 * Math.sin(p)) + .34 * (grain(i) - .5) * Math.exp(-129 * t)
    })
    this.rim = instrument(ctx, .37, (t, i) => {
      const p = 2 * Math.PI * t
      const stick = Math.sin(p * 473) + .44 * Math.sin(p * 834) + .21 * Math.sin(p * 1673)
      const clap = Math.exp(-29 * Math.abs(t - .012)) + .35 * Math.exp(-45 * Math.abs(t - .032))
      return .53 * stick * Math.exp(-54 * t) + .48 * Math.sin(p * 187) * Math.exp(-24 * t) + (grain(i) - .5) * clap
    })
    this.hat = instrument(ctx, .42, (t, i) => {
      const p = 2 * Math.PI * t
      const metal = .11 * Math.sin(p * 5347) + .08 * Math.sin(p * 7683) + .06 * Math.sin(p * 4112)
      return (grain(i) - grain(i - 1) + metal) * Math.exp(-13 * t)
    })
    this.sub = ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, .43, .19, .07]))
  }

  // Real-time gestures consult the sounding chord, not the scheduler's cursor.
  pitch(t: number, voice: number) {
    const n = Math.floor(Math.max(0, t - this.start) / tick) % cycle
    return hz(phrases[n >> 7].chords[(n >> 5) & 3][voice])
  }

  space(t: number, canopy: number, opening: number) {
    this.keys.frequency.setTargetAtTime(2650 - 1500 * canopy + 950 * opening, t, .21)
  }

  private play(buffer: AudioBuffer, t: number, rate: number, level: number, pan = 0, hold = 0) {
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const amp = this.ctx.createGain()
    amp.gain.value = level
    source.connect(amp)
    const bus = buffer === this.tine || buffer === this.reed ? this.keys : this.rhythm
    if (pan) {
      const stereo = this.ctx.createStereoPanner()
      stereo.pan.value = pan
      amp.connect(stereo).connect(bus)
    } else amp.connect(bus)
    source.start(t)
    if (hold) {
      const release = buffer === this.hat ? .047 : .56
      amp.gain.setValueAtTime(level, t + hold)
      amp.gain.exponentialRampToValueAtTime(level * .001, t + hold + release)
      source.stop(t + hold + release)
    }
  }

  private bass(t: number, root: number, hold: number, pickup: boolean) {
    const osc = this.ctx.createOscillator()
    osc.setPeriodicWave(this.sub)
    const f = hz(root)
    osc.frequency.setValueAtTime(f * (pickup ? 1.123 : 1.018), t)
    osc.frequency.exponentialRampToValueAtTime(f, t + (pickup ? .12 : .064))
    const amp = this.ctx.createGain()
    const level = pickup ? .119 : .157
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(level, t + .058)
    amp.gain.exponentialRampToValueAtTime(.69 * level, t + hold)
    amp.gain.exponentialRampToValueAtTime(.0001, t + hold + .51)
    osc.connect(amp).connect(this.rhythm)
    osc.start(t)
    osc.stop(t + hold + .51)
  }

  // Use absolute audio time, including after suspension. Never catch up missed
  // notes in a burst, and never retain a list of sources or a timer per note.
  schedule(ahead: number) {
    const now = this.ctx.currentTime
    // Menu sounds can wake the device long before the player enters.
    if (!Number.isFinite(this.start)) this.start = now + .035
    this.next = Math.max(this.next, Math.floor((now - this.start) / tick))
    while (this.start + this.next * tick < now + ahead) {
      const at = this.next++
      const n = at % cycle
      const t = this.start + at * tick + (n % 2 ? .036 : n % 4 ? .011 : 0) + .007 * grain(n)
      if (t < now - .025) continue
      const part = n >> 7
      const { chords, drums, reply } = phrases[part]
      const bar = (n >> 4) & 7, step = n & 15
      const chord = chords[bar >> 1]
      const answer = bar % 2 === 1
      const rest = bar === 7 && step >= 8
      const coda = part === phrases.length - 1 && bar >= 4
      const lift = (part + (bar >> 1)) % 3 === 1
      const strength = .92 + .14 * grain(n + 3109)

      if (step === (answer ? lift ? 3 : 2 : 0)) {
        const voices = answer ? 3 : 4
        const roll = .009 + grain(n + 131) * .011
        for (let j = 0; j < voices; j++) {
          const slot = answer ? lift ? 5 - j : j + 2 : j + 1
          const note = chord[slot]
          const rate = hz(note) / 220 * (.999 + .002 * grain(n + j))
          const level = (answer ? .062 : .091) * strength * (1 - .052 * j)
          this.play(this.tine, t + roll * j, rate, level, (note - 61) * .025, answer ? .94 : 2.13)
        }
      }
      if (answer && !rest && !(coda && bar === 7)) {
        for (let i = 0; i < reply.length; i += 2) {
          if (step !== reply[i] || (bar === 1 && i > 2)) continue
          const note = chord[reply[i + 1]] + (lift && bar === 5 ? 12 : 0)
          this.play(this.reed, t + .019, hz(note) / 220, .063 * strength, lift ? -.22 : .18)
        }
      } else if (!answer && step === (lift ? 9 : 11)) {
        this.play(this.tine, t, hz(chord[5]) / 220, .056, .21, .65)
      }
      if (rest || coda || n < 16 || (!drums && bar < 4)) continue
      if (step === 0 && (!answer || drums >= 2)) this.bass(t + .043, chord[0], answer ? .53 : 1.18, false)
      if (!drums) continue
      const groove = kicks[(bar + part) % kicks.length]
      if (step === groove[2] && drums >= 2 && (answer || lift)) {
        this.bass(t + .038, chord[0] + (answer ? 7 : 12), .26, true)
      }
      if (!step || (drums >= 2 && step === groove[1]) || (drums === 3 && step === groove[2])) {
        this.play(this.kick, t, .98 + .035 * grain(n), (step ? .196 : .254) * strength)
      }
      if (step === 4 || (step === 12 && drums >= 2) || (step === 15 && bar === 3 && drums === 3)) {
        this.play(this.rim, t + .023, .94 + .073 * grain(n), (step === 15 ? .051 : .132) * strength, -.13)
      }
      const roll = drums >= 2 && step === 14 && bar === (drums === 3 ? 3 : 5)
      if (roll) {
        for (let i = 0; i < 4; i++) {
          this.play(this.hat, t + i * tick / 2, .89 + i * .052, .057 - .008 * i, .27 - .13 * i, .022)
        }
      } else if (step % (drums === 1 ? 4 : 2) === (drums === 1 ? 2 : 0)) {
        const off = step % 4 !== 0
        const open = step === 6 && lift && answer
        this.play(this.hat, t + .009, .81 + .17 * grain(n), (off ? .063 : .033) * strength,
          off ? .24 : -.23, open ? .21 : .028 + .032 * grain(n + 5))
      }
    }
  }
}
