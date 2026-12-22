import {
  Color, Float32BufferAttribute, GLSL3, InstancedBufferGeometry, Mesh, NearestFilter, NoBlending,
  RGBAIntegerFormat, ShaderMaterial, Triangle, UnsignedIntType, Vector3, WebGLRenderTarget,
  type Camera, type IUniform, type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { FIELD_SPAN } from './contact'
import type { World } from './world'
import ink from './glsl/ink.glsl?raw'
import coat from './glsl/coat.glsl?raw'

// Nine resident families (up to four each), extra slots in the grove and
// cove (six and one), and five friends even if all are far from home.
export const COAT_SLOTS = 48
const pickups = 2, samples = 12, capacity = 16, side = 72
const down = new Vector3(0,-1,0)
const a = new Vector3(), b = new Vector3(), c = new Vector3(), weights = new Vector3()
const importance = { spray:0, wake:1, paw:2, pearl:3 }
type Kind = keyof typeof importance

export interface PaintMark {
  kind: Kind
  x: number; y: number; z: number
  vx: number; vz: number
  radius: number; impact: number; amount: number
  dye: Color
  slot: number
}

// A 2 × 2 patch per request gives the real ground material a local derivative
// footprint. Neighbouring samples can come from entirely different valleys.
const sip = `
uniform vec3 uPlace[${samples}];
uniform vec4 uSourceSoil[${samples}];
uniform vec2 uTerrace[${samples}];
uniform vec3 uSlope[${samples}];
varying vec3 vPos, vBank;
varying vec2 vCanopy, vSource;
varying vec4 vMirror;
flat varying vec2 vTerrace;
void main(){
    int i=gl_InstanceID;
    vec2 d=position.xy*.011;
    vBank=uSlope[i];
    vPos=uPlace[i]+vec3(d.x,-dot(d,vBank.xz)/max(.2,vBank.y),d.y);
    vSource=uSourceSoil[i].xy+d;
    vCanopy=uSourceSoil[i].zw;
    vTerrace=uTerrace[i];
    vMirror=vec4(0.,0.,0.,1.);
    gl_Position=vec4((position.x+1.+2.*float(i))/${samples}.-1.,position.y,0.,1.);
}`

// A small height chart for all the floats, sampled only when there are hulls
// nearby. Both the broad swell and the contacts come from the visible field.
const chart = ink+`
uniform sampler2D uField;
uniform float uFieldSpan,uEncoded;
uniform vec2 uFieldCenter;
void main(){
    vec2 st=gl_FragCoord.xy/${side}.;
    vec2 p=(st-.5)*uFieldSpan+uFieldCenter;
    float h=textureLod(uField,st,0.).b;
    h=mix(h,(h*255.-128.)*.27/127.,uEncoded)+swell(inkSpace(p),p);
    gl_FragColor=vec4((128.+254.*h)/255.,0.,0.,1.);
}`

class Swatches {
  readonly colors: (Color|undefined)[] = new Array(samples)
  readonly pixels = new Uint8Array(samples*16)
  used = 0
  busy = false
}

// Pearls can dye saved flowers, so the game needs their RGB. For paws,
// wet fur, prints and portraits all use the same resident slot on the GPU.
export class Transfer {
  readonly marks: PaintMark[] = Array.from({length:capacity},()=>({
    kind:'spray', x:0,y:0,z:0,vx:0,vz:0,radius:0,impact:0,amount:0,dye:new Color(0),slot:-1,
  }))
  count = 0
  onFeed?: (x:number,y:number,z:number,dye:Color)=>void
  private readonly batches = [new Swatches(),new Swatches(),new Swatches()]
  private pending?: Swatches
  private readonly places = new Float32Array(samples*3)
  private readonly soil = new Float32Array(samples*4)
  private readonly terraces = new Float32Array(samples*2)
  private readonly slopes = new Float32Array(samples*3)
  private readonly probe = new Vector3()
  private readonly swatch = new WebGLRenderTarget(2*samples,2,{depthBuffer:false})
  private coats = new WebGLRenderTarget(COAT_SLOTS,1,{
    type:UnsignedIntType,format:RGBAIntegerFormat,depthBuffer:false,minFilter:NearestFilter,magFilter:NearestFilter,
  })
  private nextCoats = this.coats.clone()
  private readonly pickupCount = {value:0}
  private readonly pickup = new Float32Array(3*pickups)
  private readonly pool = new Float32Array(3*pickups)
  private absorb!: FullScreenQuad
  private readonly height = new WebGLRenderTarget(side,side,{depthBuffer:false})
  private readonly meter = new Uint8Array(side*side*4)
  private sampler!: Mesh<InstancedBufferGeometry,ShaderMaterial>
  private survey!: FullScreenQuad
  private surveyRequested = false
  private surveying = false
  private surveyX?: number
  private surveyZ=0
  private nextSurvey = 0
  private epoch = 0
  private left = Infinity
  private back = Infinity

  constructor(private readonly world: World) {}

  bind(uniforms: Record<string,IUniform>, bed: string) {
    const g=new InstancedBufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute([-1,-1,0,1,-1,0,-1,1,0,1,1,0],3))
    g.setIndex([0,1,2,2,1,3])
    this.sampler=new Mesh(g,new ShaderMaterial({
      uniforms:{...uniforms,uPlace:{value:this.places},uSourceSoil:{value:this.soil},
        uTerrace:{value:this.terraces},uSlope:{value:this.slopes}},
      vertexShader:sip,fragmentShader:bed,defines:{SIPHON:1},depthWrite:false,depthTest:false,blending:NoBlending,
    }))
    this.sampler.frustumCulled=false
    uniforms.uCoats.value=this.coats.texture
    this.absorb=new FullScreenQuad(new ShaderMaterial({
      glslVersion:GLSL3,defines:{PICKUPS:pickups},fragmentShader:coat,
      vertexShader:'void main(){ gl_Position=vec4(position,1.); }',
      uniforms:{uCoats:uniforms.uCoats,uSwatch:{value:this.swatch.texture},uPickupCount:this.pickupCount,
        uPickup:{value:this.pickup},uPool:{value:this.pool}},
      depthWrite:false,depthTest:false,blending:NoBlending,
    }))
    this.survey=new FullScreenQuad(new ShaderMaterial({
      uniforms,vertexShader:'void main(){ gl_Position=vec4(position,1.); }',fragmentShader:chart,
      depthWrite:false,depthTest:false,blending:NoBlending,
    }))
  }

  // The integer sampler must point at an integer texture even on dry fur.
  // All these passes use positions but no normals in Three's program key.
  prime(renderer: WebGLRenderer, camera: Camera) {
    renderer.initRenderTarget(this.coats)
    renderer.compile(new Mesh(this.sampler.geometry,[this.sampler.material,this.absorb.material,this.survey.material]),camera)
  }

  contextLost() {
    this.reset()
    this.swatch.dispose()
    this.coats.dispose()
    this.nextCoats.dispose()
    this.height.dispose()
    this.sampler.geometry.dispose()
  }

  reset() {
    this.count=this.pickupCount.value=0
    this.epoch++
    this.pending=undefined
    for (const batch of this.batches) {
      batch.colors.fill(undefined)
      if (!batch.busy) batch.used=0
    }
    this.left=this.back=Infinity
    this.nextSurvey=0
    this.surveyX=undefined
    this.surveyRequested=false
  }

  cancel(into: Color) {
    for (const batch of this.batches) {
      const i=batch.colors.indexOf(into)
      if (i>=0) batch.colors[i]=undefined
    }
  }

  private wet(x:number,y:number,z:number) {
    const {origin,shore}=this.world
    this.probe.set(x-origin.x,y+.19,z-origin.z)
    shore.cast(this.probe,down,.46,'solid')
    return shore.target?.kind==='bed' || shore.target?.kind==='pool' ? shore.target : undefined
  }

  private colorCoat(slot:number,keep:number,swatch:number,water?:Color) {
    const i=3*this.pickupCount.value++
    this.pickup[i]=slot; this.pickup[i+1]=swatch; this.pickup[i+2]=keep
    water?.toArray(this.pool,i)
  }

  dip(x:number,y:number,z:number,into: Color | number, keep=0) {
    if (typeof into==='number' && this.pickupCount.value===pickups) return false
    const surface=this.wet(x,y,z)
    if (!surface) return false
    if (surface.kind==='pool') {
      for (const p of this.world.floats) if (p.mass===surface) {
        if (typeof into==='number') this.colorCoat(into,keep,-1,p.color)
        else {
          this.cancel(into)
          into.copy(p.color)
        }
        return true
      }
      return false
    }
    const batch=this.pending ?? this.batches.find(b=>!b.busy)
    if (!batch || batch.used===samples) return false
    const {mesh}=surface
    const {point,triangle}=this.world.shore
    const {geometry:g}=mesh, pos=g.getAttribute('position'), indices=g.index!.array
    const i=indices[triangle], j=indices[triangle+1], k=indices[triangle+2]
    this.probe.subVectors(point,mesh.position)
    if (!Triangle.getBarycoord(this.probe,a.fromBufferAttribute(pos,i),b.fromBufferAttribute(pos,j),
      c.fromBufferAttribute(pos,k),weights)) return false
    // A pull changes the hit triangle, but not its original pigment UVs.
    this.pending=batch
    const n=batch.used++
    if (typeof into==='number') this.colorCoat(into,keep,n)
    else {
      this.cancel(into)
      batch.colors[n]=into
    }
    point.toArray(this.places,3*n)
    const normal=g.getAttribute('normal'), uv=g.getAttribute('uv'), canopy=g.getAttribute('canopy')
    a.fromBufferAttribute(normal,i).multiplyScalar(weights.x)
      .addScaledVector(b.fromBufferAttribute(normal,j),weights.y)
      .addScaledVector(c.fromBufferAttribute(normal,k),weights.z).normalize().toArray(this.slopes,3*n)
    const s=n*4
    this.soil[s]=mesh.position.x+uv.getX(i)*weights.x+uv.getX(j)*weights.y+uv.getX(k)*weights.z
    this.soil[s+1]=mesh.position.z+uv.getY(i)*weights.x+uv.getY(j)*weights.y+uv.getY(k)*weights.z
    this.soil[s+2]=canopy.getX(i)*weights.x+canopy.getX(j)*weights.y+canopy.getX(k)*weights.z
    this.soil[s+3]=canopy.getY(i)*weights.x+canopy.getY(j)*weights.y+canopy.getY(k)*weights.z
    // vTerrace is flat: use the same provoking vertex as the bed shader.
    const terrace=g.getAttribute('uv1')
    if (terrace && terrace.getX(k)>0) {
      this.terraces[2*n]=mesh.position.x+pos.getX(k)+terrace.getX(k)-8
      this.terraces[2*n+1]=mesh.position.z+pos.getZ(k)+terrace.getY(k)-8
    } else this.terraces[2*n]=this.terraces[2*n+1]=1e4
    return true
  }

  stamp(kind:Kind,x:number,y:number,z:number,vx:number,vz:number,radius:number,impact:number,dye?:Color|number,amount=1) {
    if (!this.wet(x,y,z)) return
    let index=this.count
    if (index===capacity) {
      // A shower cannot crowd the player's pearl out of the same frame.
      let rank=importance[kind]
      for (let i=0;i<this.count;i++) {
        const other=importance[this.marks[i].kind]
        if (other<rank) { index=i; rank=other }
      }
      if (index===capacity) return
    } else this.count++
    const m=this.marks[index]
    m.kind=kind; m.x=x; m.y=y; m.z=z; m.vx=vx; m.vz=vz
    m.radius=radius; m.impact=impact
    m.slot=-1
    if (typeof dye==='number') {
      m.slot=dye; m.amount=amount
    } else if (dye && amount>0 && dye.r+dye.g+dye.b>0) {
      m.dye.copy(dye); m.amount=amount
      if (kind==='pearl') this.onFeed?.(x,y,z,m.dye)
    } else {
      m.dye.setRGB(0,0,0); m.amount=0
    }
  }

  surface(x:number,z:number) {
    this.surveyRequested=true
    const u=(x-this.left)*(side/FIELD_SPAN)-.5, v=(z-this.back)*(side/FIELD_SPAN)-.5
    if (u<0 || u>=side-1 || v<0 || v>=side-1) return 0
    const i=Math.floor(u), j=Math.floor(v), dx=u-i, dz=v-j, k=4*(i+j*side)
    const h=this.meter, l=k+4*side
    const value=(1-dz)*((1-dx)*h[k]+dx*h[k+4])+dz*((1-dx)*h[l]+dx*h[l+4])
    return (value-128)/254
  }

  // Snapshot the samples before the next stir. The field may shift during
  // that step, so keep the chart's actual origin with its samples.
  capture(renderer:WebGLRenderer,camera:Camera,time:number) {
    const batch=this.pending
    const survey=this.surveyRequested && !this.surveying && time>=this.nextSurvey
    this.surveyRequested=false
    if (!batch && !survey) return
    const previous=renderer.getRenderTarget()
    try {
      if (batch) {
        this.sampler.geometry.instanceCount=batch.used
        renderer.setRenderTarget(this.swatch)
        renderer.render(this.sampler,camera)
      }
      if (survey) {
        this.nextSurvey=time+.08
        renderer.setRenderTarget(this.height)
        this.survey.render(renderer)
        const center=this.sampler.material.uniforms.uFieldCenter.value
        this.surveyX=center.x+this.world.origin.x
        this.surveyZ=center.y+this.world.origin.z
      }
    } finally { renderer.setRenderTarget(previous) }
  }

  // Print the previous coat before mixing in its next colour. Delay the
  // remaining readback fences until the expensive scene passes are queued.
  finish(renderer: WebGLRenderer) {
    if (this.pickupCount.value) {
      const previous=renderer.getRenderTarget()
      renderer.setRenderTarget(this.nextCoats)
      this.absorb.render(renderer)
      renderer.setRenderTarget(previous)
      const old=this.coats
      this.coats=this.nextCoats; this.nextCoats=old
      this.sampler.material.uniforms.uCoats.value=this.coats.texture
      this.pickupCount.value=0
    }
    const batch=this.pending
    if (batch) {
      if (batch.colors.some(Boolean)) void this.collect(renderer,batch)
      else batch.used=0
      this.pending=undefined
    }
    if (this.surveyX!==undefined) {
      void this.soundings(renderer,this.surveyX,this.surveyZ)
      this.surveyX=undefined
    }
  }

  private async collect(renderer:WebGLRenderer,batch:Swatches) {
    batch.busy=true
    const epoch=this.epoch
    try {
      const data=batch.pixels
      await renderer.readRenderTargetPixelsAsync(this.swatch,0,0,2*batch.used,2,data)
      for (let i=0;i<batch.used;i++) {
        const color=batch.colors[i]
        if (!color) continue
        const p=i*8, q=p+batch.used*8
        color.setRGB((data[p]+data[p+4]+data[q]+data[q+4])/1020,
          (data[p+1]+data[p+5]+data[q+1]+data[q+5])/1020,
          (data[p+2]+data[p+6]+data[q+2]+data[q+6])/1020)
      }
    } catch (e) {
      if (epoch===this.epoch && !renderer.getContext().isContextLost()) throw e
    } finally {
      batch.colors.fill(undefined,0,batch.used)
      batch.busy=false; batch.used=0
    }
  }

  private async soundings(renderer:WebGLRenderer,x:number,z:number) {
    this.surveying=true
    const epoch=this.epoch
    try {
      await renderer.readRenderTargetPixelsAsync(this.height,0,0,side,side,this.meter)
      if (epoch===this.epoch) {
        this.left=x-FIELD_SPAN/2; this.back=z-FIELD_SPAN/2
      }
    } catch (e) {
      if (epoch===this.epoch && !renderer.getContext().isContextLost()) throw e
    } finally { this.surveying=false }
  }
}
