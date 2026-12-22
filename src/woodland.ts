import { Sculpture, TAU, type Point } from './sculpt'
import { approach, type Land } from './habitat'
import { CELL, hash } from './space'

const { abs, atan2, cos, hypot, max, min, PI, sin } = Math

export function woodland(land: Land, ix: number, iz: number, floor: (x: number, z: number) => number,
  canopy?: Uint8Array) {
  const wood = new Sculpture()
  const {seed}=land, passage=land.openHome && !iz && (ix===1 || ix===2)
  const key = hash(seed ^ 0x5eed17,ix,iz)
  let draw = 0
  const pick = (a: number, b: number) => a+(b-a)*hash(key,++draw,ix)/4294967296
  const first = ix===2 && iz===0
  const nest = first || key%5===0
  const hand = first || (key&8)!==0 ? 1 : -1
  const nx = hand*pick(3.18,3.43), nz = pick(-6.55,-5.83)
  const wind = pick(0,TAU), weep = pick(.12,.52)

  // Press each flared foot into the bed's spare channel once, before the
  // first upload. The contours follow later pulls of the bed like its dye.
  // Leave the outer edge clean where two independently grown groves meet.
  const side = canopy ? Math.sqrt(canopy.length/2) : 0
  const density = (side-1)/CELL
  function imprint(x: number, z: number, r: number, endX=x, endZ=z, endR=r) {
    if (!canopy) return
    const dx=endX-x, dz=endZ-z, length2=dx*dx+dz*dz
    const reach=max(r,endR)+1.38
    const left=max(1,Math.ceil((min(x,endX)-reach+CELL/2)*density))
    const right=min(side-2,Math.floor((max(x,endX)+reach+CELL/2)*density))
    const back=max(1,Math.ceil((min(z,endZ)-reach+CELL/2)*density))
    const front=min(side-2,Math.floor((max(z,endZ)+reach+CELL/2)*density))
    for (let j=back;j<=front;j++) for (let i=left;i<=right;i++) {
      const u=i/density-CELL/2-x, v=j/density-CELL/2-z
      const t=length2 ? max(0,min(1,(dx*u+dz*v)/length2)) : 0
      const d=Math.sqrt((u-dx*t)**2+(v-dz*t)**2)-r-(endR-r)*t
      const bank=min(1,(1.38-d)/1.58,i*.36,j*.36,(side-1-i)*.36,(side-1-j)*.36)
      const k=2*(i+j*side)+1
      if (bank*255>canopy[k]) canopy[k]=Math.round(bank*255)
    }
  }

  // Flexible sheets grow out of the solid limbs. The raised margins curl
  // over a sunken rib; at ground level a second cut gives a feathered fern.
  function leaf([x,y,z]: Point, yaw: number, span: number, rise: number, width: number,
    rows: number, kind = -11, feather = false) {
    const dx = cos(yaw), dz = sin(yaw), id = pick(0,40)
    const curl = pick(.08,.29), twist = pick(-.65,.65), bow = pick(.19,.42)
    const arc = span*bow, skew = span*pick(-.26,.26)
    wood.patch(rows,rows>=7 && !feather ? 4 : 3,[kind,id,min(1,.35+span*.19),0],(u,v) => {
      const f = 2*v-1, wave = sin(PI*u)
      const notch = feather && Math.round(rows*u)%2===0 ? .22 : 1
      const w = width*notch*(.025+wave**.7)*(.68+.72*u)
      const side = f*w + skew*u*u
      const along = span*(u-curl*u**6) + w*f*(.15*twist+.34*f)
      const ridge = w*(.37*f*f + f*twist*sin(4*u+id) + .096*cos(6*f+4*u+id))
      return [x+dx*along-dz*side,y+rise*u+arc*wave+ridge,z+dz*along+dx*side]
    })
  }

  // From the socket to the last drop, one moving skin. Separate beads or
  // petals pinned to a swaying tip would come apart when the player brushes it.
  function tassel([x,y,z]: Point, length: number, width: number, flag: boolean) {
    const id = pick(0,40), dx = cos(id), dz = sin(id)
    const sway = min(length*.12,.36)
    wood.patch(17,7,[-12,id,.85,0],(u,v) => {
      const a = TAU*v+u*2.6, lobe = cos(3*a+id)
      const bloom = max(0,(u-.53)/.47)
      const beads = sin(PI*(u*4.25+.12))**6
      const r = width*(.115+.45*beads*(.36+u)+sin(PI*bloom)**2*(flag ? .9+.27*lobe : .28))*(1-u**23)
      const s = sway*u*sin(6*u+id) + r*sin(a)
      const d = sway*u*cos(4*u+id) + r*cos(a)*(flag ? 1.5 : 1)
      const hem = flag ? width*bloom*(1-lobe)*.62 : 0
      return [x+dx*d-dz*s,y-length*u+hem,z+dz*d+dx*s]
    },true)
  }

  // The first patch starts at the centre of the orchid's landing. Vertex
  // one is on the first non-degenerate triangle of that pole, so its anchor
  // stays on the same piece of lacquer when a player pulls the bowl apart.
  function eyrie() {
    const y = floor(nx,nz)+pick(5.58,6.35)
    const rim = [0,.35,.72,1.09,1.42,1.6,1.78,1.92,1.94,1.81,1.57,1.19,.82,.47,0]
    const drop = [0,.015,.025,.035,.02,0,-.08,-.13,.01,.29,.58,.84,1.17,1.57,1.82]
    wood.patch(14,36,[10,pick(0,40),1,0],(u,v) => {
      const i = Math.round(u*14), a = -TAU*v
      const scallop = sin(6*a+wind+5*u), curl = sin(3*a-7*u)
      const edge = sin(PI*u)**4
      const r = rim[i]*(1+edge*(.064*scallop+.034*curl))
      return [nx+r*cos(a),y-drop[i]+edge*(.073*scallop+.047*curl),nz+r*sin(a)]
    },true)
    // Open, interwoven feet squeeze together and flower into the overhang.
    for (let i=0;i<3;i++) {
      const phi = wind+i*TAU/3
      const x = nx+hand*.35+.72*cos(phi), z = nz+.72*sin(phi)
      const base = floor(x,z)-.51
      // Ink.zw on wood are radius and run in metres; a negative run
      // follows a buttress out of the trunk and down into the lacquer.
      wood.patch(26,9,[9,pick(0,40),.31,y-base-.61],(u,v) => {
        const a = phi+hand*6.9*u, t = TAU*v-2*u
        const coil = .72-.49*sin(PI*u)**4+.55*u**5
        const r = (.285+.13*sin(8*u+phi)+.13*(1-u)**5+.16*u**4)*(1+.13*cos(t*4+a))
        if (!v && Math.round(u*26)===2) imprint(nx+hand*.35*(1-u)+coil*cos(a),nz+coil*sin(a),r)
        return [nx+hand*.35*(1-u)+coil*cos(a)+r*cos(t),base+u*(y-base-.61),nz+coil*sin(a)+r*sin(t)]
      },true)
    }
    for (let i=0;i<2;i++) {
      wood.patch(36,6,[i ? 10 : 9,pick(0,40),.16,11],(u,v) => {
        const a = wind+PI*i+hand*TAU*1.32*u, t = TAU*v
        const w = .18*sin(PI*u)**.56, r = .66+1.22*u+.37*sin(PI*u)+w*cos(t)
        return [nx+r*cos(a),y-1.34+1.46*u+.16*sin(3*a)+w*sin(t),nz+r*sin(a)]
      },true)
    }
    for (let i=0;i<10;i++) {
      const a = i*TAU/10+wind
      const p: Point = [nx+1.26*cos(a),y-.49,nz+1.26*sin(a)]
      leaf(p,a+.42*hand,pick(1.06,1.7),pick(-1.25,-.56),.47,8)
      if (i%2===0) tassel(p,pick(1.19,2.02),.15,i%4===0)
    }
  }
  if (nest) eyrie()

  function rosette(x: number, z: number, size: number, lush: boolean) {
    // Leave a bright window below the nest. Low leaves belong at the
    // roots; from the edge of the clearing one can see straight to the water.
    if (first && passage && z<2 && abs(x)<5.5) size*=.42
    const p: Point = [x,floor(x,z)-.09,z], a = pick(0,TAU)
    for (let i=0;i<(lush ? 7 : 5);i++) {
      const length = size*pick(.62,1.13)
      // One warm petal among the greens also gives the rosette a voice.
      leaf(p,a+i*2.4,length,size*pick(.12,.79),length*pick(.19,.36),lush ? 7 : 5,i===1 ? -1 : -11)
    }
    if (lush) for (let i=-1;i<=1;i+=2) {
      leaf(p,a+i*.89,size*.64,size*pick(.83,1.34),size*.25,16,-11,true)
    }
  }

  // Raised fins split away from the trunk and turn into low roots. Limit
  // the toe on the inward side, not the whole tree, to keep an open lane.
  function root([x,y,z]: Point, a: number, big: boolean) {
    const reach = big ? pick(2.4,4.1) : pick(1.5,2.9), bend = pick(-.69,.69)
    const id = pick(0,40), girth = big ? .47 : .31
    let px = x, py = y, pz = z, dx = 0, dz = 0, r = girth
    wood.patch(big ? 10 : 7,big ? 7 : 5,[9,id,girth,-reach],(u,v) => {
      if (v===0) {
        const lastX=px, lastZ=pz, lastR=r
        const arch = sin(PI*u), angle = a+bend*arch
        pz = z+reach*u*sin(angle)
        const clear = max(2.69,Math.sqrt(max(0,6.69**2-(pz-5)**2)))
        px = Math.sign(x)*max(clear,abs(x)+Math.sign(x)*reach*u*cos(angle))
        const bed = floor(px,pz)
        py = bed+(y-bed)*(1-u)**2.7+arch*(.14+.088*sin(7*u+id))-.26*u**6
        r = girth*(1-.82*u)*(1+.16*sin(10*u+id)+.14*arch)
        // Follow the tangent of the curving toe, not just its bearing
        // from the trunk. The high crest leans over on alternate bends.
        const tangent = angle+Math.atan(u*bend*PI*cos(PI*u))
        dx = cos(tangent); dz = sin(tangent)
        if (u>0 && py-bed<r*(2.3-1.2*u)+.44) imprint(lastX,lastZ,lastR,px,pz,r)
      }
      const t = v*TAU, crest = sin(t)
      const roll = r*(1+.15*cos(3*t+8*u+id))
      const side = roll*(cos(t)+.34*crest*sin(8*u+id))
      return [px-dz*side,py+roll*crest*(2.3-1.2*u),pz+dx*side]
    },true)
  }

  // Each fork spreads into a thick, walkable folded blade. Young sprays
  // spring from its midrib rather than hovering in a separate crown.
  function bough([x,y,z]: Point, a: number, length: number, big: boolean, flowering: boolean) {
    const dx = cos(a), dz = sin(a), curve = pick(-.26,.26), tilt = pick(-.43,.43)
    const rise = length*pick(.02,.68), spread = length*pick(.26,.45), id = pick(0,40)
    function rib(u: number, v: number): Point {
      const t = TAU*v, f = sin(t), fan = sin(PI*u)**.67
      const w = spread*(.13*(1-u)+fan*(.44+1.11*u))
      const fold = .09*cos(5*t+id+u*5)+.04*sin(8*t-u*9)
      const side = w*f+length*curve*u*u
      const lift = w*(.29*cos(t)+.27*f*f+tilt*f+fold)
      const along = length*u+.19*w*f
      return [x+dx*along-dz*side,y+rise*u+.23*length*sin(PI*u)+lift,z+dz*along+dx*side]
    }
    wood.patch(big ? 13 : 9,big ? 10 : 8,[10,id,.81,0],rib,true)
    const count = big ? 4 : 3
    for (let i=0;i<count;i++) {
      const f = 2*i/(count-1)-1
      const p = rib(.68-.17*abs(f),f<0 ? .64 : .36)
      const span = length*pick(.48,.85)
      leaf(p,a+1.31*f,span,span*(pick(-.55,.51)-weep),span*.36,big ? 8 : 6)
    }
    if (flowering) {
      tassel(rib(.54,.45),pick(1.62,3.71),.18,true)
      tassel(rib(.71,.48),pick(1.38,2.52),.13,false)
    }
  }

  function tree(x: number, z: number, big: boolean) {
    if (passage && ix*CELL+x<58) {
      const mid=approach(ix*CELL+x), gap=big ? 5.35 : 4.5
      // The two groves frame an east-west opening, with room even for
      // the three splayed buttresses. Don't move the high nest or orchid.
      if (abs(z-mid)<gap) z=mid+((first ? z>0 : z>mid) ? gap : -gap)
    }
    const base = floor(x,z)-.82, height = big ? pick(10.7,16.4) : pick(7.81,13.25)
    const id = pick(0,40), radius = big ? pick(.81,1.06) : pick(.46,.68)
    const lean = pick(-1.8,1.8), turn = pick(4.31,7.9), s = Math.sign(x)
    function axis(u: number): Point {
      const wave = turn*u+id, arc = sin(PI*u)
      return [x+s*lean*u*u+.79*arc*cos(wave),base+height*u,z+1.25*arc*sin(wave)+1.42*u*u*sin(wind)]
    }
    const foot=axis(.82/height)
    imprint(foot[0],foot[2],radius*1.4)
    // The shader combs the grain around these same swollen branch scars.
    const eyes = Math.round(radius*2.66)
    let p: Point = [x,base,z], width = 0
    wood.patch(big ? 22 : 14,big ? 14 : 9,[9,id,radius,height],(u,v) => {
      if (v===0) {
        p = axis(u)
        width = radius*(.86+.94*(1-u)**6+.12*cos(12*u+id)+.25*u*u)*(1-u**11)
      }
      const tier=Math.floor(u*height*.25), around=v*eyes+id*.163+tier*.412
      const across=(around-Math.floor(around)-.5)*TAU*radius/eyes
      const along=u*height-4*tier-2.26-.45*sin(id+TAU*v+2*tier)
      const burl=max(0,1-1.55*across*across-.8*along*along)
      const a = TAU*v+.86*sin(4*u+id)+.78*u
      const r = width*(1+.193*cos(4*a+7*u+id)+.074*sin(7*a-8*u)+.36*burl*burl)
      return [p[0]+r*cos(a),p[1],p[2]+r*sin(a)]
    },true)
    const count = big ? 3 : 2
    const close = nest && hypot(x-nx,z-nz)<12
    const direction = close ? atan2(z-nz,x-nx) : id
    for (let i=0;i<count;i++) {
      root(axis(pick(.16,.27)),id+i*TAU/count,big)
      // Fan away from the orchid: a well of daylight open to the sky.
      const yaw = direction+(i-(count-1)*.5)*(close ? 1.28 : TAU/count)+pick(-.25,.25)
      bough(axis(.95-i*.164),yaw,big ? pick(4.31,6.42) : pick(3.2,4.86),big,big && i===2)
    }
    // These colonies follow the root system, including on sloping margins.
    for (let j=-1;j<=1;j++) {
      const a = id+1.71*j, reach = pick(1.28,2.61)
      rosette(x+reach*cos(a),z+reach*sin(a),j ? pick(.71,1.36) : pick(1.6,2.46),!j)
    }
    return axis
  }

  // A fork from each trunk fuses across the path. The horizontal frame
  // rotates with the span, so the same form can run along either aisle.
  function arch(from: Point, to: Point, across: boolean) {
    const [x,y,z] = from, dx = to[0]-x, dz = to[2]-z, distance = hypot(dx,dz)
    const sx = -dz/distance, sz = dx/distance, id = pick(0,40)
    const width = across ? pick(1.46,1.96) : pick(.81,1.27)
    const lift = pick(2.45,3.71), drift = pick(-.78,.78)
    const bow = !across && nest && x*hand>0 ? 1.47*hand : 0
    function span(u: number, v: number): Point {
      const t = TAU*v, f = sin(t), arch = sin(PI*u)**.7
      const size = width*(.31+.67*arch+.13*sin(10*u+id))
      const fold = .096*sin(5*t+7*u+id)+.051*cos(8*t-6*u)
      const side = size*f+arch*(drift+.54*sin(TAU*u+id))
      const h = y+(to[1]-y)*u+lift*arch+size*(.41*cos(t)+fold+.27*f*sin(5*u+id))
      return [x+dx*u+sx*side+bow*arch,h,z+dz*u+sz*side]
    }
    wood.patch(across ? 28 : 20,across ? 14 : 10,[9,id,width*.68,distance+lift*.76],span,true)
    const angle = atan2(sz,sx)
    for (const side of [-1,1]) {
      const t = side<0 ? .24 : .76
      if (across) {
        // A second, free loop of sap falls under the fork. Pin both ends
        // in the vault; the slack between them plays like a harp string.
        const loop: Point[] = []
        const sag = pick(1.68,3.14)
        for (let i=0;i<=5;i++) {
          const u = i/5, p = span(.5+side*(.46-.29*u),.33+.24*u)
          p[1] += .13-sag*sin(PI*u)
          p[2] += .72*sin(TAU*u)
          loop.push(p)
        }
        wood.strand(loop,[.23,.09,.073,.14,.075,.21],[7,pick(0,40),.75,0],16,6)
      }
      for (let j=-1;j<=1;j++) {
        const socket = span(t+.036*j,.39+.036*j)
        const length = min(pick(2.01,5.41),socket[1]-floor(socket[0],socket[2])-.85)
        if (length>.55) tassel(socket,length,j ? .155 : .275,!j)
      }
      for (let j=0;j<(across ? 4 : 3);j++) {
        const p = span(t+.097*(j-1),j===1 ? .81 : .19)
        const face = nest && hypot(p[0]-nx,p[2]-nz)<6 ? atan2(p[2]-nz,p[0]-nx) : angle+(j===1 ? PI : 0)
        leaf(p,face+pick(-.96,.96),pick(1.73,3.38),pick(-2.16,.75),.79,8)
      }
    }
  }

  // Two irregular portals with a third growth halfway down the shady
  // flank. Stagger the crown heights and leave breaks in the side aisles.
  const skew = pick(-1.67,1.67), mouth = first ? 1.13 : pick(.25,5.31)
  const left = tree(-pick(8.72,9.76),mouth+skew,true)
  const right = tree(pick(8.72,9.76),mouth-skew,true)
  const farLeft = tree(-pick(6.13,8.36),pick(-13.8,-12),true)
  const farRight = tree(pick(6.13,8.36),pick(-13.8,-12),true)
  const inner = tree(-hand*(pick(5.29,6.47)+(first && passage ? 2.6 : 0)),pick(-6.48,-4.09),true)
  arch(left(.43),right(.43),true)
  arch(farLeft(.63),farRight(.62),true)
  arch((hand===1 ? left : right)(.64),inner(.53),false)
  if (first || key&16) arch((hand===1 ? right : left)(.67),(hand===1 ? farRight : farLeft)(.54),false)
  for (const sign of [-1,1]) {
    for (let j=0;j<3;j++) tree(sign*pick(11.8,14.62),-8.81+j*9.75+pick(-2.8,2.8),false)
    if (sign===hand || key&32) tree(sign*pick(6.8,9.52),pick(12,14.5),false)
    // Low accents frame the entrance without hiding the animals or the plot.
    for (let j=0;j<4;j++) {
      const x = sign*(j<2 ? pick(3.41,4.53) : pick(5.81,6.58))
      rosette(x,-10+j*6.23+pick(-.94,.94),pick(.87,1.54),j%2===0)
    }
  }
  return { geometry:wood.geometry(), perch:nest ? 1 : -1 }
}
