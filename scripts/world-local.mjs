import assert from 'node:assert/strict'
import {openCreateOptions} from './studio-controls.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'

// Run the deployed client and site Worker locally. Only the private AI service
// is simulated. The generated game differs from both built-in samples.
const bundle = buildSync({ entryPoints: ['src/game2d/samples.ts'], bundle: true, format: 'esm', write: false })
const { puzzleSample } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const initial = { ...puzzleSample, title: 'Lantern Garden', description: 'Light up the garden by bringing each parcel to a flower.' }
const changed = {
  ...initial, theme: 'dusk', background: '#271837',
  rules: initial.rules.map(rule => rule.replace('add score 1', 'add score 5').replace('score==2', 'score==10')),
}
const idea = 'A tiny grid puzzle in a garden'
const edit = 'Set the scene at dusk and give five points per parcel delivered.'
const calls = []
let blocked = 0
let errors = 0
async function generate(req) {
  if (req.method === 'GET') return Response.json({ enabled: true, remaining: 20 - calls.length })
  assert.equal(req.method, 'POST')
  assert(!req.headers.has('authorization') && !req.headers.has('cookie'))
  const data = await req.json()
  calls.push(data)
  assert.deepEqual(data, calls.length === 1 ? { prompt: idea, mode: 'world' }
    : { prompt: edit, base: { config: initial, art: null } })
  const usage = { inputTokens: 1600, outputTokens: 950, cachedTokens: 0 }
  return Response.json({ config: calls.length === 1 ? initial : changed, remaining: 20 - calls.length },
    { headers: { 'X-Jotcade-Metering': JSON.stringify(usage) } })
}

const options = worker => convertV4MiniflareOptions({
  host: '127.0.0.1', port: 0, https: true, cf: false,
  workers: [{
    name: 'site', modules: true, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    outboundService: () => { blocked++; return new Response(null, { status: 403 }) },
    ...worker,
  }],
})
const button = (root, name) => root.getByRole('button', { name, exact: true })
const fits = async page => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
const login = { username: 'local', password: randomUUID() }
const local = new Miniflare(options({ script: 'export default { fetch() { return Response.error() } }' }))
let phase = 'startup'
let browser
try {
  const { origin } = await local.ready
  assert.match(origin, /^https:\/\/127\.0\.0\.1:\d+$/)
  await local.setOptions(options({
    script: readFileSync('.tmp/worker/site.js', 'utf8').replaceAll('https://staging.jotcade.com', origin),
    bindings: { STAGING_LOGIN: JSON.stringify({
      digest: createHash('sha256').update(login.username + ':' + login.password).digest('hex'),
      expiresAt: Date.now() + 240000,
    }) },
    assets: {
      directory: 'dist-staging', binding: 'ASSETS', run_worker_first: true,
      routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
      assetConfig: { html_handling: 'none' },
    },
    durableObjects: { STUDIO: { className: 'StudioStore', useSQLite: true, unsafeUniqueKey: 'wd' } },
    serviceBindings: { GENERATOR: generate },
  }))
  assert.equal((await local.ready).origin, origin)
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  browser = await chromium.launch()
  const setup = async settings => {
    const context = await browser.newContext({
      baseURL: origin, ignoreHTTPSErrors: true, serviceWorkers: 'block', ...settings,
    })
    context.setDefaultTimeout(18000)
    context.on('weberror', () => errors++)
    await context.route('**/*', route => {
      if (new URL(route.request().url()).origin === origin) return route.continue()
      blocked++
      return route.abort()
    })
    return context.newPage()
  }
  const page = await setup({ viewport: { width: 1440, height: 960 }, httpCredentials: { ...login, origin, send: 'always' } })
  const account = await page.request.post('/api/signup', {
    headers: { Origin: origin }, data: { username: 'gardenmaker', password: randomUUID() },
  })
  assert.equal(account.status(), 200)
  const modal = page.getByRole('dialog')
  phase = 'generate a custom 2D game'
  await page.goto('/')
  await button(page, 'Log out').waitFor()
  await page.getByLabel('Game idea').fill(idea)
  await openCreateOptions(page)
  assert.equal(await button(modal, 'Custom 2D').getAttribute('aria-pressed'), 'true')
  await button(modal, 'Generate with OpenAI').click()
  await page.getByRole('heading', { name: initial.title }).waitFor()
  await page.getByText('Private preview', { exact: true }).waitFor()
  await fits(page)
  assert.equal(calls.length, 1)
  await button(page, 'Save game').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]+$/)
  const path = '/api/games/' + new URL(page.url()).pathname.split('/').at(-1)
  const read = async () => (await (await page.request.get(path)).json()).game
  const original = await read()
  assert.deepEqual(original.config, initial)
  assert.equal(original.prompt, idea)
  phase = 'review an AI edit before saving'
  await button(page, 'Game settings').click()
  await button(page, 'Edit with AI').click()
  await modal.getByLabel('Describe your changes').fill(edit)
  await button(modal, 'Generate changes').click()
  await button(modal, 'Apply changes').waitFor()
  await modal.getByRole('table', { name: 'Proposed changes' }).getByText('Rules', { exact: true }).waitFor()
  assert.equal(calls.length, 2)
  assert.deepEqual(await read(), original)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction(() => {
    const cover = document.querySelector('.ai-play canvas')
    if (!cover || cover.clientHeight < cover.parentElement.parentElement.clientHeight * 0.9) return false
    return cover.getContext('2d').getImageData(400,240,1,1).data[3] === 255
  })
  await page.screenshot({ path: '.tmp/world-creator.png', animations: 'disabled' })
  await button(modal, 'Play preview').click()
  await button(page, 'Play now').click()
  await button(page, 'Pause').waitFor()
  await button(page, 'Back').click()
  await button(modal, 'Apply changes').click()
  await modal.waitFor({ state: 'hidden' })
  const saved = await read()
  assert.equal(saved.version, original.version + 1)
  assert.deepEqual(saved.config, changed)
  assert.equal(saved.live, null)
  phase = 'publish and open the anonymous link'
  await button(page, 'Publish').click()
  await modal.getByRole('radio', { name: 'Public', exact: true }).check()
  await button(modal, 'Publish game').click()
  const link = new URL(await modal.getByLabel('Game link', { exact: true }).inputValue())
  assert.equal(link.origin, origin)
  assert.match(link.pathname, /^\/play\/[a-z0-9-]+$/)
  const phone = await setup({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const published = (await (await phone.request.get('/api' + link.pathname)).json()).game
  assert.equal(published.release.engine, 2)
  assert.deepEqual(published.config, changed)
  assert(!('prompt' in published) && !JSON.stringify(published).includes(edit))
  await phone.goto(link.pathname)
  await phone.getByRole('heading', { name: initial.title }).waitFor()
  await fits(phone)
  phase = 'isolated simulation and touch controls'
  const [worker] = await Promise.all([phone.waitForEvent('worker'), button(phone, 'Play now').tap()])
  const url = new URL(worker.url())
  assert.equal(url.origin, origin)
  assert.match(url.pathname, /^\/assets\/simulation\.worker-[\w-]+\.js$/)
  const script = await phone.request.get(url.pathname)
  assert.equal(script.status(), 200)
  assert.match(script.headers()['content-security-policy'], /connect-src 'none'/)
  const canvas = phone.getByTestId('game')
  const tick = async () => Number(await canvas.getAttribute('data-tick'))
  const waitForTick = async after => phone.waitForFunction(after =>
    Number(document.querySelector('[data-testid=game]')?.dataset.tick) >= after, after)
  await waitForTick(3)
  await fits(phone)
  // Wait for a neutral frame between discrete direction presses on a slow device.
  const move = async direction => {
    await button(phone, direction).tap()
    await waitForTick((await tick()) + 4)
  }
  for (let i = 0; i < 3; i++) await move('Right')
  assert.equal(await phone.getByLabel('Score', { exact: true }).textContent(), '5')
  phase = 'save, reload and win the edited game'
  await button(phone, 'Pause').tap()
  await button(phone, 'Save & exit').tap()
  await phone.reload()
  await button(phone, 'Continue game').tap()
  await button(phone, 'Resume').tap()
  assert.equal(await phone.getByLabel('Score', { exact: true }).textContent(), '5')
  for (const direction of ['Left', 'Down', 'Down', 'Left', 'Left']) await move(direction)
  await button(phone, 'Left').tap()
  await phone.getByText('You win!', { exact: true }).waitFor()
  await phone.getByText('10', { exact: true }).waitFor()
  await button(phone, 'Play again').waitFor()
  await fits(phone)
  assert.equal((await read()).plays, 1)
  assert.equal(calls.length, 2)
  assert.equal(errors, 0)
  assert.equal(blocked, 0)
  console.log('Passed local custom 2D. Creation, contextual editing, preview, publication, sandbox, phone input, saved replay and verified victory.')
} catch (error) {
  const line = error.stack?.match(/world-local\.mjs:(\d+)/)?.[1] ?? '?'
  throw Error('Custom 2D failed during ' + phase + ' at line ' + line + ' (' + error.name + ')')
} finally {
  await browser?.close()
  await local.dispose()
}
