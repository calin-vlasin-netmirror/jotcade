import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import type { Connect, Plugin } from 'vite'
import { generatePreview, PreviewError } from './openai'

const maxRequests = 5
const maxBodyBytes = 4096

function readKey(root: string) {
  try {
    // Opt in only via this project. Never inherit a developer's shell credentials.
    const vars = parseEnv(readFileSync(join(root, '.dev.vars'), 'utf8'))
    if (vars.JOTCADE_ENABLE_AI === 'true') return vars.OPENAI_API_KEY?.trim()
  } catch {
    // Missing, invalid or unreadable local configuration disables paid requests.
  }
}

function localRequest(req: IncomingMessage) {
  const { remoteAddress, localPort } = req.socket
  const { host, origin } = req.headers
  if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddress ?? '')) return false
  if (!['localhost', '127.0.0.1', '[::1]'].some(name => host === name + ':' + localPort)) return false
  if (['forwarded', 'x-forwarded-host', 'x-forwarded-for', 'cf-connecting-ip'].some(h => req.headers[h])) return false
  return (req.method === 'GET' && origin === undefined) || origin === 'http://' + host
}

async function readPrompt(req: IncomingMessage) {
  const contentType = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase()
  if (contentType !== 'application/json') throw new PreviewError(415, 'Send a JSON prompt.')
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > maxBodyBytes) {
      req.resume()
      throw new PreviewError(413, 'This request is too large.')
    }
    chunks.push(chunk)
  }
  let input: unknown
  try {
    input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new PreviewError(400, 'Send a valid JSON prompt.')
  }
  if (!input || typeof input !== 'object' || Object.keys(input).length !== 1 ||
      !('prompt' in input) || typeof input.prompt !== 'string' ||
      !input.prompt.trim() || input.prompt.length > 500) {
    throw new PreviewError(400, 'Enter a game idea of 1 to 500 characters.')
  }
  return input.prompt.trim()
}

function json(res: ServerResponse, status: number, data: object) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

export function previewApi(key: string | undefined, send: typeof fetch): Connect.NextHandleFunction {
  let remaining = key ? maxRequests : 0
  let busy = false
  return async (req, res, next) => {
    const path = req.url?.split('?')[0] ?? ''
    try {
      if (decodeURIComponent(path).toLowerCase().includes('.dev.vars')) {
        return json(res, 403, { error: 'Private file.' })
      }
    } catch {
      return json(res, 400, { error: 'Invalid path.' })
    }
    if (path !== '/api/preview') return next()
    if (!localRequest(req)) return json(res, 403, { error: 'Use the local Jotcade development server.' })
    if (req.method === 'GET') return json(res, 200, { enabled: Boolean(key), remaining })
    if (req.method !== 'POST') return json(res, 405, { error: 'Use POST to create a preview.' })
    if (!key) return json(res, 503, { error: 'Local OpenAI previews are off. You can still play the demo.' })

    try {
      const prompt = await readPrompt(req)
      // Reserve synchronously, after parsing. Even a timeout may have incurred a charge.
      if (busy) return json(res, 409, { error: 'Another preview is in progress.' })
      if (!remaining) return json(res, 429, { error: 'All five local preview requests have been used.' })
      busy = true
      remaining--
      try {
        const config = await generatePreview(prompt, key, send)
        json(res, 200, { config })
      } finally {
        busy = false
      }
    } catch (error) {
      if (error instanceof PreviewError) return json(res, error.status, { error: error.message })
      // Never serialize network exceptions, provider errors, headers or prompt data.
      json(res, 502, { error: 'No preview received. Check OpenAI usage before trying again.' })
    }
  }
}

export function previewPlugin(): Plugin {
  return {
    name: 'jotcade-local-preview',
    apply: 'serve',
    config() {
      // Vite compiles this list before configResolved. Retain its defaults when adding .dev.vars.
      const deny = [
        '.env', '.env.*', '*.{crt,pem,key,p12,pfx,cer,der}', '.npmrc', '.yarnrc.yml', '**/.git/**',
        '.dev.vars*',
      ]
      return { server: { fs: { deny } } }
    },
    configureServer(server) {
      const dev = server.config.mode === 'development' && !process.env.VITEST
      server.middlewares.use(previewApi(dev ? readKey(server.config.root) : undefined, fetch))
    },
  }
}
