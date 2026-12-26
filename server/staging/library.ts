import { createHash } from 'node:crypto'
import type { SqlStorage } from '@cloudflare/workers-types'
import { builtins } from '../../src/catalog'
import { avatars, type Dashboard, type LibraryGame, type PlayerProfile } from '../../src/library'
import { builtin, type PlayerIdentity } from '../../src/progress'
import type { Revision } from '../../src/projects'
import { resolveRelease } from './games'
import { profile } from './progress'
import { liveCondition } from './releases'

export function initLibrary(db: SqlStorage) {
  db.exec('CREATE TABLE IF NOT EXISTS player_badges (player TEXT REFERENCES players(id) ON DELETE CASCADE,game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,mask INTEGER NOT NULL CHECK(mask BETWEEN 0 AND 7),PRIMARY KEY(player,game))')
  db.exec(`CREATE TABLE IF NOT EXISTS player_profiles (
    player TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL, bio TEXT NOT NULL, avatar INTEGER NOT NULL
  )`)
  db.exec(`CREATE TABLE IF NOT EXISTS player_library (
    player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    game TEXT NOT NULL, published_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    slug_hash TEXT NOT NULL, favorited INTEGER, played INTEGER, PRIMARY KEY (player,game)
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS library_game ON player_library(published_game)')
}

const slugHash = (slug: string) => createHash('sha256').update(slug).digest('hex')
const error = (status: number, error: string) => Response.json({ error }, { status })

// Called only after successful validation of an actual save. A player may
// continue from another device without storing the unlisted URL in this table.
export function recordActivity(db: SqlStorage, playerId: string, slug: string, gameId: string, now: number) {
  db.exec(`INSERT INTO player_library(player,game,published_game,slug_hash,played) VALUES(?,?,?,?,?)
    ON CONFLICT(player,game) DO UPDATE SET slug_hash=excluded.slug_hash, played=excluded.played`,
    playerId, gameId, builtin(slug) ? null : gameId, slugHash(slug), now)
}

export function isFavorite(db: SqlStorage, playerId: string, slug: string, gameId: string) {
  const item = db.exec<{ slug_hash: string }>(
    'SELECT slug_hash FROM player_library WHERE player=? AND game=? AND favorited IS NOT NULL', playerId, gameId,
  ).toArray()[0]
  return !!item && (!slug.startsWith('u/') || item.slug_hash === slugHash(slug))
}

function favorite(db: SqlStorage, player: string, body: Record<string, unknown>, now: number) {
  const { slug, favorite } = body
  if (typeof slug !== 'string' || !/^(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32})$/.test(slug) ||
      typeof favorite !== 'boolean') return error(400, 'Choose a game and a favorite setting.')
  const preset = builtin(slug)
  const current = preset ?? resolveRelease(db, slug)
  if (!current) return error(404, 'This game is unavailable.')
  const id = current.release.gameId
  if (favorite) {
    const count = db.exec<{ n: number }>(`SELECT count(*) n FROM player_library
      WHERE player=? AND game<>? AND favorited IS NOT NULL`, player, id).one().n
    if (count >= 500) return error(409, 'Remove another favorite to make room for this game.')
    db.exec(`INSERT INTO player_library(player,game,published_game,slug_hash,favorited) VALUES(?,?,?,?,?)
      ON CONFLICT(player,game) DO UPDATE SET slug_hash=excluded.slug_hash,
        favorited=coalesce(player_library.favorited,excluded.favorited)`,
      player, id, preset ? null : id, slugHash(slug), now)
  } else {
    db.exec('UPDATE player_library SET favorited=NULL WHERE player=? AND game=?', player, id)
    db.exec('DELETE FROM player_library WHERE player=? AND game=? AND played IS NULL', player, id)
  }
  return Response.json({ favorite })
}

function updateProfile(db: SqlStorage, player: string, body: Record<string, unknown>) {
  const { displayName, bio, avatar } = body
  const invalid = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/
  if (typeof displayName !== 'string' || !displayName.trim() || displayName.length > 40 || invalid.test(displayName) ||
      typeof bio !== 'string' || bio.length > 160 || invalid.test(bio.replace(/[\r\n]/g, '')) ||
      typeof avatar !== 'number' || !Number.isInteger(avatar) || avatar < 0 || avatar >= avatars.length) {
    return error(400, 'Choose an avatar, a name up to 40 characters and a bio up to 160 characters. Use plain text.')
  }
  const profile: PlayerProfile = { displayName: displayName.trim(), bio: bio.trim(), avatar }
  db.exec(`INSERT INTO player_profiles(player,display_name,bio,avatar) VALUES(?,?,?,?)
    ON CONFLICT(player) DO UPDATE SET display_name=excluded.display_name,bio=excluded.bio,avatar=excluded.avatar`,
    player, profile.displayName, profile.bio, avatar)
  return Response.json({ profile })
}

type Saved = NonNullable<LibraryGame['save']> & { game: string; compatibility: string }
type Entry = { game: string; slug_hash: string; favorited: number | null; played: number | null }
type Card = Omit<LibraryGame, 'save' | 'favorite' | 'lastPlayed' | 'incompatible'>

function dashboard(db: SqlStorage, player: PlayerIdentity): Dashboard {
  const details = db.exec<PlayerProfile>(
    'SELECT display_name AS displayName, bio, avatar FROM player_profiles WHERE player=?', player.id,
  ).toArray()[0] ?? { displayName: player.username, bio: '', avatar: 0 }
  const entries = new Map(db.exec<Entry>(
    'SELECT game,slug_hash,favorited,played FROM player_library WHERE player=?', player.id,
  ).toArray().map(item => [item.game, item]))
  // Include pre-library saves. Select summaries only, never the replay tape or
  // other session data. An incompatible slot stays stored for a later rollback.
  const saves = new Map<string, Saved[]>()
  for (const row of db.exec<Saved>(`SELECT game,compatibility,
    json_extract(payload,'$.status') AS status, json_extract(payload,'$.percent') AS percent,
    json_extract(payload,'$.score') AS score, json_extract(payload,'$.best') AS best,
    json_extract(payload,'$.updated') AS updated, json_extract(payload,'$.number') AS number
    FROM player_saves WHERE player=? ORDER BY updated DESC`, player.id)) {
    const group = saves.get(row.game) ?? []
    group.push(row)
    saves.set(row.game, group)
  }
  const library: LibraryGame[] = []
  const showcase: LibraryGame[] = []
  const activity = (id: string) => {
    const entry = entries.get(id)
    return Math.max(entry?.favorited ?? 0, entry?.played ?? 0, saves.get(id)?.[0].updated ?? 0)
  }
  function append(card: Card, listed = false) {
    const { gameId, compatibility } = card.release
    const entry = entries.get(gameId)
    const slots = saves.get(gameId)
    const saved = slots?.find(s => s.compatibility === compatibility)
    const item: LibraryGame = {
      ...card, favorite: entry?.favorited != null, lastPlayed: entry?.played ?? slots?.[0].updated ?? null,
      incompatible: !!slots && !saved,
      save: saved ? {
        status: saved.status, score: saved.score, percent: saved.percent, best: saved.best,
        updated: saved.updated, number: saved.number,
      } : null,
    }
    if (entry || slots) library.push(item)
    if (listed) showcase.push(item)
  }
  for (const game of builtins) {
    const { release } = builtin(game.slug)!
    if (entries.has(release.gameId) || saves.has(release.gameId)) {
      append({ ...game, release, creator: 'jotcade', plays: 0, published: null })
    }
  }

  // Query only releases referenced by this player or publicly listed by this
  // creator. A known game ID alone never grants access to a replacement link.
  const releases = db.exec<{
    owner: string; slug: string; visibility: 'public' | 'unlisted'; plays: number; published: number
    game_id: string; number: number; engine: number; schema_version: number; compatibility: string; contents: string
  }>(`SELECT p.owner,p.slug,p.visibility,p.plays,p.published,i.game_id,g.number,g.engine,
    g.schema_version,g.compatibility,r.contents FROM projects p
    JOIN game_identities i ON i.project=p.id JOIN game_releases g ON ${liveCondition}
    JOIN revisions r ON r.project=p.id AND r.version=p.live_version
    WHERE p.id IN (
      SELECT id FROM projects WHERE owner=? AND visibility='public'
      UNION SELECT project FROM game_identities WHERE game_id IN (
        SELECT game FROM player_library WHERE player=? UNION SELECT game FROM player_saves WHERE player=?
      )
    ) AND NOT EXISTS (SELECT 1 FROM blocked_games b WHERE b.project=p.id)
    ORDER BY p.published DESC`, player.username, player.id, player.id)
  for (const r of releases) {
    if (r.visibility !== 'public' && entries.get(r.game_id)?.slug_hash !== slugHash(r.slug)) continue
    const { title, description, config, art } = JSON.parse(r.contents) as Revision
    if('creative' in config&&config.creative)config.creative.memory=''
    append({
      title, description, config, art, slug: r.slug, creator: r.owner, plays: r.plays, published: r.published,
      release: {
        gameId: r.game_id, number: r.number, engine: r.engine, schema: r.schema_version, compatibility: r.compatibility,
      },
    }, r.owner === player.username && r.visibility === 'public')
  }
  library.sort((a, b) => activity(b.release.gameId) - activity(a.release.gameId))
  const totals = db.exec<{ created: number; plays: number }>(
    `SELECT count(*) AS created, coalesce(sum(p.plays),0) AS plays FROM projects p
      LEFT JOIN project_lifecycle l ON l.project=p.id WHERE p.owner=? AND l.trashed_at IS NULL`, player.username,
  ).one()
  return {
    player, profile: details, library, showcase,
    stats: {
      ...totals, published: showcase.length, favorites: library.filter(item => item.favorite).length,
      saved: library.filter(item => item.save).length,
      paused: library.filter(item => item.save?.status === 'paused').length,
      won: library.filter(item => item.save?.status === 'won').length,
      best: library.reduce((best, item) => Math.max(best, item.save?.best ?? 0), 0),
    },
  }
}

export function library(db: SqlStorage, username: string | null, path: string, method: string,
  body: Record<string, unknown>, now: number): Response {
  if (!username) return error(401, 'Log in to open your library.')
  const player = profile(db, username)
  if (path === '/api/player/dashboard' && method === 'GET') return Response.json(dashboard(db, player))
  if (method !== 'POST') return error(405, 'Method not allowed.')
  if (body.playerId !== undefined && body.playerId !== player.id) {
    return error(403, 'Your active account changed. Reload and try again.')
  }
  if (path === '/api/player/profile') return updateProfile(db, player.id, body)
  if (path === '/api/player/favorite') return favorite(db, player.id, body, now)
  return error(405, 'Method not allowed.')
}
