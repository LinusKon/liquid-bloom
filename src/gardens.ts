import { CatmullRomCurve3, Vector3 } from 'three'
import { Sculpture, TAU, type Point } from './sculpt'
import { CELL, hash } from './space'
import type { Land } from './habitat'
import { harp } from './harp'
import { HighGarden } from './provinces'

const { sin, cos, PI, pow, max, min, abs, hypot } = Math

export function garden(land: Land, ix: number, iz: number, floor: (x: number, z: number) => number) {
  const {seed}=land, key=hash(seed,ix,iz)
  if (land.kind(ix,iz)==='harps') return harp(seed,ix,iz,floor)
  // Leave the approach to the watershed and the existing summit flowers
  // alone: the latter root on the highest vertex of the original garden.
  const outer = max(abs(ix),abs(iz))>=3 && !(iz===-3 && abs(ix)<=1) && !(iz===-4 && ix===0)
  const b = outer && hash(seed^0x1ef5,ix,iz)%13!==0 ? new HighGarden() : new Sculpture()
  let draw = 0
  // Keep the signed coordinate in the stream too: xor in the cell hash can
  // otherwise give diagonally opposite cells identical gardens.
  const pick = (lo: number, hi: number) => lo + (hi - lo) * (hash(key, ++draw, ix) / 4294967296)
  const turn = pick(0, TAU)
  const ca = cos(turn), sa = sin(turn)
  const ox = pick(-1.3, 1.3), oz = pick(-1.4, 1.4)
  const site = (x: number, z: number): [number, number] => [ox + x*ca - z*sa, oz + x*sa + z*ca]
  const phase = pick(0, TAU)
  // Nearby shores share a prevailing current, but not a repeated layout.
  const current = sin(ix*.73 + iz*.41 + (seed & 255)) + cos(iz*.51 - ix*.26 + (seed >>> 8 & 255))

  // One continuous thread, from the pinched neck down to the heavy globule.
  function nectar([x,y,z]: Point, length: number, width: number) {
    b.patch(11, 7, [3, pick(0, 11), .82, 0], (u,v) => {
      const r = width * (.14 + .73*pow(1-u, 7) + .9*pow(sin(u*u*PI), 3)) * (1-pow(u, 19))
      return [x + r*cos(TAU*v), y - length*u, z + r*sin(TAU*v)]
    }, true)
  }

  // Streams fan out like brush strokes as they hit the ground. Sample the
  // displaced toe, not the projection of the high point onto the floor.
  function silk([x,y,z]: Point, angle: number, width: number) {
    const id = pick(0, TAU), reach = pick(.56, 1.48)
    const dx = reach*cos(angle), dz = reach*sin(angle)
    const foot = floor(x+dx, z+dz) - .39
    b.patch(26, 8, [7, id, pick(.38, .92), angle], (u,v) => {
      const toe = pow(u, 6), waist = sin(PI*u)
      const a = TAU*v + .48*sin(7*u+id)
      const r = width * (1 - .35*waist + .12*sin(12*u+id) + 2.3*toe)
      const bow = waist*(.15 + .07*sin(9*u+id))
      return [x + dx*toe - dz*bow + r*cos(a), foot + (y-foot)*pow(1-u, 1.41),
        z + dz*toe + dx*bow + r*sin(a)]
    }, true)
  }

  // The underside and the pendants use the very same folded cross section.
  function vault(x: number, z: number, yaw: number, span: number, rise: number, main: boolean) {
    const c = cos(yaw), s = sin(yaw), id = pick(0, TAU)
    const h0 = floor(x+c*span, z+s*span), h1 = floor(x-c*span, z-s*span)
    const thickness = span*pick(.17,.255), slant = pick(-.39,.39), twist = pick(-1.35,1.35)
    function fold(u: number, v: number): Point {
      const a = PI*u, t = TAU*v + twist*sin(a)
      const lip = sin(a), ridge = cos(5*t+7*u+id) + .43*sin(9*t-6*u)
      const r = thickness * (1 + .22*sin(9*u+id) + .104*ridge) * (.44 + .56*pow(lip,.44))
      const depth = r*sin(t)
      const along = (span + r*cos(t))*cos(a) + slant*span*lip + .34*depth*sin(6*u)
      const across = depth*(1.83 + .47*lip) + .85*sin(TAU*u+id)*lip
      const y = h0 + (h1-h0)*u - 1.06 + (rise+1.06 + r*cos(t))*lip - .145*depth*depth
      return [x + c*along - s*across, y, z + s*along + c*across]
    }
    b.patch(main ? 64 : 47, main ? 34 : 26, [0,id,pick(.52,.91),0], fold, true)
    const start = pick(.31, .57)
    for (let i = 0; i < (main ? 5 : 3); i++) {
      const u = start + .028*i, p = fold(u, .49 - twist*sin(PI*u)/TAU + .03*sin(i*4))
      p[1] += .31
      if (main && i === 0 && start < .4) silk(p, yaw, .11)
      else nectar(p, pick(.71, 1.91), pick(.077, .19))
    }
  }

  // An unfurling leaf at the foot of a stalk, or a much larger detached
  // stroke of paint. The far edge rolls back over the middle of the blade.
  function blade([x,y,z]: Point, yaw: number, span: number, lift: number, width: number, leaf: boolean, gilt=false) {
    const id = pick(0,TAU), curl = pick(.21,.64), skew = pick(-.42,.42)
    const c = cos(yaw), s = sin(yaw)
    b.patch(leaf ? 12 : 23, leaf ? 7 : 14, [leaf ? 1 : 0,id,.52,gilt ? -1 : 0], (u,v) => {
      const spread = pow(sin(PI*u) + (leaf ? .04 : 0),.67)
      const f = leaf ? v*2-1 : sin(TAU*v)
      const roll = sin(7*f+u*6+id) + .48*cos(13*f-u*4)
      const reach = span*(u-curl*pow(u,7)) + width*f*.19*spread
      const side = width*spread*(f+.051*roll) + skew*span*u*u
      const fold = width*spread*(.31*f*f + .39*f*sin(4*u+id) + .085*roll + (leaf ? 0 : .25*cos(TAU*v)))
      const h = lift*u + fold + span*(.24*sin(PI*u)-.13*sin(TAU*u))
      return [x+c*reach-s*side, y+h, z+s*reach+c*side]
    }, !leaf)
  }

  // Three separate feet spiral together, squeeze through a common waist
  // and branch again.
  function grove(x: number, z: number, yaw: number, rise: number) {
    const c = cos(yaw), s = sin(yaw), id = pick(0,TAU)
    const wind = pick(5.3,8.2)*(current<0 ? -1 : 1)
    const ground = floor(x,z), lean = pick(-1.8,2.8)
    const local = (a: number, h: number, d: number): Point => [x+c*a-s*d,h,z+s*a+c*d]
    for (let i=0; i<3; i++) {
      const angle = id + TAU*i/3
      const foot = local(3.65*cos(angle),0,6.7*sin(angle))
      const base = floor(foot[0],foot[2])-1.45
      const height = max(base+5.5,ground+rise*(i===0 ? 1 : i===1 ? .81 : .64))
      const radius = i===0 ? 1.48 : i===1 ? 1.07 : .82
      function axis(u: number): Point {
        const root = (1-u)**3, fork = u**4
        const phase = angle + wind*u
        const orbit = 1.56 + .68*sin(u*8.1) + 2.6*fork
        const a = orbit*cos(phase) + lean*u*u + .84*sin(6.2*u)
        const d = orbit*sin(phase) + 1.12*sin(5.1*u)
        const p = local(a,base+(height-base)*u,d)
        p[0] += (foot[0]-p[0])*root
        p[2] += (foot[2]-p[2])*root
        return p
      }
      let at = foot, w = 0
      b.patch(i ? 34 : 42, i ? 14 : 20, [i===2 ? 2 : 0,id+i,.72,i], (u,v) => {
        if (v===0) {
          at = axis(u)
          // Close even the buried end: the downhill face can be exposed.
          w = radius*(1+1.24*(1-u)**6+.18*cos(12*u+angle))*(1-u**5)*Math.min(1,24*u)
        }
        const t = TAU*v + wind*u*.46
        const r = w*(1+.13*sin(4*t+7*u+angle)+.065*cos(7*t-5*u))
        return [at[0]+r*cos(t), at[1], at[2]+r*sin(t)]
      }, true)

      // Each crotch carries its own unfurling fan; some are swept down
      // beneath the crown so the underside reads from the valley floor.
      const tip = axis(.96), face = yaw+angle+wind
      const fan = i===0 ? 5 : 3
      const length = rise*pick(.33,.51)
      for (let j=0; j<fan; j++) {
        const f = j/(fan-1)-.5
        blade(tip,face+f*2.35,length*pick(.73,1.17),length*(f+.22-i*.19),length*.29,true)
      }
      if (i===2) {
        silk(tip,face,.148)
        continue
      }

      const start = axis(i ? .79 : .53)
      const direction = i ? yaw+pick(1.9,3.87) : yaw
      const dx = cos(direction), dz = sin(direction)
      const reach = pick(7.3,12.1), skew = pick(-3.4,3.4)
      const end = start[1]+pick(-2.65,3.82)
      const bow = pick(2.2,4.8), width = pick(1.8,3.35)
      const twist = pick(-.59,.59)
      function limb(u: number, v: number): Point {
        const t = TAU*v, f = sin(t), belly = sin(PI*u)
        const w = width*(.56+.7*belly+.12*sin(10*u+angle))*(1-(1-u)**15)*(1-u**7)
        const pleat = .095*cos(5*t+8*u+angle) + .043*sin(9*t-5*u)
        const depth = w*(f+.75*pleat) + skew*u + 1.91*belly*sin(6*u+angle)
        const lift = w*(.36*cos(t)+pleat+.21*f*f+twist*f*belly)
        const along = reach*u + .41*w*f*belly
        return [start[0]+dx*along-dz*depth, start[1]+(end-start[1])*u+bow*belly+lift,
          start[2]+dz*along+dx*depth]
      }
      b.patch(29,18,[0,angle,.71,0],limb,true)
      const lip = limb(.73,.31)
      blade(lip,direction+.97,4.23,-2.27,1.14,false)
      for (let j=0; j<4; j++) {
        const drop = limb(.46+.08*j,.41+.027*sin(j*3.7))
        drop[1]+=.26
        const length = pick(1.12,3.57)
        const clearance = drop[1]-floor(drop[0],drop[2])-3.4
        if (clearance>.5) nectar(drop,Math.min(length,clearance),pick(.12,.29))
      }
    }
  }

  // Both the ground fans and the tall blooms grow from a single tilted cup.
  // A narrow range of azimuths produces a cockleshell instead of a full bell.
  function bloom(x: number, z: number, yaw: number, size: number, fan = false) {
    const c = cos(yaw), s = sin(yaw), id = pick(0, TAU)
    const main = size > 2.5 && !fan
    const tilt = fan ? pick(-.25, .23) : pick(.22, 1.22)
    const n = fan ? Math.floor(pick(4, 8)) : main ? Math.floor(pick(8, 12)) : 7
    const sweep = fan ? pick(1.31, 2.83) : TAU
    const height = fan ? -.11*size : size*pick(1.21, 1.68)
    const ground = floor(x,z), lean = fan ? 0 : size*pick(.24, .53)
    const local = (a: number, y: number, d: number): Point => [x+c*a-s*d, ground+y, z+s*a+c*d]
    if (!fan) {
      const base = size*.142
      const shoulder = local(.204*size, (height+.73)*.29-.73, lean*.0841)
      b.patch(main ? 31 : 17, main ? 21 : 12, [2,id,.7,0], (u,v) => {
        const theta = TAU*v + 2.9*u
        const r = base*(.67 + 2.18*pow(1-u,5) + .68*pow(u,5)) * (1+.13*sin(6*theta+u*6))
        return local(.21*size*sin(TAU*u) + r*cos(theta), (height+.73)*u-.73, lean*u*u + r*sin(theta))
      }, true)
      // Spread into a low, twisting buttress before sinking back into the
      // hillside. Follow the actual bed along the entire length of each toe.
      for (let j = 0; j < (main ? 6 : 3); j++) {
        const a = id + j*2.4, end = size*pick(.86,1.46), bend = pick(-.48,.48)
        const dx = x-shoulder[0], dz = z-shoulder[2]
        let px = 0, py = 0, pz = 0
        b.patch(14, 8, [j%3 === 1 ? 3 : 2,id+j,.64,j%4], (u,v) => {
          if (v === 0) {
            const reach = end*u
            px = shoulder[0]+u*dx+reach*cos(a+bend*sin(PI*u))
            pz = shoulder[2]+u*dz+reach*sin(a+bend*sin(PI*u))
            const bed = floor(px,pz)
            py = bed + (shoulder[1]-bed)*pow(1-u,4) - .19*pow(u,6)
          }
          const r = base*(1-u**2)*(.71+.17*sin(9*u+id))*(j%3 === 1 ? .48 : 1)
          return [px-r*sin(a)*cos(TAU*v), py+r*sin(TAU*v), pz+r*cos(a)*cos(TAU*v)]
        }, true)
      }
      // Fork the stem into lower flowering arms, with alternating long
      // leaves cradling the forks. One flank stays bare as an approach.
      for (let j = 0; j < (main ? 3 : 1); j++) {
        const a = yaw + id + j*2.08, reach = size*pick(.45,.77)
        const dx = cos(a)*reach, dz = sin(a)*reach
        const tip: Point = [x+dx, ground+height*pick(.27,.53), z+dz]
        b.strand([shoulder, [x+dx*.65, shoulder[1]+size*.056,z+dz*.65], tip],
          [base*.64,base*.38,base*.21], [2,id+j,.65,j], 12, 7)
        for (let k = -1; k <= (main ? 1 : 0); k++) {
          blade(tip, a+.91*k, size*pick(.37,.6), size*pick(.11,.45), size*.17, true)
        }
        blade([x+.27*dx,ground-.07,z+.27*dz], a+1.03, size, size*.33, size*.32, false)
      }
      b.bead(local(0, height, lean), size*.195, size*.18, [3,id,.94,0])
    }
    for (let j = 0; j < n; j++) {
      const a = fan ? PI*.5 + sweep*(j/(n-1) - .5) : sweep*j/n + id
      const pigment = id + j*2.4, length = size*pick(.79,1.17)
      const width = length*(fan ? .31 : .49), roll = pick(-.4,.4)
      b.patch(main ? 19 : 11, main ? 13 : 8, [1,pigment,main ? .76 : .43,j%4], (u,v) => {
        const f = v*2-1, flare = pow(sin(.07 + 3.01*u), .62)
        const theta = a + roll*u + .19*sin(PI*u)
        const ridge = sin(6.6*f + 4*u + pigment) + .37*sin(13*f - 4*u)
        const across = width*f*flare*(.44 + .98*u)
        const radial = length*u*(1 + .046*ridge) + .017*size
        const along = radial*cos(theta) - across*sin(theta)
        const lift = radial*sin(theta) + across*cos(theta)
        const flute = width*flare*(.35*f*f + .43*f*cos(5*u+pigment) + .105*ridge)
        const depth = flute + length*(.22*u + .19*sin(PI*u) - .125*sin(TAU*u) + .13*u*cos(pigment))
        return local(along, height + lift*cos(tilt) + depth*sin(tilt), lean + depth*cos(tilt) - lift*sin(tilt))
      })
    }
    if (main) {
      for (let j = -2; j <= 2; j++) nectar(local(j*size*.071, height, lean+.083*size), pick(.84,1.73), pick(.09,.16))
    }
  }

  // A pouring lip can part around an eye of air, fold over itself in a
  // turn, or stretch into a thin pleated film with loose filaments.
  function cascade([x,y,z]: Point, yaw: number, split: boolean) {
    const c = cos(yaw), s = sin(yaw), bow = pick(-1.76,1.76), id = pick(0,TAU)
    const part = split ? pick(1.32,2.14) : 0, reach = pick(.95,2.47)
    const n = Math.floor(pick(5,9))
    for (let j = 0; j < n; j++) {
      const lane = 2*j/(n-1)-1, film = j === Math.floor(n/2) || (split && j === 1)
      const side = lane < 0 ? -1 : 1
      const width = film ? pick(.47,.85) : pick(.045,.138)
      const spread = 1.48*lane + side*part*.4
      const foot = floor(x+c*reach-s*spread,z+s*reach+c*spread)-.52
      b.patch(film ? 35 : 25, film ? 14 : 7, [7,id+j*.44,.71,yaw], (u,v) => {
        const belly = sin(PI*u), toe = pow(u,6)
        const a = TAU*v, f = cos(a)
        const shift = (bow + side*part)*belly + spread*u + lane*.36*sin(TAU*u)
        const sweep = reach*(.38*u+.62*toe) + .58*belly*sin(5*u+lane)
        const turn = .94*sin(5*u+id)+.73*lane*u
        const w = width*(.26+.74*pow(u,.34)+.95*toe)
        const pleat = sin(a)*(film ? .23 : 1) + .14*sin(f*8+u*5+id)
        const along = sweep + w*(pleat*cos(turn)-f*sin(turn))
        const across = shift + w*(f*cos(turn)+pleat*sin(turn))
        return [x+c*along-s*across, foot+(y-foot)*pow(1-u,1.53), z+s*along+c*across]
      }, true)
    }
  }

  function well(x: number, z: number, yaw: number) {
    // Neighbours pick different sections through the same current: a
    // cleft heart, two unequal wings, an open whirl, rarely a vast canopy.
    const rhythm = 1.71*ix + 2.42*iz + current*.31 + (seed & 127)
    const form = Math.floor(3.52*(.5 + Math.atan2(sin(rhythm),cos(rhythm))/TAU))
    const size = pick(4.6,5.93), y = floor(x,z) + pick(6.43,8.3)
    const id = pick(0,TAU), hand = current > 0 ? 1 : -1
    const c = cos(yaw), s = sin(yaw), bias = pick(.12,.37)
    const local = (a: number, h: number, d: number): Point =>
      [x+size*(a*c-d*s), y+size*h, z+size*(a*s+d*c)]
    function crown(u: number, v: number): Point {
      const a = TAU*v + 1.46*u
      const ripple = .085*sin(5*a+6*u+id) + .037*cos(9*a-u*5)
      const f = pow(sin(PI*u),.61)
      if (form === 0) {
        const r = f*(.38+.63*u)*(1+ripple), w = r*cos(a)
        const cleft = .36*u*u/(1+37*w*w)
        return local(w + bias*(1-u)**3, 1.16*u-.66-cleft + .58*w*w, .72*r*sin(a)+.26*w)
      }
      if (form === 1) {
        const w = 2*u-1, r = f*(.67+.2*cos(4.1*w+id)+ripple)
        const lift = .72*w*w + bias*w*hand - .17*cos(w*6.4)
        return local(w*1.26, lift+.26*r*cos(a), r*sin(a)+.53*w*w)
      }
      if (form === 2) {
        const bend = hand*u*5.56, r = f*(.32+.13*sin(7*u)+ripple)
        const span = .67 + .33*u + r*cos(a)
        return local(span*cos(bend), .79*u-.42 + .25*cos(2*bend) + r*sin(a), span*sin(bend))
      }
      const r = 1.26*f*(1+ripple)
      const hem = r*r*(.22 + .11*sin(3*a+id) + .49*bias*sin(a))
      return local(r*cos(a), .52*u - hem, r*sin(a)*.88)
    }
    b.patch(58, 52, [0,id,.68,0], crown, true)
    const arc = form === 0 || form === 3
    const outlets = form === 3 || (form === 1 && bias > .25) ? 2 : 1
    for (let i = 0; i < outlets; i++) {
      const p = arc ? crown(form === 3 ? .32 : .19, .26+.48*i) : crown(.34+.37*i, form === 1 ? .39 : .66)
      p[1] += .38
      cascade(p, yaw+PI*(i+.21), i === 0 && form !== 3)
    }
    // A row of unequal liquid pearls, tucked under one lip rather than
    // hanging a single gold plumb line below every island.
    const n = Math.floor(pick(3,7))
    for (let i = 0; i < n; i++) {
      const p = arc ? crown(.21,.54+i*.04) : crown(.57+i*.037,form === 1 ? .36 : .67)
      p[1] += .21
      nectar(p, pick(.76,2.33), pick(.08,.22))
    }
    if (form === 0) b.bead(local(bias,-.72,0), size*.087, size*.14, [3,id,.67,0], .4)
    // Fragments drift away from the far rim in the direction of the roll.
    const wing = arc ? crown(.49,.87) : crown(.82,.38)
    for (let i = 0; i < (form === 1 ? 3 : 2); i++) {
      const at: Point = [wing[0],wing[1]-.5*i,wing[2]]
      blade(at, yaw+PI*.64+.36*i, pick(2.23,4.2), pick(-1.66,1.23), pick(.68,1.29), i === 1)
    }
  }

  // A rising current winds around a walk-in eye. The crest narrows and
  // reverses into a single falling thread, rather than closing another roof.
  function spring(x: number, z: number, yaw: number, size: number, height: number, hand: number) {
    const winds = pick(1.12, 1.69)*TAU*hand, id = pick(0, TAU)
    const base = floor(x+cos(yaw)*size, z+sin(yaw)*size)
    function scroll(u: number, v: number): Point {
      const a = yaw + winds*u, t = TAU*v + 3.2*u
      const wave = .11*sin(5*t+u*6) + .05*cos(9*t-u*11)
      const r = size*(.31 + .09*cos(12*u+id) + wave*.48)*(1 - .89*pow(u,5) - .72*pow(1-u,12))
      const radial = size*(1 + .19*sin(8*u) - .39*u) + r*cos(t)
      const y = base - 1.45 + (height+1.45)*u + r*sin(t)*1.27 - 1.1*pow(u,11)
      return [x + radial*cos(a), y, z + radial*sin(a)]
    }
    b.patch(size > 3 ? 98 : 66, size > 3 ? 28 : 21, [0,id,.68,0], scroll, true)
    const tip = scroll(1, .5)
    b.bead(tip, size*.102, size*.12, [3,id,.69,0])
    silk(tip, yaw+winds, size*.061)
    for (let i = 0; i < 4; i++) {
      const u = .76 + i*.042
      const p = scroll(u, .75-3.2*u/TAU)
      p[1] += .22
      nectar(p, pick(.69,1.59), pick(.087,.17))
    }
  }

  // Short crests peeling back towards the prevailing current. The feet of
  // each row follow the slope even if the shoal straddles a ridge.
  function shoal(x: number, z: number, yaw: number, length: number) {
    const c = cos(yaw), s = sin(yaw), id = pick(0,TAU)
    const rise = length*pick(.36,.78)
    let bed = 0
    b.patch(29, 16, [0,id,.46,0], (u,v) => {
      const along = length*(u*2-1), arc = .49*sin(4.7*u+id)
      if (v === 0) bed = floor(x+c*along-s*arc, z+s*along+c*arc)
      const crest = rise*sin(PI*u)**2*(.81+.19*cos(9*u+id))
      const t = PI*v, overhang = sin(t)*crest
      const across = arc + cos(t)*(.11+.47*crest) + .53*overhang
      const y = bed - .29 + overhang*(1+.078*cos(7*t+6*u))
      return [x+c*along-s*across, y, z+s*along+c*across]
    })
  }

  // A broad liquid vein can support another trail. Transport only the
  // *horizontal* normal around bends: even a full turn never rolls the
  // walking surface upside down. The path points describe the top seam.
  function trellis(path: Point[], breadth: number) {
    const id = pick(0,TAU), rows = (path.length-1)*9
    const curve = new CatmullRomCurve3(path.map(p=>new Vector3(...p)))
    const spine = curve.getPoints(rows)
    let nx = 0, nz = 0, width = 0, depth = 0, roll = 0
    let row = -1
    function section(u: number) {
      const i = Math.round(rows*u)
      if (i===row) return
      row = i
      const a = spine[max(0,i-1)], b = spine[min(rows,i+1)]
      const length = hypot(b.x-a.x,b.z-a.z)
      nx = (b.z-a.z)/length
      nz = (a.x-b.x)/length
      const cap = Math.sqrt(min(1,16*u*(1-u)))
      width = breadth*cap*(1+.126*sin(14*u+id)+.077*sin(25*u-id))
      depth = breadth*(.47+.12*cos(12*u+id))
      roll = .18*sin(9*u+id)
    }
    function vein(u: number, v: number): Point {
      section(u)
      const at = spine[row]
      const t = TAU*v, f = sin(t)
      const ripple = .052*sin(5*t+14*u+id) + .024*cos(8*t-17*u)
      const side = width*f*(1+ripple)
      // Keep the top seam on the spline all the way to a thin landing lip.
      // Tapering the top down into the belly produces a vertical snag at the toe.
      const h = depth*width/breadth*(cos(t)-1) + width*f*(roll+f*(.23+ripple))
      return [at.x+side*nx, at.y+h, at.z+side*nz]
    }
    b.patch(rows,20,[0,id,.43,0],vein,true)
    // Younger, shorter fronds unfurl underneath, leaving the vein exposed.
    // Hang drops from its actual underside rather than from the centreline.
    for (let j=0; j<3; j++) {
      const u = .32 + j*.22 + pick(-.04,.04)
      section(u)
      // Unfurl away from the low trail; the overpass remains clear below
      // even on seeds where the whole arch curls the other way.
      const side = ix===0 && iz<0 && iz>=-3 ? (nx*spine[row].x<0 ? -1 : 1) : (j===1 ? -1 : 1)
      const p = vein(u,.5-.19*side)
      const face = Math.atan2(nz*side,nx*side)
      blade(p,face+.3,pick(3.7,5.8),pick(-2.7,-.8),breadth*.79,false)
      blade(p,face-.31,3.8,pick(-1.5,.3),breadth*.53,true)
      if (j===1 && abs(p[0])>4 && p[1]>floor(p[0],p[2])+5) {
        silk(p,face,.156)
        silk(vein(u+.022,.5-.15*side),face+.37,.076)
      }
      for (let k=0; k<4; k++) {
        const s = u+(k-1.5)*.017
        const drop = vein(s,.5-side*(.07+.032*k))
        drop[1]+=.16
        const gap = drop[1]-floor(drop[0],drop[2])-3.9
        if (gap>.6) nectar(drop,min(gap,pick(1.2,3.55)),pick(.11,.22))
      }
    }
  }

  // A long, bowed stalk opens into a tilted trumpet with a rolled, deeply
  // scalloped rim. The young fronds unfurl lower down, in its lee.
  function trumpet(x: number, z: number, yaw: number, height: number, size: number) {
    const id = pick(0,TAU), c = cos(yaw), s = sin(yaw)
    const ground = floor(x,z), lean = size*pick(.31,.64)
    const local = (a: number, h: number, d: number): Point => [x+c*a-s*d,ground+h,z+s*a+c*d]
    function stalk(u: number, v: number): Point {
      const t = TAU*v + 3.2*u
      const r = size*(.092+.16*(1-u)**5+.073*u**9)*(1+.17*cos(5*t+9*u+id))*min(1,u*21)
      return local(lean*u*u + size*.138*sin(TAU*u)+r*cos(t),
        (height+1.24)*u-1.24, .163*size*sin(PI*u)+r*sin(t))
    }
    b.patch(28,12,[2,id,.74,0],stalk,true)
    const lobes = Math.floor(pick(4,8)), tilt = pick(.29,.79)
    function cup(u: number, v: number): Point {
      const t = TAU*v + .83*u, flute = sin(lobes*t+id-2.6*u)
      const lip = .16*flute+.047*cos(lobes*t*2+id-5*u)
      const r = size*(.025+.93*u+.28*sin(PI*u)-.26*u**9)*(1+lip*u)
      const h = size*(.82*u-.52*u**5-.085 + lip*1.51*u)
      const a = r*cos(t), d = r*sin(t)
      return local(lean+a,height+h-tilt*a,d)
    }
    b.patch(14,48,[1,id,.67,1],cup,true)
    const heart = local(lean,height,0)
    b.bead(heart,size*.171,size*.23,[3,id,.86,0])
    for (let j=0; j<5; j++) {
      const a = yaw+id+TAU*j/5
      blade(heart,a,size*pick(1.12,1.64),size*pick(-.67,.55),size*.39,true)
      const p = cup(.66,.78+.055*j)
      nectar(p,size*pick(.31,.91),size*pick(.026,.051))
    }
    const fork = stalk(.61,.47)
    for (let j=-1;j<=1;j++) blade(fork,yaw+j*.79,size*.92,size*(.17+j*.41),size*.34,true)
  }

  // The same patch of hillside carries a colony, not evenly spaced props.
  // Dry ridges comb their blades downhill; valleys hold upright, beaded
  // shoots. The six-wide sections are reserved for these small silhouettes.
  function tuft(x: number, z: number, size: number) {
    const y = floor(x,z), dx = floor(x-.52,z)-floor(x+.52,z), dz = floor(x,z-.52)-floor(x,z+.52)
    const steep = dx*dx+dz*dz>.62
    const yaw = steep ? Math.atan2(dz,dx) : pick(0,TAU)
    const wet = !steep && y<13+3*current
    // Negative ink IDs are supple growth. A brush can still grab a whole
    // shoot, but a passing shoulder folds it away instead of hitting a wall.
    const n = 3+Math.floor(pick(0,wet ? 4 : 3))
    const curl = pick(-.49,.58), raised = pick(0,1)<(steep ? .74 : .35)
    const neck = raised ? size*pick(.26,.68) : -.09
    const sx = raised ? .4*size*cos(yaw) : 0, sz = raised ? .4*size*sin(yaw) : 0
    if (raised) {
      b.patch(10,6,[-2,yaw,.73,0],(u,v)=>{
        const r = size*(.049+.12*(1-u)**4+.06*u**7)
        const reach = u*u*(1+.42*sin(PI*u))
        return [x+sx*reach+r*cos(TAU*v),y-.48+u*(neck+.48),z+sz*reach+r*sin(TAU*v)]
      },true)
    }
    for (let j=0; j<n; j++) {
      const fan = j/(n-1)-.5, angle = yaw + fan*(steep ? 2.56 : 4.41)+pick(-.23,.23)
      const c = cos(angle), s = sin(angle), id = pick(0,TAU)
      const length = size*pick(.48,1.25), width = length*pick(.15,.43)
      const reach = length*(wet ? .61 : 1.05)
      const lift = length*((wet ? .96 : steep ? -.22 : .48)+curl+.45*fan)
      b.patch(10,6,[-1,id,.49,j%4],(u,v)=>{
        const f = 2*v-1, belly = sin(PI*u)
        const side = width*((.041+belly**.67)*f+.61*sin(4*u+id)*u)
        const along = reach*(u-(.21+.12*curl)*u**6+.06*f*belly)
        const h = lift*u + length*(.37*belly-.14*sin(TAU*u)) + width*belly*(.54*f*f+f*fan)
        return [x+sx+c*along-s*side,y+neck+h,z+sz+s*along+c*side]
      })
    }
    if (wet) {
      const id = pick(0,TAU)
      b.patch(12,6,[-3,id,.64,0],(u,v)=>{
        const r = size*(.027+.137*sin(PI*u**4)**2)*(1-u**24)
        const a = size*.37*sin(4*u)*u
        return [x+a*cos(yaw)+r*cos(TAU*v),y+size*1.55*u-.084,z+a*sin(yaw)+r*sin(TAU*v)]
      },true)
    }
  }

  // Give the first three cells a shared composition. d is distance north
  // of the cove, not distance from a moving cell boundary.
  const north = (d: number) => -d-iz*CELL
  const level = (d: number) => floor(0,north(d))
  if (ix===0 && iz===-1) {
    const hand = seed&1 ? 1 : -1
    const toe = floor(4*hand,north(14))
    const tip = level(29)+pick(6.1,8.6)
    trellis([
      [3.9*hand,toe+.67,north(12.4)], [4*hand,toe+1.17,north(14.5)],
      [4.8*hand,level(19)+2.8,north(19)], [4.4*hand,level(23)+4.8,north(23)],
      [0,tip-.54,north(26.7)], [-5.7*hand,tip+.61,north(28.3)],
      [-9.8*hand,tip+1.14,north(32)], [-10.7*hand,tip-.7,north(36.3)],
      [-8.1*hand,level(41)+3.2,north(41)], [-4.3*hand,level(44)-.64,north(44)],
    ],1.74)
    // A small buttress under the jump lip and a bloom facing into the cove.
    shoal(6.18*hand,north(15.35),1.34,1.76)
    bloom(-5.85*hand,north(15.9),hand*.54,pick(2.05,2.47))
    trumpet(-8.8*hand,north(21.8),hand>0 ? .85 : PI-.85,pick(9.2,13.3),pick(4.3,5.7))
    trumpet(10.5*hand,north(30.1),hand>0 ? PI-.52 : .52,pick(14,22),pick(5.1,7.1))
    if (current>0) spring(10.6*hand,north(40.4),turn,4.3,pick(12,17),hand)
    else vault(10.1*hand,north(40.7),1.32,6.3,pick(8.1,14),true)
    for (let j=0;j<7;j++) {
      const sign = (j===0 || pick(0,1)<.48) ? -hand : hand
      const d = 11.1+j*5.12+pick(-1.36,1.36)
      const r = pick(4.12,7.1)
      const size = pick(.98,2.36)
      tuft(sign*r,north(d),size)
      tuft(sign*(r-.76),north(d+pick(.88,1.92)),size*pick(.35,.72))
      if (j%3===2) tuft(-sign*pick(4.7,6.7),north(d-2.3),size*1.24)
    }
    return b.geometry()
  }
  if (ix===0 && iz===-2) {
    // From the eastern bank one can see either an entire coil around a
    // trumpet, or a hanging garden with its trail folded along the north rim.
    // Both spill onto the high ridge and leave the low approach open.
    const toe = floor(-3.85,north(47.6)), crown = level(64)+pick(19.1,22.1)
    const bend = pick(-.26,.48)
    const lower = max(7.25,toe+4.35)
    const coil = (seed & 1)!==0
    // The crest follows the regional relief. Share its height change across
    // the whole bend so a high seed never turns one span into a vertical wall.
    const crest = crown+2.84, rise = crest-16.4
    const landing = level(79)-1.34, fall = crest-landing
    const middle: Point[] = coil ? [
      [-8.6,20.8,north(63.8+bend)], [-12.7,24.1,north(60.7)], [-13,26.4,north(56.5)],
      [-10.1,28.4,north(53.5+bend)], [-6.2,30.6,north(54.3)],
      [-4.3,crown,north(58.9)], [-3.1,crown+1.9,north(64.3)],
    ] : [
      [-7.9,16.4+.21*rise,north(64.3)], [-8.6,16.4+.41*rise,north(68.7)],
      [-6.3,16.4+.60*rise,north(72.1+bend)], [-2.2,16.4+.79*rise,north(71.4)],
    ]
    trellis([
      [-3.6,toe-.55,north(45.8)], [-3.85,toe+.75,north(47.6)],
      [-4.6,lower,north(52)], [-3.68,max(12,lower+3.1),north(57.2)],
      [-4.3,16.4,north(61.1)], ...middle,
      [1.8,crest,north(68.8)], [7.6,crest-.24*fall,north(69.3)],
      [10.8,crest-.49*fall,north(73)], [8.6,crest-.76*fall,north(77.5)],
      [4.15,landing,north(79)],
    ],1.73)
    if (coil) trumpet(-8.35,north(58.1),turn,crown+8.7-floor(-8.35,north(58.1)),5.7)
    else if (current>0) well(-11.3,north(54.9),turn)
    else grove(-13.2,north(56),1.25,pick(19,27))
    if (seed&2) {
      well(11.5,north(46.2),turn)
      bloom(12.5,north(65.1),.71,pick(1.68,2.35),true)
    } else if (current>.19) {
      trumpet(9.4,north(49),2.51,pick(11.7,18.2),pick(4.6,6.4))
      bloom(12.5,north(63.6),.71,pick(1.68,2.35),true)
    } else {
      vault(10.9,north(48.6),-.17,6.3,pick(10,13.6),false)
      trumpet(14.7,north(65.5),3.81,pick(12.4,19.8),pick(3.8,5.1))
    }
    tuft(11.8,north(53.4),1.59)
    tuft(13.1,north(61.7),1.74)
    if (current<-.3) bloom(-10.1,north(73.1),.75,pick(4.6,5.6))
    else spring(-10.9,north(73.4),turn,4.73,pick(14,22),1)
    for (let j=0; j<12; j++) {
      const d = 47.5+j*2.71+pick(-1.21,1.21)
      const x = pick(-1,1)>.15 ? pick(3.88,7.5) : -pick(4.2,9.4)
      if (x>0 && abs(d-63.7+.472*x)<4.8) continue
      tuft(x,north(d),pick(.91,2.31))
    }
    return b.geometry()
  }
  if (ix===1 && iz===-2) {
    spring(-1.3,-4.3,turn,5.3,pick(14.2,23.5),-1)
    bloom(6.8,6.2,turn+.31,pick(3.3,5.2))
    trumpet(-8.3,15,turn,pick(12.4,23),pick(4.2,6.8))
    for (let j=0;j<7;j++) tuft(pick(-8,11),pick(-14,13),pick(1.2,2.74))
    return b.geometry()
  }
  if (ix===0 && iz===-3) {
    const top = level(92), hand = current<0 ? -1 : 1
    trellis([
      [4.25*hand,level(81)-2,north(81)], [5.3*hand,level(85)+.75,north(85)],
      [5.8*hand,top+3.1,north(89)], [4.55*hand,top+5.6,north(92.5)],
      [0,top+6.82,north(95.3)], [-5.2*hand,top+6.1,north(94.6)],
      [-9.2*hand,top+2.66,north(96.4)], [-9.4*hand,top-3.1,north(102.3)],
      [-5.8*hand,level(106)-.47,north(106)],
    ],2.01)
    trumpet(-10.4*hand,north(91.7),turn,pick(21,29),pick(6.3,8.2))
    trumpet(9.2*hand,north(101),turn+1.6,pick(19,32),pick(5.3,7.8))
    bloom(-7.4*hand,north(84.2),.2,pick(3,4.07))
    vault(-2.1,north(117),.42,8.31,pick(13.8,20.1),true)
    for (let j=0;j<11;j++) {
      const x = (j%2 ? 1 : -1)*pick(3.8,9.7)
      tuft(x,north(79.7+j*3.01+pick(-.8,.8)),pick(1.2,2.43))
    }
    return b.geometry()
  }

  const {bank,core}=land.area(ix,iz)
  if (core?.kind==='nocturne') {
    // A long low arcade seen twice, above and below the mirror.
    const a=core.wide ? PI*.5 : 0
    for (let n=-1;n<=1;n++) {
      const t=n*8.2
      vault(-sin(a)*t,cos(a)*t,a+.12*sin(phase+n),6.9-abs(n),n ? 6.7 : 10.2,!n)
    }
    bloom(2.9*cos(a),2.9*sin(a),phase,1.45,true)
    return b.geometry()
  }
  if (core?.kind==='citrine') {
    // A pleated sunburst. Its two tilted fans leave a walkable slit of sky.
    const a=core.wide ? PI*.5 : 0
    for (const hand of [-1,1]) {
      const x=cos(a)*3.85*hand, z=sin(a)*3.85*hand
      const yaw=a+(hand===1 ? 0 : PI)+.17*sin(phase)
      for (let n=0;n<9;n++) {
        const u=(n-4)/4, root: Point=[x,2.52,z]
        blade(root,yaw+u*1.67,6.6+abs(u)*3.6,(17.5-10*u*u)*pick(.97,1.09),1.9,false,true)
      }
      bloom(x+2.7*sin(a),z-2.7*cos(a),yaw,2,true)
    }
    return b.geometry()
  }
  if (bank) {
    // The eye can follow the saddle sideways between low, unequal banks.
    const facing=Math.atan2(bank.z-iz*CELL,bank.x-ix*CELL)
    for (let n=0;n<5;n++) {
      const u=pick(-11,11),v=(n%2 ? 1 : -1)*pick(8,12)
      const x=cos(facing)*u-sin(facing)*v, z=sin(facing)*u+cos(facing)*v
      if (!n) bloom(x,z,facing,pick(2.2,3.8),true)
      else tuft(x,z,pick(1.1,2.4))
    }
    return b.geometry()
  }

  // Dense stands alternate with low, open shores over several cells.
  const family = pick(0,1)<.3+.22*current ? 0 : Math.floor(pick(1,6))
  if (family === 0) {
    grove(...site(-4.1,1.65),turn,pick(17.8,29.8))
    trumpet(...site(6.9,-7.4),turn+1.38,pick(9.6,17.3),pick(3.7,6.1))
  } else if (family === 1) {
    bloom(...site(-4.8,1.7), turn-1.3, pick(4.5,6.42))
    bloom(...site(4.1,-6.6), turn+.46, pick(1.82,2.49))
    trumpet(...site(7.6,5.1),turn+1.62,pick(14,24.8),pick(4.5,7.3))
  } else if (family === 2) {
    well(...site(-2.8,-1.2), turn+pick(-.85,.85))
    const [x,z] = site(5.1,6.7)
    const h = floor(x,z)+pick(2.9,5.7)
    for (let j = 0; j < 3; j++) {
      blade([x+j*.34,h-j*.48,z], turn+PI+.43*j, pick(3.23,5.9), pick(-1.68,1.7), 1.13, false)
    }
    bloom(x,z,turn+2.48,pick(1.4,2.4),true)
  } else if (family === 3) {
    const hand = current < 0 ? -1 : 1
    spring(...site(-4.2,-3.7), turn, pick(4.4,6.31), pick(12.1,17.3), hand)
    if (pick(0,1) < .57) spring(...site(5.5,3.9), turn+PI, 3.16, pick(7.9,11.9), -hand)
    else trumpet(...site(6.5,6.4), turn+2.47, pick(12.3,24.6),pick(3.6,6.71))
  } else if (family === 4) {
    const span = pick(7.3,10.1)
    vault(...site(0,-3.3),turn,span,pick(10.4,18.8),true)
    if (current>.35) vault(...site(-1.8,6.3),turn-1.17,5.62,8.38,false)
    else bloom(...site(4.8,6.7),turn-.61,pick(1.37,2.46),true)
  } else {
    // Quiet tidal flats. A broken bank of shells faces open reflected sky.
    const count = Math.floor(pick(5,9))
    for (let j = 0; j < count; j++) {
      const a = j/(count-1)*2.99, r = pick(6.3,8.9)
      bloom(...site(r*cos(a), -r*sin(a)), turn+PI*.5-a, pick(1.35,3.1)+3.51*sin(a)**6, true)
    }
  }
  // Through the archipelagos, liquid buttresses connect successive banks.
  // A high crest halfway along can absorb the span, leaving two natural
  // ramps rather than a bridge hovering far above its approaches.
  if (family===2 || family===4 || family===5) {
    const path: Point[] = []
    const arch = pick(6.6,11.8), bias = pick(-3.3,3.3)
    const [ax,az] = site(-12.4,bias)
    const [bx,bz] = site(12.4,bias)
    const low = floor(ax,az)-.66, high = floor(bx,bz)-.66
    for (let j=0;j<=6;j++) {
      const u = j/6
      const [x,z] = site(24.8*u-12.4,bias+sin(TAU*u)*4.65)
      path.push([x,low+(high-low)*u+arch*sin(PI*u),z])
    }
    trellis(path,pick(1.58,2.31))
  }
  const patches = Math.floor(pick(2,family<=1 || current<-.55 ? 4 : 5))
  for (let i = 0; i < patches; i++) {
    const a = phase + i*2.4
    const distance = pick(9.8,12.25) / max(abs(cos(a)), abs(sin(a)))
    const x = distance*cos(a), z = distance*sin(a)
    if (pick(-1, 1) > .35*current) shoal(x, z, a+PI*.5, pick(2.36,4.46))
    else bloom(x, z, a+PI*.5, pick(1.42,3.62), true)
    const size = pick(1.18,2.62)
    tuft(x-2.4*sin(a),z+2.4*cos(a),size)
    tuft(x-3.2*sin(a)-cos(a),z+3.2*cos(a)-sin(a),size*.51)
  }
  // Plant the middle distance as well as the perimeter. Preserve gaps
  // between colonies for exploring, rather than filling the entire floor.
  for (let j=0;j<3;j++) {
    const a = phase+1.07+j*2.4, r = pick(4.6,8.2)
    tuft(r*cos(a),r*sin(a),pick(1.13,2.45))
  }
  if (b instanceof HighGarden) b.crown(seed,ix,iz,floor,pick,silk)
  return b.geometry()
}
