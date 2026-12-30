import type {SqlStorage} from '@cloudflare/workers-types'
import {offers,isSku,type SKU,type PlanStatus} from '../../src/studioOffers'
import {creditCoins} from '../../src/coins'

const fail=(error:string,status=400)=>Response.json({error},{status})
export function initCredits(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS studio_orders(
    token TEXT PRIMARY KEY, owner TEXT, sku TEXT NOT NULL, mode TEXT NOT NULL, created INTEGER NOT NULL,
    customer TEXT, subscription TEXT UNIQUE, closed INTEGER NOT NULL DEFAULT 0)`)
  db.exec('CREATE INDEX IF NOT EXISTS studio_customer ON studio_orders(owner,mode,created)')
  // Which Stripe account sold it, see coinShop.ts. A customer exists only in the account that made it.
  if(!db.exec("SELECT 1 FROM pragma_table_info('studio_orders') WHERE name='seller'").toArray().length)
    db.exec("ALTER TABLE studio_orders ADD COLUMN seller TEXT NOT NULL DEFAULT ''")
  db.exec(`CREATE TABLE IF NOT EXISTS studio_grants(
    receipt TEXT PRIMARY KEY, token TEXT REFERENCES studio_orders(token), amount INTEGER, units INTEGER,
    at INTEGER, expires INTEGER, voided INTEGER NOT NULL DEFAULT 0, payment TEXT UNIQUE)`)
  db.exec('CREATE INDEX IF NOT EXISTS studio_grant_order ON studio_grants(token)')
  db.exec(`CREATE TABLE IF NOT EXISTS studio_spend(
    request TEXT PRIMARY KEY COLLATE NOCASE REFERENCES ai_usage(id), receipt TEXT REFERENCES studio_grants(receipt))`)
  db.exec('CREATE INDEX IF NOT EXISTS studio_spent ON studio_spend(receipt)')
  db.exec('CREATE TABLE IF NOT EXISTS studio_reversals(reference TEXT PRIMARY KEY)')
  // Purchases from before coins have no row here. One of their credits is worth 50 coins.
  // A table of its own, because the previous release cannot add grants to a wider one.
  db.exec('CREATE TABLE IF NOT EXISTS coin_grants(receipt TEXT PRIMARY KEY REFERENCES studio_grants(receipt), coins INTEGER NOT NULL)')
  // What each request took from each purchase. Free coins have no receipt.
  db.exec(`CREATE TABLE IF NOT EXISTS coin_spend(
    request TEXT NOT NULL COLLATE NOCASE REFERENCES ai_usage(id), receipt TEXT NOT NULL, coins INTEGER NOT NULL,
    PRIMARY KEY(request,receipt))`)
  db.exec('CREATE INDEX IF NOT EXISTS coin_spent ON coin_spend(receipt)')
}
type Balance=PlanStatus['history'][number]&{receipt:string}
const modes=new WeakMap<SqlStorage,PlanStatus['mode']>()
export function setCreditMode(db:SqlStorage,mode:PlanStatus['mode']){modes.set(db,mode)}
const wallets=new WeakSet<SqlStorage>()
/** Staging sells and spends coins. Production keeps the daily allowance and credits. */
export const useCoins=(db:SqlStorage)=>{wallets.add(db)}
export const coinMode=(db:SqlStorage)=>wallets.has(db)
const worth=`coalesce((SELECT coins FROM coin_grants w WHERE w.receipt=g.receipt),g.units*${creditCoins})`
function available(db:SqlStorage,owner:string,now:number,mode?:string){
  const current=modes.get(db)
  if(!mode&&current!=='test'&&current!=='live')return []
  return db.exec<Balance>(`SELECT o.sku,g.amount,g.at,g.expires,g.voided,g.receipt,
    ${coinMode(db)?worth+'-'+creditCoins+'*':'g.units-'}(SELECT count(*) FROM studio_spend s JOIN ai_usage a ON a.id=s.request
    WHERE s.receipt=g.receipt AND (a.finished IS NULL OR a.success=1))${coinMode(db)?`-(SELECT coalesce(sum(c.coins),0)
    FROM coin_spend c JOIN ai_usage a ON a.id=c.request WHERE c.receipt=g.receipt AND (a.finished IS NULL OR a.success=1))`:''} remaining
    FROM studio_orders o JOIN studio_grants g ON g.token=o.token WHERE o.owner=?
    AND o.mode=? AND g.at<=? AND ${mode?'1':'g.expires>? AND g.voided=0'}
    ORDER BY ${mode?'g.at DESC LIMIT 50':'g.expires,g.at'}`,owner,mode??current!,now,...mode?[]:[now]).toArray()
}
export function credits(db:SqlStorage,owner:string,now:number){
  return available(db,owner,now).reduce((sum,g)=>sum+g.remaining,0)
}
/** Purchases that still have coins, the ones that expire first at the front. */
export const purses=(db:SqlStorage,owner:string,now:number)=>available(db,owner,now).filter(g=>g.remaining>0)
export function nextCredit(db:SqlStorage,owner:string,now:number){
  return available(db,owner,now).find(g=>g.remaining>0)?.receipt
}
/** Subscription that covers this account right now, if any. */
export function planOf(db:SqlStorage,owner:string,now:number):SKU|undefined{
  const mode=modes.get(db)
  if(!mode||mode==='off')return
  return db.exec<{sku:SKU}>(`SELECT sku FROM studio_orders JOIN studio_grants USING(token) WHERE owner=? AND mode=? AND sku<>'pack'
    AND at<=? AND expires>? AND voided=0 ORDER BY amount DESC LIMIT 1`,owner,mode,now,now).toArray()[0]?.sku
}
export function studioOrder(db:SqlStorage,user:string,b:Record<string,unknown>,now:number,mode:PlanStatus['mode'],unlimited:boolean,coins?:PlanStatus['coins'],seller=''){
  const {action,sku}=b
  const history=available(db,user,now,mode)
  const plan=db.exec<{sku:SKU;expires:number;subscription:string|null;closed:number;seller:string}>(`SELECT sku,expires,subscription,closed,seller FROM studio_orders JOIN studio_grants USING(token)
    WHERE owner=? AND mode=? AND sku<>'pack' AND at<=? AND expires>? AND voided=0 ORDER BY expires DESC LIMIT 1`,user,mode,now,now).toArray()[0]
  const accounts=db.exec<{customer:string;seller:string}>(`SELECT customer,seller FROM studio_orders WHERE owner=? AND mode=? AND customer IS NOT NULL ORDER BY (subscription IS NOT NULL AND closed=0) DESC,created DESC LIMIT 50`,user,mode).toArray()
  const customer=accounts.find(a=>a.seller===seller)?.customer
  if(action==='status')return Response.json({mode,unlimited,coins,plan:plan?.sku,expires:plan?.expires,canManage:!!accounts.length,...(seller?{seller}:{}),
    // Stripe tells about a cancelled plan only when its last month is over, so the site asks. It never sends this on.
    ...(b.check===true&&seller&&plan?.seller===seller&&plan.subscription?plan.closed===1?{renews:false}:{subscription:plan.subscription}:{}),
    credits:mode==='preview'?db.exec<{n:number}>(`SELECT coalesce(sum(${coinMode(db)?worth:'units'}),0) n FROM studio_orders o JOIN studio_grants g USING(token)
      WHERE owner=? AND mode='preview' AND at<=? AND expires>? AND voided=0`,user,now,now).one().n:credits(db,user,now),
    history:history.slice(0,10).map(({receipt,...g})=>g)} satisfies PlanStatus&{subscription?:string})
  if(mode==='off')return fail('Checkout is not configured.',503)
  // The portal of the account that holds the plan, also after the seller changed.
  if(action==='portal'&&accounts.length&&mode!=='preview')return Response.json({action,...accounts[0]})
  if(mode==='preview'&&action==='reset'){
    const mine="(SELECT token FROM studio_orders WHERE owner=? AND mode='preview')"
    db.exec('DELETE FROM coin_grants WHERE receipt IN (SELECT receipt FROM studio_grants WHERE token IN '+mine+')',user)
    db.exec('DELETE FROM studio_grants WHERE token IN '+mine,user)
    db.exec("DELETE FROM studio_orders WHERE owner=? AND mode='preview'",user)
    return Response.json({ok:true})
  }
  if(!isSku(sku)||action!=='checkout')return fail('Choose a product.')
  if(sku!=='pack'&&plan)return fail('You already have an active plan.',409)
  // No second open subscription checkout. Resume the existing Stripe session on retry.
  const pending=db.exec<{sku:string;token:string;created:number;seller:string}>(`SELECT o.sku,o.token,o.created,o.seller FROM studio_orders o
    WHERE owner=? AND mode=? AND ((o.sku='pack')=? OR customer IS NULL) AND closed=0
    AND (o.created>? OR subscription IS NOT NULL) AND NOT EXISTS(SELECT 1 FROM studio_grants g WHERE g.token=o.token AND o.sku='pack')
    ORDER BY created DESC LIMIT 1`,user,mode,Number(sku==='pack'),now-3600000).toArray()[0]
  if(pending&&(pending.sku!==sku||pending.seller!==seller||pending.created<now-1500000||pending.created>now))return fail('A checkout is pending. Manage your subscription or wait for checkout to expire.',409)
  const token=pending?.token??crypto.randomUUID()
  if(!pending)db.exec('INSERT INTO studio_orders(token,owner,sku,mode,created,customer,seller) VALUES(?,?,?,?,?,?,?)',token,user,sku,mode,now,customer??null,seller)
  if(mode==='preview'){
    // Explicit simulation has no payment identifier or spendable units outside the preview.
    db.exec('INSERT INTO studio_grants VALUES(?,?,?,?,?,?,0,NULL)',token,token,offers[sku].amount,offers[sku].credits,now,
      sku==='pack'?Number.MAX_SAFE_INTEGER:now+30*86400000)
    db.exec('INSERT INTO coin_grants VALUES(?,?)',token,offers[sku].coins)
    db.exec('UPDATE studio_orders SET closed=1 WHERE token=?',token)
    return Response.json({ok:true})
  }
  return Response.json({action,sku,token,customer,created:pending?.created??now,seller})
}

export type PaidOrder={token:string;sku:SKU;customer:string;receipt:string;amount:number;at:number;expires:number;payment?:string;subscription?:string}
export function settleOrder(db:SqlStorage,b:Record<string,unknown>,mode:PlanStatus['mode']){
  if(mode!=='test'&&mode!=='live')return fail('Payments disabled.',403)
  // closed=0 open, 1 permanently closed (including a cancelled subscription),
  // 2 expired Checkout. A delayed payment may supersede expiry, never cancellation.
  if(b.action==='expire'&&typeof b.token==='string'&&isSku(b.sku)){
    db.exec(`UPDATE studio_orders SET closed=2 WHERE token=? AND mode=? AND sku=? AND closed=0
      AND subscription IS NULL AND NOT EXISTS(SELECT 1 FROM studio_grants WHERE token=studio_orders.token)`,
      b.token,mode,b.sku)
    return Response.json({ok:true})
  }
  if(b.action==='link'&&typeof b.subscription==='string'&&typeof b.token==='string'&&typeof b.customer==='string'){
    const link=db.exec(`UPDATE OR IGNORE studio_orders SET customer=?,subscription=?,closed=CASE WHEN closed=2 THEN 0 ELSE closed END
      WHERE token=? AND mode=? AND sku<>'pack'
      AND (customer IS NULL OR customer=?) AND (subscription IS NULL OR subscription=?)`,b.customer,b.subscription,b.token,mode,b.customer,b.subscription)
    if(!link.rowsWritten)return fail('Subscription mismatch.',409)
    return Response.json({ok:true})
  }
  if(b.action==='reverse'&&typeof b.reference==='string'){
    db.exec('INSERT OR IGNORE INTO studio_reversals VALUES(?)',b.reference)
    db.exec('UPDATE studio_grants SET voided=1 WHERE payment=? OR receipt=?',b.reference,b.reference)
    return Response.json({ok:true})
  }
  if(b.action==='cancel'&&typeof b.subscription==='string'&&typeof b.token==='string'){
    db.exec('UPDATE studio_orders SET closed=1 WHERE token=? AND mode=? AND (subscription IS NULL OR subscription=?)',b.token,mode,b.subscription)
    return Response.json({ok:true})
  }
  const {token,sku,customer,receipt,amount,at,expires,payment,subscription}=b
  if(!isSku(sku)||typeof token!=='string'||typeof customer!=='string'||typeof receipt!=='string'||
    typeof at!=='number'||typeof expires!=='number'||expires<=at||amount!==offers[sku].amount||
    (sku==='pack'?typeof payment!=='string':typeof subscription!=='string'))return fail('Invalid receipt.')
  const order=db.exec<{customer:string|null;subscription:string|null}>(`SELECT customer,subscription FROM studio_orders
    WHERE token=? AND mode=? AND sku=? AND owner IS NOT NULL`,token,mode,sku).toArray()[0]
  if(!order||order.customer&&order.customer!==customer||order.subscription&&order.subscription!==subscription)return fail('Order mismatch.',409)
  // Inside the StudioStore transaction, check all unique identities before
  // linking this order. Exact redeliveries must never restore a refunded grant.
  const existing=db.exec<{token:string;receipt:string;payment:string|null;at:number;expires:number}>(
    `SELECT token,receipt,payment,at,expires FROM studio_grants WHERE receipt=? OR payment=?`,
    receipt,payment??null).toArray()
  if(existing.length){
    const prior=existing[0]
    if(existing.length!==1||prior.token!==token||prior.receipt!==receipt||prior.payment!==(payment??null)||
      (sku!=='pack'&&(prior.at!==at||prior.expires!==expires)))return fail('Conflicting receipt.',409)
    return Response.json({ok:true})
  }
  if(sku==='pack'&&db.exec('SELECT 1 FROM studio_grants WHERE token=?',token).toArray().length)
    return fail('Pack already paid.',409)
  const linked=db.exec(`UPDATE OR IGNORE studio_orders SET customer=?,subscription=?,closed=CASE WHEN closed=2 THEN 0 ELSE closed END
    WHERE token=?`,customer,subscription??null,token)
  if(!linked.rowsWritten)return fail('Subscription mismatch.',409)
  db.exec(`INSERT INTO studio_grants VALUES(?,?,?,?,?,?,
    EXISTS(SELECT 1 FROM studio_reversals WHERE reference IN (?,?)),?)`,receipt,token,amount,offers[sku].credits,at,expires,receipt,payment??null,payment??null)
  db.exec('INSERT INTO coin_grants VALUES(?,?)',receipt,offers[sku].coins)
  return Response.json({ok:true})
}
