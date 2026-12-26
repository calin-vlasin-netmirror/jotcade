import type {SqlStorage} from '@cloudflare/workers-types'
import {connectCountries,type ConnectCountry} from '../../src/connectCountries'
import {catalog,sandboxKey,type SandboxEnv} from './stripeSandbox'
import sandbox from './stripeSandbox.json'

export function initCreatorConnect(db:SqlStorage){
  // Neither email nor handle is a stable identity. A new registration gets
  // a new random binding even when a deleted creator's handle is reused.
  db.exec(`CREATE TABLE IF NOT EXISTS creator_connect(
    owner TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE,
    binding TEXT UNIQUE NOT NULL,country TEXT NOT NULL,account TEXT UNIQUE,
    active INTEGER NOT NULL DEFAULT 0,payouts INTEGER NOT NULL DEFAULT 0,
    checked INTEGER NOT NULL DEFAULT 0,created INTEGER NOT NULL,revision INTEGER NOT NULL DEFAULT 0)`)
}
type Assignment={binding:string;country:ConnectCountry;account:string|null;revision:number}
type RequestState=Partial<Assignment>&{action:'status'|'start'|'refresh'|'dashboard'}
type ConnectEnv=SandboxEnv & {STRIPE_TEST_SECRET?:string}
type StripeAccount={
  object:string;id:string;type:string;country:string;livemode?:boolean;deleted?:boolean
  metadata?:{jotcade_binding?:string};capabilities?:{transfers?:string}
  requirements?:{currently_due?:string[];disabled_reason?:string|null}
  settings?:{payouts?:{schedule?:{interval?:string}}}
  payouts_enabled?:boolean;details_submitted?:boolean
}
const reply=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const error=(message:string,status:number)=>reply({error:message},status)
const stale=()=>error('Your Connect setup changed. Check your account again.',409)
const invalid=()=>error('Invalid creator account request.',400)
const unavailable=()=>error('Stripe Connect is unavailable. Retry with your existing setup.',502)
const validCountry=(v:unknown):v is ConnectCountry=>typeof v==='string'&&connectCountries.some(c=>c===v)
export const validRecipient=(v:unknown):v is string=>typeof v==='string'&&/^acct_[A-Za-z0-9]+$/.test(v)&&v!==sandbox.account
const actions=['status','start','refresh','dashboard']

// Only the Worker sees this response. The public endpoint never accepts a
// Stripe account ID, return URL, bank details or approval flags from a client.
export function creatorConnectAction(db:SqlStorage,username:string,b:Record<string,unknown>,now:number){
  const {action,country}=b
  if(typeof action!=='string'||!actions.includes(action)||Object.keys(b).some(k=>k!=='action'&&k!=='country')||
     country!==undefined&&(action!=='start'||!validCountry(country)))return invalid()
  if(action==='start')db.exec(`INSERT INTO creator_connect(owner,binding,country,created)
    VALUES(?,?,?,?) ON CONFLICT(owner) DO NOTHING`,username,crypto.randomUUID(),country??'RO',now)
  const row=db.exec<Assignment>('SELECT binding,country,account,revision FROM creator_connect WHERE owner=?',username).toArray()[0]
  if(!row)return action==='dashboard'?stale():reply({action})
  if(country&&country!==row.country)return error('The country of an existing Stripe account cannot be changed.',409)
  // Concurrent refreshes must not restore older permissions. Reserve a
  // monotonically increasing request number inside the SQLite transaction.
  db.exec('UPDATE creator_connect SET revision=revision+1 WHERE owner=?',username)
  return reply({...row,action,revision:row.revision+1})
}

export function saveCreatorConnect(db:SqlStorage,username:string,b:Record<string,unknown>,now:number){
  const {binding,account,active,payouts,revision}=b
  if(typeof binding!=='string'||!validRecipient(account)||typeof active!=='boolean'||typeof payouts!=='boolean'||
    typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<1)return invalid()
  // The account and binding are immutable. A delayed response cannot bind to
  // another creator, nor to a later registration with the same username.
  const changed=db.exec(`UPDATE OR IGNORE creator_connect SET account=?,active=?,payouts=?,checked=?
    WHERE owner=? AND binding=? AND revision=? AND (account IS NULL OR account=?)`,
    account,Number(active),Number(payouts),now,username,binding,revision,account).rowsWritten
  return changed?reply({ok:true}):stale()
}

export async function creatorConnectRoute(env:ConnectEnv,internal:Response,save:(state:object)=>Promise<Response>,send:typeof fetch=fetch){
  if(!internal.ok)return internal
  const secret=env.STRIPE_TEST_SECRET
  if(!catalog(env)||!secret?.startsWith('sk_test_'))return error('Stripe Connect sandbox unavailable.',503)
  const {action,binding,country,account,revision}=await internal.json() as RequestState
  if(!actions.includes(action))return invalid()
  if(!binding||(!account&&action!=='start')){
    if(action==='dashboard'||action==='start')return stale()
    return reply({mode:'test',connected:false,active:false,payouts:false,detailsSubmitted:false,currentlyDue:0,country})
  }
  if(!validCountry(country)||!Number.isSafeInteger(revision)||!/^[a-f0-9-]{36}$/.test(binding)||
    account!==null&&!validRecipient(account))return invalid()
  if(!await sandboxKey(secret,send))return error('Stripe Connect sandbox unavailable.',503)
  const stripe=async(path:string,body?:Record<string,string>,key?:string)=>{
    const r=await send('https://api.stripe.com/v1/'+path,{
      method:body?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(10000),
      headers:{Authorization:'Bearer '+secret,'Stripe-Version':'2024-06-20',...(key?{'Idempotency-Key':key}:{})},
      body:body?new URLSearchParams(body):undefined,
    })
    if(!r.ok)throw Error('Stripe Connect request failed')
    return r.json()
  }
  try{
    // Hosted onboarding handles identity documents, bank details and terms.
    // Only an opaque binding and a country code leave Jotcade.
    const acct=await (account?stripe('accounts/'+account):stripe('accounts',{
      country,type:'express','capabilities[transfers][requested]':'true',
      'settings[payouts][schedule][interval]':'manual','metadata[jotcade_binding]':binding,
    },'jotcade-express-'+binding)) as StripeAccount
    if(acct.object!=='account'||!validRecipient(acct.id)||acct.type!=='express'||acct.livemode===true||acct.deleted||
      account&&acct.id!==account||acct.country!==country||acct.metadata?.jotcade_binding!==binding){
      if(account)await save({binding,revision,account,active:false,payouts:false})
      return unavailable()
    }
    const detailsSubmitted=acct.details_submitted===true
    const active=detailsSubmitted&&acct.capabilities?.transfers==='active'&&!acct.requirements?.disabled_reason
    const payouts=active&&acct.payouts_enabled===true&&acct.settings?.payouts?.schedule?.interval==='manual'
    const status={mode:'test',country,connected:true,detailsSubmitted,active,payouts,
      currentlyDue:acct.requirements?.currently_due?.length??0}
    const saved=await save({binding,revision,account:acct.id,active,payouts})
    if(!saved.ok)return saved
    if(action==='status'||action==='refresh')return reply(status)
    const dashboard=action==='dashboard'
    if(dashboard&&!detailsSubmitted)return error('Finish Stripe onboarding before opening the dashboard.',409)
    const base=sandbox.site+'/my-games?connect='
    const link=await (dashboard?stripe('accounts/'+acct.id+'/login_links',{}):stripe('account_links',{
      account:acct.id,type:'account_onboarding',refresh_url:base+'refresh',return_url:base+'return',
    })) as {object?:string;url?:string}
    if(link.object!==(dashboard?'login_link':'account_link')||typeof link.url!=='string')return unavailable()
    const url=new URL(link.url)
    if(url.origin!=='https://connect.stripe.com'||url.username||url.password)return unavailable()
    return reply({...status,url:link.url})
  }catch{return unavailable()}
}
