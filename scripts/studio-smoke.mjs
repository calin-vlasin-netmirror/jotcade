import assert from 'node:assert/strict'
import {chooseQuickBuild,openCreateOptions} from './studio-controls.mjs'
import { checkReleases } from './check-releases.mjs'
import { runPlayers } from './player-smoke.mjs'
import { randomBytes, randomInt } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'

const staging = 'https://staging.jotcade.com'
const button = (root, name) => root.getByRole('button', { name, exact: true })
const label = (root, name) => root.getByLabel(name, { exact: true })
const dialog = page => page.getByRole('dialog')
const heading = (page, name) => page.getByRole('heading', { name, exact: true })
const dimensions = async page => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  assert(overflow <= 1, 'Horizontal overflow at ' + page.viewportSize().width + 'px')
}

// Every invocation creates and removes its own temporary account. Never sign into a real creator's account.
export async function runStudio({ origin = staging, username, password }) {
  assert(origin === staging || /^https:\/\/(?:127\.0\.0\.1|localhost):\d+$/.test(origin), 'Unexpected test origin')
  const evidence = async (page, view) => {
    if (origin !== staging) return
    mkdirSync('local-report', {recursive:true})
    await page.screenshot({path: 'local-report/' + view + '.png', fullPage:true, animations:'disabled'})
  }
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  const account = {
    username: Array.from({ length: 12 }, () => String.fromCharCode(randomInt(97, 123))).join(''),
    password: 'T9!' + randomBytes(24).toString('base64url'),
  }
  const browser = await chromium.launch({ args: origin === staging && process.env.JOTCADE_TEST_RESOLVED
    ? ['--host-resolver-rules=MAP staging.jotcade.com ' + process.env.JOTCADE_TEST_RESOLVED] : [] })
  const options = { baseURL: origin, ignoreHTTPSErrors: origin !== staging, serviceWorkers: 'block' }
  const privateContext = {
    ...options, httpCredentials: { username, password, origin, send: 'always' },
  }
  let phase = 'setup'
  let created = false
  let issues = 0
  let forbiddenRequests = 0
  let guestAuthChallenges = 0
  try {
    const creator = await browser.newContext({ ...privateContext, viewport: { width: 1440, height: 900 } })
    const visitor = await browser.newContext({
      ...options, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    })
    for (const context of [creator, visitor]) {
      context.setDefaultTimeout(12000)
      context.on('weberror', () => issues++)
      await context.route('**/*', route => {
        const request = route.request()
        const url = new URL(request.url())
        if (url.origin !== origin ||
            (url.pathname === '/api/preview' && (context === visitor || request.method() !== 'GET'))) {
          forbiddenRequests++
          return route.abort()
        }
        return route.continue()
      })
    }
    const owner = await creator.newPage()
    const guest = await visitor.newPage()
    guest.on('response', response => {
      if (response.status() === 401 || response.headers()['www-authenticate']) guestAuthChallenges++
    })
    const read = async (context, path, status = 200) => {
      const response = await context.request.get(path, { maxRedirects: 0 })
      assert.equal(response.status(), status, 'Unexpected API status during ' + phase)
      return response.json()
    }
    const denied = async (context, path) => {
      const response = await context.request.get(path, { maxRedirects: 0 })
      assert([401, 403].includes(response.status()), 'Private endpoint allowed a guest')
    }
    const enter = async signup => {
      await button(owner, signup ? 'Sign up' : 'Log in').click()
      const modal = dialog(owner)
      await label(modal, 'Username').fill(account.username)
      await label(modal, 'Password').fill(account.password)
      const endpoint = signup ? '/api/signup' : '/api/login'
      const [response] = await Promise.all([
        owner.waitForResponse(r => r.url() === origin + endpoint && r.request().method() === 'POST'),
        button(modal, signup ? 'Create account' : 'Log in').click(),
      ])
      assert(response.ok(), 'Account request failed with status ' + response.status())
      created = true
      await button(owner, 'Log out').waitFor()
      assert((await read(creator, '/api/session')).username === account.username)
    }
    phase = 'sign up'
    await read(creator,'/api/session')
    await owner.goto('/')
    await enter(true)
    phase = 'log out'
    await button(owner, 'Log out').click()
    await button(owner, 'Log in').waitFor()
    await denied(creator, '/api/games')
    phase = 'log in'
    await enter(false)

    phase = 'edit a prompt and open chat without requesting an AI response'
    const idea = 'O navă mică strânge cinci stele. Cum facem jocul mai interesant?'
    await label(owner, 'Game idea').fill('First idea')
    await openCreateOptions(owner)
    await label(dialog(owner), 'Edit game idea').fill(idea)
    await button(dialog(owner), 'Open Studio chat').click()
    const message = label(owner, 'Message Jotcade AI')
    await message.waitFor()
    assert.equal(await message.inputValue(), idea)
    assert.equal(new URL(owner.url()).pathname, '/studio')
    assert.match(new URL(owner.url()).hash, /^#thread=[0-9a-f-]{36}$/)
    await button(owner,'Send').waitFor()
    await chooseQuickBuild(owner)
    await button(owner,'Generate game').waitFor()
    await owner.getByText('Checking availability…').waitFor({state:'hidden'})
    await dimensions(owner)
    await evidence(owner, 'chat-new')
    await owner.goto('/')
    await button(owner, 'Log out').waitFor()
    phase = 'save manual preview'
    const prompt = 'A private test idea for a fox on the rooftops.'
    await label(owner, 'Game idea').fill(prompt)
    await openCreateOptions(owner)
    await button(owner, 'Runner').click()
    await button(owner, 'Preview settings').click()
    await button(owner, 'Save game').click()
    await owner.waitForURL(/\/studio\/[^/]+$/)
    const projectURL = '/api/games/' + new URL(owner.url()).pathname.split('/').pop()
    const project = async () => (await read(creator, projectURL)).game
    await denied(visitor, projectURL)
    await denied(visitor, '/api/preview')
    phase = 'studio preview and owner-only history on desktop and phone'
    const historyURL = projectURL.replace('/api/games/', '/api/studio-chat/')
    await denied(visitor, historyURL)
    assert.deepEqual((await read(creator,historyURL)).messages,[])
    await message.fill('Add a double jump.')
    await chooseQuickBuild(owner)
    await button(owner, 'Generate changes').waitFor()
    await button(owner, 'Play preview').waitFor()
    await dimensions(owner)
    await evidence(owner,'chat-runner')
    await owner.setViewportSize({width:390,height:844})
    const tab = name => owner.getByRole('tab',{name,exact:true})
    await tab('Preview').click()
    await button(owner, 'Play preview').click()
    await button(owner, 'Stop preview').waitFor()
    await dimensions(owner)
    await tab('Chat').click()
    assert.equal(await message.inputValue(),'Add a double jump.')
    await evidence(owner,'chat-mobile')
    await owner.setViewportSize({width:1440,height:900})
    phase = 'check the AI editor without making a paid request'
    await button(owner, 'Game settings').click()
    const allowance = owner.waitForResponse(response => response.url() === origin + '/api/preview' &&
      response.request().method() === 'GET')
    await button(owner, 'Edit with AI').click()
    assert.equal((await allowance).status(), 200)
    await label(dialog(owner), 'Describe your changes').fill('Try a moonlit skyline.')
    await button(dialog(owner), 'Generate changes').waitFor()
    await button(dialog(owner), 'Close').click()
    await dialog(owner).waitFor({ state: 'hidden' })
    assert.equal((await project()).version, 1)
    const edit = async (name, jumps) => {
      await label(owner, 'Game title').fill(name)
      await owner.getByRole('combobox', { name: 'Jumps', exact: true }).selectOption(String(jumps))
      await button(owner, 'Save').click()
      await button(owner, 'Save').filter({ hasText: /saved/i }).waitFor()
      const saved = await project()
      assert.equal(saved.title, name)
      assert.equal(saved.config.jumpCount, jumps)
    }
    const first = 'Jotcade test run'
    const second = 'Jotcade test run updated'
    phase = 'edit draft on tablet'
    await owner.setViewportSize({ width: 820, height: 1180 })
    await edit(first, 1)
    await dimensions(owner)
    await evidence(owner,'studio-tablet')
    const draft = await project()
    assert(draft.prompt === prompt)
    phase = 'autosave on phone'
    await owner.setViewportSize({ width: 390, height: 844 })
    const description = owner.getByRole('textbox', { name: 'Description', exact: true })
    await description.fill('Collect coins as you cross the skyline.')
    await button(owner, 'Save').filter({ hasText: /saved/i }).waitFor()
    await dimensions(owner)
    await evidence(owner,'studio-phone')
    await owner.setViewportSize({ width: 820, height: 1180 })
    await owner.reload()
    await label(owner, 'Game title').waitFor()
    assert.equal(await label(owner, 'Game title').inputValue(), first)
    assert.equal(await description.inputValue(), 'Collect coins as you cross the skyline.')
    assert.equal((await project()).live, null)
    phase = 'My Games'
    await owner.getByRole('link', { name: 'My Games', exact: true }).click()
    await owner.waitForURL(/\/my-games\/?$/)
    // The card. Its picture is a second link with the same title in its name.
    await owner.locator('a.card').filter({ hasText: first }).click()
    await button(owner, 'Game settings').click()
    await label(owner, 'Game title').waitFor()
    await owner.setViewportSize({ width: 1440, height: 900 })
    await dimensions(owner)
    await evidence(owner,'studio-desktop')

    const publish = async (visibility, update = true) => {
      await button(owner, update ? 'Publish update' : 'Publish').click()
      const modal = dialog(owner)
      await modal.getByRole('radio', { name: visibility, exact: true }).check()
      await button(modal, 'Publish game').click()
      await heading(modal, 'Your game is live!').waitFor()
      const link = new URL(await label(modal, 'Game link').inputValue())
      assert(link.origin === origin && !link.search && !link.hash, 'Unexpected share origin or query')
      assert(visibility === 'Unlisted' ? /^\/play\/u\/[\w-]{16,}$/.test(link.pathname) :
        /^\/play\/[a-z\d-]+$/.test(link.pathname), 'Unexpected share URL format')
      await button(modal, 'Close').click()
      return link.pathname
    }
    const openGame = async (path, name, jumps, resume=false) => {
      const game = (await read(visitor, '/api' + path)).game
      assert.equal(game.title, name)
      assert(game.creator === account.username)
      assert.equal(game.config.jumpCount, jumps)
      assert(!('prompt' in game) && !('id' in game) && !JSON.stringify(game).includes(prompt), 'Private draft data disclosed')
      await guest.goto(path)
      await heading(guest, name).waitFor()
      await button(guest, resume?'Continue game':'Play now').waitFor()
      if (path.startsWith('/play/u/')) {
        assert(!('rating' in game))
        assert.equal(await guest.locator('#reviews').count(), 0)
        await read(visitor, path.replace('/play/', '/api/reviews/'), 404)
      }
      await dimensions(guest)
    }
    const inExplore = async () => (await read(visitor, '/api/explore')).games.some(g => g.creator === account.username)
    const retired = async path => {
      await read(visitor, '/api' + path, 404)
      await guest.goto(path)
      await heading(guest, 'This game is unavailable').waitFor()
      assert.equal(await button(guest, 'Play now').count(), 0)
    }
    phase = 'publish unlisted'
    const unlisted = await publish('Unlisted', false)
    assert.equal(await inExplore(), false)
    phase = 'guest share and play'
    // The shell can go idle before the player mounts and requests its CSS backgrounds.
    const artwork = async path => {
      const response = await guest.waitForResponse(origin + path)
      assert(response.ok(), 'Guest artwork request failed')
      assert.equal(await response.finished(), null)
    }
    await Promise.all([artwork('/art/fox.webp'), artwork('/art/sunset.webp'), openGame(unlisted, first, 1)])
    await evidence(guest,'guest-phone')
    await button(guest, 'Share game').tap()
    assert(await label(guest, 'Share link').inputValue() === origin + unlisted)
    await button(dialog(guest), 'Close').tap()
    assert.equal((await project()).plays, 0)
    const [play] = await Promise.all([
      guest.waitForResponse(r => r.url() === origin + '/api' + unlisted && r.request().method() === 'POST'),
      button(guest, 'Play now').tap(),
    ])
    assert(play.ok(), 'Guest start was rejected')
    await guest.getByLabel('Score').filter({ hasText: /^[1-9]/ }).waitFor()
    await button(guest, 'Jump').tap()
    await button(guest, 'Pause').tap()
    await button(guest, 'Resume').waitFor()
    assert.equal((await project()).plays, 1)
    phase = 'separate live and draft versions'
    await edit(second, 2)
    await openGame(unlisted, first, 1,true)
    phase = 'update live version at the same URL'
    assert(await publish('Unlisted') === unlisted, 'Update changed the unlisted link')
    await openGame(unlisted, second, 2)
    phase = 'replace unlisted link'
    await button(owner, 'Share').click()
    await button(dialog(owner), 'Replace link').click()
    await button(dialog(owner), 'Replace link').click()
    const replacement = new URL(await label(dialog(owner), 'Game link').inputValue())
    assert(replacement.origin === origin && replacement.pathname !== unlisted)
    await button(dialog(owner), 'Close').click()
    await retired(unlisted)
    await openGame(replacement.pathname, second, 2)
    phase = 'switch to public'
    const listed = await publish('Public')
    await retired(replacement.pathname)
    assert.equal(await inExplore(), true)
    await guest.goto('/explore')
    await guest.locator('a[href^="' + listed + '"]').first().waitFor()
    await openGame(listed, second, 2)
    phase = 'public review permissions and initial rating'
    const reviewPath = listed.replace('/play/', '/api/reviews/')
    await heading(guest, 'Player reviews').waitFor()
    const page = await read(visitor, reviewPath)
    assert.deepEqual(page.summary, { count: 0, average: null, written: 0 })
    assert.equal(page.username, null)
    assert.equal((await read(creator, reviewPath)).owner, true)
    assert.deepEqual((await project()).rating, page.summary)
    const card = (await read(visitor, '/api/explore')).games.find(g => g.creator === account.username)
    assert.deepEqual(card.rating, page.summary)
    phase = 'release history, compare, preview and rollback'
    await checkReleases(owner,guest,project)
    phase = 'cross-device progress on a published game'
    const starts = (await project()).plays
    await runPlayers(origin,listed)
    assert.equal((await project()).plays,starts+1,'Continuing on other devices duplicated a start')
    phase = 'withdraw game'
    await button(owner, 'Share').click()
    await button(dialog(owner), 'Unpublish').click()
    await button(dialog(owner), 'Unpublish').click()
    await dialog(owner).waitFor({ state: 'hidden' })
    await retired(listed)
    await read(visitor, reviewPath, 404)
    assert(!('rating' in await project()))
    assert.equal(await inExplore(), false)
    phase = 'restore revision'
    await button(owner, 'Versions').click()
    await button(dialog(owner), 'Restore version ' + draft.version).click()
    await dialog(owner).waitFor({ state: 'hidden' })
    const restored = await project()
    assert(restored.version > draft.version && restored.title === draft.title && restored.live === null)
    assert.equal(guestAuthChallenges, 0, 'Guest page prompted for credentials')
    assert.equal(forbiddenRequests, 0, 'Unexpected generation or external request')
    assert.equal(issues, 0, 'Uncaught browser exception')
  } catch (error) {
    // Do not emit passwords, account handles or unlisted capability URLs in CI logs.
    const kind = error.name === 'AssertionError' ? 'assertion' : error.name === 'TimeoutError' ? 'timeout' : 'request or UI error'
    const lines = [...(error.stack || '').matchAll(/(?:studio-smoke|check-releases)\.mjs:(\d+):/g)].map(match => match[1]).join('/') || '?'
    if(/^Player smoke (failed during|cleanup failed)/.test(error.message))throw error
    throw new Error('Studio smoke failed during ' + phase + ' (' + kind + ', line ' + lines + ').')
  } finally {
    try {
      if (created) {
        const cleanup = await browser.newContext(privateContext)
        const post = (path, data) => cleanup.request.post(path, { data, headers: { Origin: origin }, maxRedirects: 0 })
        assert((await post('/api/login', account)).ok(), 'Could not authenticate temporary account for cleanup')
        assert((await post('/api/account/delete', { password: account.password })).ok(), 'Could not remove temporary account')
      }
    } catch {
      throw new Error('Unable to confirm temporary account cleanup after ' + phase)
    } finally {
      await browser.close()
    }
  }
  console.log('Passed Studio smoke. Account, drafts, sharing, anonymous play, update, discovery and withdrawal verified. Temporary account removed.')
}
