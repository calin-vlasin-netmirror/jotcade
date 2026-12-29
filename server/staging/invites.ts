import {createHash,randomInt} from 'node:crypto'
import type {SqlStorage} from '@cloudflare/workers-types'
import {creatorAccess,type OpenAccessEnv} from './openAccess'

// A closed pilot: everyone can play, only invited people can create. One code
// makes one account a creator. Only a digest is stored, so a code is shown once.
export type Invite={id:string;note:string;created:number;expires:number;username:string|null;used:number|null}
const letters='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const lifetime=60*86400000
const most=200
const normal=(code:unknown)=>typeof code==='string'?code.toUpperCase().replace(/[^A-Z0-9]/g,''):''
const digest=(code:string)=>createHash('sha256').update('jotcade-invite:'+code).digest('hex')

export function initInvites(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS creator_invites(
    id TEXT PRIMARY KEY, note TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL,
    username TEXT, used INTEGER)`)
}
export const invites=(db:SqlStorage)=>db.exec<Invite>(
  'SELECT substr(id,1,12) id,note,created,expires,username,used FROM creator_invites ORDER BY created DESC,rowid DESC LIMIT '+most).toArray()

export function createInvite(db:SqlStorage,note:string,now:number){
  db.exec('DELETE FROM creator_invites WHERE used IS NULL AND expires<=?',now)
  if(db.exec<{n:number}>('SELECT count(*) n FROM creator_invites WHERE used IS NULL').one().n>=most)return null
  const code=Array.from({length:12},()=>letters[randomInt(letters.length)]).join('')
  db.exec('INSERT INTO creator_invites(id,note,created,expires) VALUES(?,?,?,?)',digest(code),note,now,now+lifetime)
  return code.replace(/(.{4})(?=.)/g,'$1-')
}
export function cancelInvite(db:SqlStorage,id:string){
  return db.exec('DELETE FROM creator_invites WHERE substr(id,1,12)=? AND used IS NULL RETURNING id',id).toArray().length>0
}

const refuse=(error:string)=>Response.json({error,invite:true},{status:403})
/**
 * Called before an account becomes a creator. Returns a refusal, or nothing when
 * it may continue. The first owner has nobody to ask, so the owner's activation
 * code opens the door until there is an owner.
 */
export function admit(db:SqlStorage,env:OpenAccessEnv,username:string,code:unknown,now:number,activation:boolean){
  if(creatorAccess(env)!=='invite')return
  if(db.exec('SELECT 1 FROM players WHERE username=? AND creator=1',username).toArray().length)return
  if(activation&&!db.exec('SELECT 1 FROM owner_account').toArray().length)return
  const entered=normal(code)
  if(!entered)return refuse('Creating games is by invitation for now. Enter your invitation code.')
  if(!db.exec('UPDATE creator_invites SET username=?,used=? WHERE id=? AND used IS NULL AND expires>? RETURNING id',
    username,now,digest(entered),now).toArray().length)return refuse('This invitation code is not valid any more. Ask for a new one.')
}
export const forgetInvited=(db:SqlStorage,username:string)=>{db.exec('UPDATE creator_invites SET username=NULL WHERE username=?',username)}
