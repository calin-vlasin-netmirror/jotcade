import { afterEach, expect, test, vi } from 'vitest'
import { deliver, siteOrigin, type Mail, type Providers } from './providers'

const from = 'test@notify.jotcade.com'
const to = 'player+test@example.invalid'
// A deterministic 32-byte fixture that exercises both URL-safe punctuation marks.
const token = Buffer.alloc(32, 0xfb).toString('base64url')
const actions = [
  { kind: 'signup', subject: 'Complete your Jotcade sign-up', path: '/verify-email', minutes: 30 },
  { kind: 'verify', subject: 'Verify your Jotcade email', path: '/verify-email', minutes: 30 },
  { kind: 'reset', subject: 'Reset your Jotcade password', path: '/reset-password', minutes: 20 },
] as const

type Message = Parameters<NonNullable<Providers['EMAIL']>['send']>[0]
function mailbox() {
  const messages: Message[] = []
  const env: Providers = { EMAIL_FROM: from, EMAIL: { send: async message => { messages.push(message) } } }
  return { env, messages }
}

function assertContent(message: Message) {
  expect(message).toMatchObject({ from: { name: 'Jotcade', email: from }, to })
  const { html, text } = message
  for (const body of [html, text]) {
    expect(body).toMatch(/Jotcade/i)
    expect(body).not.toContain(to)
    expect(body).not.toContain('undefined')
  }
  expect(text).not.toMatch(/<(?:html|a|table|div|style)\b/i)
  expect(html).not.toMatch(/<(?:script|iframe|form|object)\b|\son\w+\s*=/i)
  const links = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)].map(m => m[1])
  for (const link of links) expect(new URL(link).origin).toBe(siteOrigin)
  // Opening an account email must not contact a remote image or tracking server.
  const sources = [...html.matchAll(/(?:\bsrc\s*=\s*|url\(\s*)["']?([^"')\s>]+)/gi)]
  expect(sources.length).toBeGreaterThan(0)
  for (const [, src] of sources) {
    expect(src).toMatch(/^cid:/i)
    expect(src).not.toContain(token)
    expect(message.attachments?.some(a => a.disposition === 'inline' && a.contentId === src.slice(4))).toBe(true)
  }
  return links
}

test.each(actions)('$kind has the same one-time link and expiry in the button, backup and plain text', async ({ kind, path, minutes, subject }) => {
  const { env, messages } = mailbox()
  await deliver(env, { kind, to, token })
  expect(messages).toHaveLength(1)
  const message = messages[0]
  expect(message.subject).toBe(subject)
  const links = assertContent(message)
  const expected = siteOrigin + path + '#' + token
  expect(links.filter(link => link.includes(token))).toEqual([expected, expected])
  const copy = message.html.replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/gi, ' ')
  for (const body of [copy, message.text]) {
    expect(body).toContain(expected)
    expect(body).toMatch(new RegExp('\\b' + minutes + '\\s*min(?:ute)?s?\\b', 'i'))
  }
})

test('password change notification offers a way back to the dashboard without another credential', async () => {
  const { env, messages } = mailbox()
  await deliver(env, { kind: 'changed', to })
  expect(messages).toHaveLength(1)
  const message = messages[0]
  expect(message.subject).toBe('Your Jotcade password was changed')
  expect(assertContent(message)).toEqual([siteOrigin + '/dashboard'])
  expect(message.text).toContain(siteOrigin + '/dashboard')
  for (const body of [message.html, message.text]) {
    expect(body).toMatch(/password/i)
    expect(body).not.toMatch(/\/(?:reset-password|verify-email)#|\/dashboard[?#]/)
  }
})

test('unsafe or missing credentials are rejected before invoking the provider', async () => {
  const { env, messages } = mailbox()
  for (const bad of [undefined, token.slice(1), '"><img src="https://example.invalid/">', token + '?extra=1']) {
    await expect(deliver(env, { kind: 'reset', to, token: bad } as Mail)).rejects.toThrow()
  }
  expect(messages).toHaveLength(0)
})

afterEach(() => { vi.unstubAllGlobals() })

test('the Resend adapter transmits the same HTML and text as Cloudflare', async () => {
  const { env, messages } = mailbox()
  const outbound = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ id: 'fixture' }))
  vi.stubGlobal('fetch', outbound)
  const notification = { kind: 'verify', to, token } as const
  await deliver(env, notification)
  await deliver({ EMAIL_FROM: from, RESEND_API_KEY: 'fixture-key' }, notification)
  expect(outbound).toHaveBeenCalledTimes(1)
  const [url, init] = outbound.mock.calls[0]
  expect(url).toBe('https://api.resend.com/emails')
  const { html, text, subject, attachments } = messages[0]
  const body = JSON.parse(String(init.body))
  expect(body).toMatchObject({ html, text, subject, to, from: 'Jotcade <' + from + '>' })
  for (const image of attachments ?? []) {
    expect(body.attachments).toContainEqual(expect.objectContaining({ content_id: image.contentId }))
  }
})
