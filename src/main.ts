import { Menu } from './menu'
import { Cove } from './view'
import { Welcome } from './welcome'

const canvas = document.querySelector<HTMLCanvasElement>('#bay')!
const game = document.getElementById('game')!
const overlay = document.getElementById('menu')!
const enter = document.querySelector<HTMLButtonElement>('#enter')!
const tools = document.getElementById('tools')!
const soundButtons = document.querySelectorAll<HTMLButtonElement>('.sound')
const error = document.getElementById('error')!

function launch(gl: WebGL2RenderingContext) {
  const cove = new Cove(canvas,gl)
  const {walk} = cove
  const {controls,sound,studio} = walk
  const welcome = new Welcome(walk)
  cove.garden.onMoment=key=>welcome.notice(key)
  const listen=document.querySelector<HTMLButtonElement>('#listen')!
  const still=document.querySelector<HTMLButtonElement>('#still')!
  let narration=true
  let muted=false, paused=false, lost=false, last=0, quiet=0, frame=0

  function wakeTools() {
    if (!controls.active) return
    tools.classList.remove('quiet')
    quiet=performance.now()+3000
  }

  function animate(now: number) {
    const dt=last ? (now-last)*.001 : 1/60
    last=now
    cove.frame(dt)
    if (controls.active) {
      const browsing=cove.garden.browsing
      const disabled=!walk.motion.grounded || controls.travelling || studio.enabled || browsing
      if (listen.disabled!==disabled) listen.disabled=disabled
      welcome.update(dt,narration ? sound.narration : undefined,browsing)
    }
    if (controls.active && quiet && now>quiet) {
      tools.classList.add('quiet')
      quiet=0
    }
    frame=requestAnimationFrame(animate)
  }

  // One animation loop for the live title and game. The pause screen keeps
  // its exact last view even when sheets are opened, changed or dismissed.
  function syncFrames() {
    cancelAnimationFrame(frame)
    last=0
    if (!paused && !document.hidden && !lost) frame=requestAnimationFrame(animate)
  }

  function start(replay=false) {
    if (enter.disabled || controls.active || document.hidden) return
    controls.active=true
    game.classList.add('playing')
    overlay.inert=true
    tools.hidden=false
    sound.setActive(!muted)
    if (menu.firstWalk() || replay) welcome.begin()
    sound.cue('button',.66)
    canvas.focus({preventScroll:true})
    wakeTools()
    if (paused) {
      paused=false
      syncFrames()
    }
  }

  const away = () => walk.feet.distanceToSquared(walk.entrance)>.5
  const menu = new Menu(walk.journal.seed,{
    cue() { if (!muted) sound.feedback() },
    home() {
      if (lost) return
      welcome.leave()
      cove.travel()
      start()
    },
    travel(seed) {
      const url=new URL(location.href)
      url.searchParams.set('seed',String(seed))
      location.assign(url)
    },
    settings({music,effects,ambience,voices,comments,reduced,quality,muted:silent}) {
      welcome.comments=comments
      narration=voices>0
      if (silent!==muted) {
        muted=silent
        for (const button of soundButtons) {
          button.setAttribute('aria-pressed',String(!muted))
          button.querySelector('use')!.setAttribute('href',muted ? '#silent' : '#speaker')
        }
      }
      walk.reduced=reduced
      sound.setMix(music,effects,ambience,voices)
      if (cove.quality(quality) && paused && !lost) cove.frame(0)
    },
  })

  function listenHere(resting: boolean) {
    if (resting && (!controls.interactive || listen.disabled || studio.enabled || cove.garden.browsing)) return
    controls.clear()
    controls.resting=resting
    game.classList.toggle('resting',resting)
    still.hidden=!resting
    if (resting) welcome.leave()
    else wakeTools()
    canvas.focus({preventScroll:true})
  }

  function pause() {
    if (!controls.active) return
    if (controls.resting) listenHere(false)
    if (cove.garden.portrait.active) cove.garden.portrait.close()
    controls.clear()
    if (studio.enabled) studio.toggle()
    walk.save()
    controls.active=false
    welcome.pause()
    sound.setActive(false)
    paused=true
    syncFrames()
    game.classList.remove('playing')
    tools.hidden=true
    overlay.inert=false
    menu.show(true,away())
  }

  function mute() {
    menu.toggleMute()
    if (controls.active) {
      sound.setActive(!muted)
      canvas.focus({preventScroll:true})
      wakeTools()
    } else if (muted) sound.setActive(false)
    else sound.feedback()
  }

  enter.addEventListener('click',()=>start())
  document.getElementById('replay')!.addEventListener('click',()=>start(true))
  document.getElementById('menu-garden')!.addEventListener('click',()=>{
    start()
    cove.garden.fromMenu()
  })
  document.getElementById('pause')!.addEventListener('click',pause)
  listen.addEventListener('click',()=>listenHere(true))
  still.addEventListener('click',()=>listenHere(false))
  // Consume the wake gesture before it can jump, brush or open another menu.
  window.addEventListener('keydown',e=>{
    if (!controls.active || e.metaKey || e.altKey || e.ctrlKey || e.repeat || e.code==='KeyM') return
    if (!controls.resting && e.code!=='KeyL') return
    e.preventDefault()
    e.stopImmediatePropagation()
    listenHere(!controls.resting)
  },true)
  for (const button of soundButtons) button.addEventListener('click',mute)
  window.addEventListener('keydown',e=>{
    if (e.defaultPrevented || e.metaKey || e.altKey || e.ctrlKey || e.repeat) return
    if (e.key==='Escape') {
      if (controls.active && studio.enabled) { controls.clear(); studio.toggle() }
      else if (controls.active) pause()
      else if (!menu.back() && paused) start()
      e.preventDefault()
    } else if (!(e.target instanceof HTMLInputElement)) {
      if (e.code==='KeyM' || e.key.toLowerCase()==='m') mute()
      else if (e.key==='Enter' && !overlay.dataset.pane && !(e.target instanceof HTMLButtonElement)) start()
    }
  })
  window.addEventListener('pointermove',wakeTools,{passive:true})
  window.addEventListener('pointerdown',wakeTools,{passive:true})
  window.addEventListener('resize',()=>{
    if (lost) return
    cove.resize()
    if (paused) cove.frame(0)
  })
  window.addEventListener('pagehide',()=>{ if (controls.active) walk.save() })
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {
      pause()
      sound.setActive(false)
    }
    syncFrames()
  })
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    lost=true
    pause()
    syncFrames()
    cove.contextLost()
    enter.disabled=true
    error.textContent='The graphics context was lost. Waiting to reconnect…'
    error.hidden=false
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    lost=false
    walk.field.reset()
    walk.paint.reset()
    cove.resize()
    cove.frame(0)
    error.hidden=true
    enter.disabled=false
    syncFrames()
  })

  cove.frame(1/60)
  game.classList.remove('loading')
  enter.disabled=false
  menu.show(false,away())
  syncFrames()
}

const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,powerPreference:'high-performance'})
if (gl) launch(gl)
else {
  overlay.hidden=true
  error.hidden=false
}
