import { Color, DataTexture, LinearFilter, type Vector3, type Vector4 } from 'three'
import type { Brook } from './brook'
import { DYES, GROUND, type Course } from './rill'
import { NODE } from './watershed'
import type { Float } from './world'

// Linear pigment under the glints in pour.glsl. A paw, a bank and a
// seedling at the same bend all take their colour from the same mixture.
export const tones=[[.94,.055,.17],[.02,.55,.36],[.035,.42,.86],[1.12,.43,.045],[.5,.56,.95]]
export function pigment(dye: Float32Array, i: number, out: Color) {
  out.setRGB(0,0,0)
  for (let e=0;e<DYES;e++) {
    const w=dye[DYES*i+e], tone=tones[e]
    out.r+=w*tone[0]; out.g+=w*tone[1]; out.b+=w*tone[2]
  }
  return out
}

const { abs, ceil, floor, max, min }=Math
const SIZE=256, SPAN=128
interface Reach { left: number; right: number; back: number; front: number; wet: number }

// Both the walker's downstream direction and the soaked banks come from
// the live course. Neither follows the abandoned tail or an airborne pour.
export class Currents {
  private readonly paths=new Map<Brook,Reach>()
  private readonly stained=new Set<Float>()
  private readonly data=new Uint8Array(SIZE*SIZE*4)
  readonly banks=new DataTexture(this.data,SIZE,SIZE)
  private readonly tone=new Color()
  private x=Infinity
  private z=Infinity
  private stale=true

  constructor() {
    this.banks.minFilter=this.banks.magFilter=LinearFilter
    this.banks.needsUpdate=true
  }

  change(brook: Brook, course?: Course) {
    if (this.paths.delete(brook)) this.stale=true
    if (!course) return
    const {at,n,kind}=course
    const box={left:Infinity,right:-Infinity,back:Infinity,front:-Infinity,wet:0}
    for (let i=0;i<n;i++) if (kind[i]===GROUND) {
      box.left=min(box.left,at[3*i]); box.right=max(box.right,at[3*i])
      box.back=min(box.back,at[3*i+2]); box.front=max(box.front,at[3*i+2])
    }
    this.paths.set(brook,box)
  }

  // Closest *segment*, not the closest node: the velocity and the return
  // towards the water must remain smooth at high speed and on tight bends.
  // XY unit downstream tangent, ZW absolute point on the thread.
  at(x: number, y: number, z: number, out: Vector4, reach=.84) {
    let best=reach*reach, hit=false
    for (const [stream,b] of this.paths) {
      if (x<b.left-reach || x>b.right+reach || z<b.back-reach || z>b.front+reach) continue
      const {at,kind,n,time}=stream.course!
      for (let i=1;i<n && time[i]<=stream.front;i++) {
        if (kind[i]!==GROUND || kind[i-1]!==GROUND) continue
        const k=3*(i-1), u=at[k], v=at[k+2], dx=at[k+3]-u, dz=at[k+5]-v
        const length=dx*dx+dz*dz
        if (length<1e-8) continue
        const t=min(1,max(0,((x-u)*dx+(z-v)*dz)/length))
        const px=u+t*dx, pz=v+t*dz, d=(x-px)**2+(z-pz)**2
        if (d>=best || abs(y-at[k+1]-t*(at[k+4]-at[k+1]))>.48+d) continue
        best=d; hit=true
        // Anticipate the bend by half a stride without looking across a fall.
        let j=i
        while (j<min(i+3,n-1) && kind[j+1]===GROUND && time[j+1]<=stream.front) j++
        const ax=at[3*j]-u, az=at[3*j+2]-v
        const len=Math.hypot(ax,az)
        if (len>.01) out.set(ax/len,az/len,px,pz)
        else out.set(dx/Math.sqrt(length),dz/Math.sqrt(length),px,pz)
      }
    }
    return hit
  }

  // Half-metre stitches; alpha is coverage, RGB is premultiplied. The
  // ground shader pulls their edges into filaments with the flowing bed.
  private mark(x: number, z: number, color: Color) {
    const cx=(x-this.x)*(SIZE/SPAN)+(SIZE-1)*.5, cz=(z-this.z)*(SIZE/SPAN)+(SIZE-1)*.5
    const r=4.8, {data}=this
    if (cx<-r || cz<-r || cx>SIZE+r || cz>SIZE+r) return false
    for (let j=max(0,ceil(cz-r));j<=min(SIZE-1,floor(cz+r));j++) {
      for (let i=max(0,ceil(cx-r));i<=min(SIZE-1,floor(cx+r));i++) {
        const w=max(0,1-((cx-i)**2+(cz-j)**2)/(r*r)), a=Math.round(255*w*w), p=4*(i+j*SIZE)
        if (data[p+3]>=a) continue
        data[p]=min(255,a*color.r); data[p+1]=min(255,a*color.g); data[p+2]=min(255,a*color.b); data[p+3]=a
      }
    }
    return true
  }

  draw(origin: Vector3, ponds: ReadonlySet<Float>) {
    let changed=this.stale || origin.x!==this.x || origin.z!==this.z
    if (changed) {
      this.x=origin.x; this.z=origin.z
      this.data.fill(0)
      for (const b of this.paths.values()) b.wet=0
      this.stained.clear()
      this.stale=false
    }
    // Once the head has passed, no more texels are written or uploaded
    // until the route changes or this part of the bed leaves the window.
    for (const [stream,b] of this.paths) {
      const {at,kind,dye,n,time}=stream.course!
      for (;b.wet<n && time[b.wet]<=stream.front;b.wet++) {
        const i=b.wet
        if (kind[i]!==GROUND || (i%2 && kind[i+1]===GROUND)) continue
        changed=this.mark(at[3*i],at[3*i+2],pigment(dye,i,this.tone)) || changed
      }
    }
    for (const p of ponds) if (!this.stained.has(p) && p.depth>.03 && p.depth>=p.pond.depth*.92) {
      const {nodes}=p.pond
      for (let i=0;i<nodes.length;i+=2) {
        if (nodes.length>40 && (nodes[i]+nodes[i+1])%3) continue
        changed=this.mark(nodes[i]*NODE,nodes[i+1]*NODE,p.color) || changed
      }
      this.stained.add(p)
    }
    if (changed) this.banks.needsUpdate=true
  }
}
