import { createHash } from 'node:crypto'
import type { SqlStorage } from '@cloudflare/workers-types'
import type { AdminReview } from '../../src/admin-types'
import { builtins } from '../../src/catalog'
import { builtin, validRound } from '../../src/progress'
import type { RatingSummary, ReviewEntry, ReviewPage } from '../../src/reviewTypes'
import { liveCondition } from './releases'

// StudioStore runs every handler below in the same transactionSync as its
// session checks. A published_game FK gives user creations the same lifecycle
// as their project without requiring project rows for the built-in catalog.
export function initReviews(db: SqlStorage) {
  db.exec(`CREATE TABLE IF NOT EXISTS game_reviews (
    id TEXT PRIMARY KEY, game TEXT NOT NULL,
    published_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    author TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5), text TEXT NOT NULL,
    release INTEGER NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL,
    revision INTEGER NOT NULL DEFAULT 1, hidden INTEGER NOT NULL DEFAULT 0,
    UNIQUE(game,author)
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS reviews_public ON game_reviews(game,hidden,updated DESC)')
  db.exec('CREATE INDEX IF NOT EXISTS reviews_moderation ON game_reviews(hidden,updated DESC)')
  db.exec('CREATE INDEX IF NOT EXISTS reviews_author ON game_reviews(author)')
  db.exec('CREATE INDEX IF NOT EXISTS reviews_project ON game_reviews(published_game)')
  db.exec(`CREATE TABLE IF NOT EXISTS review_reports (
    review TEXT NOT NULL REFERENCES game_reviews(id) ON DELETE CASCADE,
    reporter TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    reason TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY(review,reporter)
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS reports_by_user ON review_reports(reporter)')
  // Store digests rather than copies of review text. A successful retry must
  // never restore deleted content, re-flag a dismissed report or undo an edit.
  db.exec(`CREATE TABLE IF NOT EXISTS review_receipts (
    actor TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    published_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    request TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(actor,request)
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS receipts_by_game ON review_receipts(published_game)')
}

type Game = { gameId: string; owner: string; number: number }
export function publicReviewGame(db: SqlStorage, slug: string): Game | null {
  const preset = builtin(slug)
  if (preset) return { gameId: preset.release.gameId, owner: 'jotcade', number: preset.release.number }
  return db.exec<Game>(`SELECT i.game_id AS gameId,p.owner,g.number FROM projects p
    JOIN game_identities i ON i.project=p.id JOIN game_releases g ON ${liveCondition}
    WHERE p.slug=? AND p.visibility='public'
    AND NOT EXISTS(SELECT 1 FROM blocked_games b WHERE b.project=p.id)`, slug).toArray()[0] ?? null
}

// Callers only expose this aggregate after resolving a public release. Derive
// it from visible rows so deletes, cascades and moderation are atomic everywhere.
export function summaryFor(db: SqlStorage, gameId: string): RatingSummary {
  return db.exec<RatingSummary>(`SELECT COUNT(*) AS count,ROUND(AVG(stars),1) AS average,
    COUNT(NULLIF(text,'')) AS written FROM game_reviews WHERE game=? AND hidden=0`, gameId).one()
}

const fields = 'r.id,r.author,r.stars,r.text,r.release,r.updated,r.revision'
type StoredEntry = Omit<ReviewEntry, 'reported'>
function page(db: SqlStorage, game: Game, username: string | null, eligibleRelease: number | null, status = 200, guest = false) {
  const own = username ? db.exec<StoredEntry & { hidden: number }>(
    `SELECT ${fields},r.hidden FROM game_reviews r WHERE r.game=? AND r.author=?`, game.gameId, username,
  ).toArray()[0] : undefined
  const rows = db.exec<StoredEntry & { flagged: number }>(`SELECT ${fields},
    EXISTS(SELECT 1 FROM review_reports WHERE review=r.id AND reporter=?) AS flagged
    FROM game_reviews r WHERE r.game=? AND r.hidden=0 AND r.text<>''
    ORDER BY r.updated DESC,r.rowid DESC LIMIT 50`, username, game.gameId).toArray()
  let mine: ReviewEntry | null = null
  if (own) {
    const { hidden, ...entry } = own
    mine = entry
  }
  const response: ReviewPage = {
    gameId: game.gameId, summary: summaryFor(db, game.gameId), username,
    reviews: rows.map(({ flagged, ...review }) => flagged ? { ...review, reported: true } : review),
    owner: username === game.owner, eligibleRelease: username || guest ? eligibleRelease : null, guest,
    mine, hidden: !!own?.hidden,
  }
  return Response.json(response, { status })
}

const fail = (status: number, error: string) => Response.json({ error }, { status })
const stale = () => fail(409, 'This rating changed. Reload before trying again.')
const invalidText = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\uD800-\uDFFF]/u

import {publicRisk} from './safety'
export function reviewPage(db: SqlStorage, username: string | null, slug: string,
  body: Record<string, unknown> | null, now: number, eligibleRelease: number | null, guest = false): Response {
  const game = publicReviewGame(db, slug)
  if (!game) return fail(404, 'Reviews are unavailable for this game.')
  if (!body) return page(db, game, username, eligibleRelease, 200, guest)
  if (!username) return fail(401, 'Sign in to post a rating or report.')
  if (db.exec('SELECT 1 FROM user_limits WHERE username=? AND suspended=1', username).toArray().length) {
    return fail(403, 'This account is suspended.')
  }
  if (body.username !== undefined && body.username !== username) return fail(409, 'Your account changed. Reload and try again.')
  if (body.gameId !== game.gameId) return fail(409, 'This game changed. Reload and try again.')
  const { action, id, revision, text = '', requestId } = body
  const stars = typeof body.stars === 'number' ? body.stars : 0
  const reason = typeof body.reason === 'string' ? body.reason : ''
  if (!validRound(requestId) || (action !== 'save' && action !== 'delete' && action !== 'report')) {
    return fail(400, 'Invalid review request.')
  }
  const create = action === 'save' && id === undefined && revision === undefined
  if (!create && (!validRound(id) || typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1)) {
    return fail(400, 'Choose a review and its current revision.')
  }
  if (action === 'save' && (!Number.isInteger(stars) || stars < 1 || stars > 5)) {
    return fail(400, 'Choose a whole number of stars from 1 to 5.')
  }
  if (typeof text !== 'string' || text.length > 500 || invalidText.test(text)) {
    return fail(400, 'Use up to 500 characters of plain text.')
  }
  const warning=action==='save'&&publicRisk(text)
  if(warning)return fail(422,warning)
  if (action === 'report' && reason !== 'spam' && reason !== 'harassment' && reason !== 'other') {
    return fail(400, 'Choose a report reason.')
  }
  const clean = text.trim().replace(/\r\n?/g, '\n')
  const digest = createHash('sha256').update(JSON.stringify([game.gameId, action, id, revision,
    action === 'save' ? stars : null, action === 'save' ? clean : null, action === 'report' ? reason : null])).digest('hex')
  const request = requestId.toLowerCase()
  const seen = db.exec<{ digest: string }>('SELECT digest FROM review_receipts WHERE actor=? AND request=?', username, request).toArray()[0]
  if (seen) return seen.digest === digest ? page(db, game, username, eligibleRelease) : stale()

  const published = game.gameId.startsWith('builtin-') ? null : game.gameId
  if (action !== 'report' && username === game.owner) return fail(403, 'You can’t rate your own game.')
  const current = db.exec<{ id: string; author: string; revision: number; hidden: number; release: number }>(
    `SELECT id,author,revision,hidden,release FROM game_reviews WHERE game=? AND ${create ? 'author' : 'id'}=?`,
    game.gameId, typeof id === 'string' ? id : username,
  ).toArray()[0]
  if (create && current) return stale()
  if (!create) {
    if (!current) return stale()
    if (action === 'report' && current.author === username) return fail(403, 'You can’t report your own review.')
    if (action !== 'report' && current.author !== username) return fail(403, 'Only the author can change this review.')
    if (current.revision !== revision) return stale()
    if (current.hidden && action !== 'delete') return fail(403, 'This review has been hidden by a moderator.')
  }
  if (action === 'report') {
    db.exec('INSERT OR IGNORE INTO review_reports(review,reporter,reason,created) VALUES(?,?,?,?)',
      current!.id, username, reason, now)
  } else if (action === 'delete') {
    db.exec('DELETE FROM game_reviews WHERE id=?', current!.id)
  } else {
    const release = eligibleRelease ?? current?.release
    if (!release || !Number.isSafeInteger(release) || release < 1 || release > game.number) {
      return fail(403, 'Finish a round on this public game before rating it.')
    }
    if (current) {
      db.exec(`UPDATE game_reviews SET stars=?,text=?,release=?,updated=?,revision=revision+1 WHERE id=?`,
        stars, clean, release, now, current.id)
    } else {
      db.exec(`INSERT INTO game_reviews(id,game,published_game,author,stars,text,release,created,updated)
        VALUES(?,?,?,?,?,?,?,?,?)`, crypto.randomUUID(), game.gameId, published, username, stars, clean, release, now, now)
    }
  }
  db.exec('INSERT INTO review_receipts(actor,published_game,request,digest) VALUES(?,?,?,?)', username, published, request, digest)
  return page(db, game, username, eligibleRelease, create ? 201 : 200)
}

export function getAdminReviews(db: SqlStorage): AdminReview[] {
  const rows = db.exec<StoredEntry & { gameId: string; title: string | null; hidden: number; reports: number; reasons: string | null }>(
    `WITH flags AS (
       SELECT review,COUNT(*) AS reports,GROUP_CONCAT(DISTINCT reason) AS reasons,MAX(created) AS latest
       FROM review_reports GROUP BY review
     ), recent AS (
       SELECT id FROM game_reviews WHERE hidden=0 AND id NOT IN (SELECT review FROM flags) ORDER BY updated DESC,rowid DESC LIMIT 100
     ), queue AS (
       SELECT review AS id FROM flags UNION SELECT id FROM game_reviews WHERE hidden=1 UNION SELECT id FROM recent
     )
     SELECT ${fields},r.game AS gameId,r.hidden,COALESCE(f.reports,0) AS reports,f.reasons,
       json_extract(v.contents,'$.title') AS title
     FROM queue q JOIN game_reviews r ON r.id=q.id
     LEFT JOIN flags f ON f.review=q.id
     LEFT JOIN game_identities i ON i.game_id=r.published_game
     LEFT JOIN game_releases g ON g.project=i.project AND g.number=r.release
     LEFT JOIN revisions v ON v.project=g.project AND v.version=g.version
     ORDER BY f.latest DESC,r.hidden DESC,r.updated DESC,r.rowid DESC`,
  ).toArray()
  return rows.map(row => ({
    ...row, hidden: !!row.hidden, reasons: row.reasons?.split(',') ?? [],
    title: row.title ?? builtins.find(game => 'builtin-' + game.slug === row.gameId)?.title ?? 'Unavailable game',
  }))
}

// Called only by the MFA-protected dashboard after validating the reason.
// Moderation invalidates stale forms without moving comments up in public feeds.
export function moderateReview(db: SqlStorage, id: string, revision: number,
  decision: 'hide' | 'restore' | 'dismiss', _now: number): boolean {
  const item = db.exec<{ hidden: number; flagged: number }>(`SELECT hidden,
    EXISTS(SELECT 1 FROM review_reports WHERE review=game_reviews.id) AS flagged
    FROM game_reviews WHERE id=? AND revision=?`, id, revision).toArray()[0]
  if (!item || (decision === 'dismiss' && !item.flagged) ||
    (decision === 'hide' && item.hidden) || (decision === 'restore' && !item.hidden)) return false
  db.exec('UPDATE game_reviews SET hidden=?,revision=revision+1 WHERE id=?',
    decision === 'dismiss' ? item.hidden : Number(decision === 'hide'), id)
  db.exec('DELETE FROM review_reports WHERE review=?', id)
  return true
}
