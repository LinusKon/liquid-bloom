import { Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector3, type IUniform } from 'three'
import coatInk from './glsl/coat.glsl?raw'
import type { Walk } from './walk'
import { animalKinds, type Animal, type Wildlife } from './wildlife'
import backdrop from './glsl/portrait.glsl?raw'

const { sin,cos,min,max }=Math
const heights=[.81,.712,.386,.673,.565,.759,.822,.685,.724,.503,.519,.765]
// Keep both wing tips and the fox's entire brush in portrait orientation.
const breadth=[3.65,5.51,5.39,4.1,4.27,4.37,3.67,4.58,3.81,5.98,4.13,4.89]

// The wildlife meshes live in a subscene. Render that same subscene alone
// for a sitting; no second renderer, geometry cache or saved animal pose.
export class Portrait {
  readonly scene=new Scene()
  readonly camera=new PerspectiveCamera(29,1,.04,45)
  private readonly panel=document.getElementById('portrait')!
  private readonly leave=document.getElementById('portrait-close')!
  private readonly aim=new Vector3()
  private readonly paper={value:0}
  private readonly spill={value:new Vector3()}
  private sitter?:Animal
  private angle=0
  private rise=0
  private pointer=-1
  private x=0
  private y=0
  private link?:HTMLButtonElement

  constructor(uniforms:Record<string,IUniform>) {
    const {camera,panel,leave}=this
    camera.layers.enable(2)
    camera.layers.enable(3)
    const sweep=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
      depthWrite:false,
      uniforms:{uStyle:this.paper,uSpill:this.spill,uNoise:uniforms.uNoise,uCoats:uniforms.uCoats,
        uEyeWorld:{value:camera.matrixWorld},uProjectionInv:{value:camera.projectionMatrixInverse}},
      vertexShader:`varying vec2 vUv;
        void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}`,
      fragmentShader:coatInk+backdrop,
    }))
    sweep.layers.set(3)
    sweep.frustumCulled=false
    sweep.renderOrder=4
    this.scene.add(sweep)
    leave.addEventListener('click',()=>this.close())
    panel.addEventListener('pointerdown',e=>{
      if (this.pointer!==-1 || e.button!==0 || leave.contains(e.target as Node)) return
      this.pointer=e.pointerId
      panel.setPointerCapture(e.pointerId)
      this.x=e.clientX;this.y=e.clientY
    })
    panel.addEventListener('pointermove',e=>{
      if (this.pointer!==e.pointerId) return
      this.angle-=(e.clientX-this.x)*5.3/min(890,innerWidth)
      this.rise=max(.048,min(.97,this.rise+(e.clientY-this.y)*1.63/innerHeight))
      this.x=e.clientX;this.y=e.clientY
    })
    panel.addEventListener('lostpointercapture',e=>{ if (this.pointer===e.pointerId) this.pointer=-1 })
    window.addEventListener('keydown',e=>{
      if (!this.active || !this.link || e.ctrlKey || e.metaKey || e.altKey || e.code==='KeyM') return
      if (e.code==='ArrowLeft' || e.code==='ArrowRight') this.angle+=e.code==='ArrowLeft' ? -.12 : .12
      else if (e.code==='ArrowUp' || e.code==='ArrowDown') this.rise=max(.048,min(.97,this.rise+(e.code==='ArrowUp' ? .065 : -.065)))
      else if (e.code==='Escape') this.close()
      else if (e.code==='Enter' || e.code==='Space') { if (!e.repeat) this.close() }
      e.preventDefault()
      e.stopImmediatePropagation()
    },true)
  }

  get active() { return !!this.sitter }

  open(a:Animal,link:HTMLButtonElement) {
    this.select(a,a.kind===4 ? -.64 : .62)
    this.link=link
    document.getElementById('portrait-name')!.textContent=a.name
    document.getElementById('portrait-kind')!.textContent=animalKinds[a.kind]
    this.panel.hidden=false
    this.leave.focus({preventScroll:true})
  }

  // A quiet standing pose for this individual, not another simulated animal.
  // The game animation clock still drives breath, ears, curls and blinks.
  select(a:Animal,angle:number,rise=.146) {
    this.angle=angle; this.rise=rise
    this.sitter={...a,pace:0,step:0,swing:0,jump:0,pop:0,skim:0,swim:0,bask:0,onBed:false,
      yaw:0,slopeX:0,slopeZ:0,look:0,sniff:0,petAge:2,interest:0}
    this.paper.value=a.kind
  }

  close() {
    this.pointer=-1
    this.sitter=undefined
    this.panel.hidden=true
    this.link?.focus({preventScroll:true})
    this.link=undefined
  }

  draw(walk:Walk,animals:Wildlife) {
    const {camera,angle,rise}=this, a=this.sitter!
    const {world,time,reduced}=walk, scale=a.size
    // The orbit has its own dry floor, not the pressure texture under the
    // walker. Only the sitter's wet pigment bounces onto the paper.
    const {slot,wet,stain}=a.soak
    this.spill.value.set(slot,.22*wet*stain,scale)
    const origin=world.origin
    a.x=origin.x; a.z=origin.z; a.y=0
    this.aim.set(0,heights[a.kind]*scale,0)
    const aspect=walk.camera.aspect, up=sin(rise), forward=cos(rise)
    camera.aspect=aspect
    camera.updateProjectionMatrix()
    // Looking down, the otter's low tail can leave the bottom of a wide
    // screen. Project the nearest floor corner through the vertical FOV.
    const focal=camera.projectionMatrix.elements[5]
    const radius=a.kind===9 ? 1.49 : a.kind===10 || a.kind===11 ? 1.02 : 0
    const floor=radius*(forward+up*focal)+heights[a.kind]*(forward*focal-up)
    const distance=scale*max(a.kind===0 || a.kind===7 ? 4.51 : 4.12,breadth[a.kind]/aspect,floor)
    camera.position.set(sin(angle)*forward,up,cos(angle)*forward).multiplyScalar(distance).add(this.aim)
    camera.lookAt(this.aim)
    camera.updateMatrixWorld()
    a.look=.16*sin(angle)*max(0,cos(angle))
    const model=animals.critters
    model.begin()
    model.show(a,{world,camera,time,reduced},1,false)
    model.end()
  }
}
