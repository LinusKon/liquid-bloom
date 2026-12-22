import {
  DepthTexture, DoubleSide, LessEqualCompare, LinearFilter, LinearMipmapLinearFilter, Matrix4, OrthographicCamera,
  ShaderMaterial, UnsignedIntType, Vector3, WebGLRenderTarget, type IUniform, type Scene, type Texture, type WebGLRenderer,
} from 'three'
import vertex from './glsl/sculpt.vert.glsl?raw'
import response from './glsl/resonance.glsl?raw'

export const sculptVertex = response + '\n' + vertex

// One direction for the disc, the shadow camera and light scattered in air.
const sun = new Vector3(-.30,.386,-.875).normalize()
const offset = sun.clone().multiplyScalar(35)

// Only the sculpted masses cast shadows. Both views sample the same moving
// relief; in particular, opening the threads really lets light onto the floor.
export class Sunlight {
  private readonly eye = new OrthographicCamera(-16,16,16,-16,.1,69)
  private readonly depth: WebGLRenderTarget
  private readonly relief: ShaderMaterial
  readonly uniforms: {
    uSunDepth: { value: DepthTexture }
    uSunFilter: { value: Texture }
    uSunMatrix: { value: Matrix4 }
    uShadowTexel: { value: number }
    SUN: { value: Vector3 }
  }

  constructor(size: number, animation: Record<string,IUniform>) {
    const map = new DepthTexture(size,size,UnsignedIntType)
    map.compareFunction = LessEqualCompare
    map.minFilter = map.magFilter = LinearFilter
    this.depth = new WebGLRenderTarget(size,size,{
      depthTexture:map,minFilter:LinearMipmapLinearFilter,generateMipmaps:true,
    })
    this.eye.position.copy(offset)
    this.eye.lookAt(0,0,0)
    this.eye.layers.set(1)
    this.eye.updateMatrixWorld()
    const transform = new Matrix4().multiplyMatrices(this.eye.projectionMatrix,this.eye.matrixWorldInverse)
    this.uniforms = {
      uSunDepth:{value:map}, uSunFilter:{value:this.depth.texture}, uSunMatrix:{value:transform},
      uShadowTexel:{value:1/size}, SUN:{value:sun},
    }
    this.relief = new ShaderMaterial({
      vertexShader:sculptVertex, uniforms:animation, side:DoubleSide,
      // Use the colour attachment of the existing shadow pass for coverage,
      // covered depth and two transmitted colours. Clear is opaque black.
      fragmentShader:`varying vec4 vInk;
        varying vec2 vUv;
        void main() {
          float kind=vInk.x;
          vec2 filterDye=vec2(0.);
          if (kind==1.) filterDye=vec2(.51,.105)*smoothstep(.09,.82,vUv.x);
          if (kind==4.) filterDye=vec2(.14,.47);
          if (kind==13.) filterDye=mix(vec2(.07,.67),vec2(.53,.38),clamp(vInk.z,0.,1.));
          if (kind==15. || kind==27.) filterDye=vec2(.77,.034);
          if (kind==21.) filterDye=vec2(.018,.73)*(.61+.39*vUv.x);
          if (kind==24.) filterDye=vec2(.28,.31);
          gl_FragColor=vec4(1.,gl_FragCoord.z,filterDye.x,1.-filterDye.y);
        }`,
    })
  }

  release() { this.depth.dispose() }

  cast(renderer: WebGLRenderer, scene: Scene, feet: Vector3) {
    const { eye, uniforms } = this
    const unit = uniforms.uShadowTexel.value*32
    eye.position.copy(feet).add(offset)
    eye.position.y+=1
    eye.updateMatrixWorld()
    // Snap in light space, not world axes. The projected shadow grid then
    // stays still as the viewer steps across the light at an angle.
    const view=eye.matrixWorldInverse.elements
    const projection=eye.projectionMatrix.elements
    projection[12]=(Math.round(view[12]/unit)*unit-view[12])*projection[0]
    projection[13]=(Math.round(view[13]/unit)*unit-view[13])*projection[5]
    uniforms.uSunMatrix.value.multiplyMatrices(eye.projectionMatrix,eye.matrixWorldInverse)
    renderer.setRenderTarget(this.depth)
    scene.overrideMaterial = this.relief
    try { renderer.render(scene,eye) } finally { scene.overrideMaterial=null }
  }
}
