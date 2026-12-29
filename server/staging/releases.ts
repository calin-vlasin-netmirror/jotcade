import { createHash } from 'node:crypto'
import type { SqlStorage } from '@cloudflare/workers-types'
import { compatibilitySource, gameEngine, schemaVersion, worldGame } from '../../src/catalog'
import type { Release, Revision } from '../../src/projects'
import type { Finding, ReleaseReview, ReviewRequest } from '../../src/releaseReview'

type Publication = {
  project: string
  snapshot: Revision
  published: number
  visibility: Release['visibility']
  changelog: string
  restoredFrom?: number
}

export function initReleases(db: SqlStorage) {
  db.exec(`CREATE TABLE IF NOT EXISTS game_identities (
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    game_id TEXT UNIQUE NOT NULL
  )`)
  // Published snapshots reference immutable revisions. The foreign key protects
  // them from draft cleanup, even after withdrawal or a newer publication.
  db.exec(`CREATE TABLE IF NOT EXISTS game_releases (
    project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number INTEGER NOT NULL, version INTEGER NOT NULL, published INTEGER NOT NULL,
    visibility TEXT NOT NULL, changelog TEXT NOT NULL, restored_from INTEGER,
    compatibility TEXT NOT NULL, engine INTEGER NOT NULL, schema_version INTEGER NOT NULL,
    gameplay_changed INTEGER NOT NULL, PRIMARY KEY (project, number),
    FOREIGN KEY (project, version) REFERENCES revisions(project, version)
  )`)
  db.exec('CREATE INDEX IF NOT EXISTS released_revision ON game_releases(project, version)')
  // One open request per game. With live=1 the link already works and only the
  // place in Explore waits. With live=0 this version is not published yet.
  db.exec(`CREATE TABLE IF NOT EXISTS release_requests (
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    version INTEGER NOT NULL, visibility TEXT NOT NULL, changelog TEXT NOT NULL, live INTEGER NOT NULL,
    hash TEXT NOT NULL, findings TEXT NOT NULL, created INTEGER NOT NULL, declined TEXT
  )`)
  // A person said no to these versions. Editing the game makes a new one.
  db.exec(`CREATE TABLE IF NOT EXISTS declined_versions(project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    version INTEGER NOT NULL, visibility TEXT NOT NULL, PRIMARY KEY(project,version))`)
  // The link shared before the approval keeps opening the game afterwards.
  db.exec('CREATE TABLE IF NOT EXISTS moved_links(old TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE)')

  // Upgrade existing staging publications in place, including temporarily blocked
  // games. Old databases only recorded the live revision, never earlier releases.
  const existing = db.exec<{
    project: string; published: number; visibility: Release['visibility']; contents: string
  }>(`SELECT p.id AS project, p.published, p.visibility, r.contents FROM projects p
    JOIN revisions r ON r.project=p.id AND r.version=p.live_version
    WHERE NOT EXISTS (SELECT 1 FROM game_releases g WHERE g.project=p.id)`).toArray()
  for (const row of existing) {
    recordRelease(db, {
      project: row.project, snapshot: JSON.parse(row.contents), published: row.published,
      visibility: row.visibility, changelog: '',
    })
  }
}

// Rollbacks append a release, so the latest release number is always the live
// one when projects.live_version is set. No game identity ever grants access.
export const liveCondition = `g.project=p.id AND g.version=p.live_version AND
  g.number=(SELECT MAX(number) FROM game_releases WHERE project=p.id)`

export function recordRelease(db: SqlStorage, publication: Publication) {
  const { project, snapshot, published, visibility, changelog, restoredFrom } = publication
  const previous = db.exec<{ number: number; compatibility: string }>(
    'SELECT number,compatibility FROM game_releases WHERE project=? ORDER BY number DESC LIMIT 1', project,
  ).toArray()[0]
  const key = createHash('sha256').update(compatibilitySource(snapshot.config)).digest('hex')
  if (!previous) {
    db.exec('INSERT INTO game_identities(project,game_id) VALUES(?,?) ON CONFLICT(project) DO NOTHING',
      project, crypto.randomUUID())
  }
  db.exec(`INSERT INTO game_releases(project,number,version,published,visibility,changelog,
    restored_from,compatibility,engine,schema_version,gameplay_changed) VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    project, (previous?.number ?? 0) + 1, snapshot.version, published, visibility, changelog,
    restoredFrom ?? null, key, gameEngine(snapshot.config), schemaVersion, Number(!!previous && previous.compatibility !== key))
}

export function slugFromTitle(title: string) {
  const name = title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-')
    .slice(0, 47).replace(/^-+|-+$/g, '')
  return (name || 'runner') + '-' + crypto.randomUUID().replaceAll('-', '').slice(0, 16)
}

type Address = { slug: string; publicSlug: string | null; moved: boolean }
/** The address this game gets. Nothing is written yet. */
export function nextAddress(db: SqlStorage, project: string, title: string, visibility: Release['visibility'], rotate = false): Address {
  const row = db.exec<{ slug: string | null; public_slug: string | null; visibility: string | null }>(
    'SELECT slug,public_slug,visibility FROM projects WHERE id=?', project).one()
  const publicSlug = row.public_slug ?? (visibility === 'public' ? slugFromTitle(title) : null)
  const slug = visibility === 'public' ? publicSlug! : row.visibility === 'unlisted' && !rotate
    ? row.slug! : 'u/' + crypto.randomUUID().replaceAll('-', '')
  return { slug, publicSlug, moved: !!row.slug && slug !== row.slug }
}
/** Call only after the ownership, safety, licence and playability checks. */
export function openRelease(db: SqlStorage, project: string, snapshot: Revision, visibility: Release['visibility'],
  address: Address, changelog: string, now: number, rotate = false) {
  const { live_version } = db.exec<{ live_version: number | null }>('SELECT live_version FROM projects WHERE id=?', project).one()
  if (!rotate && live_version !== snapshot.version) {
    recordRelease(db, { project, snapshot, published: now, visibility, changelog: changelog.trim() })
    db.exec('UPDATE projects SET live_version=?, published=? WHERE id=?', snapshot.version, now, project)
  }
  db.exec('UPDATE projects SET visibility=?, slug=?, public_slug=? WHERE id=?', visibility, address.slug, address.publicSlug, project)
}

type RequestRow = { project: string; version: number; visibility: Release['visibility']; changelog: string; live: number
  hash: string; findings: string; created: number; declined: string | null }
export const releaseRequest = (db: SqlStorage, project: string) =>
  db.exec<RequestRow>('SELECT * FROM release_requests WHERE project=?', project).toArray()[0]
export function askForReview(db: SqlStorage, project: string, request: {
  version: number; visibility: Release['visibility']; changelog: string; live: boolean; hash: string; findings: Finding[]
}, now: number) {
  // Asking again for the same version keeps its place in the queue.
  const before = releaseRequest(db, project)
  db.exec('INSERT OR REPLACE INTO release_requests VALUES(?,?,?,?,?,?,?,?,NULL)', project, request.version, request.visibility,
    request.changelog.trim(), Number(request.live), request.hash, JSON.stringify(request.findings),
    before && before.version === request.version && before.declined === null ? before.created : now)
}
export const wasDeclined = (db: SqlStorage, project: string, version: number, visibility: Release['visibility']) =>
  db.exec("SELECT 1 FROM declined_versions WHERE project=? AND version=? AND visibility IN ('any',?)", project, version, visibility).toArray().length > 0
export function dropRequest(db: SqlStorage, project: string) { db.exec('DELETE FROM release_requests WHERE project=?', project) }
export function creatorReview(db: SqlStorage, project: string): ReleaseReview | undefined {
  const row = releaseRequest(db, project)
  if (!row) return
  return { state: row.declined !== null ? 'declined' : row.live ? 'listing' : 'held', version: row.version, visibility: row.visibility,
    topics: (JSON.parse(row.findings) as Finding[]).map(f => f.topic), ...(row.declined ? { reason: row.declined } : {}) }
}

const waiting = `FROM release_requests q JOIN projects p ON p.id=q.project
  JOIN revisions r ON r.project=q.project AND r.version=q.version
  WHERE q.declined IS NULL AND NOT EXISTS(SELECT 1 FROM project_lifecycle l WHERE l.project=q.project AND l.trashed_at IS NOT NULL)`
/** Noticed games first, then the oldest. */
export function reviewQueue(db: SqlStorage): ReviewRequest[] {
  return db.exec<RequestRow & { title: string; owner: string; slug: string | null }>(`SELECT q.*,p.owner,p.slug,
    json_extract(r.contents,'$.title') title ${waiting} ORDER BY q.live,q.created LIMIT 100`).toArray()
    .map(q => ({ id: q.project, title: q.title, creator: q.owner, path: q.live && q.slug ? '/play/' + q.slug : null, version: q.version,
      visibility: q.visibility, held: !q.live, findings: JSON.parse(q.findings) as Finding[], created: q.created }))
}
/** What the reviewer plays while the version is not live. Without the prompt and the developer notes. */
export function heldGame(db: SqlStorage, project: string) {
  const row = db.exec<{ contents: string; owner: string }>('SELECT r.contents,p.owner ' + waiting + ' AND q.project=?', project).toArray()[0]
  if (!row) return null
  const { title, description, config, art, artwork, kit } = JSON.parse(row.contents) as Revision
  if (worldGame(config) && config.creative) config.creative.memory = ''
  return { title, description, config, art, artwork, kit, creator: row.owner }
}
export type Decision = { title: string; owner: string; hash: string; held: boolean; path: string } | 'gone'
/** Returns what was decided, or that the creator changed something in the meantime. */
export function decideRequest(db: SqlStorage, project: string, version: number, approve: boolean, reason: string, now: number): Decision {
  const row = db.exec<RequestRow & { contents: string; owner: string; live_version: number | null; now_visible: string | null; slug: string | null }>(
    'SELECT q.*,r.contents,p.owner,p.live_version,p.visibility now_visible,p.slug ' + waiting + ' AND q.project=? AND q.version=?', project, version).toArray()[0]
  if (!row || db.exec('SELECT 1 FROM blocked_games WHERE project=?', project).toArray().length) return 'gone'
  const snapshot = JSON.parse(row.contents) as Revision
  const decided = { title: snapshot.title, owner: row.owner, hash: row.hash, held: !row.live, path: '' }
  if (!approve) {
    db.exec('UPDATE release_requests SET declined=? WHERE project=?', reason, project)
    // A game kept out of Explore can still be shared by link. A held version cannot.
    db.exec('INSERT OR REPLACE INTO declined_versions VALUES(?,?,?)', project, version, row.live ? 'public' : 'any')
    return decided
  }
  // The link must still open the version that was reviewed.
  if (row.live && (row.live_version !== version || row.now_visible !== 'unlisted')) return 'gone'
  const address = nextAddress(db, project, snapshot.title, row.visibility)
  openRelease(db, project, snapshot, row.visibility, address, row.changelog, now)
  if (address.moved && row.slug?.startsWith('u/')) db.exec('INSERT OR REPLACE INTO moved_links VALUES(?,?)', row.slug, project)
  dropRequest(db, project)
  const { slug } = db.exec<{ slug: string }>('SELECT slug FROM projects WHERE id=?', project).one()
  return { ...decided, path: '/play/' + slug }
}

// Owner only. The snapshot contains the creator's private prompt.
export function releaseHistory(db: SqlStorage, project: string, number?: number): Release[] {
  const rows = db.exec<{
    game_id: string; number: number; version: number; published: number; visibility: Release['visibility']
    changelog: string; restored_from: number | null; compatibility: string; engine: number
    schema_version: number; gameplay_changed: number; contents: string; plays: number
  }>(`SELECT i.game_id, g.*, r.contents,
    (SELECT count(*) FROM play_starts s WHERE s.project=g.project AND s.release_number=g.number) AS plays
    FROM game_releases g
    JOIN revisions r ON r.project=g.project AND r.version=g.version
    JOIN game_identities i ON i.project=g.project WHERE g.project=?
    ${number === undefined ? '' : 'AND g.number=?'} ORDER BY g.number DESC`,
    project, ...(number === undefined ? [] : [number]))
  return rows.toArray().map(row => ({
    gameId: row.game_id, number: row.number, version: row.version, published: row.published, plays: row.plays,
    visibility: row.visibility, changelog: row.changelog, restoredFrom: row.restored_from,
    gameplayChanged: Boolean(row.gameplay_changed), compatibility: row.compatibility,
    engine: row.engine, schema: row.schema_version, snapshot: JSON.parse(row.contents) as Revision,
  }))
}
