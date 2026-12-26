import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'

// A disposable StudioStore handles real sessions, drafts, publication, and usage.
// Replace the private AI binding locally so no API key or paid request is needed.
const login = { username: 'local', password: randomUUID() }
const base = JSON.parse(readFileSync('docs/qa/runner-prompts.json', 'utf8')).base
const draft = {
  title: 'Skyline Dash', description: 'Race across the rooftops and collect every coin.',
  prompt: 'A private idea about a fox on the coast.', art: 0, config: { ...base, seed: 101 },
}
const night = 'Make the fox faster, add a double jump and switch to a moonlit skyline.'
const sunset = 'Double the coin value and bring back the sunset.'
const shorten = 'Cut the level duration in half.'
const unsupported = 'Add a grappling hook.'
const denied = 'This runner does not support a grappling hook.'
const calls = []
let blocked = 0
const meter = { inputTokens: 620, cachedTokens: 0, outputTokens: 57 }
async function generator(request) {
  if (request.method === 'GET') return Response.json({ enabled: true, remaining: 30 - calls.length })
  const { prompt, base, ...extra } = await request.json()
  calls.push({
    prompt, base, extra, id: request.headers.get('Idempotency-Key'),
    leaked: request.headers.has('cookie') || request.headers.has('authorization'),
  })
  const remaining = 30 - calls.length
  const headers = { 'X-Jotcade-Metering': JSON.stringify(meter) }
  if (prompt === unsupported) return Response.json({ error: denied, remaining }, { status: 422, headers })
  const config = { ...base.config }
  let art = base.art
  if (prompt === night) {
    Object.assign(config, { speed: 'fast', jumpCount: 2 })
    art = 2
  } else if (prompt === sunset) {
    config.pointsPerItem *= 2
    art = null
  } else if (prompt === shorten) {
    config.durationSeconds /= 2
  } else {
    throw Error('Unexpected generation request')
  }
  return Response.json({ config, art, remaining }, { headers })
}

const settings = options => convertV4MiniflareOptions({
  host: '127.0.0.1', port: 0, https: true, cf: false,
  workers: [{
    name: 'site', modules: true, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    outboundService: () => { blocked++; return new Response(null, { status: 403 }) },
    ...options,
  }],
})
const button = (root, name) => root.getByRole('button', { name, exact: true })
const endpoint = '/api/preview'
const local = new Miniflare(settings({ script: 'export default { fetch() { return Response.error() } }' }))
let browser
let phase = 'local startup'
try {
  const { origin } = await local.ready
  assert.match(origin, /^https:\/\/127\.0\.0\.1:\d+$/)
  await local.setOptions(settings({
    script: readFileSync('.tmp/worker/site.js', 'utf8').replaceAll('https://staging.jotcade.com', origin),
    bindings: { STAGING_LOGIN: JSON.stringify({
      digest: createHash('sha256').update(login.username + ':' + login.password).digest('hex'),
      expiresAt: Date.now() + 180000,
    }) },
    assets: {
      directory: 'dist-staging', binding: 'ASSETS', run_worker_first: true,
      routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
      assetConfig: { html_handling: 'none' },
    },
    durableObjects: { STUDIO: { className: 'StudioStore', useSQLite: true, unsafeUniqueKey: 'ai' } },
    serviceBindings: { GENERATOR: generator },
  }))
  assert.equal((await local.ready).origin, origin)
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  browser = await chromium.launch()
  const options = { baseURL: origin, ignoreHTTPSErrors: true, serviceWorkers: 'block' }
  const visitor = await browser.newContext(options)
  const creator = await browser.newContext({
    ...options, viewport: { width: 1440, height: 960 },
    httpCredentials: { ...login, origin, send: 'always' },
  })
  creator.setDefaultTimeout(15000)
  let errors = 0
  creator.on('weberror', () => errors++)
  await creator.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin) return route.continue()
    blocked++
    return route.abort()
  })
  const get = async (path, context = creator) => {
    const response = await context.request.get(path, { maxRedirects: 0 })
    assert.equal(response.status(), 200)
    return response.json()
  }
  const post = async (path, data, status = 200, headers = {}) => {
    const response = await creator.request.post(path, { headers: { Origin: origin, ...headers }, data, maxRedirects: 0 })
    assert.equal(response.status(), status)
    return response.json()
  }
  phase = 'new creator and public game'
  await post('/api/signup', { username: 'moonfox', password: randomUUID() })
  const { game } = await post('/api/games', { draft })
  const path = '/api/games/' + game.id
  const project = async () => (await get(path)).game
  const { game: first } = await post(path + '/publish', { version: game.version, visibility: 'public' })
  const live = async () => (await get('/api' + first.live.path, visitor)).game
  const published = await live()
  const page = await creator.newPage()
  await page.goto('/studio/' + game.id)
  await button(page, 'Game settings').click()
  const modal = page.getByRole('dialog')
  const input = modal.getByLabel('Describe your changes')
  const generate = button(modal, 'Generate changes')
  const open = async () => {
    await button(page, 'Edit with AI').click()
    await input.waitFor()
  }
  const screenshot = async name => {
    await page.evaluate(() => document.fonts.ready)
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    assert(await modal.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await page.screenshot({ path: '.tmp/ai-edit-' + name + '.png', animations: 'disabled' })
  }
  const send = async (prompt, expected, status = 200) => {
    const count = calls.length
    await input.fill(prompt)
    const result = page.waitForResponse(r => r.url() === origin + endpoint && r.request().method() === 'POST')
    if (count === 0) await generate.dblclick()
    else await generate.click()
    const response = await result
    assert.equal(response.status(), status)
    assert.deepEqual(response.request().postDataJSON(), { prompt, projectId: game.id, version: expected.version })
    assert.equal(calls.length, count + 1)
    const call = calls.at(-1)
    assert.deepEqual(call.base, { config: expected.config, art: expected.art ?? null })
    assert.equal(call.prompt, prompt)
    assert.deepEqual(call.extra, {})
    assert(!call.leaked && call.id)
    if (status === 200) await button(modal, 'Apply changes').waitFor()
    else await modal.getByRole('alert').waitFor()
  }
  const apply = async () => {
    await button(modal, 'Apply changes').click()
    await modal.waitFor({ state: 'hidden' })
    return project()
  }

  phase = 'proposal without persistence and duplicate protection'
  await open()
  await modal.getByText(/5 credits left .*30 shared attempts left/).waitFor()
  assert.equal(await generate.isDisabled(), true)
  await screenshot('compose')
  await send(night, first)
  const diff = modal.getByRole('table', { name: 'Proposed changes' })
  for (const name of ['Speed Normal Fast', 'Jumps 1 2', 'Scenery Coast Moonlit']) {
    await diff.getByRole('row', { name, exact: true }).waitFor()
  }
  assert.equal(await diff.getByRole('row').count(), 4)
  await modal.getByText(/1 credit used .*677 tokens/).waitFor()
  await modal.getByText(/4 credits left .*29 shared attempts left/).waitFor()
  await screenshot('desktop')
  await post(endpoint, { prompt: night, projectId: game.id, version: first.version }, 409, {
    'Idempotency-Key': calls[0].id,
  })
  assert.equal(calls.length, 1)
  assert.deepEqual(await project(), first)
  phase = 'play candidate and discard'
  await button(modal, 'Play preview').click()
  await page.getByText('Private preview', { exact: true }).waitFor()
  await button(page, 'Play now').click()
  await button(page, 'Pause').waitFor()
  await button(page, 'Back').click()
  await button(modal, 'Discard').click()
  assert.equal(await input.inputValue(), night)
  assert.deepEqual(await project(), first)
  assert.deepEqual(await live(), published)
  assert.deepEqual(await get(endpoint), { enabled: true, remaining: 29, personalRemaining: 4 })

  phase = 'failed generation preserves prompt and draft'
  await send(unsupported, first, 422)
  await modal.getByText(denied, { exact: true }).waitFor()
  assert.equal(await input.inputValue(), unsupported)
  assert.deepEqual(await project(), first)
  assert.deepEqual(await get(endpoint), { enabled: true, remaining: 28, personalRemaining: 4 })
  phase = 'mobile approval and one new private revision'
  await page.setViewportSize({ width: 390, height: 844 })
  await send(night, first)
  await screenshot('mobile')
  const next = await apply()
  assert.deepEqual(next, {
    ...first, version: first.version + 1, updated: next.updated, art: 2,
    config: { ...draft.config, speed: 'fast', jumpCount: 2 },
  })
  assert.deepEqual(await live(), published)

  phase = 'contextual second edit, reset artwork and retain prior changes'
  await open()
  await send(sunset, next)
  await diff.getByRole('row', { name: 'Points per coin 10 20', exact: true }).waitFor()
  await diff.getByRole('row', { name: 'Scenery Moonlit Sunset', exact: true }).waitFor()
  const updated = await apply()
  assert.equal(updated.version, next.version + 1)
  assert.deepEqual(updated.config, { ...next.config, pointsPerItem: 20 })
  assert.equal(updated.art, undefined)
  assert.equal(updated.prompt, draft.prompt)
  assert.deepEqual((await get(path + '/history')).versions.map(v => v.version), [3, 2, 1])
  assert.deepEqual(await live(), published)
  phase = 'explicit republication'
  await button(page, 'Publish update').click()
  await button(modal, 'Publish game').click()
  await modal.getByRole('heading', { name: 'Your game is live!' }).waitFor()
  await button(modal, 'Close').click()
  const second = await live()
  assert.equal(second.release.number, 2)
  assert.deepEqual(second.config, updated.config)
  assert(!('art' in second) && !('prompt' in second) && !JSON.stringify(second).includes(sunset))

  phase = 'concurrent save blocks stale apply'
  await page.setViewportSize({ width: 820, height: 1180 })
  await open()
  await send(shorten, updated)
  await screenshot('tablet')
  const { game: external } = await post(path, {
    version: updated.version, draft: { ...updated, title: 'Changed in another tab' },
  })
  await button(modal, 'Apply changes').click()
  await modal.getByRole('alert').waitFor()
  await post(endpoint, { prompt: shorten, projectId: game.id, version: updated.version }, 409, {
    'Idempotency-Key': randomUUID(),
  })
  assert.deepEqual(await project(), external)
  assert.deepEqual(await live(), second)
  assert.deepEqual(await get(endpoint), { enabled: true, remaining: 25, personalRemaining: 1 })
  assert.equal(new Set(calls.map(c => c.id)).size, 5)
  assert.equal(blocked, 0)
  assert.equal(errors, 0)
  console.log('Passed local Studio AI edits. Preview, discard, metering, retry, apply, repeat edit, publication and stale writes.')
} catch (error) {
  // Never log temporary credentials, private URLs or Playwright call arguments.
  const line = error.stack?.match(/studio-ai-local\.mjs:(\d+)/)?.[1] ?? '?'
  throw Error('Studio AI failed during ' + phase + ' at line ' + line + ' (' + error.name + ')')
} finally {
  await browser?.close()
  await local.dispose()
}
