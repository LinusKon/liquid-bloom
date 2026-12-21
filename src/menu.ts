import {
  AMBER_REEF, coastStart, CRYSTAL_COVE, LANTERN_VALE, OPAL_GROTTO, PEARL_TERRACES, PETAL_DRIFT,
  RAINBELL_WOOD, RIBBON_FALLS, TIDAL_HARPS,
} from './space'
import { HONEYWOOD } from './habitat'

export interface Settings {
  muted: boolean
  music: number
  effects: number
  ambience: number
  voices: number
  comments: boolean
  reduced: boolean
  quality: 'auto' | 'fine' | 'light'
}

interface MenuEvents {
  settings: (mix: Settings) => void
  home: () => void
  travel: (seed: number) => void
  cue: () => void
}

type Pane = 'worlds' | 'controls' | 'settings'
type Level = 'music' | 'effects' | 'ambience' | 'voices'

const settingsKey = 'liquid-bloom.settings'
const visitedKey = 'liquid-bloom.visited'
const welcomeKey = 'liquid-bloom.welcome.stillwater'
const levels: readonly Level[] = ['music', 'effects', 'ambience', 'voices']
const qualities: readonly Settings['quality'][] = ['auto', 'fine', 'light']
const qualityNotes: Record<Settings['quality'], string> = {
  auto: 'Adjusts detail to keep every step smooth.',
  fine: 'Full detail everywhere. Best on fast devices.',
  light: 'Fewer pixels and softer reflections.',
}
// Hand-named destinations; every other seed is an unnamed world.
const named = [
  { seed: 183917, name: 'Blossom Cove', note: 'Hibiscus over a lilac lagoon', tone: 'cove' },
  { seed: RAINBELL_WOOD, name: 'Rainbell Wood', note: 'Listen to rain dripping from the flowers', tone: 'bells' },
  { seed: PEARL_TERRACES, name: 'Pearl Terraces', note: 'Hop from shell to shell above the tide', tone: 'pearl' },
  { seed: LANTERN_VALE, name: 'Lantern Vale', note: 'Follow the drifting sparks at dusk', tone: 'lantern' },
  { seed: CRYSTAL_COVE, name: 'Crystal Cove', note: 'Climb the blue glass prisms', tone: 'crystal' },
  { seed: RIBBON_FALLS, name: 'Ribbon Falls', note: 'Walk under folds of rose and gold', tone: 'ribbon' },
  { seed: AMBER_REEF, name: 'Amber Reef', note: 'Follow the spiral of a glowing shell', tone: 'amber' },
  { seed: HONEYWOOD, name: 'Honeywood', note: 'A forest nursery and its little herds', tone: 'wood' },
  { seed: PETAL_DRIFT, name: 'Petal Drift', note: 'Ride a flower across the lagoon', tone: 'drift' },
  { seed: OPAL_GROTTO, name: 'Opal Grotto', note: 'Wade beneath a ceiling of liquid light', tone: 'opal' },
  { seed: 183918, name: 'Nocturne Lagoon', note: 'Dark violet, turquoise glass', tone: 'nocturne' },
  { seed: 183922, name: 'Citrine Hollow', note: 'Tangerine and citrine warmth', tone: 'citrine' },
  { seed: TIDAL_HARPS, name: 'Tidal Harps', note: 'Walk the bridge to play the strings', tone: 'harps' },
] as const
const closeDelay = 460

const isSeed = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 0xffffffff
const unit = (v: unknown, fallback: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback

function load(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function store(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage blocked: keep settings for this visit only */ }
}

type Preferences = Omit<Settings,'reduced'> & { reduced: boolean | null }

function restore(): Preferences {
  const base: Preferences = { muted: false, music: .8, effects: .85, ambience: .72, voices: .92, comments:true, reduced: null, quality: 'auto' }
  const saved = load(settingsKey)
  if (!saved || typeof saved !== 'object') return base
  const data = saved as Partial<Record<keyof Settings, unknown>>
  return {
    muted: data.muted === true,
    music: unit(data.music, base.music),
    effects: unit(data.effects, base.effects),
    ambience: unit(data.ambience, base.ambience),
    voices: unit(data.voices, base.voices),
    comments: data.comments !== false,
    reduced: typeof data.reduced === 'boolean' ? data.reduced : base.reduced,
    quality: qualities.find(q => q === data.quality) ?? base.quality,
  }
}

const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

export class Menu {
  private readonly root = element<HTMLElement>('menu')
  private readonly enter = element<HTMLButtonElement>('enter')
  private readonly cove = element<HTMLButtonElement>('cove')
  private readonly tabs = this.root.querySelectorAll<HTMLButtonElement>('[data-pane]')
  private readonly seedForm = element<HTMLFormElement>('seed-form')
  private readonly seedInput = element<HTMLInputElement>('seed-input')
  private readonly seedNote = element<HTMLElement>('seed-note')
  private readonly qualityNote = element<HTMLElement>('quality-note')
  private readonly settings = restore()
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)')
  private readonly timers = new Map<Pane, number>()
  private current: Pane | null = null
  private opener: HTMLElement | null = null
  private readonly visited: number[]
  private poured = false
  private welcomed = load(welcomeKey) === true
  private saveTimer = 0

  constructor(private readonly seed: number, private readonly events: MenuEvents) {
    for (const tab of this.tabs) tab.addEventListener('click', () => {
      const pane = tab.dataset.pane as Pane
      events.cue()
      if (this.current === pane) this.close(true)
      else this.open(pane, tab)
    })
    for (const close of this.root.querySelectorAll<HTMLButtonElement>('.pane .close')) close.addEventListener('click', () => {
      events.cue()
      this.close(true)
    })
    this.cove.addEventListener('click', () => {
      events.cue()
      events.home()
    })
    element<HTMLButtonElement>('surprise').addEventListener('click', () => {
      const pick = new Uint32Array(1)
      do { crypto.getRandomValues(pick) } while (pick[0] === seed)
      this.go(pick[0])
    })
    this.root.addEventListener('click', e => {
      const target = (e.target as Element).closest<HTMLButtonElement>('button[data-seed]')
      if (target && !target.disabled) this.go(Number(target.dataset.seed))
    })
    this.wireSeedForm()
    this.wireSettings()
    this.wireControls()
    // Log this world as the newest of the last eight unique destinations.
    const log = load(visitedKey)
    this.visited = [seed, ...(Array.isArray(log) ? log : [])].filter((n, i, all): n is number => isSeed(n) && all.indexOf(n) === i).slice(0, 8)
    store(visitedKey, this.visited)
    window.addEventListener('pagehide', () => {
      if (!this.saveTimer) return
      clearTimeout(this.saveTimer)
      this.saveTimer = 0
      store(settingsKey, this.settings)
    })

    const here = named.find(world => world.seed === seed)?.name
    if (coastStart(seed)) this.cove.querySelector('span')!.textContent = `Return to ${here}`
    element('world-name').textContent = here ?? 'Uncharted world'
    element('here-name').textContent = here ?? 'an uncharted world'
    element('world-seed').textContent = element('here-seed').textContent = String(seed)
    this.renderWorlds()
    this.motion.addEventListener('change', () => {
      if (this.settings.reduced === null) this.apply(false)
    })
    this.apply(false)
  }

  firstWalk() {
    if (this.welcomed) return false
    this.welcomed = true
    store(welcomeKey, true)
    return true
  }

  toggleMute() {
    this.settings.muted = !this.settings.muted
    this.apply()
  }

  /** Reset to the front page for the first start (paused=false) or a pause. */
  show(paused: boolean, away: boolean) {
    if (this.current) this.hide(this.current, false)
    this.current = null
    this.opener = null
    delete this.root.dataset.pane
    for (const tab of this.tabs) tab.setAttribute('aria-expanded', 'false')
    this.enter.querySelector('span')!.textContent = paused ? 'Resume' : 'Start'
    this.cove.hidden = !away
    this.seedNote.textContent = ''
    this.renderRecent()
    // The logotype pours in once, on the very first menu.
    this.root.classList.toggle('pour', !paused && !this.poured && !this.motion.matches && !this.settings.reduced)
    this.poured = true
    if (paused) setTimeout(() => {
      const active = document.activeElement
      if (this.root.inert || this.enter.disabled || (active && active !== document.body && active.id !== 'bay')) return
      this.enter.focus({ preventScroll: true })
    })
  }

  /** Close an open pane. Returns false when the front page was already showing. */
  back(): boolean {
    if (!this.current) return false
    this.events.cue()
    this.close(true)
    return true
  }

  private open(name: Pane, opener: HTMLElement) {
    if (this.current) this.hide(this.current, false)
    this.current = name
    this.opener = opener
    this.root.dataset.pane = name
    for (const tab of this.tabs) tab.setAttribute('aria-expanded', String(tab.dataset.pane === name))
    const pane = element<HTMLElement>(`pane-${name}`)
    clearTimeout(this.timers.get(name))
    pane.hidden = false
    pane.inert = false
    pane.scrollTop = 0
    void pane.offsetWidth
    pane.classList.add('open')
    pane.querySelector<HTMLElement>('h2')!.focus({ preventScroll: true })
  }

  private close(restoreFocus: boolean) {
    const name = this.current
    if (!name) return
    this.current = null
    this.hide(name, true)
    delete this.root.dataset.pane
    for (const tab of this.tabs) tab.setAttribute('aria-expanded', 'false')
    if (restoreFocus) this.opener?.focus({ preventScroll: true })
    this.opener = null
  }

  private hide(name: Pane, animate: boolean) {
    const pane = element<HTMLElement>(`pane-${name}`)
    pane.classList.remove('open')
    clearTimeout(this.timers.get(name))
    if (!animate || this.settings.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      pane.hidden = true
      return
    }
    // Keep the sheet painted while it drains away, but out of reach.
    pane.inert = true
    this.timers.set(name, window.setTimeout(() => {
      pane.hidden = true
      pane.inert = false
    }, closeDelay))
  }

  private go(seed: number) {
    this.events.cue()
    this.events.travel(seed)
  }

  private renderWorlds() {
    const list = element<HTMLUListElement>('worlds')
    list.replaceChildren(...named.map(world => {
      const item = document.createElement('li')
      const here = world.seed === this.seed
      item.append(this.destination(world.seed, world.name, here ? 'You are here' : world.note, world.tone, here))
      return item
    }))
  }

  private renderRecent() {
    const recent = this.visited.filter(seed => seed !== this.seed && !named.some(world => world.seed === seed)).slice(0, 6)
    const list = element<HTMLUListElement>('recent')
    list.replaceChildren(...recent.map(seed => {
      const item = document.createElement('li')
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.dataset.seed = String(seed)
      chip.className = 'chip'
      chip.textContent = `No. ${seed}`
      chip.setAttribute('aria-label', `World ${seed}`)
      item.append(chip)
      return item
    }))
    element('recent-block').hidden = !recent.length
  }

  private destination(seed: number, name: string, note: string, tone: string, here: boolean) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'world'
    button.dataset.seed = String(seed)
    button.dataset.tone = tone
    if (here) {
      button.disabled = true
      button.setAttribute('aria-current', 'true')
    }
    const swatch = document.createElement('span')
    swatch.className = 'swatch'
    swatch.setAttribute('aria-hidden', 'true')
    const title = document.createElement('span')
    title.className = 'name'
    title.textContent = name
    const caption = document.createElement('span')
    caption.className = 'note'
    caption.textContent = note
    const number = document.createElement('span')
    number.className = 'no'
    number.textContent = String(seed)
    button.append(swatch, title, caption, number)
    return button
  }

  private wireSeedForm() {
    const input = this.seedInput
    // Typing a number must not reach the game's shortcuts (M, Enter). Escape still closes the pane.
    input.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation() })
    input.addEventListener('input', () => {
      this.seedNote.textContent = ''
      input.removeAttribute('aria-invalid')
    })
    this.seedForm.addEventListener('submit', e => {
      e.preventDefault()
      const text = input.value.trim()
      const seed = Number(text)
      if (!/^\d{1,10}$/.test(text) || !isSeed(seed)) {
        input.setAttribute('aria-invalid', 'true')
        this.seedNote.textContent = 'Use a whole number from 0 to 4294967295.'
        input.focus()
        return
      }
      if (seed === this.seed) {
        this.seedNote.textContent = 'You are already in this world.'
        return
      }
      this.go(seed)
    })
  }

  private wireSettings() {
    const pane = element<HTMLElement>('pane-settings')
    for (const level of levels) {
      const slider = pane.querySelector<HTMLInputElement>(`input[name="${level}"]`)!
      slider.addEventListener('input', () => {
        this.settings[level] = slider.valueAsNumber / 100
        this.apply()
      })
      slider.addEventListener('change', () => this.events.cue())
    }
    for (const key of ['reduced','comments'] as const) {
      const toggle=pane.querySelector<HTMLInputElement>(`input[name="${key}"]`)!
      toggle.addEventListener('change',()=>{
        this.settings[key]=toggle.checked
        this.events.cue()
        this.apply()
      })
    }
    for (const radio of pane.querySelectorAll<HTMLInputElement>('input[name="quality"]')) radio.addEventListener('change', () => {
      if (!radio.checked) return
      this.settings.quality = radio.value as Settings['quality']
      this.events.cue()
      this.apply()
    })
  }

  private wireControls() {
    const pane = element<HTMLElement>('pane-controls')
    const sheets = pane.querySelectorAll<HTMLElement>('.sheet')
    const radios = pane.querySelectorAll<HTMLInputElement>('input[name="input"]')
    const showSheet = (input: string) => {
      for (const sheet of sheets) sheet.hidden = sheet.dataset.input !== input
      for (const radio of radios) radio.checked = radio.value === input
    }
    showSheet(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys')
    for (const radio of radios) radio.addEventListener('change', () => {
      if (!radio.checked) return
      this.events.cue()
      showSheet(radio.value)
    })
  }

  /** Mirror settings into the controls and persist them. */
  private apply(save = true) {
    const reduced = this.settings.reduced ?? this.motion.matches
    const pane = element<HTMLElement>('pane-settings')
    for (const level of levels) {
      const slider = pane.querySelector<HTMLInputElement>(`input[name="${level}"]`)!
      const percent = Math.round(this.settings[level] * 100)
      slider.value = String(percent)
      slider.style.setProperty('--level', `${percent}%`)
      slider.setAttribute('aria-valuetext', percent ? `${percent}%` : 'Off')
    }
    pane.querySelector<HTMLInputElement>('input[name="reduced"]')!.checked = reduced
    pane.querySelector<HTMLInputElement>('input[name="comments"]')!.checked = this.settings.comments
    for (const radio of pane.querySelectorAll<HTMLInputElement>('input[name="quality"]')) radio.checked = radio.value === this.settings.quality
    this.qualityNote.textContent = qualityNotes[this.settings.quality]
    document.documentElement.classList.toggle('calm', reduced)
    if (reduced) this.root.classList.remove('pour')
    this.events.settings({ ...this.settings, reduced })
    if (!save) return
    clearTimeout(this.saveTimer)
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = 0
      store(settingsKey, this.settings)
    }, 200)
  }
}
