import type { SqlStorage } from '@cloudflare/workers-types'
import { createHash } from 'node:crypto'
import { builtins } from '../../src/catalog'
import { validRound } from '../../src/progress'
import {issueTopics,type GameIssueReport} from '../../src/reviewTypes'
import { liveCondition } from './releases'
import { publicReviewGame } from './reviews'

export function initGameIssues(db: SqlStorage) {
  db.exec(`CREATE TABLE IF NOT EXISTS game_issues(
    id TEXT PRIMARY KEY, request TEXT UNIQUE NOT NULL,
    game TEXT NOT NULL, published_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    slug TEXT NOT NULL, title TEXT NOT NULL,
    reporter TEXT REFERENCES accounts(username) ON DELETE SET NULL,
    text TEXT NOT NULL, created INTEGER NOT NULL, resolved INTEGER)`)
  db.exec('CREATE INDEX IF NOT EXISTS open_issues ON game_issues(resolved,created DESC)')
  db.exec('CREATE INDEX IF NOT EXISTS game_issues_by_project ON game_issues(published_game)')
  // Older reports have no reliable release number. Leave them readable, but
  // never let one of them take action on a newer release of the same project.
  const columns=new Set(db.exec<{name:string}>('PRAGMA table_info(game_issues)').toArray().map(c=>c.name))
  if(!columns.has('topic'))db.exec("ALTER TABLE game_issues ADD COLUMN topic TEXT NOT NULL DEFAULT 'play'")
  if(!columns.has('release'))db.exec('ALTER TABLE game_issues ADD COLUMN release INTEGER')
  if(!columns.has('fingerprint'))db.exec('ALTER TABLE game_issues ADD COLUMN fingerprint TEXT')
  db.exec('CREATE INDEX IF NOT EXISTS issue_fingerprint ON game_issues(game,release,topic,fingerprint) WHERE resolved IS NULL')
}

// Broken games can be reported before a round starts. These private reports
// have no foreign key to any review and cannot affect ratings or eligibility.
export function submitIssue(db: SqlStorage, username: string|null, slug: string,
  body: Record<string,unknown>, now: number) {
  const game = publicReviewGame(db,slug)
  if (!game) return Response.json({error:'Game not found.'},{status:404})
  if(body.release!==undefined&&body.release!==game.number)
    return Response.json({error:'A newer release is available. Reload the game before reporting it.'},{status:409})
  const {text,requestId} = body
  const topic=body.topic===undefined?'play':body.topic
  if(typeof topic!=='string'||!Object.hasOwn(issueTopics,topic))
    return Response.json({error:'Select an issue type.'},{status:400})
  if (!validRound(requestId) || typeof text!=='string' || !text.trim() || text.length>500 ||
      /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(text.replace(/[\n\r\t]/g,''))) {
    return Response.json({error:'Describe the issue in 1–500 characters.'},{status:400})
  }
  // Retry IDs alone do not catch the same report sent from another tab. Keep
  // one identical open message per reporter, topic and release. Guests do not
  // need browser identifiers. Their identical messages form a single report.
  const fingerprint=createHash('sha256').update(text.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ')).digest('hex')
  if(db.exec(`SELECT 1 FROM game_issues WHERE game=? AND release=? AND topic=? AND fingerprint=?
    AND reporter IS ? AND resolved IS NULL LIMIT 1`,game.gameId,game.number,topic,fingerprint,username).toArray().length)
    return Response.json({ok:true})
  const preset = builtins.find(item=>item.slug===slug)
  const title = preset?.title ?? db.exec<{title:string}>(`SELECT json_extract(r.contents,'$.title') title
    FROM projects p JOIN game_releases g ON ${liveCondition}
    JOIN revisions r ON p.id=r.project AND p.live_version=r.version WHERE p.slug=?`,slug).one().title
  db.exec(`INSERT INTO game_issues(id,request,game,published_game,slug,title,reporter,text,created,topic,release,fingerprint)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(request) DO NOTHING`,crypto.randomUUID(),requestId,game.gameId,
    preset?null:game.gameId,slug,title,username,text.trim(),now,topic,game.number,fingerprint)
  return Response.json({ok:true})
}

export function getIssues(db: SqlStorage): GameIssueReport[] {
  return db.exec<Omit<GameIssueReport,'current'|'paused'>&{current:number;paused:number}>(`
    SELECT q.id,q.game AS gameId,q.slug,q.title,q.reporter,q.text,q.created,q.topic,q.release,
      (g.number=q.release AND p.visibility='public' AND p.slug=q.slug AND b.project IS NULL) AS current,
      (h.id IS NOT NULL) AS paused FROM game_issues q
    LEFT JOIN game_identities i ON i.game_id=q.published_game LEFT JOIN projects p ON p.id=i.project
    LEFT JOIN game_releases g ON ${liveCondition} LEFT JOIN blocked_games b ON b.project=p.id
    LEFT JOIN game_trade_holds h ON h.project=p.id
    WHERE q.resolved IS NULL ORDER BY CASE q.topic WHEN 'safety' THEN 0 WHEN 'fraud' THEN 1
      WHEN 'rights' THEN 2 ELSE 3 END, q.created ASC LIMIT 100`).toArray()
    .map(q=>({...q,current:!!q.current,paused:!!q.paused}))
}

// The dashboard passes only a private report ID. Resolve the project and
// recheck its public release under the same transaction as the decision.
export function actOnIssue(db:SqlStorage,id:string,decision:'block'|'pauseSales',now:number){
  const report=db.exec<{project:string;owner:string;title:string;release:number}>(`
    SELECT p.id AS project,p.owner,q.title,q.release FROM game_issues q
    JOIN game_identities i ON i.game_id=q.published_game JOIN projects p ON p.id=i.project
    JOIN game_releases g ON ${liveCondition}
    WHERE q.id=? AND q.resolved IS NULL AND q.release=g.number AND p.visibility='public' AND p.slug=q.slug
      AND NOT EXISTS(SELECT 1 FROM blocked_games WHERE project=p.id)`,id).toArray()[0]
  if(!report)return null
  if(decision==='block'){
    db.exec('INSERT INTO blocked_games SELECT id,visibility,live_version FROM projects WHERE id=?',report.project)
    return report.project
  }
  const hold=crypto.randomUUID()
  const row=db.exec(`INSERT OR IGNORE INTO game_trade_holds(id,project,owner,title,release,held)
    VALUES(?,?,?,?,?,?) RETURNING id`,hold,report.project,report.owner,report.title,report.release,now).toArray()
  return row.length?hold:null
}

export function resolveIssue(db: SqlStorage, id:string, now:number) {
  // rowsWritten also counts updates to the open_issues index.
  return db.exec('UPDATE game_issues SET resolved=? WHERE id=? AND resolved IS NULL RETURNING id',now,id).toArray().length===1
}
