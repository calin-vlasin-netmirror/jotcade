import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'
import { runStudio } from './studio-smoke.mjs'
import { runPlayers } from './player-smoke.mjs'
import { runReviews } from './review-smoke.mjs'

const username = 'local'
const password = randomUUID()
const bundle = readFileSync('.tmp/worker/site.js', 'utf8')
const settings = options => convertV4MiniflareOptions({
  host: '127.0.0.1', port: 0, https: true, cf: false,
  workers: [{
    name: 'site', compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    modules: true, outboundService: () => new Response(null, { status: 403 }),
    ...options,
  }],
})

// Keep the ephemeral HTTPS socket across reloads. Only the in-memory Worker uses this origin.
const local = new Miniflare(settings({ script: 'export default { fetch() { return Response.error() } }' }))
try {
  const { origin } = await local.ready
  let attempts = 0
  await local.setOptions(settings({
    script: bundle.replaceAll('https://staging.jotcade.com', origin),
    bindings: {
      STAGING_LOGIN: JSON.stringify({
        digest: createHash('sha256').update(username + ':' + password).digest('hex'),
        expiresAt: Date.now() + 180000,
      }),
    },
    assets: {
      directory: 'dist-staging', binding: 'ASSETS', run_worker_first: true,
      routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
      assetConfig: { html_handling: 'none' },
    },
    durableObjects: {
      // Bound the temporary SQLite path length on Windows.
      STUDIO: { className: 'StudioStore', useSQLite: true, unsafeUniqueKey: 's' },
    },
    serviceBindings: {
      GENERATOR: req => {
        if (req.method === 'GET') return Response.json({ enabled: false, remaining: 0 })
        attempts++
        return new Response(null, { status: 403 })
      },
    },
  }))
  assert.equal((await local.ready).origin, origin)
  const only = process.argv.find(arg => arg.endsWith('-only'))
  if (!only || only === '--studio-only') await runStudio({ origin, username, password })
  if (!only || only === '--players-only') await runPlayers(origin)
  if (!only || only === '--reviews-only') await runReviews(origin)
  assert.equal(attempts, 0, 'Unexpected generation request')
} finally {
  await local.dispose()
}
