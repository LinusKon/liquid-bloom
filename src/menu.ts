import { CELL, cellOf, coastStart, foldStart, keyOf, OPAL_GROTTO, PETAL_DRIFT, TIDAL_HARPS } from './space'
import { HONEYWOOD, PLOT_RADIUS, type Biome } from './habitat'
import { home, Journal } from './journal'
import { blooms } from './gifts'
import { BUD } from './rill'
import type { Springs } from './springs'
import type { Walk } from './walk'
import type { Float } from './world'
import { Vector3 } from 'three'

export interface Settings {
  muted: boolean
  music: number
  effects: number
  ambience: number
  voices: number
  comments: boolean
  reduced: boolean
  mouseLook: boolean
  quality: 'auto' | 'fine' | 'light'
}

interface MenuEvents {
  settings: (mix: Settings) => void
  home: () => void
  face: (yaw: number, pitch: number) => void
  pond: (x: number, z: number, reach: number) => Float | undefined
  free: () => boolean
  travel: (seed: number) => void
  cue: () => void
}

interface Bearing { x: number; z: number; name: string; radius: number; wood?: boolean; pond?: Float; bloom?: number; bud?: string }

function bank(pond: Float): Bearing {
  return {x:pond.x,z:pond.z,name:'Newt Pond',radius:3.4,pond}
}

type Pane = 'worlds' | 'controls' | 'settings'
type Level = 'music' | 'effects' | 'ambience' | 'voices'

const settingsKey = 'liquid-bloom.settings'
const visitedKey = 'liquid-bloom.visited'
const welcomeKey = 'liquid-bloom.welcome.tributary'
const levels: readonly Level[] = ['music', 'effects', 'ambience', 'voices']
const qualities: readonly Settings['quality'][] = ['auto', 'fine', 'light']
const qualityNotes: Record<Settings['quality'], string> = {
  auto: 'Adjusts detail to keep every step smooth.',
  fine: 'Full detail everywhere. Best on fast devices.',
  light: 'Fewer pixels and softer reflections.',
}
const names: Record<Biome,[string,string]> = {
  cove: ['Blossom Cove', 'Carry a pearl to the hibiscus'],
  bells: ['Rainbell Wood', 'Listen to drops beneath the bells'],
  pearl: ['Pearl Terraces', 'Hop from shell to shell'],
  lantern: ['Lantern Vale', 'Follow drifting sparks at dusk'],
  crystal: ['Crystal Cove', 'Climb the blue glass prisms'],
  ribbon: ['Ribbon Falls', 'Pass behind curtains of rose and gold'],
  amber: ['Amber Reef', 'Trace a glowing spiral'],
  wood: ['Honeywood', 'Meet the animals in the glades'],
  drift: ['Petal Drift', 'Ride a flower across the lagoon'],
  grotto: ['Opal Grotto', 'Wade beneath a ceiling of liquid light'],
  nocturne: ['Nocturne Lagoon', 'Walk through violet reflections'],
  citrine: ['Citrine Hollow', 'Slip between golden folds'],
  harps: ['Tidal Harps', 'Play the strings with your steps'],
}
function earlierName(seed: number) {
  const origin=coastStart(seed) ?? foldStart(seed) ?? (seed===Journal.initialSeed ? 'cove' : seed===HONEYWOOD ? 'wood' :
    seed===PETAL_DRIFT ? 'drift' : seed===OPAL_GROTTO ? 'grotto' : seed===TIDAL_HARPS ? 'harps' : undefined)
  return origin ? names[origin][0] : 'Walk'
}
const bearing=(x: number,z: number)=>Math.atan2(x,-z)
const metres=(d: number)=>d>=1000 ? (d/1000).toFixed(1)+' km' : Math.round(d)+' m'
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
  const base: Preferences = { muted: false, music: .8, effects: .85, ambience: .72, voices: .92, comments:true, mouseLook:true, reduced: null, quality: 'auto' }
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
    mouseLook: data.mouseLook!==false,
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
  private readonly seed: number
  private readonly compass = element<HTMLButtonElement>('compass')
  private readonly needle = element<HTMLElement>('needle')
  private readonly distance = element<HTMLElement>('distance')
  private readonly arrival = element<HTMLElement>('arrival')
  private goal?: Bearing
  private seekFirst=false
  private readonly flowerMark=element<HTMLButtonElement>('bloom-mark')
  private nextPond=0
  private marked?: Float
  private readonly mark=element('pond-mark')
  private readonly screen=new Vector3()
  private markX=Infinity
  private markY=Infinity
  private readonly help=element('step-free')
  private blocked=0
  private offerUntil=0
  private readonly made=element<HTMLDetailsElement>('made')
  private from?: Biome
  private i=Infinity
  private j=Infinity
  private local?: Biome
  private announced=0
  private lastRange=-1
  private lastTurn=Infinity
  private poured = false
  private welcomed = load(welcomeKey) === true
  private saveTimer = 0

  constructor(private readonly walk: Walk, private readonly springs: Springs, private readonly events: MenuEvents) {
    const seed=this.seed=walk.journal.seed
    const free=()=>{
      this.blocked=this.offerUntil=0
      this.help.hidden=true
      if (events.free()) { this.close(false); return }
      const note='No clear ground nearby. Try returning to the start.'
      if (walk.controls.active) this.announce(note,5)
      else element('free-note').textContent=note
    }
    element('free').addEventListener('click',free)
    this.help.addEventListener('click',free)
    this.compass.addEventListener('click',()=>{ this.guide(); events.cue(); element('bay').focus() })
    element('stop-guide').addEventListener('click',()=>{ this.guide(); this.renderPlaces() })
    this.made.addEventListener('toggle',()=>{ if (this.made.open) this.renderTraces() })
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
      this.guide()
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

    if (coastStart(seed)) this.cove.querySelector('span')!.textContent = 'Return to '+earlierName(seed)
    element('here-seed').textContent = String(seed)
    element('old-walk').hidden=walk.journal.land.openHome
    this.from=this.localKind()
    this.motion.addEventListener('change', () => {
      if (this.settings.reduced === null) this.apply(false)
    })
    this.apply(false)
  }

  firstWalk() {
    // The introduction plays once. Its visual target survives Skip and a reload.
    this.seekFirst=true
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
    this.enter.querySelector('span')!.textContent = paused ? 'Resume' : this.walk.journal.visit ? 'Continue' : 'Start'
    this.cove.hidden = !away
    element('free-note').textContent=''
    this.seedNote.textContent = ''
    const here=this.localKind()
    const {x,z}=this.walk.feet
    element('world-name').textContent=element('here-name').textContent=here ? names[here][0] :
      Math.abs(x)<21 && z<0 && z>-136 ? 'The Narrows' : 'Painted Hills'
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
    if (name==='worlds') { this.renderPlaces(); this.renderRecent() }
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

  private localKind() {
    const {feet,journal}=this.walk
    const i=cellOf(feet.x), j=cellOf(feet.z)
    if (i!==this.i || j!==this.j) {
      this.local=journal.land.kind(i,j)
      this.i=i; this.j=j
    }
    return this.local
  }

  private bud(place: NonNullable<Springs['sleeping']>): Bearing {
    const {x,y,z}=place.drinker
    return {x,z,bloom:y,name:blooms[place.breed].name,radius:4.8,bud:place.awake ? undefined : place.site.id}
  }

  findBloom() {
    if (this.springs.sleeping) this.guide(this.bud(this.springs.sleeping))
  }

  private guide(goal?: Bearing, turn=true) {
    if (turn) this.seekFirst=false
    this.goal=goal
    this.flowerMark.hidden=true
    this.marked=goal?.pond
    this.mark.hidden=true
    this.compass.hidden=!goal
    this.arrival.hidden=true
    this.lastRange=-1; this.lastTurn=Infinity; this.nextPond=0
    if (!goal) return
    const {feet}=this.walk
    element('toward').textContent=goal.bud ? 'Grey '+goal.name : goal.name
    if (turn) this.events.face(bearing(goal.x-feet.x,goal.z-feet.z),goal.pond ? -.45 : -.12)
  }

  private announce(text: string, duration: number) {
    this.arrival.textContent=text
    this.arrival.hidden=false
    this.announced=this.walk.time+duration
  }

  // Point to the real wet surface, including in a landscape someone has
  // shaped. Keep the last few metres visible after the compass folds away.
  private waterMark() {
    const {world}=this.walk, pond=this.marked
    if (!pond) return
    if (!world.floats.has(pond) || (!this.goal && this.arrival.hidden)) {
      this.marked=undefined
      this.mark.hidden=true
      return
    }
    this.project(this.mark,pond.x,pond.level+.05,pond.z,23,37)
  }

  private project(mark: HTMLElement, u: number, h: number, v: number, dx: number, dy: number) {
    const {world,camera}=this.walk
    const {x,y,z}=this.screen.set(u,h,v).sub(world.origin).project(camera)
    if (z<0 || z>=1 || Math.abs(x)>1 || Math.abs(y)>1) {
      if (!mark.hidden) mark.hidden=true
      return
    }
    const left=(1+x)*innerWidth*.5-dx, top=(1-y)*innerHeight*.5-dy
    if (!mark.hidden && Math.abs(this.markX-left)<.2 && Math.abs(this.markY-top)<.2) return
    if (mark.hidden) mark.hidden=false
    this.markX=left; this.markY=top
    mark.style.transform='translate('+left+'px,'+top+'px)'
  }

  private markBud(id: string) {
    const bud=this.springs.places.get(id), mark=this.flowerMark
    if (bud?.awake) return true
    if (bud) {
      const {x,y,z}=bud.drinker
      this.project(mark,x,y+BUD,z,22,48)
    } else if (!mark.hidden) mark.hidden=true
    const ready=!!bud && bud===this.springs.thirsty
    if (mark.disabled===ready) mark.disabled=!ready
    // If the walker looks or steps away, bring back the direction and distance.
    const hide=ready && !mark.hidden
    if (this.compass.hidden!==hide) this.compass.hidden=hide
    return false
  }

  // No forced relocation for somebody deliberately leaning against a wall.
  // Offer the same local escape as Controls only after persistent input.
  private footing() {
    const {controls,motion,time,studio,gardenView}=this.walk
    if (!controls.interactive || studio.enabled || gardenView || !motion.grounded || motion.velocity.lengthSq()>.09) {
      this.blocked=this.offerUntil=0
    } else if (controls.move.lengthSq()>.09) {
      if (!this.blocked) this.blocked=time
      if (time-this.blocked>1.9) this.offerUntil=time+4
    } else this.blocked=0
    const hidden=time>=this.offerUntil
    if (this.help.hidden!==hidden) this.help.hidden=hidden
  }

  // A bearing, not a teleporter or a route imposed on the player. It points
  // through the world even if we go around a cliff or cross a cell seam.
  orient() {
    const {feet,controls,time,world}=this.walk
    if (this.seekFirst) {
      const bud=this.springs.sleeping
      if (this.walk.journal.awakened || this.springs.blooming) this.guide()
      else if (bud?.site.id!==this.goal?.bud) this.guide(bud && this.bud(bud),false)
    }
    let goal=this.goal, arrived=false
    this.footing()
    if (goal?.wood && time>=this.nextPond && Math.hypot(goal.x-feet.x,goal.z-feet.z)<23) {
      this.nextPond=time+.25
      const pond=this.events.pond(goal.x,goal.z,20)
      if (pond) this.guide(goal=bank(pond),false)
    }
    if (goal?.pond && !world.floats.has(goal.pond)) {
      const next=this.events.pond(goal.x,goal.z,3.4)
      this.guide(goal=next ? bank(next) : undefined,false)
      if (!next) this.announce('The stream has moved',3.3)
    }
    if (goal) {
      const dx=goal.x-feet.x, dz=goal.z-feet.z, d=Math.hypot(dx,dz)
      arrived=goal.bud ? this.markBud(goal.bud) : d<goal.radius && (!goal.pond || Math.abs(feet.y-goal.pond.level)<2.5) &&
        (goal.bloom===undefined || Math.abs(feet.y-goal.bloom)<7)
      if (arrived) this.guide()
      else if (!this.compass.hidden) {
        const angle=bearing(dx,dz)-controls.yaw
        if (Math.abs(this.lastTurn-angle)>.0025) {
          this.needle.style.transform='rotate('+angle+'rad)'
          this.lastTurn=angle
        }
        if (Math.round(d)!==this.lastRange) {
          this.distance.textContent=metres(d)
          this.lastRange=Math.round(d)
        }
      }
    }
    const here=this.localKind()
    if (arrived && goal?.pond) {
      this.marked=goal.pond
      this.announce('Newt Pond · Wait on the bank',5.4)
    } else if (goal?.bloom===undefined && (arrived || (here && !this.goal && here!==this.from && (this.from || time>this.announced)))) {
      this.announce(arrived ? goal!.name : names[here!][0],3.3)
    }
    this.from=here
    if (!this.arrival.hidden && time>=this.announced) this.arrival.hidden=true
    this.waterMark()
  }

  private renderPlaces() {
    const {feet,journal}=this.walk
    const list=element<HTMLUListElement>('places')
    const stop=element('stop-guide')
    stop.hidden=!this.goal
    if (this.goal) stop.textContent='Stop guiding to '+this.goal.name
    this.made.hidden=!journal.strokes.length && !journal.collection.plots.length
    if (this.made.open) this.renderTraces()
    const pond=this.events.pond(feet.x,feet.z,32)
    list.replaceChildren(...journal.land.nearby(feet.x,feet.z).map(place=>{
      const [name,note]=names[place.kind], {x,z}=place.kind==='cove' ? home : place
      const wood=place.kind==='wood'
      const dig=wood && !pond && Math.hypot(x-feet.x,z-feet.z)<23
      return this.direction({x,z,name,wood,radius:wood ? 3.8 : CELL*.46},place.kind,
        dig ? 'Dig in a stream to make a pond' : note)
    }))
    if (pond) list.prepend(this.direction(bank(pond),'pond','Wait by the water for a tide newt'))
    const {places}=this.springs
    const nearby=[...places.values()].filter(p=>p.spring || p.awake || places.get(p.site.id.slice(0,-1))?.spilling)
    nearby.sort((a,b)=>a.distance-b.distance)
    list.prepend(...nearby.slice(0,5).map(p=>this.direction(this.bud(p),'bloom',p.awake ?
      blooms[p.breed].note : journal.awakened ? 'Sleeping · Lead paint to the roots' : 'Sleeping · Wake it to start picking flowers')))
  }

  // Another lagoon of the same kind might now be closer. A bearing to
  // a personal place must point to that exact garden or first stroke.
  // Derive these from the work itself, so undo and reload need no pin log.
  private renderTraces() {
    const {feet,journal}=this.walk, marks: Bearing[]=[]
    for (const {x,z,order} of journal.collection.plots) marks.push({x,z,name:'Garden '+order,radius:PLOT_RADIUS})
    const cells=new Set<string>()
    for (const {points,kind,trough} of journal.strokes) {
      const [x,,z]=points[0], key=keyOf(cellOf(x),cellOf(z))
      if (cells.has(key)) continue
      cells.add(key)
      const label=trough ? 'Channel' : kind==='pull' ? 'Fold' : kind==='pour' ? 'Sculpture' : 'Shape'
      marks.push({x,z,name:label+' '+cells.size,radius:3.2})
    }
    const d=(p:Bearing)=>(p.x-feet.x)**2+(p.z-feet.z)**2
    marks.sort((a,b)=>d(a)-d(b))
    element('creations').replaceChildren(...marks.map(mark=>{
      const kind=journal.land.kind(cellOf(mark.x),cellOf(mark.z))
      return this.direction(mark,kind ?? 'hills',kind ? names[kind][0] : 'Hillside')
    }))
  }

  private renderRecent() {
    // A saved garden may predate the eight-entry history. Keep it reachable.
    const saved=new Set(this.visited)
    try {
      for (let i=0;i<localStorage.length;i++) {
        const m=/^liquid-bloom\.1\.(\d+)\.(visit|garden|waters|shapes|friends|redo)$/.exec(localStorage.key(i)!)
        if (m && isSeed(+m[1])) saved.add(+m[1])
      }
    } catch (error) { if (!(error instanceof DOMException)) throw error }
    saved.delete(this.seed)
    const recent=Array.from(saved)
    const list = element<HTMLUListElement>('recent')
    list.replaceChildren(...recent.map(seed => {
      const item = document.createElement('li')
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.dataset.seed = String(seed)
      chip.className = 'chip'
      chip.textContent = earlierName(seed)+' · '+seed
      item.append(chip)
      return item
    }))
    element('recent-block').hidden = !recent.length
  }

  private direction(place: Bearing, tone: string, note: string) {
    const {feet}=this.walk, {name}=place
    const dx=place.x-feet.x, dz=place.z-feet.z, d=Math.hypot(dx,dz)
    const here=d<place.radius && !place.pond && place.bloom===undefined
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'world'
    button.dataset.tone = tone
    button.addEventListener('click',()=>this.guide(place))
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
    caption.textContent = here ? 'Here' : note
    const number = document.createElement('span')
    number.className = 'no'
    const sector=Math.round(4*bearing(dx,dz)/Math.PI)&7
    number.textContent = here ? '' : ['N','NE','E','SE','S','SW','W','NW'][sector]+' · '+metres(d)
    button.append(swatch, title, caption, number)
    const item=document.createElement('li')
    item.append(button)
    return item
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
    for (const key of ['reduced','comments','mouseLook'] as const) {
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
    pane.querySelector<HTMLInputElement>('input[name="mouseLook"]')!.checked = this.settings.mouseLook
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
