import {createHmac,timingSafeEqual} from 'node:crypto'
import type {SqlStorage} from '@cloudflare/workers-types'
import {liveCondition} from './releases'
import {catalog,sandboxKey,type SandboxEnv} from './stripeSandbox'
import {verifyConnectPayment} from './connectPayment'
import {clubPrice,clubFee,initRefunds,partialRefund,recordRefund} from './connectRefunds'
import {gameRoute,recipient,initConnectSessions,type ConfirmCheckout} from './connectRouting'
import {validRecipient} from './creatorConnect'
import {salesPaused} from './gameTrade'

// Stripe sandbox only. The browser cannot choose the recipient, currency or amount.
// Provision Connect destinations out of band, keyed by immutable public game ID.
export type BillingEnv=SandboxEnv & {
  STRIPE_TEST_SECRET?:string
  STRIPE_TEST_SIGNING?:string
  STRIPE_TEST_DESTINATIONS?:string
  SPONSOR_COPY?:string
}
const fail=(error:string,status:number)=>Response.json({error},{status})
const ready=(env:BillingEnv)=>!!catalog(env)&&env.STRIPE_TEST_SECRET?.startsWith('sk_test_')&&env.STRIPE_TEST_SIGNING?.startsWith('whsec_')
const home='https://staging.jotcade.com'
const id=/^[a-f0-9-]{36}$/
export {clubPrice,clubFee}
export function initMembership(db:SqlStorage){
  initConnectSessions(db)
  initRefunds(db)
  db.exec(`CREATE TABLE IF NOT EXISTS lab_member(
    token TEXT PRIMARY KEY,buyer TEXT REFERENCES accounts(username) ON DELETE CASCADE,
    game TEXT REFERENCES game_identities(game_id) ON DELETE CASCADE,customer TEXT,subscription TEXT,
    expires INTEGER DEFAULT 0,stamp INTEGER DEFAULT 0,state TEXT DEFAULT 'new',UNIQUE(buyer,game))`)
  // Preserve settled orders even if a creator or buyer later closes their account.
  db.exec(`CREATE TABLE IF NOT EXISTS club_orders(
    token TEXT PRIMARY KEY,game TEXT NOT NULL,owner TEXT NOT NULL,destination TEXT NOT NULL,
    created INTEGER NOT NULL,customer TEXT,subscription TEXT UNIQUE)`)
  db.exec(`CREATE TABLE IF NOT EXISTS club_receipts(
    invoice TEXT PRIMARY KEY,payment TEXT UNIQUE NOT NULL,transfer TEXT UNIQUE NOT NULL,
    subscription TEXT NOT NULL,game TEXT NOT NULL,owner TEXT NOT NULL,paid INTEGER NOT NULL,
    starts INTEGER NOT NULL,expires INTEGER NOT NULL,amount INTEGER NOT NULL,creator INTEGER NOT NULL,
    voided INTEGER NOT NULL)`)
  db.exec('CREATE INDEX IF NOT EXISTS club_period ON club_receipts(subscription,expires)')
  db.exec('CREATE INDEX IF NOT EXISTS club_sales ON club_receipts(paid)')
  db.exec('CREATE TABLE IF NOT EXISTS club_reversals(reference TEXT PRIMARY KEY)')
}
// A hosted checkout can be paid even if its webhook has not arrived. Never
// remove the link the buyer needs to manage a recurring payment. Older
// subscriptions may predate the order ledger.
const openClub = `m.state NOT IN ('deleted','expired') AND
  (m.subscription IS NOT NULL OR o.created>? OR EXISTS(SELECT 1 FROM connect_sessions s WHERE s.token=o.token))`
export function openClubOrder(db:SqlStorage,user:string,now:number){
  return !!db.exec(`SELECT 1 FROM lab_member m LEFT JOIN club_orders o USING(token)
    JOIN game_identities i ON i.game_id=m.game JOIN projects p ON p.id=i.project
    WHERE (m.buyer=? OR coalesce(o.owner,p.owner)=?) AND ${openClub} LIMIT 1`,user,user,now-3600000).toArray().length
}
// Bind the cutoff for an unissued order as the first parameter.
export const openClubProjects = `SELECT i.project FROM lab_member m LEFT JOIN club_orders o USING(token)
  JOIN game_identities i ON i.game_id=m.game WHERE ${openClub}`
export function detachClubOwner(db:SqlStorage,user:string){
  // Handles may be reused. Retain invoice totals and the order link without
  // exposing old or delayed sales to the next person using that handle.
  db.exec("UPDATE club_orders SET owner='' WHERE owner=?",user)
  db.exec("UPDATE club_receipts SET owner='' WHERE owner=?",user)
}
export function member(db:SqlStorage,user:string,body:Record<string,unknown>,now:number,destinations?:string){
  const {action,slug}=body
  if(typeof slug!=='string'||!['checkout','status','portal'].includes(String(action)))return fail('Invalid membership request.',400)
  const game=db.exec<{game_id:string;owner:string}>(`SELECT i.game_id,p.owner FROM projects p
    JOIN game_identities i ON i.project=p.id JOIN game_releases g ON ${liveCondition}
    WHERE p.slug=? AND p.visibility='public' AND NOT EXISTS(SELECT 1 FROM blocked_games WHERE project=p.id)
    AND NOT EXISTS(SELECT 1 FROM user_limits WHERE username=p.owner AND suspended=1)
    AND NOT EXISTS(SELECT 1 FROM project_lifecycle WHERE project=p.id AND trashed_at IS NOT NULL)
    AND EXISTS(SELECT 1 FROM lab_offer WHERE project=p.id AND version=p.live_version AND active=1 AND kind='pass')`,slug).toArray()[0]
  if(!game&&action!=='checkout'){
    // Removing the offer must never keep its former customers from canceling.
    const prior=db.exec<{game:string;token:string;customer:string}>(
      `SELECT m.game,m.token,m.customer FROM lab_member m JOIN game_identities i ON m.game=i.game_id
        JOIN projects p ON i.project=p.id WHERE p.slug=? AND m.buyer=? AND m.customer IS NOT NULL`,slug,user).toArray()[0]
    if(prior)return Response.json({...prior,action,slug,active:false,expires:0,delisted:true})
  }
  if(!game||game.owner===user)return fail('No membership for this game.',404)
  if(action==='checkout'&&salesPaused(db,game.game_id))return fail('New purchases are paused for review.',409)
  const row=db.exec<{token:string;customer:string|null;subscription:string|null;expires:number;state:string;created:number|null;destination:string|null;issued:number}>(
    `SELECT m.token,m.customer,m.subscription,m.expires,m.state,o.created,o.destination,
          EXISTS(SELECT 1 FROM connect_sessions s WHERE s.token=m.token) issued
       FROM lab_member m LEFT JOIN club_orders o USING(token) WHERE m.buyer=? AND m.game=?`,user,game.game_id).toArray()[0]
  const customer=row?.customer??undefined
  const route=gameRoute(db,destinations,game.game_id,game.owner)
  const sandboxOptIn=route.recipient==='shared'&&!!route.test&&route.destination===route.test
  const individualDestination=route.recipient==='individual'?route.destination:undefined
  const closed=row?.state==='deleted'||row?.state==='expired'
  if(action==='checkout'&&(!row||closed||!row.subscription&&!row.issued&&(!row.created||row.created<=now-3600000))){
    const destination=route.destination
    if(destinations!==undefined&&!destination)return fail('Stripe test mode is not configured for this game.',503)
    const token=crypto.randomUUID()
    db.exec(`INSERT INTO lab_member(token,buyer,game) VALUES(?,?,?) ON CONFLICT(buyer,game)
      DO UPDATE SET token=excluded.token,subscription=NULL,stamp=0,expires=0,state='new'`,token,user,game.game_id)
    if(destination)db.exec('INSERT INTO club_orders(token,game,owner,destination,created,customer) VALUES(?,?,?,?,?,?)',
      token,game.game_id,game.owner,destination,now,customer??null)
    if(individualDestination)db.exec('INSERT INTO connect_individual_orders VALUES(?)',token)
    return Response.json({action,game:game.game_id,slug,token,customer,created:now,destination,sandboxOptIn,individualDestination,active:false})
  }
  if(action==='checkout'&&row?.created&&!row.subscription&&(row.created>now||row.created<now-1500000))
    return fail('A checkout is pending. Wait for Stripe to confirm payment or expiry.',409)
  // Membership requires a verified payment for the current period as well
  // as a current Stripe subscription. Older rows predate the Connect ledger.
  const expires=row?.state!=='active'?0:row.destination?
    db.exec<{expires:number}>(`SELECT expires FROM club_receipts WHERE subscription=? AND starts<=? AND expires>? AND voided=0
      ORDER BY expires DESC LIMIT 1`,row.subscription,now,now).toArray()[0]?.expires??0:row.expires
  return Response.json({action,game:game.game_id,slug,token:row?.token,customer,active:expires>now,expires,
    subscribed:!!row?.subscription&&!closed,created:row?.created,destination:row?.destination,sandboxOptIn,individualDestination})
}
type Link={action:string;game:string;slug:string;token?:string;customer?:string;active:boolean;expires?:number;subscribed?:boolean;created?:number;destination?:string;sandboxOptIn?:boolean;individualDestination?:string;delisted?:boolean}
export async function membershipRoute(env:BillingEnv,internal:Response,send:typeof fetch=fetch,confirm?:ConfirmCheckout){
  if(!internal.ok)return internal
  const {game,action,token,customer,slug,active,expires,subscribed,created,destination:booked,sandboxOptIn,individualDestination,delisted}=await internal.json() as Link
  const destination=validRecipient(individualDestination)?individualDestination:recipient(env.STRIPE_TEST_DESTINATIONS,sandboxOptIn?'sandboxCreator':game)
  const enabled=ready(env)&&!!(destination||customer)
  if(action==='status')return Response.json({enabled:!!enabled,active:!!enabled&&active,canManage:!!enabled&&!!customer,
    canStart:!!enabled&&!!destination&&!delisted&&!subscribed&&!active,expires})
  if(!enabled||!token||!id.test(token))return fail('Stripe test mode is not configured for this game.',503)
  const portal=action==='portal'
  if(portal?!customer:action!=='checkout'||active||subscribed)return fail('Review your current subscription.',409)
  if(!portal&&(!destination||booked&&booked!==destination))return fail('Checkout recipient unavailable.',503)
  const url=home+'/play/'+slug
  if(!await sandboxKey(env.STRIPE_TEST_SECRET!,send))return fail('Checkout sandbox unavailable.',503)
  const params=portal?new URLSearchParams({return_url:url,customer:customer!,configuration:catalog(env)!.portal}):new URLSearchParams({
    mode:'subscription',success_url:url,cancel_url:url,
    'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(clubPrice),
    'line_items[0][price_data][recurring][interval]':'month','line_items[0][quantity]':'1',
    'line_items[0][price_data][product_data][name]':'Jotcade · '+slug+' club (test)',
    'payment_method_types[0]':'card','metadata[jotcade_member]':token,'metadata[jotcade_game]':game,
    'subscription_data[metadata][jotcade_member]':token,'subscription_data[metadata][jotcade_game]':game,
    'subscription_data[application_fee_percent]':String(100*clubFee/clubPrice),'subscription_data[transfer_data][destination]':destination!,
    ...(created?{expires_at:String(Math.floor(created/1000)+3600)}:{}),
    ...(customer?{customer}:{}),
  })
  const response=await send('https://api.stripe.com/v1/'+(portal?'billing_portal':'checkout')+'/sessions',{
    method:'POST',redirect:'manual',body:params,headers:{Authorization:'Bearer '+env.STRIPE_TEST_SECRET,
      ...portal?{}:{'Stripe-Version':'2024-06-20','Idempotency-Key':'club-card-v1-'+token}},
  })
  if(response.ok){
    const link=await response.json() as {id?:string;url?:string;livemode?:boolean}
    if(link.url&&link.livemode===false&&new URL(link.url).origin===(portal?'https://billing.stripe.com':'https://checkout.stripe.com')){
      if(!portal&&confirm&&(!link.id||!(await confirm({token,session:link.id})).ok))return fail('Could not reserve the Club checkout.',502)
      return Response.json({url:link.url})
    }
  }
  return fail('Stripe test session unavailable.',502)
}
type Meta={jotcade_member?:string;jotcade_game?:string}
type SubscriptionEvent={id:string;created:number;livemode:boolean;type:string;data:{object:{
  id:string;customer:string;status:string;metadata?:Meta;current_period_end?:number
  subscription?:string;subscription_details?:{metadata?:Meta};currency?:string;amount_paid?:number
  lines?:{data?:{metadata?:Meta;period?:{start:number;end:number}}[]}
  mode?:string;payment_status?:string;payment_intent?:string;refunded?:boolean;invoice?:string
  application_fee_percent?:number;transfer_data?:{destination?:string}
  items?:{data?:{current_period_end?:number;quantity?:number;price?:{
    currency?:string;unit_amount?:number;recurring?:{interval?:string;interval_count?:number}
  }}[]}
}}}
export async function webhook(req:Request,env:BillingEnv,settle:(receipt:object)=>Promise<Response>,now=Date.now(),send:typeof fetch=fetch){
  if(!ready(env))return new Response(null,{status:404})
  const result=await signedEvent(req,env.STRIPE_TEST_SIGNING!,now)
  if(result instanceof Response)return result
  const event=result as SubscriptionEvent
  const bad=()=>new Response(null,{status:400})
  if(event?.livemode!==false||'account' in event||!Number.isSafeInteger(event.created))return bad()
  return membershipEvent(event,settle,env.STRIPE_TEST_SECRET!,send)
}
export async function signedEvent(req:Request,signing:string,now:number):Promise<Response|unknown>{
  const header=req.headers.get('stripe-signature')?.split(',')??[]
  const t=Number(header.find(h=>h.startsWith('t='))?.slice(2))
  const bad=()=>new Response(null,{status:400})
  if(!Number.isSafeInteger(t)||Math.abs(now/1000-t)>300||!req.body)return bad()
  const reader=req.body.getReader(),mac=createHmac('sha256',signing).update(t+'.')
  const bytes=new Uint8Array(128*1024)
  let offset=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(offset+value.length>bytes.length){await reader.cancel();return bad()}
    mac.update(value);bytes.set(value,offset);offset+=value.length
  }
  const expected=mac.digest()
  if(!header.some(s=>/^v1=[0-9a-f]{64}$/.test(s)&&timingSafeEqual(expected,Buffer.from(s.slice(3),'hex'))))return bad()
  let event:SubscriptionEvent
  try{event=JSON.parse(new TextDecoder().decode(bytes.subarray(0,offset)))}catch{return bad()}
  return event
}
async function membershipEvent(event:SubscriptionEvent,settle:(receipt:object)=>Promise<Response>,secret:string,send:typeof fetch){
  const bad=()=>new Response(null,{status:400})
  const skip=()=>new Response(null,{status:204})
  const sub=event.data?.object
  if(!sub)return bad()
  if(['charge.refunded','charge.dispute.created','invoice.voided'].includes(event.type)){
    if(event.type==='charge.refunded'&&sub.refunded!==true)return sub.invoice?partialRefund(sub,'club',settle):skip()
    const reference=event.type==='invoice.voided'?sub.id:sub.payment_intent??sub.invoice
    return reference&&/^(pi|in)_[a-zA-Z0-9]+$/.test(reference)?settle({action:'reverse',reference}):skip()
  }
  const invoice=event.type==='invoice.paid'
  const meta=invoice?sub.subscription_details?.metadata??sub.lines?.data?.[0]?.metadata:sub.metadata
  const token=meta?.jotcade_member,game=meta?.jotcade_game
  if(!token)return skip()
  if(!id.test(token)||!game||!id.test(game))return bad()
  if(event.type==='checkout.session.expired'){
    if(sub.mode!=='subscription'||sub.status!=='expired'||sub.payment_status!=='unpaid'||
       sub.subscription||!sub.id?.startsWith('cs_test_'))return bad()
    return settle({action:'expire',token,game})
  }
  if(invoice){
    const period=sub.lines?.data?.[0]?.period
    if(sub.status!=='paid'||sub.amount_paid!==clubPrice||sub.currency!=='usd'||!/^in_[a-zA-Z0-9]+$/.test(sub.id)||
      !sub.subscription?.match(/^sub_[a-zA-Z0-9]+$/)||!sub.payment_intent||!period||sub.lines?.data?.length!==1||
      !Number.isSafeInteger(period.start)||!Number.isSafeInteger(period.end)||period.start>=period.end||period.end-period.start>32*86400)return bad()
    const payment=sub.payment_intent
    const verified=await verifyConnectPayment(secret,{payment,customer:sub.customer,amount:clubPrice,fee:clubFee,invoice:sub.id},send)
    if(verified instanceof Response)return verified
    return settle({action:'paid',token,game,customer:sub.customer,subscription:sub.subscription,
      invoice:sub.id,payment,paid:event.created*1000,starts:period.start*1000,expires:period.end*1000,...verified})
  }
  if(!['customer.subscription.created','customer.subscription.updated','customer.subscription.deleted'].includes(event.type))return skip()
  if(!id.test(token)||!/^sub_[a-zA-Z0-9]+$/.test(sub.id)||!/^cus_[a-zA-Z0-9]+$/.test(sub.customer))return bad()
  const terminal=event.type==='customer.subscription.deleted'||sub.status==='canceled'||sub.status==='incomplete_expired'
  const active=sub.status==='active'&&!terminal
  const item=sub.items?.data?.[0],price=item?.price
  const until=item?.current_period_end??sub.current_period_end
  const destination=sub.transfer_data?.destination
  if(active&&(!Number.isSafeInteger(until)||sub.items?.data?.length!==1||item?.quantity!==1||
    price?.unit_amount!==clubPrice||price.currency!=='usd'||price.recurring?.interval!=='month'||price.recurring.interval_count!==1||
    sub.application_fee_percent!==100*clubFee/clubPrice||!destination?.match(/^acct_[A-Za-z0-9]+$/)))return bad()
  return settle({action:'state',token,game,destination,customer:sub.customer,subscription:sub.id,expires:active?until!*1000:0,
    stamp:event.created,state:terminal?'deleted':active?'active':'inactive'})
}
// The caller runs this inside the same SQLite transaction as order creation.
export function receiveMember(db:SqlStorage,r:Record<string,unknown>){
  const {action,token,customer,subscription,stamp,expires,state}=r
  if(action==='connectRefund')return recordRefund(db,r,Date.now())
  const ok=()=>Response.json({ok:true})
  const conflict=()=>fail('Club order mismatch.',409)
  const invalid=()=>fail('Invalid receipt.',400)
  if(action==='reverse'&&typeof r.reference==='string'){
    db.exec('INSERT OR IGNORE INTO club_reversals VALUES(?)',r.reference)
    db.exec('UPDATE club_receipts SET voided=1 WHERE payment=? OR invoice=?',r.reference,r.reference)
    return ok()
  }
  if(typeof token!=='string'||!id.test(token))return invalid()
  if(action==='expire'&&typeof r.game==='string'){
    db.exec("UPDATE lab_member SET state='expired' WHERE token=? AND game=? AND subscription IS NULL AND state='new'",token,r.game)
    return ok()
  }
  if(typeof customer!=='string'||!/^cus_[A-Za-z0-9]+$/.test(customer)||typeof subscription!=='string'||
    !/^sub_[A-Za-z0-9]+$/.test(subscription)||typeof expires!=='number'||!Number.isSafeInteger(expires))return invalid()
  const order=db.exec<{game:string;owner:string;customer:string|null;subscription:string|null;destination:string}>(
    'SELECT game,owner,customer,subscription,destination FROM club_orders WHERE token=?',token).toArray()[0]
  if(order&&(order.customer&&order.customer!==customer||order.subscription&&order.subscription!==subscription||
    order.game!==r.game||((action==='paid'||state==='active')&&order.destination!==r.destination)))return conflict()
  if(action&&!order)return conflict()
  if(action==='paid'){
    const {invoice,payment,transfer,starts,paid,refunded}=r
    if(!order||typeof invoice!=='string'||typeof payment!=='string'||typeof transfer!=='string'||typeof refunded!=='boolean'||
      typeof paid!=='number'||!Number.isSafeInteger(paid)||typeof starts!=='number'||!Number.isSafeInteger(starts)||starts>=expires)return invalid()
    const existing=db.exec<{invoice:string;payment:string;transfer:string;subscription:string;starts:number;expires:number}>(
      'SELECT invoice,payment,transfer,subscription,starts,expires FROM club_receipts WHERE invoice=? OR payment=? OR transfer=?',
      invoice,payment,transfer).toArray()
    if(existing.length){
      const p=existing[0]
      if(existing.length!==1||p.subscription!==subscription||p.invoice!==invoice||p.payment!==payment||
        p.transfer!==transfer||p.starts!==starts||p.expires!==expires)return conflict()
      if(refunded)db.exec('UPDATE club_receipts SET voided=1 WHERE invoice=?',invoice)
      if(r.partial)return recordRefund(db,{action:'connectRefund',payment,transfer,amount:clubPrice,refunded:r.partial},Date.now())
      return ok()
    }
    if(!db.exec('UPDATE OR IGNORE club_orders SET customer=?,subscription=? WHERE token=?',customer,subscription,token).rowsWritten)return conflict()
    db.exec(`INSERT INTO club_receipts VALUES(?,?,?,?,?,?,?,?,?,?,?,
      ? OR EXISTS(SELECT 1 FROM club_reversals WHERE reference IN (?,?)))`,
      invoice,payment,transfer,subscription,order.game,order.owner,paid,starts,expires,clubPrice,clubPrice-clubFee,Number(refunded),invoice,payment)
    db.exec('UPDATE lab_member SET customer=?,subscription=? WHERE token=?',customer,subscription,token)
    if(r.partial)return recordRefund(db,{action:'connectRefund',payment,transfer,amount:clubPrice,refunded:r.partial},Date.now())
    return ok()
  }
  if(typeof stamp!=='number'||!Number.isSafeInteger(stamp)||typeof state!=='string'||
    !['active','deleted','inactive'].includes(state))return invalid()
  if(order&&!db.exec('UPDATE OR IGNORE club_orders SET customer=?,subscription=? WHERE token=?',customer,subscription,token).rowsWritten)
    return conflict()
  // A canceled subscription cannot be reactivated. A new checkout rotates the token.
  db.exec(`UPDATE lab_member SET customer=?,subscription=?,expires=?,stamp=?,state=? WHERE token=?
    AND (customer IS NULL OR customer=?) AND (subscription IS NULL OR subscription=?)
    AND state!='deleted' AND (stamp<? OR ?='deleted' OR (stamp=? AND state!='active' AND ?='active'))`,
    customer,subscription,expires,stamp,state,token,customer,subscription,stamp,state,stamp,state)
  return ok()
}
