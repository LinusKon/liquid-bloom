import { Mesh, PlaneGeometry, Raycaster, ShaderMaterial, Vector3, Vector4, type PerspectiveCamera, type Vector2 } from 'three'
import type { BloomAudio } from './audio'
import type { Journal } from './journal'
import type { Point } from './sculpt'
import type { Stroke } from './space'
import type { World } from './world'

const button = (id: string) => document.querySelector<HTMLButtonElement>('#'+id)!
const { hypot, max, min, round } = Math

export interface Channel { id: string; from: Vector3; to: Vector3 }

// What the brush has to know about paint that is already on its way.
export interface Streams {
  // Height of a stream or pool over this spot of ground.
  surfaceAt(x: number, z: number): number | undefined
  // The ground as it is now, whatever a stroke does to it afterwards.
  freeze(x: number, z: number, reach: number): (x: number, z: number) => number
}

// Show the working edge only in the main view, never in a reflection.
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
  streams!: Streams
  enabled = false
  // A dig follows the ground: its trail, and the height that was there.
  private readonly trail: Point[] = []
  private bank?: (x: number, z: number) => number
  private fromStream = false
  private readonly picker = new Raycaster()
  private readonly anchor = new Vector3()
  private readonly head = new Vector3()
  private readonly width = document.querySelector<HTMLInputElement>('#width')!
  private readonly panel = document.getElementById('studio')!
  private readonly hint = document.getElementById('hint')!
  channel?: Channel
  framing=0
  private phase:'dig' | 'wait' | 'flow' | 'retry'='dig'
  private readonly screen=new Vector3()
  private readonly marks=document.getElementById('channel-marks')!
  private readonly start=document.getElementById('channel-start')!
  private readonly end=document.getElementById('channel-end')!
  private draft?: Stroke
  private dirty = false
  private painted = false
  private sincePreview = 0

  constructor(private readonly canvas: HTMLCanvasElement, private readonly camera: PerspectiveCamera,
    private readonly world: World, private readonly journal: Journal, private readonly sound: BloomAudio) {
    camera.layers.enable(2)
    button('shape').onclick = () => this.toggle()
    button('finish').onclick = () => this.toggle()
    button('undo').onclick = () => this.undo(false)
    button('redo').onclick = () => this.undo(true)
    this.width.onchange = () => { this.sound.cue('select',.45); this.focus() }
  }

  get drawing() { return this.draft !== undefined }

  get instruction() {
    if (!this.enabled || this.drawing) return
    if (!this.channel) return 'trench'
    if (this.phase==='dig' || this.phase==='retry') return this.phase
  }

  private radius() {
    return this.channel ? .93 : .75+Number(this.width.value)*.01
  }

  private focus() { this.canvas.focus({preventScroll:true}) }

  private refresh() {
    this.panel.hidden = !this.enabled
    this.canvas.classList.toggle('shaping',this.enabled)
    button('shape').setAttribute('aria-pressed',String(this.enabled))
    button('undo').disabled = !this.journal.strokes.at(-1)?.trough
    button('redo').disabled = !this.journal.undone.at(-1)?.trough
    this.panel.toggleAttribute('data-channel',!!this.channel)
    this.phase='dig'
    if (!this.channel) this.marks.hidden=true
    this.hint.textContent = this.channel ? 'Drag from the drop to the flower' :
      'Drag to dig a channel · Tap a stream to make a pond'
    this.focus()
  }

  toggle() {
    this.finish(false)
    this.enabled = !this.enabled
    this.channel=undefined
    this.sound.cue('button',.6)
    this.refresh()
  }

  guide(channel?: Channel) {
    this.finish(false)
    this.channel=channel
    this.enabled=true
    this.sound.cue('select',.52)
    this.refresh()
    if (!channel) this.hint.textContent='Dig from the nearest stream to the roots'
  }

  followStream(headed: boolean, next?: Channel) {
    this.phase=headed ? 'flow' : this.phase==='wait' ? 'retry' : 'dig'
    if (next) this.channel=next
    this.hint.textContent=headed ? 'Here comes the colour…' : this.phase==='retry' ?
      'Keep going from the drop, or undo and try again' : 'Drag from the drop to the flower'
  }

  private undo(redo: boolean) {
    this.finish(false)
    if (!(redo ? this.journal.undone : this.journal.strokes).at(-1)?.trough) return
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
    else if (this.enabled && (e.code==='BracketLeft' || e.code==='BracketRight')) {
      this.width.valueAsNumber += e.code==='BracketLeft' ? -7 : 7
    } else return false
    return true
  }

  private project(at: Vector3) {
    return this.screen.subVectors(at,this.world.origin).project(this.camera)
  }

  private mark(el: HTMLElement, at: Vector3) {
    const {x,y}=this.project(at)
    const position=`translate(${round((1+x)*innerWidth/2)}px, ${round((1-y)*innerHeight/2)}px)`
    if (el.style.transform!==position) el.style.transform=position
  }

  private snap(cursor: Vector2, at: Vector3) {
    const {x,y}=this.project(at)
    if (hypot((x-cursor.x)*innerWidth,(y-cursor.y)*innerHeight)>48) return false
    this.tip.copy(at)
    return true
  }

  private pick(cursor: Vector2) {
    const {shore,origin}=this.world
    this.picker.setFromCamera(cursor,this.camera)
    const {ray}=this.picker
    if (this.channel && (this.snap(cursor,this.channel.from) || this.snap(cursor,this.channel.to))) return true
    if (this.draft) return this.sight()
    shore.cast(ray.origin,ray.direction,this.channel ? 64 : 23,'ground')
    if (!shore.target) return false
    this.tip.copy(shore.point).add(origin)
    return true
  }

  // Aim a dig at the ground as it was. Seen through the new channel, the
  // pointer would jump to the bank behind it and take the line along.
  private sight() {
    const {ray:{origin,direction}}=this.picker, {tip}=this, start=this.world.origin
    const below=(t: number) => {
      tip.copy(origin).addScaledVector(direction,t).add(start)
      return tip.y<=this.bank!(tip.x,tip.z)
    }
    let near=0, far=.5
    while (!below(far)) {
      near=far
      far+=.2+.03*far
      if (far>(this.channel ? 64 : 24)) return false
    }
    for (let i=0;i<9;i++) {
      const t=.5*(near+far)
      if (below(t)) far=t
      else near=t
    }
    below(far)
    return true
  }

  begin(cursor: Vector2) {
    if (!this.enabled || !this.pick(cursor)) return
    this.head.copy(this.tip)
    const {x,z}=this.anchor.copy(this.tip)
    const radius=this.radius()
    this.draft={kind:'melt',trough:true,points:[],radius,pigment:4,afterPlot:this.journal.collection.plots.length}
    this.bank=this.streams.freeze(x,z,20)
    this.fromStream=this.wet(x,z)
    this.trail.length=0
    this.trail.push([x,this.bank(x,z),z])
    this.furrow(this.draft)
    this.sincePreview=0
    this.dirty=true
    this.sound.cue('melt',.81,cursor.x)
  }

  move(cursor: Vector2) {
    const stroke=this.draft
    if (!stroke) return
    if (!this.pick(cursor)) { this.tip.copy(this.head); return }
    this.tip.sub(this.anchor).clampLength(0,18).add(this.anchor)
    if (this.tip.distanceToSquared(this.head)<.07**2) return
    this.scratch(stroke)
    this.head.copy(this.tip)
  }

  private scratch(stroke: Stroke) {
    const {trail,tip:{x,z}}=this, last=trail[trail.length-1], before=trail[trail.length-2]
    const at: Point=[x,this.bank!(x,z),z]
    if (at[1]!==at[1]) return
    if (before && hypot(last[0]-before[0],last[2]-before[2])<.34) trail[trail.length-1]=at
    else trail.push(at)
    this.furrow(stroke)
    this.dirty=true
  }

  private wet(x: number,z: number) {
    // As the preview deepens it can divert the stream before the hand
    // reaches it. The wet mark, like the undisturbed bank, is frozen.
    const wet=this.channel?.from
    return !!(wet && (wet.x-x)**2+(wet.z-z)**2<.95**2) || this.streams.surfaceAt(x,z)!==undefined
  }

  // Dug from a stream, the floor always falls a little, up to an arm's length
  // below the ground. Dug towards one, it falls the other way. Anywhere else
  // it follows the ground at one depth.
  private furrow({points,radius}: Stroke) {
    const {trail,fromStream}=this, n=trail.length, depth=.62*radius
    const [x,,z]=trail[n-1]
    const back=!fromStream && n>1 && this.wet(x,z)
    let floor=Infinity
    points.length=n
    for (let k=0;k<n;k++) {
      const i=back ? n-1-k : k, [x,y,z]=trail[i]
      let h=y-depth
      if (fromStream || back) {
        const [u,,w]=trail[k ? back ? i+1 : i-1 : i]
        h=floor=max(h-1.7,min(h,floor-.045*hypot(x-u,z-w)))
      }
      if (points[i]) { points[i][0]=x; points[i][1]=h; points[i][2]=z }
      else points[i]=[x,h,z]
    }
  }

  finish(commit: boolean) {
    const stroke=this.draft
    if (stroke) {
      if (commit) {
        if (this.tip.distanceToSquared(this.head)>.012**2) this.scratch(stroke)
        this.journal.record(stroke)
        this.sound.cue('release',.58)
      }
      if (this.painted || commit) this.world.shape(stroke,false)
      this.draft=this.bank=undefined
      this.dirty=this.painted=false
      this.refresh()
      if (this.channel && commit) this.phase='wait'
    }
    this.edge.visible=false
    this.nib.w=0
  }

  update(cursor: Vector2, hover: boolean, dt: number) {
    if (!this.enabled) return
    if (this.channel) {
      this.mark(this.start,this.channel.from)
      this.mark(this.end,this.channel.to)
      this.marks.hidden=this.framing<.96 || this.phase==='flow'
      this.marks.classList.toggle('drawing',this.drawing)
    }
    if (this.draft) {
      this.sincePreview+=dt
      if (this.dirty && (!this.painted || this.sincePreview>=1/32)) {
        this.world.shape(this.draft,true)
        this.sincePreview=0
        this.dirty=false
        this.painted=true
      }
    }
    this.edge.visible = !!this.draft || (hover && this.pick(cursor))
    if (this.edge.visible) {
      const p = this.edge.position.subVectors(this.tip,this.world.origin)
      const r = this.draft?.radius ?? this.radius()
      this.edge.scale.setScalar(r)
      this.edge.quaternion.copy(this.camera.quaternion)
      this.nib.set(p.x,p.y,p.z,r)
    } else this.nib.w=0
  }
}
