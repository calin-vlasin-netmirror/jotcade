import { buildSync } from 'esbuild'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { available, deliver, type Providers } from './providers'

test('the Cloudflare binding sends only the requested notification and keeps credentials out of the URL query', async () => {
  const sent: Parameters<NonNullable<Providers['EMAIL']>['send']>[0][] = []
  const from = 'accounts@notify.jotcade.com'
  const env: Providers = { EMAIL_FROM: from, EMAIL: { send: async message => { sent.push(message) } } }
  expect(available(env)).toEqual({ email: true, google: false })
  expect(available({ ...env, EMAIL_FROM: 'accounts@example.invalid' }).email).toBe(false)
  const to = 'test@example.invalid'
  const token = 'x'.repeat(43)
  await deliver(env, { kind: 'reset', to, token })
  await deliver(env, { kind: 'changed', to })
  expect(sent).toHaveLength(2)
  expect(sent[0]).toMatchObject({ from: { name: 'Jotcade', email: from }, to, text: expect.stringContaining('/reset-password#' + token) })
  expect(sent[1].text).not.toContain('#')
  expect(sent[1].text).not.toContain('undefined')
})

const resendKey = crypto.randomUUID()
const googleSecret = crypto.randomUUID()
const mailbox: { to: string; text: string }[] = []
let unexpected = 0
let mf: Miniflare

beforeAll(async () => {
  // Only this in-memory test subclass can age pending links. Each hostname has
  // its own disposable SQLite database and exercises the actual account handler.
  const script = buildSync({
    bundle: true, write: false, platform: 'browser', format: 'esm', external: ['node:crypto'],
    stdin: { resolveDir: process.cwd(), contents: `
      import { StudioStore } from './server/staging/accounts'
      export class TestAccounts extends StudioStore {
        constructor(state, env) { super(state, env); this.db = state.storage.sql }
        async fetch(req) {
          if (new URL(req.url).pathname === '/test/age') {
            const { minutes } = await req.json()
            this.db.exec('UPDATE email_actions SET expires=expires-?', minutes * 60000)
            return Response.json({ ok: true })
          }
          return super.fetch(req)
        }
      }
      export default { fetch: (req, env) => env.STUDIO.getByName(new URL(req.url).hostname).fetch(req) }
    ` },
  }).outputFiles[0].text
  mf = new Miniflare(convertV4MiniflareOptions({
    cf: false, modules: true, script, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { STUDIO: { className: 'TestAccounts', useSQLite: true, unsafeUniqueKey: 'id' } },
    bindings: {
      EMAIL_FROM: 'test@jotcade.com', RESEND_API_KEY: resendKey,
      GOOGLE_CLIENT_ID: 'local.apps.example.invalid', GOOGLE_CLIENT_SECRET: googleSecret,
    },
    outboundService: async request => {
      if (request.url !== 'https://api.resend.com/emails' || request.method !== 'POST' ||
        request.headers.get('Authorization') !== 'Bearer ' + resendKey || request.headers.has('Cookie')) {
        unexpected++
        return new Response(null, { status: 403 })
      }
      mailbox.push(await request.json() as { to: string; text: string })
      return Response.json({ id: crypto.randomUUID() })
    },
  }))
  await mf.ready
}, 30000)

afterAll(async () => {
  await mf?.dispose()
  expect(unexpected).toBe(0)
})

function fixture() {
  const origin = 'https://' + crypto.randomUUID() + '.invalid'
  const email = crypto.randomUUID() + '@example.invalid'
  const credentials = { username: 'sprinter', password: crypto.randomUUID() }
  const send = async (path: string, body?: object, cookie = '', status = 200, ip = '192.0.2.1') => {
    const response = await mf.dispatchFetch(origin + path, {
      headers: { 'Content-Type': 'application/json', Cookie: cookie, 'X-Visitor': ip },
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    })
    expect(response.status).toBe(status)
    const text = await response.text()
    const secrets = [resendKey, googleSecret, credentials.password, ...Object.entries(body ?? {})
      .filter(([key]) => ['token', 'password', 'subject'].includes(key)).map(([, value]) => String(value))]
    expect(secrets.some(value => value.length > 12 && text.includes(value))).toBe(false)
    if (path !== '/api/auth/identity') expect(text.includes(email)).toBe(false)
    const session = response.headers.get('Set-Cookie')?.split(';')[0] ?? ''
    if (status !== 200) expect(Boolean(session)).toBe(false)
    return { data: JSON.parse(text), cookie: session }
  }
  const messages = () => mailbox.filter(message => message.to === email)
  const tokenAt = async (index: number, action = 'verify-email') => {
    await expect.poll(() => messages().length, { timeout: 5000 }).toBeGreaterThan(index)
    const match = messages()[index].text.match(/https:\/\/staging\.jotcade\.com\/(verify-email|reset-password)#([-_a-zA-Z0-9]{43})\s/)
    expect(match?.[1]).toBe(action)
    return match![2]
  }
  const register = async () => {
    await send('/api/auth/signup', { email })
    const token = await tokenAt(0)
    const { cookie } = await send('/api/auth/verify', { token, ...credentials })
    expect(Boolean(cookie)).toBe(true)
    return cookie
  }
  return { send, email, credentials, tokenAt, messages, register }
}

test('signup creates no credentials before explicit confirmation and grants a player-only session once', async () => {
  const { send, email, credentials, tokenAt } = fixture()
  expect((await send('/api/auth/options')).data).toEqual({ email: true, google: true })
  await send('/api/auth/identity', undefined, '', 401)
  const invitation = await send('/api/auth/signup', { email, ...credentials })
  expect(invitation).toEqual({ data: { ok: true }, cookie: '' })
  await send('/api/player/login', credentials, '', 401)
  await send('/api/player/login', { ...credentials, username: email }, '', 401)
  const token = await tokenAt(0)
  expect((await send('/api/auth/inspect', { token })).data).toEqual({ kind: 'signup' })
  await send('/api/auth/reset', { token, password: credentials.password }, '', 400)
  await send('/api/auth/verify', { token, ...credentials, password: 'too-short' }, '', 400)
  const result = await send('/api/auth/verify', { token, ...credentials })
  expect(result.data).toEqual({ username: credentials.username })
  expect(Boolean(result.cookie)).toBe(true)
  await send('/api/auth/inspect', { token }, '', 400)
  await send('/api/auth/verify', { token, ...credentials }, '', 400)
  await send('/api/games', undefined, result.cookie, 401)
  expect((await send('/api/player/session', undefined, result.cookie)).data.player.creator).toBe(false)
  const login = await send('/api/player/login', { ...credentials, username: email.toUpperCase() })
  expect(login.data).toEqual({ username: credentials.username })
  expect((await send('/api/auth/identity', undefined, login.cookie)).data).toEqual({
    email, verified: true, password: true, google: false, emailEnabled: true, googleEnabled: true,
  })
  expect(await send('/api/auth/signup', { email })).toEqual(invitation)
}, 15000)

test('recovery responses are generic, and resetting once revokes both Studio and public sessions', async () => {
  const { send, email, credentials, tokenAt, register } = fixture()
  const player = await register()
  const creator = await send('/api/login', { ...credentials, username: email })
  const missing = await send('/api/auth/forgot', { email: 'missing@example.invalid' })
  expect(missing).toEqual({ data: { ok: true }, cookie: '' })
  expect(await send('/api/auth/forgot', { email })).toEqual(missing)
  const token = await tokenAt(1, 'reset-password')
  expect((await send('/api/auth/inspect', { token })).data).toEqual({ kind: 'reset' })
  await send('/api/auth/verify', { token, ...credentials }, '', 400)
  const password = crypto.randomUUID()
  await send('/api/auth/reset', { token, password: 'too-short' }, '', 400)
  expect((await send('/api/session', undefined, creator.cookie)).data.username).toBe(credentials.username)
  expect(await send('/api/auth/reset', { token, password })).toEqual({ data: { ok: true }, cookie: '' })
  await send('/api/auth/reset', { token, password }, '', 400)
  expect((await send('/api/player/session', undefined, player)).data).toEqual({ player: null })
  expect((await send('/api/session', undefined, creator.cookie)).data).toEqual({ username: null })
  await send('/api/player/login', credentials, '', 401)
  expect((await send('/api/player/login', { username: email, password })).data.username).toBe(credentials.username)
  expect(mailbox.some(m => m.to === 'missing@example.invalid')).toBe(false)
}, 15000)

test('the 30-minute signup and 20-minute recovery limits reject expired links without changing credentials', async () => {
  const { send, tokenAt, email, credentials } = fixture()
  await send('/api/auth/signup', { email })
  const expired = await tokenAt(0)
  await send('/test/age', { minutes: 29 })
  await send('/api/auth/inspect', { token: expired })
  await send('/test/age', { minutes: 1 })
  await send('/api/auth/verify', { token: expired, ...credentials }, '', 400)
  await send('/api/auth/signup', { email })
  await send('/api/auth/verify', { token: await tokenAt(1), ...credentials })
  await send('/api/auth/forgot', { email })
  const token = await tokenAt(2, 'reset-password')
  await send('/test/age', { minutes: 19 })
  await send('/api/auth/inspect', { token })
  await send('/test/age', { minutes: 1 })
  await send('/api/auth/reset', { token, password: crypto.randomUUID() }, '', 400)
  await send('/api/player/login', credentials)
}, 15000)

test('attaching a legacy address requires its account password and matching signed-in user, including on resend', async () => {
  const { send, tokenAt, email, credentials } = fixture()
  const { cookie } = await send('/api/player/signup', credentials)
  const other = await send('/api/player/signup', { username: 'other', password: crypto.randomUUID() })
  const attach = { email, password: credentials.password }
  await send('/api/auth/attach', attach, '', 401)
  await send('/api/auth/attach', { email, password: crypto.randomUUID() }, cookie, 403)
  await send('/api/auth/attach', attach, cookie)
  const stale = await tokenAt(0)
  await send('/api/auth/attach', attach, cookie)
  const token = await tokenAt(1)
  await send('/api/auth/verify', { token: stale }, cookie, 400)
  await send('/api/auth/verify', { token }, other.cookie, 403)
  await send('/api/auth/verify', { token }, '', 403)
  await send('/api/player/login', { username: email, password: credentials.password }, '', 401)
  expect(await send('/api/auth/verify', { token }, cookie)).toEqual({ data: { ok: true }, cookie: '' })
  expect((await send('/api/auth/identity', undefined, other.cookie)).data.email).toBeNull()
  await send('/api/player/login', { username: email, password: credentials.password })
  await send('/api/auth/verify', { token }, cookie, 400)
}, 15000)

test('a matching Google email cannot silently link or substitute a different provider subject', async () => {
  const { send, register, email } = fixture()
  const cookie = await register()
  // This is the private account handler used after the OAuth callback verifies the provider.
  const details = { email, subject: crypto.randomUUID() }
  await send('/internal/google', details, '', 409)
  await send('/internal/google', { ...details, link: true }, '', 403)
  await send('/internal/google', { ...details, link: true, email: 'other@example.invalid' }, cookie, 409)
  expect((await send('/api/auth/identity', undefined, cookie)).data.google).toBe(false)
  await send('/internal/google', { ...details, link: true }, cookie)
  expect((await send('/api/auth/identity', undefined, cookie)).data.google).toBe(true)
  await send('/internal/google', { email, subject: crypto.randomUUID() }, '', 409)
  await send('/internal/google', { ...details, email: 'other@example.invalid' }, '', 409)
}, 15000)

test('recovery attempts are limited by normalized email across visitors and by visitor across addresses', async () => {
  const { send, email, messages } = fixture()
  for (let i = 0; i < 5; i++) await send('/api/auth/forgot', { email })
  await send('/api/auth/forgot', { email: email.toUpperCase() }, '', 429, '192.0.2.2')
  for (let i = 0; i < 15; i++) await send('/api/auth/forgot', { email: 'user' + i + '@example.invalid' })
  await send('/api/auth/forgot', { email: 'another@example.invalid' }, '', 429)
  expect(messages().length).toBe(0)
})
