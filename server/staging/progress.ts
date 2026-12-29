import type {SqlStorage} from '@cloudflare/workers-types'
import {replayCheckpoint} from '../../src/game/checkpoint'
import {worldGame} from '../../src/catalog'
import type {VerifiedWorld} from '../../src/game2d/resume'
import {checkWorld} from './heavyWork'
import {builtin, describe, validRound, type PlaySave, type PlayerIdentity} from '../../src/progress'
import {resolveRelease} from './games'
import {trialFinish} from './rooms'
import {isFavorite,recordActivity} from './library'

export function initPlayers(db:SqlStorage) {
  db.exec(`CREATE TABLE IF NOT EXISTS players (
    username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
    id TEXT NOT NULL UNIQUE, creator INTEGER NOT NULL)`)
  // Existing Studio sessions retain their privileges. A login from a public
  // play page always issues a player-scoped session, even for the owner.
  db.exec(`CREATE TABLE IF NOT EXISTS player_sessions (
    token TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE)`)
  db.exec(`CREATE TABLE IF NOT EXISTS player_saves (
    player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE, game TEXT NOT NULL,
    published_game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,
    compatibility TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(player,game,compatibility))`)
  db.exec('CREATE INDEX IF NOT EXISTS saved_games ON player_saves(published_game)')
}

export function profile(db:SqlStorage, username:string, role?:'creator'|'player'):PlayerIdentity {
  let row=db.exec<{id:string;creator:number}>('SELECT id,creator FROM players WHERE username=?',username).toArray()[0]
  if(!row){
    row={id:crypto.randomUUID(), creator:role==='player'?0:1}
    db.exec('INSERT INTO players VALUES (?,?,?)',username,row.id,row.creator)
  } else if(role==='creator' && !row.creator){
    db.exec('UPDATE players SET creator=1 WHERE username=?', username)
    row.creator=1
  }
  return {username,id:row.id,creator:!!row.creator}
}

// Avatar is presentation data. The persisted player identity stays stable.
export function playerBadge(db:SqlStorage,player:PlayerIdentity){
  const avatar=db.exec<{avatar:number}>('SELECT avatar FROM player_profiles WHERE player=?',player.id).toArray()[0]?.avatar
  return avatar===undefined ? player : {...player,avatar}
}

// The boundary and the tape are written atomically to the same slot. Legacy
// slots have no boundary. Never expose this private replay state in an API.
export function savedRun(db:SqlStorage, playerId:string, gameId:string, compatibility:string){
  const row=db.exec<{payload:string}>('SELECT payload FROM player_saves WHERE player=? AND game=? AND compatibility=?',
    playerId,gameId,compatibility).toArray()[0]
  if(!row)return {save:null}
  const {boundary,creative,free,...save}=JSON.parse(row.payload) as PlaySave & Pick<VerifiedWorld,'boundary'|'creative'|'free'>
  return {save,previous:boundary||creative||free ? {checkpoint:save.checkpoint,boundary,creative,free} : undefined}
}

function appendMoves(save:PlaySave|null,round:string,delta:unknown,stride:number){
  if(!save || save.status!=='paused' || round!==save.round || !delta || typeof delta!=='object' ||
     Array.isArray(delta) || Object.keys(delta).length!==2)return null
  const {after,moves}=delta as Record<string,unknown>
  if(after!==save.checkpoint.tick || typeof moves!=='string' || !moves.length)return null
  if(moves.length%stride)return null
  return {...save.checkpoint,tick:after+moves.length/stride,tape:save.checkpoint.tape+moves}
}

export function progress(db:SqlStorage, username:string|null, slug:string, body:Record<string,unknown>|null, now:number){
  const fail=(status:number,error:string)=>Response.json({error},{status})
  if(!username)return body ? fail(401,'Log in to save progress.') : Response.json({player:null,save:null,incompatible:false})
  const game=builtin(slug) ?? resolveRelease(db,slug)
  if(!game)return fail(404,'This game is unavailable.')
  const {release,config}=game
  const {gameId,compatibility}=release
  const player=profile(db,username)
  const {save,previous}=savedRun(db,player.id,gameId,compatibility)
  if(!body){
    const incompatible=!save && !!db.exec('SELECT 1 FROM player_saves WHERE player=? AND game=? LIMIT 1',player.id,gameId).toArray().length
    const previousRun=incompatible&&worldGame(config)&&config.creative?
      db.exec<{number:number;revision:number;compatibility:string}>(`SELECT compatibility,
        json_extract(payload,'$.number') number, json_extract(payload,'$.revision') revision
        FROM player_saves WHERE player=? AND game=? AND json_extract(payload,'$.status')='paused'
        ORDER BY json_extract(payload,'$.updated') DESC LIMIT 1`,player.id,gameId).toArray()[0]:undefined
    return Response.json({player:playerBadge(db,player),save,incompatible,previousRun,release,favorite:isFavorite(db,player.id,slug,gameId)})
  }
  if(body.playerId!==player.id)return fail(403,'Your active account changed. Reload before syncing.')
  if(body.gameId!==gameId || body.compatibility!==compatibility)return fail(409,'The game changed. This save is kept on your device.')
  if(!validRound(body.round)||!Number.isSafeInteger(body.revision))return fail(400,'Invalid save.')
  // Compare-and-swap under StudioStore's SQLite transaction. Never choose a
  // device using its wall clock or its claimed score.
  if(body.revision!==(save?.revision??0))return Response.json({conflict:true,save},{status:409})
  let checkpoint=body.checkpoint
  let source:ReturnType<typeof savedRun>|undefined
  if(body.migrate!==undefined){
    if(save||!worldGame(config)||!config.creative||checkpoint!==undefined||body.delta!==undefined||
        typeof body.migrate!=='string'||body.migrate.length!==64||body.migrate===compatibility)return fail(400,'Invalid import.')
    source=savedRun(db,player.id,gameId,body.migrate)
    if(source.save?.status!=='paused'||source.save.revision!==body.sourceRevision||!source.previous)
      return fail(409,'The earlier save changed. Reload and try again.')
    // A source from another ruleset must replay from tick zero. Never supply
    // its snapshot as an accelerator or accept state sent by the client.
    checkpoint={...source.save.checkpoint,config:compatibility}
  }
  if(body.delta!==undefined){
    if(checkpoint!==undefined || !worldGame(config) || !(config.creative||config.stages?.[0]?.mapWidth))return fail(400,'Invalid save.')
    checkpoint=appendMoves(save,body.round,body.delta,config.creative?4:1)
  }
  const verified=worldGame(config) ? checkWorld(config,checkpoint,compatibility,
    save?.round===body.round ? previous : undefined) : null
  const run=worldGame(config)?verified?.result:replayCheckpoint(config,checkpoint)
  if(source){
    const prior=source.previous?.free??source.previous?.creative
    const replay=verified?.free??verified?.creative
    if(!prior||!replay||run?.status!=='running'||run.score!==source.save?.score||JSON.stringify(prior)!==JSON.stringify(replay))
      return fail(409,'This version changes your run. Your earlier save is safe. Start a new game here.')
  }
  if(!run || run.tick===0)return fail(400,'Could not verify this run.')
  if(!save && db.exec<{n:number}>('SELECT COUNT(*) n FROM player_saves WHERE player=?',player.id).one().n>=500){
    return fail(409,'Your cloud storage is full. This save is kept on your device.')
  }
  const packet=describe(run,body.round,checkpoint as PlaySave['checkpoint'],release.number,
    save?.best??0,(save?.revision??0)+1,now)
  db.exec(`INSERT INTO player_saves(player,game,published_game,compatibility,payload) VALUES(?,?,?,?,?)
    ON CONFLICT(player,game,compatibility) DO UPDATE SET payload=excluded.payload`,
    player.id,gameId,builtin(slug)?null:gameId,compatibility,JSON.stringify({...packet,boundary:verified?.boundary,creative:verified?.creative,free:verified?.free}))
  recordActivity(db,player.id,slug,gameId,now)
  if(worldGame(config)&&config.creative)trialFinish(db,player.id,gameId,packet,now)
  if(body.delta!==undefined){
    const {checkpoint:_,...accepted}=packet
    return Response.json({accepted})
  }
  return Response.json({save:packet})
}
