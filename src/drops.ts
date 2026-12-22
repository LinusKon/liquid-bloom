import {
  AdditiveBlending, BufferGeometry, Color, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute, InstancedMesh,
  Matrix4, Mesh, Points, Quaternion, ShaderMaterial, SphereGeometry, Vector3, type IUniform, type Vector2, type Vector4,
} from 'three'
import { SPRINT_SPEED, WALK_SPEED, type Contact } from './contact'
import { FALL_Z, pendants } from './flower'
import type { Walk } from './walk'

const up = new Vector3(0,1,0)
const inks = [0x25eeff, 0xea39ff, 0xff6771, 0xffb12b, 0x8585ca, 0xdba889, 0x10111a, 0xfffdf6].map(c => new Color(c))
const slots = 8, beads = 17, strands = 3, wakes = 16, flecks = 8
// Independent rings: a long skid can't displace a splash, nectar or seam bead.
const capacity = slots * (beads + strands) + wakes + flecks + 2
const lifetime = .65

const start = new Vector3(), travel = new Vector3()

// Both kinds of spray and the carried pearl use the same first solid triangle.
// Move only the endpoint to contact. The launch point and all stored particle
// positions stay absolute, even if the camera changed cells during the flight.
export function sweepDrop(walk: Walk, from: Vector3, to: Vector3) {
  const {origin,shore} = walk.world
  const distance = travel.subVectors(to,from).length()
  if (distance<1e-7) return
  shore.cast(start.subVectors(from,origin),travel.divideScalar(distance),distance+.00001,'solid')
  if (!shore.target) return
  to.addVectors(origin,shore.point)
  return shore.target.kind
}

// A detached tip can pass its nominal return time over a ledge. Keep it
// visible until the sweep hits, then draw the last shrinking cap in place.
class Flight {
  private readonly last = new Vector3()
  private joined = Infinity
  private launched = false

  reset() {
    this.launched = false
    this.joined = Infinity
  }

  advance(walk: Walk, p: Vector3, time: number, vx: number, vz: number, vy: number, size: number) {
    if (this.joined===Infinity) {
      const hit = this.launched && sweepDrop(walk,this.last,p)
      this.last.copy(p)
      this.launched = true
      if (!hit) return 1
      this.joined = time
      if (hit==='bed' && size>=.045 && vy<-.38 && walk.world.shore.normal.y>0) {
        const impact = Math.min(.34,size*(1.1-.52*vy))
        walk.paint.stamp('spray',p.x,p.y,p.z,vx,vz,.14+1.4*size,impact)
      }
    }
    p.copy(this.last)
    return Math.max(0,1-(time-this.joined)/.095)
  }
}

// A transverse cut through a rolled lip. The buried skirts reach down into
// the lacquer even where the ground undulates between two measured contacts.
const lip = [
  [-1,-.35],[-.75,.24],[-.47,.51],[-.33,.82],[-.23,.96],[-.08,1],
  [.09,.96],[.24,.78],[.44,.43],[.78,.18],[1,-.35],
]
// Same indexed strips for slide banks and torn, curling sheets of splash.
const rows = 4, cols = lip.length, fanTiles = 8
const vertices = (2*wakes*2 + slots*strands*fanTiles)*rows*cols

class Splash {
  born = -Infinity
  end = -Infinity
  x = 0
  y = 0
  z = 0
  sx = 0
  sz = 0
  windX = 0
  windZ = 0
  heading = 0
  phase = 0
  radius = 0
  height = 0
  duration = 0
  wings = 0
  lift = false
  count = 0
  readonly drops = Array.from({length:beads}, () => ({
    x:0,z:0,vx:0,vz:0,delay:0,arc:0,radius:0,thread:false,shade:0,duration:0,
    flight:new Flight(),
  }))
}

// Normalised radius shared by the rolled sheet and its receding ligaments.
function fanReach(lift: boolean, advance: number) {
  return .53+advance*(lift ? .35 : .94)
}

// The detached drops carry the same folded colour as the sheets they left.
const marble = `
  vec3 raisedPaint(vec3 pos, vec2 q, out float s) {
    vec2 region = province(pos.xz);
    vec2 curl = n4(q+vec2(uTime*.48,0.)).xy;
    s = .61*q.y+.16*curl.x+.078*sin(2.*q.x+curl.y*4.)+.036*sin(5.*q.y+q.x);
    vec3 ink = mix(paint(0.,s),paint(7.,s+.18),.42+.36*sin(q.x+q.y));
    ink = mix(ink,localPaint(region,3.,s),region.y);
    ink = mix(ink,paint(6.,s+.07),.23+.14*curl.y);
    return ink+vec3(.43,.32,.24)*thread(1.95*s+.17*curl.y,.019);
  }`

class Sample {
  readonly flight = new Flight()
  born = -Infinity
  x = 0
  y = 0
  z = 0
  fx = 0
  fz = 0
  grade = 0
  cross = 0
  force = 0
  radius = 0
  distance = 0
  speed = 0
  flick = 0
  linked = false
}

class Banks {
  readonly mesh: Mesh
  private readonly position = new Float32BufferAttribute(new Float32Array(vertices*3),3).setUsage(DynamicDrawUsage)
  private readonly normal = new Float32BufferAttribute(new Float32Array(vertices*3),3).setUsage(DynamicDrawUsage)
  private readonly dye = new Float32BufferAttribute(new Float32Array(vertices*2),2).setUsage(DynamicDrawUsage)
  private cursor = 0

  constructor(uniforms: Record<string,IUniform>, lighting: string) {
    const geometry = new BufferGeometry()
    const indices: number[] = []
    for (let i=0; i<vertices; i+=rows*cols) {
      for (let j=1; j<rows; j++) for (let k=1; k<cols; k++) {
        const v = i+j*cols+k
        indices.push(v-cols-1,v-cols,v-1,v-1,v-cols,v)
      }
    }
    geometry.setIndex(indices)
    geometry.setAttribute('position',this.position)
    geometry.setAttribute('normal',this.normal)
    geometry.setAttribute('uv',this.dye)
    this.mesh = new Mesh(geometry,new ShaderMaterial({
      uniforms,
      vertexShader: `varying vec3 vPos, vNormal;
        varying vec2 vDye;
        void main() {
          vPos = position;
          vNormal = normal;
          vDye = uv;
          gl_Position = projectionMatrix*viewMatrix*vec4(position,1.);
        }`,
      fragmentShader: lighting+marble+`
        varying vec3 vPos, vNormal;
        varying vec2 vDye;
        void main() {
          vec3 v = normalize(cameraPosition-vPos);
          float s;
          vec3 ink = raisedPaint(vPos,vDye*vec2(.48,1.4),s);
          vec3 n = relief(vPos,normalize(vNormal),.003*sin(19.*s));
          vec3 c = varnish(ink,n,v,vPos,1.27,s)+.29*ink;
          gl_FragColor = vec4(c,1.);
        }`,
    }))
    this.mesh.frustumCulled = false
    this.mesh.visible = false
  }

  // Each span joins successive measured positions; only the two short end
  // caps extrapolate along the tangent. Opposite banks share the path, not
  // the timing of their folds or the colours carried up from the bed.
  span(a: Sample, b: Sample, cap: number, time: number, origin: Vector3) {
    for (let side=-1; side<=1; side+=2) {
      for (let j=0; j<rows; j++) {
        const t = j/(rows-1), l = 1-t
        const age = time-a.born*l-b.born*t, u = age/lifetime
        const length = cap<0 ? -.67*l : cap>0 ? (.18+Math.min(.39,age*b.speed))*t : 0
        const end = cap<0 ? t : cap>0 ? l : 1
        const fx = a.fx*l+b.fx*t, fz = a.fz*l+b.fz*t
        const grade = a.grade*l+b.grade*t, cross = a.cross*l+b.cross*t
        const x = (a.x-origin.x)*l+(b.x-origin.x)*t+fx*length
        const z = (a.z-origin.z)*l+(b.z-origin.z)*t+fz*length
        const y = a.y*l+b.y*t-origin.y+grade*length
        const s = a.distance*l+b.distance*t+length
        const fold = .56*Math.sin(s*2.19-4*u+side*1.4)+.44*Math.cos(s*3.7+2*u-side*.9)
        const curl = Math.max(0,fold)**3
        const fade = (1-u*u)*end*(a.force*l+b.force*t)
        const crest = fade*(.24+.11*Math.sin(u*4.4)+.082*fold+.19*curl)
        const width = .16+.21*fade+.052*fold
        const offset = .63*(a.radius*l+b.radius*t)+.69*u+.085*fold+.07*end
        for (let k=0; k<cols; k++) {
          const cut = lip[side>0 ? k : cols-1-k]
          const h = cut[1]
          const lateral = side*(offset+width*cut[0]+fade*h*h*(.1*fold+.15*curl))
          const height = y+cross*lateral+crest*h-.057-.12*(1-end)
          this.position.setXYZ(this.cursor,x-fz*lateral,height,z+fx*lateral)
          this.dye.setXY(this.cursor++,s+.43*u,side*(1.2+.58*cut[0]+.09*fold))
        }
        for (let k=this.cursor-cols; k<this.cursor; k++) {
          const lo = Math.max(k-1,this.cursor-cols), hi = Math.min(k+1,this.cursor-1)
          const dx = this.position.getX(hi)-this.position.getX(lo)
          const dy = this.position.getY(hi)-this.position.getY(lo)
          const dz = this.position.getZ(hi)-this.position.getZ(lo)
          this.normal.setXYZ(k,dy*fz-dz*grade,dz*fx-dx*fz,dx*grade-dy*fx)
        }
      }
    }
  }

  // Sweep a rolled section through only part of a turn. Its rim overturns at
  // different rates along the cut; the two skirts stay in the contact plane.
  fan(p: Splash, wing: number, age: number, origin: Vector3) {
    const u = age/p.duration
    const phase = p.phase+wing*2.7
    const extent = (wing===0 ? 2.03 : wing===1 ? 1.64 : 1.32)+.24*Math.sin(phase)
    const tiles = p.wings===1 ? 4 : fanTiles
    const first = this.cursor
    const localX = p.x-origin.x+p.windX*age, localZ = p.z-origin.z+p.windZ*age
    const localY = p.y-origin.y+(p.sx*p.windX+p.sz*p.windZ)*age
    const advance = u*(2-u)
    const reach = p.radius*fanReach(p.lift,advance)
    const height = p.height*(wing===0 ? 1 : wing===1 ? .78 : .48)
    const heading = p.heading+wing*2.49+.14*Math.sin(phase+2*u)
    for (let j=0; j<tiles*rows; j++) {
      const t = (j-Math.floor(j/rows))/(tiles*(rows-1))
      const angle = heading+(.5-t)*extent
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const fold = .69*Math.sin(phase+9*t-4*u)+.31*Math.sin(phase*3+15*t+5*u)
      const taper = 4*t*(1-t)
      const life = Math.min(1,u*(1.14+.16*fold+.07*wing))
      const kick = (1-life)**2*(.32+6*life)*taper
      const rise = height*kick*(.93+.22*fold)
      const radius = reach*(1+.102*fold)
      const width = p.radius*(.21+.285*kick)
      const over = rise*(.196+.275*advance+.135*fold)
      // Polar distance is measured on the slope, not in horizontal projection.
      const grade = dx*p.sx+dz*p.sz, scale = 1/Math.sqrt(1+grade*grade)
      for (let k=0; k<cols; k++) {
        const cut = lip[k][0], h = lip[k][1]
        const r = (radius+width*cut+over*h*h)*scale
        const y = localY+r*grade+rise*h-.047-.11*(1-taper)-.12*life**4
        this.position.setXYZ(this.cursor,localX+dx*r,y,localZ+dz*r)
        this.dye.setXY(this.cursor++,phase+3.8*t+.41*u,.47*cut+.17*h+.19*fold+.21*u)
      }
    }
    // Differentiate across tiles as well as along the rolled edge. The last
    // row of each tile is repeated at the start of the next one.
    const pos = this.position
    for (let j=0; j<tiles*rows; j++) {
      const before = j===0 ? 0 : j%rows===0 ? 2*cols : cols
      const after = j===tiles*rows-1 ? 0 : j%rows===rows-1 ? 2*cols : cols
      for (let k=0; k<cols; k++) {
        const i = first+j*cols+k
        const a = k===0 ? i : i-1, b = k===cols-1 ? i : i+1
        const x = pos.getX(b)-pos.getX(a), y = pos.getY(b)-pos.getY(a), z = pos.getZ(b)-pos.getZ(a)
        const dx = pos.getX(i+after)-pos.getX(i-before)
        const dy = pos.getY(i+after)-pos.getY(i-before)
        const dz = pos.getZ(i+after)-pos.getZ(i-before)
        this.normal.setXYZ(i,y*dz-z*dy,z*dx-x*dz,x*dy-y*dx)
      }
    }
  }

  finish() {
    this.mesh.visible = this.cursor>0
    if (!this.cursor) return
    this.mesh.geometry.setDrawRange(0,this.cursor/(rows*cols)*(rows-1)*(cols-1)*6)
    this.position.addUpdateRange(0,3*this.cursor)
    this.normal.addUpdateRange(0,3*this.cursor)
    this.dye.addUpdateRange(0,2*this.cursor)
    this.position.needsUpdate = this.normal.needsUpdate = this.dye.needsUpdate = true
    this.cursor = 0
  }
}

export class Drops {
  readonly mesh: InstancedMesh
  private cursor = 0
  private time = 0
  private next = 0
  private release = 1.9
  private readonly previous = new Vector3()
  private seamX = 0
  private releasedAt = Infinity
  private readonly center = new Vector3()
  private readonly extent = new Vector3()
  private readonly spin = new Quaternion()
  private readonly matrix = new Matrix4()
  private readonly dir = new Vector3()
  private readonly curve = new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  private readonly splashes = Array.from({length:slots},() => new Splash())
  private readonly pigment = Array.from({length:flecks},() => ({
    born:-Infinity, x:0,y:0,z:0, vx:0,vy:0,vz:0, radius:0, shade:0, flight:new Flight(),
  }))
  private fleck = 0
  private untilShed = .8
  private readonly drive: Vector4
  private neck?: Splash
  private ankleX = 0
  private ankleZ = 0

  private crest = 0
  private readonly wake = Array.from({length:wakes},() => new Sample())
  private readonly banks: Banks
  private nextFlick = 0
  private readonly origin: Vector3

  constructor(uniforms: Record<string, IUniform>, lighting: string, origin: Vector3) {
    this.origin = origin
    this.drive = uniforms.uDrive.value
    const shape = new SphereGeometry(1,10,12)
    shape.setAttribute('curve',this.curve)
    this.mesh = new InstancedMesh(shape,new ShaderMaterial({
      uniforms,
      vertexShader: `varying vec3 vPos, vNormal;
        varying vec4 vColor;
        uniform vec3 uLeftFoot, uRightFoot;
        attribute vec4 curve;
        varying vec2 vDye;
        void main() {
          // W: pear bias below one, either sole at +/-1, splash ligament
          // at 2..3, or the walker's own pigment at 4 + pear bias.
          vColor = vec4(instanceColor,step(4.,curve.w));
          vDye = position.xy*vec2(.77,.52)+position.z*vec2(.4,-.24)+vColor.rg;
          if (abs(curve.w)==1.) {
            // Evaluate both halves of the pulled neck on one curve. The
            // current sole uniforms are written *after* the particle update.
            vec3 base = instanceMatrix[3].xyz;
            vec3 d = (curve.w<0. ? uLeftFoot : uRightFoot)-base+vec3(0.,.036,0.);
            float u = mix(curve.x,curve.y,.5+.5*position.y);
            vec3 bend = vec3(-.22*d.x+.045*curve.w,-.1*abs(d.y),-.22*d.z);
            vec3 tangent = d+4.*(1.-2.*u)*bend;
            float speed = length(tangent);
            vec3 axis = speed>.0001 ? tangent/speed : vec3(0.,1.,0.);
            // A continuous frame around the up vector: no seam when a
            // sprint bends the upper rings almost parallel to the ground.
            float signY = axis.y<0. ? -1. : 1.;
            vec3 x = vec3(1.,0.,0.)-axis.x*(axis+vec3(0.,signY,0.))/(1.+abs(axis.y));
            vec3 z = cross(x,axis);
            float waist = 2.*u-1.;
            float r = instanceMatrix[0].x*(.52+1.41*waist*waist+.31*curve.z);
            float dr = instanceMatrix[0].x*5.64*waist;
            vPos = base+u*d+4.*u*(1.-u)*bend+r*(x*position.x+z*position.z);
            float stretch = max(.00001,.5*(curve.y-curve.x)*speed);
            float axial = normal.y-dr*dot(normal.xz,position.xz)/max(speed,.0001);
            vNormal = normalize((x*normal.x+z*normal.z)*stretch+axis*r*axial);
            vDye.y = u*1.43+vColor.g;
          } else {
            float y = position.y;
            float slope = curve.w-4.*vColor.a;
            float radius = 1.+slope*y;
            if (slope>=2.) {
              // A thin spot migrates towards the bead. As it breaks, the
              // remaining paint gathers in the free end of the lower strand.
              float age = curve.w-2.;
              float x = y-.12-.42*age;
              float pinch = (.26+.62*age)*exp(-4.8*x*x);
              radius = 1.+.47*y*y-pinch;
              slope = .94*y+9.6*x*pinch;
            }
            mat3 axes = mat3(instanceMatrix);
            vec3 radial = axes[0]*position.x+axes[2]*position.z;
            vPos = instanceMatrix[3].xyz+radius*radial+y*axes[1]+curve.xyz*(1.-y*y);
            axes[1] += slope*radial-2.*y*curve.xyz;
            axes[0] *= radius;
            axes[2] *= radius;
            mat3 cofactor = mat3(cross(axes[1],axes[2]),cross(axes[2],axes[0]),cross(axes[0],axes[1]));
            vNormal = normalize(cofactor*normal);
          }
          gl_Position = projectionMatrix * viewMatrix * vec4(vPos,1.);
        }`,
      fragmentShader: lighting+marble+`
        varying vec3 vPos, vNormal;
        varying vec4 vColor;
        varying vec2 vDye;
        void main() {
          vec3 v = normalize(cameraPosition-vPos);
          vec3 n = normalize(vNormal);
          float s;
          vec3 ink = mix(raisedPaint(vPos,vDye,s),vColor.rgb,.29+.71*vColor.a);
          vec3 c = varnish(ink,n,v,vPos,1.34,s);
          c += ink*(.32+.42*max(0.,-n.y));
          c += vec3(1.35,1.17,.93)*pow(sat(dot(n,normalize(v+vec3(.42,.66,.13)))),54.);
          // Keep even the tiniest ink beads out of the camera streaks.
          gl_FragColor=vec4(c,mix(1.,uMirror,vColor.a));
        }`,
    }),capacity)
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    this.mesh.setColorAt(0,inks[3])
    this.mesh.instanceColor!.setUsage(DynamicDrawUsage)
    this.mesh.count = 0
    this.banks = new Banks(uniforms,lighting)
    this.mesh.add(this.banks.mesh)
  }

  reset() {
    this.neck = undefined
    for (const p of this.splashes) p.end = -Infinity
    for (const p of this.wake) {
      p.born = -Infinity
      p.distance = 0
    }
    this.nextFlick = 0
    for (const p of this.pigment) p.born = -Infinity
    this.untilShed = .8
    this.mesh.count = 0
    this.banks.mesh.visible = false
    this.releasedAt = Infinity
    this.release = this.time+1.9
    this.next = 0
  }

  burst(at: Contact, power: number, slope: Vector2) {
    // A low ceiling can bring us back before the previous neck has snapped.
    this.neck = undefined
    this.pour(at,Math.abs(power),power<0 ? 0 : 1,slope,power)
  }

  splash(at: Contact, strength: number, color: number, slope?: Vector2) {
    this.pour(at,strength,color,slope,0)
  }

  private pour(at: Contact, strength: number, color: number, slope: Vector2 | undefined, power: number) {
    const p = this.splashes[this.cursor]
    this.cursor = (this.cursor+1)%slots
    const travel = Math.hypot(at.vx,at.vz)
    const speed = color<2 ? travel : 0
    const run = Math.min(1,Math.max(0,(speed-WALK_SPEED)/(SPRINT_SPEED-WALK_SPEED)))
    const land = power>0, lift = power<0
    const bearing = Math.atan2(this.drive.y,this.drive.x)
    p.born = this.time
    p.x = at.x; p.y = at.y; p.z = at.z
    p.sx = slope?.x ?? 0; p.sz = slope?.y ?? 0
    const grade = speed ? (p.sx*at.vx+p.sz*at.vz)/speed : 0
    // Brush casts can skip across metres in a frame. Limit the speed of the
    // released paint rather than flinging it off the chosen surface.
    const drift = .079/Math.max(Math.sqrt(1+grade*grade),travel/12)
    p.windX = at.vx*drift; p.windZ = at.vz*drift
    p.lift = lift
    if (lift) {
      this.neck = p
      this.ankleX = -.15*this.drive.y
      this.ankleZ = .15*this.drive.x
    }
    p.phase = Math.random()*6.283
    // Break the fan to either side of travel, leaving a window on the heels.
    const side = power ? (Math.random()<.5 ? 1 : -1) : (color ? 1 : -1)
    p.heading = bearing+side*(power ? 1.6-.36*run : 1.88)+.33*Math.sin(p.phase)
    p.wings = land ? strands : lift ? 2 : color<2 ? 1 : 0
    p.radius = at.radius*(power ? .81 : .64)
    p.height = land ? .29+(.58+.14*run)*strength : lift ? .52*strength : strength*(.29+.23*run)
    p.duration = land ? .52+.29*strength : lift ? .44 : .34+.12*run
    p.end = p.born+p.duration
    // Lift reserves four instances for the two pinching necks. Smaller
    // secondary beads gather around the fingers rather than forming a ring.
    p.count = land ? beads : lift ? beads-4 : color<2 ? 8+Math.round(4*run) : 10
    for (let i=0; i<p.count; i++) {
      const b = p.drops[i]
      const thread = i<(p.wings || 2)
      const wing = i%Math.max(1,p.wings)
      const a = p.wings ? p.heading+wing*2.49+(Math.random()-.5)*(thread ? .41 : 1.78) : p.phase+i*2.4
      const dx = Math.cos(a), dz = Math.sin(a)
      const grade = dx*p.sx+dz*p.sz
      const energy = strength*(thread ? 1.08-.09*wing : .54+Math.random()*.55)
      const scale = 1/Math.sqrt(1+grade*grade)
      const launch = p.radius*(thread ? .63 : .41+Math.random()*.56)*scale
      const spray = energy*(land ? 1.84 : lift ? .56 : .89+.49*run)*scale
      b.x = launch*dx
      b.z = launch*dz
      b.vx = dx*spray+p.windX
      b.vz = dz*spray+p.windZ
      b.delay = thread ? .014*wing : Math.random()*(land ? .105 : .052)
      b.arc = (land ? 1.13 : lift ? .61 : .27+.22*run)*energy**2
      b.duration = .16+.57*Math.sqrt(b.arc)
      p.end = Math.max(p.end,p.born+b.delay+b.duration+1.8)
      b.flight.reset()
      b.radius = energy*(thread ? (power ? .094 : .054+.026*run) : .018+Math.random()*(power ? .047 : .021))
      b.thread = thread
      b.shade = power ? (wing+4)%6 : i%5===4 ? 3 : color
    }
  }

  skim(at: Contact, strength: number, slope: Vector2) {
    const speed = Math.hypot(at.vx,at.vz)
    if (!speed) return
    const last = this.wake[(this.crest+wakes-1)%wakes]
    const p = this.wake[this.crest]
    this.crest = (this.crest+1)%wakes
    const span = Math.hypot(at.x-last.x,at.z-last.z)
    p.born = this.time
    p.x = at.x; p.y = at.y; p.z = at.z
    p.fx = at.vx/speed; p.fz = at.vz/speed
    p.speed = speed
    p.force = strength
    p.radius = at.radius
    p.grade = slope.x*p.fx+slope.y*p.fz
    p.cross = slope.y*p.fx-slope.x*p.fz
    p.linked = this.time-last.born<.18 && span<1.25 && Math.abs(at.y-last.y)<.35+span &&
      p.fx*last.fx+p.fz*last.fz>.45
    p.distance = last.distance+(p.linked ? span : 1)
    p.flick = 0
    if (p.distance>=this.nextFlick) {
      p.flick = (Math.random()<.5 ? 1 : -1)*(.65+.35*Math.random())
      p.flight.reset()
      this.nextFlick = p.distance+1.35+Math.random()*1.65
    }
  }

  private plumes(i: number, walk: Walk) {
    let prev: Sample | undefined
    for (let j=0; j<wakes; j++) {
      const p = this.wake[(this.crest+j)%wakes]
      const age = this.time-p.born
      if (age<lifetime) {
        if (prev && p.linked) this.banks.span(prev,p,0,this.time,this.origin)
        else {
          if (prev) this.banks.span(prev,prev,1,this.time,this.origin)
          this.banks.span(p,p,-1,this.time,this.origin)
        }
        prev = p
      }
      if (!p.flick || age>=1.6) continue
      const u = age/.45, size = Math.abs(p.flick)
      const across = Math.sign(p.flick)*(.43+.85*u*size)
      const along = .064*p.speed*u*(1-.48*u)
      const height = .072+4*u*(1-u)*size*.61
      this.center.set(p.x+along*p.fx-across*p.fz,p.y+along*p.grade+across*p.cross+height,
        p.z+along*p.fz+across*p.fx)
      const lateral = .85*p.flick/.45, forward = .064*p.speed*(1-.96*u)/.45
      const vx = forward*p.fx-lateral*p.fz, vz = forward*p.fz+lateral*p.fx
      const vy = forward*p.grade+lateral*p.cross+4*(1-2*u)*size*.61/.45
      const fade = p.flight.advance(walk,this.center,this.time,vx,vz,vy,.082*size)
      if (fade>0) this.place(i++,vx,vy,vz,.082*size*fade,1+.34*fade,p.flick<0 ? 4 : 5)
    }
    if (prev) this.banks.span(prev,prev,1,this.time,this.origin)
    this.banks.finish()
    return i
  }

  // Spend metres actually travelled, not input, stride phase or camera motion.
  // Once detached, each drop keeps a little of that velocity through a turn.
  private shed(i: number, walk: Walk, dt: number) {
    const { feet, motion, flight } = walk
    const { velocity, run, slide, bank } = motion
    const speed = velocity.length()
    if (!walk.reduced && speed>1) {
      this.untilShed -= speed*dt
      if (this.untilShed<=0) {
        this.untilShed += 1.65+1.6*Math.random()
        const p = this.pigment[this.fleck]
        p.shade = 6+(this.fleck&1)
        this.fleck = (this.fleck+1)%flecks
        const high = Math.random()<.55
        const side = Math.random()<.5+.33*bank ? -1 : 1
        const glide = slide*(1-flight.x)
        const across = side*.158+.084*glide
        const back = high ? .105-.21*run*(1-flight.x)-.13*flight.x : .123
        const height = high ? 1.22-.08*run-.26*glide+.093*flight.y : .51-.16*glide
        const {x:fx,y:fz} = this.drive
        p.x = feet.x-across*fz-back*fx
        p.y = feet.y+height
        p.z = feet.z+across*fx-back*fz
        const carry = .45+.22*Math.random(), toss = side*(1.05+.81*Math.random())
        p.vx = carry*velocity.x-toss*fz
        p.vy = 1.55+1.2*Math.random()+1.8*flight.y
        p.vz = carry*velocity.y+toss*fx
        p.radius = .037+.021*Math.random()
        p.born = this.time
        p.flight.reset()
      }
    }
    for (const p of this.pigment) {
      if (p.born===-Infinity) continue
      const t = this.time-p.born
      if (walk.reduced || t>=1.3) { p.born = -Infinity; continue }
      this.center.set(p.x+t*p.vx,p.y+t*(p.vy-8*t),p.z+t*p.vz)
      const vy = p.vy-16*t
      const fade = p.flight.advance(walk,this.center,this.time,p.vx,p.vz,vy,p.radius)
      if (!fade) { p.born = -Infinity; continue }
      const pull = Math.min(1,Math.abs(vy)*.23)*fade
      const r = p.radius*fade*Math.min(1,(1.3-t)*5)
      this.place(i++,p.vx,vy,p.vz,r,1+.29*pull,p.shade,4+.22*pull)
    }
    return i
  }

  private place(i: number, dx: number, dy: number, dz: number, r: number, h: number, ink: number, bias=0) {
    this.dir.set(dx,dy,dz).normalize()
    this.spin.setFromUnitVectors(up,this.dir)
    this.extent.set(r,r*h,r)
    this.matrix.compose(this.center.sub(this.origin),this.spin,this.extent)
    this.mesh.setMatrixAt(i,this.matrix)
    this.mesh.setColorAt(i,inks[ink])
    this.curve.setXYZW(i,0,0,0,bias)
  }

  private peel(i: number, p: Splash, age: number) {
    for (let side=-1; side<=1; side+=2) {
      const u = age/(side<0 ? .32 : .263)
      if (u>=1) continue
      // Overlap until the waist thins, then recoil to the two anchors.
      const recoil = Math.max(0,(u-.55)/.45)
      const split = .12*Math.max(0,1-u/.55)-.5*recoil*(2-recoil)
      const dx = side*this.ankleX, dz = side*this.ankleZ
      const radius = (.094-.047*u)*(1-recoil*recoil)
      for (let half=0; half<2; half++) {
        this.center.set(p.x+dx,p.y+dx*p.sx+dz*p.sz-.047,p.z+dz)
        this.place(i,0,1,0,radius,1,side<0 ? 4 : 5)
        this.curve.setXYZW(i++,half ? .5-split : 0,half ? 1 : .5+split,recoil,side)
      }
    }
    return i
  }

  closeSeam(x: number) {
    this.seamX = x
    this.releasedAt = this.time
  }

  private returns(walk: Walk, drip: Contact, impact: number) {
    const hit = sweepDrop(walk,this.previous,this.center)
    if (hit==='bed' && impact>drip.impact && walk.world.shore.normal.y>0) {
      drip.x = this.center.x; drip.y = this.center.y; drip.z = this.center.z
      drip.impact = impact
    }
    return !!hit
  }

  nectar(time: number, drip: Contact, walk: Walk) {
    const dt = time-this.time
    this.time = time
    let i = 0
    const t = time-this.release
    if (t >= 0 && !this.origin.x && !this.origin.z) {
      const [x,y,z] = pendants[this.next]
      this.center.set(x,y-4.38*t*t,z)
      // Clear the solid pendant itself before the nectar detaches.
      this.previous.set(x,y-Math.max(.31,4.38*Math.max(0,t-dt)**2),z)
      if (t>2.6 || (this.center.y<this.previous.y && this.returns(walk,drip,.57))) {
        this.next = (this.next+5)%pendants.length
        this.release = time+2.86+1.71*Math.sin(this.next*4.05)
      } else this.place(i++,0,-1,0,.079,1.24+.48*t,3,.31)
    }
    if (time >= this.releasedAt) {
      const age = time-this.releasedAt, before = Math.max(0,age-dt)
      this.center.set(this.seamX,2.58-4.5*age*age,FALL_Z+.13+.91*age)
      this.previous.set(this.seamX,2.58-4.5*before*before,FALL_Z+.13+.91*before)
      if (age>2.6 || this.returns(walk,drip,.79)) this.releasedAt = Infinity
      else this.place(i++,0,-1,0,.11,1.21+.8*age,3,.28)
    }
    for (const p of this.splashes) {
      if (time>=p.end) continue
      const age = time-p.born
      if (age<p.duration) {
        for (let j=0; j<p.wings; j++) this.banks.fan(p,j,age,this.origin)
      }
      if (p===this.neck && p.lift && age<.32) i = this.peel(i,p,age)
      const progress = Math.min(1,age/p.duration)
      const foot = p.wings ? fanReach(p.lift,progress*(2-progress))/.63 : 1
      let active = age<p.duration
      for (let j=0; j<p.count; j++) {
        const b = p.drops[j]
        const elapsed = age-b.delay
        if (elapsed<0) continue
        const u = elapsed/b.duration
        const x = b.x+elapsed*b.vx, z = b.z+elapsed*b.vz
        const extra = Math.max(0,elapsed-b.duration)
        const height = p.y+x*p.sx+z*p.sz+.018+4*u*(1-u)*b.arc-4.9*extra*extra
        this.center.set(p.x+x,height,p.z+z)
        const dy = (1-2*u)*4*b.arc/b.duration+b.vx*p.sx+b.vz*p.sz-9.8*extra
        const fade = b.flight.advance(walk,this.center,time,b.vx,b.vz,dy,b.radius)
        if (!fade) continue
        active = true
        // Stretch along the flight tangent without inflating the volume.
        // The head rounds off around the apex before pulling into a pear.
        const pull = Math.min(1,Math.abs(1-2*u))*fade
        const stretch = 1+.7*pull*pull
        const radius = b.radius*fade/Math.cbrt(stretch)
        this.place(i++,b.vx,dy,b.vz,radius,stretch,b.shade,.29*pull)
        if (b.thread && u<.71 && fade===1) {
          // Keep the lower end in the moving sheet, not at the launch site.
          // The bead continues on its arc when the filament snaps; only the
          // free end recoils, leaving the skirt rooted in the measured plane.
          const dx = x-b.x*foot-p.windX*age, dz = z-b.z*foot-p.windZ*age
          const h = .065+4*u*(1-u)*b.arc+dx*p.sx+dz*p.sz
          const pinch = Math.min(1,u/.46)
          const release = Math.max(0,(u-.46)/.25)
          const hold = (1-release)**2*(1+2*release)
          const mid = 1-.5*hold
          this.center.set(p.x+x-dx*mid,height-h*mid,p.z+z-dz*mid)
          const width = b.radius*(1.13-.53*pinch)
          const taper = Math.sqrt(hold)
          this.place(i,dx,h,dz,width*taper,.5*taper*Math.hypot(dx,h,dz)/width,b.shade)
          this.curve.setXYZW(i++,-.21*dx*hold,.1*h*hold,-.21*dz*hold,2+pinch*hold)
        }
      }
      if (!active) p.end = time
    }
    i = this.plumes(i,walk)
    i = this.shed(i,walk,dt)
    this.mesh.count = i
    if (i) {
      this.mesh.instanceMatrix.needsUpdate = true
      this.curve.needsUpdate = true
      this.mesh.instanceColor!.needsUpdate = true
    }
  }
}

// The column of air over an open air bloom: seeds that rise where one floats.
export function updraft(uniforms: Record<string,IUniform>) {
  const points: number[] = []
  for (let i=0; i<260; i++) {
    const a = 2.39996*i, r = .5+9.6*Math.sqrt((i*.61803399)%1)
    points.push(Math.cos(a)*r,(i*.47491)%1,Math.sin(a)*r)
  }
  const g = new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(points,3))
  return new Points(g,new ShaderMaterial({
    uniforms, blending: AdditiveBlending, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime, uHeight;
      uniform vec4 uAir;
      varying float vLight;
      void main() {
        float a=position.x*7.27+position.z*3.259;
        float u=fract(position.y+uTime*(.052+.03*sin(a)));
        vec3 p=uAir.xyz+vec3(position.x,.2+9.5*u,position.z)
              +vec3(.5,0.,.5)*sin(vec3(.63,0.,.51)*uTime+a+5.*u);
        vec4 eye=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        float z=max(1.,-eye.z);
        vLight=uAir.w*smoothstep(0.,.12,u)*(1.-smoothstep(.62,1.,u))*(.35+.65*sin(a)*sin(a));
        gl_PointSize=clamp(uHeight*.052*(.6+.4*sin(a*3.))/z,1.5,13.);
      }`,
    fragmentShader: `uniform vec3 uAirDye;
      varying float vLight;
      void main() {
        vec2 d=gl_PointCoord-.5;
        float r=dot(d,d);
        gl_FragColor=vec4(uAirDye*1.7+.35*exp(-90.*r),vLight*exp(-r*22.));
      }`,
  }))
}

export function pollen(uniforms: Record<string,IUniform>) {
  const points: number[] = []
  for (let i=0; i<640; i++) {
    const a = 2.39996*i, r = 1.02 + 14.2*((i*.61803399)%1)
    points.push(2.3+Math.cos(a)*r,.38+7.42*((i*.47491)%1),-1+Math.sin(a)*r)
  }
  const g = new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(points,3))
  return new Points(g,new ShaderMaterial({
    uniforms, blending: AdditiveBlending, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime, uHeight;
      uniform vec3 uWalker;
      varying float vLight;
      void main() {
        float a=position.x*37.27+position.z*13.259;
        vec3 p=position+.23*sin(vec3(.31,.43,.27)*uTime+vec3(a,a+1.,a*2.));
        p.xz += 32.*floor((uWalker.xz-p.xz)/32.+.5);
        // Recycle a vertical column around the walker instead of lifting
        // the whole cloud in lockstep with each climb or drop.
        p.y += 7.42*floor((uWalker.y+2.42-p.y)/7.42+.5);
        vec4 eye=viewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        float s=.5+.5*sin(a*.74+uTime*.92);
        float z=max(1.,-eye.z);
        vLight=s*s*smoothstep(.72,2.5,z)*(1.-smoothstep(10.,16.,length(p.xz-uWalker.xz)));
        vLight*=1.-smoothstep(2.85,3.71,abs(p.y-uWalker.y-2.42));
        gl_PointSize=clamp(uHeight*(.018+.039*s)/z,1.5,9.);
      }`,
    fragmentShader: `varying float vLight;
      void main() {
        vec2 d=gl_PointCoord-.5;
        float a=exp(-dot(d,d)*26.);
        gl_FragColor=vec4(vec3(2.4,1.45,.59),vLight*a);
      }`,
  }))
}
