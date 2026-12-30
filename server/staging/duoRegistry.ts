import {createHash,randomBytes} from 'node:crypto'
import type {SqlStorage} from '@cloudflare/workers-types'
import type {CreativeProject} from '../../src/creative/types'
import {worldGame} from '../../src/catalog'
import {userLimit} from './admin'
import {resolveRelease} from './games'
import {cupAction,cupSeat,initCups} from './duoCup'
import type {DuoMode} from '../../src/creative/duo/protocol'
import {hasCustomDuo,supportsSharedWorld} from '../../src/creative/duo/custom'

export type DuoAdmission={code:string;peer:string;game:string;version:number;expires:number;project:CreativeProject;mode:'join'|DuoMode;cupPeers?:string[];member?:boolean;persistent?:boolean}
export function initDuo(db:SqlStorage){
  db.exec('CREATE TABLE IF NOT EXISTS duo_rooms(code TEXT PRIMARY KEY, game TEXT NOT NULL REFERENCES game_identities(game_id) ON DELETE CASCADE,version INTEGER NOT NULL,expires INTEGER NOT NULL)')
  db.exec('CREATE INDEX IF NOT EXISTS duo_expiry ON duo_rooms(expires)')
  db.exec(`CREATE TABLE IF NOT EXISTS duo_worlds (
    host TEXT NOT NULL, game TEXT NOT NULL, version INTEGER NOT NULL,
    code TEXT UNIQUE NOT NULL REFERENCES duo_rooms(code) ON DELETE CASCADE,
    PRIMARY KEY(host,game,version))`)
  initCups(db)
}
const error=(error:string,status=400)=>Response.json({error},{status})
export function duoAdmission(db:SqlStorage,username:string|undefined,b:Record<string,unknown>,now:number){
  const {mode,slug,guest}=b
  if(username&&userLimit(db,username).suspended)return error('Account unavailable.',403)
  if((mode!=='join'&&mode!=='coop'&&mode!=='versus'&&mode!=='duel'&&mode!=='cup'&&mode!=='skirmish'&&mode!=='custom'&&mode!=='party'&&mode!=='rivals')||typeof slug!=='string'||!/^(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32})$/.test(slug)
    ||typeof guest!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(guest))return error('Invalid room request.')
  const current=resolveRelease(db,slug)
  if(!current||!worldGame(current.config)||!current.config.creative)return error('Published game unavailable.',404)
  const {gameId:game,number:version}=current.release
  if(version!==b.version)return error('This game changed. Reload the play page.',409)
  const player=username&&db.exec<{id:string}>('SELECT id FROM players WHERE username=?',username).toArray()[0]?.id
  if((mode==='duel'||mode==='cup')&&current.config.creative.format)return error('Choose a Creative FPS for duels.')
  if(mode==='custom'&&!hasCustomDuo(current.config.creative))return error('This release has no custom multiplayer rules.')
  if((mode==='party'||mode==='rivals')&&!current.config.creative.format)return error('Choose a 2D or 3D game for more than two players.')
  if(mode==='cup')return cupAction(db,game,version,player,b,now)
  const peer=createHash('sha256').update(player?'account:'+player:'guest:'+guest).digest('hex')
  // One hosted world per release. Identity, state and expiry are all
  // resolved on the server, even if the browser submits replacements.
  const persistent=b.persistent===true
  db.exec('DELETE FROM duo_rooms WHERE expires<=?',now)
  let saved:string|undefined
  if(persistent){
    if(!player)return error('Sign in to host a shared world. Guests can join by invitation.',401)
    if(mode!==(hasCustomDuo(current.config.creative)?'custom':'coop')||!supportsSharedWorld(current.config.creative))
      return error('Shared worlds require a compatible co-op game.')
    saved=db.exec<{code:string}>('SELECT code FROM duo_worlds WHERE host=? AND game=? AND version=?',peer,game,version).toArray()[0]?.code
    if(!saved&&db.exec('SELECT 1 FROM duo_worlds WHERE host=? LIMIT 1 OFFSET 9',peer).toArray().length)
      return error('You already host ten active worlds. Reopen an existing one.',429)
  }
  const code=mode==='join'?b.code:saved??randomBytes(6).toString('hex').toUpperCase()
  if(typeof code!=='string'||!/^[A-F0-9]{12}$/.test(code))return error('Enter a 12-character code.')
  if(mode!=='join'&&!saved){
    db.exec('INSERT INTO duo_rooms VALUES(?,?,?,?)',code,game,version,now+(persistent?168:2)*3600_000)
    if(persistent)db.exec('INSERT INTO duo_worlds(host,game,version,code) VALUES(?,?,?,?)',peer,game,version,code)
  }
  const row=db.exec<{expires:number}>('SELECT expires FROM duo_rooms WHERE code=? AND game=? AND version=?',code,game,version).toArray()[0]
  if(!row)return error('Room expired or unavailable for this release.',404)
  const cupPeers=mode==='join'?cupSeat(db,code,peer):undefined
  if(cupPeers instanceof Response)return cupPeers
  const admission:DuoAdmission={code,game,version,peer,expires:row.expires,project:current.config.creative,mode,cupPeers,member:!!player,persistent}
  return Response.json(admission)
}
