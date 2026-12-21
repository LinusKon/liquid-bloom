import { Mesh, Plane, PlaneGeometry, Raycaster, ShaderMaterial, Vector3, Vector4, type PerspectiveCamera, type Vector2 } from 'three'
import type { BloomAudio } from './audio'
import type { Journal } from './journal'
import type { Point } from './sculpt'
import type { Stroke } from './space'
import type { World } from './world'

const button = (id: string) => document.querySelector<HTMLButtonElement>('#'+id)!
const hints = {
  pour: 'Draw in the air from any surface',
  pull: 'Drag the paint into a new shape',
  melt: 'Cut through a pour or relax a fold',
}
const point = (v: Vector3): Point => [v.x,v.y,v.z]
const { abs, exp, hypot, max, min, round } = Math
const sizeAt = (radius: number, feed: number) => max(.17,round(radius*min(1.47,feed)*1000)/1000)

// The head trails by arc length, not a straight line to the pointer. A fast
// sweep around a corner must not shortcut the path and seal an arch.
function trailing(stroke: Stroke, gap: number): Stroke {
  const {points,radii}=stroke
  if (!gap || points.length===1) return stroke
  let i=points.length-1
  for (; i>0; i--) {
    const a=points[i-1], b=points[i]
    const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2]
    const d=hypot(dx,dy,dz)
    if (gap<d) {
      const t=1-gap/d
      const path=points.slice(0,i), sizes=radii!.slice(0,i)
      path.push([a[0]+t*dx,a[1]+t*dy,a[2]+t*dz])
      sizes.push(radii![points.length-1])
      return {...stroke,points:path,radii:sizes}
    }
    gap-=d
  }
  return {...stroke,points:[points[0]],radii:[radii![0]]}
}

// A camera-facing edge shows the brush even when it leaves the surface to
// build a span. Render only in the main view, not into the world reflections.
function brushEdge() {
  const edge = new Mesh(new PlaneGeometry(2.12,2.12),new ShaderMaterial({
    transparent:true, depthWrite:false, depthTest:false,
    vertexShader:`varying vec2 at;
      void main(){ at=position.xy; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 at;
      void main(){
        float r=length(at);
        float aa=max(fwidth(r),.0001);
        float ring=abs(r-.992)/aa;
        float ink=1.-smoothstep(.42,1.37,ring);
        float point=1.-smoothstep(1.25,2.45,r/aa);
        gl_FragColor=vec4(mix(vec3(.024,.014,.08),vec3(1.34,1.08,.92),max(ink,point)),
          .81*max(1.-smoothstep(1.,2.9,ring),1.-smoothstep(2.,3.8,r/aa)));
      }`,
  }))
  edge.renderOrder = 12
  edge.layers.set(2)
  edge.visible = false
  return edge
}

export class Studio {
  readonly edge = brushEdge()
  readonly nib = new Vector4(0,0,0,0)
  readonly tip = new Vector3()
  enabled = false
  private readonly camera: PerspectiveCamera
  private readonly world: World
  private readonly journal: Journal
  private readonly sound: BloomAudio
  private readonly canvas: HTMLCanvasElement
  private readonly picker = new Raycaster()
  private readonly plane = new Plane()
  private readonly anchor = new Vector3()
  private readonly aim = new Vector3()
  private readonly head = new Vector3()
  private readonly direction = new Vector3()
  private readonly palette = document.querySelectorAll<HTMLButtonElement>('[data-pigment]')
  private readonly tools = document.querySelectorAll<HTMLButtonElement>('[data-tool]')
  private readonly width = document.querySelector<HTMLInputElement>('#width')!
  private readonly panel = document.getElementById('studio')!
  private readonly hint = document.getElementById('hint')!
  private kind: Stroke['kind'] = 'pour'
  private flat = false
  private pigment = 4
  private draft?: Stroke
  private dirty = false
  private painted = false
  private distance = 0
  private held = 0
  private sampledAt = 0
  private feed = 1
  private gap = 0
  private sincePreview = 0
  private settleTime = 0
  private readonly wet: ((load: number)=>void)[] = []

  constructor(canvas: HTMLCanvasElement, camera: PerspectiveCamera, world: World, journal: Journal, sound: BloomAudio) {
    this.canvas=canvas; this.camera=camera; this.world=world; this.journal=journal; this.sound=sound
    camera.layers.enable(2)
    button('shape').onclick = () => this.toggle()
    button('finish').onclick = () => this.toggle()
    button('undo').onclick = () => this.undo(false)
    button('redo').onclick = () => this.undo(true)
    button('flat').onclick = () => { this.finish(false); this.flat=!this.flat; this.sound.cue('select',.45); this.refresh() }
    for (const tool of this.tools) tool.onclick = () => this.choose(tool.dataset.tool as Stroke['kind'])
    for (const swatch of this.palette) swatch.onclick = () => {
      this.pigment=Number(swatch.dataset.pigment)
      this.sound.cue('select',.58)
      this.refresh()
    }
    this.width.onchange = () => { this.sound.cue('select',.45); this.focus() }
  }

  get drawing() { return this.draft !== undefined }

  private radius() {
    const size=Number(this.width.value)/100
    if (this.kind==='pull') return 1.06+2.94*size
    if (this.kind==='melt') return .4+1.4*size
    return .23+.95*size
  }

  private focus() { this.canvas.focus({preventScroll:true}) }

  private refresh() {
    this.panel.hidden = !this.enabled
    this.panel.dataset.mode = this.kind
    this.canvas.classList.toggle('shaping',this.enabled)
    button('shape').setAttribute('aria-pressed',String(this.enabled))
    button('flat').setAttribute('aria-pressed',String(this.flat))
    button('undo').disabled = !this.journal.strokes.length
    button('redo').disabled = !this.journal.undone.length
    for (const tool of this.tools) tool.setAttribute('aria-pressed',String(this.kind===tool.dataset.tool))
    for (const swatch of this.palette) swatch.setAttribute('aria-pressed',String(this.pigment===Number(swatch.dataset.pigment)))
    this.hint.textContent = this.kind==='pour' && this.flat ? 'Follow the ground to lay a trail' : hints[this.kind]
    this.focus()
  }

  toggle() {
    this.finish(false)
    this.enabled = !this.enabled
    this.sound.cue('button',.6)
    this.refresh()
  }

  private choose(kind: Stroke['kind']) {
    this.finish(false)
    this.enabled = true
    this.kind = kind
    this.sound.cue('select',.52)
    this.refresh()
  }

  private undo(redo: boolean) {
    this.finish(false)
    this.settle(1)
    const change = this.journal.rewind(redo)
    if (change) {
      this.world.shape(change,false)
      this.sound.cue(redo ? 'redo' : 'undo',.64)
    }
    this.refresh()
  }

  key(e: KeyboardEvent, undoKey: boolean) {
    if (undoKey && (e.ctrlKey || e.metaKey || (this.enabled && !e.altKey))) {
      if (!e.repeat) this.undo(e.shiftKey)
      return true
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return false
    if (e.code==='KeyB' && !e.repeat) this.toggle()
    else if (e.code==='Digit1') this.choose('pour')
    else if (e.code==='Digit2') this.choose('pull')
    else if (e.code==='Digit3') this.choose('melt')
    else if (this.enabled && e.code==='KeyG' && !e.repeat) button('flat').click()
    else if (this.enabled && (e.code==='BracketLeft' || e.code==='BracketRight')) {
      this.width.valueAsNumber += e.code==='BracketLeft' ? -7 : 7
    } else return false
    return true
  }

  private pick(cursor: Vector2) {
    const {shore,origin}=this.world
    this.picker.setFromCamera(cursor,this.camera)
    const {ray}=this.picker
    const ground = this.kind==='pour' && this.flat
    shore.cast(ray.origin,ray.direction,23,ground ? 'ground' : 'brush')
    if (shore.target) {
      this.tip.copy(shore.point).add(origin)
      // Seat the cutter inside a pour. A tangent pass would leave a thin
      // back wall even when the brush is wider than the entire stroke.
      if (this.kind==='melt' && shore.target.kind==='cast') this.tip.addScaledVector(ray.direction,.89*this.radius())
    } else if (this.kind==='pour' && !ground) ray.at(7.4,this.tip).add(origin)
    else return false
    return true
  }

  begin(cursor: Vector2) {
    this.settle(1)
    if (!this.pick(cursor)) return
    this.head.copy(this.tip)
    this.anchor.copy(this.tip)
    this.camera.getWorldDirection(this.direction)
    this.plane.setFromNormalAndCoplanarPoint(this.direction,this.anchor)
    const points = [point(this.anchor)]
    if (this.kind==='pull') points.push(point(this.anchor))
    const radius=this.radius()
    this.draft={kind:this.kind,points,radius,pigment:this.pigment}
    if (this.kind==='pull') this.draft.afterPlot=this.journal.collection.plots.length
    if (this.kind==='pour') this.draft.radii=[sizeAt(radius,1.04)]
    this.painted=false
    this.distance=this.gap=this.held=this.sincePreview=0
    this.sampledAt=performance.now()
    this.feed=1
    this.dirty = this.kind!=='pull'
    this.sound.cue(this.kind,.81,cursor.x)
  }

  move(cursor: Vector2) {
    const stroke=this.draft
    if (!stroke) return
    if (stroke.kind==='pour' && this.flat) {
      if (!this.pick(cursor)) return
    } else {
      this.picker.setFromCamera(cursor,this.camera)
      const ray = this.picker.ray
      ray.origin.add(this.world.origin)
      if (!ray.intersectPlane(this.plane,this.aim)) return
      this.tip.copy(this.aim)
    }
    const pull = stroke.kind==='pull'
    this.tip.sub(this.anchor).clampLength(0,pull ? 4 : 18).add(this.anchor)
    const d = this.tip.distanceTo(this.head)
    if (d < (pull ? .005 : stroke.kind==='pour' ? .06+.18*stroke.radius : .07)) return
    if (!pull) this.deposit(stroke,d)
    this.head.copy(this.tip)
    this.distance += d
    if (this.distance>1.32) {
      this.sound.cue(stroke.kind,.46,cursor.x)
      this.distance=0
    }
  }

  private bead(stroke: Stroke) {
    const still=1-exp(-2.75*max(0,this.held-.045))
    return sizeAt(stroke.radius,stroke.points.length===1 ? 1.04+.43*still : this.feed+.22+.55*still)
  }

  // Sample in world metres, independent of display frames. Flow per metre
  // falls with draw speed; stopping to feed the brush leaves a heavy knot.
  private deposit(stroke: Stroke, d: number) {
    const {points,radii,radius}=stroke
    if (radii) {
      const now=performance.now(), speed=d/max(.004,(now-this.sampledAt)*.001)
      this.sampledAt=now
      const i=points.length-1, a=points[i]
      const flux=.62+.42/(1+(speed/3.7)**2)
      if (i && this.held<.13) {
        const b=points[i-1]
        const x=a[0]-b[0], y=a[1]-b[1], z=a[2]-b[2]
        const turn=(x*(this.tip.x-a[0])+y*(this.tip.y-a[1])+z*(this.tip.z-a[2]))/(d*hypot(x,y,z))
        radii[i]=sizeAt(radius,this.feed+.15*(1-turn))
      }
      this.feed=flux+(this.feed-flux)*exp(-d/(.53*radius))
      this.held=0
      // Coalesced input can jump several metres in one event. Keep the
      // stretched waist between the start bead and the wet end even then.
      if (d>1.7*radius) {
        const t=.72*radius/d
        for (const f of [t,1-t]) {
          points.push([a[0]+f*(this.tip.x-a[0]),a[1]+f*(this.tip.y-a[1]),a[2]+f*(this.tip.z-a[2])])
          radii.push(sizeAt(radius,this.feed))
        }
      }
      this.gap=min(this.gap+d,.82*radius+.1)
    }
    points.push(point(this.tip))
    if (radii) radii.push(this.bead(stroke))
    this.dirty=true
  }

  private pullTarget(radius: number, release: boolean) {
    this.aim.copy(this.tip)
    const d=this.tip.distanceToSquared(this.anchor)
    // A tap lifts a peak. On a drag, let that initial pressure bleed off
    // gradually instead of snapping the surface down on the first move.
    const press=release && d<.0009 ? 1 : 1-exp(-9*this.held)
    this.aim.y+=radius*(.46+.18*(1-exp(-2*this.held)))*press*exp(-max(0,d-.0009)/.0016)
    return this.aim
  }

  private settle(t: number) {
    const load=(1-t)**3*(1+3*t)
    if (this.wet.length) this.world.revision++
    for (const apply of this.wet) apply(load)
    if (t===1) this.wet.length=0
  }

  finish(commit: boolean) {
    const stroke=this.draft
    if (stroke) {
      let lift=0
      if (commit) {
        const {points,radius}=stroke
        if (stroke.kind==='pull') {
          const target=this.pullTarget(radius,true)
          // Only raised paint has weight to release. A lateral stroke must
          // not carve a depression into an otherwise level floor.
          lift=min(.22*radius,.17*max(0,target.y-this.anchor.y))
          points[1]=point(target)
        } else {
          const d=this.tip.distanceTo(this.head)
          if (d>.012) this.deposit(stroke,d)
          if (stroke.radii) {
            const last=points.length-1, bead=stroke.radii[last]
            lift=.28*bead
            // The lip carries its neck down with it, but not the root of
            // a span or the other side of an arch that happens to be near.
            let tail=0
            for (let i=last-1; i>0; i--) {
              const a=points[i], b=points[i+1]
              tail+=hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])
              if (tail>=1.8*bead) break
              const t=tail/(1.8*bead)
              a[1]-=lift*(1-t*t*(3-2*t))
            }
          }
        }
        // Commit only the relaxed pose. No animation state ever reaches
        // storage, even when pointerdown and pointerup share a single frame.
        points[points.length-1][1]-=lift
        this.journal.record(stroke)
        this.sound.cue('release',.58)
      }
      if (this.painted || commit) this.world.shape(stroke,false,lift ? {lift,wet:this.wet} : undefined)
      if (lift) {
        this.settleTime=0
        this.settle(0)
      }
      this.draft = undefined
      this.dirty = this.painted = false
      this.refresh()
    }
    this.edge.visible = false
    this.nib.w = 0
  }

  private draw(stroke: Stroke, dt: number) {
    this.held+=dt
    this.sincePreview+=dt
    const {points,radius,radii}=stroke
    if (stroke.kind==='pull') {
      const target=this.pullTarget(radius,false), p=points[1]
      const dx=p[0]-target.x, dy=p[1]-target.y, dz=p[2]-target.z
      const d=hypot(dx,dy,dz)
      if (d>.003) {
        // Overdamped drag with a limit on extension: resistance without
        // losing contact on a fast pull or oscillating after a reversal.
        const gap=d<.01 ? 0 : min(exp(-dt*13),(.25+.24*radius)/d)
        p[0]=target.x+dx*gap; p[1]=target.y+dy*gap; p[2]=target.z+dz*gap
        this.dirty=true
      }
    } else if (radii) {
      const d=this.tip.distanceTo(this.head)
      if (d>.012 && this.held>.1) {
        this.deposit(stroke,d)
        this.head.copy(this.tip)
      }
      if (this.gap) {
        this.gap*=exp(-dt*15)
        if (this.gap<.009) this.gap=0
        this.dirty=true
      }
      const i=points.length-1, size=this.bead(stroke)
      if (abs(size-radii[i])>.012*radius) {
        radii[i]=size
        this.dirty=true
      }
    }
    if (!this.dirty || (this.painted && this.sincePreview<1/32)) return
    this.world.shape(trailing(stroke,this.gap),true)
    this.sincePreview=0
    this.dirty=false
    this.painted=true
  }

  update(cursor: Vector2, hover: boolean, dt: number) {
    if (this.wet.length) {
      this.settleTime=min(1,this.settleTime+dt/.88)
      this.settle(this.settleTime)
    }
    if (!this.enabled) return
    if (this.draft) this.draw(this.draft,dt)
    this.edge.visible = !!this.draft || (hover && this.pick(cursor))
    if (this.edge.visible) {
      const p = this.edge.position.subVectors(this.tip,this.world.origin)
      const r = this.draft?.radii?.at(-1) ?? this.draft?.radius ?? this.radius()
      this.edge.scale.setScalar(r)
      this.edge.quaternion.copy(this.camera.quaternion)
      this.nib.set(p.x,p.y,p.z,r)
    } else this.nib.w=0
  }
}
