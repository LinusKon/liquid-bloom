import { BufferAttribute, BufferGeometry, DoubleSide, ShaderMaterial, Vector3, Vector4 } from 'three'
import type { Mass } from './form'
import type { Breed } from './wells'
import type { World } from './world'
import pour from './glsl/pour.glsl?raw'
import fragment from './glsl/sleeper.frag.glsl?raw'

const { cos, max, min, PI, sin, sqrt }=Math
const TAU=2*PI
const LEAVES=14
export const STAIR=PI+.9 // the lowest one, from the first petal
const NECK=.42      // the bud rests this far above its roots
// Petals, how broad they are, and how long the threads between them.
const breeds: Record<Breed,{petals: number; broad: number; hairs: number; reach: number}>={
  tulip:{petals:6,broad:1,hairs:7,reach:1}, prism:{petals:3,broad:1.75,hairs:3,reach:1.5}, air:{petals:9,broad:.66,hairs:15,reach:2.1},
  echo:{petals:4,broad:1.04,hairs:4,reach:1.32}, glide:{petals:5,broad:1.16,hairs:5,reach:.79},
  chime:{petals:8,broad:.36,hairs:8,reach:1.54},
}
const smooth=(a: number, b: number, x: number) => {
  const t=max(0,min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}
const mix=(a: number, b: number, t: number) => a+(b-a)*t

export function sleeperMaterial(base: ShaderMaterial, lighting: string) {
  return new ShaderMaterial({
    uniforms:{...base.uniforms,uMost:{value:new Vector4()},uDrink:{value:new Vector3()}},
    side:DoubleSide, vertexShader:base.vertexShader, fragmentShader:lighting+pour+fragment,
  })
}

// One sheet of the plant: rows from its foot to its tip, points across it.
interface Sheet { first: number; rows: number; across: number; closed: boolean }

// A bloom that drinks. Fed at the roots it climbs and holds its cup high; fed
// from above it lies open like a dish. Every pose is a function of just two
// numbers, so the shape follows the paint in both directions.
export class Sleeper {
  readonly mass: Mass
  // Shares of the first four pigments; Opal is the rest. Shown by the one
  // material that all blooms have in common.
  readonly dye=new Vector4()
  readonly drink=new Vector3()
  // Metres of stalk, and 0 bud, .5 cup, 1 dish.
  rise=0
  open=0
  wake=0
  // Tip of a petal, as distance from the axis and height over the roots.
  readonly rim=[0,0]
  readonly girth=[0,0]
  private readonly sheets: Sheet[]=[]
  private readonly geometry=new BufferGeometry()
  private readonly x0: number
  private readonly z0: number
  private stale=true
  private foot=0
  private readonly form: typeof breeds[Breed]
  // Where the lowest leaf touches the ground.
  readonly stair: readonly [x: number, z: number]
  // Paint leaves over the middle of a petal.
  get sector() { return TAU/this.form.petals }

  get shares() {
    const {x,y,z,w}=this.dye
    return [x,y,z,w,1-x-y-z-w]
  }

  constructor(private readonly world: World, material: ShaderMaterial,
    readonly x: number, private y: number, readonly z: number, readonly yaw: number, breed: Breed) {
    const {petals,hairs}=this.form=breeds[breed]
    this.stair=[x+1.3*cos(yaw+STAIR),z+1.3*sin(yaw+STAIR)]
    this.x0=x-world.origin.x
    this.z0=z-world.origin.z
    const coords: number[]=[], ink: number[]=[], faces: number[]=[]
    const sheet=(rows: number, across: number, closed: boolean, tone: [number,number,number], motif=0) => {
      const first=coords.length/2
      this.sheets.push({first,rows,across,closed})
      for (let i=0;i<=rows;i++) for (let j=0;j<=across;j++) {
        coords.push(i/rows,j/across)
        ink.push(...tone,motif)
        if (!i || !j) continue
        const b=first+i*(across+1)+j, a=b-across-1
        faces.push(a-1,b-1,a,b-1,b,a)
      }
    }
    sheet(20,10,true,[2,.7,1])
    for (let k=0;k<LEAVES;k++) sheet(8,4,false,[1,k*1.9,.2])
    for (let k=0;k<petals;k++) {
      const id=k*2.4+.5
      if (breed==='echo') {
        sheet(14,16,false,[1,id,.3],1)
        if (k&1) for (let side=0;side<2;side++) sheet(8,6,false,[1,id,.3],1)
      } else if (breed==='glide') sheet(14,10,false,[1,id,.3],2)
      else if (breed==='chime') {
        sheet(8,4,false,[1,id,.3])
        sheet(8,12,true,[1,id,.3],3)
        sheet(7,5,true,[1,id,.4])
      } else sheet(14,petals<6 ? 14 : 8,false,[1,id,.3])
    }
    sheet(6,18,true,[3,.3,1])
    for (let k=0;k<hairs;k++) sheet(breed==='chime' ? 10 : 6,5,true,[-1,k*1.3,.4])
    const n=coords.length/2, g=this.geometry
    g.setAttribute('position',new BufferAttribute(new Float32Array(3*n),3))
    g.setAttribute('normal',new BufferAttribute(new Float32Array(3*n),3))
    g.setAttribute('uv',new BufferAttribute(Float32Array.from(coords),2))
    g.setAttribute('ink',new BufferAttribute(Float32Array.from(ink),4))
    g.setIndex(faces)
    this.pose()
    this.mass=world.raise(g,world.origin.x,world.origin.z,'bloom',material)
    this.mass.mesh.onBeforeRender=()=>{
      material.uniforms.uMost.value=this.dye
      material.uniforms.uDrink.value=this.drink
      material.uniformsNeedUpdate=true
    }
  }

  // Height of the pad inside the petals, where a landing is caught.
  get heart() { return this.y+NECK+.17+this.rise }

  // Height of the roots, and of the ground at the lowest leaf over them.
  seat(y: number, foot: number) {
    foot=max(-.1,min(1.2,foot))
    if (this.y===y && this.foot===foot) return
    this.y=y
    this.foot=foot
    this.stale=true
  }

  // The outline of a petal, walked from its foot: angle over the ground at
  // each step for the bud, the cup and the dish.
  private profile(u: number) {
    const bud=(20+72*smooth(0,.36,u)+52*smooth(.42,.98,u))*PI/180
    const cup=(9+50*smooth(.02,.5,u)+16*smooth(.6,1,u))*PI/180
    const dish=(2+13*smooth(.1,.6,u)+24*smooth(.72,1,u))*PI/180
    const {open}=this
    return open<.5 ? mix(bud,cup,smooth(0,.5,open)) : mix(cup,dish,smooth(.5,1,open))
  }

  // The stream always travels along the same five points in a vertical
  // plane. Keep a straight spine down each sector, even on a twisting sail.
  private crown(s: number, top: number, cup: number, wide: number,
    put: (k: number, x: number, y: number, z: number)=>void) {
    const {form,sheets,yaw}=this, {petals,broad}=form
    const orchid=form===breeds.echo, sail=form===breeds.glide
    const extent=orchid ? mix(1.04,2.06,cup)+1.14*wide : sail ? mix(1.21,2.52,cup)+.91*wide : mix(1.26,2.39,cup)+.91*wide
    const lift=orchid ? mix(1.59,.98,cup)-.56*wide : sail ? mix(1.2,.39,cup)-.26*wide : mix(1.63,1.26,cup)-.48*wide
    const base=top+.056, arch=orchid ? .06 : sail ? .12 : .24
    const height=(u: number)=>base+lift*u+arch*sin(PI*u)
    this.girth[0]=.16+.5*extent; this.girth[1]=height(.5)
    this.rim[0]=.16+extent; this.rim[1]=base+lift
    for (let k=0;k<petals;k++) {
      const {first,rows,across}=sheets[s++], heading=yaw+k*TAU/petals
      const lip=orchid && (k&1)
      for (let i=0;i<=rows;i++) {
        const u=i/rows, r=.16+extent*u, y=height(u), wave=sin(PI*u)
        const width=broad*(orchid ? (.27+.73*sin(2.43*u+.58))**.62 : sail ? (.012+1-u*u)**.66 : .94-.79*u+.13*wave)
        for (let j=0;j<=across;j++) {
          const v=2*j/across-1, f=v*v
          let a=heading, out=r, h=y
          if (orchid) {
            // Two butterfly wings, each with a high and a low lobe.
            // The lips between them turn down under a second split tongue.
            a+=v*width*(lip ? .62 : 1)
            const fan=u*u*(1-cos(PI*v))
            out+=fan*(lip ? .14 : .27)-extent*u*f*(lip ? .31 : .18)
            h+=u*(lip ? -.37*f : .51*f+.33*(k ? -v : v))+.105*fan*sin(3*PI*v)
          } else if (sail) {
            // A long billowing leech on one side, a short rolled hem on
            // the other. The furled sails unwind from the tip inwards.
            a+=width*(v<0 ? v : .23*v)-1.26*(1-cup)*(1-u)
            out-=extent*.19*u*f
            h+=width*u*(.79*f+.28*v+.17*sin(PI*v))
          } else {
            a+=width*v
            h+=.092*f*(.38+wave)
          }
          put(first+i*(across+1)+j,out*cos(a),h,out*sin(a))
        }
      }
      if (lip) {
        // The two tongues frame the spill, never a roof over it.
        for (let side=-1;side<=1;side+=2) {
          const {first,rows,across}=sheets[s++]
          for (let i=0;i<=rows;i++) {
            const u=i/rows, roll=sin(PI*u)
            for (let j=0;j<=across;j++) {
              const v=2*j/across-1, a=heading+side*(.35+.12*roll)+.19*v*(.48+.72*roll)
              const t=u*(.74-.21*v*v)
              const r=.16+extent*t, h=height(t)+.28*roll+.17*u*v*v+.04*u
              put(first+i*(across+1)+j,r*cos(a),h,r*sin(a))
            }
          }
        }
      } else if (form===breeds.chime) {
        // Tilt the hollow mouths outwards, with a drop below each lip.
        const c=cos(heading), d=sin(heading)
        const hinge=.75, r=.16+extent*hinge, h=height(hinge)
        const size=.66+.34*cup, length=size*(k&1 ? .86 : 1.04)
        const tilt=.36+.29*cup, down=cos(tilt), out=sin(tilt)
        for (let part=0;part<2;part++) {
          const {first,rows,across}=sheets[s++]
          for (let i=0;i<=rows;i++) {
            const u=i/rows, flare=u**4
            const w=size*(part ? .022+.087*smooth(.63,.86,u)*(1-smooth(.86,1,u))
              : .063+.175*sin(PI*u)**.6+.36*flare)
            for (let j=0;j<=across;j++) {
              const a=TAU*j/across, pleat=part ? 0 : cos(4*a)
              const drop=part ? length*1.27*u : length*(u+.072*flare*pleat)-.042
              const width=w*(1+.084*pleat), front=width*cos(a), side=width*sin(a)
              const rho=r+out*drop+down*front
              put(first+i*(across+1)+j,rho*c-side*d,h-down*drop+out*front,rho*d+side*c)
            }
          }
        }
      }
    }
    return s
  }

  private pose() {
    const g=this.geometry, position=g.getAttribute('position') as BufferAttribute, p=position.array
    const {rise,open,yaw,foot,sheets,x0,z0,y:y0,form:{petals,broad,hairs,reach}}=this
    const top=NECK+rise, tall=min(1,rise/3.2), lean=.2*tall, climb=smooth(0,1.2,rise)
    const spineX=(h: number) => lean*sin(h/max(.5,top)*PI)*cos(yaw+1.2)
    const spineZ=(h: number) => lean*sin(h/max(.5,top)*PI)*sin(yaw+1.2)
    const put=(k: number, x: number, y: number, z: number) => { p[3*k]=x0+x; p[3*k+1]=y0+y; p[3*k+2]=z0+z }
    let s=0
    {
      const {first,rows,across}=sheets[s++]
      for (let i=0;i<=rows;i++) {
        const u=i/rows, h=-.4+(top+.46)*u, flare=1-smooth(0,1.05,h+.4)
        const r=(.185+.075*tall)*(1-.22*u)+.42*flare*flare+.13*smooth(.86,1,u)
        for (let j=0;j<=across;j++) {
          const a=j/across*TAU, rib=1+.09*sin(4*a+5*u)
          put(first+i*(across+1)+j,spineX(h)+r*rib*cos(a),h,spineZ(h)+r*rib*sin(a))
        }
      }
    }
    // At rest the leaves are a rosette on the ground. A stalk takes them along
    // in a spiral around itself, each less than a stride above the last: one
    // can simply walk up.
    for (let k=0;k<LEAVES;k++) {
      const {first,rows,across}=sheets[s++]
      const flat=.1+.014*k, h=mix(flat,max(flat,foot+.02+k*(top-.22-foot)/(LEAVES-1)),climb)
      const angle=yaw+STAIR+k*.58, c=cos(angle), d=sin(angle)
      const length=mix(1.24,1.6,climb), width=mix(.34,.56,climb)
      for (let i=0;i<=rows;i++) {
        const u=i/rows, out=.1+length*u
        const arch=mix(.17*sin(u*2.6)-.07*u,.13*sin(u*2.2)-.05*u*u,climb)
        const w=width*max(.06,sin(PI*(.1+.86*u)))**.52
        for (let j=0;j<=across;j++) {
          const v=2*j/across-1
          put(first+i*(across+1)+j,spineX(h)+c*out-d*w*v,h+arch+.055*v*v,spineZ(h)+d*out+c*w*v)
        }
      }
    }
    const cup=open<.5 ? smooth(0,.5,open) : 1, wide=smooth(.5,1,open)
    const length=mix(mix(2.3,2.45,cup),3.55,wide), twist=.95*(1-cup)
    if (this.form===breeds.echo || this.form===breeds.glide || this.form===breeds.chime) {
      s=this.crown(s,top,cup,wide,put)
    } else for (let k=0;k<petals;k++) {
      const {first,rows,across}=sheets[s++]
      const heading=yaw+k*TAU/petals, lift=(petals&1 ? k%3*.03 : (k&1)*.045)
      let rho=.16+.1*cup, y=top-.03+lift
      for (let i=0;i<=rows;i++) {
        const u=i/rows
        if (i) {
          const a=this.profile(u-.5/rows)
          rho=max(.035,rho+cos(a)*length/rows)
          y+=sin(a)*length/rows
        }
        const span=PI/petals, blade=broad*mix(.76,1.2,wide)*sin(PI*(.13+.8*u))**.62
        const half=mix(1.34*span,min(1.42*span,blade/max(.2,rho)),cup)
        for (let j=0;j<=across;j++) {
          const v=2*j/across-1, a=heading+twist*u*u+v*half
          const ruffle=cup*u*u*(.05*sin(9*v+2.4*k)+.1*v*v*(1+wide))
          put(first+i*(across+1)+j,rho*cos(a),y+ruffle,rho*sin(a))
        }
        if (!k && i===rows>>1) { this.girth[0]=rho; this.girth[1]=y }
      }
      if (!k) { this.rim[0]=rho; this.rim[1]=y }
    }
    {
      const {first,rows,across}=sheets[s++], radius=mix(.17,.66,cup)+.27*wide
      for (let i=0;i<=rows;i++) {
        const u=i/rows, r=radius*u
        for (let j=0;j<=across;j++) {
          const a=j/across*TAU
          put(first+i*(across+1)+j,r*cos(a),top+.17-.1*u*u*u*cup,r*sin(a))
        }
      }
    }
    const catkin=this.form===breeds.chime
    for (let k=0;k<hairs;k++) {
      const {first,rows,across}=sheets[s++], a=yaw+(k+.5)*TAU/hairs, at=mix(.1,.74,cup)+.24*wide
      const tip=mix(.2,.62*reach,cup)*(catkin && (k&1) ? .76 : 1)
      for (let i=0;i<=rows;i++) {
        const u=i/rows, h=tip*u, r=at+.13*reach*reach*cup*u*u
        const girth=catkin ? cup*(.026+(.051+.043*(i&1))*smooth(.32,.53,u)*(1-smooth(.87,1,u))) :
          (.017+.036*smooth(.74,.93,u)*(1-smooth(.95,1.06,u)))*cup
        for (let j=0;j<=across;j++) {
          const b=j/across*TAU
          put(first+i*(across+1)+j,r*cos(a)+girth*cos(b),top+.1+h,r*sin(a)+girth*sin(b))
        }
      }
    }
    this.shade()
    position.needsUpdate=true
    g.computeBoundingBox()
    g.computeBoundingSphere()
    g.boundingSphere!.radius+=.8
  }

  // The sheets are regular grids: central differences give smooth normals
  // without walking the triangles, and a closed one meets itself at the seam.
  private shade() {
    const g=this.geometry, normal=g.getAttribute('normal') as BufferAttribute
    const p=g.getAttribute('position').array, n=normal.array
    for (const {first,rows,across,closed} of this.sheets) {
      const w=across+1
      for (let i=0;i<=rows;i++) for (let j=0;j<=across;j++) {
        const k=first+i*w+j
        const a=3*(i ? k-w : k), b=3*(i<rows ? k+w : k)
        const c=3*(j ? k-1 : closed ? k+across-1 : k), d=3*(j<across ? k+1 : closed ? k-across+1 : k)
        const ux=p[b]-p[a], uy=p[b+1]-p[a+1], uz=p[b+2]-p[a+2]
        const vx=p[d]-p[c], vy=p[d+1]-p[c+1], vz=p[d+2]-p[c+2]
        const x=vy*uz-vz*uy, y=vz*ux-vx*uz, z=vx*uy-vy*ux, l=sqrt(x*x+y*y+z*z)
        if (l>1e-9) { n[3*k]=x/l; n[3*k+1]=y/l; n[3*k+2]=z/l }
        else { n[3*k]=0; n[3*k+1]=1; n[3*k+2]=0 }
      }
    }
    normal.needsUpdate=true
  }

  // Follow a target pose. The mesh is rebuilt only while something moves.
  grow(dt: number, rise: number, open: number, awake: boolean, instant: boolean) {
    const height=this.rise, spread=this.open
    if (instant) {
      this.rise=rise; this.open=open; this.wake=Number(awake)
    } else {
      // Drink first, then unfold: the paint has to climb before it can push.
      this.wake=max(0,min(1,this.wake+dt*(awake ? .42 : -.3)))
      const ready=awake ? smooth(.16,.62,this.wake) : 1
      const step=(from: number, to: number, rate: number) => {
        const gap=to-from
        return from+max(-rate*dt,min(rate*dt,gap*(1-Math.exp(-3.1*dt))*1.6))*ready
      }
      this.rise=step(this.rise,rise,awake ? 1.9 : 1.2)
      this.open=step(this.open,open,awake ? .55 : .34)
      if (Math.abs(this.rise-rise)<.004) this.rise=rise
      if (Math.abs(this.open-open)<.002) this.open=open
    }
    this.drink.x=this.wake
    this.drink.y=this.open
    this.drink.z*=Math.exp(-2.6*dt)
    if (this.rise===height && this.open===spread && !this.stale) return
    this.stale=false
    this.pose()
    this.mass.airy=this.open>.3
    this.world.shore.changed(this.mass)
  }

  remove() { this.world.remove(this.mass) }
}
