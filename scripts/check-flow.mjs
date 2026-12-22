// The rules of the running paint, on the real landscape but without a browser:
// the same place left alone, dug, bridged, cut, undone and visited again.
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('../', import.meta.url))
const server = await createServer({ root, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false } })
const load = name => server.ssrLoadModule(`/src/${name}.ts`)

const store = new Map()
globalThis.localStorage = {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => { store.set(key, String(value)) },
}
globalThis.location = { search: '' }

try {
  const { Color, Scene, ShaderMaterial, Vector2, Vector3, Vector4 } = await import('three')
  const [{ World }, { Journal }, { Springs }, { Parch }, { GROUND, STRAND }, { bounds }] =
    await Promise.all(['world', 'journal', 'springs', 'parch', 'rill', 'form'].map(load))

  const [{ Land }, { relief, openWater }, { Motion }] = await Promise.all(['habitat', 'relief', 'motion'].map(load))
  const kinds = ['amber', 'bells', 'citrine', 'cove', 'crystal', 'drift', 'grotto', 'harps', 'lantern', 'nocturne', 'pearl', 'ribbon', 'wood']
  // Re-enter the same district from the other side of the world. Its
  // landings, tide levels and the heights on both sides of a seam agree.
  const layouts = new Set()
  for (const seed of [0, 183917, 48216, 65842, 94133, 76319, 0xffffffff]) {
    const land = new Land(seed), close = land.nearby(0, 0)
    layouts.add(close.map(p => p.kind + ':' + p.x + ',' + p.z).join('/'))
    for (const places of [close, land.nearby(1216000, -7806400), land.nearby(-34913, 106007)]) {
      assert.deepEqual(places.map(p => p.kind).sort(), kinds, 'A seed excluded a biome')
      for (const { x, z, kind } of places) {
        assert.equal(land.kind(x / 32, z / 32), kind, 'Guide points to a different formation')
        if (!['wood', 'cove', 'harps', 'citrine', 'nocturne'].includes(kind)) {
          assert.equal(relief(land, x + 4, z - 2), 3, 'A floating formation has lost its bed')
          assert.equal(openWater(land, x + 4, z - 2), 3, 'A stream misses the open water')
        }
        for (const u of [16, 48, 80]) {
          assert(Math.abs(relief(land, x + u - .0001, z + 5) - relief(land, x + u + .0001, z + 5)) < .003)
          assert(Math.abs(relief(land, x - 4, z - u - .0001) - relief(land, x - 4, z - u + .0001)) < .003)
        }
      }
    }
    assert.deepEqual(land.nearby(0, 0), close, 'Return journey moved a biome')
  }
  assert.equal(layouts.size, 7, 'Different codes lead to identical walks')

  // An earlier poured bridge and its home animal predate the two new
  // neighbours. A later save across the hills must not remap either place.
  const savePrefix = 'liquid-bloom.1.183917.'
  const sculpture = [{ kind: 'pour', pigment: 4, radius: .9, points: [[-66, 9, 2], [-59, 10, 6]] }]
  store.set(savePrefix + 'shapes', JSON.stringify(sculpture))
  store.set(savePrefix + 'friends', JSON.stringify(['-2,0:0']))
  const earlier = new Journal()
  assert.equal(earlier.land.kind(-2, 0), undefined)
  const ground = relief(earlier.land, -64, 0)
  assert.notEqual(ground, 3, 'A new lake flooded an old bridge')
  const next = earlier.land.nearby(700, 900).find(p => p.kind === 'grotto')
  earlier.remember(new Vector3(next.x, 3, next.z), 0, 0, 0, true)
  const back = new Journal()
  assert.equal(relief(back.land, -64, 0), ground)
  assert.deepEqual(back.strokes, sculpture)
  assert.equal(back.land.kind(next.x / 32, next.z / 32), 'grotto')
  store.clear()
  console.log('land: all biomes near and far; return, seams and earlier saves agree')

  // Only what the streams ask of the walker: a place to stand and a clock.
  function visit(seed, at) {
    location.search = `?seed=${seed}`
    const journal = new Journal(), scene = new Scene(), skin = new ShaderMaterial()
    const world = new World(scene, journal, skin, skin, () => {}, skin, skin, skin, () => {})
    const walk = {
      world, journal, studio: {}, feet: new Vector3(...at), local: new Vector3(), time: 0, rill: { falls: 0, pan: 0 },
      motion: new Motion(), controls: { yaw: 0, interactive: true }, sound: { cue() {}, chime() {}, drop() {} },
    }
    world.follow(walk.feet)
    const springs = new Springs(scene, {}, '', walk, skin, new Parch({}))
    const drops = { splash() {} }, heard = []
    springs.onBloom = shape => heard.push(shape)
    springs.onLate = () => heard.push('late')
    const wait = seconds => {
      for (let t = 0; t < seconds; t += .05) {
        walk.time += .05
        springs.update(.05, drops)
      }
    }
    wait(.1)
    const draw = stroke => { journal.record(stroke); world.shape(stroke, false) }
    const rewind = redo => world.shape(journal.rewind(redo), false)
    return { scene, world, journal, walk, springs, heard, wait, draw, rewind, place: id => springs.places.get(id) }
  }

  const path = ({ at, n }) => Array.from({ length: n }, (_, i) => [at[3 * i], at[3 * i + 1], at[3 * i + 2]])
  const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])
  const pose = ({ bloom, shape, spilling }) => ({ rise: bloom.rise, open: bloom.open, wake: bloom.wake, shape, spilling })
  const cove = [-.12, 0, -6]

  // The offspring of a remembered spring can be one tile further out
  // than its source. Approach it before that outer tile has streamed in.
  store.set(savePrefix + 'oldBanks', '[]')
  store.set(savePrefix + 'waters', JSON.stringify({ '0,2': { id:'0,2', x:11, z:69, rise:3,
    font:{ x:-1, z:82, hx:1, hz:0, tall:1 }, kin:{ id:'0,2+', x:17, z:80, rise:3 } } }))
  const fringe = visit(183917, [-64, 3, 96])
  for (const x of [0, -96, 0, -96, 0]) {
    fringe.walk.feet.set(x, 4, 80)
    fringe.world.follow(fringe.walk.feet); fringe.wait(.1)
    const first=fringe.place('0,2'), second=fringe.place('0,2+')
    if (x===0) {
      assert(Number.isFinite(second.bloom.mass.mesh.geometry.boundingSphere.radius))
      assert(first && second && fringe.world.fixtures.filter(p=>p.x===17 && p.z===80).length===1)
    } else assert(!first && !second, 'An orphaned bud survived unloading')
  }
  store.clear()

  // Walk each first bearing all the way to the arrival cue. A clear line
  // on a map isn't enough: a steep lip or a single root can block the way.
  const crossing = visit(183917, [-.12, 0, 7.12])
  // At this seam on the way from the Echo Orchid to Honeywood, the
  // tangent to the next triangle alone leaves a 0.55 mm uphill step.
  {
    const {shore,origin}=crossing.world
    const dir=new Vector2(Math.sin(1.79),-Math.cos(1.79)).multiplyScalar(8.85)
    for (const hz of [30,60,120]) {
      const m=new Motion(), p=new Vector3(13.493718,1.699,-8.356835).sub(origin)
      const y=p.y=shore.height(p.x,p.y,p.z)
      m.advance(1/hz,p,shore,dir,false,false,false)
      assert(p.y<=y+1e-9,'Gained height on a steep bank')
      for (let i=1;i<hz*3;i++) m.advance(1/hz,p,shore,dir,false,false,false)
      assert(p.x+origin.x>19 && p.z+origin.z>-5,'Pinned on the bank at '+hz+' Hz')
    }
  }
  for (const [x,z] of [[-64,0],[64,0],[0,64]]) {
    const {world, walk: {feet}} = crossing, {shore,origin} = world
    const m = new Motion(), here = new Vector3()
    feet.set(-.12,0,7.12); world.follow(feet)
    const dir = m.velocity.clone().set(x-feet.x,z-feet.z).setLength(2.6)
    const remaining = () => Math.hypot(feet.x-x,feet.z-z)
    for (let k=0;k<900 && remaining()>14.6;k++) {
      here.subVectors(feet,origin)
      m.advance(1/30,here,shore,dir,false,false,false)
      feet.addVectors(here,origin)
      world.follow(feet)
    }
    assert(remaining()<14.7, 'Blocked passage to '+x+','+z+' at '+feet.toArray())
  }

  store.clear()
  const steps = visit(183917, [64, 7.1, -8])
  // Finish the time-sliced search in the untouched wood before any test
  // pour can move the spring and change the falls below.
  for (let i = 0; i < 400 && !steps.place('2,0'); i++) steps.wait(.05)
  assert(steps.place('2,0')?.spring, 'No spring in Honeywood')
  {
    // The slanting, interwoven roots below the orchid used to catch a
    // shoulder between knee and chest height, then block the way back.
    const { origin, shore } = steps.world
    const stand = (x, z) => {
      const p = new Vector3(x, steps.world.groundAt(x, z), z).sub(origin)
      p.y = shore.height(p.x, p.y, p.z)
      return p
    }
    const toward = new Vector2(.5, Math.sqrt(.75)).multiplyScalar(2.45)
    const feet = stand(67.01962, -8.28205), walker = new Motion()
    for (let i = 0; i < 46; i++) {
      walker.advance(1/30, feet, shore, toward, false, false, false)
      assert(shore.headroom(feet, .09) > 0, 'Walked into a braided root')
    }
    assert(feet.x + origin.x > 68.5, 'Did not slide around the curved shoulder')

    // A saved position from that approach must still be escapable.
    const caught = stand(67.858, -6.828), loaded = new Motion(), from = caught.clone()
    assert(!shore.clearStep(caught))
    loaded.advance(1/30, caught, shore, new Vector2(), false, false, false)
    assert(caught.distanceTo(from) < 1e-6, 'Moved without input')
    toward.negate()
    for (let i = 0; i < 30; i++) loaded.advance(1/30, caught, shore, toward, false, false, false)
    assert(caught.distanceTo(from) > 1.8 && shore.clearStep(caught), 'Still wedged after backing out')

    // Slide and jump into a tall pour head on, then catch just its flank.
    const y = steps.world.groundAt(64, 2), run = new Vector2(8.85, 0)
    steps.draw({ kind: 'pour', pigment: 3, radius: .64, points: [[64, y-.3, 2], [64, y+5, 2]] })
    assert(!shore.clearStep(stand(64, 2)), 'Recovery chose the inside of a post')
    for (const z of [2, 2.3]) {
      const p = stand(61, z), m = new Motion()
      let high = 0
      for (let i = 0; i < 90; i++) {
        m.advance(1/60, p, shore, run, i === 11, i === 15, false)
        assert(Math.hypot(p.x + origin.x - 64, p.z + origin.z - 2) > .82, 'Cut through a post')
        high = Math.max(high, p.y - y)
      }
      assert(high > 1.8 && high < 3 && m.grounded, 'Lost the jump or climbed the post')
      assert(z === 2 ? p.x + origin.x < 64 : p.x + origin.x > 65, 'Incorrect slide around post')
    }
    steps.rewind(false)
  }

  // Play the high step from below, then the jade and blue falls. Lingering
  // doesn't strike twice; coming back the other way reverses the phrase.
  steps.draw({ kind: 'pour', radius: .33, pigment: 3, points: [[65.12, 9.84, -13.01], [62.52, 9.36, -12.31]] })
  steps.draw({ kind: 'pour', radius: .33, pigment: 4, points: [[62, 8.1, -12.17], [58.11, 7.93, -11.94]] })
  steps.wait(7)
  const notes = []
  steps.walk.sound.chime = (degree, gain) => { if (gain > .29) notes.push(degree) }
  steps.walk.motion.pace = .8
  for (const [start, sign] of [[69, -1], [53, 1]]) {
    for (let i = 0; i <= 80; i++) {
      const x = start + sign * i / 5
      steps.walk.feet.set(x, steps.world.groundAt(x, -11.7), -11.7)
      steps.wait(.05)
    }
  }
  assert.equal(notes.length, 6, 'A fall was silent or played twice on one pass')
  assert(new Set(notes).size > 1, 'Distinct pigments and drops all sounded alike')
  assert.deepEqual(notes.slice(3), notes.slice(0, 3).reverse())
  store.clear()

  // As the studio digs: a gentle fall from the stream towards the roots.
  function channel(game, from, to) {
    const ground = game.springs.freeze(from[0], from[2], 20), radius = .93, points = []
    let floor = Infinity
    for (let k = 0; k <= 12; k++) {
      const x = from[0] + (to[0] - from[0]) * k / 12, z = from[2] + (to[2] - from[2]) * k / 12
      floor = Math.min(ground(x, z) - .62 * radius, floor - .02)
      points.push([x, floor, z])
    }
    return { kind: 'melt', trough: true, radius, pigment: 4, afterPlot: game.journal.collection.plots.length, points }
  }
  // From the nearest point of a stream that lies above the roots.
  function lead(game, { drinker: { x, y, z }, spring: { stream: { course } } }) {
    const from = path(course).filter((p, i) => course.kind[i] === GROUND && p[1] > y + .3)
      .reduce((a, b) => flat(a, [x, y, z]) < flat(b, [x, y, z]) ? a : b)
    game.draw(channel(game, from, [x + (from[0] - x) * .2, 0, z + (from[2] - z) * .2]))
  }
  // From below the spout to a point above the closed bud.
  function bridge({ drinker: { x, y, z }, spring: { stream: { course } } }, pigment) {
    const from = path(course)[7], to = [x, y + 3.3, z]
    return { kind: 'pour', radius: .55, pigment, points: Array.from({ length: 21 }, (_, k) => from.map((v, i) => v + (to[i] - v) * k / 20)) }
  }

  // Untouched, the paint runs past and the bloom sleeps.
  const game = visit(183917, cove), place = game.place('0,0')
  assert(place, 'No bloom behind the first curtain')
  const { drinker, spring } = place, root0 = [drinker.x, drinker.y, drinker.z]
  const wild = path(spring.stream.course)
  assert(!spring.stream.course.bloom, 'The first bloom drinks without any help')
  const nearest = wild.filter((_, i) => spring.stream.course.kind[i] === GROUND)
    .reduce((a, b) => flat(a, root0) < flat(b, root0) ? a : b)
  assert(flat(nearest, root0) > 2.5 && flat(nearest, root0) < 9, 'The stream should pass close by')
  game.wait(6)
  assert.deepEqual(pose(place), { rise: 0, open: 0, wake: 0, shape: 'r', spilling: false })

  {
    // Keep an old single garden. Plant the little flower as its eighth
    // cutting, then move it. Both drops belong to the first planting alone.
    const { Collection, riverFlowers }=await load('collection')
    const bed = {x:1,y:0,z:0,pin:{i:0,j:0,mesh:0,face:0,u:0,v:0}}
    let page = {plot:{x:0,y:0,z:0,yaw:0},plants:Array.from({length:7},(_,k)=>
      ({id:'old'+k,kind:1,gene:k,at:{...bed,x:k*.25},awarded:true}))}
    const remember = p=>{ page=structuredClone(p) }
    const old = new Collection(page,remember)
    assert.equal(old.nectar,0)
    assert(old.pick({id:'mother',kind:riverFlowers.tulip,gene:2}))
    assert.equal(old.plant({...bed,x:20}),0, 'Planting in the wild should not award garden nectar')
    assert(old.pick(old.picked.get('mother')))
    assert(old.plant(bed)>0)
    const moved = new Collection(page,remember)
    assert.equal(moved.nectar,2, 'Missing the garden or the flower reward')
    assert(moved.pick(moved.picked.get('mother')))
    assert.equal(moved.plant(bed),0)
    assert.equal(new Collection(page,remember).nectar,2, 'Replanting minted nectar')
  }

  // A pearl is a trial, not a permanent course, discovery or second spring.
  assert(game.springs.taste(drinker.x, drinker.y + 2, drinker.z, new Color(0xf23376)))
  game.wait(5)
  assert(place.bloom.open > .93 && !place.spilling)
  assert(!game.journal.waters['0,0'].grown)
  const nearby=new Vector3(drinker.x+2,drinker.y,drinker.z)
  assert.equal(game.journal.awakened,0)
  assert(!place.offering && game.springs.growth(nearby)<1, 'A pearl unlocked collecting')
  game.wait(10)
  assert.equal(place.bloom.open, 0)

  // A resting walker can choose to follow the very same thread shown
  // on the bed. The air above it must not catch a jump.
  const unit = new Vector4(), { currents, shore, origin } = game.world
  const start = wild.find((p, i) => i > 5 && spring.stream.course.kind[i] === GROUND &&
    currents.at(...p, unit))
  assert(start && !currents.at(start[0], start[1] + 3, start[2], unit))
  const rider = new Motion(), pos = new Vector3(...start).sub(origin), still = rider.velocity.clone()
  pos.y = shore.height(pos.x, pos.y, pos.z)
  const depart = pos.clone()
  for (let i = 0; i < 18; i++) {
    const x = pos.x + origin.x, z = pos.z + origin.z, river = rider.water
    rider.flowing = currents.at(x, pos.y, z, river)
    river.z -= x; river.w -= z
    rider.advance(1 / 60, pos, shore, still, i === 0, false, false)
  }
  assert(pos.distanceTo(depart) > 1 && rider.riding, 'The stream did not carry the walker')
  rider.advance(1 / 60, pos, shore, still, false, true, true)
  assert(!rider.riding && !rider.grounded && rider.velocity.length() > 3, 'Jump lost its momentum')

  // A channel to the roots raises it. What it cannot hold runs on.
  lead(game, place)
  game.wait(1)
  assert.equal(place.bloom.wake, 0, 'Paint needs time to get there')
  game.wait(14)
  assert.equal(spring.stream.course.end, 'root')
  const risen = pose(place)
  assert(risen.rise > 2 && risen.open === .5 && risen.spilling && risen.shape === 'r', JSON.stringify(risen))
  assert(place.spills[0].course.n > 10)
  const dug = path(spring.stream.course), seedlings = game.springs.seedlings.map(({ id, kind }) => id + kind)
  assert(seedlings.length > 1, 'Nothing grows beside the channel')
  const grown = store.get('liquid-bloom.1.183917.waters')

  assert.equal(game.journal.awakened,1)
  assert(place.offering && game.springs.growth(nearby)===1)
  assert(game.journal.collection.pick(place.flower))
  const sap=game.journal.collection.bag[0].sap
  assert(sap && sap[0]>sap[2], 'The little bloom did not inherit its golden stream')

  // Undo dries it out, redo gives back the same course and no second prize.
  game.rewind(false)
  game.wait(8)
  assert.deepEqual(pose(place), { rise: 0, open: 0, wake: 0, shape: 'r', spilling: false })
  assert.deepEqual(path(spring.stream.course), wild)
  assert.equal(game.springs.seedlings.length, 0)
  assert.equal(game.journal.awakened,1, 'Undo should close only the dry hollow, not lock the world again')
  assert(!place.offering && game.springs.growth(nearby)<1)
  game.rewind(true)
  game.wait(15)
  assert.deepEqual(path(spring.stream.course), dug)
  assert.deepEqual(pose(place), risen)
  assert.deepEqual(game.springs.seedlings.map(({ id, kind }) => id + kind), seedlings)
  assert.equal(store.get('liquid-bloom.1.183917.waters'), grown, 'Redo counted as a new discovery')
  assert(!place.offering, 'Redo gave back the harvested flower')

  // Everything follows from the saved strokes, at once, on the next visit.
  const again = visit(183917, cove)
  assert.equal(again.journal.awakened,1)
  assert(!again.place('0,0').offering)
  assert.deepEqual(again.journal.collection.bag[0].sap,sap)
  assert.deepEqual(path(again.place('0,0').spring.stream.course), dug)
  assert.deepEqual(pose(again.place('0,0')), risen)
  // Far enough to unload it, and back. Nothing of it may linger in the scene.
  const held = again.scene.children.length
  again.walk.feet.set(8 * 32, 20, 0); again.world.follow(again.walk.feet); again.wait(.2)
  assert(!again.place('0,0'), 'A distant place stays loaded')
  again.walk.feet.set(...cove); again.world.follow(again.walk.feet); again.wait(.5)
  assert.equal(again.scene.children.length, held, 'A place left something behind')
  assert.deepEqual(path(again.place('0,0').spring.stream.course), dug)
  assert.deepEqual(pose(again.place('0,0')), risen)

  // Hours later there is more to find beside it, however short the stream is,
  // and what was there before has not moved.
  const shoots = visit => visit.springs.seedlings.map(({ id, kind, x, z }) => [id, kind, x.toFixed(2), z.toFixed(2)].join(' '))
  const planted = shoots(again), clock = JSON.parse(grown)
  clock['0,0'].grown.r -= 7 * 3600e3
  store.set('liquid-bloom.1.183917.waters', JSON.stringify(clock))
  const later = visit(183917, cove)
  later.wait(16)
  assert.equal(shoots(later).length, 7)
  assert.deepEqual(shoots(later).slice(0, planted.length), planted)
  assert.deepEqual([...game.heard, ...again.heard, ...later.heard], ['r', 'late'], 'Said too much or too little')
  store.set('liquid-bloom.1.183917.waters', grown)

  // The same bloom fed from above opens flat instead, in the strand's colour.
  game.rewind(false)
  game.wait(8)
  const strand = bridge(place, 3)
  game.draw(strand)
  game.wait(15)
  assert.equal(spring.stream.course.end, 'crown')
  const opened = pose(place)
  assert(opened.rise === 0 && opened.open === 1 && opened.shape === 'c' && opened.spilling, JSON.stringify(opened))
  assert(place.bloom.dye.y > .8, 'Jade from the strand is lost')
  assert(!place.offering && game.journal.awakened===1, 'A different solution counted a second mother')
  assert.notDeepEqual(place.flower.sap,sap)
  assert.deepEqual(game.journal.collection.bag[0].sap,sap, 'A new stream recoloured an earlier cutting')
  assert(place.bloom.mass.bounce(drinker.x - game.world.origin.x, drinker.z - game.world.origin.z) > 10)
  assert(!game.springs.seedlings.some(({ id }) => seedlings.includes(id)), 'Two solutions share their plants')

  // Cut in half, the strand spills where the cut is.
  const middle = strand.points[10]
  game.draw({ kind: 'melt', trough: false, radius: .9, pigment: 4, points: [middle] })
  game.wait(10)
  assert.equal(place.bloom.wake, 0, 'A cut strand still feeds the bloom')
  const cut = spring.stream.course, last = Array.from(cut.kind).lastIndexOf(STRAND)
  assert(flat(path(cut)[last], middle) < 2)

  // White paint parts in a prism. Coloured on the way there, it stays one.
  const cave = visit(94133, [-64, 8, -30]), prism = cave.place('-2,-1')
  const shades = () => prism.spills.map(({ course }) => course.dye.slice(0, 5)).map(dye => dye.indexOf(Math.max(...dye)))
  assert.equal(prism.breed, 'prism')
  lead(cave, prism)
  cave.wait(16)
  assert.equal(new Set(shades()).size, 3, `Three colours should leave the prism, not ${shades()}`)
  cave.rewind(false)
  cave.draw(bridge(prism, 2))
  cave.wait(16)
  assert.equal(prism.shape, 'c')
  assert.deepEqual(shades(), [0, 0, 0])

  // Air is local until the player jumps. The gift travels with them.
  const wood = visit(48216, [64, 8, 4]), air = wood.place('2,0')
  const step = away => wood.walk.feet.set(air.drinker.x + away, air.drinker.y, air.drinker.z)
  assert.equal(air.breed, 'air')
  step(2)
  wood.wait(.1)
  assert.equal(wood.walk.motion.weight, 1)
  lead(wood, air)
  wood.wait(16)
  assert(wood.walk.motion.weight < .5, `Weight ${wood.walk.motion.weight} beside an open air bloom`)
  step(14)
  wood.wait(.1)
  assert.equal(wood.walk.motion.weight, 1)

  const float=wood.walk.motion
  step(3.3); float.jumped=true; wood.wait(.05); float.jumped=false
  step(18); wood.wait(.2)
  assert(float.weight<.5, 'The Gravity Flower did not lend its lift')
  const remaining=float.gifts.left.air
  wood.walk.studio.enabled=true; wood.wait(1); wood.walk.studio.enabled=false
  assert.equal(float.gifts.left.air,remaining, 'Digging spent the gift')
  float.gifts.update(120,wood.walk,undefined); wood.wait(.1)
  assert.equal(float.weight,1, 'The borrowed lift did not expire')

  // A second bud drinks even at the boundary between a flowing point
  // and the first wet node in a pool. New or old banks use the same rule.
  const second=wood.place('2,0+')
  step(0); wood.wait(.2)
  const tributary=wood.springs.channel(second.site.id)
  assert(tributary, 'No stream near the second flower')
  wood.draw(channel(wood,tributary.from.toArray(),tributary.to.toArray()))
  wood.wait(20)
  assert(air.spilling && second.spilling, 'Overflow did not wake both plants')
  wood.rewind(false); wood.wait(9)
  assert(air.spilling && !second.spilling, 'Undoing the second cut dried the mother')

  // Two tiles find the same bank on their common edge.
  const seam = visit(48216, [80, 8, -4]), y = seam.world.groundAt(80, -4)
  seam.draw({ kind: 'melt', trough: true, radius: 1.1, pigment: 4, afterPlot: 0,
    points: [[77, y - .7, -5.3], [80.4, y - .8, -4], [84, y - .9, -2.2]] })
  const edge = new Map()
  let shared = 0, lowered = 0
  for (const cell of seam.world.cells.values()) {
    const bed = cell.surfaces[0], p = bed.mesh.geometry.getAttribute('position').array, rest = bed.restPositions
    for (let i = 0; i < p.length; i += 3) {
      if (Math.abs(cell.x + p[i] - 80) > .01 || Math.abs(cell.z + p[i + 2] + 4) > 4) continue
      const key = (cell.z + p[i + 2]).toFixed(2)
      if (p[i + 1] < rest[i + 1] - .3) lowered++
      if (edge.has(key)) { shared++; assert(Math.abs(edge.get(key) - p[i + 1]) < 1e-4, `Open seam at z ${key}`) }
      else edge.set(key, p[i + 1])
    }
  }
  assert(shared > 20 && lowered > 2, 'The channel never crossed the edge of the tile')

  // Cuts from before there were channels leave untouched ground alone.
  const old = visit(48216, [64, 8, 4]), bed = old.world.cells.get('2,0').surfaces[0].mesh.geometry.getAttribute('position')
  const before = Float32Array.from(bed.array), h = old.world.groundAt(66, 2)
  const melt = { kind: 'melt', radius: 1, pigment: 4, points: [[66, h, 2], [69, h, 1]] }
  old.draw(melt)
  assert.deepEqual(Float32Array.from(bed.array), before)
  assert(bounds(melt).right - 69 < 1.7, 'An old melt grew')

  // Every way into the game has a first place not far from it.
  store.clear()
  const entrances = [
    [183917, -.12, 7.12], [94133, -64, 10.7], [57608, -64, -53.3], [36104, -64, -117.3], [76319, -64, -181.3], [64827, -64, -245.3], [91247, -64, -309.3],
    [48216, 64, 7.1], [65842, -64, 10.7], [21405, 0, 74.7], [73091, 15.25, -56.5], [183918, -50.7, 0], [183922, -50.7, 0], [7, 15.25, -56.5],
  ]
  for (const [seed, x, z] of entrances) {
    const world = visit(seed, [x, 60, z])
    for (let k = 0; k < 400 && !world.springs.places.size; k++) world.wait(.05)
    world.wait(20)
    const all = [...world.springs.places.values()], first = all.filter(p => p.spring)
      .map(p => Math.hypot(p.site.x - x, p.site.z - z)).sort((a, b) => a - b)[0]
    assert(first > 4 && first < 48, `Seed ${seed}: first place ${first} m away`)
    for (const p of all) assert(!p.awake, `Seed ${seed}: ${p.site.id} drinks without any help`)
    for (const p of all) for (const q of all) {
      if (p !== q) assert(Math.hypot(p.site.x - q.site.x, p.site.z - q.site.z) > 7, `Seed ${seed}: ${p.site.id} stands in ${q.site.id}`)
    }
  }
  console.log(`flow: one place left alone, dug, bridged and cut; undo, redo, trip and reload agree; ${entrances.length} entrances have a first bloom`)
} finally {
  await server.close()
}
