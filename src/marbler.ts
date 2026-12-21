import { Group, MathUtils, Mesh, Quaternion, ShaderMaterial, Vector2, Vector3, Vector4, type IUniform } from 'three'
import { stance, strideLength } from './contact'
import { Sculpture, TAU } from './sculpt'
import vertexShader from './glsl/marbler.vert.glsl?raw'
import fragment from './glsl/marbler.frag.glsl?raw'

const { sin, cos, max, min, exp, floor } = Math
const { smoothstep } = MathUtils
const down = new Vector3(0,-1,0)

// Horizontal sections from sole to crown. Offsetting the centres lets a single
// unbroken cheek narrow, twist back on itself and lift into a painter's flick.
type Ring = [y:number, width:number, depth:number, z:number, x:number]

function figure() {
  const batch = new Sculpture()
  function loft(kind: number, side: number, sides: number, rings: Ring[]) {
    const count = (rings.length-1)*4
    const sections: number[][] = []
    for (let i = 0; i <= count; i++) {
      const j = min(floor(i/4),rings.length-2), t = i/4-j
      const a = rings[max(0,j-1)], b = rings[j], c = rings[j+1], d = rings[min(j+2,rings.length-1)]
      sections.push(b.map((v,k) => {
        const m = (c[k]-a[k])*.5, n = (d[k]-v)*.5, h = c[k]-v
        return v+t*(m+t*(3*h-2*m-n+t*(m+n-2*h)))
      }))
    }
    batch.patch(count,sides,[kind,side,0,0],(u,v) => {
      const [y,w,r,z,x] = sections[Math.round(u*count)]
      const angle = TAU*v, back = sin(angle)
      if (kind === 0) {
        // A high front hem for the stride, three trailing scallops behind.
        const hem = min(1,u*9)*(1-u)**2, fold = cos(5*angle+.6+u*5)+.5*sin(8*angle-u*3)
        const flare = 1+.094*fold*hem
        return [x+w*cos(angle)*flare,y-hem*(.065*back+.042*fold),z+r*back*flare]
      }
      return [x+w*cos(angle),y,z+r*back]
    },true)
  }

  loft(0,0,48,[
    [.35,0,0,.029,0], [.335,.17,.17,.048,0], [.344,.271,.251,.064,0],
    [.392,.302,.255,.069,0], [.535,.244,.197,.041,0], [.65,.213,.169,.013,0],
    [.737,.242,.18,0,0], [.803,.234,.175,-.011,0], [.884,.15,.126,-.016,0], [.91,0,0,0,0],
  ])
  loft(1,0,48,[
    [.818,0,0,-.049,0], [.834,.164,.153,-.045,0], [.894,.277,.248,-.038,0],
    [.997,.344,.308,-.027,0], [1.105,.346,.318,-.012,.006], [1.211,.3,.285,.014,.007],
    [1.291,.219,.214,.042,-.008], [1.354,.146,.151,.087,-.057],
    [1.402,.096,.102,.135,-.134], [1.441,.056,.059,.17,-.211],
    [1.489,.022,.026,.18,-.249], [1.524,0,0,.168,-.242],
  ])
  batch.bead([-.145,1.513,.156],.034,.044,[1,0,0,0],-.25)
  batch.bead([-.063,1.451,.131],.016,.02,[1,0,0,0])
  for (const side of [-1,1]) {
    const x = side*.15
    loft(2,side,24,[
      [-.01,0,0,-.04,x], [-.005,.087,.132,-.04,x], [.036,.113,.175,-.054,x],
      [.093,.108,.166,-.049,x], [.145,.085,.102,-.012,x], [.206,.068,.075,0,x],
      [.305,.084,.088,-.024,x*.92], [.417,.098,.104,0,x*.79], [.49,0,0,0,x*.79],
    ])
    const shoulder = side*.213
    loft(3,side,20,[
      [.318,0,0,-.024,shoulder], [.339,.062,.069,-.023,shoulder],
      [.406,.084,.087,-.013,shoulder], [.516,.06,.066,.022,shoulder],
      [.649,.078,.079,.019,shoulder], [.735,.088,.09,0,shoulder], [.81,0,0,0,shoulder],
    ])
  }
  return batch.geometry()
}

// During support the sole moves backwards at exactly the distance travelled.
// The recovery meets both ends of that line with matching velocity.
function step(foot: Vector4, cycle: number, pace: number, run: number, slide: number, lead: boolean,
  air: number, velocity: number) {
  const phase = cycle-floor(cycle), support = stance(run)
  const load = phase/support, t = max(0,(phase-support)/(1-support))
  // Round off the two extremes of the recovery instead of whipping the foot
  // past the other leg. Both the correction and its derivative vanish on contact.
  const arc = t*(1-t)
  const recover = t*t*(3-2*t)+(1.1+.75*run)*arc*arc*(1-2*t)
  const z = strideLength(run)*(phase-.5*support-recover)*pace
  const swing = 16*arc*arc
  const lift = (.133+.063*run)*swing*(1.47-.94*t)

  // Heel, flat, toe. Continue rolling through toe-off, then lead with the
  // knee while the toe hangs back. The heel is already descending at strike.
  const heel = .145-.078*run, toe = .26+.16*run, curl = .28+.19*run
  const roll = heel*(1-smoothstep(load,0,.32))-toe*smoothstep(load,.52,1)
    -curl*smoothstep(t,0,.23)+(toe+curl+.36)*smoothstep(t,.23,.78)
    -(.36-heel)*smoothstep(t,.78,1)
  const groundPitch = roll*pace+(lead ? .075 : -.31)*slide
  const rise = max(0,velocity), tuck = (1-velocity*velocity)**2
  const pitch = (1-air)*groundPitch+air*((lead ? .14 : -.15)-.57*rise-(lead ? .36 : .85)*tuck)
  const reach = (lead ? -.18 : .29)*tuck+.15*rise+(lead ? -.095 : .065)
  const height = (lead ? .187 : .135)*tuck+.042*rise
  const s = sin(pitch), c = cos(pitch)
  // Solve for the ankle, not the footprint: counter its rotation around
  // the sole centre, then rock up by the heel/toe radius on the loaded side.
  const rock = max(.121*s,-.141*s)*(1-swing*pace)
  foot.set((1-air)*(z+(lead ? -.51 : .255)*slide)+air*reach+.04*(c-1)+.092*s,
    (1-air)*(lift*pace+rock+(lead ? 0 : .058)*slide)+air*height+.092*(c-1)-.04*s,s,c)
}

export class Marbler {
  readonly root = new Group()
  private readonly gait = new Vector4()
  private readonly spring = new Vector4()
  private readonly pulseInfo: Vector2
  private readonly incline = new Vector2()
  private readonly aim = new Vector4(0,0,0,0)
  private readonly left = new Vector4()
  private readonly right = new Vector4()
  private readonly leftArm = new Quaternion()
  private readonly rightArm = new Quaternion()
  private readonly direction = new Vector3()
  private readonly flight: Vector4
  private readonly follower: Vector4
  private grip = 0

  constructor(uniforms: Record<string,IUniform>, lighting: string) {
    this.flight = uniforms.uFlight.value
    this.pulseInfo = uniforms.uPulseInfo.value
    this.follower = uniforms.uFollower.value
    const surroundings: IUniform = { value: null }
    const material = new ShaderMaterial({
      uniforms: {
        ...uniforms, uSurroundings: surroundings, uGait: { value: this.gait }, uAim: { value: this.aim },
        uIncline: { value: this.incline }, uSpring: { value: this.spring },
        uLeftStep: { value: this.left }, uRightStep: { value: this.right },
        uLeftArm: { value: this.leftArm }, uRightArm: { value: this.rightArm },
      },
      vertexShader, fragmentShader: lighting+'\n'+fragment,
    })
    const body = new Mesh(figure(),material)
    // The reflection target may only be sampled after its own pass finishes.
    body.onBeforeRender = () => {
      surroundings.value = uniforms.uMirror.value ? null : uniforms.uReflection.value
    }
    // The streamed crest and sleeves can reach well beyond the rest mesh.
    body.frustumCulled = false
    this.root.add(body)
  }

  // Renderer-relative footprint centre. The ankle pivots .092 m above the
  // sole, .04 m behind it. Include the pivot's arc in both coordinates.
  sole(side: number, out: Vector3) {
    const foot = side < 0 ? this.left : this.right
    const z = foot.x-.04*foot.w-.092*foot.z
    const lift = foot.y+.092*(1-foot.w)+.04*foot.z
    const x = .15*side
    const plane = x*this.incline.x+z*this.incline.y
    return out.set(x,lift+plane,z).applyQuaternion(this.root.quaternion).add(this.root.position)
  }

  private arm(rotation: Quaternion, side: number, run: number, slide: number, breath: number) {
    const { gait, aim, direction, flight, grip, spring } = this
    const cast = min(grip,max(0,.68*grip+side*aim.x*1.7))
    const drive = side*gait.z, lift = run*drive*drive
    // Pump from the shoulder, opening a gap between elbow and hip. The hand
    // rises on each reversal; the loose end catches up in the vertex shader.
    direction.set(side*(.38+.04*breath+.13*gait.x+.37*cast+.42*run+.16*lift)+.4*aim.x*cast,
      -1+cast+.89*aim.y*cast+.51*lift*(1-cast),.07+(.82+.82*run)*drive*(1-cast)+aim.z*cast)
    // One sleeve opens for balance; the other streams back, grazing the wake.
    direction.x += slide*(side*(1+.31*side)-direction.x)
    direction.y += slide*(-.55+.17*side+.08*breath-direction.y)
    direction.z += slide*(1.09-.32*side+.12*breath-direction.z)
    // Sleeves lag the upward stroke, open wide and scoop up before impact.
    direction.x += flight.x*(side*(1.16+.18*side)-direction.x)+side*.69*spring.x
    direction.y += flight.x*(.04-.8*spring.y-.21*side+.09*breath-direction.y)
    direction.z += flight.x*(.32+.66*side+.41*spring.y-direction.z)
    direction.x += .64*aim.w*(1-cast)
    direction.z += .58*gait.w*(1-cast)
    rotation.setFromUnitVectors(down,direction.normalize())
  }

  update(dt: number, time: number, feet: Vector3, yaw: number, pace: number, stride: number, reach: Vector4,
    run: number, slide: number, slope: Vector2) {
    this.root.position.copy(feet)
    this.root.rotation.y = -yaw
    const { flight, follower, aim, spring } = this
    const air = flight.x, walking = pace*(1-slide), transfer = walking*(1-air)
    // The collision solver zeroes vertical speed immediately. Carry the
    // incoming pose through the remaining airborne blend, not a second tuck.
    // Pulse age starts at zero even on short falls and is frozen when paused.
    const age = this.pulseInfo.x
    const velocity = max(-1,flight.y-smoothstep(flight.z,.26,.91))
    const cushion = flight.z*smoothstep(age,0,.094)*(1-1.48*smoothstep(age,.105,.231))
    const push = flight.w*flight.w*smoothstep(age,0,.055)
    // Two relaxing displacements measured along the actual route. Subtract
    // the slower one so a sudden stop carries the loose ink past neutral.
    // Both are relative to the feet: a rebase cannot impart momentum.
    const c = cos(yaw), s = sin(yaw)
    const dx = 1.74*follower.x-.71*follower.z, dz = 1.74*follower.y-.71*follower.w
    const inertia = .55/Math.sqrt(1+dx*dx+dz*dz)
    aim.w = (dx*c+dz*s)*inertia
    const trail = 1/Math.sqrt(1+follower.z*follower.z+follower.w*follower.w)
    spring.set(cushion+.32*push,velocity,(follower.z*c+follower.w*s)*trail,(follower.w*c-follower.z*s)*trail)
    // Mid-support, rather than an arbitrary quarter-cycle, is where the
    // weight crosses the planted foot. Arm swing is in quadrature with it.
    const phase = stride-Math.PI*stance(run)
    this.gait.set(pace,cos(phase)*transfer,-sin(phase)*transfer,(dz*c-dx*s)*inertia)
    step(this.right,stride/TAU,walking,run,slide,true,air,velocity)
    step(this.left,stride/TAU+.5,walking,run,slide,false,air,velocity)
    const x = reach.x-feet.x, z = reach.z-feet.z
    // Rotate the shared support plane into the character's frame.
    this.incline.set(slope.x*c+slope.y*s,slope.y*c-slope.x*s).multiplyScalar(1-air)
    const dir = this.direction.set(x*c+z*s,reach.y-feet.y-.76,z*c-x*s).normalize()
    const a = 1-exp(-13*dt)
    aim.x += a*(dir.x*reach.w-aim.x)
    aim.y += a*(dir.y*reach.w-aim.y)
    aim.z += a*(dir.z*reach.w-aim.z)
    this.grip += a*(reach.w-this.grip)
    const breath = sin(2.07*time)
    this.arm(this.leftArm,-1,run,slide,breath)
    this.arm(this.rightArm,1,run,slide,breath)
  }
}
