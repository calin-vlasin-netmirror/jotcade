import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'

// No login details, external redirects, real messages or account writes.
const origin = 'https://staging.jotcade.com'
const get = (path, headers) => fetch(origin + path, { headers, redirect: 'manual', signal: AbortSignal.timeout(15000) })
const response = await get('/api/auth/options')
assert.equal(response.status, 200)
const config = await response.json()
assert.equal(config.email, true)
assert.equal(config.google, true, 'Google credentials missing on the staging Worker')
for (const path of ['/api/auth/identity', '/api/player/dashboard', '/api/creator/google']) {
  const r = await get(path)
  assert.equal(r.status, 401, path)
  assert.match(r.headers.get('cache-control'), /no-store/)
}
const google = await get('/api/auth/google')
assert.equal(google.status, 303)
{
  const url = new URL(google.headers.get('location'))
  assert.equal(url.origin, 'https://accounts.google.com')
  assert.equal(url.searchParams.get('redirect_uri'), origin + '/api/auth/google/callback')
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('scope'), 'openid email')
  assert(!url.searchParams.has('client_secret'))
  const state = url.searchParams.get('state')
  const cookie = google.headers.get('set-cookie')
  assert(state && cookie?.startsWith('__Host-jotcade-oauth='))
  assert(/HttpOnly/i.test(cookie) && /Secure/i.test(cookie) && /SameSite=Lax/i.test(cookie))
  // Exercise the real callback without a Google account, authorization code or new session.
  const callback = '/api/auth/google/callback?error=access_denied&state=' + encodeURIComponent(state)
  const denied = await get(callback, { cookie: cookie.split(';')[0] })
  assert.equal(denied.status, 303)
  assert.equal(new URL(denied.headers.get('location'), origin).href, origin + '/dashboard?auth=denied')
  assert(denied.headers.get('set-cookie')?.includes('Max-Age=0'))
  const unrelated = await get(callback)
  assert.equal(unrelated.status, 303)
  assert.equal(new URL(unrelated.headers.get('location'), origin).href, origin + '/dashboard?auth=error')
}
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
}
const { chromium } = await import('playwright')
const browser = await chromium.launch()
try {
  const page = await browser.newPage({
    baseURL: origin, viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
  })
  let unexpected = 0
  page.on('response', res => {
    if (res.status() >= 400) console.warn('Public request failed:', new URL(res.url()).pathname, res.status())
  })
  page.on('requestfailed', req => {
    const url = new URL(req.url())
    if (url.origin === origin && req.failure()?.errorText !== 'net::ERR_ABORTED') {
      unexpected++
      console.warn('Could not load:', url.pathname, req.failure()?.errorText)
    }
  })
  page.on('pageerror', error => { unexpected++; console.warn('Page error:', error.name) })
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin === origin && route.request().method() === 'GET') return route.continue()
    unexpected++
    return route.abort()
  })
  const dialog = page.getByRole('dialog')
  const button = name => dialog.getByRole('button', { name, exact: true })
  await page.goto('/dashboard')
  await button('Forgot password?').waitFor()
  assert.equal(await dialog.getByRole('link', { name: 'Continue with Google' }).count(), Number(config.google))
  await button('Forgot password?').tap()
  await button('Send reset link').waitFor()
  await button('Back to log in').tap()
  await button('Need an account? Sign up').tap()
  await button('Sign up with email').tap()
  await button('Send verification email').waitFor()
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  for (const path of ['/verify-email', '/reset-password']) {
    await page.goto(path)
    await page.getByRole('heading', { name: 'This link is unavailable' }).waitFor()
  }
  assert.equal(unexpected, 0)
  console.log('Staging identity passed. Mobile signup, recovery, missing links and private routes. Google configured = ' + config.google)
} finally {
  await browser.close()
}
