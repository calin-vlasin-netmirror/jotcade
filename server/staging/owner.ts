import {createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual} from 'node:crypto'
import { Secret, TOTP } from 'otpauth'
import type { SqlStorage } from '@cloudflare/workers-types'
import {audit,dashboard} from './admin'
import {prepareRefund} from './connectRefunds'
import type {Mail} from './email'

export type AdminEnv = {ADMIN_BOOTSTRAP?:string; ADMIN_MFA_KEY?:string}
type Owner = { username:string; sealed:string; counter:number }
export function initOwner(db:SqlStorage) {
  db.exec(`CREATE TABLE IF NOT EXISTS owner_account (
    id INTEGER PRIMARY KEY CHECK(id=1), username TEXT UNIQUE NOT NULL REFERENCES accounts(username),
    sealed TEXT NOT NULL, counter INTEGER NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS owner_setup (
    session TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE, sealed TEXT NOT NULL, expires INTEGER NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS owner_grants (
    session TEXT PRIMARY KEY REFERENCES sessions(token) ON DELETE CASCADE, expires INTEGER NOT NULL)`)
}
export const isOwner = (db:SqlStorage,username:string) =>
  db.exec('SELECT 1 FROM owner_account WHERE username=?',username).toArray().length>0
// Unlocking replaces the owner's session. A reply requested just before still
// belongs to them, as long as they are signed in somewhere. A logout discards it.
export const unlockedOwner = (db:SqlStorage,request:string,now:number) =>
  db.exec<{username:string}>(`SELECT o.username FROM owner_account o JOIN ai_usage a ON a.username=o.username
    WHERE a.id=? AND a.finished IS NULL AND EXISTS(SELECT 1 FROM sessions s WHERE s.username=o.username AND s.expires>?
      AND s.token NOT IN (SELECT token FROM player_sessions))`,request,now).toArray()[0]?.username ?? null

function seal(secret:string,key:Buffer,user:string) {
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key,iv)
  cipher.setAAD(Buffer.from(user))
  const data=Buffer.concat([cipher.update(secret,'utf8'),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64')
}
function open(value:string,key:Buffer,user:string) {
  const data=Buffer.from(value,'base64')
  const decipher=createDecipheriv('aes-256-gcm',key,data.subarray(0,12))
  decipher.setAuthTag(data.subarray(12,28))
  decipher.setAAD(Buffer.from(user))
  return Buffer.concat([decipher.update(data.subarray(28)),decipher.final()]).toString('utf8')
}
export function invitation(env:AdminEnv,input:unknown,now:number) {
  if(!env.ADMIN_BOOTSTRAP||typeof input!=='string'||!/^[\w-]{32}$/.test(input))return false
  try {
    const {digest,expiresAt}=JSON.parse(env.ADMIN_BOOTSTRAP)
    if(!Number.isSafeInteger(expiresAt)||expiresAt<=now||!/^[a-f0-9]{64}$/.test(digest))return false
    return timingSafeEqual(createHash('sha256').update(input).digest(),Buffer.from(digest,'hex'))
  } catch { return false }
}

export function ownerAccess(db:SqlStorage, env:AdminEnv, path:string, method:string, body:Record<string,unknown>,
  username:string|null, session:string, now:number, limited:()=>boolean,
  validPassword:(password:unknown)=>boolean, renew:()=>{response:Response;hash:string},queue?:(mail:Mail)=>void) {
  const deny=(status=403,error='Verify your administrator identity.')=>Response.json({error},{status})
  const owner=db.exec<Owner>('SELECT username,sealed,counter FROM owner_account WHERE id=1').toArray()[0]
  const same=!!username && owner?.username===username
  const grant=same && db.exec('SELECT 1 FROM owner_grants WHERE session=? AND expires>?',session,now).toArray().length>0
  if(path==='/api/admin/session'&&method==='GET'){
    const step=!username?'login':!owner?'activate':!same?'denied':grant?'ready':'verify'
    return Response.json({step,username})
  }
  if(!username)return deny(401)
  if(path==='/api/admin/lock'&&method==='POST'){
    db.exec('DELETE FROM owner_grants WHERE session=?',session)
    db.exec('DELETE FROM owner_setup WHERE session=?',session)
    return Response.json({ok:true})
  }
  if(path==='/api/admin/refund'){
    if(!grant||method!=='POST')return deny()
    return prepareRefund(db,username,body,now,true)
  }
  if(path==='/api/admin'){
    if(!grant)return deny()
    return dashboard(db,username,now,method==='POST'?body:undefined,queue)
  }
  if(method!=='POST'||(owner&&!same))return deny()
  if(limited())return deny(429,'Too many verification attempts. Please wait five minutes.')
  if(!env.ADMIN_MFA_KEY || !/^[a-f0-9]{64}$/.test(env.ADMIN_MFA_KEY))return deny(503,'Owner setup is not configured.')
  const key=Buffer.from(env.ADMIN_MFA_KEY,'hex')
  if(path==='/api/admin/activate'){
    if(owner||!invitation(env,body.code,now)||!validPassword(body.password))return deny(403,'Invalid or expired activation code or password.')
    const secret=new Secret({size:20}).base32
    db.exec('DELETE FROM owner_setup WHERE expires<=?',now)
    db.exec('INSERT OR REPLACE INTO owner_setup VALUES(?,?,?)',session,seal(secret,key,username),now+600000)
    return Response.json({secret})
  }
  if(path!=='/api/admin/verify')return deny()
  if(typeof body.token!=='string'||!/^\d{6}$/.test(body.token))return deny(400,'Enter the six digits from your authenticator.')
  const pending=db.exec<{sealed:string}>('SELECT sealed FROM owner_setup WHERE session=? AND expires>?',session,now).toArray()[0]
  if(owner ? !validPassword(body.password) : !pending)return deny(403,'Check your password or restart setup.')
  const encrypted=owner?.sealed ?? pending.sealed
  const otp=new TOTP({secret:open(encrypted,key,username),period:30,digits:6,algorithm:'SHA1'})
  const delta=otp.validate({token:body.token,timestamp:now,window:1})
  if(delta===null)return deny(403,'Invalid authenticator code. Try the next code.')
  const counter=Math.floor(now/30000)+delta
  if(owner && counter<=owner.counter)return deny(409,'Code already used. Wait for the next code.')
  if(!owner){
    db.exec('INSERT INTO owner_account VALUES(1,?,?,?)',username,encrypted,counter)
    db.exec('DELETE FROM owner_setup')
    audit(db,now,username,'Activate owner',username,'Owner invitation and authenticator verified','Creator','Owner')
  }else{
    db.exec('UPDATE owner_account SET counter=? WHERE id=1',counter)
    audit(db,now,username,'Unlock admin',username,'Password and authenticator verified','Locked','Verified')
  }
  const rotated=renew()
  db.exec('DELETE FROM owner_grants WHERE expires<=?',now)
  db.exec('INSERT INTO owner_grants VALUES(?,?)',rotated.hash,now+15*60000)
  return rotated.response
}
