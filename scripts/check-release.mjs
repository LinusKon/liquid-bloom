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
  // Observe the game's own live mixer, including on hosts without speakers.
  // No injected audio context or exception filter: device errors still fail.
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
  // A CPU renderer can take several seconds per frame. Use a single hit test
  // for the timed intro instead of waiting through multiple composited frames.
  const aim = button => page.locator(`${button}:visible:enabled`).evaluate(target => {
    const rect = target.getBoundingClientRect()
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2
    if (target.closest('[inert]') || !target.contains(document.elementFromPoint(x, y))) {
      throw Error(`${target.id} is not reachable`)
    }
    return { x, y }
  })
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
    await shot('start')
    const intro = '#game.playing #skip[aria-label="Skip introduction"]'
    const result = await page.evaluateHandle(() => {
      const state = { skipped: false }
      document.getElementById('skip').addEventListener('click', event => {
        state.skipped = event.isTrusted
      }, { once: true })
      return state
    })
    await press(await aim('#enter'))
    const skip = await aim(intro)
    if (!software) {
      // Keep the pointer in place through the first change of caption.
      const first = await page.textContent('#line')
      await page.waitForFunction(line => document.querySelector('#line').textContent !== line, first)
      assert.deepEqual(await aim(intro), skip, `${mode}: Skip moved with the caption`)
    }
    await press(skip)
    await page.locator('#game.playing #welcome[hidden]').waitFor({ state: 'attached' })
    assert((await result.jsonValue()).skipped, `${mode}: missed the Skip button`)
    await result.dispose()
    await see('#garden')
    const started = audio && await audioTime()
    // Sample immediately after a live WebGL draw, before compositing clears its buffer.
    const colours = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 32
      canvas.height = 16
      const ctx = canvas.getContext('2d')
      ctx.drawImage(document.querySelector('#bay'), 0, 0, 32, 16)
      resolve(new Set(new Uint32Array(ctx.getImageData(0, 0, 32, 16).data.buffer)).size)
    })))
    assert(colours > 64, `${mode}: empty playfield`)
    await shot('play')
    if (audio) {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert(await audioTime() > started, `${mode}: Web Audio clock stalled`)
      console.log(`${mode}: realtime Web Audio advancing (${silentOutput ? 'silent output' : 'default output'})`)
    }
    if (touch) {
      await choose('#garden')
      await choose('#ground-here:enabled')
      await see('#garden[title*="0 of 8"]')
      await choose('#pluck')
      await choose('#plant:enabled')
      await see('#garden[title*="1 of 8"]')
      const garden = await page.getAttribute('#garden', 'title')
      assert.match(garden, /[1-9]\d* pts/)
      await shot('garden')
      await choose('#pet')
      await page.locator('#garden-note').filter({ hasText: /nectar/i }).waitFor()
      await page.setViewportSize({ width: 844, height: 390 })
      await choose('#shape')
      await choose('[data-tool="pull"]')
      await see('#studio[data-mode="pull"]')
      await shot('landscape')
      await choose('#finish')
      await choose('#pause')
      assert.equal(await page.textContent('#menu-garden span'), 'My gardens')
      await page.reload()
      await ready('Honeywood')
      assert.equal(await page.textContent('#menu-garden span'), 'My gardens')
      await choose('#enter')
      await see('#garden[title*="1 of 8"]')
      assert.equal(await page.getAttribute('#garden', 'title'), garden, 'Garden score changed on reload')
    } else {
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
      await choose('[data-tool="pour"]')
      // Touch browsers can keep hover active until the next tap.
      const pour = page.locator('[data-tool="pour"][aria-pressed="true"]')
      const highlight = () => pour.evaluate(el => getComputedStyle(el).backgroundColor)
      const hovered = await highlight()
      const { width, height } = page.viewportSize()
      await page.mouse.move(width * .6, height * .49)
      assert.equal(await highlight(), hovered, 'Hover obscures the selected brush')
      await page.mouse.down()
      await page.mouse.move(width * .76, height * .29, { steps: 4 })
      await page.mouse.up()
      await choose('#undo:enabled')
      await see('#undo:disabled')
      await choose('#redo:enabled')
      await see('#undo:enabled')
      await shot('pour')
      await choose('#finish')
      await page.keyboard.press('Escape')
      await choose('[data-pane="worlds"]')
      await page.fill('#seed-input', '4294967296')
      await page.press('#seed-input', 'Enter')
      await see('#seed-input[aria-invalid="true"]')
      assert.match(await page.textContent('#seed-note'), /4294967295/)
      await Promise.all([page.waitForURL(base + '?seed=76319'), choose('#worlds [data-seed="76319"]')])
      await ready('Rainbell Wood')
      await choose('#enter')
      await choose('#shape')
      await see('#undo:disabled')
      await page.goto(base)
      await ready('Blossom Cove')
      await choose('#enter')
      await choose('#shape')
      await see('#undo:enabled')
    }
    assert.deepEqual([...missing], [], `${mode}: assets not loaded`)
    assert.deepEqual(failures, [], `${mode}: browser errors`)
    console.log(`${mode}: ${assets.size} assets, live colour, controls and saved state OK`)
  } catch (error) {
    if (failures.length) console.error(failures)
    await shot('failure')
    throw error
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
  if (silentOutput) args.push('--disable-audio-output')
  const browser = await engine.launch(engine === chromium ? { channel, executablePath, args } : { executablePath })
  try {
    console.log(`${process.platform} ${process.arch}: ${channel} ${browser.version()}`)
    await play(browser, base, false)
    await play(browser, base, true)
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
