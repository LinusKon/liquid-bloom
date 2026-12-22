import {
  DoubleSide, Mesh, ShaderMaterial, SphereGeometry, Vector4,
  type BufferGeometry, type IUniform, type Scene,
} from 'three'
import { Sculpture, TAU, type Point } from './sculpt'
import { hash } from './space'
import type { Walk } from './walk'
import ink from './glsl/ink.glsl?raw'
import light from './glsl/light.glsl?raw'
import opal from './glsl/grotto.frag.glsl?raw'
import surface from './glsl/grotto-surface.glsl?raw'
import volume from './glsl/grotto-volume.glsl?raw'

const { abs, cos, exp, max, min, PI, sin, sqrt } = Math
const bell = (x: number) => exp(-x*x)

// One continuous rolled shell. Its cross-section follows the inside of the
// gallery, turns round the far lip and returns over the roof. The two lower
// edges lift clear of the bed on opposite sides to make lateral entrances.
export function grotto(seed: number, i: number, j: number): BufferGeometry {
  const batch = new Sculpture()
  const phase = (hash(seed,i,j) % 65536)*TAU/65536
  const front = 7.35, back = -9.14, rows = 56, roll = 10, half = rows+roll
  const axial = (t: number) => front+(back-front)*t
  const thickness: number[] = []

  function shell(u: number, z: number, side: number, curl=0, record=false): Point {
    const a = PI*u, c = cos(a), s = sin(a)
    const first = bell((z-3.76)*.46), second = bell((z+5.53)*.42)
    const waist = bell((z+.55)*.65)
    const door = 4.26*bell((z-(c>0 ? 3.91 : -5.12))*.49)
    const flute = 4.8*a+.7*sin(.53*z+phase)+.32*z
    const rill = .31*sin(flute)+.185*sin(2.7*flute+phase)+.068*cos(5.3*flute+1.2*z)
    const width = 3.94+1.91*first+2.04*second-1.12*waist+.22*sin(.8*z+phase)
    const crown = 5.76+1.37*first+1.65*second-1.12*waist+.41*cos(.51*z+phase)
    const wall = 1.52+.36*sin(flute+.82)+.63*c*c+.56*(1-s)+.28*cos(1.71*z+2.*a)
    // The thickness of the light path falls to a thin, rounded edge at the
    // mouth. Keep it attached to the vertex through subsequent brush pulls.
    if (record) thickness.push(wall*(1-.87*abs(curl)))
    const rib = rill+wall*side+.17*sin(1.95*z+3*a)+.16*abs(curl)
    const x = c*(width+rib)+.47*sin(z*.46+phase)+s*(.82*cos(a*2.7+.34*z)+.4)
    const y = 2.38+(crown+rib+.68*c)*s+door*(1-s)-.25*sin(PI*side)*(1-s)
    const depth = z+.39*sin(3*a+.29*z+phase)+.31*cos(6*a-.17*z)+curl*(1.03+.22*cos(5*a+phase))
    return [x,y,depth]
  }

  batch.patch(76,2*half,[5,phase,0,0],(u,v) => {
    const k = Math.round(v*2*half)
    if (k<=rows) return shell(u,axial(k/rows),0,0,true)
    if (k<half) {
      const a = PI*(k-rows)/roll
      return shell(u,back,.5-.5*cos(a),-sin(a),true)
    }
    if (k<=half+rows) return shell(u,axial(1-(k-half)/rows),1,0,true)
    const a = PI*(k-half-rows)/roll
    return shell(u,front,.5+.5*cos(a),sin(a),true)
  },true)
  for (const end of [0,1]) {
    batch.patch(rows,10,[5,phase,0,0],(u,v) => shell(end,axial(u),v,0,true))
  }

  // Loops of nacre pinched out of the rolled edge of each doorway. The rings
  // continue down into the bed instead of ending in exposed tube crosscuts.
  function collar(z: number, side: number, curl: number, r: number, fire: number) {
    const spine: Point[] = [], radii: number[] = []
    for (let k=0;k<=40;k++) {
      const u=k/40
      spine.push(shell(u,z,side,curl))
      radii.push(r*(1+.28*sin(u*22+phase)+.18*cos(u*47-2*phase)))
    }
    batch.strand(spine,radii,[5,phase+z,fire,2*r],86,10)
  }
  collar(front,.23,.955,.22,.92)
  collar(front,.62,1.02,.12,-.64)
  collar(-.55,-.026,0,.24,-.93)
  collar(-8.71,-.078,0,.23,1)
  collar(back,.38,-1,.19,.82)

  // Resin is a liquid thread, not a post: it can be pulled, rings on contact
  // and yields to shoulders and camera rays. A few necks end in a heavy drop.
  function pour(u: number, z: number, rim: boolean, fire: number, radius: number, short=0) {
    const id = phase+u*28+z
    const [x,y,d] = shell(u,z,rim ? .21 : 0,rim ? .86 : 0)
    const end = short ? y-short : 2.72
    const lean = .24*sin(id)+.1*cos(id*3)
    batch.patch(22,9,[7,id,fire,2*radius],(t,v) => {
      const a = TAU*v+.4*sin(4*t+id)
      const r = radius*(.42+1.46*bell(t*6)+.69*bell((t-1)*8)+.08*sin(17*t+id))
      return [x+t*lean+cos(a)*r,y+.24+(end-y-.24)*t,d+.07*sin(5*t+id)+sin(a)*r]
    },true)
    if (short) batch.bead([x+lean,end,d+.07*sin(5+id)],radius*1.53,radius*2.24,[3,id,fire,radius*3],.38)
  }
  for (let k=0;k<5;k++) {
    pour(.185+.022*k,front,true,-1,.098+.068*cos(2.7*k))
    pour(.738+.022*k,front,true,1,.12+.069*sin(4*k))
    pour(.19+.026*k,-5.31,false,.88,.14+.07*cos(4*k))
    pour(.715+.027*k,2.6,false,-.9,.095+.054*sin(2*k))
  }
  for (let k=0;k<9;k++) {
    pour(.314+.047*k,front,true,k<4 ? -.77 : .82,.068+.08*bell((k-6)*.71),.34+.72*bell((k-6)*.83)+.23*sin(2.7*k))
  }

  // A family of twisted, hollow-looking flame fins, from the upturned tips
  // outside the gate down to little colonies under the liquid ceiling.
  function fan(x: number, z: number, scale: number, fire: number) {
    const side = Math.sign(x)
    for (let k=0;k<6;k++) {
      const f=k/5, id=phase+z+3.91*k
      const h=scale*(.54+.48*sin(PI*f)+.12*cos(id))
      const width=.135*scale*(.71+.24*cos(id))
      batch.patch(19,11,[5,id,fire,width*1.4],(u,v) => {
        const a=TAU*v+u*1.83+.42*sin(id)
        const r=width*sqrt(max(0,1-u*u))*(.74+.38*sin(PI*u)+.11*cos(4*a+u*6))
        const reach=scale*((f-.29)*(.42+.43*u)+.23*sin(3.9*u+f))
        return [x+side*reach+r*cos(a),2.66+h*u,z+scale*(.18*cos(id)+.18*u*u)+.62*r*sin(a)]
      },true)
    }
  }
  fan(-5.68,7.69,5.27,.78)
  fan(5.96,7.11,3.79,-.86)
  fan(-3.64,-3.55,2.03,-1)
  fan(3.54,1.41,1.66,.97)
  fan(3.78,-7.4,2.85,.78)
  fan(-4.83,-9.4,3.64,-.9)
  const geometry = batch.geometry()
  const pigment = geometry.getAttribute('ink')
  for (let k=0;k<thickness.length;k++) pigment.setW(k,thickness[k])
  return geometry
}

// Keep the exact sculpt vertex (including pressure, plucks, distant sinking
// and the shadow pass). Only the optical treatment differs from ordinary ink.
export function opalMaterial(base: ShaderMaterial): ShaderMaterial {
  return new ShaderMaterial({
    uniforms:base.uniforms, side:DoubleSide, vertexShader:base.vertexShader, fragmentShader:ink+light+opal,
  })
}

// A change of water level changes both the visible meniscus and the analytic
// volume clipped against the opaque depth in the final pass. Coordinates here
// and in the camera matrices are always relative to the same floating origin.
const pool = `
uniform vec4 uBath;
const vec3 bathCenter = vec3(0.,2.45,0.);
vec3 bathRadii() { return vec3(4.96-.38*(uBath.y-4.9),uBath.y,7.84); }
`
export const bath = pool+volume

export class Immersion {
  private readonly tide = new Vector4(0,4.9,0,0)
  private readonly film: Mesh

  constructor(scene: Scene, uniforms: Record<string,IUniform>, lighting: string, resolve: Mesh['onBeforeRender']) {
    uniforms.uBath = {value:this.tide}
    const material = new ShaderMaterial({
      uniforms, depthWrite:false,
      vertexShader:pool+`
        varying vec3 vPoint, vSurface;
        varying vec2 vFocal;
        varying float vInside, vCrossing;
        void main() {
          vFocal=vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
          vec3 r=bathRadii(), eye=(cameraPosition-modelMatrix[3].xyz)/r;
          float signedGap=length(eye)-1.;
          vInside=1.-step(0.,signedGap);
          vCrossing=smoothstep(0.,.064,abs(signedGap));
          // Reverse winding from inside the bath: one interface per ray.
          vec3 unit=position;
          if (vInside>.5) unit.x=-unit.x;
          vPoint=unit*r;
          vSurface=unit/r;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(vPoint,1.);
        }`,
      fragmentShader:lighting+pool+surface,
    })
    const geometry = new SphereGeometry(1,80,48)
    geometry.computeBoundingSphere()
    geometry.boundingSphere!.radius=8
    this.film = new Mesh(geometry,material)
    this.film.visible=false
    this.film.layers.set(2)
    this.film.renderOrder=6.5
    this.film.onBeforeRender=resolve
    scene.add(this.film)
  }

  update(walk: Walk) {
    const {world, camera:{position:eye}} = walk
    const {tide,film} = this
    // Only the local bath needs refraction. Fade the interface at a distance,
    // including at an equidistant hand-off between neighbouring grotto cells.
    let nearest=32*32, next=Infinity
    for (const cell of world.cells.values()) {
      if (cell.site!=='grotto') continue
      const x=cell.x-world.origin.x, z=cell.z-world.origin.z-1.96
      const dx=x-eye.x, dz=z-eye.z, d=dx*dx+dz*dz
      if (d<nearest) {
        next=nearest; nearest=d
        tide.x=x; tide.z=z
      } else if (d<next) next=d
    }
    tide.w=min(1,(32*32-nearest)/400,(next-nearest)/180)
    film.visible=tide.w>0
    if (!film.visible) return
    tide.y=4.9+(walk.reduced ? 0 : .104*sin(.53*walk.time)+.047*sin(1.38*walk.time))
    film.position.set(tide.x,2.45,tide.z)
  }
}
