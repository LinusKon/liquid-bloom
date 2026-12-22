import { Journal } from './journal'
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
  controls.onUnlock=pause
  const syncMouse=()=>controls.syncLook(cove.garden.browsing)
  const canListen=()=>controls.interactive && walk.motion.grounded && !studio.enabled && !cove.garden.browsing
  const welcome = new Welcome(walk,cove.garden,cove.springs)
  cove.garden.onMoment=(key,detail)=>welcome.notice(key,detail)
  const listen=document.querySelector<HTMLButtonElement>('#listen')!
  const still=document.querySelector<HTMLButtonElement>('#still')!
  let narration=true
  let muted=false, paused=false, lost=false, last=0, quiet=0, frame=0
  const titleIdle=60000
  let titleUntil=0

  function wakeTitle() {
    if (controls.active || paused) return
    if (!frame) syncFrames()
    else titleUntil=performance.now()+titleIdle
  }

  function wakeTools() {
    if (!controls.active) return wakeTitle()
    tools.classList.remove('quiet')
    quiet=performance.now()+3000
  }

  function animate(now: number) {
    // Don't render a second full 3D world indefinitely in an unattended
    // window. Standing still or listening *in the game* never times out.
    if (!controls.active && now>titleUntil) {
      frame=0
      return
    }
    const dt=last ? (now-last)*.001 : 1/60
    last=now
    cove.frame(dt)
    if (controls.active) {
      const browsing=cove.garden.browsing
      controls.syncLook(browsing)
      const disabled=!canListen()
      if (listen.disabled!==disabled) listen.disabled=disabled
      welcome.update(dt,narration ? sound.narration : undefined,browsing)
      menu.orient()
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
    frame=last=0
    if (paused || document.hidden || lost) return
    titleUntil=performance.now()+titleIdle
    frame=requestAnimationFrame(animate)
  }

  function start(entry: 'walk' | 'replay' | 'destination' = 'walk') {
    if (enter.disabled || controls.active || document.hidden) return
    controls.active=true
    game.classList.add('playing')
    overlay.inert=true
    tools.hidden=false
    sound.setActive(!muted)
    const {journal}=walk
    let introduce=entry==='replay'
    if (!paused && entry!=='destination' && !journal.awakened && !journal.collection.bag.length) {
      // The title looks across the bay. Its curtain hides the first hollow.
      // Begin a brand-new walk on the stream bank, never move a saved walker.
      const bud=cove.springs.sleeping
      if (journal.seed===Journal.initialSeed && !journal.visit && bud?.site.id==='0,0') {
        const x=bud.drinker.x+2, z=bud.drinker.z+5.7, facing=Math.atan2(-2,5.7)
        // Keep the grey petals to the left of the walker, below the subtitles.
        cove.travel({x,y:walk.world.groundAt(x,z),z,facing,yaw:facing+.26,pitch:innerHeight<=500 ? -.08 : -.35})
      }
      if (menu.firstWalk() && welcome.comments) introduce=true
    }
    if (introduce) welcome.begin()
    sound.cue('button',.66)
    canvas.focus({preventScroll:true})
    wakeTools()
    paused=false
    syncMouse()
    // A slow title draw or tab wake-up isn't part of the first spoken line.
    syncFrames()
  }

  const away = () => walk.feet.distanceToSquared(walk.entrance)>.5
  const menu = new Menu(walk,cove.springs,{
    pond: (x,z,reach)=>cove.garden.wildlife.newtPond(walk.world,x,z,reach),
    free() {
      if (lost) return false
      const spot=walk.clearGround()
      if (!spot) return false
      cove.travel(spot)
      start('destination')
      welcome.end()
      return true
    },
    face(yaw,pitch) {
      controls.look(yaw,pitch)
      start('destination')
      welcome.end()
    },
    cue() { if (!muted) sound.feedback() },
    home() {
      if (lost) return
      welcome.leave()
      cove.travel()
      start('destination')
    },
    travel(seed) {
      const url=new URL(location.href)
      url.searchParams.set('seed',String(seed))
      location.assign(url)
    },
    settings({music,effects,ambience,voices,comments,mouseLook,reduced,quality,muted:silent}) {
      controls.mouseLook=mouseLook
      if (welcome.comments && !comments) welcome.end()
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

  cove.garden.onFindBloom=()=>menu.findBloom()

  function listenHere(resting: boolean) {
    if (resting && !canListen()) return
    controls.clear()
    controls.resting=resting
    syncMouse()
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
    syncMouse()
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
  document.getElementById('replay')!.addEventListener('click',()=>start('replay'))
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
      else if (controls.interactive && e.code==='KeyK') welcome.end()
      else if (controls.interactive && e.code==='KeyU') document.querySelector<HTMLButtonElement>('#step-free:not([hidden])')?.click()
      else if (e.key==='Enter' && !overlay.dataset.pane && !(e.target instanceof HTMLButtonElement)) start()
    }
  })
  window.addEventListener('focus',wakeTitle)
  // Request capture during the gesture, not just in the next frame.
  window.addEventListener('click',syncMouse)
  window.addEventListener('keydown',e=>{ syncMouse(); if (e.code==='Tab') wakeTools(); else wakeTitle() })
  overlay.addEventListener('click',wakeTitle)
  window.addEventListener('pointermove',()=>{ if (!document.pointerLockElement) wakeTools() },{passive:true})
  window.addEventListener('pointerdown',wakeTools,{passive:true})
  // A moving window edge or mobile browser toolbar can report dozens of
  // sizes. Keep drawing while it moves; rebuild HDR targets only at rest.
  let resizeTimer=0
  function fit(redraw=false) {
    if (lost || document.hidden) return
    if (cove.resize() || redraw) {
      if (paused) cove.frame(0)
      else wakeTitle()
    }
  }
  window.addEventListener('resize',()=>{
    clearTimeout(resizeTimer)
    resizeTimer=window.setTimeout(fit,96)
  })
  window.addEventListener('pagehide',()=>{ if (controls.active) walk.save() })
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) {
      pause()
      sound.setActive(false)
      if (!lost) cove.releaseViews()
    } else fit(true)
    syncFrames()
  })
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault()
    lost=true
    pause()
    syncFrames()
    cove.contextLost()
    enter.disabled=true
    overlay.hidden=true
    error.textContent='Your browser paused the graphics. Waiting to reconnect… '
    if (document.getElementById('storage')!.hidden) {
      const retry=document.createElement('button')
      retry.type='button'
      retry.textContent='Reload game'
      retry.onclick=()=>location.reload()
      error.append(retry)
    }
    error.hidden=false
  })
  canvas.addEventListener('webglcontextrestored',()=>{
    lost=false
    walk.field.reset()
    if (!document.hidden) {
      cove.resize()
      cove.frame(0)
    }
    error.hidden=true
    overlay.hidden=false
    enter.disabled=false
    syncFrames()
  })

  if (!document.hidden) cove.frame(1/60)
  game.classList.remove('loading')
  enter.disabled=false
  menu.show(false,away())
  syncFrames()
}

// Only the final fullscreen triangle goes to the canvas. All 3D passes
// have their own depth attachment; a second full-size one stays unused.
const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:false,powerPreference:'high-performance'})
if (gl) launch(gl)
else {
  overlay.hidden=true
  error.hidden=false
}
