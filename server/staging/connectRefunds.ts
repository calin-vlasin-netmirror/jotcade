import type {SqlStorage} from '@cloudflare/workers-types'
import {createHash} from 'node:crypto'
import {catalog,sandboxKey,type SandboxEnv} from './stripeSandbox'
import sandbox from './stripeSandbox.json'
import type {Refundable} from '../../src/finance-types'

export const clubPrice=500,clubFee=100,sponsorPrice=2500,sponsorFee=500
type Kind='club'|'sponsor'
type Input=Record<string,unknown>
const fail=(error:string,status=409)=>Response.json({error},{status})
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
const integer=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)
const cents=(n:number)=>'$'+(n/100).toFixed(2)

export function initRefunds(db:SqlStorage){
  // Only orders that explicitly selected the creator's personal account qualify
  // for self-service. Never infer that from today's routing configuration.
  db.exec('CREATE TABLE IF NOT EXISTS connect_individual_orders(token TEXT PRIMARY KEY)')
  db.exec(`CREATE TABLE IF NOT EXISTS connect_refunds(
    payment TEXT PRIMARY KEY, transfer TEXT NOT NULL, amount INTEGER NOT NULL,
    refunded INTEGER NOT NULL, updated INTEGER NOT NULL)`)
  db.exec(`CREATE TABLE IF NOT EXISTS connect_refund_requests(
    request TEXT PRIMARY KEY, payment TEXT NOT NULL, actor TEXT NOT NULL, created INTEGER NOT NULL,
    expected INTEGER NOT NULL, amount INTEGER NOT NULL, state TEXT NOT NULL)`)
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS refund_in_progress ON connect_refund_requests(payment) WHERE state='pending'")
}

type Charge={
  amount?:number;amount_refunded?:number;payment_intent?:string;application_fee_amount?:number
  currency?:string;transfer?:string;transfer_data?:{destination?:string};refunded?:boolean;livemode?:boolean
}
// Stripe sends cumulative charge snapshots. Accept only signed platform
// destination charges for these products, never Studio grants or test coins.
export function partialRefund(c:Charge,kind:Kind,apply:(receipt:object)=>Promise<Response>){
  const amount=kind==='club'?clubPrice:sponsorPrice
  if(!c.transfer||c.amount!==amount||c.currency!=='usd'||c.livemode!==false||
      !c.transfer_data?.destination?.match(/^acct_[a-zA-Z0-9]+$/)||c.transfer_data.destination===sandbox.account||
      c.application_fee_amount!==(kind==='club'?clubFee:sponsorFee))return new Response(null,{status:204})
  if(c.refunded!==false||!integer(c.amount_refunded)||c.amount_refunded<1||c.amount_refunded>=amount)
    return new Response(null,{status:400})
  return apply({action:'connectRefund',payment:c.payment_intent,transfer:c.transfer,amount,refunded:c.amount_refunded})
}

// Full reversals are terminal. A late partial snapshot must never restore
// access, and a partial refund that arrives before its payment must survive.
export function recordRefund(db:SqlStorage,b:Input,now:number){
  const {action,payment,transfer,amount,refunded}=b
  if(typeof payment!=='string'||!/^pi_[a-zA-Z0-9]+$/.test(payment))return fail('Invalid refund.',400)
  if(action==='declined'&&typeof b.request==='string'){
    db.exec("UPDATE connect_refund_requests SET state='declined' WHERE payment=? AND request=? AND state='pending'",payment,b.request)
    return Response.json({ok:true})
  }
  if(action!=='connectRefund'||typeof transfer!=='string'||!/^tr_[a-zA-Z0-9]+$/.test(transfer)||
      amount!==clubPrice&&amount!==sponsorPrice||!integer(refunded)||refunded<1||refunded>amount)return fail('Invalid refund.',400)
  db.exec(`INSERT INTO connect_refunds VALUES(?,?,?,?,?) ON CONFLICT(payment) DO UPDATE
    SET refunded=excluded.refunded,updated=excluded.updated WHERE transfer=excluded.transfer
    AND amount=excluded.amount AND refunded<excluded.refunded`,payment,transfer,amount,refunded,now)
  const row=db.exec<{refunded:number}>('SELECT refunded FROM connect_refunds WHERE payment=? AND transfer=? AND amount=?',payment,transfer,amount).toArray()[0]
  if(!row)return fail('Refund does not match the charge.')
  db.exec(`UPDATE connect_refund_requests SET state=CASE WHEN expected+amount<=? THEN 'done' ELSE 'superseded' END
    WHERE payment=? AND state='pending' AND expected<?`,row.refunded,payment,row.refunded)
  if(row.refunded===amount){
    if(amount===clubPrice)db.exec('UPDATE club_receipts SET voided=1 WHERE payment=? AND transfer=?',payment,transfer)
    else db.exec(`UPDATE sponsor_bookings SET voided=1 WHERE payment=? AND mode='test'
      AND token IN (SELECT token FROM sponsor_routes WHERE transfer=?)`,payment,transfer)
  }
  return Response.json({ok:true,refunded:row.refunded})
}

type Sale={
  kind:Kind;number:number;payment:string;amount:number;transfer:string;destination:string
  creator:string|null;personal:number;paid:number;refunded:number;voided:number
  request:string|null;pending:number|null;game:string
}
const sponsors=`SELECT 'sponsor' kind,b.rowid number,b.payment,${sponsorPrice} amount,r.transfer,r.destination,b.owner creator,
  b.paid,b.voided,b.token,b.game FROM sponsor_bookings b JOIN sponsor_routes r USING(token)
  WHERE b.mode='test' AND b.paid IS NOT NULL AND b.payment IS NOT NULL AND r.transfer IS NOT NULL`
const clubs=`SELECT 'club',c.rowid,c.payment,c.amount,c.transfer,o.destination,c.owner,c.paid,c.voided,o.token,c.game
  FROM club_receipts c JOIN club_orders o USING(subscription)
  WHERE c.game=o.game AND c.owner=o.owner AND c.amount=${clubPrice} AND c.creator=${clubPrice-clubFee}`
const sales=(club:boolean)=>`WITH sales AS (${sponsors}${club?' UNION ALL '+clubs:''})
  SELECT s.*,coalesce(f.refunded,0) refunded,q.request,q.amount pending,
    EXISTS(SELECT 1 FROM connect_individual_orders t JOIN creator_connect a
      ON a.account=s.destination AND a.active=1 AND a.owner=s.creator WHERE t.token=s.token) personal
  FROM sales s LEFT JOIN connect_refunds f ON f.payment=s.payment AND f.transfer=s.transfer AND f.amount=s.amount
  LEFT JOIN connect_refund_requests q ON q.payment=s.payment AND q.state='pending'`
const receipt=(s:Sale)=>s.kind+'-'+s.number+'-'+createHash('sha256').update(s.payment).digest('hex').slice(0,16)
const controls=(s:Sale)=>({id:receipt(s),...(s.request&&s.pending?{pending:{request:s.request,amount:s.pending}}:{})})
export function creatorSales(db:SqlStorage,user:string,club:boolean){
  return db.exec<Sale>(sales(club)+' WHERE s.creator=? AND s.voided=0 ORDER BY s.paid DESC LIMIT 50',user).toArray().map(s=>{
    const gross=s.amount-s.refunded,platform=Math.round(gross/5)
    return {kind:s.kind,paid:s.paid,gross,creator:gross-platform,platform,refunded:s.refunded,...s.personal?controls(s):{}}
  })
}
export function refundable(db:SqlStorage,bounds:[number,number]):Refundable[]{
  return db.exec<Sale>(sales(true)+` WHERE s.voided=0 AND s.paid>=? AND s.paid<? ORDER BY s.paid DESC LIMIT 50`,...bounds)
    .toArray().map(s=>({...controls(s),kind:s.kind,creator:s.creator||null,amount:s.amount,refunded:s.refunded,paid:s.paid}))
}

type Order={amount:number;payment:string;transfer:string;destination:string;request:string;expected:number;total:number}
// Runs in the same transaction as the owner MFA check or creator session
// check. The browser supplies a local receipt and a remaining-balance check.
export function prepareRefund(db:SqlStorage,actor:string,b:Input,now:number,admin:boolean){
  const {id,amount,expected,request,reason}=b
  const match=typeof id==='string'&&/^(club|sponsor)-(\d{1,16})-[a-f0-9]{16}$/.exec(id)
  if(!match||!integer(amount)||amount<1||!integer(expected)||expected<0||typeof request!=='string'||!uuid.test(request)||
    typeof reason!=='string'||reason.trim().length<4||reason.length>180||/[\x00-\x1f<>]/.test(reason))
    return fail('Check the amount and enter a reason of 4–180 characters.',400)
  const s=db.exec<Sale>(sales(true)+' WHERE s.kind=? AND s.number=?',match[1],Number(match[2])).toArray()[0]
  if(!s||receipt(s)!==id||!admin&&(!s.personal||s.creator!==actor))return fail('Receipt unavailable.',404)
  const old=db.exec<{payment:string;amount:number;expected:number;state:string;created:number}>(
    'SELECT * FROM connect_refund_requests WHERE request=?',request).toArray()[0]
  if(old){
    if(old.payment!==s.payment||old.expected!==expected||old.amount!==amount)return fail('Refund request changed.')
    if(old.state==='done')return Response.json({ok:true,refunded:s.refunded})
    if(old.state!=='pending'||old.created<=now-23*3600000)return fail('Check this refund in Stripe before continuing.')
  }
  if(s.voided||s.refunded!==expected||amount>s.amount-expected)return fail('The refundable balance changed. Refresh the report.')
  if(s.request&&s.request!==request)return fail('Another refund is pending. Refresh the report.')
  if(!old){
    db.exec("INSERT INTO connect_refund_requests VALUES(?,?,?,?,?,?,'pending')",request,s.payment,actor,now,expected,amount)
    db.exec('INSERT INTO admin_audit VALUES(?,?,?,?,?,?,?)',now,actor,admin?'Request sandbox refund':'Creator sandbox refund',
      id,reason.trim(),cents(s.amount-expected),cents(s.amount-expected-amount)+' requested balance')
  }
  return Response.json({payment:s.payment,transfer:s.transfer,destination:s.destination,request,amount,expected,total:s.amount} satisfies Order)
}
export function creatorRefundAction(db:SqlStorage,username:string,body:Input,now:number){
  return prepareRefund(db,username,body,now,false)
}

type RefundEnv=SandboxEnv & {STRIPE_TEST_SECRET?:string}
export async function refundRoute(env:RefundEnv,internal:Response,settle:(data:object)=>Promise<Response>,send:typeof fetch=fetch){
  if(!internal.ok)return internal
  const secret=env.STRIPE_TEST_SECRET
  if(!secret||!catalog(env)||!secret.startsWith('sk_test_'))return fail('Stripe sandbox unavailable.',503)
  const order=await internal.json() as Order & {ok?:boolean;refunded?:number}
  if(order.ok)return Response.json({ok:true,refunded:order.refunded})
  const {payment,transfer,destination,amount,request,expected,total}=order
  if(!/^pi_[a-zA-Z0-9]+$/.test(payment)||!/^tr_[a-zA-Z0-9]+$/.test(transfer)||!/^acct_[a-zA-Z0-9]+$/.test(destination)||
    destination===sandbox.account||!uuid.test(request)||!integer(amount)||!integer(expected)||amount<1||expected<0||
    total!==sponsorPrice&&total!==clubPrice||amount>total-expected)return fail('Invalid payment.',400)
  if(!await sandboxKey(secret,send))return fail('Stripe sandbox unavailable.',503)
  const headers={Authorization:'Bearer '+secret,'Stripe-Version':'2024-06-20'}
  const record=(refunded:number)=>settle({action:'connectRefund',payment,transfer,amount:total,refunded})
  const uncertain=()=>fail('Stripe confirmation is pending. Refresh and retry this same refund.',503)
  try{
    const info=await send('https://api.stripe.com/v1/payment_intents/'+payment+'?expand%5B%5D=latest_charge',{
      headers,redirect:'manual',signal:AbortSignal.timeout(8000)})
    if(!info.ok)return uncertain()
    const intent=await info.json() as {id:string;livemode:boolean;latest_charge?:Charge&{id:string;paid:boolean;disputed:boolean;amount_captured:number}}
    const c=intent.latest_charge
    if(intent.id!==payment||intent.livemode!==false||!c||c.livemode!==false||c.payment_intent!==payment||
      c.transfer!==transfer||c.transfer_data?.destination!==destination||!c.paid||c.disputed||c.currency!=='usd'||
      c.amount!==total||c.amount_captured!==total||c.application_fee_amount!==total/5||
      !integer(c.amount_refunded)||c.amount_refunded<expected||c.amount_refunded>total)return fail('Review this payment in Stripe.')
    if(c.amount_refunded!==expected){
      await record(c.amount_refunded)
      return fail('Stripe already recorded a refund. Refresh before continuing.')
    }
    const r=await send('https://api.stripe.com/v1/refunds',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(10000),
      headers:{...headers,'Idempotency-Key':'jotcade-connect-refund-'+request},
      body:new URLSearchParams({payment_intent:payment,amount:String(amount),reverse_transfer:'true',
        refund_application_fee:'true','metadata[jotcade_refund]':request})})
    const result=await r.json() as {id:string;charge:string;payment_intent:string;amount:number;currency:string;status:string;error?:{type?:string}}
    if(!r.ok){
      if(r.status===400&&result.error?.type==='invalid_request_error'){
        await settle({action:'declined',payment,request})
        return fail('Stripe declined the refund. Check the available balances before retrying.')
      }
      return uncertain()
    }
    if(!/^re_[a-zA-Z0-9]+$/.test(result.id)||result.payment_intent!==payment||result.charge!==c.id||
      result.currency!=='usd'||result.amount!==amount)return uncertain()
    if(result.status==='pending'||result.status==='requires_action')return Response.json({ok:true,pending:true})
    if(result.status!=='succeeded')return uncertain()
    return await record(expected+amount)
  }catch{return uncertain()}
}
