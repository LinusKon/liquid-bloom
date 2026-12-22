import { MathUtils, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Scene } from 'three'
import type { Walk } from './walk'
import type { Animal } from './wildlife'

// A camera-facing jewel with a pointed crown. Its centre travels in world
// space: it can go behind petals and follows a moving recipient's muzzle.
export class Nectar {
  private readonly progress={value:0}
  private readonly flower=new Vector3()
  private readonly drop: Mesh
  private age=-1
  private animal?: Animal

  constructor(scene: Scene) {
    this.drop=new Mesh(new PlaneGeometry(1,1),new ShaderMaterial({
      uniforms:{age:this.progress},transparent:true,depthWrite:false,
      vertexShader:`varying vec2 p;
        void main() {
          p=2.*uv-1.;
          vec4 center=modelViewMatrix[3];
          center.xy+=position.xy*1.31;
          gl_Position=projectionMatrix*center;
        }`,
      fragmentShader:`varying vec2 p;
        uniform float age;
        void main() {
          float w=smoothstep(0.,.13,age)*(1.-smoothstep(.79,1.,age));
          vec2 q=p*vec2(3.37,2.42)/(.68+.32*w);
          q.y+=.094;
          q.x*=1.+.67*q.y+.32*q.y*q.y;
          float r=length(q);
          float aa=max(.012,fwidth(r));
          float skin=1.-smoothstep(.98-aa,1.+aa,r);
          vec3 n=normalize(vec3(q,sqrt(max(0.,1.-r*r))));
          float rim=pow(1.-n.z,2.);
          float fire=.5+.5*sin(5.*q.y+2.2*n.z+2.*q.x-5.*age);
          float fleck=pow(max(0.,dot(n,normalize(vec3(-.54,.64,.72)))),32.);
          float sun=pow(max(0.,dot(n,normalize(vec3(.47,-.66,.45)))),12.);
          vec3 amber=mix(vec3(1.2,.19,.012),vec3(2.1,.98,.074),fire);
          amber+=vec3(1.9,1.46,.52)*(rim+sun*.91)+vec3(4.,3.8,3.)*fleck;
          float halo=.59*exp(-3.3*max(0.,r-.95));
          float radius=length(p);
          vec2 ray=p/max(.001,radius);
          float petals=cos(6.*atan(ray.y,ray.x+.0001)+age*5.);
          float sparks=pow(max(0.,petals),15.)*exp(-155.*pow(abs(radius-.68+.08*cos(12.*age)),2.));
          gl_FragColor=vec4(mix(vec3(2.23,1.21,.19),amber,skin),w*max(skin,halo+sparks));
        }`,
    }))
    this.drop.frustumCulled=false
    this.drop.layers.set(2)
    this.drop.renderOrder=12
    this.drop.visible=false
    scene.add(this.drop)
  }

  collect(at: Vector3) {
    this.flower.copy(at)
    this.animal=undefined
    this.age=0
  }

  share(animal: Animal) {
    this.animal=animal
    this.age=0
  }

  reset() {
    this.animal=undefined
    this.age=-1
    this.drop.visible=false
  }

  update(w: Walk, dt: number) {
    if (this.age<0) return
    const {animal,drop}=this
    this.age+=dt/(animal ? .58 : 2.04)
    if (this.age>=1 || w.reduced) { this.reset(); return }
    const u=this.progress.value=this.age
    const p=drop.position
    drop.visible=true
    if (animal) {
      const {x,y,z,yaw,size,jump}=animal
      p.set(x+.31*size*Math.sin(yaw),y+.57*size+jump,z+.31*size*Math.cos(yaw))
      p.lerp(w.feet,1-MathUtils.smoothstep(u,0,.87))
      p.y+=.78*(1-u)+.64*Math.sin(Math.PI*u)
    } else {
      p.copy(this.flower).lerp(w.feet,MathUtils.smoothstep(u,.46,.98))
      // Curve clear of the points rising straight up from the last flower.
      const lift=Math.sin(Math.PI*u)
      p.x+=1.03*lift*Math.cos(w.controls.yaw)
      p.z+=1.03*lift*Math.sin(w.controls.yaw)
      p.y+=.72+1.29*lift
    }
    p.sub(w.world.origin)
  }
}
