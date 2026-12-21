import {
  BufferGeometry, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry,
  InterleavedBuffer, InterleavedBufferAttribute, Mesh, PlaneGeometry, ShaderMaterial, Vector3,
  type BufferAttribute, type IUniform, type Scene,
} from 'three'
import { Sculpture, TAU, type Ink, type Point } from './sculpt'
import type { Animal } from './wildlife'
import type { Walk } from './walk'
import ink from './glsl/ink.glsl?raw'
import vertex from './glsl/critter.vert.glsl?raw'
import fragment from './glsl/critter.frag.glsl?raw'

const { sin,cos,PI,max,min,hypot,abs,exp,sqrt }=Math

// Head pivot Y/Z, crown, waist radius, withers, rump length. The weight
// sits *under* the waist, with the chin resting on the high end of the bib.
const rigs=[
  [.826,.406,1.58,.526,.929,.583],
  [.927,.403,1.41,.574,.989,.628],
  [.681,.424,1.12,.519,.835,.622],
  [.862,.413,1.25,.529,.938,.572],
  [.824,.402,1.27,.526,.978,.562],
  [.849,.411,1.33,.521,.924,.568],
  [.917,.398,1.43,.488,.937,.551],
  [.903,.397,1.26,.586,.963,.618],
]

// Half width, height, depth, length of nose bridge, width of snout,
// y of nose, eye spacing (half), width and height of the eye opening.
const faces=[
  [.227,.236,.197,.094,.108,-.056,.119,.031,.04],
  [.297,.253,.229,.103,.114,-.045,.124,.036,.037],
  [.308,.168,.218,.067,.219,-.009,.152,.031,.035],
  [.249,.242,.216,.103,.128,-.045,.119,.042,.044],
  [.264,.211,.201,.099,.104,-.046,.106,.035,.035],
  [.253,.227,.201,.111,.103,-.049,.134,.035,.036],
  [.184,.223,.184,.135,.092,-.071,.118,.034,.035],
  [.293,.247,.232,.062,.106,-.032,.119,.039,.038],
]

type Path=(u:number)=>Point
type Skin=(u:number,v:number)=>Point
const bell=(x:number)=>exp(-x*x)
const dome=(u:number)=>max(0,sin(PI*u))

// An alternate index stream for small silhouettes. Skip interior samples,
// never endpoints, so the two eyelids and both sides of a fin still meet.
class Pelt extends Sculpture {
  private offset=0
  readonly distant:number[]=[]

  override patch(rows:number,cols:number,id:Ink,point:Skin,closed=false) {
    super.patch(rows,cols,id,point,closed)
    const stride=cols+1
    const dv=cols>=14 ? 3 : cols>=6 ? 2 : 1
    const du=rows>=28 ? 3 : rows>=6 ? 2 : 1
    for (let r=0;r<rows;r+=du) {
      const lo=this.offset+r*stride, hi=this.offset+min(r+du,rows)*stride
      for (let c=0;c<cols;c+=dv) {
        const end=min(c+dv,cols)
        this.distant.push(lo+c,hi+c,lo+end,hi+c,hi+end,lo+end)
      }
    }
    this.offset+=(rows+1)*stride
  }
}

// A moving frame keeps a curl round through a reversal, and gives us a
// continuous longitudinal coordinate for the silky fibres and growth rings.
function lock(batch:Sculpture,id:Ink,path:Path,radius:(u:number)=>number,rows:number,sides=6) {
  const tangent=new Vector3(), axis=new Vector3(), across=new Vector3(), last=new Vector3()
  const center=new Vector3()
  batch.patch(rows,sides,id,(u,v)=>{
    if (!v) {
      center.set(...path(u))
      last.set(...path(max(0,u-.002)))
      tangent.set(...path(min(1,u+.002))).sub(last).normalize()
      if (!u) axis.set(abs(tangent.x)<.88 ? 1 : 0,abs(tangent.x)<.88 ? 0 : 1,0)
      across.crossVectors(axis,tangent).normalize()
      axis.crossVectors(tangent,across)
    }
    const r=radius(u), a=r*cos(TAU*v), b=r*sin(TAU*v)
    return [center.x+a*axis.x+b*across.x,center.y+a*axis.y+b*across.y,center.z+a*axis.z+b*across.z]
  },true)
}

// The undercoat is continuous. Grow the guard hairs on its *actual* triangles,
// with interpolated normals and UVs, so markings run through to the ends.
// No particle updates or per-hair objects. One static buffer per species.
function guardHairs(mesh:BufferGeometry,kind:number) {
  const vertex=mesh.getAttribute('position'), normal=mesh.getAttribute('normal')
  const ink=mesh.getAttribute('ink'), uv=mesh.getAttribute('uv'), indices=mesh.index!
  const a=new Vector3(), b=new Vector3(), c=new Vector3(), n=new Vector3()
  const root=new Vector3(), tip=new Vector3(), width=new Vector3(), flow=new Vector3()
  const density=kind===6 ? 1870 : 3370
  const [hy,hz]=rigs[kind], [, , , , ,ny,eye,ew,eh]=faces[kind]
  let seed=931+kind, cursor=0
  const rng=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296
  const data=new Float32Array(3*12*(kind===6 ? 24500 : 32000))
  // Scatter over the whole pelt before filling in between. Dense ruffs
  // must not exhaust the strand budget before reaching the last tail tip.
  for (let pass=0;pass<8;pass++) for (let i=pass*3;i<indices.count && cursor<data.length;i+=24) {
    const j=indices.getX(i), k=indices.getX(i+1), l=indices.getX(i+2)
    const part=ink.getX(j), detail=ink.getZ(j)
    if (!(part===0 || part===1 || part===6 || (part===7 && kind!==7) ||
        (part===2 && kind!==0) || (part===9 && detail===6))) continue
    if (detail===8 || (part===0 && kind===6 && detail!==6) || (part===2 && kind===3 && detail===2)) continue
    a.fromBufferAttribute(vertex,j)
    b.fromBufferAttribute(vertex,k).sub(a)
    c.fromBufferAttribute(vertex,l).sub(a)
    const area=width.crossVectors(b,c).length()*.5
    const count=Math.floor(area*density*(part===1 ? 2.7 : part===2 ? 1.5 : 1)+rng())
    for (let h=0;h<count && cursor<data.length;h++) {
      const f=sqrt(rng()), g=rng()*f, s=f-g, t=1-f
      root.copy(a).addScaledVector(b,s).addScaledVector(c,g)
      const {x,y,z}=root
      if (y<.042) continue
      const face=part===1, chin=y-hy
      if (face && z>hz && ((abs(x)-eye)**2/(ew+.01)**2+(chin-.036)**2/(eh+.01)**2<1.13 ||
          (abs(x)<.129 && chin<ny+.025 && chin>ny-.094))) continue
      n.set(normal.getX(j)*t+normal.getX(k)*s+normal.getX(l)*g,
        normal.getY(j)*t+normal.getY(k)*s+normal.getY(l)*g,
        normal.getZ(j)*t+normal.getZ(k)*s+normal.getZ(l)*g).normalize()
      const curl=detail===6 && (part===0 || part===9)
      const bib=part===0 && z>.28
      const ruff=(kind===1 || kind===7) && (bib || face && chin<-.045)
      const brush=part===7 && kind===1
      // Neighbours converge on a common comb line. The handful of longer
      // flyaways between them catch the low sun above the pile.
      const sweep=sin(11*y+7*z+kind)
      const lockX=sin(54*x+11*y+1.8*cos(19*z+9*y))
      const lockZ=sin(51*z-23*y+1.4*cos(17*x-11*y))
      const tufts=.94+.21*lockX*lockZ+.18*sin(23*y+17*z+2*lockX)
      const length=(curl ? .017 : brush ? .062 : face && !ruff ? .016 : ruff ? (kind===7 ? .043 : .076) :
        part===6 || kind===7 ? .017 : kind===4 || kind===0 ? .046 : .034)*tufts*(.68+.91*rng())
      if (face) flow.set(x*5,chin*5+.22,-.69)
      else if (part===7) flow.set(brush ? -.23 : 0,brush ? 1 : -.2,-.3)
      else flow.set(x*(.37+.51*sweep),-.91,bib ? -.16 : -.49+.28*sweep)
      flow.x+=.22*(rng()-.5)-.36*lockX
      flow.z+=.19*(rng()-.5)-.39*lockZ
      flow.addScaledVector(n,-flow.dot(n))
      flow.addScaledVector(n,.36+.56*rng()).normalize()
      width.set(rng()-.5,rng()-.5,rng()-.5).cross(flow).normalize()
      width.multiplyScalar((brush ? .0021 : ruff ? .0039 : .00255)*(.56+.76*rng()))
      tip.copy(root).addScaledVector(flow,length)
      root.addScaledVector(n,-.0024)
      n.addScaledVector(flow,.24).normalize()
      const u=uv.getX(j)*t+uv.getX(k)*s+uv.getX(l)*g, v=uv.getY(j)*t+uv.getY(k)*s+uv.getY(l)*g
      for (let w=-1;w<=1;w++) {
        const p=w ? root : tip
        data[cursor++]=p.x+w*width.x; data[cursor++]=p.y+w*width.y; data[cursor++]=p.z+w*width.z
        data[cursor++]=n.x; data[cursor++]=n.y; data[cursor++]=n.z
        data[cursor++]=u; data[cursor++]=v
        data[cursor++]=part+16; data[cursor++]=ink.getY(j); data[cursor++]=detail
        data[cursor++]=kind+(w ? 0 : 16)
      }
    }
  }
  const hair=new BufferGeometry(), stream=new InterleavedBuffer(data.subarray(0,cursor),12)
  hair.setAttribute('position',new InterleavedBufferAttribute(stream,3,0))
  hair.setAttribute('normal',new InterleavedBufferAttribute(stream,3,3))
  hair.setAttribute('uv',new InterleavedBufferAttribute(stream,2,6))
  hair.setAttribute('ink',new InterleavedBufferAttribute(stream,4,8))
  return hair
}

function sculpt(kind:number) {
  const batch=new Pelt(), film=new Sculpture()
  const hare=kind===0, fox=kind===1, newt=kind===2, pup=kind===3, panda=kind===4
  const fawn=kind===5, lamb=kind===6, cat=kind===7
  const [y,z, ,belly,height,length]=rigs[kind]
  const [rx,ry,rz,bridge,snout,ny,eye,ew,eh]=faces[kind]
  const joint=(part:number,side=0,detail=0):Ink=>[part,side,detail,kind]

  // A low, dropped belly, rising breast and fuller haunches. The lamb wears
  // a second, much thicker layer of locks over a shorter and higher barrel.
  const barrel:Skin=(u,v)=>{
    const a=TAU*v, h=sin(PI*(u-.5)), f=sin(a), w=cos(a)
    const low=lamb ? 0 : max(0,-h)
    const r=dome(u)**(.88-.246*low)*(1-.078*h+.061*low), lumbar=bell((f+.52)*2.6)
    // A tucked waist, weight over the rear pads and two raised shoulders.
    // The scales, curls and guard hairs all grow from this same envelope.
    const flank=bell((f-.09)*3.8)*bell((h+.23)*2.6)
    const shoulder=bell((f-.61)*5.3)*bell((h-.075)*2.3)
    const hip=1+(hare || pup ? .113 : .079)*lumbar*(1-h*h)-.023*f
      -(newt || panda ? .026 : .067)*flank+(fox || fawn ? .089 : .056)*shoulder
    const up=lamb ? .162 : newt || panda ? .019 : .039
    const chest=(newt ? .096 : fox || cat ? .089 : .058)*max(0,f)**3
    const fold=bell((h+.666)*7.4)*bell((abs(f)-.825)*5.)
    const swell=1+.014*cos(3*a+h*3)*r+.012*cos(8*a-2*h)*r+.019*fold
    // The nape rises into the cheeks. The side silhouette must stay continuous
    // as the animal follows a hand with its head and the belly lags behind.
    const mantle=lamb ? 0 : max(0,f)**2*bell((h-.54)*2.7)*(newt ? .062 : cat || panda ? .125 : .079)
    const tuck=(newt || panda ? .021 : .064)*low*r*(.4+.6*w*w)
    return [belly*w*r*hip*swell,up+(.5+.5*h)*(height-up)+r*f*(panda ? .095 : .029)*(1-low)+mantle*.32+tuck,
      -.05+length*f*r*(swell+chest)-.042*h+mantle]
  }
  batch.patch(29,52,joint(0),barrel,true)

  // Build the entire nose bridge, whisker pads, eye sockets and jaw into a
  // single surface. Eyelids, nose, mouth and whiskers sample that same skin.
  const eyeY=newt ? .043 : .033
  const half=(h:number)=>rx*sqrt(max(0,1-h*h))*
    (1+(lamb ? -.13 : fox || cat ? .158 : hare || fawn ? .136 : .093)*bell((h+.31)*3.05)+(lamb ? .17 : -.052)*h)
  const front=(x:number,h:number)=>{
    const w=abs(x), d=h/ry, base=rz*sqrt(max(0,1-d*d))*sqrt(max(0,1-(x/max(.0001,half(d)))**2))
    const fall=min(1,base/.065)
    const nose=bell(x/snout)*bell((h-ny-.012)/(newt ? .104 : lamb ? .146 : .118))
    const pad=bell((w-snout*.56)/(snout*.68))*bell((h-ny+.033)/(newt ? .056 : .062))
    const socket=bell((w-eye)/(ew*1.46))*bell((h-eyeY)/(eh*1.48))
    const brow=bell((w-eye)/.076)*bell((h-eyeY-eh-.019+(pup ? .42 : -.18)*(w-eye))/.034)
    const lip=bell((h-ny+.073)/.032)*bell(x/(snout*1.1))
    const cheek=bell((w-.159)/.095)*bell((h+.068)/.079)
    return base+fall*(bridge*nose+(pup ? .067 : hare ? .056 : newt ? .008 : .038)*pad+
      .023*lip+(lamb ? .002 : cat || fox ? .044 : .026)*cheek-.011*socket+(pup ? .021 : .012)*brow)
  }
  const skin=(x:number,h:number,lift=0):Point=>[x,y+h,z+front(x,h)+lift]
  batch.patch(48,76,joint(1),(u,v)=>{
    const h=sin(PI*(u-.5)), a=TAU*v, x=half(h)*cos(a)
    return sin(a)>0 ? skin(x,h*ry) : [x,y+h*ry,z+rz*dome(u)*sin(a)]
  },true)

  const mouthY=(x:number)=>{
    const w=abs(x)/(newt ? .226 : snout)
    return newt ? -.045+.023*w**4-.007*w**12 :
      ny-(pup ? .077 : .053)-.008*sin(PI*w)+.012*w*w
  }
  const smile:Path=u=>{
    const x=(u*2-1)*(newt ? .235 : snout*1.03)
    return skin(x,mouthY(x),.001)
  }
  lock(batch,joint(4),smile,u=>(newt ? .0049 : .0044)*dome(u)**.27,38)
  if (!newt) {
    lock(batch,joint(4),u=>skin(0,ny+(mouthY(0)-ny)*u,.002),()=>.0036,8,5)
    const w=pup ? .065 : panda ? .047 : fawn ? .043 : fox ? .038 : .032
    const h=(hare || lamb ? .51 : .74)*w
    batch.patch(14,26,joint(5),(u,v)=>{
      const a=TAU*v, t=sin(PI*(u-.5)), x=cos(a)*w*dome(u)*(.92+.34*t)
      const l=ny+h*(t+.14*(x/w)**2)
      return skin(x,l,w*(.117+.49*dome(u)*sin(a)))
    },true)
  }

  // A cap, not a bead: the corners disappear into the face. Normalised
  // eye coordinates also drive the two lids and the closing lash line.
  for (const side of [-1,1]) {
    const eyePoint=(u:number,v:number):Point=>{
      const a=2*u-1, x=eye+a*ew, arc=dome(u)**(fox || cat ? .6 : .5)
      const lift=(pup ? -.14 : fox || cat ? .115 : .048)*a
      const h=eyeY+eh*(lift+(2*v-1)*arc+.035*a*a)
      const depth=.0046+.017*arc*(1-(2*v-1)**2)
      return skin(side*x,h,depth)
    }
    batch.patch(16,11,joint(3,side),eyePoint)
    for (const edge of [0,1]) {
      lock(batch,joint(3,side,edge ? 1 : 2),u=>eyePoint(u,edge),u=>(edge ? .0047 : .0033)*(.51+.49*dome(u)),17)
    }
    if (fawn || hare || pup) for (let i=0;i<4;i++) {
      const [x,h,d]=eyePoint(.72+.064*i,1)
      lock(batch,joint(3,side,1),u=>[x+side*.031*u,h+(.01+.003*i)*u*u,d+.016*u],
        u=>.0025*(1-u),5,4)
    }
    if (newt) {
      lock(batch,joint(1,side,3),u=>{
        const a=TAU*u
        return skin(side*(eye+.043*cos(a)),eyeY+.042*sin(a),-.001)
      },()=>.012,22,8)
    }
    const wing=newt ? .067 : pup ? .033 : fox || panda || fawn ? .021 : .018
    const nostrilH=newt ? .001 : ny-.003
    const noseDepth=newt ? .003 : pup ? .034 : fawn || panda ? .024 : fox ? .021 : .014
    lock(batch,joint(4,side,1),u=>skin(side*(wing+(u-.5)*(newt ? .012 : .019)),
      nostrilH+(hare || lamb ? .018*u : .005*sin(PI*u)),noseDepth),u=>
      (pup || panda || fawn ? .009 : .005)*dome(u)**.4,8)
    if (!newt && !lamb && !fawn) for (let i=0;i<9;i++) {
      const sign=i%2 ? 1 : -1
      const [x,h,d]=skin(side*snout*(.57+.14*(i%3)),ny-.012-.012*(i%4))
      const reach=(cat ? .331 : hare ? .286 : pup ? .139 : .218)*(.84+.15*cos(i*5))
      lock(batch,joint(9,side,2),u=>[x+side*reach*u,h+(.033*i-.095)*u-.12*u*u+.03*sign*dome(u),
        d+.063*u-.093*u*u],u=>.00162*(1-u**1.5),8,4)
    }

    if (newt) {
      // Three stalks per cheek, with two opposing rows of capillaries.
      for (let j=0;j<3;j++) {
        const stem:Path=u=>[side*(.235+(.201+.039*j)*u+.012*dome(u)),
          y+.086-.067*j+(.214-.11*j)*u-.035*dome(u),z+.004-.061*u*u]
        lock(batch,joint(2,side,j),stem,u=>.033*(1-u)**.76+.002,16,10)
        for (let i=1;i<=15;i++) for (const s of [-1,1]) {
          const t=.19+.05*i, [x,h,d]=stem(t), len=.047+.019*dome(t)+.008*sin(i*4.8+j)
          lock(batch,joint(2,side,j+3),u=>[x+side*len*(.3+.22*u-.69*s*(1-j*.48))*u,
            h+len*(s*.93+.21)*u,d+len*(.35*sin(i)-.28*u)*u],
          u=>.0069*(1-u)**.67,4,4)
        }
      }
    } else if (pup) {
      // A hanging fan of individually twisting locks on a velvet ear.
      const ear:Path=u=>[side*(.183+.164*u+.053*dome(u)),y+.126-.504*u,z+.027+.121*u]
      lock(batch,joint(2,side),ear,u=>(.073+.039*u)*dome(u)**.38,17,14)
      for (let i=0;i<14;i++) {
        const phi=i*TAU/14, end=.929+.068*cos(1.83*i)
        const curl:Path=u=>{
          const [x,h,d]=ear(u*end)
          const a=phi+.29*sin(11*u+phi), w=.041+.072*dome(.79*u)
          const wave=13.*u+.96*cos(phi)
          return [x+side*(w*cos(a)+.023*sin(wave)+.031*sin(26*u+phi)*u**6),
            h+.024*cos(26*u+phi)*u**6,d+w*sin(a)+.019*cos(wave)-.009*sin(19*u)]
        }
        lock(batch,joint(2,side,1),curl,u=>(.018+.017*dome(u))*(1-u**10),30,8)
        if (i<7 || i===12) {
          const [x,h,d]=curl(i===3 ? .978 : .34+.586*((i*7)%13)/12)
          const r=i===3 ? .028 : .014+.007*dome(i/9)
          batch.patch(11,10,joint(2,side,2),(u,v)=>{
            const w=r*dome(u)*(1+.32*cos(PI*u))
            return [x+w*cos(TAU*v),h+r*(3.5*u-2.78),d+.032+w*sin(TAU*v)]
          },true)
        }
      }
    } else {
      // Rolled edges around a concave pinna. The hare's two petals fold at
      // different heights, with the longer tip flopping forward.
      batch.patch(hare ? 28 : 16,24,joint(2,side),(u,v)=>{
        const a=TAU*v, bend=side===1 ? .139 : .045, arc=dome(u)
        let sx=.129, sy=.105, dx=.152, dy=.232, sweep=-.026*u, bulge=.019
        let width=.139*(1-.81*u)*arc**.43
        if (hare) {
          sx=.088; sy=.127; dx=.174+.11*side; dy=.512-side*.052
          sweep=-.093*u+.22*u**5; bulge=-.023
          width=(.085+.056*u)*arc**.49
        } else if (fox) {
          sx=.143; sy=.124; dx=.151; dy=.237; sweep=.028-.094*u
          width=.144*(1-.81*u)*arc**.43
        } else if (cat) {
          sx=.156; sy=.116; dx=.116; dy=.161; sweep=.128*u; bulge=.014
          width=.143*(1-.76*u)*arc**.36
        } else if (panda) {
          sx=.153; sy=.101; dx=.087; dy=.157; width=.095*arc**.53
        } else if (lamb || fawn) {
          sx=.155; sy=lamb ? .058 : .093; dx=lamb ? .261 : .217
          dy=lamb ? -.041 : .139; width=(lamb ? .065 : .073)*arc**.61
        }
        const tx=dx+bulge*PI*cos(PI*u)+(hare ? 2*bend*u**3 : 0)
        const ty=dy-(hare ? .86*u**6 : 0)
        const l=width*cos(a)/hypot(tx,ty)
        const fold=width*(.44*sin(a)-.51*max(0,sin(a))**3+.13*sin(3*a)*arc)
        return [side*(sx+dx*u+bulge*arc+(hare ? .5*bend*u**4 : 0)+ty*l),
          y+sy+dy*u-(hare ? .123*u**7 : 0)-tx*l,z-.012+sweep+fold-.32*width*cos(a)]
      },true)
    }
    if (fawn) {
      lock(batch,joint(9,side),u=>[side*(.095+.081*u),y+.166+.14*u,z+.001-.025*u],u=>.024-.006*u,9)
      for (let i=0;i<8;i++) {
        const a=i*2.4, lift=i<4 ? .093 : .058
        lock(batch,joint(9,side,1),u=>[side*(.17+.039*u)+.068*cos(a)*u*(i<4 ? .64 : 1),
          y+.292+lift*u,z-.026+.061*sin(a)*u],u=>.027*dome(u)**.68,8,7)
      }
      for (const lower of [0,1]) {
        const panel:Skin=(u,v)=>{
          const width=(lower ? .069 : .117)*dome(u)**.63*(.48+u)
          const cross=width*(v*2-1), rise=lower ? .065 : .37
          return [side*(.213+(lower ? .502 : .623)*u-rise*cross),
            .793+rise*u+cross+.046*dome(u),-.126-.29*u+cross*.29+.033*dome(v)*dome(u)]
        }
        film.patch(24,9,joint(10,side,lower),panel)
        for (const edge of [0,1]) lock(batch,joint(10,side,lower+2),u=>panel(u,edge),()=>.0046,24,5)
        for (let j=1;j<=3;j++) lock(batch,joint(10,side,lower+2),
          u=>panel(u,.25*j+.096*sin(PI*u*2+j)),u=>.0037-.0027*u,19,4)
      }
    }
    if (lamb) {
      // The helix tightens as it comes forward, with a pale ridged outer rim.
      lock(batch,joint(9,side,1),u=>{
        const a=u*TAU*1.69-1.18, r=.161*(1-u)**1.35+.006
        return [side*(.253+r*sin(a)),y+.177+r*cos(a),z+.082+.109*u]
      },u=>(.049-.036*u)*(1+.06*sin(151*u))*(1-u**22),76,12)
    }
    if (hare) {
      for (let i=0;i<23;i++) {
        const a=i*2.4, r=.121+.058*cos(3.14*i)
        lock(batch,joint(0,side,5),u=>{
          const t=a+1.53*u
          const yy=r*sin(t)*u, zz=r*cos(t)*u
          return [side*(belly+.023+.021*dome(u)-1.48*yy*yy-1.22*zz*zz),.493+yy,.031+zz]
        },u=>.026*dome(u)**.72*(1-.28*u),12,7)
      }
    }

    // Elbows held out by the belly; four webbed fingers or separate toes.
    for (const fore of [-1,1]) {
      const id=joint(6,side,fore), front=fore>0
      const x=side*(newt ? .334 : front ? .232 : .268), d=front ? .318 : -.35
      const w=lamb || fawn ? .055 : newt ? .048 : fox ? .066 : .079
      const leg:Path=u=>[x+side*((newt ? .081 : .037)*dome(u)-.066*u*u),
        .039+(newt ? .211 : .262)*u,d-(front ? 1 : -1)*(.039*dome(u)+.065*u*u)]
      lock(batch,id,leg,u=>w*(.9+.7*u+.193*dome(2*u)-.105*bell((u-.22)*17))*(1-u**7),12,12)
      if (newt) {
        for (let j=0;j<4;j++) lock(batch,id,u=>[x+(j-1.5)*.059*u,.026+.016*dome(u)-.016*u,
          d+(.151-.026*abs(j-1.5))*u],u=>.024*(1-u**7),7)
      } else {
        const split=lamb || fawn, toes=split ? 2 : 4
        for (let j=0;j<toes;j++) {
          const m=2*j/(toes-1)-1
          batch.patch(7,10,id,(u,v)=>{
            const r=dome(u)**.71, high=split ? .081 : .086
            return [x+w*((split ? .47 : .72)*m+(split ? .46 : .35)*r*cos(TAU*v)),
              -.007+high*(.5-.5*cos(PI*u)),d+.046+.025*(1-m*m)+.072*r*sin(TAU*v)-.029*u]
          },true)
        }
      }
    }
  }

  // Distribute fleece on the real surface and curl it in the local tangent
  // plane. Smaller, tighter spirals follow the head, not the shoulders.
  if (lamb) {
    const ringlet=(p:Point,n:Vector3,r:number,angle:number,head:boolean)=>{
      const e=new Vector3(0,0,1).cross(n).normalize(), f=new Vector3().crossVectors(n,e)
      lock(batch,joint(head ? 9 : 0,0,6),u=>{
        const a=angle+8.9*u, l=r*(.79-.61*u), h=r*(.15+.93*dome(.71*u))
        const x=l*cos(a), b=l*sin(a)
        return [p[0]+e.x*x+f.x*b+n.x*h,p[1]+e.y*x+f.y*b+n.y*h,p[2]+e.z*x+f.z*b+n.z*h]
      },u=>r*(.56-.26*u)*(1-u**9),14,6)
    }
    for (let i=0;i<342;i++) {
      const h=1-1.91*(i+.5)/342, a=i*2.4, r=sqrt(1-h*h)
      const p=barrel(.5+Math.asin(h)/PI,a/TAU)
      const n=new Vector3(r*cos(a),h,r*sin(a))
      ringlet(p,n,.071+.017*sin(i*45),a*1.7,false)
    }
    for (let i=0;i<106;i++) {
      const h=1-2*(i+.5)/106, a=i*2.4, r=sqrt(1-h*h)
      const n=new Vector3(r*cos(a),h,r*sin(a))
      if (n.z>.22 && n.y<.53 && (abs(n.x)<.88 || n.y>.02)) continue
      ringlet([.195*n.x,y+.217*h,z+.204*n.z],n,.048+.009*sin(i*7),a,true)
    }
  }

  // Raised shingled nacre. Each scale has a buried root and a projecting
  // curved lip; the dark coat has just a crescent of silver on that lip.
  function scales(surface:Skin,columns:number,rows:number,tail:boolean) {
    for (let i=0;i<rows;i++) for (let j=0;j<columns;j++) {
      const phase=i*23.7+j*14.86, drift=panda ? .298 : .084
      const u=(i+.5+drift*sin(phase))/rows, v=(j+.5*(i%2)+drift*cos(phase*1.04))/columns
      const [x,h,d]=surface(u,v)
      if (!tail && (h<.227 || h>.848 || (cat ? d<.189 && d>-.318 : d>.012 || abs(x)<.12))) continue
      if (tail && (u<.21 || u>.95)) continue
      if (panda && (sin(phase*1.29)<-.53 || (!tail && d>-.139+.12*sin(phase)))) continue
      const id=joint(tail ? 7 : 0,0,8)
      const size=panda ? .91+.21*sin(phase*1.21) : 1
      batch.patch(4,6,id,(s,t)=>{
        const offset=(2*t-1)*dome(s)**.44
        const a=u+(tail ? 1 : -1)*size*(1.55*s-.73)/rows
        const b=v+(.607*offset+.21*drift*sin(phase)*s)/columns
        const p=surface(a,b)
        const lift=(tail ? .006 : panda ? .011 : .009)*(s*1.5-.31+.55*dome(s)-.44*offset*offset)
        if (tail && panda) {
          const angle=.17-3.13*a
          p[0]+=lift*cos(TAU*b)*sin(angle)
          p[1]+=lift*sin(TAU*b)
          p[2]-=lift*cos(TAU*b)*cos(angle)
        } else if (tail) {
          p[0]+=lift*cos(TAU*b); p[2]+=lift*sin(TAU*b)
        } else {
          p[0]+=lift*cos(TAU*b); p[1]+=lift*(a-.5)*2; p[2]+=lift*sin(TAU*b)
        }
        return p
      })
    }
  }
  if (cat || panda) scales(barrel,cat ? 43 : 50,cat ? 27 : 31,false)

  if (cat || panda) {
    const tail:Skin=(u,v)=>{
      const a=TAU*v
      if (panda) {
        const t=.17-3.13*u, r=(.141+.047*dome(u))*(1-u**14)**.5
        return [(.709+r*cos(a))*sin(t),.229+.176*(1-u)**5+r*sin(a),-(.748+r*cos(a))*cos(t)-.03+.22*(1-u)**11]
      }
      const r=(.153-.076*u)*(1-.35*u**15)
      return [.417*u+.079*sin(TAU*(u-.28))*u+r*cos(a),.394+.801*u,
        -.469-.328*sin(u*2.48)+r*sin(a)]
    }
    batch.patch(39,20,joint(7),tail,true)
    scales(tail,panda ? 15 : 9,panda ? 36 : 15,true)
    if (cat) {
      const [x,h,d]=tail(1,.25)
      for (let j=0;j<3;j++) {
        const side=j===0 ? -1 : 1, long=j!==2, rise=[.442,.476,.084][j]
        const fin:Skin=(u,v)=>{
          const a=TAU*v, rip=.008*cos(21*a+3*u)*dome(u)
          const width=(long ? .121 : .077)*dome(u)**.62
          const f=width*cos(a), swell=width*(.177*sin(a)+.14*cos(4*a+u))
          return [x+side*([.246,.39,.381][j]*u+(j ? -.046 : .06)*dome(u)+f*rise*1.93),
            h-.048+rise*u+(.091-.039*j)*dome(u)-f*(j ? .92 : .56)+rip,
            d-.059-.119*u-.061*dome(u)+swell+.41*f+side*.117*u]
        }
        film.patch(26,36,joint(7,side,4),fin,true)
        for (let i=0;i<8;i++) lock(batch,joint(7,side,5),u=>fin(u,.5*i/7),u=>.0036-.0023*u,22,4)
      }
    }
  } else if (fox) {
    const brush:Path=u=>[.422*u+.14*dome(u),.34+1.015*u,-.471-.42*dome(u*.9)-.153*u+.089*sin(6.7*u)]
    lock(batch,joint(7),brush,u=>(.207+.071*dome(u))*dome(u)**.64,34,24)
    for (let i=0;i<11;i++) {
      const a=i*2.4, t=.15+.44*i/10
      lock(batch,joint(7,0,1),u=>{
        const [x,h,d]=brush(t+.41*u)
        const r=.146+.117*sin(PI*u*.73)
        return [x+r*cos(a+.42*u),h+.085*dome(u*.73),d+r*sin(a+.42*u)]
      },u=>(.068+.054*dome(u))*(1-u)**.77,17,10)
    }
  } else if (newt) {
    const path:Path=u=>[.68*u+.134*sin(9*u),.306+.641*u**3,-.431-.907*u-.153*sin(6*u)]
    lock(batch,joint(7),path,u=>.158*(1-u)**.78,32,16)
    for (const s of [-1,1]) {
      const fin:Skin=(u,v)=>{
        const [x,h,d]=path(u), r=(.223+.054*cos(7*u))*dome(u)**.54
        return [x+s*r*v*(.55*sin(8*u)+.18*sin(24*u)),h+s*r*v,d-.124*v*u]
      }
      film.patch(36,9,joint(7,s,4),fin)
      lock(batch,joint(7,s,5),u=>fin(u,1),()=>.0044,39,5)
    }
  } else {
    lock(batch,joint(7),u=>[.063*dome(u),.381+.33*u,-length+.046-.165*dome(.84*u)],
      u=>(pup ? .071 : fawn ? .088 : .124)*dome(u)**.58,15,12)
  }

  for (let i=0;i<4;i++) batch.patch(1,1,joint(8,i),(u,v)=>[u*2-1,v*2-1,0])
  const body=batch.geometry()
  return {body,distant:batch.distant,fur:newt ? null : guardHairs(body,kind),film:cat || newt || fawn ? film.geometry() : null}
}

// Nine cells of four, six extra seats for Honeywood and one in the cove,
// plus the five friends that may have travelled from outside the window.
const capacity=48
class Batch {
  readonly geometry=new InstancedBufferGeometry()
  readonly mesh: Mesh
  readonly at=this.channel('iAt')
  readonly frame=this.channel('iFrame')
  readonly gait=this.channel('iGait')
  readonly surface=this.channel('iSurface')
  protected channel(name:string) {
    const a=new InstancedBufferAttribute(new Float32Array(4*capacity),4)
    a.setUsage(DynamicDrawUsage)
    this.geometry.setAttribute(name,a)
    return a
  }
  constructor(scene:Scene, base:BufferGeometry, material:ShaderMaterial) {
    this.geometry.setIndex(base.index)
    for (const name in base.attributes) this.geometry.setAttribute(name,base.getAttribute(name))
    this.geometry.instanceCount=0
    this.mesh=new Mesh(this.geometry,material)
    this.mesh.frustumCulled=false
    scene.add(this.mesh)
  }
  add(a:Animal,x:number,z:number,size:number,stretchOrKind:number,wetOrSwivel:number) {
    const i=this.geometry.instanceCount++
    this.at.setXYZW(i,x,a.y,z,size)
    this.frame.setXYZW(i,sin(a.yaw),cos(a.yaw),a.slopeX,a.slopeZ)
    this.gait.setXYZW(i,a.step*a.along,a.swing,a.jump,stretchOrKind)
    this.surface.setXYZW(i,Number(a.onBed),wetOrSwivel,a.skim,a.step*a.across)
    return i
  }
  finish() {
    this.mesh.visible=this.geometry.instanceCount>0
    if (this.mesh.visible) this.at.needsUpdate=this.frame.needsUpdate=this.gait.needsUpdate=this.surface.needsUpdate=true
  }
}

class Coat extends Batch {
  readonly head=this.channel('iHead')
  readonly life=this.channel('iLife')
  readonly mark=this.channel('iMark')
  readonly rig=this.channel('iRig')
  readonly stain=this.channel('iStain')
  fur?:Mesh<InstancedBufferGeometry>
  film?:Mesh<InstancedBufferGeometry>
  nearest=Infinity
  private readonly close:BufferAttribute
  private readonly distant:BufferAttribute
  private detailed=false

  constructor(scene:Scene,base:BufferGeometry,material:ShaderMaterial,distant:number[]) {
    super(scene,base,material)
    this.close=base.index!
    this.geometry.setIndex(distant)
    this.distant=this.geometry.index!
    // The reflected coat is seen through several mip levels of rough paint.
    // Keep the eyes, paws and silhouette, but don't draw its portrait mesh.
    this.mesh.onBeforeRender=()=>{
      this.geometry.setIndex(this.detailed && !material.uniforms.uMirror.value ? this.close : this.distant)
    }
  }

  // Fur and translucent parts share the body instance streams. Only the
  // close view pays for flyaways; the reflection retains the solid pile.
  attach(scene:Scene,base:BufferGeometry,material:ShaderMaterial) {
    const geometry=new InstancedBufferGeometry()
    geometry.setIndex(base.index)
    for (const name in base.attributes) geometry.setAttribute(name,base.getAttribute(name))
    for (const name in this.geometry.attributes) if (name.startsWith('i') && name!=='ink')
      geometry.setAttribute(name,this.geometry.getAttribute(name))
    const mesh=new Mesh(geometry,material)
    mesh.frustumCulled=false
    scene.add(mesh)
    return mesh
  }

  finish() {
    super.finish()
    if (this.mesh.visible) {
      this.detailed=this.nearest<8.8
      this.head.needsUpdate=this.life.needsUpdate=this.mark.needsUpdate=this.rig.needsUpdate=true
      this.stain.needsUpdate=true
    }
    if (this.fur) {
      this.fur.visible=this.nearest<7.5
      this.fur.geometry.instanceCount=this.geometry.instanceCount
    }
    if (this.film) {
      this.film.visible=this.mesh.visible
      this.film.geometry.instanceCount=this.geometry.instanceCount
    }
    this.nearest=Infinity
  }
}

export class Critters {
  private readonly coats:Coat[]
  private readonly shade:Batch

  constructor(scene:Scene,uniforms:Record<string,IUniform>,lighting:string) {
    const material=new ShaderMaterial({uniforms,side:DoubleSide,vertexShader:ink+vertex,fragmentShader:lighting+fragment})
    const glaze=new ShaderMaterial({uniforms,side:DoubleSide,vertexShader:ink+vertex,fragmentShader:lighting+fragment,
      transparent:true,depthWrite:false,forceSinglePass:true})
    this.coats=rigs.map((_,kind)=>{
      const {body,distant,fur,film}=sculpt(kind), coat=new Coat(scene,body,material,distant)
      if (fur) {
        coat.fur=coat.attach(scene,fur,material)
        coat.fur.layers.set(2)
      }
      if (film) coat.film=coat.attach(scene,film,glaze)
      return coat
    })
    this.shade=new Batch(scene,new PlaneGeometry(2,2,8,8).rotateX(-PI/2),new ShaderMaterial({
      uniforms,defines:{CONTACT:1},vertexShader:ink+vertex,fragmentShader:lighting+fragment,
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    }))
    this.shade.mesh.layers.set(2)
  }

  begin() {
    for (const coat of this.coats) coat.geometry.instanceCount=0
    this.shade.geometry.instanceCount=0
  }

  show(a:Animal,walk:Pick<Walk,'camera'|'world'|'time'|'reduced'>,fade:number,target:boolean) {
    const {camera,world,time,reduced}=walk
    const x=a.x-world.origin.x, z=a.z-world.origin.z
    // Cull only outside the horizontal aperture shared with the reflected
    // camera. A tall hill can put only the reflection on screen.
    const p=camera.matrixWorldInverse.elements, dx=x-camera.position.x, dz=z-camera.position.z
    const dy=a.y+.55-camera.position.y, side=p[0]*dx+p[4]*dy+p[8]*dz
    const depth=-(p[2]*dx+p[6]*dy+p[10]*dz), aperture=1/camera.projectionMatrix.elements[0]
    const extent=2.45+abs(p[6])*abs(dy)*2
    if (depth+extent<0 || abs(side)>(depth+extent)*aperture+extent) return

    const t=time+a.phase, age=a.petAge, pace=a.pace, scale=a.size*fade
    const motion=reduced ? .22 : 1
    const delight=age<1.9 ? sin(PI*age/1.9) : 0
    const joy=delight*motion
    const squish=exp(-((age-.11)**2)*174)+.63*exp(-((age-.72)**2)*137)
    const {kind,swing,pop,soak,interest}=a, rig=rigs[kind]
    const pup=kind===3, fawn=kind===5, hop=kind===0 || kind===6
    const step=sin(a.stride)*pace*(1-.92*a.skim), turn=a.turn*pace
    // Single compression per bound, two per trot. Pressure peaks just
    // *after* contact; the eyes stay much steadier than the soft barrel.
    const load=hop ? .034*swing-.046*step :
      (kind===2 ? .013 : kind===4 ? .028 : .042)*(swing*swing-step*step+.87*step*swing)
    const recoil=age>.72 && age<1.9 ? sin((age-.72)*19)*exp(-5*(age-.72)) : 0
    const breath=t*(1.93+.11*kind+.34*a.dye)+.24*sin(t*.93)
    const inhale=.028*(1-.7*pace)*sin(breath)
    const stretch=1+motion*(inhale-.158*squish+.064*recoil+load)+.081*pop
    const coat=this.coats[kind]
    coat.nearest=min(coat.nearest,hypot(dx,dy,dz)/scale)
    const i=coat.add(a,x,z,scale,stretch,soak.wet)
    const listen=max(0,cos(1.57*t+.46*sin(t*1.13)))**6
    const flick=listen*sin(8.6*t+a.phase)
    const glance=sin(t*(.83+.048*kind)+.51*cos(1.37*t))
    const tilt=motion*(glance*(.063+(pup ? .266 : .148)*interest)+
      (kind===4 ? .124 : .049)*swing-.132*turn)+.172*joy*sin(11*age)
    const nod=.066+.245*interest+motion*(.043*sin(breath-.68)+.043*step-.56*load-.28*a.sniff)+.157*joy
    const shut=max(0,min(1,1.22-abs(sin((.748+.099*a.dye)*t+.17*sin(1.34*t)))*10))
    const smile=age<1.55 ? min(1,age*9,(1.55-age)*4) : 0
    coat.head.setXYZW(i,tilt,nod,a.look+.131*glance*(1-interest)*motion,max(shut*shut*(3-2*shut),smile))
    const wag=pup ? (.36+.33*interest)*sin(10.2*t) :
      kind===7 ? .31*sin(1.97*t) : kind===2 ? .14*sin(2.6*t) : .213*sin(t*(2.2+.17*kind))
    // A negative heart age previews the next pet. Let a real heart finish
    // floating away before showing the invitation again.
    const heart=target && age>1.86 ? -1 : age
    const swivel=a.step*a.swivel
    coat.life.setXYZW(i,motion*(.082*sin(breath-1.09)+.19*flick+.107*swing-.12*step+.069*interest)-.38*joy,
      motion*(wag+(kind===2 ? .37 : .21)*swing-.18*step-.36*turn)+.51*joy*sin(14*age),heart,swivel)
    const flutter=fawn ? (.19+.37*pace+.16*delight)*sin(19*t+.53*sin(2.3*t)) :
      .139*flick+.061*glance-.14*turn
    coat.rig.setXYZW(i,rig[0],rig[1],rig[2],flutter*motion)
    coat.mark.setXYZW(i,a.dye,a.phase,delight,motion)
    coat.stain.setXYZW(i,soak.pigment.r,soak.pigment.g,soak.pigment.b,soak.stain)
    this.shade.add(a,x,z,scale,kind,swivel)
  }

  end() {
    for (const coat of this.coats) coat.finish()
    this.shade.finish()
  }
}
