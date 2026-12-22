import { Vector2 } from 'three'
import { SPRINT_SPEED, WALK_SPEED } from './contact'
import type { Studio } from './studio'

const HOLD_MS = 235

export class Controls {
  private keys = new Set<string>()
  private walker = -1
  private aim = -1
  private pen = -1
  private pinch = -1
  private readonly other = new Vector2()
  private origin = new Vector2()
  private touchMove = new Vector2()
  private aimStart = new Vector2()
  private lastAim = new Vector2()
  private downAt = 0
  private dragging = false
  private releasePoint = false
  private firstAim = false
  private stick = document.querySelector<HTMLElement>('#stick')!
  private knob = this.stick.querySelector('span')!
  private readonly slideButton = document.getElementById('slide')!
  private touchSprint = false
  private sprinting = false
  private ride = false
  private glide = false
  private readonly mouse = matchMedia('(pointer: fine)')
  private readonly mouseButton = document.getElementById('mouse-look')!
  private freeCursor = false
  private looking = false
  private captured = false
  private enteringLook = false
  private retryLock = false
  mouseLook = true
  browsing = false
  onUnlock?: () => void
  carving = false
  private slideTap = 0
  private jumpTap = 0
  private yawGoal = 0
  private pitchGoal = -.10
  yaw = 0
  pitch = this.pitchGoal
  zoom = 1
  readonly move = new Vector2()
  readonly cursor = new Vector2()
  readonly studio: Studio
  stirring = false
  tap = false
  leaping = false // Space or the jump button is down
  active = false
  travelling = false
  resting = false
  hover = false

  get interactive() { return this.active && !this.travelling && !this.resting }

  constructor(private readonly canvas: HTMLCanvasElement, studio: Studio, private readonly stop: () => void) {
    this.studio = studio
    const swapMouse=()=>{
      this.freeCursor=!this.freeCursor
      canvas.focus({preventScroll:true})
      this.syncLook()
    }
    this.mouseButton.addEventListener('click',()=>{
      if (this.retryLock) { canvas.focus({preventScroll:true}); this.capture() }
      else swapMouse()
    })
    // After a browser Esc, only a fresh gesture can reacquire the lock.
    // Don't keep asking in the animation loop or force two Tab presses.
    canvas.addEventListener('click',()=>{ if (this.retryLock) this.capture() })
    document.addEventListener('pointerlockerror',this.declined)
    document.addEventListener('pointerlockchange',()=>{
      const locked=document.pointerLockElement===canvas
      if (locked && !this.looking) { document.exitPointerLock(); return }
      const escaped=this.captured && !locked && this.looking
      this.captured=locked
      if (locked && this.retryLock) { this.retryLock=false; this.hintMouse() }
      canvas.classList.toggle('captured',locked)
      if (escaped) this.onUnlock?.()
    })
    this.slideButton.addEventListener('pointerdown',e=>{
      e.preventDefault()
      if (this.interactive && (this.sprinting || this.ride || this.glide) && !studio.enabled) this.slideTap=.16
    })
    const jump=document.getElementById('jump')!
    jump.addEventListener('pointerdown',e=>{
      e.preventDefault()
      if (!this.interactive || studio.enabled) return
      this.jumpTap=.14
      this.leaping=true
    })
    for (const end of ['pointerup','pointercancel','pointerleave']) jump.addEventListener(end,()=>{ this.leaping=false })
    const clearStick = () => {
      this.walker = -1
      this.stick.hidden = true
      this.touchSprint = false
      this.stick.classList.remove('sprint')
      this.touchMove.set(0, 0)
    }
    const point = (e: PointerEvent) => this.captured ? this.cursor :
      this.cursor.set(2*e.clientX/innerWidth-1,1-2*e.clientY/innerHeight)
    const zoomBy = (ratio: number) => { this.zoom=Math.min(1.77,Math.max(.49,this.zoom*ratio)) }
    const orbit = (dx: number, dy: number) => {
      const rate=Math.min(.006,3.3/Math.max(innerHeight,innerWidth*.68))
      this.yawGoal+=dx*rate
      this.pitchGoal-=dy*rate
      this.hover=false
    }
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    canvas.addEventListener('wheel', e => {
      if (!this.interactive || e.ctrlKey) return
      e.preventDefault()
      const dy = e.deltaY * (e.deltaMode===1 ? 16 : 1)
      zoomBy(Math.exp(dy*.0011))
    }, {passive:false})
    canvas.addEventListener('pointerleave',()=>{ this.hover=false })
    canvas.addEventListener('pointerdown', e => {
      if (!this.interactive || (e.button!==0 && e.button!==2)) return
      const touch = e.pointerType==='touch'
      const steer = touch && !studio.channel && e.clientX<innerWidth*.43 && (!studio.enabled || (e.clientY>innerHeight*.62 && e.clientX<innerWidth*.24))
      if (touch && this.pinch===-1 && this.walker===-1 && (this.pen!==-1 || (this.aim!==-1 && !steer))) {
        // A second finger lifts the brush before the orbit starts. Neither
        // finger can leave a stray dab when the pinch ends.
        if (this.pen!==-1) {
          studio.finish(false)
          this.aim=this.pen
          this.pen=-1
          this.lastAim.set((1+this.cursor.x)*innerWidth*.5,(1-this.cursor.y)*innerHeight*.5)
        }
        this.pinch=e.pointerId
        this.other.set(e.clientX,e.clientY)
        this.dragging=true
        this.stirring=false
      } else if (steer && this.walker===-1) {
        this.walker=e.pointerId
        this.origin.set(e.clientX,e.clientY)
        this.stick.style.left=`${e.clientX}px`
        this.stick.style.top=`${e.clientY}px`
        this.knob.style.transform=''
        this.stick.hidden=false
      } else if (this.pen===-1 && this.aim===-1) {
        point(e)
        this.hover = !touch
        if (studio.enabled && e.button===0 && !e.altKey) {
          this.pen=e.pointerId
          studio.begin(this.cursor)
        } else {
          this.aim=e.pointerId
          this.downAt=performance.now()
          this.releasePoint=false
          this.firstAim=true
          if (this.captured) {
            this.reach()
            this.lastAim.set((1+this.cursor.x)*innerWidth*.5,(1-this.cursor.y)*innerHeight*.5)
          } else this.lastAim.set(e.clientX,e.clientY)
          this.aimStart.copy(this.lastAim)
          this.dragging=studio.enabled || e.button===2 || e.altKey
          this.stirring=false
        }
      } else return
      if (!this.captured) canvas.setPointerCapture(e.pointerId)
    })
    canvas.addEventListener('pointermove', e => {
      if (!this.interactive) return
      if (e.pointerId===this.walker) {
        this.touchMove.set(e.clientX-this.origin.x,e.clientY-this.origin.y)
        // The outer detent is wider on entry, so a small thumb tremor
        // doesn't keep switching between walking and running.
        this.touchSprint=!studio.enabled && this.touchMove.length()>(this.touchSprint ? 55 : 71)
        this.stick.classList.toggle('sprint',this.touchSprint)
        this.touchMove.multiplyScalar(1/46).clampLength(0,1)
        const reach=this.touchSprint ? 46 : 33
        this.knob.style.transform=`translate(${this.touchMove.x*reach}px,${this.touchMove.y*reach}px)`
      } else if (this.pinch!==-1 && (e.pointerId===this.pinch || e.pointerId===this.aim)) {
        const finger=e.pointerId===this.pinch ? this.other : this.lastAim
        const before=this.other.distanceTo(this.lastAim)
        orbit((e.clientX-finger.x)*.5,(e.clientY-finger.y)*.5)
        finger.set(e.clientX,e.clientY)
        const after=this.other.distanceTo(this.lastAim)
        if (before>12 && after>12) zoomBy(before/after)
      } else if (e.pointerId===this.pen) {
        studio.move(point(e))
      } else if (e.pointerId===this.aim) {
        const dx=this.captured ? e.movementX : e.clientX-this.lastAim.x
        const dy=this.captured ? e.movementY : e.clientY-this.lastAim.y
        this.lastAim.set(Math.max(0,Math.min(innerWidth,this.lastAim.x+dx)),Math.max(0,Math.min(innerHeight,this.lastAim.y+dy)))
        if (!this.dragging && performance.now()-this.downAt>=HOLD_MS) this.stirring=true
        if (!this.stirring && (this.dragging || this.lastAim.distanceToSquared(this.aimStart)>36)) {
          this.dragging=true
          orbit(dx,dy)
        }
      } else if (e.pointerType!=='touch' && !this.releasePoint) {
        if (this.looking && !studio.enabled && !this.browsing) {
          // Some windows recenter from the old menu button with a single
          // screen-sized move. It is not a turn of the player's head.
          const {movementX:x,movementY:y}=e
          if (!this.enteringLook || Math.abs(x)+Math.abs(y)<96) orbit(x,y)
          if (x || y) this.enteringLook=false
        } else { this.hover=true; point(e) }
      }
    })
    const release = (e: PointerEvent) => {
      if (e.pointerId===this.walker) clearStick()
      if (e.pointerId===this.pinch) this.pinch=-1
      else if (e.pointerId===this.aim && this.pinch!==-1) {
        this.aim=this.pinch
        this.pinch=-1
        this.lastAim.copy(this.other)
      }
      if (e.pointerId===this.pen) {
        const commit=e.type==='pointerup'
        if (commit) studio.move(point(e))
        this.pen=-1
        studio.finish(commit)
      }
      if (e.pointerId===this.aim) {
        if (e.type==='pointerup' && !this.dragging) {
          point(e)
          // A drag may end between two rendered frames. Sample its exact
          // final point once without starting another pickup or tap.
          if (this.stirring) {
            this.releasePoint=true
            if (!this.captured) this.lastAim.set(e.clientX,e.clientY)
          } else this.tap=true
        }
        this.aim=-1
        this.stirring=false
      }
    }
    canvas.addEventListener('pointerup',release)
    canvas.addEventListener('pointercancel',release)
    canvas.addEventListener('lostpointercapture',release)
    window.addEventListener('keydown',e=>{
      if (!this.interactive || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return
      // Physical movement wins over a printed Z (forward on AZERTY).
      // Still accept the labelled Z for shortcuts and on QWERTZ.
      const moving=e.code==='KeyW' || e.code==='KeyA' || e.code==='KeyS' || e.code==='KeyD'
      const letter=e.key.toLowerCase()
      const zKey=(e.code==='KeyZ' && letter!=='y') || ((!moving || e.metaKey || e.ctrlKey) && letter==='z')
      if (studio.key(e,zKey)) {
        if (studio.enabled) this.slideTap=this.jumpTap=0
        e.preventDefault()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.code==='Tab' && !e.shiftKey && !this.mouseButton.hidden) {
        if (!e.repeat) swapMouse()
        e.preventDefault()
        return
      }
      if (zKey) {
        if ((this.ride || this.glide || e.shiftKey) && !e.repeat && !studio.enabled) this.slideTap=.16
        return
      }
      if (e.code==='Space') {
        e.preventDefault()
        if (!e.repeat && !studio.enabled) {
          this.jumpTap=.14
          this.leaping=true
        }
        return
      }
      if (e.code.startsWith('Arrow')) e.preventDefault()
      if (e.repeat) return
      this.keys.add(e.code)
    })
    window.addEventListener('keyup',e=>{
      this.keys.delete(e.code)
      if (e.code==='Space') this.leaping=false
    })
    window.addEventListener('blur',()=>this.clear())
  }

  private reach() { this.cursor.set(Math.min(.53,.22*innerHeight/innerWidth),-.38) }

  // Shared by the persistent button and the first nectar caption. No mouse
  // advice on touch or while the garden book or a drawing tool is open.
  get lookCue() {
    if (this.mouseButton.hidden) return
    if (this.retryLock) return 'click'
    if (this.freeCursor) return 'tab'
  }

  private hintMouse() {
    const button=this.mouseButton, cue=this.lookCue
    button.classList.toggle('resume-look',!!cue)
    button.querySelector('kbd')!.hidden=cue==='click'
    if (cue==='click') button.removeAttribute('aria-keyshortcuts')
    else button.setAttribute('aria-keyshortcuts','Tab')
    button.querySelector('span')!.textContent=cue==='click' ? 'Click to look around' : cue ? 'Look around' : 'Free cursor'
  }

  private readonly declined=()=>{
    if (!this.looking || this.retryLock || document.pointerLockElement===this.canvas) return
    this.retryLock=true
    this.hintMouse()
  }

  private capture() {
    this.enteringLook=true
    // Browsers without Pointer Lock still have hover look inside the
    // canvas. Older implementations signal refusal via pointerlockerror.
    this.canvas.requestPointerLock?.()?.catch(this.declined)
  }

  syncLook(browsing=this.browsing) {
    this.browsing=browsing
    const canLook=this.mouseLook && this.mouse.matches && this.interactive && !this.studio.enabled && !browsing
    if (this.mouseButton.hidden===canLook) this.mouseButton.hidden=!canLook
    const look=canLook && !this.freeCursor
    if (this.looking===look) return
    this.looking=look
    this.hover=false
    this.aim=-1
    this.tap=this.stirring=this.releasePoint=false
    if (!look) {
      this.captured=this.retryLock=false
      if (document.pointerLockElement===this.canvas) document.exitPointerLock()
    } else this.capture()
    if (canLook) this.hintMouse()
  }

  look(yaw=0, pitch=-.10) {
    this.yaw=this.yawGoal=yaw
    this.pitch=this.pitchGoal=pitch
    this.zoom=1
  }

  clear() {
    this.walker=this.aim=this.pen=this.pinch=-1
    this.stick.hidden=true
    this.touchMove.set(0,0)
    this.stick.classList.remove('sprint')
    this.sprinting=this.touchSprint=false
    this.slideButton.hidden=true
    this.slideTap=this.jumpTap=0
    this.stop()
    this.move.set(0,0)
    this.tap=this.stirring=this.hover=this.releasePoint=this.leaping=false
    this.keys.clear()
    this.studio.finish(false)
  }

  // A fresh tap just before contact can hop straight off a landing. Holding
  // the key, pausing or switching to a brush cannot queue more jumps.
  takeJump(ready: boolean, dt: number) {
    const jump=this.jumpTap>0 && ready && !this.studio.enabled
    this.jumpTap=jump || this.studio.enabled ? 0 : Math.max(0,this.jumpTap-dt)
    if (jump) this.slideTap=0
    return jump
  }

  takeSlide(ready: boolean, dt: number, ride: boolean, glide: boolean) {
    if (this.ride!==ride || this.glide!==glide) {
      this.ride=ride; this.glide=glide
      const label=ride ? 'Ride' : glide ? 'Glide' : 'Slide'
      this.slideButton.querySelector('span')!.textContent=label
      this.slideButton.title=label+' (Z)'
    }
    const can=this.sprinting || ride || glide
    const launch=can && ready && this.slideTap>0
    this.slideTap=launch || !can ? 0 : Math.max(0,this.slideTap-dt)
    const show=(ride || glide || (this.walker!==-1 && this.sprinting)) && ready && !launch
    if (this.slideButton.hidden===show) this.slideButton.hidden=!show
    return launch
  }

  update(dt: number) {
    if (!this.interactive) return
    const keys=this.keys
    this.yawGoal+=(Number(keys.has('ArrowRight'))-Number(keys.has('ArrowLeft')))*dt*1.8
    this.pitchGoal+=(Number(keys.has('ArrowUp'))-Number(keys.has('ArrowDown')))*dt*1.22
    this.pitchGoal=Math.max(-1.46,Math.min(.315,this.pitchGoal))
    const ease=1-Math.exp(-(this.looking ? 45 : 24)*dt)
    this.yaw+=(this.yawGoal-this.yaw)*ease
    this.pitch+=(this.pitchGoal-this.pitch)*ease
    const strafe=this.touchMove.x+Number(keys.has('KeyD'))-Number(keys.has('KeyA'))
    const forward=-this.touchMove.y+Number(keys.has('KeyW'))-Number(keys.has('KeyS'))
    this.carving=Math.abs(strafe)>.28 || forward<-.24
    const s=Math.sin(this.yaw), c=Math.cos(this.yaw)
    this.move.set(c*strafe+s*forward,s*strafe-c*forward).clampLength(0,1)
    this.sprinting=!this.studio.enabled && this.move.lengthSq()>.01 &&
      (this.touchSprint || keys.has('ShiftLeft') || keys.has('ShiftRight'))
    this.move.multiplyScalar(this.sprinting ? SPRINT_SPEED : WALK_SPEED)
    if (this.aim!==-1 && !this.dragging && performance.now()-this.downAt>=HOLD_MS) this.stirring=true
    if (this.releasePoint || (this.aim!==-1 && this.stirring)) {
      // A pointermove may cross the hold threshold before the first frame.
      // Take the pigment at the original press and only then follow the drag.
      const at=this.firstAim ? this.aimStart : this.lastAim
      this.cursor.set(2*at.x/innerWidth-1,1-2*at.y/innerHeight)
      this.stirring=!this.studio.enabled
      if (!this.firstAim) this.releasePoint=false
      this.firstAim=false
    } else if (this.aim===-1) {
      this.stirring=!this.studio.enabled && keys.has('KeyE')
      // Reach around the right shoulder rather than hiding the beads
      // behind the walker. Keep the reach in world space on tall screens.
      if (this.stirring) this.reach()
    }
  }
}
