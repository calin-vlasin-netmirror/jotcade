import { randomBytes } from 'node:crypto'
import {freshSalt} from './heavyWork'
import type {SqlStorage} from '@cloudflare/workers-types'
import {profile} from './progress'
import {admit} from './invites'
import {minimumAge,refuseAge,type AgeEnv} from './ageRule'
import {invitation,type AdminEnv} from './owner'
import {creatorAccess,type OpenAccessEnv} from './openAccess'
import {userLimit} from './admin'
import {available,secretToken,sha,type Mail,type Providers} from './providers'
import {actionMinutes} from './email'

export function initIdentity(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS identities(
    username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL, subject TEXT UNIQUE, has_password INTEGER NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS email_actions(
    digest TEXT PRIMARY KEY,kind TEXT NOT NULL, email TEXT NOT NULL,
    username TEXT REFERENCES accounts(username) ON DELETE CASCADE, expires INTEGER NOT NULL)`)
  db.exec('CREATE INDEX IF NOT EXISTS actions_by_email ON email_actions(email,kind)')
  db.exec('CREATE INDEX IF NOT EXISTS actions_by_user ON email_actions(username,kind)')
  db.exec('CREATE INDEX IF NOT EXISTS actions_by_expiry ON email_actions(expires)')
}
const normal=(value:unknown)=>typeof value==='string'?value.trim().toLowerCase():''
export function emailAddress(value:unknown){
  const v=normal(value)
  if(v.length>254 || v.split('@')[0].length>64 || /\.\.|^\.|\.@/.test(v))return ''
  return /^[a-z0-9_+.'%-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(v)?v:''
}
export const validHandle=(v:string)=>/^[a-z0-9_]{3,24}$/.test(v) && !['admin','support','jotcade','moderator'].includes(v)
const validPassword=(v:unknown):v is string=>typeof v==='string' && v.length>=15 && v.length<=128 && !!v.trim()
type Identity={username:string;email:string;subject:string|null;has_password:number}
const byUser=(db:SqlStorage,name:string)=>db.exec<Identity>('SELECT * FROM identities WHERE username=?',name).toArray()[0]
const byEmail=(db:SqlStorage,email:string)=>db.exec<Identity>('SELECT * FROM identities WHERE email=?',email).toArray()[0]
export function loginName(db:SqlStorage,value:string) {
  // A missing address follows the same verifier path as an unknown username.
  return value.includes('@') ? byEmail(db,emailAddress(value))?.username??'@' : value
}
type Callbacks={
  limited:(key:string,max:number,ttl:number,now:number)=>boolean
  password:(password:unknown)=>boolean
  hash:(password:string,salt:string)=>string
  renew:(handle:string,limited:boolean)=>Response
  queue:(message:Mail)=>void
}
type Action={username:string|null;email:string;kind:'reset'|'signup'|'verify'}
const fail=(error:string,status=400)=>Response.json({error},{status})
const invalid=()=>fail('This link has expired or has already been used. Request another link.',400)
const done=()=>Response.json({ok:true})
export function identityRoute(db:SqlStorage,env:Providers&OpenAccessEnv&AdminEnv&AgeEnv,path:string,method:string,body:Record<string,unknown>,
  username:string|null,ip:string,now:number,cb:Callbacks,cookie:string|null=null){
  const config=available(env)
  const byInvite=creatorAccess(env)==='invite'
  if(path==='/api/auth/options'&&method==='GET')return Response.json({...config,...(byInvite?{invite:true}:{}),...(minimumAge(env)?{age:minimumAge(env)}:{})})
  if(path==='/api/auth/identity'&&method==='GET'){
    if(!username)return fail('Please log in.',401)
    const identity=byUser(db,username)
    const pending=db.exec<{email:string}>(`SELECT email FROM email_actions WHERE kind='verify' AND username=? AND expires>? ORDER BY rowid DESC LIMIT 1`,username,now).toArray()[0]
    return Response.json({verified:!!identity,email:identity?.email??pending?.email??null,
      google:!!identity?.subject,password:!identity||!!identity.has_password,googleEnabled:config.google,emailEnabled:config.email})
  }
  if(method!=='POST')return fail('Method not allowed.',405)
  const hour=3600000
  const limited=(bucket:string,count:number,ttl=hour)=>cb.limited(bucket,count,ttl,now)
  const rate=()=>fail('Too many attempts. Try again later.',429)
  // An account made with Google has no password. Nobody can enter one that gives a random verifier.
  const create=(handle:string,password:string|null,creator=false)=>{
    const salt=freshSalt()
    db.exec('INSERT INTO accounts VALUES (?,?,?)',handle,salt,password===null?randomBytes(32).toString('hex'):cb.hash(password,salt))
    profile(db,handle,creator?'creator':'player')
  }
  const email=emailAddress(body.email)
  if(path==='/internal/google'){
    const {subject,link,creator}=body
    if(!config.google || typeof subject!=='string'||!subject||subject.length>255||!email)return fail('Invalid Google identity.',403)
    const existing=db.exec<Identity>('SELECT * FROM identities WHERE subject=?',subject).toArray()[0]
    if(link===true){
      if(!username || userLimit(db,username).suspended)return fail('Please sign in.',403)
      const current=byUser(db,username)
      if(!current||current.email!==email||existing||current.subject)return fail('Account mismatch.',409)
      db.exec('UPDATE identities SET subject=? WHERE username=?',subject,username)
      return done()
    }
    if(!existing && byEmail(db,email))return fail('Connect Google from your existing profile.',409)
    if(existing && existing.email!==email)return fail('Check your account address.',409)
    const handle=existing?.username??'player_'+randomBytes(7).toString('hex')
    const invited=()=>creator===true?admit(db,env,handle,body.invite,now,invitation(env,body.invite,now)):undefined
    if(!existing){
      if(limited('google-signup:'+ip,12))return rate()
      const tooYoung=refuseAge(env,body.born,body.young===true?'__Host-jotcade-young=1':null,now)
      if(tooYoung)return tooYoung
      const refused=invited()
      if(refused)return refused
      create(handle,null,creator===true)
      db.exec('INSERT INTO identities VALUES(?,?,?,0)',handle,email,subject)
      db.exec('DELETE FROM email_actions WHERE email=?',email)
    }else{
      if(userLimit(db,handle).suspended)return fail('Account suspended.',403)
      const refused=invited()
      if(refused)return refused
      if(creator===true)profile(db,handle,'creator')
    }
    return cb.renew(handle,creator!==true)
  }
  db.exec('DELETE FROM email_actions WHERE expires<=?',now)
  if(['/api/auth/attach','/api/auth/forgot','/api/auth/signup'].includes(path)){
    if(!config.email)return fail('Email delivery is not configured yet.',503)
    if(!email)return fail('Enter a valid email address.')
    const kind=path==='/api/auth/attach'?'verify':path==='/api/auth/signup'?'signup':'reset'
    if(limited('mail:ip:'+ip,20)||limited('mail:address:'+email,5)||limited('mail:total',200))return rate()
    // Asked before the address is used, so a refused person leaves nothing here.
    const tooYoung=kind==='signup'?refuseAge(env,body.born,cookie,now):undefined
    if(tooYoung)return tooYoung
    const known=byEmail(db,email)
    let target:string|null=null
    if(kind==='verify'){
      if(!username)return fail('Sign in to add an email.',401)
      if(limited('mail:attach:'+username,8,900000))return rate()
      if(!cb.password(body.password))return fail('Check your current password.',403)
      if(byUser(db,username) || known)return fail('This address cannot be linked.',409)
      target=username
      db.exec("DELETE FROM email_actions WHERE username=? AND kind='verify'",username)
    }else if(kind==='reset'){
      if(!known || userLimit(db,known.username).suspended)return done()
      target=known.username
    }else if(known)return done()
    const token=secretToken()
    db.exec('INSERT INTO email_actions VALUES(?,?,?,?,?)',sha(token),kind,email,target,now+actionMinutes[kind]*60000)
    cb.queue({kind,to:email,token})
    return done()
  }
  if(!['/api/auth/inspect','/api/auth/reset','/api/auth/verify'].includes(path))return fail('Not found.',404)
  if(limited('mail:consume:'+ip,60,900000))return rate()
  if(typeof body.token!=='string'||!/^[-_a-zA-Z0-9]{43}$/.test(body.token))return invalid()
  const row=db.exec<Action>('SELECT kind,email,username FROM email_actions WHERE digest=? AND expires>?',sha(body.token),now).toArray()[0]
  if(!row)return invalid()
  if(path==='/api/auth/inspect')return Response.json({kind:row.kind})
  if((path==='/api/auth/reset')!==(row.kind==='reset'))return invalid()
  const finish=()=>db.exec('DELETE FROM email_actions WHERE email=?',row.email)
  if(row.kind==='reset'){
    const handle=row.username
    if(!handle || byUser(db,handle)?.email!==row.email || userLimit(db,handle).suspended)return invalid()
    if(!validPassword(body.password))return fail('Use 15–128 characters for your new password.')
    const salt=freshSalt()
    db.exec('UPDATE accounts SET salt=?, verifier=? WHERE username=?',salt,cb.hash(body.password,salt),handle)
    db.exec('UPDATE identities SET has_password=1 WHERE username=?',handle)
    db.exec('DELETE FROM sessions WHERE username=?',handle)
    finish()
    if(config.email)cb.queue({kind:'changed',to:row.email})
    return done()
  }
  if(byEmail(db,row.email))return invalid()
  if(row.kind==='verify'){
    if(!username||row.username!==username)return fail('Log in to the account that requested verification and reopen the link.',403)
    if(byUser(db,username))return invalid()
    db.exec('INSERT INTO identities VALUES(?,?,NULL,1)',username,row.email)
    finish()
    return done()
  }
  const handle=normal(body.username)
  if(!validHandle(handle))return fail('Choose a username with 3–24 letters, digits or underscores.')
  if(!validPassword(body.password))return fail('Use a password of 15–128 characters.')
  if(db.exec('SELECT 1 FROM accounts WHERE username=?',handle).toArray().length)return fail('That username is already taken.',409)
  create(handle,body.password)
  db.exec('INSERT INTO identities VALUES(?,?,NULL,1)',handle,row.email)
  finish()
  return cb.renew(handle,true)
}
