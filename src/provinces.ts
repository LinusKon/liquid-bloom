import { Sculpture, TAU, type Ink, type Point } from './sculpt'
import { CELL } from './space'

const { sin, cos, max, PI } = Math
type Place = (along: number, height: number, across: number) => Point
type Pick = (lo: number, hi: number) => number

// Same three tides and centres of the three straits as in ink.glsl. Read at
// the actual formation, not the cell centre, especially on a narrow headland.
function current(seed: number, x: number, z: number) {
  const a = (x/33 + (seed&255)) % 256 * (TAU/256)
  const b = (z/33 + (seed>>>8&255)) % 256 * (TAU/256)
  return sin(13*a+7*b) + .72*sin(16*b-8*a) + .29*sin(27*a-19*b)
}

// Keep the old silhouettes, paths and every triangle carrying a planted
// flower. Survey four possible sky wells while making their original mesh;
// only the emptiest gets a suspended pour, appended to the same draw call.
export class HighGarden extends Sculpture {
  private readonly crest = [0,0,0,0]

  override patch(length: number, width: number, ink: Ink, point: (u: number, v: number) => Point, closed = false) {
    if (ink[0]<0 || ink[0]===7) return super.patch(length,width,ink,point,closed)
    const crest = this.crest
    super.patch(length,width,ink,(u,v) => {
      const p = point(u,v)
      const quarter = (p[0]>0 ? 1 : 0) + (p[2]>0 ? 2 : 0)
      if (p[1]>crest[quarter]) crest[quarter] = p[1]
      return p
    },closed)
  }

  crown(seed: number, ix: number, iz: number, floor: (x: number, z: number) => number, pick: Pick,
    silk: (point: Point, yaw: number, width: number) => void) {
    let site = 0
    for (let i=0; i<4; i++) {
      const x = i&1 ? 8 : -8, z = i&2 ? 8 : -8
      // There can be an entire bare ridge between the fans. Leave room
      // underneath for both the player and the follow camera.
      for (let a=-5; a<=5; a+=5) for (let b=-5; b<=5; b+=5)
        this.crest[i] = max(this.crest[i],floor(x+a,z+b)+2)
      if (this.crest[i]<this.crest[site]) site = i
    }
    const x = site&1 ? 8 : -8, z = site&2 ? 8 : -8
    const y = this.crest[site]+pick(3.4,5.8)
    const tide = current(seed,ix*CELL+x,iz*CELL+z)
    const yaw = .89*tide+pick(-1.12,1.12), c = cos(yaw), s = sin(yaw)
    const hand = pick(0,1)<.5 ? -1 : 1, stretch = pick(.81,1.14)
    const at: Place = (a,h,d) => [x+hand*c*a-s*d,y+h*stretch,z+hand*s*a+c*d]
    const outlet = tide<-.7 ? this.eye(at,pick) : tide<0 ? this.flutes(at,pick) :
      tide<.7 ? this.plume(at,pick) : this.shelves(at,pick)
    // Only soft, permeable streams descend through the older walking tier.
    silk(outlet,yaw,pick(.115,.235))
  }

  // Malachite. A tall open eye, winding down to a polished inner curl.
  // Follow the outer roll with a separate, much narrower gold filament.
  private eye(at: Place, pick: Pick) {
    const phase = pick(0,TAU), rise = pick(6.6,9.3), turns = pick(1.13,1.44)
    const bank = pick(-1.4,1.4)
    const ring = (u: number, v: number, inlay: boolean) => {
      const a = TAU*turns*u, t = TAU*v+u*4.1
      const lip = 1-.64*u**3, fold = .12*sin(4*t+a+phase)+.056*cos(7*t-2*a)
      const r = (inlay ? .17 : 1.17+fold)*(1-.38*u)*sin(PI*u)**.36
      const radial = r*cos(t)+(inlay ? 1.41*sin(PI*u) : 0)
      return at((4.76*lip+radial)*sin(a),rise+.95-(rise*lip+radial)*cos(a),
        1.35*r*sin(t)+1.34*sin(a*1.62+phase)+bank*cos(a)+(inlay ? .43 : 0))
    }
    super.patch(58,16,[0,phase,.63,0],(u,v)=>ring(u,v,false),true)
    super.patch(50,7,[2,phase,.66,1],(u,v)=>ring(u,v,true),true)
    this.bead(ring(1,0,false),.52,.81,[3,phase,.84,0],.3)
    return ring(.031,.01,false)
  }

  // Vermilion. A bank of hollow coral pipes opens into uneven trumpets.
  // The last few sections double back *inside* each fluted mouth.
  private flutes(at: Place, pick: Pick) {
    const n = Math.floor(pick(4,7)), high = pick(16.8,22.5), phase = pick(0,TAU)
    const crest = pick(-.72,.72), bow = pick(-1.5,1.5)
    for (let j=0; j<n; j++) {
      const lane = 2*j/(n-1)-1, id = phase+2.4*j
      const rise = high*(.46+.54/(1+3*(lane-crest)**2))*pick(.88,1.14)
      const neck = pick(3.7,4.7)/n, skew = pick(-.73,.73)
      super.patch(22,14,[j%3===1 ? 5 : 0,id,.56,0],(u,v) => {
        const h = u<=.86 ? u/.86 : 1-.22*((u-.86)/.14)**2
        const t = TAU*v+2.6*h, rim = h**7, foot = (1-h)**5
        const r = neck*(.78+.47*foot+.87*rim+.11*sin(5*t+4*h+id))
          *Math.min(1,15*u)*(1-u**22)
        const a = lane*(1.23*(1-foot)+3.42*h)+skew*sin(PI*h)+.36*sin(6*h+phase)
        const d = bow*sin(PI*h)+1.42*h*cos(id)+.34*sin(10*h+phase)
        return at(a+r*cos(t),rise*h+rim*r*(.33*cos(t)+.12*sin(4*t+id)),d+r*sin(t))
      },true)
    }
    const root = at(.36*sin(phase),.22,.34*sin(phase))
    this.bead(root,.48,.7,[3,phase,.73,0],.32)
    return root
  }

  // Rhodamine. An asymmetrical, pleated half-rosette. The leaves are
  // closed volumes, rolled far enough back to catch light on the underside.
  private plume(at: Place, pick: Pick) {
    const phase = pick(0,TAU), n = Math.floor(pick(5,8)), lean = pick(-1.1,1.1)
    const high = pick(12.7,18.4)
    for (let j=0; j<n; j++) {
      const lane = 2*j/(n-1)-1, id = phase+j*2.4
      const rise = high*(1-.53*lane*lane)*pick(.81,1.15)
      const curl = pick(1.72,3.3), depth = sin(id)*2.15
      super.patch(19,13,[0,id,.76,0],(u,v) => {
        const t = TAU*v, f = sin(t), tip = u**5
        const span = (1.18+u)*sin(PI*u)**.56
        const ridge = .13*sin(8*f+6*u+id)+.059*sin(15*f-4*u)
        const fold = span*(.36*f*f+.24*cos(t)+ridge+.35*f*cos(id+u*3.7))
        const a = 5.16*lane*(u+.25*sin(PI*u))+span*f+lean*u*(1-u)
        return at(a,rise*(u-.14*tip)+span*(.22*f+ridge),depth*u+fold+curl*tip)
      },true)
    }
    const heart = at(0,.86,0)
    this.bead(heart,.71,1.23,[3,phase,.85,0],.26)
    return heart
  }

  // Lapis. Broad, dished islands in a staggered flight. An upturned side
  // catches the prevailing wind, with a sharp fin above the flat tide line.
  private shelves(at: Place, pick: Pick) {
    const n = Math.floor(pick(2,5)), phase = pick(0,TAU), gap = pick(3.4,4.6)
    const bank = pick(-.26,.26)
    for (let j=0; j<n; j++) {
      const k = j/(n-1), id = phase+j*2.4, size = 5.92-1.74*k
      const height = 1.36+gap*j, centre = k*2.23
      const shell = (u: number,v: number) => {
        const t = TAU*v+.73*u, brim = sin(PI*u)**.66
        const r = size*brim*(1+.068*sin(4*t+id)+.036*cos(7*t-3*u))
        const a = r*cos(t), d = r*sin(t)
        const lift = bank*d+.041*a*a+.28*brim*sin(3*t+id)
        return at(a+centre,height+lift+.61*cos(PI*u),.76*d+.67*k)
      }
      super.patch(11,29,[0,id,.47,0],shell,true)
      if (j!==n-1) continue
      const rise = pick(6.4,10.1)
      super.patch(17,13,[2,id,.67,2],(u,v) => {
        const t = TAU*v, span = 3.66*(1-u)**.81, f = cos(t)
        const a = span*f+2.35*u*u
        return at(centre+a,height+.041*a*a+rise*u,
          .67+span*(.13*sin(t)+.29*f*f+.061*sin(7*f+5*u))+1.17*sin(PI*u))
      },true)
    }
    return at(0,.96,0)
  }
}
