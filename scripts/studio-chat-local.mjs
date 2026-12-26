import assert from 'node:assert/strict'
import {chooseQuickBuild} from './studio-controls.mjs'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'
import limits from '../src/staging-limits.json' with { type: 'json' }

// Run the built UI, site and private AI Worker with disposable SQLite storage.
// Only the final Responses API call is simulated. Neither Worker has network access.
const bundle = buildSync({ entryPoints:['src/game2d/samples.ts'], bundle:true, format:'esm', write:false })
const { spaceSample } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const game = { ...spaceSample, title:'Orbit Guard' }
const changed = {
  ...game, variables:['lives=5'], background:'#251246',
  instructions:game.instructions.replace('three get through', 'five get through'),
}
const idea = 'I want a space game where I protect an orbital relay. What would make it fun?'
const reply = 'Steer a ship left and right and hold Action to fire. Stop 12 drones before three slip through. A short first wave gives you time to learn.'
const edit = 'Give me five lives and change the sky to deep violet.'
const login = { username:'local', password:randomUUID() }
const creator = 'orbitmaker'
const open = process.argv.includes('--open')
const mode = open ? { STAGING_TEST_MODE:'open' } : {}
const calls = []
let blocked = 0
let errors = 0
async function provider(req) {
  assert.equal(req.url, 'https://api.openai.com/v1/responses')
  assert.equal(req.method, 'POST')
  assert.equal(req.headers.get('authorization'), 'Bearer local-chat-fixture')
  assert.equal(req.headers.has('cookie'), false)
  const payload = await req.json()
  assert.equal(payload.store, false)
  assert.equal(payload.tools, undefined)
  assert(!payload.instructions.includes(idea) && !payload.input.includes(creator))
  const name = payload.text.format.name
  assert(['jotcade_discuss_v1','jotcade_world_v1','jotcade_world_edit_v1'].includes(name))
  calls.push({ name, input:JSON.parse(payload.input) })
  const output = name === 'jotcade_discuss_v1' ? { reply } : { game:name === 'jotcade_world_v1' ? game : changed }
  return Response.json({
    status:'completed', usage:{input_tokens:1600,output_tokens:output.reply ? 50 : 950},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(output)}]}],
  })
}

const common = { modules:true, compatibilityDate:'2026-03-01' }
const options = workers => convertV4MiniflareOptions({ host:'127.0.0.1', port:0, https:true, cf:false, workers })
const local = new Miniflare(options([{ ...common, name:'site', script:'export default { fetch() { return Response.error() } }' }]))
const button = (page, name) => page.getByRole('button', { name, exact:true })
const tab = (page, name) => page.getByRole('tab', { name, exact:true })
const composer = page => page.getByRole('textbox', {name:'Message Jotcade AI', exact:true})
async function fits(page) {
  await page.evaluate(() => document.fonts.ready)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  assert(await page.locator('.chat-buttons:visible').evaluateAll(rows => rows.every(row =>
    row.scrollWidth <= row.clientWidth + 1 && [...row.children].every(button =>
      button.scrollWidth <= button.clientWidth + 1 && button.offsetHeight < 50))))
}
async function shot(page, name) {
  await fits(page)
  await page.screenshot({ path:'.tmp/chat-' + name + '.png', animations:'disabled' })
}
let phase = 'startup'
let browser
try {
  const { origin } = await local.ready
  assert.match(origin, /^https:\/\/127\.0\.0\.1:\d+$/)
  await local.setOptions(options([
    {
      ...common, name:'site', compatibilityFlags:['nodejs_compat'],
      script:readFileSync('.tmp/worker/site.js','utf8').replaceAll('https://staging.jotcade.com',origin),
      bindings:{ ...mode, STAGING_LOGIN:JSON.stringify({
        digest:createHash('sha256').update(login.username + ':' + login.password).digest('hex'),
        expiresAt:Date.now() + 240000,
      }) },
      assets:{
        directory:'dist-staging', binding:'ASSETS', run_worker_first:true,
        routerConfig:{ has_user_worker:true, invoke_user_worker_ahead_of_assets:true },
        assetConfig:{ html_handling:'none' },
      },
      durableObjects:{ STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'chat-studio'} },
      serviceBindings:{ GENERATOR:'ai' },
      outboundService:() => { blocked++; return new Response(null,{status:403}) },
    },
    {
      ...common, name:'ai', compatibilityFlags:['nodejs_compat'], scriptPath:'.tmp/worker-ai/ai.js',
      durableObjects:{ PREVIEW_QUOTA:{className:'StagingQuota',useSQLite:true,unsafeUniqueKey:'chat-quota'} },
      bindings:{ ...mode, OPENAI_API_KEY:'local-chat-fixture' },
      outboundService:provider,
    },
  ]))
  assert.equal((await local.ready).origin, origin)
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH = '0'
  }
  const { chromium } = await import('playwright')
  browser = await chromium.launch()
  async function setup(settings = {}) {
    const context = await browser.newContext({
      baseURL:origin, httpCredentials:{...login,origin,send:'always'}, ignoreHTTPSErrors:true,
      serviceWorkers:'block', viewport:{width:1440,height:960}, ...settings,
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
  async function signup(page, username) {
    const response = await page.request.post('/api/signup', {
      headers:{Origin:origin}, data:{username,password:randomUUID()}, maxRedirects:0,
    })
    assert.equal(response.status(),200)
  }
  const page = await setup()
  const read = async path => {
    const response = await page.request.get(path,{maxRedirects:0})
    assert.equal(response.status(),200)
    return response.json()
  }
  const submitted = path => page.waitForResponse(r => r.url() === origin + path && r.request().method() === 'POST')
  async function submit(label, name, remaining) {
    const count = calls.length
    const [response] = await Promise.all([submitted('/api/preview'), button(page,label).click()])
    assert.equal(response.status(),200)
    const body = await response.json()
    assert.equal(calls.length,count + 1)
    assert.equal(calls.at(-1).name,name)
    assert.equal(body.unlimited===true,open)
    assert.equal(body.personalRemaining,open?20:remaining)
    assert.equal(body.remaining,limits.stagingDailyAttempts - (open?0:calls.length))
    if (open) assert.equal(body.cursor,body.messages.length)
    assert(body.receipt.tokens > 0 && body.receipt.costMicros > 0)
    assert.equal(response.request().postDataJSON().chat.history, undefined)
    return body
  }

  phase = 'empty Studio'
  await signup(page,creator)
  assert.equal((await page.goto('/studio')).status(),200)
  const input = composer(page)
  await input.waitFor()
  await button(page,'Generate game').waitFor()
  const allowance = (await read('/api/preview')).personalRemaining
  assert.equal(allowance,open?20:5)
  if (open) await page.getByText('Test mode · No Jotcade limits').waitFor()
  await shot(page,'empty')

  phase = 'discuss without generating and restore the thread after reload'
  await input.fill(idea)
  const discussion = await submit('Send','jotcade_discuss_v1',allowance)
  assert.equal(discussion.reply,reply)
  assert(!('config' in discussion))
  assert.deepEqual(calls[0].input,{request:idea,history:[]})
  await page.getByText(reply,{exact:true}).waitFor()
  assert.equal((await read('/api/preview')).personalRemaining,allowance)
  await page.reload()
  await page.getByText(idea,{exact:true}).waitFor()
  await page.getByText(reply,{exact:true}).waitFor()
  assert.equal(await input.inputValue(),'')

  phase = 'build from the existing discussion and save a private project'
  await chooseQuickBuild(page)
  await page.route('**/api/games', route => route.fulfill({
    status:503, json:{error:'Unable to save this draft right now.'},
  }),{times:1})
  await submit('Generate game','jotcade_world_v1',allowance - 1)
  const history = [{role:'user',text:idea},{role:'assistant',text:reply}]
  assert.deepEqual(calls[1].input.history,history)
  assert(calls[1].input.request.trim())
  await button(page,'Play preview').waitFor()
  await button(page,'Retry save').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}(?:#preview)?$/)
  assert.equal(calls.length,2)
  const studio = new URL(page.url()).pathname
  const id = studio.split('/').at(-1)
  const path = '/api/games/' + id
  const thread = '/api/studio-chat/' + id
  const project = async () => (await read(path)).game
  const original = await project()
  assert.deepEqual(original.config,game)
  assert.equal(original.live,null)
  assert.deepEqual((await read(thread)).messages.slice(0,2).map(({role,text}) => ({role,text})),history)
  await button(page,'Play preview').waitFor()
  await input.waitFor()
  await page.waitForFunction(() => Array.from(document.querySelectorAll('.world-art canvas')).some(canvas =>
    canvas.clientWidth > 300 && canvas.getContext('2d').getImageData(400,240,1,1).data[3] === 255))
  const box = await input.boundingBox()
  const preview = await page.locator('.world-art canvas:visible').evaluateAll(nodes =>
    nodes.map(node => node.getBoundingClientRect()).sort((a,b) => b.width - a.width)[0]?.x)
  assert(box && preview >= box.x + box.width, 'Desktop preview must be to the right of chat.')
  await shot(page,'game')

  phase = 'play and stop a live embedded preview'
  await button(page,'Play preview').click()
  await button(page,'Stop preview').waitFor()
  await page.waitForFunction(() => Number(document.querySelector('[data-testid=game]')?.dataset.tick) >= 3)
  await fits(page)
  await button(page,'Stop preview').click()
  await button(page,'Play preview').waitFor()
  await page.getByTestId('game').waitFor({state:'hidden'})
  assert.equal(new URL(page.url()).pathname,studio)

  phase = 'discard a proposal, then generate and apply a single revision'
  for (const [index, action] of ['Discard','Apply changes'].entries()) {
    await input.fill(edit)
    await submit('Generate changes','jotcade_world_edit_v1',allowance - 2 - index)
    await button(page,action).waitFor()
    const proposed = calls.at(-1).input
    assert.equal(proposed.request,edit)
    assert.deepEqual(proposed.current,game)
    assert.deepEqual(proposed.history.slice(0,2),history)
    assert.deepEqual(await project(),original)
    if (action === 'Discard') {
      await button(page,action).click()
      await button(page,action).waitFor({state:'hidden'})
      assert.deepEqual(await project(),original)
    } else {
      const [saved] = await Promise.all([submitted(path), button(page,action).click()])
      assert.equal(saved.status(),200)
      await button(page,action).waitFor({state:'hidden'})
    }
  }
  const updated = await project()
  assert.equal(updated.version,original.version + 1)
  assert.deepEqual(updated.config,changed)
  assert.equal(updated.live,null)
  assert.equal((await read('/api/preview')).personalRemaining,open?allowance:allowance - 3)

  phase = 'portrait tablet and phone chat and preview tabs'
  await page.setViewportSize({width:820,height:1180})
  await fits(page)
  const phone = await setup({
    viewport:{width:390,height:844}, isMobile:true, hasTouch:true, storageState:await page.context().storageState(),
  })
  await phone.goto(studio)
  await tab(phone,'Chat').tap()
  await composer(phone).waitFor()
  await phone.setViewportSize({width:320,height:568})
  await fits(phone)
  await phone.setViewportSize({width:390,height:844})
  await phone.getByText(reply,{exact:true}).waitFor()
  assert.equal(await tab(phone,'Chat').getAttribute('aria-selected'),'true')
  await shot(phone,'phone')
  await tab(phone,'Preview').tap()
  await button(phone,'Play preview').waitFor()
  assert.equal(await tab(phone,'Preview').getAttribute('aria-selected'),'true')
  await fits(phone)
  await tab(phone,'Chat').tap()
  await composer(phone).waitFor()

  phase = 'isolation from another signed-in creator'
  const other = await setup()
  await signup(other,'othermaker')
  for (const endpoint of [path,thread]) {
    const response = await other.request.get(endpoint,{maxRedirects:0})
    assert.equal(response.status(),404)
    assert(!(await response.text()).includes(idea))
  }
  assert.equal(calls.length,4)
  assert.equal(errors,0)
  assert.equal(blocked,0)
  console.log('Passed offline Studio Chat. Discussion, reload, generation, embedded play, discard, apply, mobile tabs and privacy.')
} catch (error) {
  const line = error.stack?.match(/studio-chat-local\.mjs:(\d+)/)?.[1] ?? '?'
  throw Error('Studio Chat failed during ' + phase + ' at line ' + line + ' (' + error.name + ')')
} finally {
  await browser?.close()
  await local.dispose()
}
