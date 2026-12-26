import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'

// This is called only by the isolated Miniflare fixture with its own email outbox.
export async function checkEmailScreens(origin, takeLink) {
  assert(/^https:\/\/127\.0\.0\.1:\d+$/.test(origin))
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  const browser = await chromium.launch()
  const username = 'runner_' + randomBytes(6).toString('hex')
  const email = username + '@example.invalid'
  const password = randomUUID()
  const next = randomUUID()
  let phase = 'setup'
  let unexpected = 0
  let confirmations = 0
  const device = async (width, height) => {
    const ctx = await browser.newContext({
      baseURL: origin, ignoreHTTPSErrors: true, viewport: { width, height }, serviceWorkers: 'block',
    })
    ctx.setDefaultTimeout(12000)
    ctx.on('weberror', () => unexpected++)
    await ctx.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== origin || url.searchParams.has('token') || url.pathname.includes('/google')) {
        unexpected++
        return route.abort()
      }
      if (url.pathname === '/api/auth/verify' || url.pathname === '/api/auth/reset') confirmations++
      return route.continue()
    })
    return ctx.newPage()
  }
  const button = (root, name) => root.getByRole('button', { name, exact: true })
  const field = (root, name) => root.getByLabel(name, { exact: true })
  const modal = page => page.getByRole('dialog')
  const fits = async page => assert(await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth + 1 &&
    [...document.querySelectorAll('dialog, .auth-form')].every(el => el.scrollWidth <= el.clientWidth + 1)))
  const submit = async (page, control, path, status = 200) => {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + path && r.request().method() === 'POST'),
      control.click(),
    ])
    assert.equal(response.status(), status)
  }
  const follow = async (page, address, kind, action) => {
    const link = new URL(await takeLink(address, kind))
    assert(link.origin === origin && !link.username && !link.password && !link.search && link.hash.length > 1)
    assert.equal(link.pathname, kind === 'reset' ? '/reset-password' : '/verify-email')
    const before = confirmations
    await page.goto(link.href)
    await button(page, action).waitFor()
    assert(page.url() === origin + link.pathname)
    assert.equal(confirmations, before, 'Opening an email must never consume the link')
    await fits(page)
  }
  const dashboard = async (page, user) => {
    await page.waitForURL(origin + '/dashboard')
    await page.getByRole('link', { name: 'Edit profile', exact: true }).waitFor()
    const session = await (await page.request.get('/api/player/session')).json()
    assert(session.player?.username === user)
    await fits(page)
  }
  const login = async (page, secret, status = 200) => {
    await field(modal(page), 'Username').fill(email)
    await field(modal(page), 'Password').fill(secret)
    await submit(page, button(modal(page), 'Log in'), '/api/player/login', status)
  }
  try {
    phase = 'visible Google sign-in error on phone'
    const phone = await device(390, 844)
    await phone.goto('/dashboard?auth=conflict')
    await button(phone, 'Sign up').waitFor()
    assert((await phone.getByRole('alert').innerText()).includes('connect Google'))
    assert.equal(await modal(phone).count(), 0)
    assert.equal(new URL(phone.url()).search, '')
    await fits(phone)
    phase = 'email signup on phone'
    await phone.goto('/dashboard')
    await button(modal(phone), 'Need an account? Sign up').click()
    const google = modal(phone).getByRole('link', { name: 'Continue with Google' })
    assert((await google.getAttribute('href')).startsWith('/api/auth/google?return='))
    await button(modal(phone), 'Sign up with email').click()
    await field(modal(phone), 'Email').fill(email)
    await submit(phone, button(modal(phone), 'Send verification email'), '/api/auth/signup')
    await button(modal(phone), 'Resend verification email').waitFor()
    assert.equal((await (await phone.request.get('/api/player/session')).json()).player, null)
    await follow(phone, email, 'signup', 'Create account')
    await field(phone, 'Username').fill(username)
    await field(phone, 'Password').fill(password)
    await submit(phone, button(phone, 'Create account'), '/api/auth/verify')
    await dashboard(phone, username)

    phase = 'verified email login on tablet'
    const tablet = await device(820, 1180)
    await tablet.goto('/dashboard')
    await login(tablet, password)
    await dashboard(tablet, username)

    phase = 'forgot and reset password'
    const desktop = await device(1440, 900)
    await desktop.goto('/dashboard')
    await button(modal(desktop), 'Forgot password?').click()
    await field(modal(desktop), 'Email').fill(email)
    await submit(desktop, button(modal(desktop), 'Send reset link'), '/api/auth/forgot')
    await follow(desktop, email, 'reset', 'Reset password')
    await field(desktop, 'New password').fill(next)
    await field(desktop, 'Confirm password').fill(password)
    const before = confirmations
    await button(desktop, 'Reset password').click()
    await desktop.getByRole('alert').waitFor()
    assert.equal(confirmations, before)
    await field(desktop, 'Confirm password').fill(next)
    await submit(desktop, button(desktop, 'Reset password'), '/api/auth/reset')
    await desktop.waitForURL(origin + '/dashboard')
    for (const page of [phone, tablet]) {
      assert.equal((await (await page.request.get('/api/player/session')).json()).player, null)
    }

    phase = 'previous password refused and new password accepted'
    await login(desktop, password, 401)
    await modal(desktop).getByRole('alert').waitFor()
    await login(desktop, next)
    await dashboard(desktop, username)

    phase = 'add and verify email on a legacy account'
    const legacy = await device(390, 844)
    const user = 'old_' + randomBytes(6).toString('hex')
    const address = user + '@example.invalid'
    const result = await legacy.request.post('/api/player/signup', {
      headers: { Origin: origin }, data: { username: user, password }, maxRedirects: 0,
    })
    assert.equal(result.status(), 200)
    await legacy.goto('/profile')
    await field(legacy, 'Email').fill(address)
    await field(legacy, 'Current password').fill(password)
    await fits(legacy)
    await submit(legacy, button(legacy, 'Send verification email'), '/api/auth/attach')
    await button(legacy, 'Resend verification email').waitFor()
    await follow(legacy, address, 'verify', 'Verify email')
    await submit(legacy, button(legacy, 'Verify email'), '/api/auth/verify')
    await legacy.getByRole('heading', { name: 'Email verified' }).waitFor()
    await legacy.goto('/profile')
    const connect = legacy.getByRole('link', { name: 'Connect Google', exact: true })
    assert.equal(await connect.getAttribute('href'), '/api/auth/google?link=1')
    await fits(legacy)
    assert.equal(confirmations, 3)
    assert.equal(unexpected, 0)
    console.log('Local email screens passed. Sign-up, verification, login, reset, session revocation and profile linking verified.')
  } catch (error) {
    // Never emit form contents, email links, request data, cookies or browser diagnostics.
    const line = [...(error.stack || '').matchAll(/identity-flows\.mjs:(\d+):/g)].map(m => m[1]).join('/') || '?'
    const kind = error.name === 'TimeoutError' ? 'timeout' : error.name === 'AssertionError' ? 'assertion' : 'runtime'
    throw new Error('Local email screens failed during ' + phase + ' (' + kind + ', line ' + line + ').')
  } finally { await browser.close() }
}
