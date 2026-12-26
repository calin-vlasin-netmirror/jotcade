import type {SqlStorage} from '@cloudflare/workers-types'
import {initCreatorConnect,validRecipient} from './creatorConnect'

// Once Checkout has been handed to a buyer, elapsed time alone cannot prove
// that it was abandoned. Keep the booking until a signed event settles it.
export function initConnectSessions(db:SqlStorage){
  initCreatorConnect(db)
  db.exec('CREATE TABLE IF NOT EXISTS connect_sessions(token TEXT PRIMARY KEY,session TEXT UNIQUE NOT NULL)')
}
export type ConfirmCheckout=(receipt:{token:string;session:string})=>Promise<Response>
export function confirmCheckout(db:SqlStorage,b:Record<string,unknown>){
  const {token,session}=b
  if(typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token)||typeof session!=='string'||!/^cs_test_[A-Za-z0-9]+$/.test(session))
    return Response.json({error:'Invalid sandbox checkout.'},{status:400})
  db.exec('INSERT OR IGNORE INTO connect_sessions VALUES(?,?)',token,session)
  const found=db.exec('SELECT 1 FROM connect_sessions WHERE token=? AND session=?',token,session).toArray().length
  return found?Response.json({ok:true}):Response.json({error:'Checkout session changed.'},{status:409})
}

// A named sandbox test recipient may be selected by the game owner. An explicit
// operator binding always takes precedence, even when invalid. Never accept
// account identifiers from a request, or silently retarget an existing opt-in.
export function recipient(raw:string|undefined,key:string){
  try{
    const map=JSON.parse(raw||'{}')
    if(!map||Array.isArray(map)||typeof map!=='object')return
    const account=map[key]
    if(validRecipient(account))return account
  }catch{/* missing or malformed configuration disables checkout */}
}
type GameRoute={test?:string;destination?:string;recipient?:'pending'|'manual'|'individual'|'shared'}
export function gameRoute(db:SqlStorage,raw:string|undefined,game:string,owner:string):GameRoute{
  try{
    const map=JSON.parse(raw||'{}')
    if(!map||Array.isArray(map)||typeof map!=='object')return {}
    if(Object.hasOwn(map,game))return {recipient:'manual',destination:recipient(raw,game)}
  }catch{return {}}
  // Once a creator starts onboarding, never send new payments to the
  // shared account. Switching recipients requires a fresh opt-in per game.
  const creator=db.exec<{account:string|null;active:number}>(
    'SELECT account,active FROM creator_connect WHERE owner=?',owner).toArray()[0]
  if(creator&&(!creator.active||!validRecipient(creator.account)))return {recipient:'pending'}
  const test=creator?.account??recipient(raw,'sandboxCreator')
  if(!test)return {}
  const saved=db.exec<{destination:string}>('SELECT destination FROM sandbox_connect_games WHERE game=? AND owner=?',game,owner).toArray()[0]
  return {recipient:creator?'individual':'shared',test,destination:saved?.destination===test?test:undefined}
}
