import type {DurableObjectStorage,SqlStorage} from '@cloudflare/workers-types'
import {exchange,revokeMarketLicense,stripeReservation} from './exchange'
import {marketFork} from './games'
import {type MarketSale} from './marketLedger'
import {type MarketStripe} from './marketStripe'
import sandbox from './stripeSandbox.json'

export type MarketJob={token:string; cancel?:boolean; webhook?:boolean; start?:boolean}
const reply=(v:object,status=200)=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store'}})
const fail=(error:string,status=409)=>reply({error},status)
const order=(db:SqlStorage,token:string)=>db.exec<MarketSale>('SELECT * FROM market_sales WHERE token=?',token).toArray()[0]
const terminal=(state:string)=>['paid','refunded','review','expired'].includes(state)
function publicState(s:MarketSale,job:MarketJob){
  if(job.webhook)return new Response(null,{status:terminal(s.state)?204:503})
  if(job.start&&s.state==='opening')return fail('Stripe could not confirm the checkout yet. Resume it from the store.',503)
  return reply({ok:true,state:s.state,token:s.token,...s.state==='open'&&s.url?{url:s.url}:{}})
}

// Called inside the authenticated request transaction. No public request can
// select a recipient, commission, customer, charge, transfer or delivery state.
export function marketRequest(db:SqlStorage,user:string,studio:boolean,b:Record<string,unknown>,now:number):Response|MarketJob|undefined{
  if(b.action==='stripe'){
    const reservation=stripeReservation(db,user,b,now,studio)
    return typeof reservation==='string'?{token:reservation,start:true}:reservation
  }
  if(b.action==='stripeStatus'){
    if(typeof b.token!=='string'||!db.exec('SELECT 1 FROM market_sales WHERE token=? AND buyer=?',b.token,user).toArray().length)
      return fail('No matching checkout for this account.',404)
    return {token:b.token,cancel:b.cancel===true}
  }
  if(studio&&b.action==='resolve'&&b.refund===true&&typeof b.id==='string'){
    const s=db.exec<MarketSale>(`SELECT s.* FROM market_sales s JOIN market_grants g USING(token)
      JOIN lab_claim c ON c.buyer=g.buyer AND c.offer=g.offer
      WHERE c.id=? AND s.seller=? AND c.state='open'`,b.id,user).toArray()[0]
    if(!s)return // normal test-coin resolution
    if(s.state==='paid'){
      if(s.lease>now)return fail('Payment checks are in progress. Try again shortly.')
      db.exec("UPDATE market_sales SET state='refunding',attempts=0,retry=? WHERE token=?",now,s.token)
    }else if(s.state!=='refunding')return fail('This order needs reconciliation before a refund.')
    return {token:s.token}
  }
}

// Signed Stripe messages are routed only through the private store endpoint.
export function marketEvent(db:SqlStorage,b:Record<string,unknown>):Response|MarketJob{
  const s=typeof b.token==='string'?order(db,b.token):undefined
  if(!s)return new Response(null,{status:204})
  if(!s.session)return new Response(null,{status:503})
  if(!(b.session&&b.session===s.session||b.payment&&b.payment===s.payment))return new Response(null,{status:400})
  return {token:s.token,webhook:true}
}
export function marketNext(db:SqlStorage){
  return db.exec<{time:number|null}>('SELECT min(max(retry,lease)) time FROM market_sales WHERE retry IS NOT NULL').one().time
}
export function marketDue(db:SqlStorage,now:number){
  return db.exec<{token:string}>('SELECT token FROM market_sales WHERE retry<=? AND lease<=? ORDER BY retry LIMIT 2',now,now).toArray()
}
type Provider=Pick<MarketStripe,'checkout'|'verify'|'expire'|'transfer'|'find'|'reverse'|'refund'>
type Leg={role:'creator'|'partner';destination:string;amount:number}
type Entry={id:string;amount:number;currency:string;reversal:string|null}
const leaseTime=240000
export async function processMarket(storage:DurableObjectStorage,provider:Provider,job:MarketJob):Promise<Response>{
  const db=storage.sql,{token}=job
  const start=Date.now(),lease=start+leaseTime
  const read=()=>order(db,token)
  const original=read()
  if(!original)return fail('Checkout unavailable.',404)
  if(job.webhook&&original.lease>start&&!['refunded','expired'].includes(original.state))
    return new Response(null,{status:503})
  // A partial refund may later become a full refund. A signed update must
  // still be able to reconcile the second event against the original charge.
  const recheck=job.webhook&&(original.state==='paid'||original.state==='review'&&!!original.payment)
  if(original.lease>start||terminal(original.state)&&!recheck)
    return publicState(original,job)
  // Page polling must not burn through the retry budget while the charge's
  // balance transaction is still propagating. The alarm owns delayed work.
  if(original.state==='processing'&&original.attempts>=2&&original.retry&&original.retry>start)
    return job.webhook?new Response(null,{status:503}):publicState(original,job)
  // A lease covers concurrent webhooks, return-page polling and retries. Each
  // network mutation also has a stable Stripe key and is reconciled on retry.
  db.exec('UPDATE market_sales SET lease=?,retry=? WHERE token=?',lease,lease,token)
  const locked=()=>{
    const s=read()
    if(s.lease!==lease||Date.now()>=lease)throw Error('Order lease changed')
    return s
  }
  function state(value:string){
    locked()
    db.exec("UPDATE market_sales SET state=?,url=CASE WHEN ?='open' THEN url END WHERE token=?",value,value,token)
  }
  function delivery(sale:MarketSale,checkOnly:boolean){
    if(!sale.buyer||!sale.seller||sale.partner_amount&&!sale.partner)return false
    const fork=sale.return_path==='/my-games'?marketFork(db,sale.buyer):undefined
    return exchange(db,sale.buyer,{action:'buy',id:sale.offer,price:sale.amount},Date.now(),fork,{grant:sale,checkOnly}).ok
  }
  const legs:Leg[]=[{role:'creator',destination:original.destination,amount:original.owner_amount}]
  if(original.partner_destination)legs.push({role:'partner',destination:original.partner_destination,amount:original.partner_amount})
  const record=(leg:Leg,t:Omit<Entry,'reversal'>)=>{
    locked()
    db.exec('INSERT INTO market_transfers(token,role,id,amount,currency) VALUES(?,?,?,?,?)',token,leg.role,t.id,t.amount,t.currency)
  }
  const entry=(leg:Leg)=>db.exec<Entry>('SELECT id,amount,currency,reversal FROM market_transfers WHERE token=? AND role=?',token,leg.role).toArray()[0]
  async function refund(s:MarketSale,charge:string){
    state('refunding')
    for(const leg of legs){
      let t=entry(leg)
      if(!t){
        const recovered=await provider.find(s,charge,leg.role,leg.destination,leg.amount)
        if(!recovered)continue
        record(leg,recovered)
        t=entry(leg)
      }
      if(!t.reversal){
        locked()
        const reversal=await provider.reverse(s,t.id,leg.role,leg.amount)
        locked()
        db.exec('UPDATE market_transfers SET reversal=? WHERE token=? AND role=?',reversal,token,leg.role)
      }
    }
    locked()
    const paidBack=await provider.refund(s,charge)
    storage.transactionSync(()=>{
      locked()
      if(s.fulfilled&&db.exec('SELECT 1 FROM market_grants WHERE token=?',token).toArray().length){
        db.exec(`INSERT INTO lab_claim VALUES(?,?,?,'Stripe refund',?,'refunded')
          ON CONFLICT(buyer,offer) DO UPDATE SET state='refunded'`,crypto.randomUUID(),s.buyer,s.offer,Date.now())
        revokeMarketLicense(db,s.buyer,s.offer)
      }
      db.exec("UPDATE market_sales SET refund=?,state='refunded' WHERE token=?",paidBack,token)
    })
  }
  async function run(){
    const s=locked()
    if(!s.session){
      if(start-s.created>=23*3600000)return state('review')
      const base=sandbox.site+s.return_path+'?market='+token+'&result='
      const {session,url}=await provider.checkout(s,base+'success',base+'cancel')
      locked()
      db.exec("UPDATE market_sales SET session=?,url=?,state='open' WHERE token=?",session,url,token)
      if(!job.cancel)return
    }
    const session=locked().session!
    const receipt=await provider.verify(s,session)
    if(receipt.status!=='paid'){
      if(s.payment||s.state==='refunding')throw Error('Unexpected checkout state')
      if(receipt.status==='open'&&job.cancel){
        await provider.expire(s,session)
        return state('expired')
      }
      return state(receipt.status==='pending'?'processing':receipt.status)
    }
    locked()
    if(s.payment&&(s.payment!==receipt.payment||s.charge!==receipt.charge))throw Error('Payment mismatch')
    db.exec('UPDATE market_sales SET payment=?,charge=?,url=NULL WHERE token=?',receipt.payment,receipt.charge,token)
    if(receipt.disputed||receipt.refunded>0&&receipt.refunded!==s.amount)return state('review')
    if(s.state==='refunding'||receipt.refunded===s.amount)return refund(s,receipt.charge)
    if(s.fulfilled)return state('paid')
    state('processing')
    if(!delivery(s,true)||s.state==='processing'&&s.attempts>=5)return refund(s,receipt.charge)
    for(const leg of legs){
      if(entry(leg))continue
      locked()
      const t=await provider.transfer(s,receipt.charge,leg.role,leg.destination,leg.amount)
      record(leg,t)
    }
    // Recheck terms after the network calls. If delivery became impossible,
    // reverse any completed legs and refund the charge instead of granting
    // different content, charging the wallet or silently changing the split.
    const granted=storage.transactionSync(()=>{
      const current=locked()
      if(!delivery(current,false))return false
      if(!db.exec('SELECT 1 FROM market_grants WHERE token=?',token).toArray().length)throw Error('Missing grant')
      db.exec("UPDATE market_sales SET state='paid',fulfilled=? WHERE token=?",Date.now(),token)
      return true
    })
    if(!granted)await refund(s,receipt.charge)
  }
  let failed=false
  try{
    await run()
  }catch(e){
    failed=true
    // No Stripe objects, customer data, URLs or credentials in logs.
    console.warn('Market reconciliation deferred',read().state,
      e instanceof Error&&/^Stripe marketplace [a-zA-Z _-]+\.$/.test(e.message)?e.message:'unconfirmed')
  }finally{
    const s=read()
    if(s.lease===lease){
      const retry=failed?Date.now()+Math.min(3600000,15000*2**Math.min(s.attempts,8)):
        terminal(s.state)?null:s.state==='open'?Math.max(Date.now()+60000,s.created+86430000):Date.now()+60000
      db.exec('UPDATE market_sales SET lease=0,retry=?,attempts=? WHERE token=? AND lease=?',
        retry,failed?s.attempts+1:0,token,lease)
    }
  }
  if(failed&&job.webhook)return new Response(null,{status:503})
  return publicState(read(),job)
}
