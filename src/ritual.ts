import {
  Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial,
  Vector3, type IUniform, type Scene,
} from 'three'
import { PLOT_RADIUS } from './habitat'
import { hash } from './space'
import type { Walk } from './walk'
import ink from './glsl/ink.glsl?raw'
import vertex from './glsl/ritual.vert.glsl?raw'
import fragment from './glsl/ritual.frag.glsl?raw'
import veil from './glsl/ritual-veil.frag.glsl?raw'

const billows=80, grains=384, strokes=8

// All the flight paths live on the GPU. One strip per brushstroke, one
// camera-facing quad per puff or fleck. The latter share a single draw.
function swarm(count: number, sections: number) {
  const sheet=new PlaneGeometry(2,2,sections,1)
  const geometry=new InstancedBufferGeometry()
  geometry.setIndex(sheet.index)
  geometry.setAttribute('position',sheet.getAttribute('position'))
  geometry.setAttribute('uv',sheet.getAttribute('uv'))
  const seeds=new Float32Array(count*4)
  for (let i=0;i<seeds.length;i++) seeds[i]=hash(0x97b4,i,count)/4294967296
  geometry.setAttribute('aSeed',new InstancedBufferAttribute(seeds,4))
  geometry.instanceCount=count
  return geometry
}

export class Ritual {
  private readonly plume=new Group()
  private readonly strokes: Mesh
  private readonly curtain: Mesh<PlaneGeometry,ShaderMaterial>
  private readonly root=new Vector3()
  private readonly age={value:-1}
  private readonly passage={value:-1}
  private readonly quiet={value:false}

  constructor(scene: Scene, uniforms: Record<string,IUniform>) {
    const controls={
      uAge:this.age,uPassage:this.passage,uRadius:{value:PLOT_RADIUS},
      uNoise:uniforms.uNoise,uWalker:uniforms.uWalker,uMirror:uniforms.uMirror,uLevel:uniforms.uLevel,
    }
    const brush=(ribbons: boolean)=>{
      const material=new ShaderMaterial({
        uniforms:controls,transparent:true,depthWrite:false,
        defines:{STROKES:strokes,BILLOWS:billows,RIBBONS:ribbons},
        vertexShader:vertex,fragmentShader:ink+fragment,
      })
      const mesh=new Mesh(ribbons ? swarm(strokes,80) : swarm(billows+grains,1),material)
      // Only the long, wet strokes belong in the pool reflection. The powder
      // and curtain are eye-facing, never reflected or sent to the sun map.
      if (!ribbons) mesh.layers.set(2)
      mesh.renderOrder=ribbons ? 11 : 10
      mesh.frustumCulled=false
      this.plume.add(mesh)
      return mesh
    }
    brush(false)
    this.strokes=brush(true)
    this.plume.visible=false
    this.curtain=new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
      uniforms:{uPassage:this.passage,uQuiet:this.quiet,uNoise:uniforms.uNoise,uPixel:uniforms.uPixel},
      transparent:true,depthWrite:false,
      vertexShader:`varying vec2 vUv;
        void main() { vUv=uv; gl_Position=vec4(position.xy,-1.,1.); }`,
      fragmentShader:ink+veil,
    }))
    this.curtain.visible=false
    this.curtain.frustumCulled=false
    this.curtain.layers.set(2)
    this.curtain.renderOrder=20
    scene.add(this.plume,this.curtain)
  }

  grow(at: Vector3) {
    this.root.copy(at)
    this.age.value=0
  }

  reset() {
    // Relocation also calls reset, while the passage is still in progress.
    this.age.value=-1
    if (this.passage.value<0) this.plume.visible=false
  }

  update(walk: Walk, dt: number, passage: number) {
    const {age,curtain,plume}=this
    if (passage<0 && age.value<0 && this.passage.value<0) return
    if (age.value>=0) {
      // Same capped frame delta and start as uSoilTime. Don't replay a
      // saved terrace, or resume its burst after enabling reduced motion.
      age.value+=dt
      if (walk.reduced || age.value>=3) age.value=-1
    }
    this.passage.value=passage
    const travelling=passage>=0
    const side=Math.min(passage,1-passage)
    const sealed=passage>=.46 && passage<=.54
    curtain.visible=side>(walk.reduced ? 0 : .26)
    if (curtain.visible) {
      this.quiet.value=walk.reduced
      // At the cut also cover the depth that feeds the sun shafts in bloom.
      curtain.material.depthWrite=sealed
    }
    plume.visible=!walk.reduced && (travelling ? side>0 && !sealed : age.value>0)
    if (!plume.visible) return
    this.strokes.visible=travelling ? side>.0075 : age.value>.015 && age.value<2.31
    plume.position.subVectors(travelling ? walk.feet : this.root,walk.world.origin)
  }
}
