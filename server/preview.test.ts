import { createServer } from 'node:http'
import { once } from 'node:events'
import { afterEach, expect, test, vi } from 'vitest'
import fixtures from '../docs/qa/runner-prompts.json'
import { baseConfig } from '../src/game/engine'
import { generatePreview } from './openai'
import { previewApi } from './preview'

const sample = {
  supported: true, jumpCount: 2, speed: 'normal', obstacles: 'normal', pointsPerItem: 10, durationSeconds: 60,
}
const idea = 'Give the fox a double jump.'
const key = 'synthetic-secret'
const settings = (value: object) => ({ type: 'output_text', text: JSON.stringify(value) })
function completion(part: object, status = 'completed') {
  return Response.json({ status, output: [{ type: 'reasoning' }, { type: 'message', content: [part] }] })
}

const servers: ReturnType<typeof createServer>[] = []
afterEach(() => {
  for (const server of servers.splice(0)) server.close()
})

async function local(enabled = true) {
  // Exercise real HTTP parsing and origin checks. Only the loopback listener is contacted.
  const provider = vi.fn<typeof fetch>(async () => completion(settings(sample)))
  const api = previewApi(enabled ? key : undefined, provider)
  const server = createServer((req, res) => api(req, res, () => res.end('other route')))
  servers.push(server)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Expected a local TCP port')
  const origin = 'http://127.0.0.1:' + address.port
  const endpoint = origin + '/api/preview'
  const post = (body = JSON.stringify({ prompt: idea }), headers: Record<string, string> = {}) => fetch(endpoint, {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', ...headers },
    body,
  })
  return { provider, origin, post, status: () => fetch(endpoint).then(response => response.json()) }
}

test('disabled locally without an explicit key and protected against serving .dev.vars files', async () => {
  const api = await local(false)
  expect(await api.status()).toEqual({ enabled: false, remaining: 0 })
  expect((await api.post()).status).toBe(503)
  for (const path of ['/.dev.vars?raw', '/%2edev.vars', '/@fs/project/.DEV.VARS.local']) {
    expect((await fetch(api.origin + path)).status).toBe(403)
  }
  expect(await (await fetch(api.origin + '/play')).text()).toBe('other route')
  expect(api.provider).not.toHaveBeenCalled()
})

test('denies cross-site and forwarded requests, non-JSON and bad prompts before reserving attempts', async () => {
  const api = await local()
  for (const origin of ['http://localhost:9999', 'https://example.com', 'null', '']) {
    expect((await api.post(undefined, { origin })).status).toBe(403)
  }
  expect((await api.post(undefined, { 'x-forwarded-for': '127.0.0.1' })).status).toBe(403)
  expect((await api.post(undefined, { 'content-type': 'text/plain' })).status).toBe(415)
  expect((await api.post('x'.repeat(4097))).status).toBe(413)
  for (const body of ['bad JSON', '{}', '{"prompt":"  "}', JSON.stringify({ prompt: 'x'.repeat(501) }),
    JSON.stringify({ prompt: idea, model: 'arbitrary' })]) {
    expect((await api.post(body)).status).toBe(400)
  }
  expect(await api.status()).toEqual({ enabled: true, remaining: 5 })
  expect(api.provider).not.toHaveBeenCalled()
})

test('sends a single bounded, strict Responses request and returns only a playable config', async () => {
  const api = await local()
  const result = await api.post()
  expect(result.status).toBe(200)
  expect(await result.json()).toEqual({ config: { ...baseConfig, jumpCount: 2 } })
  expect(await api.status()).toEqual({ enabled: true, remaining: 4 })
  expect(api.provider).toHaveBeenCalledTimes(1)
  const [url, init] = api.provider.mock.calls[0]!
  expect(url).toBe('https://api.openai.com/v1/responses')
  expect(init).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer ' + key }, redirect: 'manual' })
  expect(init?.body).not.toContain(key)
  expect(JSON.parse(String(init?.body))).toMatchObject({
    input: idea, model: 'gpt-5.4-mini', max_output_tokens: 192, store: false, reasoning: { effort: 'none' },
    text: { format: { type: 'json_schema', strict: true, schema: { additionalProperties: false } } },
  })
})

test('rejects incomplete, refused, unsupported and malformed settings, including extra keys', async () => {
  const api = await local()
  for (const [mock, status] of [
    [completion(settings(sample), 'incomplete'), 502],
    [completion({ type: 'refusal', refusal: key }), 422],
    [completion(settings({ ...sample, supported: false })), 422],
    [completion(settings({ ...sample, speed: 'warp' })), 502],
    [completion(settings({ ...sample, code: 'x' })), 502],
  ] as const) {
    api.provider.mockResolvedValueOnce(mock)
    const response = await api.post()
    expect(response.status).toBe(status)
    const body = await response.text()
    expect(body).toContain('"error"')
    expect(body).not.toContain(key)
    expect(body).not.toContain('"config"')
  }
})

test('failures consume a slot, never retry and expose no provider details', async () => {
  const api = await local()
  api.provider.mockRejectedValueOnce(new DOMException(key, 'TimeoutError'))
  for (const status of [401, 429, 500, 503]) api.provider.mockResolvedValueOnce(new Response(key, { status }))
  for (const expected of [502, 502, 429, 502, 502]) {
    const response = await api.post()
    expect(response.status).toBe(expected)
    expect(await response.text()).not.toContain(key)
  }
  expect(await api.status()).toEqual({ enabled: true, remaining: 0 })
  expect((await api.post()).status).toBe(429)
  expect(api.provider).toHaveBeenCalledTimes(5)
})

test('only one generation can be in flight', async () => {
  const api = await local()
  let finish!: (result: Response) => void
  api.provider.mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve }))
  const pending = api.post()
  await vi.waitFor(() => expect(api.provider).toHaveBeenCalledOnce())
  expect((await api.post()).status).toBe(409)
  finish(completion(settings(sample)))
  expect((await pending).status).toBe(200)
  expect(await api.status()).toEqual({ enabled: true, remaining: 4 })
})

// Fixture responses exercise validation and playability only. They cannot measure model quality.
test.each([...fixtures.create, ...fixtures.edit])('accepts a playable mock response to $id', async item => {
  const expected = { ...fixtures.base, ...item.expect }
  const { jumpCount, speed, obstacles, pointsPerItem, durationSeconds } = expected
  const provider = async () => completion(settings({
    supported: true, jumpCount, speed, obstacles, pointsPerItem, durationSeconds,
  }))
  expect(await generatePreview(item.prompt, key, provider)).toEqual(expected)
})
