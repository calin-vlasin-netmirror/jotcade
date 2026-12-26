import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

// No account, credentials, generation calls or remote writes. Each game gets
// a fresh browser context so the resume check can only use its local save.
const staging = 'https://staging.jotcade.com'
const local = process.argv[2] === '--local'
assert.deepEqual(process.argv.slice(2), local ? ['--local'] : [])
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
}
const { chromium } = await import('playwright')

async function checkGame(browser, origin, slug, mobile) {
  const context = await browser.newContext({
    baseURL: origin, ignoreHTTPSErrors: local, serviceWorkers: 'block',
    isMobile: mobile, hasTouch: mobile,
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 890 },
  })
  const violations = []
  context.setDefaultTimeout(20000)
  context.on('weberror', () => violations.push('Page error'))
  await context.route('**/*', route => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() !== 'GET' || url.origin !== origin || url.pathname === '/api/preview') {
      violations.push('Blocked unexpected request')
      return route.abort()
    }
    return route.continue()
  })
  const page = await context.newPage()
  const traffic = []
  const label = request => {
    const path = new URL(request.url()).pathname
    return /^\/assets\/[\w.-]+$/.test(path) ? path : request.resourceType()
  }
  page.on('response', response => {
    const request = response.request()
    if (!response.ok() || ['document', 'script', 'stylesheet'].includes(request.resourceType())) {
      traffic.push(label(request) + ' ' + response.status())
    }
  })
  page.on('requestfailed', request => {
    const reason = request.failure()?.errorText.match(/^net::ERR_[A-Z_]+/)?.[0] || 'failed'
    traffic.push(label(request) + ' ' + reason)
  })
  const button = name => page.getByRole('button', { name, exact: true })
  const game = page.getByTestId('game')
  const score = page.getByLabel('Score', { exact: true })
  const afterTick = n => page.waitForFunction(value =>
    Number(document.querySelector('[data-testid=game]')?.dataset.tick) > value, n)
  const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  try {
    const documentResponse = await page.goto('/play/' + slug)
    assert.equal(documentResponse.status(), 200)
    assert.match(documentResponse.headers()['content-security-policy'], /(?:^|;)\s*worker-src 'self'\s*(?:;|$)/)
    await button('Play now').waitFor()
    await fits()
    const workerReady = page.waitForEvent('worker')
    if (mobile) await button('Play now').tap()
    else await button('Play now').click()
    const worker = new URL((await workerReady).url())
    assert.equal(worker.origin, origin)
    assert.match(worker.pathname, /^\/assets\/simulation\.worker-[\w-]+\.js$/)
    const source = await page.request.get(worker.href, { maxRedirects: 0 })
    assert.equal(source.status(), 200)
    assert.match(source.headers()['content-type'], /javascript/i)
    const policy = source.headers()['content-security-policy'].split(';').map(value => value.trim())
    for (const directive of ['default-src', 'connect-src', 'script-src', 'worker-src']) {
      assert(policy.includes(directive + " 'none'"), 'Missing simulation restriction for ' + directive)
    }
    await afterTick(4)
    await fits()
    if (mobile) {
      const directions = ['Right', 'Right', 'Right', 'Left', 'Down', 'Down', 'Left', 'Left', 'Left']
      for (const [index, direction] of directions.entries()) {
        await button(direction).tap()
        // Leave a release frame between repeated direction presses.
        if (index + 1 < directions.length) await afterTick(Number(await game.getAttribute('data-tick')) + 2)
      }
      await page.getByText('You win!', { exact: true }).waitFor()
      await button('Play again').waitFor()
      await fits()
    } else {
      await page.keyboard.down('Space')
      await score.filter({ hasText: /^[1-9]/ }).waitFor()
      await page.keyboard.up('Space')
      await button('Pause').click()
      await button('Save & exit').waitFor()
      const tick = Number(await game.getAttribute('data-tick'))
      const points = await score.innerText()
      await button('Save & exit').click()
      await button('Continue game').waitFor()
      await page.reload()
      await button('Continue game').click()
      await button('Resume').waitFor()
      assert.equal(Number(await game.getAttribute('data-tick')), tick)
      assert.equal(await score.innerText(), points)
      await button('Resume').click()
      await afterTick(tick + 3)
    }
  } catch (error) {
    console.error(slug, 'requests', traffic.slice(-20), 'violations', violations)
    throw error
  } finally {
    await context.close()
  }
  assert.deepEqual(violations, [])
  console.log(slug + ' passed with an isolated worker and GET requests only')
}

async function run(origin) {
  const browser = await chromium.launch(local ? { args: ['--host-resolver-rules=MAP localhost 127.0.0.1, MAP * ~NOTFOUND'] } : {})
  try {
    await checkGame(browser, origin, 'pulse-patrol', false)
    await checkGame(browser, origin, 'petal-post', true)
  } finally {
    await browser.close()
  }
}

if (local) {
  // Use localhost to keep the same webdriver policy as staging. The numeric
  // loopback host is reserved for local tests that submit review proofs.
  const { Miniflare, Response, convertV4MiniflareOptions } = await import('miniflare')
  const settings = worker => convertV4MiniflareOptions({
    host: '127.0.0.1', port: 0, https: true, cf: false,
    workers: [{
      name: 'site', modules: true, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
      outboundService: () => new Response(null, { status: 403 }), ...worker,
    }],
  })
  const server = new Miniflare(settings({ script: 'export default { fetch() { return Response.error() } }' }))
  try {
    const origin = 'https://localhost:' + (await server.ready).port
    await server.setOptions(settings({
      script: readFileSync('.tmp/worker/site.js', 'utf8').replaceAll(staging, origin),
      assets: {
        directory: 'dist-staging', binding: 'ASSETS', run_worker_first: true,
        routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
        assetConfig: { html_handling: 'none' },
      },
      durableObjects: { STUDIO: { className: 'StudioStore', useSQLite: true, unsafeUniqueKey: 'ws' } },
    }))
    await run(origin)
  } finally {
    await server.dispose()
  }
} else {
  await run(staging)
}
