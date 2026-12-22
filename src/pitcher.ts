import type { BufferGeometry } from 'three'
import { Sculpture, TAU, type Point } from './sculpt'
import { LIP, type Font } from './wells'

const { cos, max, min, sin }=Math
const rise=(a: number, b: number, x: number) => {
  const t=max(0,min(1,(x-a)/(b-a)))
  return t*t*(3-2*t)
}

// A leaning trumpet that never runs dry. Its lower lip is the start of every
// course, so the mouth, the lip and LIP have to agree. A tall one winds its
// three stems a few turns further. Built around the foot at height zero; the
// ground underneath can be pulled up or down later.
export function pitcher({hx,hz,tall}: Font): BufferGeometry {
  const g=new Sculpture()
  // Out along the lean, sideways, up.
  const at=(a: number, b: number, y: number): Point => [a*hx-b*hz,y,a*hz+b*hx]
  for (let k=0;k<3;k++) {
    const turn=k*TAU/3+.5
    const ring=(r: number, a: number, y: number, lean: number) => at(r*cos(a)+lean,r*sin(a),y)
    const stem=[ring(.62,turn,-.34,-.1),ring(.36,turn+.5,.16,-.13),ring(.13,turn+1.7,.66,-.19)], girth=[.17,.14,.12]
    const turns=1+Math.round(1.7*tall)
    for (let i=1;i<=turns;i++) {
      const t=i/turns
      stem.push(ring(.13-.06*t,turn+1.7+1.2*i,.66+(.51+tall)*t,-.19+.02*t))
      girth.push(.12-.02*t)
    }
    g.strand(stem,girth,[2,k*1.7,1,0],12+4*turns,8)
  }
  const mouth=(u: number, v: number): Point => {
    // Up, over and out: the axis bends forward, the wall flares at the rim.
    const w=1-u, a=w*w*-.17+2*w*u*-.33+u*u*.38, y=w*w*.9+2*w*u*1.93+u*u*2.02
    const ta=2*w*(-.33+.17)+2*u*(.38+.33), ty=2*w*(1.93-.9)+2*u*(2.02-1.93), l=Math.hypot(ta,ty)
    const r=.12+.13*Math.sqrt(u)+.24*rise(.62,1,u)**1.4, c=cos(v*TAU), s=sin(v*TAU)
    const flute=1+.045*u*cos(6*v*TAU)
    // c = -1 is the lower lip. Draw it out into a spout.
    const spout=u*u*u*.2*max(0,-c)**3
    return at(a-r*flute*c*ty/l+spout*ta/l,r*flute*s,tall+y+r*flute*c*ta/l+spout*ty/l-.05*spout)
  }
  g.patch(20,24,[1,2.1,.67,0],mouth,true)
  for (let k=0;k<5;k++) {
    const turn=.45+k*TAU/5, length=.95+.22*sin(k*2.3), w=.21
    g.patch(9,4,[1,k*2.2,.52,0],(u,v)=>{
      const side=(2*v-1)*w*sin(Math.PI*(.08+.9*u))**.7, out=.13+length*u
      return at(out*cos(turn)-side*sin(turn)-.1,out*sin(turn)+side*cos(turn),.05+.42*sin(u*2.3)-.22*u*u+.3*side*side)
    })
  }
  for (const [a,b,y,r] of [[.62,.24,LIP-.02,.036],[.55,-.31,LIP+.05,.029],[-.24,.1,1.3,.04]] as const) {
    g.bead(at(a,b,tall+y),r,r*1.7,[3,a*9,1,0],.4)
  }
  return g.geometry()
}
