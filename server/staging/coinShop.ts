// Sells coins through Stripe Managed Payments: Stripe is the seller for the
// buyer and takes care of VAT and sales tax, receipts and disputes. It has a
// Stripe account of its own, because Stripe does not offer this to accounts
// that also pay creators through Connect. See docs/coin-payments.md.
//
// Everything a Stripe event says is read again from Stripe before coins move.
import {isSku,offers,type SKU} from '../../src/studioOffers'
import {productionBuild} from '../deploymentTarget'
import {signedEvent} from './billing'
import {sandboxKey} from './stripeSandbox'
import market from './stripeSandbox.json'
import shop from './coinShop.json'
import type {PaidOrder} from './studioCredits'

export const managed='managed'
export const apiVersion=shop.version
/** The price on the page is the price at checkout. VAT comes out of it. */
export const taxIncluded=true
/** What is sold, in Stripe's list of taxable products. An accountant should confirm these. */
export const taxCodes:Record<SKU,string>=shop.taxCodes
export type CoinEnv={JOTCADE_ENV?:string;STUDIO_COINS?:string;COIN_SELLER?:string;COINS_TEST_SECRET?:string;COINS_TEST_SIGNING?:string;COINS_TEST_SETUP?:string}
export type ShopSetup={secret:string;signing:string;account:string;portal:string}

/** Only a test key is accepted. Without a complete setup the earlier checkout stays in use. */
export function coinSetup(env:CoinEnv):ShopSetup|undefined{
  if(productionBuild||env.JOTCADE_ENV==='production'||env.STUDIO_COINS!=='on'||env.COIN_SELLER!==managed)return
  const {COINS_TEST_SECRET:secret='',COINS_TEST_SIGNING:signing='',COINS_TEST_SETUP:setup=''}=env
  if(!/^sk_test_[A-Za-z0-9]+$/.test(secret)||!/^whsec_[A-Za-z0-9+/=]+$/.test(signing))return
  try{
    const {account,portal}=JSON.parse(setup) as {account:unknown;portal:unknown}
    if(typeof account==='string'&&/^acct_[A-Za-z0-9]+$/.test(account)&&account!==market.account&&
      typeof portal==='string'&&/^bpc_[A-Za-z0-9]+$/.test(portal))return {secret,signing,account,portal}
  }catch{/* A broken setup counts as none. */}
}

export type Dispute=''|'open'|'won'|'lost'
/** What Stripe says about a payment right now. `seen` is when the question was asked. */
export type PaymentState={payment:string;refunded:number;dispute:Dispute;seen:number
  /** In the currency of the bank account, which can differ from the price. */
  settled?:{currency:string;amount:number;fee:number;withheld:number}}
export type CoinSale=PaidOrder&{gross:number;tax:number;country:string;state:PaymentState}

type Meta={studio_order?:string;studio_sku?:string;studio_seller?:string}
type Entry={id:string;object:string;livemode:boolean;metadata?:Meta|null}
type Charge=Entry&{amount:number;currency:string;paid:boolean;captured:boolean;created:number;payment_intent:string
  amount_refunded:number;disputed:boolean
  balance_transaction?:{object:string;currency:string;amount:number;fee:number;fee_details?:{type:string;amount:number}[]}|string|null}
type Intent=Entry&{amount:number;currency:string;status:string;latest_charge?:Charge|null}
type Session=Entry&{mode:string;status:string;payment_status:string;currency:string;amount_subtotal:number;amount_total:number
  customer?:string|null;subscription?:string|null;payment_intent?:Intent|null;url?:string|null
  managed_payments?:{enabled?:boolean}|null;total_details?:{amount_tax?:number}|null
  customer_details?:{address?:{country?:string|null}|null}|null}
type Invoice=Entry&{status:string;currency:string;subtotal:number;total:number;amount_paid:number;customer:string
  customer_address?:{country?:string|null}|null;total_taxes?:{amount:number}[]|null
  parent?:{subscription_details?:{metadata?:Meta|null;subscription?:string}|null}|null
  lines?:{data:{period:{start:number;end:number}}[]}
  payments?:{data:{status:string;payment:{type:string;payment_intent?:string}}[]}}
type List<T>={object:string;has_more:boolean;data:T[]}

const uuid=/^[a-f0-9-]{36}$/
const known={session:/^cs_test_[A-Za-z0-9]+$/,invoice:/^in_[A-Za-z0-9]+$/,payment:/^pi_[A-Za-z0-9]+$/,
  customer:/^cus_[A-Za-z0-9]+$/,subscription:/^sub_[A-Za-z0-9]+$/}
export const isPayment=(id:unknown):id is string=>typeof id==='string'&&known.payment.test(id)
const word=(x:unknown)=>typeof x==='string'&&/^[a-z_]{1,60}$/.test(x)?x:'unknown'
const country=(x:unknown)=>typeof x==='string'&&/^[A-Z]{2}$/.test(x)?x:''
const whole=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0

/** The message may be logged. It never holds Stripe's own text, ids or buyer details. */
export class CoinShopError extends Error{
  constructor(readonly step:string,readonly code:string,readonly status=0){
    super('Coin payments: '+step+(status?' refused ('+status+', '+code+')':' '+code))
  }
}
const mismatch='does not match the order'
function check(ok:unknown,step:string):asserts ok{
  if(!ok)throw new CoinShopError(step,mismatch)
}
/** Stripe answered, and the payment is not one of ours. Asking again will not help. */
export const isMismatch=(e:unknown)=>e instanceof CoinShopError&&e.code===mismatch

export class CoinShop{
  private identity?:Promise<boolean>
  /** `now` is when the question starts, so an answer never looks newer than it is. */
  constructor(private readonly setup:ShopSetup,private readonly send:typeof fetch=fetch,private readonly now=Date.now()){}

  private async request<T extends object>(step:string,path:string,data?:Record<string,string>,key?:string):Promise<T>{
    const {send}=this
    this.identity??=sandboxKey(this.setup.secret,send,this.setup.account)
    if(!await this.identity)throw new CoinShopError(step,'cannot reach the test account')
    let response:Response
    try{
      response=await send('https://api.stripe.com/v1/'+path,{method:data?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(10000),
        headers:{Authorization:'Bearer '+this.setup.secret,'Stripe-Version':apiVersion,...(key?{'Idempotency-Key':key}:{})},
        ...(data?{body:new URLSearchParams(data)}:{})})
    }catch{throw new CoinShopError(step,'got no answer')}
    const body=await response.json().catch(()=>null) as (T&{error?:{code?:string;type?:string;param?:string}})|null
    if(!response.ok)throw new CoinShopError(step,word(body?.error?.code??body?.error?.type),response.status)
    if(!body||typeof body!=='object')throw new CoinShopError(step,'got an unreadable answer')
    return body
  }

  /** Opens Stripe's page. `created` keeps a repeated request on the same page. */
  async start({token,sku,customer,created}:{token:string;sku:SKU;customer?:string;created:number}){
    check(uuid.test(token)&&isSku(sku)&&(!customer||known.customer.test(customer)),'checkout')
    const offer=offers[sku],pack=sku==='pack',back=market.site+'/my-games?plans=1',item='line_items[0][price_data]'
    const params:Record<string,string>={
      mode:pack?'payment':'subscription','managed_payments[enabled]':'true',client_reference_id:token,
      success_url:back+'&result=submitted',cancel_url:back+'&result=cancelled',expires_at:String(Math.floor(created/1000)+3600),
      'line_items[0][quantity]':'1',[item+'[currency]']:'usd',[item+'[unit_amount]']:String(offer.amount),
      [item+'[tax_behavior]']:taxIncluded?'inclusive':'exclusive',[item+'[product_data][tax_code]']:taxCodes[sku],
      [item+'[product_data][name]']:pack?'Jotcade · '+offer.coins+' coins':'Jotcade '+offer.name+' · '+offer.coins.toLocaleString('en')+' coins a month',
      ...(pack?{}:{[item+'[recurring][interval]']:'month'}),
      ...(customer?{customer}:pack?{customer_creation:'always'}:{}),
    }
    for(const place of ['metadata',pack?'payment_intent_data[metadata]':'subscription_data[metadata]'])
      Object.assign(params,{[place+'[studio_order]']:token,[place+'[studio_sku]']:sku,[place+'[studio_seller]']:managed})
    const s=await this.request<Session>('checkout','checkout/sessions',params,'coins-'+token)
    // Without this mark we would be the seller, and the VAT would be ours.
    check(s.livemode===false&&s.managed_payments?.enabled===true&&s.metadata?.studio_order===token&&
      typeof s.url==='string'&&new URL(s.url).origin==='https://checkout.stripe.com','checkout')
    return s.url!
  }
  async portal(customer:string){
    check(known.customer.test(customer),'portal')
    const s=await this.request<{livemode:boolean;url:string}>('portal','billing_portal/sessions',{customer,
      configuration:this.setup.portal,return_url:market.site+'/my-games?plans=1'})
    check(s.livemode===false&&new URL(s.url).origin==='https://billing.stripe.com','portal')
    return s.url
  }

  /** A finished one-time purchase, or nothing while it is not paid. */
  async sale(id:string):Promise<CoinSale|undefined>{
    check(known.session.test(id),'purchase')
    const seen=this.now
    const s=await this.request<Session>('purchase','checkout/sessions/'+id+'?expand%5B%5D=payment_intent.latest_charge.balance_transaction')
    const token=s.metadata?.studio_order,sku=s.metadata?.studio_sku,tax=s.total_details?.amount_tax??0
    check(s.object==='checkout.session'&&s.id===id&&s.livemode===false&&s.mode==='payment'&&s.managed_payments?.enabled===true&&
      s.metadata?.studio_seller===managed&&token&&uuid.test(token)&&sku==='pack','purchase')
    if(s.payment_status!=='paid')return
    this.priced('purchase',sku,s.currency,s.amount_subtotal,s.amount_total,tax)
    check(s.status==='complete'&&s.customer&&known.customer.test(s.customer)&&s.payment_intent,'purchase')
    const state=await this.read(s.payment_intent,s.amount_total,seen)
    return {token,sku,receipt:id,customer:s.customer,amount:offers[sku].amount,payment:state.payment,
      at:s.payment_intent.latest_charge!.created*1000,expires:Number.MAX_SAFE_INTEGER,
      gross:s.amount_total,tax,country:country(s.customer_details?.address?.country),state}
  }
  /** One paid month of a plan. */
  async month(id:string):Promise<CoinSale|undefined>{
    check(known.invoice.test(id),'renewal')
    const i=await this.request<Invoice>('renewal','invoices/'+id+'?expand%5B%5D=payments')
    const plan=i.parent?.subscription_details,token=plan?.metadata?.studio_order,sku=plan?.metadata?.studio_sku
    check(i.object==='invoice'&&i.id===id&&i.livemode===false&&plan?.metadata?.studio_seller===managed&&token&&uuid.test(token)&&
      isSku(sku)&&sku!=='pack'&&plan.subscription&&known.subscription.test(plan.subscription)&&known.customer.test(i.customer),'renewal')
    if(i.status!=='paid')return
    const tax=(i.total_taxes??[]).reduce((sum,t)=>sum+t.amount,0),period=i.lines?.data[0]?.period
    this.priced('renewal',sku,i.currency,i.subtotal,i.total,tax)
    const paid=(i.payments?.data??[]).filter(p=>p.status==='paid'&&p.payment.type==='payment_intent')
    check(i.amount_paid===i.total&&paid.length===1&&i.lines?.data.length===1&&period&&whole(period.start)&&whole(period.end)&&
      period.end>period.start&&period.end-period.start<=32*86400,'renewal')
    const state=await this.state(paid[0].payment.payment_intent!,i.total)
    return {token,sku,receipt:id,customer:i.customer,amount:offers[sku].amount,payment:state.payment,subscription:plan.subscription,
      at:period.start*1000,expires:period.end*1000,gross:i.total,tax,country:country(i.customer_address?.country),state}
  }
  /** Refunds, disputes and what Stripe kept of a payment. */
  async state(payment:string,gross?:number):Promise<PaymentState>{
    check(isPayment(payment),'payment')
    const seen=this.now
    return this.read(await this.request<Intent>('payment','payment_intents/'+payment+'?expand%5B%5D=latest_charge.balance_transaction'),gross,seen)
  }
  private async plan(id:string){
    check(known.subscription.test(id),'plan')
    const s=await this.request<Entry&{status:string;cancel_at?:number|null;cancel_at_period_end?:boolean}>('plan','subscriptions/'+id)
    check(s.object==='subscription'&&s.id===id&&s.livemode===false,'plan')
    const ended=s.status==='canceled'||s.status==='incomplete_expired'
    // Stripe's own page sets one or the other, depending on how the plan is billed.
    return {ended,renews:!ended&&!s.cancel_at&&s.cancel_at_period_end!==true}
  }
  /** A plan that is over at Stripe. */
  async ended(id:string){return (await this.plan(id)).ended}
  /** False as soon as the buyer cancels, while the paid month still runs. */
  async renews(id:string){return (await this.plan(id)).renews}
  private priced(step:string,sku:SKU,currency:string,subtotal:number,total:number,tax:number){
    const price=offers[sku].amount
    check(currency==='usd'&&whole(tax)&&tax<total&&(taxIncluded?total===price:subtotal===price&&total===price+tax),step)
  }
  private async read(p:Intent,gross:number|undefined,seen:number):Promise<PaymentState>{
    const c=p.latest_charge
    check(p.object==='payment_intent'&&isPayment(p.id)&&p.livemode===false&&p.status==='succeeded'&&p.currency==='usd'&&
      c&&c.object==='charge'&&c.livemode===false&&c.paid===true&&c.captured===true&&c.payment_intent===p.id&&c.currency==='usd'&&
      c.amount===p.amount&&(gross===undefined||c.amount===gross)&&whole(c.amount_refunded)&&c.amount_refunded<=c.amount&&whole(c.created),'payment')
    let dispute:Dispute=''
    if(c.disputed){
      const found=(await this.request<List<{status:string}>>('dispute','disputes?limit=20&payment_intent='+p.id)).data.map(d=>d.status)
      dispute=found.some(s=>s==='lost'||s==='prevented')?'lost':found.length&&found.every(s=>s==='won'||s==='warning_closed')?'won':'open'
    }
    const b=c.balance_transaction
    const settled=b&&typeof b==='object'&&/^[a-z]{3}$/.test(b.currency)&&whole(b.amount)&&whole(b.fee)?{currency:b.currency,amount:b.amount,fee:b.fee,
      withheld:(b.fee_details??[]).filter(f=>f.type==='withheld_tax').reduce((sum,f)=>sum+f.amount,0)}:undefined
    return {payment:p.id,refunded:c.amount_refunded,dispute,seen,...(settled?{settled}:{})}
  }

  /** Everything of one kind since a moment, newest first. `complete` is false when there was more than fits. */
  async recent<T extends {id:string;created:number}>(kind:'checkout/sessions'|'invoices'|'refunds'|'disputes',since:number,pages=10){
    const filter={'checkout/sessions':'&status=complete',invoices:'&status=paid',refunds:'',disputes:''}[kind],rows:T[]=[]
    for(let page=0;page<pages;page++){
      const list=await this.request<List<T>>('comparison',kind+'?limit=100&created%5Bgte%5D='+Math.floor(since/1000)+filter+
        (rows.length?'&starting_after='+rows.at(-1)!.id:''))
      check(list.object==='list'&&Array.isArray(list.data),'comparison')
      rows.push(...list.data)
      if(!list.has_more||!list.data.length)return {rows,complete:true}
    }
    return {rows,complete:false}
  }
}

type Apply=(data:object)=>Promise<Response>
/** Answers the store's order for a plan or a pack with the address of Stripe's page. */
export async function coinCheckout(setup:ShopSetup,order:{action:string;token:string;sku:SKU;customer?:string;created:number},send:typeof fetch=fetch){
  const shop=new CoinShop(setup,send)
  try{
    return Response.json({url:order.action==='portal'?await shop.portal(order.customer??''):await shop.start(order)})
  }catch(e){
    console.warn(e instanceof CoinShopError?e.message:'Coin payments: checkout failed')
    return Response.json({error:'Could not start checkout. Retry later.'},{status:502})
  }
}

/** Adds to the store's answer whether the plan renews. Without an answer from Stripe the page leaves it out. */
export async function planStatus(setup:ShopSetup,{subscription,...status}:{subscription?:string},send:typeof fetch=fetch){
  if(!subscription)return Response.json(status)
  try{
    return Response.json({...status,renews:await new CoinShop(setup,send).renews(subscription)})
  }catch(e){
    console.warn(e instanceof CoinShopError?e.message:'Coin payments: the plan could not be read')
    return Response.json(status)
  }
}

/** Stripe's messages. Each one only says where to look; the amounts are read from Stripe. */
export async function coinEvent(req:Request,setup:ShopSetup|undefined,apply:Apply,now=Date.now(),send:typeof fetch=fetch):Promise<Response>{
  if(!setup)return new Response(null,{status:404})
  const raw=await signedEvent(req,setup.signing,now)
  if(raw instanceof Response)return raw
  const event=raw as {type?:string;livemode?:boolean;account?:unknown;data?:{object?:Session&{payment_intent?:unknown}}}
  const object=event?.data?.object
  const reject=()=>new Response(null,{status:400}),skip=()=>new Response(null,{status:204})
  if(!object||typeof event.type!=='string'||event.livemode!==false||event.account!==undefined)return reject()
  const shop=new CoinShop(setup,send,now),type=event.type
  const {studio_order:token,studio_sku:sku,studio_seller:seller}=object.metadata??{}
  const ours=seller===managed&&!!token&&uuid.test(token)&&isSku(sku)
  try{
    if(type.startsWith('checkout.session.')){
      if(!ours)return skip()
      if(type==='checkout.session.expired')return object.status==='expired'&&object.payment_status==='unpaid'?apply({action:'expire',token,sku}):reject()
      if(type!=='checkout.session.completed'&&type!=='checkout.session.async_payment_succeeded')return skip()
      if(object.mode==='subscription')return known.subscription.test(object.subscription??'')&&known.customer.test(object.customer??'')?
        apply({action:'link',token,customer:object.customer,subscription:object.subscription}):reject()
      const sale=await shop.sale(object.id)
      return sale?apply({action:'sale',...sale}):skip()
    }
    if(type==='invoice.paid'){
      const sale=await shop.month(object.id)
      return sale?apply({action:'sale',...sale}):skip()
    }
    if(type==='customer.subscription.deleted')return ours&&known.subscription.test(object.id)?apply({action:'cancel',subscription:object.id,token}):skip()
    if(/^(?:charge\.refunded|refund\.|charge\.dispute\.)/.test(type))return isPayment(object.payment_intent)?
      apply({action:'state',...await shop.state(object.payment_intent)}):skip()
    return skip()
  }catch(e){
    console.warn(e instanceof CoinShopError?e.message:'Coin payments: an event failed')
    // Stripe sends it again. The daily comparison also finds it.
    return new Response(null,{status:503})
  }
}
