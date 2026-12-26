import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'

const path = '/play/rooftop-rush'
const endpoint = '/api/reviews/rooftop-rush'
const button = (page, name) => page.getByRole('button', { name, exact: true })
const stars = (page, n) => page.getByRole('radio', { name: n + (n === 1 ? ' star' : ' stars'), exact: true })
const fits = async page => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))

// Public staging checks never create votes, accounts, round tickets or reports.
// All writes below run only against the loopback Worker with disposable SQLite.
export async function runReviews(origin) {
  const local = /^https:\/\/127\.0\.0\.1:\d+$/.test(origin)
  assert(local || origin === 'https://staging.jotcade.com')
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  const browser = await chromium.launch({ args: !local && process.env.JOTCADE_TEST_RESOLVED
    ? ['--host-resolver-rules=MAP staging.jotcade.com ' + process.env.JOTCADE_TEST_RESOLVED] : [] })
  let phase = 'setup', errors = 0
  try {
    const open = async (width, height, mobile) => {
      const context = await browser.newContext({ baseURL: origin, ignoreHTTPSErrors: local, serviceWorkers: 'block',
        viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
      context.setDefaultTimeout(15000)
      context.on('weberror', () => errors++)
      await context.route('**/*', route => {
        const url = new URL(route.request().url())
        if (url.origin !== origin || url.pathname === '/api/preview' ||
          (!local && url.pathname.startsWith('/api/reviews/') && route.request().method() !== 'GET')) {
          errors++
          return route.abort()
        }
        return route.continue()
      })
      return context.newPage()
    }
    const phone = await open(390, 844, true)
    const desktop = await open(1366, 880, false)
    const read = async () => {
      const response = await desktop.request.get(endpoint)
      assert.equal(response.status(), 200)
      assert.match(response.headers()['cache-control'], /no-store/)
      return response.json()
    }
    phase = 'guest access'
    const initial = await read()
    assert.equal(initial.username, null)
    assert.equal(initial.mine, null)
    assert.equal(initial.eligibleRelease, null)
    assert.equal(initial.gameId, 'builtin-rooftop-rush')
    assert.equal(initial.summary.count === 0, initial.summary.average === null)
    assert(initial.reviews.length <= 50 && initial.reviews.every(r => r.text && r.author && !r.email))
    for (const page of [desktop, phone]) {
      await page.goto(path + '#reviews')
      await page.getByRole('heading', { name: 'Player reviews' }).waitFor()
      await page.getByText('Finish a round to rate this game.', { exact: true }).waitFor()
      await fits(page)
      assert.equal(await button(page, 'Rate this game').count(), 0)
      await button(page, 'Report a game issue').click()
      await page.getByLabel('What happened?').waitFor()
      await page.getByLabel('Issue type').selectOption('safety')
      await fits(page)
      await button(page.getByRole('dialog'), 'Close').click()
    }
    if (!local) {
      assert.equal(errors, 0)
      console.log('Passed public staging reviews on desktop and phone. No reviews or reports submitted.')
      return
    }
    const signup = async (page, username) => {
      const data = { username, password: randomUUID() }
      const response = await page.request.post('/api/player/signup', { headers: { Origin: origin }, data })
      assert.equal(response.status(), 200)
      return data
    }
    const player = await signup(await open(800, 900, false), 'moonjumper')
    phase = 'private issue before playing'
    await button(desktop, 'Report a game issue').click()
    await desktop.getByLabel('Issue type').selectOption('fraud')
    await desktop.getByLabel('What happened?').fill('Test issue for the private queue')
    await button(desktop, 'Send issue report').click()
    await button(desktop, 'Done').click()
    assert.deepEqual(await read(), initial)
    phase = 'finish a fresh guest round'
    await button(phone, 'Back to game').tap()
    await button(phone, 'Play now').tap()
    await button(phone, 'Rate this game').waitFor({ timeout: 30000 })
    await button(phone, 'Play again').waitFor()
    await fits(phone)
    await button(phone, 'Rate this game').tap()
    const form = phone.getByRole('dialog')
    const review = form.getByLabel('Review (optional)')
    phase = 'keyboard selection and login cancellation'
    assert(await button(form, 'Sign in to post').isDisabled())
    await stars(form, 1).press('Space')
    for (let i = 1; i < 4; i++) await stars(form, i).press('ArrowRight')
    assert(await stars(form, 4).isChecked())
    const text = 'The double jump feels great. I’d love a checkpoint before the last rooftop!'
    await review.fill(text)
    await fits(phone)
    await phone.screenshot({ path: '.tmp/review-form.png', animations: 'disabled' })
    await button(form, 'Sign in to post').click()
    await form.getByLabel('Username', { exact: true }).waitFor()
    await button(form, 'Close').click()
    assert.equal(await review.inputValue(), text)
    phase = 'claim after sign-in with explicit post'
    await button(form, 'Sign in to post').click()
    await form.getByLabel('Username', { exact: true }).fill(player.username)
    await form.getByLabel('Password', { exact: true }).fill(player.password)
    await button(form, 'Log in').click()
    await button(form, 'Post review').waitFor()
    assert.equal(await review.inputValue(), text)
    assert(await stars(form, 4).isChecked())
    assert.deepEqual(await read(), initial)
    await button(form, 'Post review').click()
    await button(phone, 'Edit').waitFor()
    const entry = await read()
    assert.deepEqual(entry.summary, { count: 1, average: 4, written: 1 })
    assert.equal(entry.reviews[0].author, player.username)
    assert.equal(entry.reviews[0].release, 1)
    const explore = await (await desktop.request.get('/api/explore')).json()
    assert.deepEqual(explore.builtinRatings['rooftop-rush'], entry.summary)
    phase = 'public score, responsive layout and report'
    for (const [page, name] of [[desktop, 'desktop'], [phone, 'mobile']]) {
      await page.reload()
      await page.locator('#reviews .review-average').waitFor()
      await page.getByText(text, { exact: true }).waitFor()
      await fits(page)
      await page.screenshot({ path: '.tmp/reviews-' + name + '.png', animations: 'disabled', fullPage: true })
    }
    await signup(desktop, 'cloudrunner')
    await desktop.reload()
    await button(desktop, 'Report').click()
    await desktop.getByRole('radio', { name: 'Spam' }).check()
    await button(desktop, 'Send report').click()
    await desktop.getByText('Reported', { exact: true }).waitFor()
    assert.deepEqual((await read()).summary, entry.summary)
    phase = 'edit as plain text, stars only and delete'
    await button(phone, 'Edit').click()
    await stars(form, 4).press('ArrowRight')
    await review.fill('Love the <b>sunset</b>!')
    await button(form, 'Save changes').click()
    await phone.getByText('Love the <b>sunset</b>!', { exact: true }).waitFor()
    assert.deepEqual((await read()).summary, { count: 1, average: 5, written: 1 })
    await button(phone, 'Edit').click()
    await review.fill('')
    await button(form, 'Save changes').click()
    await form.waitFor({ state: 'hidden' })
    const rating = await read()
    assert.deepEqual(rating.summary, { count: 1, average: 5, written: 0 })
    assert.deepEqual(rating.reviews, [])
    await button(phone, 'Delete').click()
    await button(form, 'Delete review').click()
    await form.waitFor({ state: 'hidden' })
    assert.deepEqual((await read()).summary, initial.summary)
    assert.equal(errors, 0)
    console.log('Passed reviews. Guest completion, login, draft, submit, edit, stars only, report, private issue and delete.')
  } catch (error) {
    const line = error.stack?.match(/review-smoke\.mjs:(\d+)/)?.[1] ?? '?'
    throw new Error('Review smoke failed during ' + phase + ' at line ' + line + ' (' + error.name + ')')
  } finally {
    await browser.close()
  }
}
