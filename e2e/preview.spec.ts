import { expect, test } from '@playwright/test'
import { join } from 'node:path'
import { build, createServer, preview, type PreviewServer } from 'vite'
import { baseConfig } from '../src/game/engine'

// Exercise the dev UI with an intercepted local route. Test mode ignores .dev.vars.
const local = test.extend<{ root: string }>({
  root: async ({}, use) => {
    const dev = await createServer({
      mode: 'test', envFile: false, logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, hmr: false, open: false },
    })
    try {
      await dev.listen()
      await use(dev.resolvedUrls!.local[0])
    } finally {
      await dev.close()
    }
  },
})

local('local generation needs an explicit click and validates the settings before play', async ({ page, root }) => {
  const api = new URL('/api/preview', root).toString()
  expect(await (await page.request.get(api)).json()).toEqual({ enabled: false, remaining: 0 })
  expect((await page.request.get(root + '.dev.vars.example?raw')).status()).toBe(403)
  const prompts: string[] = []
  await page.route(api, route => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { enabled: true, remaining: 5 } })
    prompts.push(route.request().postDataJSON().prompt)
    const config = { ...baseConfig, jumpCount: prompts.length === 1 ? 99 : 2 }
    return route.fulfill({ json: { config } })
  })
  await page.goto(root)
  await page.getByLabel('Game idea').fill('Make a fox double jump')
  await page.getByText('Create game').click()
  const generate = page.getByRole('button', { name: 'Generate with OpenAI' })
  await expect(generate).toBeVisible()
  expect(prompts).toHaveLength(0)
  await generate.click()
  await expect(page.getByRole('alert')).toHaveText('Your runner could not be verified.')
  await expect(page.getByRole('dialog')).toContainText('4 local requests left')
  await generate.click()
  await expect(page.getByText('Your AI runner')).toBeVisible()
  await expect(page.getByText(/60s · normal pace · Double jump/)).toBeVisible()
  await page.getByText('Play now').click()
  await expect(page.getByLabel('Score')).toHaveText(/^[1-9]/, { timeout: 15_000 })
  expect(prompts).toEqual(['Make a fox double jump', 'Make a fox double jump'])
})

test.describe('Staging previews', () => {
  // Build once, away from the normal dist directory. Only the intercepted local API exists.
  test.describe.configure({ mode: 'default' })
  let server: PreviewServer
  let root: string
  let api: string
  test.beforeAll(async ({}, info) => {
    info.setTimeout(90_000)
    const config = {
      mode: 'staging', envFile: false, logLevel: 'error',
      build: { outDir: join(info.project.outputDir, 'staging-' + info.workerIndex) },
    } as const
    await build(config)
    server = await preview({
      ...config, preview: { host: '127.0.0.1', port: 0, open: false },
    })
    root = server.resolvedUrls!.local[0]
    api = new URL('/api/preview', root).toString()
  })
  test.afterAll(async () => { await server?.close() })
  test.beforeEach(async ({page}) => {
    await page.route('**/api/session', route => route.fulfill({json:{username:'fixture'}}))
  })

  test('refreshes quota and submits once per confirmation with distinct keys', async ({ page }) => {
    let checks = 0
    const requests: { key: string; prompt: string }[] = []
    await page.route(api, route => {
      const request = route.request()
      if (request.method() === 'GET') {
        return route.fulfill({ json: { enabled: true, remaining: ++checks <= 2 ? 0 : 30 } })
      }
      requests.push({ key: request.headers()['idempotency-key'], prompt: request.postDataJSON().prompt })
      if (requests.length === 1) {
        return route.fulfill({ status: 409, json: { error: 'Another preview is in progress.', remaining: 17 } })
      }
      return route.fulfill({ json: { config: { ...baseConfig, jumpCount: 2 }, remaining: 16,
        personalRemaining: 3, receipt: { tokens:870, costMicros:848 } } })
    })
    await page.goto(root)
    // Home asks once for signed-in creators. Each opened dialog asks again.
    await expect.poll(() => checks).toBe(1)
    const prompt = 'Make a fox double jump'
    await page.getByLabel('Game idea').fill(prompt)
    const open = page.getByRole('button', { name: 'Create game' })
    const generate = page.getByRole('button', { name: 'Generate with OpenAI' })
    await open.click()
    await expect(page.getByRole('button', {name:'Custom 2D'})).toHaveAttribute('aria-pressed','true')
    await page.getByRole('button', {name:'Runner',exact:true}).click()
    await expect(page.getByRole('dialog')).toContainText('has 0 of 30 requests left today (UTC)')
    await expect(generate).toBeDisabled()
    await page.getByRole('button', { name: 'Close' }).click()
    await open.click()
    await expect(page.getByRole('button', {name:'Runner',exact:true})).toHaveAttribute('aria-pressed','true')
    await expect(page.getByRole('dialog')).toContainText('30 of 30 requests left today (UTC)')
    expect(requests).toHaveLength(0)
    await generate.evaluate((button: HTMLButtonElement) => { button.click(); button.click() })
    await expect(page.getByRole('alert')).toHaveText('Another preview is in progress.')
    await expect(page.getByRole('dialog')).toContainText('17 of 30 requests left today (UTC)')
    expect(requests).toHaveLength(1)
    await generate.click()
    await expect(page.getByText('Your AI runner')).toBeVisible()
    await expect(page.getByText('1 credit used · 3 left today · Est. $0.000848')).toBeVisible()
    expect(checks).toBe(3)
    expect(requests.map(request => request.prompt)).toEqual([prompt, prompt])
    for (const request of requests) {
      expect(request.key).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i)
    }
    expect(requests[0].key).not.toBe(requests[1].key)
  })

  test('applies a creator limit even with shared capacity available', async ({ page }) => {
    let posts = 0
    await page.route(api, route => {
      if (route.request().method() === 'POST') posts++
      return route.fulfill({json:{enabled:true, remaining:18, personalRemaining:0}})
    })
    await page.goto(root)
    await page.getByRole('button', { name:'Create game' }).click()
    await expect(page.getByRole('dialog')).toContainText('You have 0 generations left today.')
    await expect(page.getByRole('button', { name:'Generate with OpenAI' })).toBeDisabled()
    await page.getByRole('button', {name:'Runner',exact:true}).click()
    await expect(page.getByRole('button', { name:'Preview settings' })).toBeEnabled()
    expect(posts).toBe(0)
  })

  test('test mode shows real usage estimates on a preview without a credit balance', async ({page}) => {
    const status = {enabled:true,unlimited:true,remaining:30,personalRemaining:20}
    await page.route(api, route => route.fulfill({json:route.request().method()==='GET' ? status :
      {...status,config:baseConfig,receipt:{tokens:870,costMicros:848}}}))
    await page.goto(root)
    await page.getByRole('button',{name:'Create game'}).click()
    const modal=page.getByRole('dialog')
    await expect(modal).toContainText('Test mode')
    await expect(modal).toContainText('OpenAI charges still apply.')
    await expect(modal).not.toContainText(/credits?|requests left|generations left|budget/i)
    await modal.getByRole('button',{name:'Runner',exact:true}).click()
    await modal.getByRole('button',{name:'Generate with OpenAI'}).click()
    await expect(page.getByText('Test mode · OpenAI usage tracked · Est. $0.000848')).toBeVisible()
    await expect(page.locator('body')).not.toContainText(/1 credit used|left today/)
  })

  test('test mode respects paused generation without suggesting a quota reset', async ({page}) => {
    await page.route(api, route => route.fulfill({json:{enabled:false,unlimited:true,remaining:0,personalRemaining:0}}))
    await page.goto(root)
    await page.getByRole('button',{name:'Create game'}).click()
    const modal=page.getByRole('dialog')
    await expect(modal).toContainText('Test mode')
    await expect(modal).toContainText('AI generation is off.')
    await expect(modal).not.toContainText(/credit|left today|resets/i)
    await expect(modal.getByRole('button',{name:'Generate with OpenAI'})).toHaveCount(0)
  })

  test('test mode keeps token and cost receipts for settings edits and respects pause', async ({page}) => {
    const id='de242f53-2574-4333-8433-5ca6a9dc3b0f'
    const game={id,title:'Skyline',description:'A rooftop chase.',config:baseConfig,version:1,live:null,plays:0,prompt:''}
    let paused=false
    await page.route('**/api/games/'+id, route=>route.fulfill({json:{game}}))
    await page.route('**/api/studio-chat/'+id, route=>route.fulfill({json:{messages:[]}}))
    await page.route(api, route => route.fulfill({json:route.request().method()==='GET' ?
      {enabled:!paused,unlimited:true,remaining:paused?0:30,personalRemaining:paused?0:20} :
      {config:{...baseConfig,jumpCount:2},version:1,art:null,unlimited:true,remaining:30,personalRemaining:20,
        receipt:{tokens:870,costMicros:848}}}))
    await page.goto(new URL('/studio/'+id+'?settings',root).href)
    const edit = page.getByRole('button',{name:'Edit with AI'})
    const modal = page.getByRole('dialog')
    const generate = modal.getByRole('button',{name:'Generate changes'})
    await edit.click()
    await expect(modal).toContainText('Test mode')
    await expect(modal).not.toContainText(/credits?|attempts left|budget/i)
    await modal.getByLabel('Describe your changes').fill('Add a double jump.')
    await generate.click()
    await expect(modal).toContainText('Test mode · 870 tokens · Est. $0.000848')
    await modal.getByRole('button',{name:'Discard'}).click()
    await modal.getByRole('button',{name:'Close'}).click()
    await expect(page.getByText('Test mode · 870 tokens · Est. $0.000848')).toBeVisible()
    paused=true
    await edit.click()
    await expect(modal).toContainText('AI editing is currently unavailable.')
    await expect(generate).toBeDisabled()
    await expect(modal).not.toContainText(/credits?|attempts left|limit has been/i)
  })

  test('test mode in Super Admin keeps cost tracking and pause controls with no active budget', async ({page}) => {
    const period={attempts:50,successes:49,failures:1,costMicros:150000,heldMicros:0,inputTokens:5000,cachedTokens:0,outputTokens:1500}
    let paused=false
    await page.route('**/api/admin/session',route=>route.fulfill({json:{username:'owner',step:'ready'}}))
    await page.route('**/api/admin',route=>{
      if(route.request().method()==='POST'){
        const body=route.request().postDataJSON()
        expect(body.action).toBe('pause')
        paused=body.paused
      }
      return route.fulfill({json:{
        username:'owner',updated:Date.now(),provider:{unlimited:true,available:true,enabled:true,remaining:0},
        policy:{paused,dailyMicros:100000,monthlyMicros:100000,defaultAllowance:5},
        users:[{username:'creator',creator:true,suspended:false,owner:false,used:49,games:2,allowance:null}],
        usage:{today:period,month:period,recent:[],pending:0,review:[]},issues:[],reviews:[],games:[],audit:[],
      }})
    })
    await page.goto(new URL('/admin',root).href)
    const main=page.getByRole('main')
    await expect(main).toContainText('Test mode')
    await expect(main).toContainText('OpenAI charges still apply.')
    await expect(main).toContainText('$0.15 estimated')
    await expect(main).not.toContainText(/Budget reached|At limit|attempts remain|credit balance/)
    await main.getByRole('button',{name:'View usage'}).click()
    await expect(main.getByRole('heading',{name:'AI & Usage'})).toBeVisible()
    await expect(main.getByRole('progressbar')).toHaveCount(0)
    await expect(main).not.toContainText(/Spending limits|Daily budget|generation credits/)
    await page.getByRole('button',{name:'Pause generation'}).click()
    await page.getByLabel('Reason').fill('Check the emergency stop')
    await page.getByRole('button',{name:'Confirm'}).click()
    await expect(main.getByText('Paused',{exact:true})).toBeVisible()
    await page.getByRole('button',{name:'Users',exact:true}).click()
    await expect(main).toContainText('49 successful today')
    await expect(main).not.toContainText(/Set allowance|credit|of 5 used today/)
  })

  for (const failure of ['timeout', 'HTML response']) {
    test(`keeps manual preview usable without retrying on ${failure}`, async ({ page }) => {
      let posts = 0
      await page.clock.install()
      await page.route(api, async route => {
        if (route.request().method() === 'GET') {
          return route.fulfill({ json: { enabled: true, remaining: 5 } })
        }
        posts++
        if (failure === 'timeout') {
          await page.clock.fastForward(36_000)
          return route.abort('timedout')
        }
        return route.fulfill({ status: 403, contentType: 'text/html', body: '<h1>Untrusted login page</h1>' })
      })
      await page.goto(root)
      await page.getByRole('button', { name: 'Create game' }).click()
      await page.getByRole('button', {name:'Runner',exact:true}).click()
      await page.getByRole('button', { name: 'Generate with OpenAI' }).click()
      const alert = page.getByRole('alert')
      await expect(alert).toContainText(failure === 'timeout' ? 'Generation timed out.' : 'Connection lost.')
      await expect(page.getByRole('dialog')).not.toContainText('Untrusted login page')
      await page.clock.fastForward(60_000)
      await expect(page.getByRole('button', { name: 'Generate with OpenAI' })).toHaveCount(0)
      await page.getByText('Preview settings').click()
      await expect(page.getByText('Private preview')).toBeVisible()
      expect(posts).toBe(1)
    })
  }
})
