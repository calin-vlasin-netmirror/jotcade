import { buildSync } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { baseConfig } from '../../src/game/engine'
import type { Dashboard } from '../../src/library'
import type { Project } from '../../src/projects'

// Each fixture gets an isolated SQLite database. Test accounts never have
// real sessions. Use the production release and checkpoint handlers to seed it.
let mf: Miniflare
beforeAll(async () => {
  const script = buildSync({
    bundle: true, write: false, format: 'esm', platform: 'browser', external: ['node:crypto'],
    stdin: { resolveDir: process.cwd(), contents: `
      import { initLibrary, library } from './server/staging/library'
      import { initGames, games, removeUserGames, resolveRelease } from './server/staging/games'
      import { initPlayers, profile, progress } from './server/staging/progress'
      import { builtin } from './src/progress'
      import { checkpoint } from './src/game/checkpoint'
      import { createRun, step } from './src/game/engine'
      export class Library {
        constructor(ctx) {
          this.storage = ctx.storage
          const db = ctx.storage.sql
          db.exec("CREATE TABLE accounts (username TEXT PRIMARY KEY, email TEXT, verifier TEXT)")
          db.exec("CREATE TABLE sessions (token TEXT PRIMARY KEY)")
          db.exec("INSERT INTO accounts VALUES ('runner','private@example.invalid','never show this'),('creator',NULL,NULL)")
          initGames(db)
          initPlayers(db)
          initLibrary(db)
          profile(db,'creator','creator')
          profile(db,'runner','player')
        }
        async fetch(req) {
          const { user, path, body, now } = await req.json()
          const method = body ? 'POST' : 'GET'
          return this.storage.transactionSync(() => {
            const db = this.storage.sql
            if (path.startsWith('/api/player/')) return library(db,user,path,method,body??{},now)
            if (path.startsWith('/api/')) return games(db,method,path,body,user)
            if (path === 'save') {
              const { slug, legacy } = body
              const { release, config } = builtin(slug) ?? resolveRelease(db,slug)
              const player = profile(db,user)
              const run = createRun(config)
              for(let i=0; i<70; i++) step(run)
              const result = progress(db,user,slug,{
                playerId:player.id,gameId:release.gameId,compatibility:release.compatibility,
                round:crypto.randomUUID(),revision:0,checkpoint:checkpoint(run)
              },now)
              if(result.ok && legacy) db.exec('DELETE FROM player_library WHERE player=? AND game=?',player.id,release.gameId)
              return result
            }
            if (path === 'block') {
              db.exec('INSERT INTO blocked_games SELECT id,visibility,live_version FROM projects WHERE id=?',body.id)
            }
            if (path === 'delete') {
              removeUserGames(db,user)
              db.exec('DELETE FROM accounts WHERE username=?',user)
              db.exec('INSERT INTO accounts(username) VALUES (?)',user)
              profile(db,user,'player')
            }
            if (path === 'status') return progress(db,user,body.slug,null,now)
            return Response.json({ ok: true })
          })
        }
      }
      export default { fetch: (req, env) => env.DB.getByName(new URL(req.url).pathname).fetch(req) }
    ` },
  }).outputFiles[0].text
  mf = new Miniflare(convertV4MiniflareOptions({
    cf: false, modules: true, script, compatibilityDate: '2026-03-01', compatibilityFlags: ['nodejs_compat'],
    durableObjects: { DB: { className: 'Library', useSQLite: true, unsafeUniqueKey: 'lib' } },
  }))
  await mf.ready
}, 30000)
afterAll(async () => { await mf?.dispose() })

const draft = { title: 'Sky runner', description: 'Run', config: baseConfig, art: 1, prompt: 'for creator only' }
const account = '/api/player/profile'
const favorites = '/api/player/favorite'
const home = '/api/player/dashboard'
const settings = { displayName: 'Night Runner', bio: 'I love\narcade games.', avatar: 2 }

function fixture() {
  let now = 1000
  const url = 'https://local.invalid/' + crypto.randomUUID()
  const send = (user: string | null, path: string, body?: object) =>
    mf.dispatchFetch(url, { method: 'POST', body: JSON.stringify({ user, path, body, now: now++ }) })
  const runner = (path: string, body?: object) => send('runner', path, body)
  const dashboard = async (user = 'runner') => {
    const result = await send(user, home)
    expect(result.status).toBe(200)
    return await result.json() as Dashboard
  }
  const game = async (path = '', body: object = { draft }) => {
    const result = await send('creator', '/api/games' + path, body)
    expect(result.status).toBe(200)
    return ((await result.json()) as { game: Project }).game
  }
  const publish = async (id: string, visibility = 'public', version = 1, rotate = false) => {
    const gameState = await game('/' + id + '/publish', { version, visibility, rotate })
    return gameState.live!.path.slice(6)
  }
  return { send, runner, dashboard, game, publish }
}

test('a private dashboard accepts only profile fields and keeps the selected avatar separate per player', async () => {
  const { send, dashboard, runner } = fixture()
  expect((await send(null, home)).status).toBe(401)
  expect((await send(null, account, settings)).status).toBe(401)
  expect((await runner(home, {})).status).toBe(405)
  const initial = await dashboard()
  expect(initial).toMatchObject({
    profile: { displayName: 'runner', bio: '', avatar: 0 }, player: { username: 'runner', creator: false },
    library: [], showcase: [], stats: { favorites: 0, saved: 0, paused: 0, created: 0, plays: 0 },
  })
  const other = await dashboard('creator')
  expect(other.player.creator).toBe(true)
  expect((await runner(account, { ...settings, playerId: other.player.id })).status).toBe(403)
  for (const bad of [
    { displayName: ' ' }, { displayName: 'name\nname' }, { displayName: 'A'.repeat(41) },
    { displayName: '<name>' }, { bio: 'x'.repeat(161) }, { bio: '\u202efoo' }, { avatar: -1 },
    { avatar: 6 }, { avatar: 0.5 }, { avatar: 'fox' },
  ]) expect((await runner(account, { ...settings, ...bad })).status).toBe(400)
  const changed = await runner(account, { ...settings, playerId: initial.player.id, username: 'creator', creator: true })
  expect(await changed.json()).toEqual({ profile: settings })
  const current = await dashboard()
  expect(current.profile).toEqual(settings)
  expect(current.player).toEqual(initial.player)
  expect(await dashboard('creator')).toEqual(other)
  expect(JSON.stringify(current)).not.toMatch(/email|verifier|private@example|never show this/)
})

test('favorites are idempotent, can be removed and do not follow a reused account name', async () => {
  const { dashboard, runner } = fixture()
  const item = { slug: 'moonlit-run', favorite: true }
  const before = await dashboard()
  expect((await runner(favorites, { ...item, playerId: 'other' })).status).toBe(403)
  expect((await runner(favorites, { ...item, slug: '/play/moonlit-run' })).status).toBe(400)
  expect((await runner(favorites, { ...item, favorite: 1 })).status).toBe(400)
  expect((await runner(favorites, { ...item, slug: 'missing' })).status).toBe(404)
  for (let i = 0; i < 2; i++) expect(await (await runner(favorites, item)).json()).toEqual({ favorite: true })
  const selected = await dashboard()
  expect(selected.stats.favorites).toBe(1)
  expect(selected.library).toMatchObject([{ ...item, creator: 'jotcade', lastPlayed: null, save: null }])
  const { slug } = selected.library[0]
  expect(await (await runner('status', { slug })).json()).toMatchObject({ favorite: true })
  await runner(favorites, { ...item, favorite: false })
  expect(await (await runner('status', { slug })).json()).toMatchObject({ favorite: false })
  expect(await dashboard()).toEqual(before)
  await runner(account, settings)
  await runner(favorites, item)
  await runner('delete', {})
  const replacement = await dashboard()
  expect(replacement.player.id).not.toBe(before.player.id)
  expect(replacement.library).toEqual([])
  expect(replacement.profile).toEqual(before.profile)
})

test('the creator showcase shows only active public content while the library honors private link replacement', async () => {
  const { send, runner, dashboard, game, publish } = fixture()
  const { id } = await game()
  await game('', { draft: { ...draft, title: 'Hidden project' } })
  const publicSlug = await publish(id)
  await game('/' + id, { version: 1, draft: { ...draft, title: 'Draft only' } })
  await runner(favorites, { slug: publicSlug, favorite: true })
  await send(null, '/api/play/' + publicSlug, { round: crypto.randomUUID() })
  const creator = await dashboard('creator')
  expect(creator.stats).toMatchObject({ created: 2, published: 1, plays: 1 })
  expect(creator.showcase).toMatchObject([{ title: draft.title, slug: publicSlug, plays: 1, release: { number: 1 } }])
  expect(creator.library).toEqual([])
  expect(JSON.stringify(creator)).not.toMatch(/Hidden project|Draft only|prompt|for creator only/)
  expect((await dashboard()).library).toMatchObject([{ title: draft.title, favorite: true }])
  const hidden = await publish(id, 'unlisted', 2)
  expect((await dashboard('creator')).showcase).toEqual([])
  expect((await dashboard()).library).toEqual([])
  expect((await runner(favorites, { slug: publicSlug, favorite: true })).status).toBe(404)
  await runner(favorites, { slug: hidden, favorite: true })
  expect((await dashboard()).library).toMatchObject([{ slug: hidden }])
  const rotated = await publish(id, 'unlisted', 2, true)
  expect((await dashboard()).library).toEqual([])
  expect(JSON.stringify(await dashboard())).not.toContain(rotated)
  expect((await runner(favorites, { slug: hidden, favorite: true })).status).toBe(404)
  await runner(favorites, { slug: rotated, favorite: true })
  await game('/' + id + '/unpublish', { version: 2 })
  expect((await dashboard()).library).toEqual([])
  await publish(id, 'public', 2)
  await runner('block', { id })
  expect((await dashboard()).library).toEqual([])
  expect((await dashboard('creator')).showcase).toEqual([])
  expect((await runner(favorites, { slug: publicSlug, favorite: true })).status).toBe(404)
})

test('recent saved games include compatible summaries without private prompts or replay data', async () => {
  const { runner, dashboard, game, publish } = fixture()
  const { id } = await game()
  const slug = await publish(id)
  expect((await runner('save', { slug: 'coast-dash', legacy: true })).status).toBe(200)
  expect((await runner('save', { slug })).status).toBe(200)
  const first = await dashboard()
  expect(first.library.map(item => item.slug)).toEqual([slug, 'coast-dash'])
  expect(first.stats).toMatchObject({ saved: 2, paused: 2, favorites: 0, won: 0 })
  expect(first.stats.best).toBeGreaterThan(0)
  expect(first.library[0]).toMatchObject({ save: { number: 1, status: 'paused' }, favorite: false, incompatible: false })
  expect(JSON.stringify(first)).not.toMatch(/checkpoint|tape|prompt|for creator only|round|revision/)
  await runner(favorites, { slug, favorite: true })
  await runner(favorites, { slug, favorite: false })
  expect((await dashboard()).library).toEqual(first.library)
  await game('/' + id, { version: 1, draft: { ...draft, config: { ...draft.config, jumpCount: 2 } } })
  await publish(id, 'public', 2)
  const changed = await dashboard()
  expect(changed.library[0]).toMatchObject({ slug, release: { number: 2 }, incompatible: true, save: null })
  expect(changed.stats.paused).toBe(1)
  await game('/' + id + '/rollback', { version: 2, number: 1, expectedRelease: 2 })
  expect((await dashboard()).library[0]).toMatchObject({
    slug, release: { number: 3 }, incompatible: false, save: first.library[0].save,
  })
})

test('a legacy save alone never reveals an unlisted URL, and deleted games disappear from other libraries', async () => {
  const { send, runner, dashboard, game, publish } = fixture()
  const hidden = await publish((await game()).id, 'unlisted')
  const current = await publish((await game()).id, 'unlisted')
  const listed = await publish((await game()).id)
  for (const slug of [hidden, listed]) expect((await runner('save', { slug, legacy: true })).status).toBe(200)
  expect((await runner('save', { slug: current })).status).toBe(200)
  const before = await dashboard()
  expect(before.library.map(item => item.slug)).toEqual([current, listed])
  expect(JSON.stringify(before)).not.toContain(hidden)
  await send('creator', 'delete', {})
  expect((await dashboard()).library).toEqual([])
})
