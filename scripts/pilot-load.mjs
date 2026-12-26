// Local-only guest workload. Never accepts a host, key, or arbitrary request.
import assert from 'node:assert/strict'
import {createHash, randomUUID} from 'node:crypto'
import {mkdirSync, writeFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {Miniflare, Response, convertV4MiniflareOptions} from 'miniflare'

const quick = process.argv.length === 3 && process.argv[2] === '--quick'
const burst = process.argv.length === 3 && process.argv[2] === '--burst'
assert(process.argv.length === 2 || quick || burst, 'Usage: node scripts/pilot-load.mjs [--quick|--burst]')
// Closed loop. Each logical visitor makes one request at a time.
const stages = quick ? [[8, 32]] : burst ? [[2048,2048]] : [[16, 256], [64, 512], [128, 512], [256, 768]]
const origin = 'https://pilot.invalid'
const credentials = 'local:' + randomUUID()
let outbound = 0
const script = buildSync({
  bundle: true, write: false, format: 'esm', platform: 'browser', external: ['node:crypto'],
  stdin: {resolveDir: process.cwd(), contents: `
    import site from './server/staging/site'
    export {StudioStore} from './server/staging/site'
    export default {
      fetch(req, env) {
        // Miniflare clients share a single loopback address. Give each synthetic
        // visitor a stable address in the reserved documentation prefix.
        const copy = new Request(req)
        copy.headers.set('CF-Connecting-IP', '2001:db8::' + copy.headers.get('X-Pilot-Visitor'))
        return site.fetch(copy, env)
      }
    }
  `},
}).outputFiles[0].text.replaceAll('https://staging.jotcade.com', origin)
const mf = new Miniflare(convertV4MiniflareOptions({
  host: '127.0.0.1', port: 0, cf: false, modules: true, script,
  compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
  durableObjects: {STUDIO: {className: 'StudioStore', useSQLite: true, unsafeUniqueKey: 'load'}},
  bindings: {STAGING_LOGIN: JSON.stringify({
    digest: createHash('sha256').update(credentials).digest('hex'), expiresAt: Date.now() + 900_000,
  })},
  outboundService: () => { outbound++; return new Response(null, {status: 403}) },
}))
const runner = {
  player: 'fox', scene: 'rooftops', lighting: 'sunset', jumpCount: 1, speed: 'normal', obstacles: 'normal',
  collectible: 'coin', pointsPerItem: 10, durationSeconds: 60, seed: 42,
}
const privateMarker = 'private-marker-' + randomUUID()
const fixtures = []
let cookie
const one = n => Math.round(n * 10) / 10
function distribution(values) {
  const sorted = [...values].sort((a, b) => a - b)
  const rank = pct => sorted.length ? one(sorted[Math.ceil(pct * sorted.length) - 1]) : null
  return {count: sorted.length, p50Ms: rank(.5), p95Ms: rank(.95), p99Ms: rank(.99), maxMs: rank(1)}
}

async function request(visitor, path, data) {
  const headers = {'X-Pilot-Visitor': visitor.toString(16), Origin: origin, 'Content-Type': 'application/json'}
  if (visitor === 0) {
    headers.Authorization = 'Basic ' + btoa(credentials)
    if (cookie) headers.Cookie = cookie
  }
  // dispatchFetch always goes to the loopback Worker. No global fetch or staging API.
  const res = await mf.dispatchFetch(origin + '/api/' + path, {
    method: data ? 'POST' : 'GET', headers, redirect: 'manual',
    body: data ? JSON.stringify(data) : undefined, signal: AbortSignal.timeout(30_000),
  })
  const raw = await res.text()
  if (res.status !== 200) throw Error('HTTP ' + res.status)
  if (visitor && raw.includes(privateMarker)) throw Error('Private content in guest payload')
  if (!visitor && path === 'signup') {
    cookie = res.headers.get('Set-Cookie')?.split(';')[0]
    assert(cookie, 'Creator session missing')
  }
  return {body: JSON.parse(raw), bytes: Buffer.byteLength(raw)}
}
async function seed() {
  await request(0, 'signup', {username: 'local_pilot', password: randomUUID()})
  for (let i = 0; i < 13; i++) {
    const title = i === 12 ? privateMarker : 'Pilot course ' + i
    const draft = {config: runner, title, description: 'Cross the rooftops', prompt: privateMarker}
    const {game} = (await request(0, 'games', {draft})).body
    const visibility = i === 12 ? 'unlisted' : 'public'
    const {live} = (await request(0, 'games/' + game.id + '/publish', {visibility, version: 1})).body.game
    if (visibility === 'public') fixtures.push({id: game.id, slug: live.path.slice(6), release: live.number, plays: 0})
  }
}

async function batch(concurrency, sessions, offset) {
  const times = [], requests = [], byRoute = new Map(), errors = {}
  let next = 0, active = 0, peak = 0, bytes = 0, retries = 0, failed = 0
  async function hit(visitor, label, path, data, validate) {
    const started = performance.now()
    peak = Math.max(peak, ++active)
    try {
      const result = await request(visitor, path, data)
      bytes += result.bytes
      if (!validate(result.body)) throw Error('Invalid response')
    } catch (error) {
      const key = label + ' ' + error.message.slice(0, 100)
      errors[key] = (errors[key] ?? 0) + 1
      throw error
    } finally {
      active--
      const duration = performance.now() - started
      requests.push(duration)
      if (!byRoute.has(label)) byRoute.set(label, [])
      byRoute.get(label).push(duration)
    }
  }
  async function visit(visitor) {
    const game = fixtures[visitor % fixtures.length]
    if (visitor % 2 === 0) {
      await hit(visitor, 'explore', 'explore', undefined,
        data => data.games.length === fixtures.length && data.games.some(g => g.slug === game.slug))
      await hit(visitor, 'feed', 'player/discover', {action:'feed'},
        data => data.viewer === null && data.releases.length === fixtures.length && data.releases.some(g => g.slug === game.slug))
    }
    const path = 'play/' + game.slug
    await hit(visitor, 'release', path, undefined, data => data.game.slug === game.slug && data.game.release.number === game.release)
    const start = {round: randomUUID(), release: game.release}
    await hit(visitor, 'start', path, start, data => data.ok === true)
    game.plays++
    if (visitor % 10 === 0) {
      retries++
      await hit(visitor, 'duplicate', path, start, data => data.ok === true)
    }
    if (visitor % 4 === 1) {
      await hit(visitor, 'leaderboard', 'player/discover', {action:'board', slug:game.slug, daily:true},
        data => data.viewer === null && data.number === game.release && data.scores.length === 0)
    }
  }
  const started = performance.now()
  await Promise.all(Array.from({length: concurrency}, async () => {
    while (next < sessions) {
      const id = offset + (++next)
      const begin = performance.now()
      try { await visit(id) } catch { failed++ }
      times.push(performance.now() - begin)
    }
  }))
  const elapsed = (performance.now() - started) / 1000
  return {concurrency, peakInFlight:peak, seconds:one(elapsed), requestsPerSecond:one(requests.length / elapsed),
    sessions:distribution(times), requests:distribution(requests), retries, failedSessions:failed,
    failuresByRoute:errors, responseBytes:bytes, endpoints:Object.fromEntries([...byRoute].map(([k,v])=>[k,distribution(v)]))}
}

try {
  await mf.ready
  await seed()
  let total = 0
  const samples = []
  for (const [concurrency, sessions] of stages) {
    const sample = await batch(concurrency, sessions, total)
    samples.push(sample)
    total += sessions
    console.log(JSON.stringify(sample))
  }
  const counts = []
  for (const game of fixtures) {
    const actual = (await request(0, 'games/' + game.id)).body.game.plays
    counts.push({expected:game.plays, observed:actual})
  }
  const report = {scope:'Local Miniflare guest APIs', node:process.version, totalSessions:total,
    totalRequests:samples.reduce((sum,r) => sum + r.requests.count, 0),
    failedSessions:samples.reduce((sum,r) => sum + r.failedSessions, 0),
    blockedOutbound:outbound, samples, distinctRoundCounts:counts}
  const file = '.tmp/pilot-load' + (quick ? '-quick' : burst ? '-burst' : '') + '.json'
  mkdirSync('.tmp', {recursive:true})
  writeFileSync(file, JSON.stringify(report,null,2) + '\n')
  console.log('Report', file, total, 'sessions,', report.totalRequests, 'requests,', report.failedSessions, 'failed sessions')
  assert.equal(outbound, 0, 'Unexpected external request attempted')
  assert.equal(report.failedSessions, 0, 'One or more API calls failed')
  assert(counts.every(row => row.expected === row.observed), 'Start count mismatch')
  assert.equal(counts.reduce((n,r)=>n+r.observed,0), total, 'Incorrect distinct start total')
} finally {
  await mf.dispose()
}
