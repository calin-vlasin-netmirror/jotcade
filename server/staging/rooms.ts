import type {SqlStorage} from '@cloudflare/workers-types'
import type {PlaySave} from '../../src/progress'
import {worldGame} from '../../src/catalog'
import {resolveRelease} from './games'

// Asynchronous time trials share a release and verified results. Never accept
// player-provided positions, names, scores or times in the room protocol.
export function initRooms(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS time_trials (
    code TEXT PRIMARY KEY, game TEXT NOT NULL REFERENCES game_identities(game_id) ON DELETE CASCADE,
    release INTEGER NOT NULL, expires INTEGER NOT NULL)`)
  db.exec('CREATE INDEX IF NOT EXISTS trial_expiry ON time_trials(expires)')
  db.exec(`CREATE TABLE IF NOT EXISTS competitors (
    room TEXT NOT NULL REFERENCES time_trials(code) ON DELETE CASCADE,
    player TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    lane INTEGER NOT NULL, previous_round TEXT, best_ticks INTEGER,
    PRIMARY KEY(room,player), UNIQUE(room,lane))`)
  db.exec('CREATE INDEX IF NOT EXISTS competitors_by_player ON competitors(player)')
}
export function trialFinish(db:SqlStorage,player:string,game:string,save:PlaySave,now:number){
  if(save.status!=='won')return
  db.exec(`UPDATE competitors SET best_ticks=? WHERE player=? AND (best_ticks IS NULL OR best_ticks>?)
    AND (previous_round IS NULL OR previous_round!=?) AND room IN
    (SELECT code FROM time_trials WHERE game=? AND release=? AND expires>?)`,
    save.checkpoint.tick,player,save.checkpoint.tick,save.round,game,save.number,now)
}
export function room(db:SqlStorage,player:string,b:Record<string,unknown>,now:number){
  const fail=(error:string,status=400)=>Response.json({error},{status})
  if(typeof b.slug!=='string'||!/^([a-z0-9-]{1,64}|u\/[a-f0-9]{32})$/.test(b.slug)||typeof b.action!=='string'||
    !['create','join','poll','leave'].includes(b.action))return fail('Invalid challenge.')
  const game=resolveRelease(db,b.slug)
  if(!game||!worldGame(game.config)||!game.config.creative||game.release.number!==b.release)
    return fail('The game changed. Reload to start a challenge.',409)
  const {gameId,number,compatibility}=game.release
  db.exec('DELETE FROM time_trials WHERE expires<=?',now)
  const code=b.action==='create'?crypto.randomUUID().slice(0,13).replace('-','').toUpperCase():b.code
  if(typeof code!=='string'||!/^[A-F0-9]{12}$/.test(code))return fail('Enter a 12-character challenge code.')
  if(b.action==='create')db.exec('INSERT INTO time_trials VALUES(?,?,?,?)',code,gameId,number,now+30*60000)
  const session=db.exec<{expires:number}>('SELECT expires FROM time_trials WHERE code=? AND game=? AND release=?',code,gameId,number).toArray()[0]
  if(!session)return fail('Challenge not found for this release. Codes expire after 30 minutes.',404)
  let lane=db.exec<{lane:number}>('SELECT lane FROM competitors WHERE room=? AND player=?',code,player).toArray()[0]?.lane
  if(b.action==='leave'){
    db.exec('DELETE FROM competitors WHERE room=? AND player=?',code,player)
    return Response.json({left:true})
  }
  if(!lane){
    if(b.action==='poll')return fail('Join this challenge first.',403)
    if(db.exec<{n:number}>('SELECT count(*) n FROM competitors WHERE player=?',player).one().n>=8){
      if(b.action==='create')db.exec('DELETE FROM time_trials WHERE code=?',code)
      return fail('Leave an active challenge first.',409)
    }
    const taken=db.exec<{lane:number}>('SELECT lane FROM competitors WHERE room=?',code).toArray()
    lane=[1,2,3,4].find(i=>!taken.some(m=>m.lane===i))??0
    if(!lane)return fail('Challenge full. Start another one.',409)
    const saved=db.exec<{payload:string}>('SELECT payload FROM player_saves WHERE player=? AND game=? AND compatibility=?',player,gameId,compatibility).toArray()[0]
    db.exec('INSERT INTO competitors(room,player,lane,previous_round) VALUES(?,?,?,?)',code,player,lane,saved?(JSON.parse(saved.payload) as PlaySave).round:null)
  }
  const results=db.exec('SELECT lane,best_ticks AS ticks FROM competitors WHERE room=? ORDER BY best_ticks IS NULL,best_ticks,lane',code).toArray()
  return Response.json({code,lane,results,expires:session.expires})
}
