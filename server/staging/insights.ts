import type {SqlStorage} from '@cloudflare/workers-types'

const day=86_400_000

export function initInsights(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS insight_rounds(
    game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    release INTEGER NOT NULL, finishes INTEGER NOT NULL, wins INTEGER NOT NULL,
    PRIMARY KEY(game,release))`)
  // One small record per signed-in player and game. No browser identifiers,
  // play history, scores or timestamps. Guests only increment round totals.
  db.exec(`CREATE TABLE IF NOT EXISTS insight_first_finish(
    game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    player TEXT REFERENCES players(id) ON DELETE CASCADE,
    first_day INTEGER NOT NULL, d1 INTEGER DEFAULT 0, d7 INTEGER DEFAULT 0,
    PRIMARY KEY(game,player))`)
  db.exec('CREATE INDEX IF NOT EXISTS insight_player_cleanup ON insight_first_finish(player)')
}

// Called once inside the same transaction that consumes the verified ticket.
// The review flow has already excluded owners, stale releases and replays.
export function recordFinish(db:SqlStorage,username:string|null,game:string,release:number,status:string,now:number){
  if(game.startsWith('builtin-')||!(status==='won'||status==='lost'))return
  db.exec(`INSERT INTO insight_rounds VALUES(?,?,1,?)
    ON CONFLICT(game,release) DO UPDATE SET finishes=finishes+1,wins=wins+excluded.wins`,
    game,release,Number(status==='won'))
  if(!username)return
  const today=Math.floor(now/day)
  db.exec(`INSERT INTO insight_first_finish(game,player,first_day)
    SELECT ?,id,? FROM players WHERE username=?
    ON CONFLICT(game,player) DO UPDATE SET
      d1=MAX(d1,excluded.first_day=first_day+1), d7=MAX(d7,excluded.first_day=first_day+7)
      WHERE (d1=0 AND excluded.first_day=first_day+1) OR (d7=0 AND excluded.first_day=first_day+7)`,
    game,today,username)
}

type Metrics={players:number;eligible1:number;returned1:number;eligible7:number;returned7:number}
export function creatorInsights(db:SqlStorage,username:string|null,project:unknown,now:number){
  const fail=(status:number,error:string)=>Response.json({error},{status})
  if(!username)return fail(401,'Sign in to view insights.')
  if(typeof project!=='string'||!project||project.length>64)return fail(400,'Choose a game.')
  const row=db.exec<{game:string;starts:number}>(`SELECT i.game_id AS game,p.plays AS starts FROM projects p
    JOIN game_identities i ON i.project=p.id
    WHERE p.id=? AND p.owner=? AND NOT EXISTS(
      SELECT 1 FROM project_lifecycle l WHERE l.project=p.id AND l.trashed_at IS NOT NULL)`,project,username).toArray()[0]
  if(!row)return fail(404,'Game not found.')
  const {game,starts}=row
  const totals=db.exec<{finishes:number;wins:number}>(`SELECT COALESCE(SUM(finishes),0) finishes,
    COALESCE(SUM(wins),0) wins FROM insight_rounds WHERE game=?`,game).one()
  // Only include cohorts whose entire return day has elapsed, in UTC.
  const today=Math.floor(now/day)
  const audience=db.exec<Metrics>(`SELECT COUNT(*) players,
    COUNT(*) FILTER (WHERE first_day<?) eligible1,
    COUNT(*) FILTER (WHERE first_day<? AND d1=1) returned1,
    COUNT(*) FILTER (WHERE first_day<?) eligible7,
    COUNT(*) FILTER (WHERE first_day<? AND d7=1) returned7
    FROM insight_first_finish WHERE game=?`,today-1,today-1,today-7,today-7,game).one()
  const releases=db.exec<{number:number;starts:number;finishes:number;wins:number}>(`SELECT r.number,
    (SELECT COUNT(*) FROM play_starts s WHERE s.project=r.project AND s.release_number=r.number) starts,
    COALESCE(f.finishes,0) finishes,COALESCE(f.wins,0) wins
    FROM game_releases r LEFT JOIN insight_rounds f ON f.game=? AND f.release=r.number
    WHERE r.project=? ORDER BY r.number DESC LIMIT 5`,game,project).toArray()
  return Response.json({starts,...totals,...audience,releases},{headers:{'Cache-Control':'private, no-store'}})
}
