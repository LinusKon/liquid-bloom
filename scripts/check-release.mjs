// Exercise the production files, not the development server. No game test hooks.
import assert from 'node:assert/strict'
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { chromium, firefox, webkit } from 'playwright-core'
import { preview } from 'vite'

const { values: { browser: channel, executablePath, software, silentOutput, proof } } = parseArgs({ options: {
  browser: { type: 'string', default: 'chrome' }, executablePath: { type: 'string' },
  software: { type: 'boolean' }, silentOutput: { type: 'boolean' }, proof: { type: 'string' },
} })
const engines = { chrome: chromium, msedge: chromium, firefox, webkit }
assert(Object.hasOwn(engines, channel), `Unknown browser: ${channel}`)
const engine = engines[channel]
assert(!software || engine === chromium, '--software requires Chrome or Edge')
assert(!silentOutput || engine === chromium, '--silentOutput requires Chrome or Edge')
const root = fileURLToPath(new URL('../', import.meta.url))
const dist = join(root, 'dist')
const site = new URL('https://linuskon.github.io/liquid-bloom/')
const required = new Set(['index.html', 'licenses.md', 'credits.txt', 'cover.jpg', 'favicon.svg'])
const audio = new Set(['bell', 'bird', 'lacquer', 'lamp', 'pearl', 'pet', 'plant', 'shape', 'stream', 'welcome'])
const assets = new Set()
for (const file of await readdir(dist, { withFileTypes: true, recursive: true })) {
  const path = relative(dist, join(file.parentPath, file.name)).replaceAll(sep, '/')
  if (file.isDirectory() && path === 'assets') continue
  assert(file.isFile(), `Unexpected directory or symlink: ${path}`)
  if (required.delete(path)) continue
  const match = /^assets\/([\w-]+)-[\w-]{8}\.(mp3|js|css)$/.exec(path)
  assert(match, `Unexpected release file: ${path}`)
  if (match[2] === 'mp3') assert(audio.delete(match[1]), `Unexpected recording: ${path}`)
  assets.add(path)
}
assert.deepEqual([...required, ...audio], [], 'Incomplete production build')
assert.match(await readFile(join(dist, 'licenses.md'), 'utf8'), /three[\s\S]+Permission is hereby granted/i)
if (proof) await mkdir(proof, { recursive: true })

// Read the original HTML like a link scraper, without relying on hydrated DOM.
async function card(page, response, base) {
  const tags = await page.evaluate(html => {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const tags = { title: doc.title, canonical: doc.querySelector('link[rel="canonical"]')?.href }
    for (const meta of doc.head.querySelectorAll('meta[content]')) {
      const name = meta.name || meta.getAttribute('property')
      if (name in tags) throw Error(`Duplicate ${name}`)
      tags[name] = meta.content
    }
    return tags
  }, await response.text())
  assert.equal(tags.canonical, site.href)
  assert.equal(tags['og:url'], site.href)
  assert.equal(tags['twitter:card'], 'summary_large_image')
  assert.match(tags.title, /Liquid Bloom/)
  assert(tags.description && tags['og:image:alt'])
  for (const prefix of ['og', 'twitter']) {
    assert.equal(tags[`${prefix}:image`], new URL('cover.jpg', site).href)
    assert.equal(tags[`${prefix}:title`], tags.title)
    assert.equal(tags[`${prefix}:description`], tags.description)
    assert.equal(tags[`${prefix}:image:alt`], tags['og:image:alt'])
  }
  const image = await page.evaluate(async url => {
    const res = await fetch(url)
    const file = await res.blob()
    const bitmap = await createImageBitmap(file)
    return [file.type, bitmap.width, bitmap.height]
  }, base + 'cover.jpg')
  assert.deepEqual(image, ['image/jpeg', 1200, 630])
  assert.deepEqual(image, [tags['og:image:type'], +tags['og:image:width'], +tags['og:image:height']])
}

// Resolve and hit-test the *current* button in a single browser task. On
// slow devices a timed caption can end between locator resolution and a read.
function aim(page, selector) {
  return page.evaluate(selector => {
    const target = document.querySelector(selector)
    if (!target) throw Error(`No ${selector}`)
    const {left, top, width, height} = target.getBoundingClientRect()
    const x = left + width / 2, y = top + height / 2
    const hit = document.elementFromPoint(x, y)
    if (!width || !height || target.disabled || target.closest('[inert]') || !target.contains(hit)) {
      throw Error(`${target.id} at ${x},${y} (${width}×${height}) hits ${hit?.id || hit?.tagName} in ${innerWidth}×${innerHeight}`)
    }
    return {x, y}
  }, selector)
}

async function stalledIntro(browser, base) {
  const page = await browser.newPage({ viewport: { width: 360, height: 600 }, isMobile: true, hasTouch: true })
  try {
    await page.clock.install()
    await page.goto(base + '?seed=48216')
    await page.locator('#enter:enabled').waitFor()
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
    const start = await aim(page, '#enter')
    await page.touchscreen.tap(start.x, start.y)
    const skip = await aim(page, '#skip')
    const first = await page.textContent('#line')
    await page.clock.fastForward(22000)
    assert.equal(await page.textContent('#line'), first, 'A late first frame skipped the opening line')
    assert.deepEqual(await aim(page, '#skip'), skip)
    await page.touchscreen.tap(skip.x, skip.y)
    assert(await page.locator('#welcome').isHidden(), 'Missed Skip after a late first frame')
    console.log('touch: delayed first frame kept the opening line and Skip')
  } finally {
    await page.close()
  }
}

async function play(browser, base, touch) {
  const mode = touch ? 'touch' : 'desktop'
  const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 720 }
  const page = await browser.newPage({
    viewport: software ? (touch ? { width: 360, height: 600 } : { width: 720, height: 414 }) : viewport,
    isMobile: touch && engine !== firefox, hasTouch: touch, reducedMotion: 'reduce',
  })
  page.setDefaultTimeout(software ? 120_000 : 30_000)
  const failures = []
  const missing = new Set(assets)
  // On runners without speakers select Chromium's native silent sink when
  // opening the device. Muting the default sink still tries to initialise it.
  if (silentOutput) await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor(options) { super({ ...options, sinkId: { type: 'none' } }) }
    }
  })
  // Observe the real graph in both cases. Renderer errors still fail.
  const audio = engine === chromium ? await page.context().newCDPSession(page) : null
  let mixer
  if (audio) {
    audio.on('WebAudio.contextCreated', ({ context }) => {
      if (context.contextType === 'realtime') mixer = context.contextId
    })
    await audio.send('WebAudio.enable')
  }
  async function audioTime() {
    assert(mixer, `${mode}: no realtime audio context`)
    const { realtimeData } = await audio.send('WebAudio.getRealtimeData', { contextId: mixer })
    return realtimeData.currentTime
  }
  await page.route('**/*', route => {
    const url = route.request().url()
    if (url.startsWith(base)) return route.continue()
    failures.push(`Outside Pages base: ${new URL(url).pathname}`)
    return route.abort()
  })
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', message => {
    if (message.type() === 'error' || /recordings? unavailable|shader error/i.test(message.text())) failures.push(message.text())
  })
  page.on('response', response => {
    if (!response.ok()) failures.push(`${response.status()} ${response.url()}`)
    else missing.delete(response.url().slice(base.length))
  })
  const see = selector => page.locator(selector).waitFor({ state: 'visible' })
  const choose = selector => touch ? page.locator(selector).tap() : page.locator(selector).click()
  const press = ({ x, y }) => touch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y)
  const shot = async name => {
    if (proof) await page.screenshot({ path: join(proof, `${mode}-${name}.jpg`), quality: 90 })
  }
  const ready = async name => {
    await see('#enter:enabled, #error:not([hidden])')
    assert(await page.locator('#error').isHidden(), `${mode}: WebGL 2 unavailable`)
    assert.equal(await page.textContent('#world-name'), name)
  }
  try {
    const response = await page.goto(base + (touch ? '?seed=48216' : ''))
    await ready(touch ? 'Honeywood' : 'Blossom Cove')
    if (!touch) await card(page, response, base)
    assert.equal(await page.locator('#menu').getByRole('button', { name: /garden/i }).count(), 0, 'Garden is a second start button')
    await shot('start')
    const intro = '#game.playing #skip[aria-label="Skip introduction"]'
    const result = await page.evaluateHandle(() => {
      const state = { skipped: false }
      document.getElementById('skip').addEventListener('click', event => {
        state.skipped = event.isTrusted
      }, { once: true })
      return state
    })
    await press(await aim(page, '#enter'))
    if (!touch && await page.locator('#mouse-look').isVisible()) {
      await page.keyboard.press('Tab')
      await page.waitForFunction(() => !document.pointerLockElement && !document.querySelector('#bay').classList.contains('captured'))
    }
    const skip = await aim(page, intro)
    if (!software) {
      // Keep the pointer in place through the first change of caption.
      const first = await page.textContent('#line')
      await page.waitForFunction(line => document.querySelector('#line').textContent !== line, first)
      assert.deepEqual(await aim(page, intro), skip, `${mode}: Skip moved with the caption`)
    }
    await press(skip)
    await page.locator('#game.playing #welcome[hidden]').waitFor({ state: 'attached' })
    assert((await result.jsonValue()).skipped, `${mode}: missed the Skip button`)
    await result.dispose()
    await see('#garden')
    assert(await page.locator('#plot-form').isHidden(), 'Starting a walk opened a garden preview')
    if (touch) {
      await see('#compass')
      assert.match(await page.textContent('#toward'), /Gravity Flower/, 'Skipping speech lost the first bearing')
    } else {
      await see('#pluck[data-action=wake]')
      await see('#bloom-mark:enabled')
      await aim(page, '#bloom-mark')
    }
    const started = audio && await audioTime()
    await livePicture(page, mode)
    await shot('play')
    if (audio) {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert(await audioTime() > started, `${mode}: Web Audio clock stalled`)
      console.log(`${mode}: realtime Web Audio advancing (${silentOutput ? 'silent output' : 'default output'})`)
    }
    if (touch) {
      await see('#pluck[data-action="find"]')
      await choose('#garden')
      await choose('#ground-here:enabled')
      await see('#garden[title*="0 of 8"]')
      await choose('#pluck[data-action="find"]')
      await see('#compass')
      assert.match(await page.textContent('#toward'), /Gravity Flower/)
      console.log(`${mode}: following the first bloom from the garden`)
      await page.keyboard.down('w')
      await see('#pluck[data-action="wake"]')
      await page.keyboard.up('w')
      await choose('#pluck[data-action="wake"]')
      await see('#channel-start')
      await shot('channel')
      await guideStream(page)
      await page.locator('#pluck[data-action="take"]').waitFor({timeout: software ? 300_000 : 30_000})
      console.log(`${mode}: the stream reached the roots`)
      await shot('awake')
      await choose('#pluck[data-action="take"]')
      await see('#hand')
      await choose('#garden')
      await see('#game:not(.travelling) #plant:enabled')
      await choose('#plant:enabled')
      await see('#nectar-count')
      assert.equal(await page.textContent('#nectar-count'),'1')
      await see('#garden[title*="1 of 8"]')
      const garden = await page.getAttribute('#garden', 'title')
      assert.match(garden, /[1-9]\d* pts/)
      await shot('garden')
      await choose('#pet')
      await page.locator('#garden-note').filter({ hasText: /nectar/i }).waitFor()
      await page.setViewportSize({ width: 844, height: 390 })
      await choose('#shape')
      await see('#studio #width')
      await shot('landscape')
      await choose('#finish')
      await choose('#pause')
      await page.reload()
      await ready('Honeywood')
      await choose('#enter')
      await see('#garden[title*="1 of 8"]')
      assert(await page.locator('#compass').isHidden(), 'Restarted the first walk after earning nectar')
      assert.equal(await page.getAttribute('#garden', 'title'), garden, 'Garden score changed on reload')
      await see('#nectar-count')
      assert.equal(await page.textContent('#nectar-count'),'1', 'The first nectar did not survive reload')
      await choose('#pause')
      await choose('#explore')
      await shot('explore')
      await choose('#made summary')
      await page.locator('#creations button').filter({hasText:'Garden 1'}).waitFor()
      await page.locator('#creations button').filter({hasText:'Channel 1'}).waitFor()
      await choose('#made summary')
      await choose('#places [data-tone="cove"]')
      await see('#compass')
      assert.match(await page.textContent('#toward'), /Blossom Cove/)
      assert.equal(await page.getAttribute('#garden', 'title'), garden, 'Choosing a place lost the garden')
    } else {
      await page.keyboard.press('f')
      await see('#channel-end')
      await choose('#finish')
      await page.keyboard.press('m')
      await see('#tools .sound[aria-pressed="false"]')
      await page.keyboard.press('m')
      await see('#tools .sound[aria-pressed="true"]')
      await page.keyboard.press('l')
      await see('#still')
      await page.keyboard.press('l')
      await page.keyboard.press('Escape')
      await see('#game:not(.playing) #enter')
      const position = () => page.evaluate(() => JSON.parse(localStorage.getItem('liquid-bloom.1.183917.visit')))
      const start = await position()
      await choose('#enter')
      await page.keyboard.down('w')
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      await page.keyboard.up('w')
      await page.keyboard.press('Escape')
      const end = await position()
      assert(Math.hypot(end.x - start.x, end.z - start.z) > 0, 'Walk did not move the player')
      await choose('#enter')
      await choose('#shape')
      const { width, height } = page.viewportSize()
      await page.keyboard.press('2')
      await page.mouse.move(width * .66, height * .70)
      await page.mouse.down()
      await page.mouse.move(width * .78, height * .58, { steps: 5 })
      await page.mouse.up()
      await choose('#undo:enabled')
      await see('#undo:disabled')
      await choose('#redo:enabled')
      await see('#undo:enabled')
      await shot('dig')
      await choose('#finish')
      await page.keyboard.press('Escape')
      const here = await position()
      await choose('#explore')
      await shot('explore')
      await choose('#made summary')
      await see('#creations button')
      assert.match(await page.textContent('#creations'), /Channel/)
      await choose('#made summary')
      await choose('#places [data-tone="wood"]')
      await see('#compass')
      assert.match(await page.textContent('#toward'), /Honeywood/)
      await shot('bearing')
      await choose('#compass')
      await page.keyboard.press('Escape')
      const facing = await position()
      assert(Math.hypot(facing.x - here.x, facing.z - here.z) < .02, 'Choosing a direction teleported the walker')
      assert.equal(page.url(), base, 'Walking to a biome started another save')
      await choose('#explore')
      await choose('#walks summary')
      await page.fill('#seed-input', '4294967296')
      await page.press('#seed-input', 'Enter')
      await see('#seed-input[aria-invalid="true"]')
      assert.match(await page.textContent('#seed-note'), /4294967295/)
      await page.fill('#seed-input', '76319')
      await Promise.all([page.waitForURL(base + '?seed=76319'), page.press('#seed-input', 'Enter')])
      await ready('Rainbell Wood')
      // The new walk loads speech on its first frame. Finish the transfer
      // before navigating back: WebKit reports an aborted fetch as a failure.
      const voices = page.waitForResponse(/\/welcome-[\w-]+\.mp3$/)
      await choose('#enter')
      await page.keyboard.press('b')
      await see('#undo:disabled')
      await (await voices).finished()
      await page.goto(base)
      await ready('Blossom Cove')
      await choose('#enter')
      await page.keyboard.press('b')
      await see('#undo:enabled')
    }
    assert.deepEqual([...missing], [], `${mode}: assets not loaded`)
    assert.deepEqual(failures, [], `${mode}: browser errors`)
    console.log(`${mode}: ${assets.size} assets, live colour, controls and saved state OK`)
  } catch (error) {
    if (failures.length) console.error(failures)
    if (!page.isClosed()) console.error(`${mode}:`, await page.locator('body').innerText())
    await shot('failure')
    throw error
  } finally {
    await page.close()
  }
}

// The game projects these two markers over the real terrain. On Chrome
// drag with a finger, including an interrupted drag before the real one.
async function guideStream(page) {
  const [a,b]=await page.evaluate(()=>['channel-start','channel-end'].map(id=>{
    const rect=document.getElementById(id).getBoundingClientRect()
    const x=rect.left+rect.width/2, y=rect.top+rect.height/2
    if (document.elementFromPoint(x,y)?.id!=='bay') throw Error(id+' is not reachable')
    return {x,y}
  }))
  if (engine!==chromium) {
    await page.mouse.move(a.x,a.y)
    await page.mouse.down()
    await page.mouse.move(b.x,b.y,{steps:14})
    await page.mouse.up()
    return
  }
  const input=await page.context().newCDPSession(page)
  const touch=(type,p)=>input.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]})
  await touch('touchStart',a)
  await touch('touchMove',b)
  await touch('touchCancel')
  assert(await page.locator('#undo').isDisabled(),'An interrupted swipe was committed')
  await touch('touchStart',a)
  for (let i=1;i<=14;i++) await touch('touchMove',{x:a.x+(b.x-a.x)*i/14,y:a.y+(b.y-a.y)*i/14})
  await touch('touchEnd')
  await input.detach()
}

// Sample immediately after a live draw, before compositing clears the buffer.
async function livePicture(page, mode) {
  const colours = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 16
    const ctx = canvas.getContext('2d')
    ctx.drawImage(document.querySelector('#bay'), 0, 0, 32, 16)
    resolve(new Set(new Uint32Array(ctx.getImageData(0, 0, 32, 16).data.buffer)).size)
  })))
  assert(colours > 64, `${mode}: empty playfield`)
}

async function recover(page) {
  const context = await page.evaluateHandle(() => document.querySelector('#bay').getContext('webgl2').getExtension('WEBGL_lose_context'))
  await context.evaluate(ext => ext.loseContext())
  await page.locator('#error').waitFor()
  await page.setViewportSize({ width: 898, height: 612 })
  await context.evaluate(ext => ext.restoreContext())
  await page.locator('#error').waitFor({ state: 'hidden' })
  await page.locator('#enter:enabled').click()
  await livePicture(page, 'Restored graphics')
  await context.dispose()
}

// Click Plant with the cursor free. When the other controls fade, the way
// back to mouse look must stay legible and work without another key press.
async function lookAfterNectar(page, savePrefix) {
  await page.locator('#pluck[data-action=take]').waitFor()
  await page.keyboard.press('f')
  await page.keyboard.press('g')
  await page.keyboard.down('s')
  await page.locator('#ground-here:enabled').waitFor()
  await page.keyboard.up('s')
  await page.keyboard.press('g')
  await page.locator('#plant:enabled').waitFor()
  await page.keyboard.press('Tab')
  await page.waitForFunction(() => !document.pointerLockElement)
  await page.locator('#plant').click()
  await page.locator('#nectar-count').waitFor()
  await page.locator('#invitation').filter({hasText:/Tab/}).waitFor()
  const hint = page.getByRole('button', {name:/Tab.*Look around/i})
  await hint.waitFor()
  await page.locator('#tools.quiet').waitFor()
  const sample = await page.waitForFunction(() => {
    function opacity(id) {
      let value = 1
      for (let el = document.getElementById(id); el; el = el.parentElement) value *= Number(getComputedStyle(el).opacity)
      return value
    }
    return opacity('pause') < .4 && {hint:opacity('mouse-look')}
  })
  assert((await sample.jsonValue()).hint > .9, 'Lost the mouse hint after earning nectar')
  await sample.dispose()
  if (proof) await page.screenshot({path:join(proof, 'desktop-nectar.jpg'), quality:90})
  // Placing the bed and pausing both save the actual view, not just the
  // pointer lock. Mouse movement alone must turn it in both axes.
  const view = () => page.evaluate(name => JSON.parse(localStorage.getItem(name)), savePrefix + 'visit')
  const before = await view()
  await hint.click()
  await page.waitForFunction(() => document.pointerLockElement?.id === 'bay')
  const {width, height} = page.viewportSize()
  await page.mouse.move(width*.45, height*.52)
  await page.mouse.move(width*.64, height*.63, {steps:8})
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await page.keyboard.press('Escape')
  await page.locator('#game:not(.playing) #enter').waitFor()
  const after = await view()
  assert(Math.abs(after.yaw-before.yaw) > .1 && Math.abs(after.pitch-before.pitch) > .05,
    'The mouse did not turn the camera after earning nectar')
  console.log('nectar: Look around stayed legible; clicking it restored horizontal and vertical mouse look')
}

// Stand where a stream passes the first sleeping bloom and dig one channel to
// its roots. The world has to answer, and to be found that way on return.
async function feed(browser, base) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' })
  const failures = [], savePrefix = 'liquid-bloom.1.183917.'
  page.on('pageerror', error => failures.push(error.message))
  page.on('console', message => { if (message.type() === 'error') failures.push(message.text()) })
  await page.addInitScript(([key, visit]) => localStorage.setItem(key, visit), [savePrefix + 'visit', JSON.stringify({
    x: .329, y: 0, z: -9.558, yaw: -.1419, pitch: -.3, facing: -.1419,
  })])
  const enter = async () => {
    await page.locator('#enter:enabled').click()
    await page.keyboard.press('k')
    await page.locator('#shape').waitFor()
  }
  try {
    await page.goto(base)
    await enter()
    await page.locator('#pluck:not([data-action="pick"])').waitFor()
    await page.keyboard.press('b')
    await page.locator('#studio #width').waitFor()
    await page.waitForFunction(() => !document.pointerLockElement)
    // Use the settled Dig view. Dropping a stroke during a camera
    // transition would aim somewhere different at each frame rate.
    await page.mouse.move(765, 247)
    await page.mouse.down()
    await page.mouse.move(644, 248, { steps: 12 })
    await page.mouse.move(543, 239, { steps: 12 })
    await page.mouse.up()
    await page.locator('#finish').click()
    await page.locator('#line').filter({hasText:'Echo Orchid'}).waitFor()
    const saved = await page.evaluate(key => localStorage.getItem(key), savePrefix + 'waters')
    assert(JSON.parse(saved)['0,0'].grown.r > 0)
    if (proof) await page.screenshot({ path: join(proof, 'desktop-bloom.jpg'), quality: 90 })
    if (engine === chromium) {
      await recover(page)
      assert.equal(await page.evaluate(key => localStorage.getItem(key), savePrefix + 'waters'), saved, 'Graphics recovery lost the bloom')
      console.log('bloom: resumed with the same discovery after losing WebGL and resizing the window')
    }
    await page.reload()
    await enter()
    await page.waitForTimeout(2000)
    assert.equal(await page.evaluate(key => localStorage.getItem(key), savePrefix + 'waters'), saved, 'A reload counted as a new discovery')
    if (engine === chromium) await lookAfterNectar(page, savePrefix)
    assert.deepEqual(failures, [], 'bloom: browser errors')
    console.log('bloom: one channel wakes it, and it is still awake after reloading')
  } finally {
    await page.close()
  }
}

const server = await preview({
  root, configFile: false, publicDir: false, appType: 'mpa', base: site.pathname,
  preview: { host: '127.0.0.1', port: 0, open: false },
})
try {
  const base = `http://127.0.0.1:${server.httpServer.address().port}${site.pathname}`
  const args = software ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu']
  const browser = await engine.launch(engine === chromium ? { channel, executablePath, args } : { executablePath })
  try {
    console.log(`${process.platform} ${process.arch}: ${channel} ${browser.version()}`)
    await play(browser, base, true)
    await play(browser, base, false)
    if (!software && engine === chromium) await stalledIntro(browser, base)
    // Ten seconds of growth are thousands of frames for a CPU renderer.
    if (!software) await feed(browser, base)
  } finally {
    await browser.close()
  }
  if (engine === chromium) {
    const fallback = await chromium.launch({ channel, executablePath, args: ['--disable-webgl'] })
    try {
      const page = await fallback.newPage()
      await page.goto(base)
      await page.locator('#error').waitFor()
      assert.match(await page.textContent('#error'), /WebGL 2/)
      assert(await page.locator('#menu').isHidden())
      console.log('WebGL disabled: recovery message visible instead of unplayable menu')
    } finally {
      await fallback.close()
    }
  }
} finally {
  await server.close()
}
