import assert from 'node:assert/strict'
import {openCreateOptions} from './studio-controls.mjs'
import limits from '../src/staging-limits.json' with { type: 'json' }
import { randomBytes } from 'node:crypto'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'

const origin = 'https://staging.jotcade.com'
// The configuration decides if the site must ask for the staging login.
const open = /"STAGING_ACCESS": "public"/.test(readFileSync('wrangler.staging.jsonc', 'utf8'))
const { username, password } = open ? {} : JSON.parse(readFileSync('.dev.vars.staging-login.txt', 'utf8'))
const basic = 'Basic ' + Buffer.from(username + ':' + password).toString('base64')
const http = (path, headers = {}) => fetch(origin + path, {
  headers, redirect: 'error', signal: AbortSignal.timeout(15000),
})
const signedIn = open ? {} : { authorization: basic }
const play = '/play/rooftop-rush'
const api = '/api/preview'
const bundle = readFileSync('dist-staging/index.html', 'utf8').match(/src="(\/assets\/index-[^"]+\.js)"/)?.[1]
assert(bundle)
// Account data needs an account, with or without the staging login.
if (open) assert.equal((await http('/api/games')).status, 401)
else for (const path of ['/', '/my-games', '/api/games', '/api/session', api]) {
  const response = await http(path)
  assert.equal(response.status, 401, 'Expected a password prompt on ' + path)
  assert.match(response.headers.get('www-authenticate') || '', /^Basic /)
}
for (const path of [play, bundle, '/art/fox.webp', '/explore', '/api/explore']) {
  const response = await http(path)
  assert.equal(response.status,200, 'Guest request failed on ' + path)
  assert(!response.headers.has('www-authenticate'))
}
assert.equal((await http('/', { authorization: 'Basic ' + btoa('jotcade:denied') })).status, open ? 200 : 401)
assert.equal((await http('/.dev.vars.staging-login.txt', signedIn)).status, 404)
const home = await http('/', signedIn)
assert.equal(home.status, 200)
assert.match(home.headers.get('cache-control') || '', /no-store/)
assert((await home.text()).includes(bundle))
const check = await http(api, signedIn)
assert.equal(check.status, 200)
const { enabled, remaining } = await check.json()
assert.equal(typeof enabled, 'boolean')
assert(Number.isInteger(remaining) && remaining >= 0 && remaining <= limits.stagingDailyAttempts)
console.log({ auth: 'ok', bundle, enabled, remaining })

if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
}
const { chromium } = await import('playwright')
const browser = await chromium.launch({ args: process.env.JOTCADE_TEST_RESOLVED
  ? ['--host-resolver-rules=MAP staging.jotcade.com ' + process.env.JOTCADE_TEST_RESOLVED] : [] })
let cleanup
try {
  const context = await browser.newContext({
    ...(!open && { httpCredentials: { username, password, origin, send: 'always' } }), viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
  })
  const page = await context.newPage()
  let posts = 0
  let issues = 0
  const live = process.argv.includes('--live')
  page.on('pageerror', () => { issues++ })
  await page.route('**/*', route => {
    const req = route.request()
    if (new URL(req.url()).origin !== origin) return route.abort()
    if (req.method() === 'POST' && (!live || req.url() !== origin + api || ++posts > 1)) return route.abort()
    return route.continue()
  })
  await page.goto(origin)
  const badge = page.locator('[data-testid="app-version"][data-version]')
  await badge.waitFor({ state: 'visible' })
  const version = (await badge.innerText()).replace(/\s+/g, ' ').trim()
  assert.match(version, /Staging.*v\d+\.\d+\.\d+/i)
  assert(await badge.evaluate(node => {
    const { left, top, right, bottom } = node.getBoundingClientRect()
    return left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight
  }), 'Version badge must fit in the mobile viewport')
  await badge.tap()
  const history = page.getByTestId('release-history')
  await history.waitFor()
  const current = history.getByTestId('release').first()
  const number = version.match(/v(\d+\.\d+\.\d+)/i)[1]
  await current.locator('ul li').first().waitFor()
  assert.equal(await current.getAttribute('data-version'), number)
  assert((await current.innerText()).includes('v' + number), 'Missing current version in release history')
  assert((await current.locator('ul li').first().innerText()).trim(), 'Missing release changes')
  await history.getByRole('button', { name: 'Close', exact: true }).tap()
  await history.waitFor({ state: 'hidden' })
  console.log('Mobile homepage release history:', version)
  const demos=['Rooftop Rush','Pulse Patrol','Petal Post','Pearlbound']
  await page.locator('.gallery .card h3').first().waitFor()
  assert.deepEqual(await page.locator('.gallery .card h3').allTextContents(),demos)
  await page.locator('.gallery').getByRole('link',{ name:'Play Frostveil', exact:true }).waitFor()
  assert.equal(await page.locator('a[href^="/play/frostveil"]').count(),1)
  await page.goto(origin+'/explore')
  await page.locator('.gallery .card h3').first().waitFor()
  assert.deepEqual(await page.locator('.gallery .card h3').allTextContents(),demos)
  await page.getByText('Frostveil',{exact:true}).first().waitFor()
  console.log('Home and Explore show four demo cards and Explore features Frostveil.')
  await page.goto(origin + play)
  await page.getByRole('button', { name: 'Play now', exact: true }).tap()
  await page.getByLabel('Pause').waitFor()
  await badge.waitFor({state:'hidden',timeout:3000})
  await page.getByLabel('Score').filter({ hasText: /^[1-9]/ }).waitFor()
  await page.getByRole('button', { name: 'Jump', exact: true }).tap()
  await page.getByLabel('Pause').tap()
  await page.getByRole('button',{name:'Resume',exact:true}).tap()
  await page.getByText('Game over').waitFor()
  await page.getByText('Play again').tap()
  await page.getByLabel('Pause').waitFor()
  console.log('Mobile game loaded, scored, jumped, paused, resumed and restarted.')
  if (live) {
    assert(enabled && remaining > 0, 'Generation disabled or quota exhausted')
    const account = {username:'qa_'+randomBytes(9).toString('hex'),password:randomBytes(24).toString('hex')}
    const send = (path, data) => context.request.post(origin + path, { data, headers:{ Origin: origin }, maxRedirects:0 })
      .catch(() => { throw Error('Could not reach the temporary account endpoint.') })
    assert((await send('/api/signup',account)).ok(), 'Temporary creator registration failed')
    cleanup = async () => assert((await send('/api/account/delete',{password:account.password})).ok(), 'Temporary account cleanup failed')
  }
  await page.goto(origin)
  if (live) await page.getByRole('link', {name:'My Games'}).waitFor()
  await page.getByLabel('Game idea').fill('Make a slow 30-second fox runner with double jump and sparse gaps.')
  await openCreateOptions(page)
  const button = page.getByRole('button', { name: 'Generate with OpenAI' })
  if (enabled && !live) await page.getByRole('button',{name:'Log in to generate'}).waitFor()
  else if (enabled) await button.waitFor()
  else await page.getByText(/AI generation is off/).waitFor()
  if (live) {
    assert(enabled && remaining > 0, 'Generation disabled or quota exhausted')
    const started = performance.now()
    const result = page.waitForResponse(r => r.url() === origin + api && r.request().method() === 'POST', { timeout: 40000 })
    await button.click()
    const response = await result
    assert.equal(response.status(), 200, 'Generation failed with status ' + response.status())
    const { config, remaining: afterAttempt } = await response.json()
    console.log({ elapsedMs: Math.round(performance.now() - started), afterAttempt })
    assert.equal(config.jumpCount, 2)
    assert.equal(config.durationSeconds, 30)
    assert.equal(config.speed, 'slow')
    assert.equal(config.obstacles, 'sparse')
    await page.getByText('Your AI runner').waitFor()
    mkdirSync('local-report', { recursive: true })
    await page.screenshot({ path: 'local-report/ai-preview.png', fullPage: true })
    await page.getByText('Play now').tap()
    await page.getByLabel('Pause').waitFor()
    await page.getByText('Jump', { exact: true }).tap()
    await page.locator('[data-jumps="1"]').waitFor({ timeout: 2500 })
    await page.getByText('Jump', { exact: true }).tap()
    await page.locator('[data-jumps="2"]').waitFor({ timeout: 2500 })
    assert.equal(posts, 1)
    await page.screenshot({ path: 'local-report/ai-double-jump.png', fullPage: true })
  }
  assert.equal(issues, 0)
  console.log({ status: 'passed', generationRequests: posts })
} finally {
  try { await cleanup?.() } finally { await browser.close() }
}
