import {
  Color, DataTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Frustum, InstancedBufferGeometry, InstancedInterleavedBuffer,
  InterleavedBufferAttribute, LinearFilter, Matrix4, Mesh, RGFormat, ShaderMaterial, Sphere, Vector3,
  type IUniform, type PerspectiveCamera, type Scene, type Vector4,
} from 'three'
import { bearsNectar, riverFlowers, species as catalog, type Flower, type Sap } from './collection'
import { Corolla } from './flower'
import { TAU, type Ink, type Point } from './sculpt'
import vertexShader from './glsl/flora.vert.glsl?raw'
import fragmentShader from './glsl/flora.frag.glsl?raw'

const { sin, cos, PI, pow, max, min, sqrt, exp, abs } = Math
const stem: Ink = [0,0,0,0]
// Ink: organ, phase, gilding (negative for the dark seed coat), species.
// Use the same curves at both distances; only the number of samples changes.
class Specimen extends Corolla {
  private readonly fine: boolean
  private readonly joints: number[]=[]
  private readonly hinges=new WeakMap<Ink,Ink>()
  private hub: Point=[0,0,0]
  private frond=0
  constructor(fine: boolean) { super(); this.fine=fine }

  // Petal hinges belong to individual flowers, not the root of the batch.
  // The return skin is sewn on later and must retain exactly the same hinge.
  override patch(rows: number, cols: number, ink: Ink, point: (u: number,v: number)=>Point, closed=false) {
    super.patch(rows,cols,ink,point,closed)
    const hinge=this.hinges.get(ink)
    const [x,y,z]=hinge ?? this.hub
    const frond=hinge ? hinge[3] : this.frond
    for (let k=0;k<(rows+1)*(cols+1);k++) this.joints.push(x,y,z,frond)
  }

  // Keep the outline and pigment at distance, omit the inner volume there.
  private blade(rows: number, cols: number, ink: Ink, point: (u: number,v: number)=>Point, pivot?: Point) {
    const thickness=ink[0]===1 ? .019 : min(.034,.009+.0025*cols)
    if (ink[0]===2) this.hinges.set(ink,[...(pivot ?? point(0,.5)),this.frond])
    this.lamina(rows,cols,ink,this.fine ? thickness : 0,point)
  }

  private drop([x,y,z]: Point, r: number, height: number, gold=1, sag=0, phase=x*17+y*4) {
    const big = r>.06
    this.patch(this.fine ? (big ? 6 : 3) : 2, this.fine ? (big ? 10 : 5) : (big ? 6 : 4),
      [4,phase,gold,0],(u,v)=>{
        const a=(u-.5)*PI, w=r*cos(a)*(1-sag*sin(a))
        return [x+w*cos(TAU*v),y+height*sin(a),z+w*sin(TAU*v)]
      },true)
  }

  private stalk(points: Point[], r=.032) {
    this.strand(points,[r*2,r,r*.71,r*.86],stem,this.fine ? 9 : 5,this.fine ? 6 : 3)
  }

  private leaves(species: number) {
    const tall = species===1 || species===4 || species===10 || species===12 || species===15 || species===16
    for (let i=0;i<6;i++) {
      const a=i*2.4+species, id=i*4.17+species
      const span=.41+.09*cos(id), h=(tall ? .43 : .27)+.11*sin(id)
      const width=tall ? .071 : .119
      const surface=(u: number,v: number): Point=>{
        const f=2*v-1, arch=sin(PI*u), angle=a+.41*u*sin(id)
        const w=width*(.037+arch*(1.24-.52*u)), side=w*f
        const d=.018+span*u*(.66+.34*u)
        const y=.012+h*u+(.17+.07*cos(id))*arch+w*(.43*f*f+.48*f*sin(id+u*3)
          +f**4*(.18*sin(8*u+id)-.21*u))
        return [d*cos(angle)-side*sin(angle),y,d*sin(angle)+side*cos(angle)]
      }
      this.blade(this.fine ? 6 : 3,this.fine ? 4 : 2,[1,id,0,0],surface)
      if (this.fine && i%3===0) {
        // Register the pearl at an actual vertex. Keep its attachment u
        // alongside its own latitude, so the whole bead rides the blade.
        const pin=i===0 ? 2/3 : .5
        const [x,y,z]=surface(pin,.5), r=i===0 ? .031 : .018
        this.patch(4,7,[4.25,id,pin,0],(u,v)=>{
          const a=PI*(u-.5), w=r*cos(a)
          return [x+w*cos(TAU*v),y+r*(.58+.89*sin(a)),z+w*sin(TAU*v)]
        },true)
      }
    }
  }

  // Broad crimped fans overlap like wet tissue. On the smaller heads the
  // narrow spoon petals sweep sideways around the raised pollen button.
  private disk([x,y,z]: Point, tilt: number, daisy: boolean) {
    const count=daisy ? 8 : 6, size=daisy ? .54 : 1
    this.hub=[x,y,z]
    const c=cos(tilt), s=sin(tilt)
    const at=(r: number,h: number,d: number): Point=>[x+size*r,y+size*(h*c-d*s),z+size*(d*c+h*s)]
    for (let i=0;i<count;i++) {
      const id=i*3.87+y*9
      this.blade(this.fine ? 5 : 3,daisy ? 2 : (this.fine ? 6 : 3),[2,id,0,0],(u,v)=>{
        const f=2*v-1, a=i*TAU/count+(daisy ? .41 : .13)*u
        const shape=daisy ? .07+pow(sin(PI*u),.57)*(.46+u) : .09+sin(u*2.15)
        const side=f*(daisy ? .113 : .245)*shape
        const scallop=daisy ? 0 : u*u*(.017*cos(8*f+id)-.081*f*f-.037*exp(-13*f*f))
        const d=.045+u*(.437+.025*sin(id))+scallop
        const h=u*((daisy ? .08 : .21)+.054*cos(id))+.04*sin(PI*u)
          +shape*(.041*f*f+.049*f*sin(id)+.017*u*sin(7*f+id))
        return at(d*cos(a)-side*sin(a),h,d*sin(a)+side*cos(a))
      })
    }
    this.drop(at(0,.054,0),.118*size,.095*size,daisy ? 1 : -1)
    if (!daisy) for (let i=0;i<8;i++) {
      const a=i*TAU/8
      this.drop(at(.108*cos(a),.091+.019*sin(i*4),.108*sin(a)),.032,.047)
    }
  }

  private poppy() {
    const head: Point=[.037,.767,-.022]
    this.stalk([[0,-.14,0],[-.064,.24,.051],[.026,.51,.033],head])
    this.disk(head,.34,false)
  }

  private bells() {
    const crown: Point=[.16,1.136,-.05]
    this.stalk([[0,-.14,0],[.04,.37,-.03],[-.07,.85,-.08],[.046,1.16,-.07],crown])
    for (let i=0;i<4;i++) {
      const a=.75+i*2.4, c=cos(a), s=sin(a), size=1.08-i*.083
      const [x,y,z]: Point=i===3 ? crown : [.27*c,.77+.148*i,.27*s]
      this.hub=[x,y,z]
      if (i<3) {
        const root: Point=i===0 ? [.025,.44,-.037] : [-.037,.47+.16*i,-.062]
        this.strand([root,[x*.7,y+.017,z*.64],[x,y,z]],[.022,.015,.026],stem,this.fine ? 5 : 3,this.fine ? 4 : 3)
      }
      this.patch(this.fine ? 6 : 4,this.fine ? 15 : 10,[3,i*2.7,0,0],(u,v)=>{
        const theta=v*TAU, lip=pow(u,5), pleat=cos(5*theta)
        const r=size*(.015+.089*sqrt(sin(u*PI*.94))+.097*lip)*(1+.062*pleat)
        const arch=.083*u*u*size
        return [x+arch*c+r*cos(theta),y-size*(.249*u+.038*pleat*lip),z+arch*s+r*sin(theta)]
      },true)
      this.drop([x+.029*c*size,y-.162*size,z+.029*s*size],.035*size,.176*size,1,.52)
    }
  }

  private daisies() {
    for (let i=0;i<3;i++) {
      const a=i*TAU/3+.36, x=.241*cos(a), z=.241*sin(a)
      const head: Point=[x,.612+.147*i,z]
      this.stalk([[0,-.12,0],[x*.22,.24,z*.43],[x*.98,head[1]-.21,z*.86],head],.023)
      this.disk(head,.32+.26*sin(a),true)
    }
  }

  // A fiddlehead: paired pennants along a leaning rachis, then a tight
  // inward coil. A second, younger plume turns out of the first one's plane.
  private fern() {
    for (let j=0;j<2;j++) {
      const size=j ? .69 : 1, c=cos(j*2.12), s=sin(j*2.12)
      const at=(x: number,y: number,z: number): Point=>[size*(c*x-s*z),size*y,size*(s*x+c*z)]
      const axis=(y: number)=>-.135*y+.04*sin(3.49*y)
      this.frond=j+1
      this.hub=at(axis(.9),.9,0)
      this.stalk([at(0,-.16,0),at(axis(.33),.33,0),at(axis(.65),.65,0),at(axis(.9),.9,0)],.034*size)
      const count=j ? 5 : 8
      for (let i=0;i<count;i++) for (let side=-1;side<=1;side+=2) {
        const t=i/count, h=.19+.69*t+.021*side
        const reach=(.28+.14*sin(PI*t)-.164*t)*(side>0 ? 1 : .87)
        this.blade(this.fine ? 4 : 2,2,[2,i*2.23+side,0,0],(u,v)=>{
          const f=2*v-1, arch=sin(PI*u)
          const a=.58*sin(5*t+j)+.26*u, w=(.003+.066*arch)*f
          const d=side*reach*(1.39*u-.43*u*u)
          return at(axis(h)+cos(a)*d,h+.204*u*u+.069*arch+.85*w,sin(a)*d+.57*w+.043*arch*f*f)
        })
      }
      const coil=(u: number,v: number): Point=>{
        const a=6.9*u, w=(.035-.021*u)*cos(v*TAU), d=.177-.135*u+w
        return at(axis(.9)+.177-d*cos(a),.9+d*sin(a),(.035-.021*u)*sin(v*TAU))
      }
      this.patch(this.fine ? 21 : 11,this.fine ? 6 : 3,[3,j,.46,0],coil,true)
      this.drop(coil(1,.25),.042*size,.045*size)
    }
    this.frond=0
  }

  private lily() {
    const cup: Point=[.058,.651,.031]
    this.hub=cup
    this.stalk([[0,-.13,0],[-.043,.29,.013],[.034,.49,.061],cup])
    for (let i=0;i<6;i++) {
      const id=i*TAU/6
      this.blade(this.fine ? 9 : 5,this.fine ? 4 : 2,[2,i*5.1,0,0],(u,v)=>{
        const f=2*v-1, shape=sin(PI*u), a=id+.23*sin(4*u)+.14*f*shape
        const d=.024+.221*(1-cos(3.98*u)), w=f*(.012+.118*shape)
        const h=(.31+.057*cos(3*id))*sin(3.66*u)+.099*u+.055*shape*f*f+.03*f*sin(7*u+id)
        return [cup[0]+d*cos(a)-w*sin(a),cup[1]+h,cup[2]+d*sin(a)+w*cos(a)]
      })
      const tip: Point=[cup[0]+.176*cos(id),1.106+.065*sin(id*2),cup[2]+.176*sin(id)]
      this.strand([cup,[cup[0]+.041*cos(id),.983,cup[2]+.041*sin(id)],tip],[.02,.01],
        [4,id,.72,0],this.fine ? 4 : 2,3)
      this.drop(tip,.035,.051,-.85)
    }
    this.drop([cup[0],.685,cup[2]],.086,.081)
  }

  private orchid() {
    const heart: Point=[0,1.063,.032]
    this.hub=heart
    this.stalk([[0,-.16,0],[.086,.35,.036],[-.108,.74,-.106],heart],.042)
    for (let i=0;i<6;i++) {
      const wing=i===3 || i===4, lip=i===5
      const angle=wing ? (i===3 ? .36 : PI-.36) : lip ? -PI*.5 : PI*.5+i*TAU/3
      const c=cos(angle), s=sin(angle)
      this.blade(this.fine ? 8 : 5,this.fine ? 6 : 4,[2,i*4.27,lip ? .91 : 0,0],(u,v)=>{
        const f=2*v-1, fan=pow(sin(PI*u),wing ? .54 : .84)
        const w=f*(.018+(wing ? .246 : lip ? .153 : .112)*fan*(.61+.83*u))
        const d=(lip ? .303 : .562)*u+.034*fan*sin(7*f+i*3)*u
        const arch=(wing ? .153 : lip ? .423 : -.034)*u+.122*fan*f*f+.049*sin(5*u+i)*fan
        const up=d*s+w*c
        return [d*c-w*s,heart[1]+.858*up+.514*arch,heart[2]-.514*up+.858*arch]
      })
    }
    this.drop([0,1.095,.154],.104,.14,1,.23)
    for (const side of [-1,1]) {
      const tip: Point=[side*.493,.684,.256]
      this.strand([heart,[side*.292,1.01,.251],[side*.547,.861,.213],tip],[.024,.013,.008],
        [4,side,1,0],this.fine ? 8 : 4,4)
      this.drop(tip,.046,.097,1,.44)
    }
  }

  // Butter-yellow shells close around a deep pool of nectar. A second,
  // younger cup opens in the opposite direction on its own bowed stem.
  private honeycup() {
    for (const side of [-1,1]) {
      const x=side*.191, y=side>0 ? .73 : .49, z=-side*.118, size=side>0 ? 1 : .79
      this.hub=[x,y,z]
      this.stalk([[0,-.11,0],[x*.22,.19,z*.55],[x,y-.22,z*.73],[x,y,z]],.026)
      for (let i=0;i<5;i++) {
        this.blade(this.fine ? 6 : 3,this.fine ? 4 : 2,[2,i*2.6+side,0,0],(u,v)=>{
          const f=2*v-1, arc=sin(u*PI), a=i*TAU/5+.14*u
          const r=size*(.029+.23*sin(2.06*u)-.057*f*f*arc)
          const w=size*f*(.029+.164*pow(arc,.61))
          const dx=r*cos(a)-w*sin(a)
          return [x+dx,y+size*(.31*u*u+.055*arc)-side*.32*dx,z+r*sin(a)+w*cos(a)]
        })
      }
      this.drop([x,y+.061*size,z],.103*size,.097*size)
      if (this.fine) for (let i=0;i<6;i++) {
        const a=i*TAU/6
        this.drop([x+.093*size*cos(a),y+.126*size,z+.093*size*sin(a)],.026,.037)
      }
    }
  }

  private plumcap() {
    for (let i=0;i<3;i++) {
      const a=i*2.4, size=1-.23*i
      const x=cos(a)*(i ? .305 : .088), z=sin(a)*.32, y=.574*size
      this.hub=[x,y,z]
      this.strand([[0,-.11,0],[x*.83,y*.43,z*.75],[x,y,z]],[.103*size,.069*size,.058*size],
        stem,this.fine ? 6 : 3,this.fine ? 7 : 4)
      // Turn the cap under itself; the gills are the return of the same
      // fluted skin, not a floating disc below the rim.
      this.patch(this.fine ? 9 : 5,this.fine ? 20 : 10,[3,i*2.33,0,0],(u,v)=>{
        const t=v*TAU, bend=u*PI*.65, skirt=max(0,(u-.8)*5)
        const r=size*.36*sin(bend)*(1-.9*skirt)*(1+.039*cos(5*t+i))
        return [x+r*cos(t),y+size*(.084+.287*cos(bend)+.045*skirt)+r*(.13*sin(t+i)+.046*cos(5*t)),z+r*sin(t)]
      },true)
    }
  }

  // Nested rows of thick, folded glass spears. The successive rows trade
  // reach for height, leaving room for a single trapped bead of sap.
  private rosette() {
    this.strand([[0,-.12,0],[0,.28,0],[0,.65,0]],[.079,.06,.021],stem,3,this.fine ? 6 : 4)
    for (let row=0;row<3;row++) for (let i=0;i<7-row;i++) {
      const angle=i*TAU/(7-row)+row*2.4
      this.blade(this.fine ? 6 : 3,this.fine ? 4 : 2,[2,angle+row*3,0,0],(u,v)=>{
        const f=2*v-1, arc=sin(u*PI), a=angle+.31*u
        const w=f*(.013+(.142-.026*row)*pow(arc,.72))
        const d=.012+(.503-.18*row)*u+.074*arc
        const h=.073+.095*row+(.22+.144*row+.068*cos(4*angle))*u*u+.103*arc+.086*f*f*arc
        return [d*cos(a)-w*sin(a),h,d*sin(a)+w*cos(a)]
      })
    }
    this.hub=[0,.65,0]
    this.drop([0,.658,0],.082,.118,1,.32)
  }

  // A lantern opens at the bottom. Five raised seams turn along the
  // inflated pod, with a honey droplet suspended in the opening.
  private foxfire() {
    const arch: Point=[0,1.19,0]
    this.stalk([[0,-.14,0],[-.08,.32,.035],[.018,.82,-.02],arch])
    for (let i=0;i<3;i++) {
      const a=i*2.4+.48, x=.317*cos(a), z=.317*sin(a), y=1.26-.191*i, size=1-.115*i
      this.hub=[x,y,z]
      const root: Point=i===0 ? arch : i===1 ? [.018,.82,-.02] : [-.024,.602,.016]
      this.strand([root,[x*.7,y+.087,z*.7],[x,y,z]],[.03,.018,.029],stem,this.fine ? 6 : 3,4)
      this.patch(this.fine ? 8 : 4,this.fine ? 20 : 10,[3,i*2.8,0,0],(u,v)=>{
        const t=v*TAU+.47*u
        const r=size*(.019+.185*pow(sin(PI*u),.68)*(1.19-.49*u))*(1+.15*cos(5*TAU*v))
        return [x+r*cos(t),y-size*.438*u,z+r*sin(t)]
      },true)
      this.drop([x,y-size*.455,z],.042*size,.097*size,1,.42)
    }
  }

  private plume() {
    this.stalk([[0,-.15,0],[0,.41,0],[.041,.92,-.011],[.143,1.26,-.031]])
    for (let i=0;i<24;i++) {
      const t=i/24, turn=i*2.4, size=1-.67*t*t
      this.blade(this.fine ? 5 : 3,this.fine ? 4 : 2,[2,i*2.1,0,0],(u,v)=>{
        const f=2*v-1, arc=sin(PI*u), a=turn+.41*u
        const w=(.008+.124*pow(arc,.58))*f*size
        const d=size*(.013+.209*u+.086*arc)
        return [.137*t*t+d*cos(a)-w*sin(a),.391+.815*t+size*(.196*u+.046*arc*f*f),-.031*t+d*sin(a)+w*cos(a)]
      })
    }
    this.hub=[.143,1.26,-.031]
    this.drop([.143,1.26,-.031],.042,.074)
  }

  private heartvine() {
    for (const side of [-1,1]) {
      const s=side>0 ? 1 : .81
      const at=(t: number): Point=>[s*side*(t*.86-.2),s*(1.21-.33*(t-.47)**2),s*side*(.161*sin(t*4)-.035)]
      this.strand([[0,-.12,0],[-side*.16,.51*s,0],at(0),at(.19),at(.58),at(.97)],
        [.053,.029,.021,.017],stem,this.fine ? 17 : 10,this.fine ? 6 : 3)
      for (let i=0;i<3;i++) {
        const [x,h,z]=at(.19+i*.39), y=h-s*(.063+.065*i)
        this.hub=[x,y,z]
        this.strand([[x,h+.014,z],[x,y,z]],[.018,.011],stem,2,3)
        this.patch(this.fine ? 8 : 5,this.fine ? 12 : 8,[3,side+i*3.2,0,0],(u,v)=>{
          const t=v*TAU, lobe=cos(t), arc=sin(PI*u)
          const r=.153*s*pow(arc,.58)*(1.51-1.16*u)
          return [x+r*lobe,y+s*(.093*lobe*lobe*arc-.336*u),z+.58*r*sin(t)]
        },true)
        this.drop([x,y-.343*s,z],.031*s,.063*s,1,.4)
      }
    }
  }

  private moonsail() {
    const seat: Point=[0,.501,0]
    this.hub=seat
    this.stalk([[0,-.134,0],[.062,.21,.026],seat],.044)
    // A rolled funnel, open on one side. One corner is pulled into a
    // high recurved prow and the other folds down around the pollen wick.
    this.blade(this.fine ? 11 : 6,this.fine ? 22 : 11,[2,.76,0,0],(u,v)=>{
      const f=2*v-1, t=3.73*f-.73*u+.68, peak=.5+.5*cos(t-.38)
      const r=.062+.145*sin(PI*u*.81)+u*u*(.26+.057*f)
      const h=.51*u+(.61*peak-.255)*u*u+.084*f*u
      return [r*sin(t)+.13*u*u,h+seat[1],-r*cos(t)+.21*u*u]
    })
    this.strand([seat,[0,.808,.014],[.031,1.043,.105]],[.068,.078,.024],
      [4,1,.92,0],this.fine ? 8 : 4,this.fine ? 9 : 5)
    this.drop([.031,1.043,.105],.029,.037)
  }

  private firewheel() {
    const head: Point=[0,.941,0]
    this.hub=head
    this.stalk([[0,-.15,0],[.104,.24,.013],[-.063,.67,-.072],head],.04)
    for (let i=0;i<14;i++) {
      const a=i*TAU/14
      this.blade(this.fine ? 8 : 5,this.fine ? 4 : 2,[2,i*1.93,0,0],(u,v)=>{
        const f=2*v-1, wave=sin(u*PI), t=a+1.24*u*u
        const r=.106+(.477+.035*cos(i*4))*u-.057*f*wave
        const w=f*(.02+.085*wave)
        const h=.102*wave+.042*f*wave+.09*u*sin(7*u+i*3)
        const up=r*sin(t)+w*cos(t)
        return [r*cos(t)-w*sin(t),head[1]+.741*up+.671*h,-.671*up+.741*h]
      })
      this.drop([.134*cos(a),head[1]+.099*sin(a)+.04,.051-.09*sin(a)],.033,.036)
    }
    this.drop(head,.164,.151,-.94)
  }

  private moth() {
    const heart: Point=[0,.911,0]
    this.hub=heart
    this.stalk([[0,-.14,0],[.033,.261,-.028],[-.086,.66,-.061],heart])
    for (const side of [-1,1]) {
      for (let j=0;j<2;j++) {
        this.blade(this.fine ? 10 : 6,this.fine ? 8 : 4,[2,j*3.1+side,0,0],(u,v)=>{
          const f=2*v-1, wave=sin(u*PI), wing=pow(wave,.62), tail=j ? .24*pow(u,6) : 0
          const w=f*(.014+(j ? .216 : .272)*wing)
          const d=u*(j ? .47 : .655)+.034*sin(f*10+3*u)*wing
          const h=(j ? -.294 : .493)*u+.79*w-tail
          const cup=.27*wave+.144*wing*f*f+.088*f*wave
          return [side*(d+(j ? .55 : -.54)*w),heart[1]+.94*h+.34*cup,.94*cup-.34*h]
        })
      }
      const tip: Point=[.244*side,1.49,.319]
      this.strand([heart,[.053*side,1.182,.103],[.184*side,1.364,.319],tip],
        [.029,.013,.018],[4,side,.71,0],this.fine ? 8 : 4,4)
      this.drop(tip,.049,.064)
    }
    this.drop([0,.941,.048],.078,.212,.72,.51)
  }

  private cloudHarp() {
    const fork: Point=[0,.394,0]
    this.stalk([[0,-.14,0],[.046,.18,.031],fork],.055)
    // The arch sweeps forward as well as up: the suspended strings make
    // a scalloped curtain in profile, rather than collapsing to a line.
    const arch=(t: number): Point=>[.51*t,1.262+.275*t*t,.22*(1-t*t)-.26*t]
    for (const side of [-1,1]) {
      const tip=arch(side)
      this.hub=tip
      this.strand([fork,[.38*side,.63,-.17*side],[.548*side,1.031,-.254*side],tip],
        [.075,.105,.053,.031],[3,side,0,0],this.fine ? 12 : 6,this.fine ? 8 : 4)
      this.drop(tip,.057,.113,1,.39)
      for (let j=0;j<3;j++) {
        this.blade(this.fine ? 6 : 3,this.fine ? 4 : 2,[2,j+.19*side,0,0],(u,v)=>{
          const f=2*v-1, curve=sin(u*PI), w=.109*f*curve
          return [side*(.472+.041*j+(.25-.046*j)*curve+w),.805+.175*j+.45*u,-.237*side+.062*curve+.124*u-.63*w]
        })
      }
    }
    this.strand([arch(-1),arch(-.5),arch(0),arch(.5),arch(1)],[.034,.05,.034],
      [3,.93,.33,0],this.fine ? 14 : 8,this.fine ? 6 : 4)
    for (let i=-3;i<=3;i++) {
      const [x,y,z]=arch(i*.238)
      this.hub=[x,y,z]
      const end: Point=[x,.574+.078*(i+3)+.034*cos(i*2),z]
      this.strand([[x,y,z],end],[.022,.009,.025],[4,i,.84,0],2,4)
      this.drop(end,.047,.093,1,.48)
    }
  }

  // Three pleated standards and three recurved falls. The front fall carries
  // the beard right out towards the player, below the glass fan.
  private prismIris() {
    const heart: Point=[0,.844,0]
    this.hub=heart
    this.stalk([[0,-.14,0],[-.057,.29,.063],[.052,.56,.04],heart],.038)
    for (let i=-1;i<=1;i++) {
      const a=i*.94, c=cos(a), s=sin(a)
      this.blade(this.fine ? 8 : 4,this.fine ? 12 : 6,[2,i,0,0],(u,v)=>{
        const f=2*v-1, fan=pow(sin(2.22*u),.86), pleat=cos(f*3*PI)
        const d=(.677-.074*i*i)*u+u*u*(.049*pleat-.145*f*f)
        const w=f*(.014+.225*fan)
        return [s*d+c*w,heart[1]+c*d-s*w,-.213*u+.108*i*i*u+fan*(.089*f*f+.052*pleat)]
      })
      this.blade(this.fine ? 9 : 5,this.fine ? 6 : 4,[2,4+i,0,0],(u,v)=>{
        const f=2*v-1, t=PI*.5+i*TAU/3, arc=sin(u*PI)
        const r=.024+.523*sin(1.94*u), w=f*(.012+.173*arc*(.54+1.25*u))
        const y=.197*sin(u*PI)-.223*u*u+arc*(.066*f*f+.024*cos(9*f+3*u))
        return [r*cos(t)-w*sin(t),heart[1]+y,r*sin(t)+w*cos(t)]
      })
      const tip: Point=[.117*i,1.082-.058*i*i,.089]
      this.strand([heart,[i*.06,1.035,.008],tip],[.026,.012],[4,i,.85,0],this.fine ? 5 : 2,4)
      this.drop(tip,.039,.059)
    }
  }

  // A pendulous, split silk husk. The filament below the hook finishes in
  // a knot; the tassels grow out of that knot, not out of the moving hem.
  private silkLantern() {
    const cap: Point=[.149,1.406,.064], knot: Point=[cap[0],.887,cap[2]]
    this.hub=cap
    this.strand([[0,-.13,0],[-.224,.41,-.101],[-.33,1.102,-.059],[-.18,1.483,.017],cap],
      [.072,.031,.026,.022,.041],stem,this.fine ? 18 : 10,this.fine ? 6 : 4)
    for (let i=0;i<8;i++) {
      this.patch(this.fine ? 9 : 5,this.fine ? 6 : 3,[3,i,0,0],(u,v)=>{
        const f=2*v-1, a=i*TAU/8+f*(.44+.14*u)+.54*u, petal=sin(PI*u)
        const r=.024+.29*pow(petal,.71)*(1.24-.52*u)+.149*u**5-.057*petal*f*f
        return [cap[0]+r*cos(a),cap[1]-.549*u+.094*f*f*u*u,cap[2]+r*sin(a)]
      })
    }
    this.drop([cap[0],1.132,cap[2]],.156,.289,.93,.19)
    this.drop(knot,.072,.087)
    for (let i=0;i<5;i++) {
      const a=i*TAU/5
      this.blade(this.fine ? 9 : 5,this.fine ? 4 : 2,[2,i,i%2 ? .64 : 0,0],(u,v)=>{
        const angle=a+.77*sin(4*u+a), r=.147*u+.045*sin(6*u+a)*u
        const w=(2*v-1)*(.008+(.052+.033*u)*sin(2.9*u))
        return [knot[0]+r*cos(angle)-w*sin(angle),knot[1]-(.446+.113*cos(2*a))*u+.45*w,
          knot[2]+r*sin(angle)+w*cos(angle)]
      })
    }
  }

  // Staggered whorls of living trumpets. Turn each rim back down the bore,
  // so the gilt lip has a genuine dark well even from almost overhead.
  private coralCrown() {
    const base: Point=[0,.571,0]
    this.hub=base
    this.stalk([[0,-.12,0],[.076,.204,.071],[-.046,.374,.066],base],.054)
    for (let i=0;i<10;i++) {
      const inner=i>=7, a=inner ? (i-7)*TAU/3+.36 : i*TAU/7
      const span=inner ? .173 : .453, height=(inner ? .847 : .502)+.091*cos(i*4)
      const throat=(t: number,w: number,d: number): Point=>{
        const turn=a+.37*sin(3.68*t)
        const r=span*(1.59*t-.59*t*t)+d
        return [r*cos(turn)-w*sin(turn),base[1]+height*t-(inner ? .14 : .53)*d,r*sin(turn)+w*cos(turn)]
      }
      this.patch(this.fine ? 10 : 5,this.fine ? 12 : 6,[3,i,0,0],(u,v)=>{
        const inside=max(0,5*u-4), t=u*1.25-inside*(1+.17*inside)
        const r=(.037+.023*sin(PI*t)+.092*t**5-.026*inside)*(1+.086*cos(3*TAU*v))
        return throat(t,r*sin(TAU*v),r*cos(TAU*v))
      },true)
      if (this.fine || inner) {
        const bud=throat(1.138,0,0)
        this.strand([throat(.81,0,0),throat(1,.026,0),bud],[.013,.008],[4,i,1,0],this.fine ? 4 : 2,3)
        this.drop(bud,.036,.044,1,0,i)
      }
    }
  }

  // Separate faces, not a smoothed cone. Long outer points alternate with
  // hooked prisms that lean *back in* to frame a floating cut seed.
  private starGeode() {
    const heart: Point=[0,.762,0]
    this.hub=heart
    this.stalk([[0,-.12,0],[.07,.238,-.061],[-.096,.545,-.027],heart],.051)
    for (let i=0;i<=14;i++) {
      const core=i===14, hook=i%2===0, a=i*TAU/14, c=cos(a), s=sin(a)
      const facets=core ? 6 : 4
      for (let j=0;j<facets;j++) {
        this.patch(this.fine || hook ? 3 : 2,1,[3,i,0,0],(u,v)=>{
          const t=TAU*(j+v)/facets, belly=sin(PI*u)
          const width=.004+belly*(core ? .177 : hook ? .146 : .111)
          const h=core ? .071+.483*u : hook ? (.585+.077*cos(3*a))*u : .312*u
          const r=core ? 0 : hook ? .231*u+.317*belly : .626*u
          const w=width*sin(t), d=r+width*cos(t), z=d*s+w*c
          return [d*c-w*s,heart[1]+.84*h-.543*z,.543*h+.84*z]
        })
      }
    }
    if (this.fine) for (let i=0;i<7;i++) {
      const a=(i+.5)*TAU/7, z=.166*sin(a)
      this.drop([.166*cos(a),heart[1]+.216-.543*z,.14+.84*z],.025,.034)
    }
  }

  // Two opposing seed petals describe a ring. Each narrows into a forked
  // white streamer; the shorter inner fins clasp the pollen at the centre.
  private cloudKoi() {
    const heart: Point=[0,.941,0]
    this.hub=heart
    this.stalk([[0,-.14,0],[-.124,.321,.054],[.071,.686,-.048],heart],.036)
    this.drop(heart,.117,.125)
    for (const side of [-1,1]) {
      const at=(x: number,y: number,z: number): Point=>[side*x,heart[1]+side*.844*y+.536*z,.844*z-side*.536*y]
      const fish=(u: number,w: number,d: number): Point=>{
        const a=.149+2.24*u, r=.323+w
        return at(r*cos(a),r*sin(a),.064*sin(PI*u)+d)
      }
      this.patch(this.fine ? 14 : 7,this.fine ? 12 : 6,[3,side,0,0],(u,v)=>{
        const r=.002+.027*u+.157*pow(sin(PI*u),.61)*(1.67-1.46*u)
        return fish(u,r*cos(TAU*v),.77*r*sin(TAU*v))
      },true)
      for (const fork of [-1,1]) {
        this.blade(this.fine ? 12 : 6,this.fine ? 4 : 2,[2,side*(fork<0 ? 2 : 3),0,0],(u,v)=>{
          const f=2*v-1, arch=sin(PI*u), w=f*(.005+.094*arch)
          const x=.323*cos(2.389)-(.447+.072*fork)*sin(2.07*u)+w*sin(3.4*u)
          const y=.323*sin(2.389)+.12*sin(4.73*u)+.221*u*fork+w*cos(3.4*u)
          return at(x,y,.09*arch+.091*u*sin(5*u+fork)+.054*f*f*arch)
        },heart)
      }
      this.blade(this.fine ? 6 : 3,this.fine ? 4 : 2,[2,side,.48,0],(u,v)=>{
        const w=(2*v-1)*(.012+.077*sin(PI*u))
        return fish(.31+.38*u,-.078-.207*u,.091*sin(PI*u)+w)
      },heart)
    }
  }

  // A log spiral gives every chamber a common wall with its predecessor.
  // Carry the chamber number in ink.y so the moving seam is shared too.
  private sunNautilus() {
    const heart: Point=[-.073,.997,0]
    this.hub=heart
    this.stalk([[0,-.132,0],[-.135,.318,.092],[-.188,.72,-.035],heart],.045)
    const shell=(step: number,w: number,d: number): Point=>{
      const t=step*TAU/9, a=-.406-t, r=.054*exp(.173*t)
      const up=r*(1+w)*sin(a)
      return [heart[0]+r*(1+w)*cos(a),heart[1]+.88*up+.475*r*d,-.475*up+.88*r*d]
    }
    for (let i=0;i<18;i++) {
      this.patch(this.fine ? 5 : 2,this.fine ? 12 : 6,[3,i,0,0],(u,v)=>{
        const t=TAU*v, r=.483+.079*sin(PI*u)
        return shell(i+u,r*cos(t),.86*r*sin(t))
      },true)
    }
    this.patch(this.fine ? 5 : 3,this.fine ? 12 : 6,[3,18,0,0],(u,v)=>{
      const t=TAU*v, r=.483*(1-u*u)
      return shell(18+.15*sin(PI*u)-.36*u*u,r*cos(t),.86*r*sin(t))
    },true)
    this.drop(heart,.054,.052,1,0,0)
    for (let i=-1;i<=1;i++) {
      const tip: Point=[.369+i*.133,.46+.076*i*i,.248-.087*i]
      this.strand([shell(17.56,0,0),shell(18.29,.21*i,.091),tip],
        [.021,.013,.009],[4,18,.82,0],this.fine ? 7 : 3,4)
      this.drop(tip,.038,.063,1,0,18)
    }
  }

  // Each rib of the parasol ends in a hanging thread of honey. Its first
  // sample is the actual tip vertex, shared even on the low-detail canopy.
  private rainParasol() {
    const hub: Point=[.029,1.321,.015]
    this.hub=hub
    this.stalk([[0,-.14,0],[-.06,.38,.093],[.08,.839,-.021],hub],.039)
    for (let i=0;i<7;i++) {
      const a=i*TAU/7, reach=.598+.033*cos(4*i)
      const canopy=(u: number,v: number): Point=>{
        const f=2*v-1, arc=sin(PI*u), corner=u*u*f*f
        const t=a+.243*arc+f*(.473-.145*u**4)
        const r=.018+reach*sin(1.74*u)-.113*corner
        const h=.152*arc-.237*u*u+.134*corner-.059*f*f*arc+.037*arc*cos(2*PI*f)
        return [hub[0]+r*cos(t),hub[1]+h,hub[2]+r*sin(t)]
      }
      this.blade(this.fine ? 8 : 4,this.fine ? 6 : 4,[2,i,0,0],canopy,hub)
      const pin=canopy(1,.5), [x,y,z]=pin
      const length=.324+.139*sin(4.12*i), end: Point=[x-.053*sin(a),y-length,z+.053*cos(a)]
      this.strand([pin,[x+.036*cos(a),y-.41*length,z+.036*sin(a)],end],
        [.024,.009,.014],[4,i,.74,0],this.fine ? 5 : 3,4)
      this.drop(end,.053,.104,1,.55,i)
    }
    this.drop([hub[0],hub[1]+.079,hub[2]],.103,.159,1,.54,7)
  }

  // Two valves share a hinge behind the pearl. The fan is concave across
  // its ribs as well as along them, with a rolled, scalloped outer lip.
  private pearlCradle() {
    const hinge: Point=[0,.721,-.197]
    this.hub=hinge
    this.stalk([[0,-.13,0],[.092,.242,-.041],[-.069,.48,-.161],hinge],.061)
    for (const side of [-1,1]) {
      const tilt=side>0 ? 1.396 : -.034, c=cos(tilt), s=sin(tilt)
      this.blade(this.fine ? 8 : 5,this.fine ? 32 : 16,[2,side,0,0],(u,v)=>{
        const f=2*v-1, t=f*(1.19+.098*u), rib=cos(8*PI*f)
        const r=.031+u*((side>0 ? .835 : .749)-.243*f*f)+.041*rib*u**4
        const d=r*cos(t), belly=sin(PI*u)
        const h=side*(.192*belly-.149*u*f*f+.037*rib*u-.047*u**5)
        return [r*sin(t),hinge[1]+s*d+c*h,hinge[2]+c*d-s*h]
      },hinge)
    }
    this.patch(this.fine ? 10 : 6,this.fine ? 16 : 8,[3,0,0,0],(u,v)=>{
      const a=(u-.5)*PI, r=.217*cos(a)
      return [.052+r*cos(TAU*v),.797+.216*sin(a),.159+r*sin(TAU*v)]
    },true)
    for (let i=0;i<5;i++) {
      const a=2.68+.69*i, r=.041+.022*sin(i*2.4)
      this.drop([.24*cos(a),.688+.016*cos(a),.094+.193*sin(a)],r,r,1,0,0)
    }
  }

  // Open seams between the lifted, twisting tongues reveal the hot seed
  // inside. Shorter sepals turn back out into a second, low star.
  private phoenixBud() {
    const cup: Point=[0,.556,0]
    this.hub=cup
    this.stalk([[0,-.135,0],[-.071,.23,-.051],cup],.048)
    this.patch(this.fine ? 10 : 5,this.fine ? 16 : 8,[3,0,0,0],(u,v)=>{
      const t=v*TAU+u, r=.188*pow(sin(PI*u),.68)*(1.35-.71*u)*(1+.092*cos(4*TAU*v))
      return [r*cos(t)+.056*u*u,cup[1]+.736*u,r*sin(t)]
    },true)
    for (let i=0;i<10;i++) {
      const outer=i>=5, a=i*TAU/5+(outer ? .62 : 0)
      this.blade(this.fine ? 10 : 5,this.fine ? 4 : 2,[2,i,0,0],(u,v)=>{
        const f=2*v-1, wave=sin(PI*u), roll=wave*f*f
        const r=outer ? .021+.55*sin(2.21*u) : .027+.357*wave+.173*u**4
        const t=a+(outer ? -.51*u : 1.59*u+.329*wave)+f*(outer ? .29 : .39)*pow(wave,.61)
        const d=r-.068*roll+.044*f*wave
        const h=outer ? .268*wave-.117*u*u+.107*roll : (.963+.147*cos(5.1*i))*u+.098*wave*f
        return [d*cos(t)+(outer ? 0 : .169*u**3),cup[1]+h,d*sin(t)]
      },cup)
    }
  }

  private echoOrchid(head: Point) {
    for (let i=0;i<4;i++) {
      const lip=i&1, a=i*PI/2
      this.blade(this.fine ? 9 : 5,this.fine ? 12 : 6,[2,i,0,0],(u,v)=>{
        const f=2*v-1, fan=u*u*(1-cos(PI*f)), flank=f*f
        const t=a+f*(lip ? .61 : 1.04)*(.27+.73*sin(2.43*u+.58))**.62
        const r=.027+u*(.48-(lip ? .16 : .091)*flank)+(lip ? .036 : .071)*fan
        const fold=lip ? -.14*flank : .17*flank+.098*(i ? -f : f)
        const y=head[1]+u*(.26+fold)+.024*fan*sin(3*PI*f)
        return [r*cos(t),y,r*sin(t)]
      },head)
      if (lip) this.blade(this.fine ? 7 : 4,this.fine ? 8 : 4,[2,i,.29,0],(u,v)=>{
        const f=2*v-1, wave=sin(PI*u), t=a+.66*f*(.52+.48*wave)
        const r=.027+.34*u-.11*u**4*cos(TAU*f)
        const h=.19*u+.084*wave+.095*u*f*f-.072*u**4
        return [r*cos(t),head[1]+h,r*sin(t)]
      },head)
    }
  }

  private sailLily(head: Point) {
    for (let i=0;i<5;i++) {
      const a=i*TAU/5
      this.blade(this.fine ? 10 : 5,this.fine ? 8 : 4,[2,i,0,0],(u,v)=>{
        const f=2*v-1, w=1.16*(1.012-u*u)**.66
        const t=a+w*(f<0 ? f : .23*f), r=.037+.64*u*(1-.19*f*f)
        const h=.104*u+.038*sin(PI*u)+w*u*(.24*f*f+.084*f+.054*sin(PI*f))
        return [r*cos(t),head[1]+h,r*sin(t)]
      },head)
    }
  }

  private charmBells(head: Point) {
    for (let i=0;i<8;i++) {
      const a=i*TAU/8, c=cos(a), s=sin(a), h=head[1]+(i&1 ? .31 : .41)
      const joint: Point=[.42*c,h,.42*s]
      this.strand([head,[.23*c,h+.04,.23*s],joint],[.042,.019,.028],stem,this.fine ? 7 : 4,4)
      this.hub=joint
      const length=i&1 ? .25 : .31
      this.patch(this.fine ? 8 : 5,this.fine ? 16 : 8,[3,i,0,0],(u,v)=>{
        const theta=TAU*v, pleat=cos(4*theta), lip=u**4
        const w=(.023+.054*sin(u*PI)**.6+.108*lip)*(1+.084*pleat)
        const drop=length*(u+.086*lip*pleat), front=w*cos(theta), side=w*sin(theta)
        const r=.42+.6*drop+.8*front
        return [r*c-side*s,h-.8*drop+.6*front,r*s+side*c]
      },true)
      const r=.42+.69*length
      const tip: Point=[r*c,h-.92*length,r*s]
      this.strand([joint,tip],[.009,.012],[4,i,.87,0],2,3)
      this.drop(tip,.034,.048,1,.37)
    }
    this.hub=head
  }

  // The little bloom has the same number of petals as its mother. A
  // single drop of nectar hangs above the cup between the stamens.
  private riverFlower(kind: number) {
    const prism=kind===riverFlowers.prism, air=kind===riverFlowers.air
    const glide=kind===riverFlowers.glide, chime=kind===riverFlowers.chime
    const count=prism ? 3 : air ? 9 : 6, y=air || glide ? .86 : .7
    const head: Point=[0,y,0]
    this.hub=head
    this.stalk([[0,-.14,0],[-.048,.26,-.037],[.028,.57,.01],head],.035)
    if (kind===riverFlowers.echo) this.echoOrchid(head)
    else if (glide) this.sailLily(head)
    else if (chime) this.charmBells(head)
    else for (let i=0;i<count;i++) {
      const a=TAU*i/count
      this.blade(this.fine ? 10 : 5,this.fine ? 8 : 4,[2,i,0,0],(u,v)=>{
        const f=2*v-1, roll=sin(u*PI), flank=f*f
        const width=prism ? .36*(.14+roll)**.6 : air ? .124*(.07+roll)**.67 : .214*(.13+sin(2.2*u))
        const t=a+(air ? .57 : .18)*u, fold=air ? .023*flank : .094*flank
        const side=f*width, reach=prism ? .51*u : air ? .59*u : .35*sin(u*1.96)
        const r=.047+reach-fold*roll+.04*roll*(1-flank)
        const h=prism ? .34*u*u+.11*roll*abs(f) : air ? .31*roll*u-.056*u+.095*side :
          u*(.2+.24*u+.033*cos(i*PI))+u**4*(.054*cos(f*PI)-.031*cos(f*TAU))
        return [r*cos(t)-side*sin(t),y+h+fold*roll,r*sin(t)+side*cos(t)]
      },head)
      const a2=a+.42*TAU/count, x=cos(a2), z=sin(a2), r=air ? .29 : .196
      const tip: Point=[r*x,y+(air ? .485 : .444)+.055*sin(i*2.4),r*z]
      this.strand([head,[.149*x,y+.17,.149*z],tip],[.016,.007],[4,i,.82,0],this.fine ? 5 : 3,3)
      this.drop(tip,.025,.051)
    }
    this.drop([0,y+.07,0],.127,.077,-1)
    this.drop([0,y+(glide ? .26 : air || kind===riverFlowers.echo ? .36 : .535),0],.113,.171,1,.56)
  }

  grow(species: number) {
    if (species!==8) this.leaves(species)
    switch (species) {
      case 0: this.poppy(); break
      case 1: this.bells(); break
      case 2: this.daisies(); break
      case 3: this.fern(); break
      case 4: this.lily(); break
      case 5: this.orchid(); break
      case 6: this.honeycup(); break
      case 7: this.plumcap(); break
      case 8: this.rosette(); break
      case 9: this.foxfire(); break
      case 10: this.plume(); break
      case 11: this.heartvine(); break
      case 12: this.moonsail(); break
      case 13: this.firewheel(); break
      case 14: this.moth(); break
      case 15: this.cloudHarp(); break
      case 16: this.prismIris(); break
      case 17: this.silkLantern(); break
      case 18: this.coralCrown(); break
      case 19: this.starGeode(); break
      case 20: this.cloudKoi(); break
      case 21: this.sunNautilus(); break
      case 22: this.rainParasol(); break
      case 23: this.pearlCradle(); break
      case 24: this.phoenixBud(); break
      case riverFlowers.tulip:
      case riverFlowers.prism:
      case riverFlowers.air:
      case riverFlowers.echo:
      case riverFlowers.glide:
      case riverFlowers.chime: this.riverFlower(species); break
    }
    // Glints share the instance and depth buffer, and face each camera.
    if (catalog[species].tier===3 || bearsNectar(species)) for (let i=0;i<9;i++) {
      const a=i*2.4
      this.patch(1,1,[5,i/9,0,0],()=>[.54*cos(a),1.1,.54*sin(a)])
    }
    if (this.fine && species===0) {
      // Unequal filaments arch above the poppy's existing dark seed button.
      for (let j=0;j<11;j++) {
        const a=j*2.4, c=cos(a), s=sin(a)
        const h=.172+.036*sin(j*4.3)
        const tip: Point=[.037+.144*c,.767+.943*h-.048*s,-.022+.333*h+.136*s]
        this.strand([[.037,.797,-.022],[.037+.105*c,.856-.03*s,.012+.09*s],tip],
          [.012,.006],[4,a,.67,0],3,3)
        this.drop(tip,.021,.03,.98)
      }
    }
    const shape=this.geometry(), ink=shape.getAttribute('ink')
    shape.setAttribute('aJoint',new Float32BufferAttribute(this.joints,4))
    for (let i=0;i<ink.count;i++) ink.setW(i,species)
    return shape
  }
}

const stride=22
function instances(capacity: number) {
  return new InstancedInterleavedBuffer(new Float32Array(capacity*stride),stride).setUsage(DynamicDrawUsage)
}

class Batch {
  readonly mesh: Mesh<InstancedBufferGeometry,ShaderMaterial>
  data=instances(32)

  constructor(scene: Scene, material: ShaderMaterial, species: number, fine: boolean) {
    const shape=new Specimen(fine).grow(species)
    const g=new InstancedBufferGeometry()
    g.setIndex(shape.index)
    for (const [name,attribute] of Object.entries(shape.attributes)) g.setAttribute(name,attribute)
    this.mesh=new Mesh(g,material)
    this.mesh.frustumCulled=false // The caller submits the visible set, in the floating frame.
    this.mesh.visible=false
    this.bind()
    scene.add(this.mesh)
  }

  private bind() {
    const g=this.mesh.geometry
    g.setAttribute('aRoot',new InterleavedBufferAttribute(this.data,4,0))
    g.setAttribute('aGene',new InterleavedBufferAttribute(this.data,4,4))
    g.setAttribute('aBend',new InterleavedBufferAttribute(this.data,4,8))
    g.setAttribute('aBud',new InterleavedBufferAttribute(this.data,4,12))
    g.setAttribute('aSap',new InterleavedBufferAttribute(this.data,4,16))
    g.setAttribute('aLag',new InterleavedBufferAttribute(this.data,2,20))
  }

  grow() {
    const next=instances(2*this.data.count)
    next.array.set(this.data.array)
    // Retire the old GPU buffers and their instance-count limit. Keep the
    // immutable template arrays; growth only occurs at new high-water marks.
    this.mesh.geometry.dispose()
    this.data=next
    this.bind()
  }
}

// A small, world-aligned footprint for the wet lip around each stalk.
// Store coverage and premultiplied elevation so a flower on a high shelf
// never leaves a second dark patch on the valley floor below it.
const density=8, span=16, side=density*span
class RootPrints {
  readonly window=new Vector3(0,0,1/span)
  private readonly pixels=new Uint8Array(side*side*2)
  readonly texture=new DataTexture(this.pixels,side,side,RGFormat)
  private readonly stamps:number[]=[]
  private count=0
  private dirty=true

  constructor() {
    this.texture.minFilter=this.texture.magFilter=LinearFilter
  }

  begin(feet:Vector3) {
    this.window.set(Math.round(feet.x),Math.round(feet.z),1/span)
    this.count=0
  }

  add(x:number,y:number,z:number,size:number) {
    const u=(x-this.window.x)*density+side/2-.5, v=(z-this.window.y)*density+side/2-.5
    const k=this.count, s=this.stamps
    if (s[k]!==u || s[k+1]!==v || s[k+2]!==y || s[k+3]!==size) {
      s[k]=u; s[k+1]=v; s[k+2]=y; s[k+3]=size
      this.dirty=true
    }
    this.count+=4
  }

  end() {
    const s=this.stamps, pixels=this.pixels
    if (!this.dirty && s.length===this.count) return
    this.dirty=false
    s.length=this.count
    pixels.fill(0)
    for (let k=0;k<s.length;k+=4) {
      const u=s[k], v=s[k+1], height=max(0,min(1,s[k+2]/48))
      const r=density*.54*s[k+3], scale=1/(r*r)
      const right=min(side-1,u+r), bottom=min(side-1,v+r)
      for (let y=max(0,Math.ceil(v-r));y<=bottom;y++) for (let x=max(0,Math.ceil(u-r));x<=right;x++) {
        const d=1-((x-u)**2+(y-v)**2)*scale
        if (d<=0) continue
        const i=(y*side+x)*2, weight=Math.round(255*d*d*d)
        if (pixels[i]>=weight) continue
        pixels[i]=weight
        pixels[i+1]=Math.round(weight*height)
      }
    }
    this.texture.needsUpdate=true
  }
}

type Bend={x: number, z: number, vx: number, vz: number, tipX: number, tipZ: number, curl: number, frame: number}

export class Flora {
  private readonly batches: Batch[]
  private readonly roots=new RootPrints()
  private readonly uniforms: Record<string,IUniform>
  private readonly view=new Frustum()
  private readonly transform=new Matrix4()
  private readonly bounds=new Sphere()
  private readonly bends=new Map<number,Bend>()
  private readonly retire=(bend: Bend, gene: number)=>{
    if (bend.frame!==this.frame) this.bends.delete(gene)
  }
  private frame=0
  private clock=0
  private dt=0

  constructor(scene: Scene, uniforms: Record<string,IUniform>, lighting: string) {
    this.uniforms=uniforms
    uniforms.uRootPrints={value:this.roots.texture}
    uniforms.uRootWindow={value:this.roots.window}
    const colors=new Float32Array(catalog.length*12), color=new Color()
    for (const [i,entry] of catalog.entries()) {
      color.set(entry.low).toArray(colors,i*12)
      colors[i*12+3]=entry.tier
      color.set(entry.tint).toArray(colors,i*12+4)
      color.set(entry.rim).toArray(colors,i*12+8)
    }
    const material=new ShaderMaterial({
      uniforms:{...uniforms,uBotany:{value:colors}},defines:{SWATCHES:catalog.length*3},
      side:DoubleSide,vertexShader,fragmentShader:lighting+fragmentShader,
    })
    const n=catalog.length
    this.batches=Array.from({length:2*n},(_,i)=>new Batch(scene,material,i%n,i<n))
  }

  reset() {
    this.bends.clear()
    this.clock=this.uniforms.uTime.value
  }

  begin(camera: PerspectiveCamera) {
    this.view.setFromProjectionMatrix(this.transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const now=this.uniforms.uTime.value
    this.dt=min(.065,max(0,now-this.clock))
    this.clock=now
    this.frame++
    this.roots.begin(this.uniforms.uWalker.value)
    for (const {mesh} of this.batches) mesh.geometry.instanceCount=0
  }

  add({kind:species,gene,sap}: Flower, x: number, y: number, z: number, scale: number, yaw: number,
    glow: number, carried=false, growth=1, uptake=1.3, before?: Sap) {
    const feet: Vector3=this.uniforms.uWalker.value
    const dx=x-feet.x, dz=z-feet.z, dy=y-feet.y, r2=dx*dx+dz*dz
    if (!carried && r2<64) this.roots.add(x,y,z,scale*(.21+.79*growth))
    // Keep nearby springs alive through turns. Farther away submit only
    // the union of the main camera and its reflection in the lacquer.
    if (r2>=9) {
      const bounds=this.bounds
      bounds.center.set(x,y+.82*scale,z)
      bounds.radius=1.58*scale
      if (!this.view.intersectsSphere(bounds)) {
        const level=this.uniforms.uLevel.value
        if (bounds.center.y+bounds.radius<level-.05) return
        bounds.center.y=2*level-bounds.center.y
        if (!this.view.intersectsSphere(bounds)) return
      }
    }
    const eye: Vector3=this.uniforms.uEye.value
    const ex=x-eye.x, ey=y-eye.y, ez=z-eye.z
    const fine=glow>0 || ex*ex+ey*ey+ez*ez<196*scale*scale
    const batch=this.batches[species+(fine ? 0 : catalog.length)]
    const index=batch.mesh.geometry.instanceCount++
    if (index===batch.data.count) batch.grow()
    const data=batch.data.array, k=index*stride
    data[k]=x; data[k+1]=y; data[k+2]=z; data[k+3]=scale
    data[k+4]=cos(yaw); data[k+5]=sin(yaw)
    data[k+6]=(gene&65535)/65535; data[k+7]=(gene>>>16)/65535

    // Keep spring state only for plants the walker has actually brushed.
    // A flower above the hands or in the carried bouquet has no foot contact.
    let bx=0, bz=0, curl=0, lagX=0, lagZ=0
    const motion=this.uniforms.uResMotion.value
    const foot=dy<.46 && dy> -1.25 && r2<9
    if (!carried && motion && (foot || species===3 || this.bends.size)) {
      let bend=this.bends.get(gene)
      // A moving shoulder carries a bow wave wider than direct contact.
      // Use the short trail, not facing: strafing and braking stir it too.
      const trail: Vector4=this.uniforms.uFollower.value
      const rush=foot ? min(1,1.38*(trail.x*trail.x+trail.y*trail.y)) : 0
      const reach=1.07+.66*rush
      let finger=0
      if (species===3) {
        // A direct brush of the fronds usually ends on the bed *behind*
        // them. Stop the segment at the first solid hit, never beyond it.
        const tip: Vector4=this.uniforms.uTouchWorld.value
        if (tip.w>.04) {
          const tx=tip.x-eye.x, ty=tip.y-eye.y, tz=tip.z-eye.z
          const h=ey+.56*scale
          const t=min(1,max(0,(ex*tx+h*ty+ez*tz)/max(.001,tx*tx+ty*ty+tz*tz)))
          const near=(ex-t*tx)**2+(h-t*ty)**2+(ez-t*tz)**2
          finger=min(1,tip.w*1.68)*max(0,min(1,(.49-near)/.34))
        }
      }
      if (!bend && ((foot && r2<reach*reach) || finger>0)) {
        bend={x:0,z:0,vx:0,vz:0,tipX:0,tipZ:0,curl:0,frame:0}
        this.bends.set(gene,bend)
      }
      if (bend) {
        const r=sqrt(r2), level=foot ? min(1,(.46-dy)*4,(dy+1.25)*2) : 0
        const contact=max(0,1-r/1.07)*level
        const air=max(0,1-r/reach)*level*rush
        const force=(.72*contact*contact+.37*air)/max(.21,r)
        const tow=.23*air/max(1,sqrt(trail.x*trail.x+trail.y*trail.y))
        const dt=this.dt, drag=1/(1+dt*(14+226*dt))
        bend.vx=(bend.vx+226*dt*(dx*force-trail.x*tow-bend.x))*drag
        bend.vz=(bend.vz+226*dt*(dz*force-trail.y*tow-bend.z))*drag
        bx=bend.x+=bend.vx*dt; bz=bend.z+=bend.vz*dt
        // The loaded crown trails the stem and keeps turning after release.
        const follow=dt/(dt+.063)
        bend.tipX+=follow*(bx-bend.tipX); bend.tipZ+=follow*(bz-bend.tipZ)
        lagX=bend.tipX-bx; lagZ=bend.tipZ-bz
        if (species===3) {
          const aim=max(finger,min(1,max(0,(contact-.14)*2.5)))
          curl=bend.curl+=(aim-bend.curl)*(1-exp(-dt*(aim>bend.curl ? 14 : 2.13)))
        }
        if (foot || curl>.001 || finger>0 || bx*bx+bz*bz+lagX*lagX+lagZ*lagZ>.00001) bend.frame=this.frame
      }
    }
    // Sample the moving front once per root, not once per vertex. The
    // floating origin can change mid-gust; its world phase must not.
    if (motion) {
      const origin: Vector3=this.uniforms.uOrigin.value
      const front=.89*this.clock-.46*(x+origin.x)-.29*(z+origin.z)
      const breeze=.047*sin(front+.45*data[k+7])
      const tail=.047*sin(front-.62-.37*data[k+6]+.45*data[k+7])-breeze
      bx+=breeze; bz+=.57*breeze
      lagX+=tail; lagZ+=.57*tail
    }
    data[k+8]=bx; data[k+9]=bz; data[k+10]=glow; data[k+11]=curl
    data[k+12]=before?.[0] ?? 0; data[k+13]=before?.[1] ?? 0; data[k+14]=before?.[2] ?? 0
    data[k+15]=growth
    data[k+16]=sap?.[0] ?? 0; data[k+17]=sap?.[1] ?? 0; data[k+18]=sap?.[2] ?? 0
    data[k+19]=uptake
    data[k+20]=lagX; data[k+21]=lagZ
  }

  end() {
    this.bends.forEach(this.retire)
    this.roots.end()
    for (const {mesh,data} of this.batches) {
      mesh.visible=mesh.geometry.instanceCount>0
      if (mesh.visible) data.needsUpdate=true
    }
  }
}
