import {createHash} from 'node:crypto'
import type {SqlStorage} from '@cloudflare/workers-types'
import type {CoinReport} from '../../src/admin-types'
import {gifts,type CoinStatus,type GiftKind} from '../../src/coins'
import {coinMode,credits,purses} from './studioCredits'
import {heroOperations} from './heroOrders'

const day=86_400_000
const free='free'
export function initCoins(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS coin_gifts(
    owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE, kind TEXT NOT NULL,
    coins INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY(owner,kind))`)
  // Outlives the account, so deleting it and signing up again is not a new gift.
  // Keep only a digest of the address, never the address.
  db.exec('CREATE TABLE IF NOT EXISTS coin_claims(email TEXT PRIMARY KEY, at INTEGER NOT NULL)')
  db.exec('CREATE TABLE IF NOT EXISTS coin_testers(username TEXT PRIMARY KEY REFERENCES accounts(username) ON DELETE CASCADE)')
}

/** One mailbox can have many spellings. Treat them as the same person. */
export function mailbox(email:string){
  let [name,host]=email.trim().toLowerCase().split('@')
  name=name.split('+')[0]
  if(host==='googlemail.com')host='gmail.com'
  if(host==='gmail.com')name=name.replaceAll('.','')
  return createHash('sha256').update('coins:'+name+'@'+host).digest('hex')
}
const add=(db:SqlStorage,owner:string,kind:string,coins:number,now:number)=>
  db.exec('INSERT OR IGNORE INTO coin_gifts VALUES(?,?,?,?)',owner,kind,coins,now)
const given=(db:SqlStorage,owner:string)=>db.exec<{kind:string;coins:number;at:number}>(
  'SELECT kind,coins,at FROM coin_gifts WHERE owner=?',owner).toArray()
const address=(db:SqlStorage,owner:string)=>db.exec<{email:string}>('SELECT email FROM identities WHERE username=?',owner).toArray()[0]?.email

/** Hand out the free coins that this account has earned. Safe to repeat. */
export function collect(db:SqlStorage,owner:string,now:number){
  if(!coinMode(db))return
  let have=given(db,owner)
  if(!have.some(g=>g.kind==='welcome')){
    const email=address(db,owner)
    if(!email)return
    // rowsWritten also counts index writes, so only zero is meaningful.
    if(!db.exec('INSERT OR IGNORE INTO coin_claims VALUES(?,?)',mailbox(email),now).rowsWritten)return
    add(db,owner,'welcome',gifts.welcome.coins,now)
    have=given(db,owner)
  }
  if(!have.some(g=>g.kind==='published')&&
    db.exec('SELECT 1 FROM projects WHERE owner=? AND published IS NOT NULL LIMIT 1',owner).toArray().length)
    add(db,owner,'published',gifts.published.coins,now)
  const visits=have.filter(g=>g.kind.startsWith('return-'))
  const latest=Math.max(...have.filter(g=>g.kind!=='published').map(g=>g.at))
  if(visits.length<gifts.return.times&&Math.floor(now/day)>Math.floor(latest/day))
    add(db,owner,'return-'+(visits.length+1),gifts.return.coins,now)
}

function freeLeft(db:SqlStorage,owner:string){
  return db.exec<{n:number}>(`SELECT (SELECT coalesce(sum(coins),0) FROM coin_gifts WHERE owner=?)-
    (SELECT coalesce(sum(c.coins),0) FROM coin_spend c JOIN ai_usage a ON a.id=c.request
      WHERE a.username=? AND c.receipt=? AND (a.finished IS NULL OR a.success=1)) n`,owner,owner,free).one().n
}
export function balance(db:SqlStorage,owner:string,now:number){
  collect(db,owner,now)
  return Math.max(0,freeLeft(db,owner))+credits(db,owner,now)
}

/** Coins that orders for heroes hold at the moment. What they do not use comes back within three minutes. */
export const heldByPaintings=(db:SqlStorage,owner:string)=>db.exec<{n:number}>(`SELECT coalesce(sum(c.coins),0) n FROM coin_spend c JOIN ai_usage a ON a.id=c.request
  WHERE a.username=? AND a.finished IS NULL AND a.prompt_version IN (?,?,?)`,owner,...Object.values(heroOperations)).one().n
/** Said, with status 409, when the coins are enough again once the paintings are done. Nobody needs to buy any for that. */
export const stillHeld='The paintings in progress still hold some of your coins. Try again in a minute.'

/** Hold the most a request can cost. The caller already checked the balance. */
export function hold(db:SqlStorage,owner:string,request:string,amount:number,now:number){
  const bought=purses(db,owner,now)
  // Coins that expire go first, then free coins, then packs.
  const order=[...bought.filter(g=>g.sku!=='pack'),{receipt:free,remaining:Math.max(0,freeLeft(db,owner))},...bought.filter(g=>g.sku==='pack')]
  let left=amount
  for(const {receipt,remaining} of order){
    const part=Math.min(left,remaining)
    if(part>0)db.exec('INSERT INTO coin_spend VALUES(?,?,?)',request,receipt,part)
    left-=part
    if(!left)return
  }
  throw Error('The coin balance changed.')
}
/** Keep the final price and give the rest back, last coins first. Returns the price. */
export function charge(db:SqlStorage,request:string,price:number){
  const parts=db.exec<{receipt:string;coins:number}>('SELECT receipt,coins FROM coin_spend WHERE request=? ORDER BY rowid',request).toArray()
  let left=price
  for(const {receipt,coins} of parts){
    const part=Math.min(left,coins)
    if(part)db.exec('UPDATE coin_spend SET coins=? WHERE request=? AND receipt=?',part,request,receipt)
    else db.exec('DELETE FROM coin_spend WHERE request=? AND receipt=?',request,receipt)
    left-=part
  }
  return price-left
}

export const tryingCoins=(db:SqlStorage,username:string)=>coinMode(db)&&
  db.exec('SELECT 1 FROM coin_testers WHERE username=?',username).toArray().length>0
export function tryCoins(db:SqlStorage,username:string,on:boolean){
  db.exec(on?'INSERT OR IGNORE INTO coin_testers VALUES(?)':'DELETE FROM coin_testers WHERE username=?',username)
}

/** Totals for the owner: what is still out there and what this month's coins paid for. */
export function coinReport(db:SqlStorage,now:number):CoinReport{
  const date=new Date(now),month=Date.UTC(date.getUTCFullYear(),date.getUTCMonth())
  // Orders of deleted accounts have no owner.
  const owners=(table:'coin_gifts'|'studio_orders')=>db.exec<{owner:string}>(`SELECT DISTINCT owner FROM ${table} WHERE owner IS NOT NULL`).toArray()
  const totals=db.exec<{used:number;cost:number}>(`SELECT coalesce(sum(coins),0) used,coalesce(sum(cost),0) cost
    FROM ai_usage WHERE coins IS NOT NULL AND started>=?`,month).one()
  return {free:owners('coin_gifts').reduce((n,{owner})=>n+Math.max(0,freeLeft(db,owner)),0),
    paid:owners('studio_orders').reduce((n,{owner})=>n+credits(db,owner,now),0),
    used:totals.used,costMicros:totals.cost,
    usedPaid:db.exec<{n:number}>(`SELECT coalesce(sum(c.coins),0) n FROM coin_spend c JOIN ai_usage a ON a.id=c.request
      WHERE a.started>=? AND a.success=1 AND c.receipt!=?`,month,free).one().n,
    models:db.exec<CoinReport['models'][number]>(`SELECT model,count(*) requests,coalesce(sum(coins),0) coins,coalesce(sum(cost),0) costMicros
      FROM ai_usage WHERE coins IS NOT NULL AND finished IS NOT NULL AND started>=?
      GROUP BY model ORDER BY costMicros DESC LIMIT 12`,month).toArray()}
}

const labels:Record<string,string>={rooftop_runner_v1:'New runner',rooftop_runner_edit_v1:'Runner edit',jotcade_art_v1:'AI art',
  [heroOperations.splash]:'Hero painting',[heroOperations.skills]:'Hero icons',[heroOperations.cast]:'Hero texts',
  jotcade_model3d_v1:'3D model',jotcade_figure_v1:'3D model',jotcade_spatial_environment_v1:'Scenery',jotcade_discuss_v1:'Chat',jotcade_research_v1:'Web research',
  jotcade_world_v1:'New 2D game',jotcade_world_edit_v1:'2D edit',jotcade_creative_v1:'Game build',jotcade_creative_chat_v1:'Chat or plan'}
export function coinStatus(db:SqlStorage,owner:string,tester:boolean,active:boolean,now:number):CoinStatus{
  if(active)collect(db,owner,now)
  const have=given(db,owner)
  const welcomed=have.some(g=>g.kind==='welcome')
  const email=welcomed?undefined:address(db,owner)
  const count=(kind:GiftKind)=>have.filter(g=>g.kind===kind||g.kind.startsWith(kind+'-')).length
  const paid=credits(db,owner,now),left=Math.max(0,freeLeft(db,owner))
  return {active,tester,balance:left+paid,free:left,paid,
    steps:(Object.keys(gifts) as GiftKind[]).map(kind=>{
      const {coins,times:of}=gifts[kind],done=count(kind)
      return {kind,coins,done,of,state:done>=of?'done':kind==='welcome'?(email&&active?'used':'open'):welcomed?'open':'locked'}
    }),
    recent:db.exec<{at:number;version:string;model:string;coins:number}>(`SELECT started at,prompt_version version,model,coins FROM ai_usage
      WHERE username=? AND success=1 AND coins>0 ORDER BY started DESC LIMIT 12`,owner).toArray()
      .map(({version,...row})=>({...row,what:labels[version]??'AI request'}))}
}
