import type { SqlStorage } from '@cloudflare/workers-types'
import { replayCheckpoint } from '../../src/game/checkpoint'
import { TICK_RATE } from '../../src/game/engine'
import { worldGame } from '../../src/catalog'
import { verifyWorld } from '../../src/game2d/resume'
import { FRAME_RATE } from '../../src/game2d/rules'
import { builtin, validRound } from '../../src/progress'
import { resolveRelease } from './games'
import { savedRun } from './progress'
import { publicReviewGame, reviewPage } from './reviews'
import { submitIssue } from './gameIssues'
import { secretToken, sha } from './providers'

// A round ticket is useless outside the browser in which it was issued. The
// browser cookie is independent of the account cookie, which rotates at login.
const cookie = '__Host-jotcade-play'
const ttl = 30 * 60 * 1000
const fail = (status:number,error:string) => Response.json({error},{status})

export function initReviewRounds(db: SqlStorage) {
  db.exec(`CREATE TABLE IF NOT EXISTS review_rounds(
    ticket TEXT PRIMARY KEY, browser TEXT NOT NULL, game TEXT NOT NULL,
    published_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    release INTEGER NOT NULL, round TEXT NOT NULL,
    username TEXT REFERENCES accounts(username) ON DELETE CASCADE,
    started INTEGER NOT NULL, expires INTEGER NOT NULL, completed INTEGER NOT NULL DEFAULT 0,
    UNIQUE(game,round))`)
  db.exec('CREATE INDEX IF NOT EXISTS round_expiry ON review_rounds(expires)')
  db.exec('CREATE INDEX IF NOT EXISTS guest_review_rounds ON review_rounds(browser,game,release,completed)')
  db.exec('CREATE INDEX IF NOT EXISTS review_round_game ON review_rounds(published_game)')
  db.exec(`CREATE TABLE IF NOT EXISTS review_eligibility(
    username TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    game TEXT NOT NULL, release INTEGER NOT NULL,
    published_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    PRIMARY KEY(username,game))`)
  db.exec('CREATE INDEX IF NOT EXISTS eligible_game ON review_eligibility(published_game)')
}

import {verifiedFinish} from './discovery'
import {otherDay} from '../../src/creative/free/typing'
import {recordFinish} from './insights'
import {opening,finishSample} from './experiments'
import {trackRepeat} from './safety'
type Limit = (bucket:string, max:number, ttl:number, cost?:number) => boolean
/** Characters of recorded controls that one visitor can have checked in a minute.
 *  A replay costs as much as its length, whatever the number of requests. */
export const replayBudget=480000
export function handleReviews(db: SqlStorage, req: Request, username:string|null,
  slug:string, action:string|undefined, body:Record<string,unknown>, now:number, limited:Limit) {
  const post = req.method==='POST'
  if (!post && (action || req.method!=='GET')) return fail(405,'Method not allowed.')
  if (post && username && db.exec('SELECT 1 FROM user_limits WHERE username=? AND suspended=1', username).toArray().length) {
    return fail(403,'This account is suspended.')
  }
  if (post) {
    const bucket = action==='issue' || (!action && body.action==='report') ? 'report' :
      action ? 'round' : 'write'
    const max = bucket==='report' ? 10 : bucket==='round' ? 90 : 30
    if (limited(bucket,max,bucket==='round'?60000:600000)) return fail(429,'Too many requests. Try again later.')
  }
  if (action==='issue') return submitIssue(db,username,slug,body,now)
  const game = publicReviewGame(db,slug)
  if (!game) return fail(404,'Reviews are unavailable for this game.')
  const {gameId,number} = game
  const published = gameId.startsWith('builtin-') ? null : gameId
  const browserKey = req.headers.get('cookie')?.match(/(?:^|;\s*)__Host-jotcade-play=([\w-]{43})(?:;|$)/)?.[1]
  const browser = browserKey ? sha(browserKey) : null
  const guest = () => !!browser && !!db.exec(`SELECT 1 FROM review_rounds WHERE browser=? AND game=?
    AND release=? AND completed=1 AND username IS NULL AND expires>? LIMIT 1`,browser,gameId,number,now).toArray().length
  if (!action) {
    const earned = username ? db.exec<{release:number}>('SELECT release FROM review_eligibility WHERE username=? AND game=?',
      username,gameId).toArray()[0]?.release ?? null : null
    const pending = !post && guest()
    return reviewPage(db,username,slug,post?body:null,now,pending ? number : earned,pending)
  }
  if (body.gameId!==gameId || (action!=='claim' && body.release!==number)) {
    return fail(409,'This game changed. Reload and play the current release.')
  }
  if (username===game.owner) return fail(403,'You can’t rate your own game.')
  const grant = (user:string) => {
    db.exec(`INSERT INTO review_eligibility(username,game,release,published_game) VALUES(?,?,?,?)
      ON CONFLICT(username,game) DO UPDATE SET release=excluded.release`,user,gameId,number,published)
    // Consume all outstanding completed guest rounds for this browser and game together.
    db.exec('DELETE FROM review_rounds WHERE browser=? AND game=? AND completed=1',browser,gameId)
    return Response.json({eligibleRelease:number,guest:false})
  }
  if (action==='claim') {
    if (!username) return fail(401,'Log in to claim this round.')
    if (!guest()) return fail(409,'This guest round is unavailable. Finish a new game to rate it.')
    return grant(username)
  }
  if (!validRound(body.round)) return fail(400,'Invalid round.')
  if (action==='start') {
    if (body.source!==undefined && body.source!=='public') return fail(403,'Only public games can earn ratings.')
    db.exec('DELETE FROM review_rounds WHERE expires<=?',now)
    const ticket = secretToken()
    const key = browserKey ?? secretToken()
    // Creative rounds can now run for the full ticket lifetime. Allow five
    // extra minutes for launch and upload only for these games, never for claims.
    const config=published?resolveRelease(db,slug)?.config:undefined
    const uploadWindow=config&&worldGame(config)&&config.creative?5*60*1000:0
    const inserted = db.exec(`INSERT INTO review_rounds(ticket,browser,game,published_game,release,round,username,started,expires)
      VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(game,round) DO NOTHING`,
      sha(ticket),sha(key),gameId,published,number,body.round,username,now,now+ttl+uploadWindow)
    if (!inserted.rowsWritten) return fail(409,'This round already started.')
    const hint=opening(db,gameId,number,sha(ticket),username,key,body,now)
    return Response.json({ticket,...(hint?{hint:true}:{})},{headers:{
      'Set-Cookie':cookie+'='+key+'; Path=/; Max-Age=3600; Secure; HttpOnly; SameSite=Lax',
    }})
  }
  if (action!=='finish' || !browser || typeof body.ticket!=='string' || !/^[\w-]{43}$/.test(body.ticket)) {
    return fail(403,'A live round is required.')
  }
  const ticket = sha(body.ticket)
  const row = db.exec<{started:number;username:string|null}>(`SELECT started,username FROM review_rounds
    WHERE ticket=? AND browser=? AND game=? AND release=? AND round=? AND expires>? AND completed=0`,
    ticket,browser,gameId,number,body.round,now).toArray()[0]
  if (!row || row.username!==username) return fail(403,'This round is unavailable.')
  // Never trust a submitted result, elapsed time, score, or a guest save. Verify
  // the final move against the published course and allow small network jitter.
  const recorded=(body.checkpoint as {tape?:unknown}|null|undefined)?.tape
  if (typeof recorded==='string' && limited('replay',replayBudget,60000,recorded.length)) return fail(429,'Too many requests. Try again later.')
  const course = builtin(slug) ?? resolveRelease(db,slug)
  // A signed-in player's last verified gate can also cut review verification
  // down to the final stage. Guests and divergent tapes get full verification.
  const player = username && course && worldGame(course.config) && course.config.stages?.[0]?.mapWidth ?
    db.exec<{id:string}>('SELECT id FROM players WHERE username=?',username).toArray()[0] : null
  const slot = player && course ? savedRun(db,player.id,gameId,course.release.compatibility) : null
  const world=course&&worldGame(course.config)?verifyWorld(course.config,body.checkpoint,course.release.compatibility,
    slot?.save?.round===body.round ? slot.previous : undefined):null
  const runner=course&&!worldGame(course.config)?replayCheckpoint(course.config,body.checkpoint):null
  const run=world?.result??runner
  const rate = course && worldGame(course.config) ? FRAME_RATE : TICK_RATE
  if (!run || (run.status!=='won' && run.status!=='lost') || now-row.started+1000 < run.tick*1000/rate) {
    return fail(400,'Finish a full round on this release to rate the game.')
  }
  db.exec('UPDATE review_rounds SET completed=1,expires=? WHERE ticket=?',now+ttl,ticket)
  const creative=course&&worldGame(course.config)?course.config.creative:undefined
  verifiedFinish(db,creative&&otherDay(creative,recorded,now)?null:username,gameId,number,run.score,now)
  recordFinish(db,username,gameId,number,run.status,now)
  if(published)finishSample(db,gameId,number,ticket,run.status==='won',run.tick/rate,world?.result.stage??1,
    runner?{x:runner.x/runner.finishX,y:runner.y/540}:world?.position)
  trackRepeat(db,browser,gameId,number,(body.checkpoint as {tape:string}).tape,now)
  if (username) return grant(username)
  return Response.json({eligibleRelease:number,guest:true})
}
