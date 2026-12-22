import { LinearFilter, NoBlending, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget, type IUniform, type WebGLRenderer } from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import ink from './glsl/ink.glsl?raw'
import chart from './glsl/parch.glsl?raw'

const SITES=12, SIDE=512

// Where the ground is still pale, as a chart from above: 256 m across, half a
// metre to the texel. It is drawn again only when a place has changed, and
// every skin of the landscape reads it once per fragment.
export class Parch {
  private readonly chart=new WebGLRenderTarget(SIDE,SIDE,{minFilter:LinearFilter,magFilter:LinearFilter,depthBuffer:false})
  readonly uniforms={uParched:{value:this.chart.texture},uTide:{value:new Vector3()}}
  private readonly sites=Array.from({length:SITES},()=>new Vector4())
  private readonly reach=Array.from({length:SITES},()=>new Vector2())
  private readonly count={value:0}
  private readonly pass: FullScreenQuad
  private stale=true

  constructor(uniforms: Record<string,IUniform>) {
    this.pass=new FullScreenQuad(new ShaderMaterial({
      uniforms:{...uniforms,uSite:{value:this.sites},uReach:{value:this.reach},uSites:this.count}, defines:{SITES},
      vertexShader:'varying vec2 vUv; void main() { vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader:ink+chart, blending:NoBlending, depthTest:false, depthWrite:false,
    }))
  }

  // A pale place around x, z. The colour has come back as far as front, and
  // glows there.
  set(i: number, x: number, y: number, z: number, front: number, reach: number, glow: number) {
    const site=this.sites[i], ring=this.reach[i]
    if (site.x===x && site.y===y && site.z===z && site.w===front && ring.x===reach && ring.y===glow) return
    site.set(x,y,z,front)
    ring.set(reach,glow)
    this.stale=true
  }

  get room() { return SITES }

  show(count: number) {
    if (this.count.value===count) return
    this.count.value=count
    this.stale=true
  }

  draw(renderer: WebGLRenderer) {
    if (!this.stale) return
    this.stale=false
    renderer.setRenderTarget(this.chart)
    this.pass.render(renderer)
  }

  contextLost() {
    this.chart.dispose()
    this.stale=true
  }
}
