// Explicit opt-in only. Never included in npm test or a deployment.
// node scripts/studio-chat-live.mjs --live build|both UNIQUE-LABEL
import assert from 'node:assert/strict'
import {chooseQuickBuild} from './studio-controls.mjs'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'

const [live, mode, label, ...extra] = process.argv.slice(2)
if (live !== '--live' || !['build', 'both'].includes(mode) || !/^[a-z0-9-]{1,32}$/.test(label ?? '') || extra.length) {
  console.error('Specify --live build or --live both and a unique run label. Paid staging requests, no retries.')
  process.exit(2)
}
const origin = 'https://staging.jotcade.com'
const actions = {
  build: {
    button: 'Generate game', hold: 50000,
    prompt: 'Vreau sa imi construiesti un joc - de maxim 1 min - mario style - numit Giovanni in Rescue. Sa semene cu Mario dar personajul e Giovanni.',
  },
  discuss: {
    button: 'Send', hold: 10000,
    prompt: 'Cum facem un joc de platforme original de un minut cu Giovanni, un curier care sare peste obstacole și salvează un prieten?',
  },
}
const plan = mode === 'both' ? ['build', 'discuss'] : ['build']
const cap = mode === 'both' ? 60000 : 50000
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const codes = new Set(['rights','unsafe','unsupported','declined','rules','playtest','no_change','incomplete',
  'format','rate','timeout','provider','quota','context','paused','duplicate','unknown'])
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : null
const balance = data => ({
  remaining: count(data?.remaining), personalRemaining: count(data?.personalRemaining),
  unlimited: data?.unlimited === true,
})
const report = { mode, date:new Date().toISOString(), posts:0, reservedMicros:0, blocked:0, attempts:[], phase:'preflight' }
const base = '.tmp/studio-chat-' + label
const file = base + '.report.json'
const save = () => writeFileSync(file, JSON.stringify(report, null, 2))
mkdirSync('.tmp', { recursive:true })
try {
  assert(!existsSync(base + '.json'))
  // Reserve the label before loading credentials or touching staging, including across processes.
  writeFileSync(file, JSON.stringify(report), { flag:'wx', mode:0o600 })
} catch {
  console.error('Could not reserve this run label. Existing runs cannot be repeated.')
  process.exit(2)
}

let browser, context, registered = false
const account = { username:'check_' + randomBytes(6).toString('hex'), password:randomUUID() }
const threads = new Set()
const keys = new Set()
async function request(path, data) {
  const result = await context.request.fetch(path, {
    method:data ? 'POST' : 'GET', headers:{ Origin:origin }, maxRedirects:0, maxRetries:0, data,
  })
  if (!result.ok()) {
    report.httpStatus = result.status()
    throw Error()
  }
  return result
}

async function run(action) {
  const { prompt, button, hold } = actions[action]
  const attempt = { action, phase:'open', posted:false, status:null, code:null, costMicros:null,
    remaining:null, personalRemaining:null, passed:false }
  report.attempts.push(attempt)
  save()
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  let armed = false, thread, generated, saving = false
  const control = name => page.getByRole('button', { name, exact:true })
  await page.route('**/*', async route => {
    const req = route.request()
    try {
      const url = new URL(req.url())
      assert.equal(url.origin, origin)
      if (req.method() === 'GET') return await route.continue()
      assert(req.method() === 'POST' && !url.search && !req.redirectedFrom())
      const body = req.postDataJSON()
      if (url.pathname === '/api/games') {
        // Only allow the automatic save of this exact private draft. No releases or edits.
        assert(action === 'build' && generated && !saving)
        assert(isDeepStrictEqual(body, { chatThread:thread, draft:{
          title:generated.title, description:generated.description, config:generated, prompt,
        } }))
        saving = true
      } else {
        assert(url.pathname === '/api/preview' && armed && !attempt.posted)
        const key = req.headers()['idempotency-key']
        assert(uuid.test(key) && !keys.has(key))
        assert(isDeepStrictEqual(body, { prompt, chat:{ action, thread, after:0 },
          ...(action === 'build' ? { mode:'world' } : {}) }))
        assert(report.posts < plan.length && report.reservedMicros + hold <= cap)
        armed = false
        keys.add(key)
        attempt.posted = true
        report.posts++
        report.reservedMicros += hold
        save()
      }
      const res = await route.fetch({ maxRedirects:0, maxRetries:0, timeout:85000 })
      if (url.pathname === '/api/preview') {
        const data = await res.json().catch(() => null)
        Object.assign(attempt, balance(data), {
          status:res.status(), code:codes.has(data?.code) ? data.code : res.ok() ? null : 'unknown',
          costMicros:count(data?.receipt?.costMicros), tokens:count(data?.receipt?.tokens),
        })
        save()
        if (action === 'build' && res.ok() && data?.config?.kind === 'world') {
          generated = data.config
          writeFileSync(base + '.json', JSON.stringify(generated, null, 2), { flag:'wx', mode:0o600 })
        }
      } else {
        attempt.saveStatus = res.status()
        save()
      }
      assert(res.status() < 300 || res.status() >= 400)
      await route.fulfill({ response:res })
    } catch {
      report.blocked++
      await route.abort().catch(() => {})
    }
  })
  try {
    assert.equal((await page.goto('/studio')).status(), 200)
    const input = page.getByRole('textbox', { name:'Message Jotcade AI', exact:true })
    await input.waitFor()
    await page.waitForURL(/\/studio#thread=[a-f0-9-]{36}$/)
    thread = new URLSearchParams(new URL(page.url()).hash.slice(1)).get('thread')
    assert(uuid.test(thread) && !threads.has(thread))
    threads.add(thread)
    await input.fill(prompt)
    if(action==='build')await chooseQuickBuild(page)
    const submit = control(button)
    await page.waitForFunction(name => [...document.querySelectorAll('.chat-buttons button')]
      .some(b => b.textContent.trim() === name && !b.disabled), button)
    assert.equal(await page.locator('.turn').count(), 0)
    attempt.phase = 'submit'
    armed = true
    const [res] = await Promise.all([
      page.waitForResponse(r => r.url() === origin + '/api/preview' && r.request().method() === 'POST', { timeout:86000 }),
      submit.click(),
    ])
    assert(attempt.posted && res.ok() && attempt.status === 200)
    const result = await res.json()
    assert(attempt.costMicros !== null && attempt.costMicros <= hold && attempt.tokens > 0)
    assert(result.messages?.length === 2 && result.messages[0].text === prompt &&
      result.messages[1].role === 'assistant' && result.messages[1].action === action)
    if (action === 'discuss') {
      attempt.phase = 'reply'
      assert(!result.config && typeof result.reply === 'string' && result.reply.trim())
      await page.getByRole('log').getByText(result.reply, { exact:true }).waitFor()
    } else {
      attempt.phase = 'private save'
      assert(generated && isDeepStrictEqual(result.config, generated))
      await page.waitForURL(/\/studio\/[a-f0-9-]{36}(?:#preview)?$/)
      const id = new URL(page.url()).pathname.split('/').at(-1)
      assert(uuid.test(id) && saving && attempt.saveStatus === 200)
      const { game } = await (await request('/api/games/' + id)).json()
      assert(game.version === 1 && game.live === null && game.prompt === prompt && isDeepStrictEqual(game.config, generated))
      attempt.private = true
      await control('Play preview').waitFor()
      await page.screenshot({path:base+'-preview.png'})
      attempt.phase = 'preview'
      await control('Play preview').click()
      await page.waitForFunction(() => Number(document.querySelector('[data-testid=game]')?.dataset.tick) >= 4)
      await page.getByTestId('game').screenshot({path:base+'-play.png'})
      await control('Stop preview').click()
      await control('Play preview').waitFor()
      attempt.playable = true
    }
    attempt.phase = 'complete'
    attempt.passed = true
  } catch {
    process.exitCode = 1
  } finally {
    armed = false
    await page.close().catch(() => {})
    save()
    console.log(JSON.stringify(attempt))
  }
}

try {
  const { username, password } = JSON.parse(readFileSync('.dev.vars.staging-login.txt', 'utf8'))
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  browser = await chromium.launch()
  context = await browser.newContext({
    baseURL:origin, httpCredentials:{ username, password, origin, send:'always' },
    viewport:{ width:1440, height:960 }, serviceWorkers:'block',
  })
  const initial = await (await request('/api/preview')).json()
  report.before = balance(initial)
  assert(initial.enabled && (initial.unlimited || report.before.remaining >= plan.length))
  report.phase = 'account'
  await request('/api/signup', account)
  registered = true
  const state = await (await request('/api/preview')).json()
  report.before = balance(state)
  assert(state.enabled && (state.unlimited || (report.before.remaining >= plan.length && report.before.personalRemaining > 0)))
  // A rejected generation must not suppress the separately authorized discussion.
  for (const action of plan) {
    report.phase = action
    await run(action)
  }
  report.after = balance(await (await request('/api/preview')).json())
  assert(report.posts === plan.length && !report.blocked && report.attempts.every(turn => turn.passed))
  report.phase = 'complete'
} catch {
  process.exitCode = 1
} finally {
  if (registered) {
    try {
      await request('/api/account/delete', { password:account.password })
      report.removed = true
    } catch { report.removed = false; process.exitCode = 1 }
  }
  await browser?.close().catch(() => {})
  save()
  console.log(JSON.stringify({ phase:report.phase, posts:report.posts, reservedMicros:report.reservedMicros,
    removed:report.removed, blocked:report.blocked, httpStatus:report.httpStatus, after:report.after }))
}
