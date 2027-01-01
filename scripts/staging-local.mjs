import { Miniflare, convertV4MiniflareOptions, Response } from 'miniflare'
import { createHash, randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import settings from '../src/staging-limits.json' with { type: 'json' }

// Run both Worker bundles and temporary storage. No real credentials or external calls.
const origin = 'https://staging.jotcade.com'
const credentials = 'jotcade:' + randomUUID()
const authorization = 'Basic ' + btoa(credentials)
const common = { modules: true, compatibilityDate: '2026-03-01' }
const redirectPrompt = 'Redirect fixture'
const limit = settings.stagingDailyAttempts
let requests = 0
const mf = new Miniflare(convertV4MiniflareOptions({
  cf: false,
  workers: [
    {
      ...common, name: 'site', scriptPath: '.tmp/worker/site.js', compatibilityFlags: ['nodejs_compat'],
      durableObjects: { STUDIO: { className:'StudioStore', useSQLite:true, unsafeUniqueKey:'studio' } },
      bindings: { STAGING_LOGIN: JSON.stringify({
        digest: createHash('sha256').update(credentials).digest('hex'), expiresAt: Date.now() + 60000,
      }) },
      assets: {
        directory: 'dist-staging', binding: 'ASSETS', run_worker_first: true,
        routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
        assetConfig: { html_handling: 'none' },
      },
      serviceBindings: { GENERATOR: 'ai' },
      outboundService: () => new Response(null, { status: 403 }),
    },
    {
      ...common, name: 'ai', compatibilityFlags:['nodejs_compat'], scriptPath: '.tmp/worker-ai/ai.js',
      bindings: { OPENAI_API_KEY: 'local-fixture' },
      durableObjects: {
        PREVIEW_QUOTA: { className: 'StagingQuota', useSQLite: true, unsafeUniqueKey: 'fixture' },
      },
      outboundService: async req => {
        requests++
        assert.equal(req.url, 'https://api.openai.com/v1/responses')
        assert.equal(req.method, 'POST')
        assert.equal(req.headers.get('Authorization'), 'Bearer local-fixture')
        if ((await req.json()).input === redirectPrompt) {
          return new Response(null, { status: 307, headers: { Location: 'https://redirect.invalid/' } })
        }
        const config = { supported: true, jumpCount: 2, speed: 'slow', obstacles: 'sparse', pointsPerItem: 10, durationSeconds: 30 }
        return Response.json({
          status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(config) }] }],
          // Settle successful requests so unknown-cost holds cannot exhaust the budget before the attempt cap.
          usage: { input_tokens: 500, output_tokens: 85 },
        })
      },
    },
  ],
}))
try {
  const get = (path, auth = authorization) => mf.dispatchFetch(origin + path, { headers: { authorization: auth } })
  const api = '/api/preview'
  for (const path of ['/', '/my-games', '/api/session', api]) {
    assert.equal((await get(path, '')).status, 401)
    assert.equal((await get(path)).status, 200)
  }
  for (const path of ['/play/rooftop-rush', '/art/fox.webp', '/explore']) assert.equal((await get(path, '')).status,200)
  assert.equal((await get('/.dev.vars.staging-login.txt')).status, 404)
  assert.match(await (await get('/play/rooftop-rush')).text(), /\/assets\/index-/)
  assert.deepEqual(await (await get(api)).json(), { enabled: true, remaining: limit, painter: true })
  async function signup(index) {
    const register=await mf.dispatchFetch(origin+'/api/signup',{method:'POST', headers:{authorization,Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({username:'creator_fixture'+index,password:randomUUID()})})
    assert.equal(register.status,200)
    return register.headers.get('set-cookie').split(';')[0]
  }
  let cookie = await signup(0)
  const denied=await mf.dispatchFetch(origin+api,{method:'POST', headers:{authorization,Origin:origin}})
  assert.equal(denied.status,401)
  const post = (id, source = origin, prompt = 'Double jump, slow, sparse, 30 seconds.') => mf.dispatchFetch(origin + api, {
    method: 'POST', headers: { authorization, cookie, Origin: source, 'Content-Type': 'application/json', 'Idempotency-Key': id },
    body: JSON.stringify({ prompt }),
  })
  const id = randomUUID()
  assert.equal((await post(id, 'https://example.org')).status, 403)
  assert.equal(requests, 0)
  const pair = await Promise.all([post(id), post(id)])
  assert.equal(requests, 1, 'The Worker must reach the provider fixture exactly once for duplicate requests.')
  assert.deepEqual(pair.map(r => r.status).sort(), [200, 409])
  assert.equal((await pair.find(r => r.ok).json()).config.jumpCount, 2)
  // workerd requires manual redirect handling. A 307 must never forward the provider key.
  const redirect = await post(randomUUID(), origin, redirectPrompt)
  assert.equal(redirect.status, 502)
  assert.equal(requests, 2, 'The Worker must reject a provider redirect without following it.')
  assert.equal((await redirect.json()).remaining, limit - 2)
  // Two attempts already spent. Rotate accounts to reach the global cap before any personal cap.
  for (let i = 0; i < limit; i++) {
    if (i % 5 === 0) cookie = await signup(1 + i / 5)
    const reply = await post(randomUUID())
    const data = await reply.json()
    if (i < limit - 2) {
      assert.equal(reply.status, 200)
      assert.equal(data.remaining, limit - 3 - i)
    } else {
      assert.equal(reply.status, 429)
      assert.equal(data.error, 'The staging limit resets at midnight UTC.')
      assert.equal(data.remaining, 0)
    }
  }
  assert.equal(requests, limit)
  assert.deepEqual(await (await get(api)).json(), { enabled: true, remaining: 0, painter: true })
  console.log('Passed local Workers test. Login, assets, game, private service, redirect rejection, duplicate protection and shared SQLite limit verified with fixtures.')
} finally {
  await mf.dispose()
}
