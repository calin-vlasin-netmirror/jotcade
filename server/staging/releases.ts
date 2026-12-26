import { createHash } from 'node:crypto'
import type { SqlStorage } from '@cloudflare/workers-types'
import { compatibilitySource, gameEngine, schemaVersion } from '../../src/catalog'
import type { Release, Revision } from '../../src/projects'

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
