import type {SqlStorage} from '@cloudflare/workers-types'

export const draftWindow = 50

/** Keep the pointer separate from expiring jobs and optional Director notes.
 * Its immutable revision owns the files and retains all referenced artwork. */
export function initVerifiedBuilds(db:SqlStorage) {
  const exists=(name:string)=>db.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",name).toArray().length>0
  // Pending reviews are tied to immutable revisions, not expiring build history.
  // This also runs on installations that already have verified_builds.
  db.exec(`CREATE TABLE IF NOT EXISTS pending_reviews (
    project TEXT NOT NULL, version INTEGER NOT NULL, PRIMARY KEY(project,version),
    FOREIGN KEY(project,version) REFERENCES revisions(project,version) ON DELETE CASCADE
  )`)
  if(exists('verified_builds'))return
  db.exec(`CREATE TABLE verified_builds (
    project TEXT PRIMARY KEY, version INTEGER NOT NULL,
    FOREIGN KEY(project,version) REFERENCES revisions(project,version) ON DELETE CASCADE
  )`)
  // Older deployments wrote design_memory only on a passing cloud commit.
  // A since-pruned revision must never be replaced by an untested newer edit.
  if(exists('design_memory'))db.exec(`INSERT INTO verified_builds(project,version)
    SELECT m.project,m.version FROM design_memory m
    JOIN revisions r ON r.project=m.project AND r.version=m.version
    JOIN projects p ON p.id=m.project AND p.version>=m.version`)
}

/** Call only after authenticating access to the project. */
export function verifiedVersion(db:SqlStorage,project:string):number|undefined {
  return db.exec<{version:number}>(`SELECT version FROM verified_builds v WHERE project=?
    AND NOT EXISTS (SELECT 1 FROM project_lifecycle l WHERE l.project=v.project AND l.trashed_at IS NOT NULL)`,
    project).toArray()[0]?.version
}

export function trimDraftHistory(db:SqlStorage,project:string,current:number) {
  if(current<=draftWindow)return
  db.exec(`DELETE FROM revisions WHERE project=? AND version<=?
    AND NOT EXISTS (SELECT 1 FROM game_releases g WHERE g.project=revisions.project
      AND g.version=revisions.version)
    AND NOT EXISTS (SELECT 1 FROM verified_builds v WHERE v.project=revisions.project
      AND v.version=revisions.version)
    AND NOT EXISTS (SELECT 1 FROM release_requests q WHERE q.project=revisions.project
      AND q.version=revisions.version AND q.declined IS NULL)`,project,current-draftWindow)
}

export function requireReview(db:SqlStorage,project:string,version:number) {
  db.exec('INSERT OR IGNORE INTO pending_reviews(project,version) VALUES(?,?)',project,version)
}

/** The creator played this version and keeps it. That ends the review, but it is not a verified version. */
export function acceptUnverified(db:SqlStorage,project:string,version:number) {
  db.exec('DELETE FROM pending_reviews WHERE project=? AND version=?',project,version)
}

/** Internal only. Run inside the same transaction that commits the tested game. */
export function markVerified(db:SqlStorage,project:string,version:number) {
  const write=db.exec(`INSERT INTO verified_builds(project,version)
    SELECT id,version FROM projects p WHERE id=? AND version=?
      AND NOT EXISTS (SELECT 1 FROM project_lifecycle l WHERE l.project=p.id AND l.trashed_at IS NOT NULL)
    ON CONFLICT(project) DO UPDATE SET version=excluded.version`,project,version)
  if(!write.rowsWritten)throw Error('Cannot verify a stale or unavailable draft.')
  db.exec('DELETE FROM pending_reviews WHERE project=? AND version=?',project,version)
  // A superseded checkpoint outside the window can now be retired, unless released.
  trimDraftHistory(db,project,version)
}
