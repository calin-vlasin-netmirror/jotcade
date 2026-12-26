import {signedEvent} from './billing'
import {isSku,offers,type PlanStatus,type SKU} from '../../src/studioOffers'
import type {PaidOrder} from './studioCredits'
import {sponsorPrice,sponsorFee} from './sponsors'
import {catalog,sandboxKey,type Catalog,type SandboxEnv} from './stripeSandbox'
import {verifyConnectPayment} from './connectPayment'
import {partialRefund} from './connectRefunds'
import sandbox from './stripeSandbox.json'
import type {ConfirmCheckout} from './connectRouting'

export type PlanEnv=SandboxEnv & {STAGING_TEST_MODE?:string;STRIPE_TEST_SECRET?:string;STUDIO_TEST_SIGNING?:string;STRIPE_TEST_DESTINATIONS?:string}
type Checkout={mode:'test'|'live';secret:string;signing:string;site:string;catalog:Catalog}
// The staging worker has no live payment binding. Live credentials belong to a separate deployment and database.
export function stagingCheckout(env:PlanEnv):Checkout|undefined{
  const products=catalog(env)
  if(products&&env.STRIPE_TEST_SECRET?.startsWith('sk_test_')&&env.STUDIO_TEST_SIGNING?.startsWith('whsec_'))
    return {mode:'test',secret:env.STRIPE_TEST_SECRET,signing:env.STUDIO_TEST_SIGNING,site:'https://staging.jotcade.com',catalog:products}
}
export const checkoutMode=(env:PlanEnv):PlanStatus['mode']=>stagingCheckout(env)?.mode??(env.STAGING_TEST_MODE==='open'?'preview':'off')
function valid(c:Checkout){
  return c.signing.startsWith('whsec_')&&c.mode==='test'&&
    c.site==='https://staging.jotcade.com'&&c.secret.startsWith('sk_test_')
}
const reject=()=>new Response(null,{status:400})
const skip=()=>new Response(null,{status:204})
// A lost or delayed webhook must not require a second payment. Read only
// Checkout sessions previously issued to this buyer or this game's owner.
export async function syncSponsor(config:Checkout|undefined,pending:{session:string;token:string},
  settle:(body:object)=>Promise<Response>,send:typeof fetch=fetch){
  const {session,token}=pending
  if(!config||!valid(config)||!/^cs_test_[A-Za-z0-9]+$/.test(session)||!/^[a-f0-9-]{36}$/.test(token))return false
  try{
    if(!await sandboxKey(config.secret,send))return false
    const r=await send('https://api.stripe.com/v1/checkout/sessions/'+session,{
      headers:{Authorization:'Bearer '+config.secret,'Stripe-Version':'2024-06-20'},redirect:'manual',signal:AbortSignal.timeout(5000)})
    if(!r.ok)return false
    const s=await r.json() as StripeObject & {livemode:boolean}
    if(s.id!==session||s.livemode!==false||s.mode!=='payment'||s.subscription||
      s.metadata?.studio_sponsor!==token||s.metadata.studio_order||s.currency!=='usd'||s.amount_total!==sponsorPrice)return false
    if(s.status==='expired'&&s.payment_status==='unpaid')
      return (await settle({action:'sponsorExpire',token})).ok
    if(s.status!=='complete'||s.payment_status!=='paid'||!s.payment_intent||!s.customer)return false
    const receipt=await verifyConnectPayment(config.secret,{payment:s.payment_intent,customer:s.customer,
      sponsor:token,amount:sponsorPrice,fee:sponsorFee},send)
    if(receipt instanceof Response||!receipt.capturedAt)return false
    return (await settle({action:'sponsor',token,at:receipt.capturedAt,payment:s.payment_intent,
      amount:sponsorPrice,...receipt})).ok
  }catch{return false}
}
type Order={action:string;sku:SKU;customer?:string;created:number;token:string;slug?:string;destination?:string}
export async function checkout(config:Checkout|undefined,internal:Response,send:typeof fetch=fetch,confirm?:ConfirmCheckout){
  if(!internal.ok)return internal
  const data=await internal.json() as Order
  if(!data.action)return Response.json(data)
  if(!config||!valid(config))return reject()
  const {action,token,sku,customer,created}=data
  const portal=action==='portal'
  const sponsor=action==='sponsor'
  if(sponsor?(!data.destination?.match(/^acct_[A-Za-z0-9]+$/)||data.destination===sandbox.account||
      !data.slug?.match(/^[a-z0-9-]+$/)||!token?.match(/^[a-f0-9-]{36}$/)):
     portal?!customer:!isSku(sku)||!token||action!=='checkout')return reject()
  const back=config.site+(sponsor?'/play/'+data.slug+'?sponsor=1':'/my-games?plans=1')
  const params=new URLSearchParams(customer?{customer}:{})
  if(!await sandboxKey(config.secret,send))return Response.json({error:'Checkout sandbox unavailable.'},{status:503})
  if(portal){
    params.set('return_url',back)
    params.set('configuration',config.catalog.portal)
  }
  else{
    const pack=sponsor||sku==='pack'
    params.set('mode',pack?'payment':'subscription')
    params.set('success_url',back+'&result=submitted')
    params.set('cancel_url',back+'&result=cancelled')
    params.set('expires_at',String(Math.floor(created/1000)+3600))
    if(sponsor){
      params.set('line_items[0][price_data][currency]','usd')
      params.set('line_items[0][price_data][unit_amount]',String(sponsorPrice))
      params.set('line_items[0][price_data][product_data][name]','Sponsor '+data.slug+' for seven days')
    }else params.set('line_items[0][price]',config.catalog.prices[sku])
    params.set('line_items[0][quantity]','1')
    if(pack&&!customer)params.set('customer_creation','always')
    if(sponsor){
      params.set('payment_method_types[0]','card')
      params.set('payment_intent_data[application_fee_amount]',String(sponsorFee))
      params.set('payment_intent_data[transfer_data][destination]',data.destination!)
      params.set('payment_intent_data[metadata][studio_sponsor]',token)
      params.set('metadata[studio_sponsor]',token)
    }else for(const key of pack?['metadata']:['metadata','subscription_data[metadata]']){
      params.set(key+'[studio_order]',token)
      params.set(key+'[studio_sku]',sku)
    }
  }
  const response=await send('https://api.stripe.com/v1/'+(portal?'billing_portal':'checkout')+'/sessions',{
    method:'POST',redirect:'manual',headers:{Authorization:'Bearer '+config.secret,
      ...(sponsor?{'Stripe-Version':'2024-06-20'}:{}),...portal?{}:{'Idempotency-Key':'studio-'+token}},
    body:params,signal:AbortSignal.timeout(10000)})
  if(response.ok){
    const session=await response.json() as {id?:string;url?:string;livemode?:boolean}
    if(session.url&&session.livemode===(config.mode==='live')&&new URL(session.url).origin===(portal?'https://billing.stripe.com':'https://checkout.stripe.com')){
      if(sponsor&&confirm&&(!session.id||!(await confirm({token,session:session.id})).ok))
        return Response.json({error:'Could not reserve the sponsorship.'},{status:502})
      return Response.json({url:session.url})
    }
  }
  return Response.json({error:'Could not start checkout. Retry later.'},{status:502})
}

type Meta={studio_order?:string;studio_sku?:string;studio_sponsor?:string;jc_market?:string}
type Details={metadata?:Meta;subscription?:string}
type StripeObject={
  metadata?:Meta;id?:string;amount_total?:number;amount_paid?:number;currency?:string;payment_status?:string;
  status?:string;customer?:string;subscription?:string;payment_intent?:string;mode?:string;invoice?:string;refunded?:boolean;
  subscription_details?:Details;parent?:{subscription_details?:Details};lines?:{data?:{period?:{start:number;end:number}}[]}
}
export async function planEvent(req:Request,config:Checkout|undefined,apply:(receipt:object)=>Promise<Response>,now=Date.now(),send:typeof fetch=fetch){
  if(!config||!valid(config))return new Response(null,{status:404})
  const raw=await signedEvent(req,config.signing,now)
  if(raw instanceof Response)return raw
  const event=raw as {account?:unknown;created:number;type:string;livemode:boolean;data:{object:StripeObject}}
  if(!Number.isSafeInteger(event?.created)||typeof event.type!=='string'||event.account!==undefined||event.livemode!==(config.mode==='live')||!event.data?.object)return reject()
  const obj=event.data.object
  const details=obj.parent?.subscription_details??obj.subscription_details
  const meta=event.type==='invoice.paid'?details?.metadata:obj.metadata
  const token=meta?.studio_order,sku=meta?.studio_sku
  // A signed event only wakes an existing reservation. The store re-reads
  // Checkout, the intent and the charge before delivery or reversal.
  if(meta?.jc_market){
    if(token||sku||meta.studio_sponsor||!/^[a-f0-9-]{36}$/.test(meta.jc_market))return reject()
    if(event.type==='charge.refunded'||event.type==='charge.dispute.created')
      return typeof obj.payment_intent==='string'&&/^pi_[A-Za-z0-9]+$/.test(obj.payment_intent)?
        apply({action:'marketSync',token:meta.jc_market,payment:obj.payment_intent}):reject()
    if(!['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.expired'].includes(event.type))return skip()
    if(typeof obj.id!=='string'||!/^cs_test_[A-Za-z0-9]+$/.test(obj.id)||obj.mode!=='payment'||obj.subscription||obj.currency!=='usd')return reject()
    return apply({action:'marketSync',token:meta.jc_market,session:obj.id})
  }
  if(['charge.refunded','charge.dispute.created','invoice.voided'].includes(event.type)){
    if(event.type==='charge.refunded'&&obj.refunded!==true)
      return !token&&!sku&&meta?.studio_sponsor&&!obj.invoice?partialRefund(obj,'sponsor',apply):skip()
    const reference=event.type==='invoice.voided'?obj.id:obj.invoice??obj.payment_intent
    return reference&&/^(pi|in)_[a-zA-Z0-9]+$/.test(reference)?apply({action:'reverse',reference}):skip()
  }
  if(meta?.studio_sponsor&&event.type.startsWith('checkout.session.')){
    const sponsor=meta.studio_sponsor
    if(token||sku||!/^[a-f0-9-]{36}$/.test(sponsor)||obj.mode!=='payment'||obj.subscription||
      !obj.id?.startsWith('cs_test_')||obj.currency!=='usd'||obj.amount_total!==sponsorPrice)return reject()
    if(event.type==='checkout.session.expired'){
      if(obj.status!=='expired'||obj.payment_status!=='unpaid')return reject()
      return apply({action:'sponsorExpire',token:sponsor})
    }
    if(!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)||obj.payment_status!=='paid')return skip()
    if(obj.status!=='complete'||!obj.customer||!obj.payment_intent)return reject()
    const verified=await verifyConnectPayment(config.secret,{payment:obj.payment_intent,amount:sponsorPrice,
      fee:sponsorFee,customer:obj.customer,sponsor},send)
    if(verified instanceof Response)return verified
    return apply({action:'sponsor',token:sponsor,at:event.created*1000,amount:sponsorPrice,payment:obj.payment_intent,...verified})
  }
  if(!token)return skip()
  if(!/^[a-f0-9-]{36}$/.test(token)||!isSku(sku))return reject()
  if(event.type==='checkout.session.expired'){
    if(obj.status!=='expired'||obj.payment_status!=='unpaid'||obj.subscription||
       obj.mode!==(sku==='pack'?'payment':'subscription')||!obj.id?.startsWith('cs_test_'))return reject()
    return apply({action:'expire',token,sku})
  }
  if(event.type==='customer.subscription.deleted'&&obj.id?.startsWith('sub_'))return apply({action:'cancel',subscription:obj.id,token})
  const pack=sku==='pack'
  if(!pack&&event.type==='checkout.session.completed'&&obj.mode==='subscription'&&
     obj.subscription?.match(/^sub_[A-Za-z0-9]+$/)&&obj.customer?.match(/^cus_[A-Za-z0-9]+$/))
    return apply({action:'link',token,customer:obj.customer,subscription:obj.subscription})
  if(pack?!['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type):event.type!=='invoice.paid')return skip()
  if(pack&&obj.payment_status!=='paid')return skip()
  const amount=pack?obj.amount_total:obj.amount_paid
  const customer=obj.customer
  if(!customer?.match(/^cus_[A-Za-z0-9]+$/)||!obj.id||obj.currency!=='usd'||amount!==offers[sku].amount)return reject()
  const receipt:PaidOrder={token,sku,receipt:obj.id,at:event.created*1000,customer,amount,expires:Number.MAX_SAFE_INTEGER}
  if(pack){
    if(obj.mode!=='payment'||!obj.id.startsWith(config.mode==='test'?'cs_test_':'cs_live_')||!obj.payment_intent?.match(/^pi_[A-Za-z0-9]+$/))return reject()
    receipt.payment=obj.payment_intent
  }else{
    const sub=details?.subscription??obj.subscription
    const period=obj.lines?.data?.[0]?.period
    if(!sub?.match(/^sub_[A-Za-z0-9]+$/)||obj.status!=='paid'||!obj.id.startsWith('in_')||!period||
      obj.lines?.data?.length!==1||!Number.isSafeInteger(period.end)||!Number.isSafeInteger(period.start)||
      period.end<=period.start||period.end-period.start>32*86400)return reject()
    receipt.subscription=sub
    receipt.at=period.start*1000
    receipt.expires=period.end*1000
    if(obj.payment_intent)receipt.payment=obj.payment_intent
  }
  return apply(receipt)
}
