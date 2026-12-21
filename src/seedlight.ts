import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, PlaneGeometry, Points,
  ShaderMaterial, Vector3, type IUniform, type Scene } from 'three'
import { species } from './collection'
import type { Meadow } from './meadow'
import type { Walk } from './walk'

const upright=new Vector3(0,1,0)
const ring=new PlaneGeometry(1,1).rotateX(-Math.PI/2)

// A pair of tapered strokes, almost closed. The centre remains clear so a
// player can see which bank will receive the root through a translucent rim.
function glint(sowing: boolean) {
  const token=new Mesh(ring,new ShaderMaterial({
    uniforms:{uSeed:{value:sowing ? 1 : 0},uTime:{value:0}},
    side:DoubleSide,depthWrite:false,transparent:true,forceSinglePass:true,
    vertexShader:`varying vec2 v;
      void main() { v=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 v;
      uniform float uTime,uSeed;
      void main() {
        float r=length(v);
        vec2 d=v/max(.001,r);
        float breath=.5+.5*sin(2.5*uTime);
        float a=dot(d,vec2(cos(.91*uTime),sin(.91*uTime)));
        float w=.029+.045*breath+.02*a;
        float width=max(.0035,fwidth(r));
        float border=abs(r-.76-.012*sin(d.y*13.));
        float dash=smoothstep(.08,.48,abs(a+.11));
        float circle=1.-smoothstep(w*.42,w+width,border);
        float band=(1.-smoothstep(.02,.15+width,border))*(.48+.23*dash);
        float dotmark=1.-smoothstep(.07,.14+width,r);
        if(uSeed<0.) dotmark=(1.-smoothstep(.036,.073+width,abs(abs(v.x)-abs(v.y))))*(1.-smoothstep(.35,.41,r));
        vec3 c=uSeed<0. ? vec3(1.66,.047,.12) : uSeed>0. ? vec3(.7,1.8,.96) : vec3(1.76,1.12,.19);
        float gleam=max(circle*(.4+.6*dash),dotmark*abs(uSeed));
        gl_FragColor=vec4(mix(vec3(.031,.018,.06),c,gleam),max(gleam,band));
      }`,
  }))
  token.layers.set(2)
  token.visible=false
  token.renderOrder=8
  return token
}

export class Seedlight {
  private readonly aim=glint(true)
  private readonly pick=glint(false)
  private readonly burst: Points
  private readonly age={value:1}
  private readonly from=new Vector3()
  private readonly toward={value:0}
  private readonly bounty={value:0}
  private readonly tint={value:new Color()}

  constructor(scene: Scene, uniform: Record<string,IUniform>) {
    const shape=new BufferGeometry(), seeds=new Float32Array(96*3)
    for (let i=0;i<96;i++) {
      seeds[i*3]=Math.cos(2.4*i)
      seeds[i*3+1]=((i*37)%96)/96
      seeds[i*3+2]=Math.sin(2.4*i)
    }
    shape.setAttribute('position',new BufferAttribute(seeds,3))
    this.burst=new Points(shape,new ShaderMaterial({
      uniforms:{uWalker:uniform.uWalker,uHeight:uniform.uHeight,age:this.age,toHand:this.toward,bounty:this.bounty,tint:this.tint},
      transparent:true,blending:AdditiveBlending,depthWrite:false,
      vertexShader:`uniform vec3 uWalker;
        uniform float age,toHand,uHeight,bounty;
        varying float light,ink;
        void main(){
          float t=clamp(age*1.25-position.y*.25,0.,1.);
          vec3 root=modelMatrix[3].xyz;
          vec3 p=mix(root,uWalker+vec3(0.,.63,0.),smoothstep(.0,.98,t)*toHand);
          float wing=sin(t*3.14159);
          float spin=bounty*(2.7*t+.47*wing)*(.55+position.y);
          mat2 twist=mat2(cos(spin),sin(spin),-sin(spin),cos(spin));
          p.xz+=twist*position.xz*wing*(.21+.49*position.y+.23*bounty);
          p.y+=mix(t*(.56+position.y)+(.41+.48*bounty)*wing,.25*(1.-t)+.8*wing,toHand);
          ink=bounty*smoothstep(.13,.87,position.y);
          vec4 q=viewMatrix*vec4(p,1.);
          gl_Position=projectionMatrix*q;
          light=wing*(.58+.42*position.y);
          gl_PointSize=clamp(uHeight*.084*light/max(.02,-q.z),1.,34.);
        }`,
      fragmentShader:`varying float light,ink;
        uniform vec3 tint;
        void main(){
          vec2 p=abs(2.*gl_PointCoord-1.);
          float r=length(p);
          float glint=exp(-18.*min(p.x,p.y))*(1.-smoothstep(.48,1.,r));
          vec3 dye=mix(vec3(1.74,.93,.21),2.25*tint,min(1.,ink));
          gl_FragColor=vec4(dye+.8*glint,light*(glint+exp(-6.*r*r)));
        }`,
    }))
    this.burst.renderOrder=9
    this.burst.layers.set(2)
    this.burst.visible=false
    this.burst.frustumCulled=false
    scene.add(this.burst,this.aim,this.pick)
  }

  scatter(at: Vector3, picking: boolean, kind?: number) {
    this.from.copy(at)
    this.age.value=0
    this.toward.value=Number(picking)
    const plant=kind===undefined ? null : species[kind]
    this.bounty.value=plant ? .7+.22*plant.tier : 0
    if (plant) this.tint.value.set(plant.tint)
    this.burst.geometry.setDrawRange(0,plant ? 60+12*plant.tier : 32)
  }

  reset() { this.age.value=1 }

  update(walk: Walk, field: Meadow, dt: number) {
    const {origin}=walk.world
    const t=walk.reduced ? 0 : walk.time
    this.aim.material.uniforms.uTime.value=this.pick.material.uniforms.uTime.value=t
    this.pick.visible=!!field.focus
    if (this.pick.visible) {
      this.pick.position.subVectors(field.closest,origin)
      this.pick.position.y+=.09
      this.pick.scale.setScalar(1.01+.16*species[field.focus!.kind].tier)
    }
    this.aim.visible=field.hasSpot
    if (this.aim.visible) {
      this.aim.position.subVectors(field.spot,origin).addScaledVector(field.normal,.066)
      this.aim.quaternion.setFromUnitVectors(upright,field.normal)
      this.aim.material.uniforms.uSeed.value=field.room ? 1 : -1
    }
    this.age.value+=dt*(this.toward.value ? 1.64 : 1.08)
    this.burst.visible=!walk.reduced && this.age.value<1
    if (this.burst.visible) this.burst.position.subVectors(this.from,origin)
  }
}
