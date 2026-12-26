import {validRecipient} from './creatorConnect'
import {sandboxKey} from './stripeSandbox'
import sandbox from './stripeSandbox.json'

// The app ledger is USD cents. Transfers and reversals use the source charge's
// Stripe balance transaction currency, which can differ from both USD and the
// recipient's bank currency. All inputs come from an immutable server order.
export type MarketOrder={token:string;amount:number}
type Role='creator'|'partner'
type Share={id:string;amount:number;currency:string}
type Receipt={status:'expired'|'open'|'pending'}|{status:'paid';payment:string;charge:string;refunded:number;disputed:boolean}
type Entry={object:string;id:string;livemode:boolean;metadata?:{jc_market?:string;jc_role?:Role;jc_usd?:string}}
type Session=Entry&{
  mode:string;status:string;payment_status:string;currency:string;amount_total:number;client_reference_id:string
  url:string;payment_intent?:Intent;subscription?:string;customer?:string|null
}
type Payment=Entry&{
  status:string;currency:string;amount:number;transfer_group:string;customer?:string|null
  application_fee_amount?:number|null;transfer_data?:unknown;invoice?:unknown;on_behalf_of?:unknown
}
type Intent=Payment&{amount_received:number;latest_charge?:Charge}
type Charge=Payment&{
  paid:boolean;captured:boolean;payment_intent:string;amount_captured:number;amount_refunded:number
  refunded:boolean;disputed:boolean;transfer?:string;payment_method_details?:{type:string}
  balance_transaction?:{object:string;source:string;amount:number;currency:string}
}
type List<T>={object:string;has_more:boolean;data:T[]}
type Transfer=Entry&Share&{
  source_transaction:string;transfer_group:string;destination:string;reversed:boolean;amount_reversed:number
  reversals?:List<Reversal>
}
type Reversal=Share&{object:string;transfer:string}
type Refund=Entry&Share&{charge:string;status:string}

const group=(o:MarketOrder)=>'jc_market_'+o.token
const sessionID=/^cs_test_[a-zA-Z0-9]+$/,chargeID=/^ch_[a-zA-Z0-9]+$/,transferID=/^tr_[a-zA-Z0-9]+$/
const safeCodes=new Set([
  'account_invalid','action_blocked','amount_too_large','amount_too_small','api_key_expired','api_error',
  'balance_insufficient','capability_not_active','charge_already_refunded','charge_disputed','country_unsupported',
  'currency_not_supported','idempotency_error','idempotency_key_in_use','invalid_request_error',
  'insufficient_funds','lock_timeout','parameter_invalid_empty',
  'parameter_invalid_integer','parameter_missing','parameter_unknown','payment_method_unactivated',
  'rate_limit','resource_already_exists','resource_missing','transfers_not_allowed','url_invalid',
])
// Callers may log the message only. Never retain Stripe's raw errors, path,
// headers, request IDs, or params, which can all include identifying data.
export class MarketStripeError extends Error{
  constructor(readonly operation:string,readonly code:string,readonly status=0){
    super('Stripe marketplace '+operation+(code==='unconfirmed'?' unconfirmed.':' request failed ('+status+', '+code+').'))
  }
}
function failure(op:string,code:string,status?:number){
  const error=new MarketStripeError(op,code,status)
  console.warn(error.message)
  return error
}
function operation(path:string,post:boolean){
  if(path.startsWith('checkout/'))return post?path.endsWith('/expire')?'expire':'checkout':'verify'
  if(path.startsWith('charges/'))return 'charge'
  if(path.startsWith('refunds'))return post?'refund':'lookup refund'
  if(path.endsWith('/reversals'))return post?'reverse':'lookup reversal'
  return post?'transfer':'lookup transfer'
}
async function responseCode(response:Response){
  try{
    const body=await response.json() as {error?:{code?:string;type?:string}}
    for(const code of [body?.error?.code,body?.error?.type]){
      if(typeof code==='string'&&safeCodes.has(code))return code
    }
  }catch{/* non-JSON response */}
  return 'unknown_error'
}
function check(ok:unknown,op:string):asserts ok{
  if(!ok)throw failure(op,'unconfirmed')
}
function validate(o:MarketOrder){
  check(/^[a-f0-9-]{36}$/.test(o.token)&&Number.isSafeInteger(o.amount)&&o.amount>=50&&o.amount<=99999999,'order')
}
function sameOrigin(raw:string,origin:string){
  try{
    const u=new URL(raw)
    return u.origin===origin&&!u.username&&!u.password
  }catch{return false}
}
function matches(item:Entry,o:MarketOrder,object:string){
  return item.object===object&&item.livemode===false&&item.metadata?.jc_market===o.token
}
function checkSession(s:Session,o:MarketOrder,id?:string){
  check(matches(s,o,'checkout.session')&&sessionID.test(s.id)&&(!id||s.id===id)&&s.client_reference_id===o.token&&
    s.mode==='payment'&&s.currency==='usd'&&s.amount_total===o.amount&&!s.subscription,'session')
}
function samePayment(p:Payment,o:MarketOrder){
  return p.amount===o.amount&&p.currency==='usd'&&p.status==='succeeded'&&p.transfer_group===group(o)&&
    p.application_fee_amount==null&&!p.transfer_data&&!p.invoice&&!p.on_behalf_of
}
function checkCharge(c:Charge,o:MarketOrder,id?:string){
  check(matches(c,o,'charge')&&samePayment(c,o)&&chargeID.test(c.id)&&(!id||c.id===id)&&
    /^pi_[a-zA-Z0-9]+$/.test(c.payment_intent)&&!c.transfer&&c.paid===true&&c.captured===true&&
    c.payment_method_details?.type==='card'&&c.amount_captured===o.amount&&typeof c.disputed==='boolean'&&
    Number.isSafeInteger(c.amount_refunded)&&c.amount_refunded>=0&&c.amount_refunded<=o.amount&&
    c.refunded===(c.amount_refunded===o.amount),'charge')
}
function checkRole(o:MarketOrder,role:Role,amount:number){
  validate(o)
  check((role==='creator'||role==='partner')&&Number.isSafeInteger(amount)&&amount>0&&amount<o.amount,'share')
}
function checkTransfer(t:Transfer,o:MarketOrder,role:Role,amount:number){
  check(matches(t,o,'transfer')&&transferID.test(t.id)&&t.transfer_group===group(o)&&chargeID.test(t.source_transaction)&&
    validRecipient(t.destination)&&t.metadata?.jc_role===role&&t.metadata.jc_usd===String(amount)&&
    Number.isSafeInteger(t.amount)&&t.amount>0&&/^[a-z]{3}$/.test(t.currency)&&
    (t.currency!=='usd'||t.amount===amount),'transfer')
}
function checkList<T>(list:List<T>){
  check(list.object==='list'&&list.has_more===false&&Array.isArray(list.data),'lookup')
  return list.data
}

// Use one instance per request, only after the staging catalog check. No
// provider response, message, or payment/customer details escape on error.
export class MarketStripe{
  private identity?:Promise<boolean>
  constructor(private readonly secret:string,private readonly send:typeof fetch=fetch){}
  private async request<T>(path:string,data?:Record<string,string>,key?:string):Promise<T>{
    this.identity??=sandboxKey(this.secret,this.send)
    check(await this.identity,'sandbox')
    const op=operation(path,!!data)
    let response:Response
    try{
      const send=this.send
      response=await send('https://api.stripe.com/v1/'+path,{
        method:data?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(10000),
        headers:{Authorization:'Bearer '+this.secret,'Stripe-Version':'2024-06-20',...(key?{'Idempotency-Key':key}:{})},
        body:data?new URLSearchParams(data):undefined,
      })
    }catch{throw failure(op,'network_error')}
    if(!response.ok)throw failure(op,await responseCode(response),response.status)
    try{
      const value=await response.json()
      if(!value||typeof value!=='object')throw Error()
      return value as T
    }catch{throw failure(op,'invalid_response',response.status)}
  }
  async checkout(o:MarketOrder,successUrl:string,cancelUrl:string){
    validate(o)
    check(sameOrigin(successUrl,sandbox.site)&&sameOrigin(cancelUrl,sandbox.site),'return URL')
    const s=await this.request<Session>('checkout/sessions',{
      mode:'payment',success_url:successUrl,cancel_url:cancelUrl,client_reference_id:o.token,
      'payment_method_types[0]':'card','metadata[jc_market]':o.token,'payment_intent_data[metadata][jc_market]':o.token,
      'payment_intent_data[transfer_group]':group(o),'line_items[0][quantity]':'1',
      'line_items[0][price_data][product_data][name]':'Jotcade Marketplace · Sandbox purchase',
      'line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(o.amount),
    },group(o)+'_checkout')
    checkSession(s,o)
    check(s.status==='open'&&s.payment_status==='unpaid'&&sameOrigin(s.url,'https://checkout.stripe.com'),'checkout')
    return {session:s.id,url:s.url}
  }
  async verify(o:MarketOrder,session:string):Promise<Receipt>{
    validate(o)
    check(sessionID.test(session),'session')
    const s=await this.request<Session>('checkout/sessions/'+session+'?expand%5B%5D=payment_intent.latest_charge')
    checkSession(s,o,session)
    if(s.payment_status==='unpaid'&&(s.status==='open'||s.status==='expired'))return {status:s.status}
    check(s.status==='complete','session')
    if(s.payment_status==='unpaid')return {status:'pending'}
    const p=s.payment_intent
    check(s.payment_status==='paid'&&p&&matches(p,o,'payment_intent')&&/^pi_[a-zA-Z0-9]+$/.test(p.id)&&
      samePayment(p,o)&&p.amount_received===o.amount&&p.customer===s.customer&&p.latest_charge,'payment')
    const c=p.latest_charge
    checkCharge(c,o)
    check(c.payment_intent===p.id&&c.customer===p.customer,'payment')
    return {status:'paid',payment:p.id,charge:c.id,refunded:c.amount_refunded,disputed:c.disputed}
  }
  async expire(o:MarketOrder,session:string){
    const result=await this.verify(o,session)
    if(result.status==='expired')return
    check(result.status==='open','cancellation')
    const s=await this.request<Session>('checkout/sessions/'+session+'/expire',{},group(o)+'_expire')
    checkSession(s,o,session)
    check(s.status==='expired'&&s.payment_status==='unpaid','cancellation')
  }
  private async charge(o:MarketOrder,id:string){
    validate(o)
    check(chargeID.test(id),'charge')
    const c=await this.request<Charge>('charges/'+id+'?expand%5B%5D=balance_transaction')
    checkCharge(c,o,id)
    return c
  }
  private async lookup(o:MarketOrder,id:string,role:Role,destination:string,amount:number){
    checkRole(o,role,amount)
    check(chargeID.test(id)&&validRecipient(destination),'recipient')
    // A network failure can hide a successful transfer. Check the group even
    // after Stripe may have discarded the original idempotency key.
    const list=await this.request<List<Transfer>>('transfers?transfer_group='+group(o)+'&limit=3')
    const rows=checkList(list)
    const roles=new Set<Role>()
    let found:Transfer|undefined
    for(const t of rows){
      const existing=t.metadata?.jc_role
      check((existing==='creator'||existing==='partner')&&!roles.has(existing)&&t.source_transaction===id,'group')
      roles.add(existing)
      if(existing===role){
        checkTransfer(t,o,role,amount)
        check(t.destination===destination,'recipient')
        found=t
      }else{
        const other=Number(t.metadata?.jc_usd)
        checkRole(o,existing,other)
        checkTransfer(t,o,existing,other)
        check(other+amount<o.amount,'combined shares')
        check(t.destination!==destination,'recipient')
      }
    }
    return found
  }
  async find(o:MarketOrder,id:string,role:Role,destination:string,amount:number):Promise<Share|null>{
    const t=await this.lookup(o,id,role,destination,amount)
    return t?{id:t.id,amount:t.amount,currency:t.currency}:null
  }
  async transfer(o:MarketOrder,id:string,role:Role,destination:string,amount:number):Promise<Share>{
    const existing=await this.lookup(o,id,role,destination,amount)
    const c=await this.charge(o,id),balance=c.balance_transaction
    check(!c.refunded&&!c.amount_refunded&&!c.disputed&&balance?.object==='balance_transaction'&&balance.source===id&&
      /^[a-z]{3}$/.test(balance.currency)&&Number.isSafeInteger(balance.amount)&&balance.amount>0&&
      (balance.currency!=='usd'||balance.amount===o.amount),'settlement')
    const local=Number(BigInt(balance.amount)*BigInt(amount)/BigInt(o.amount))
    check(local>0,'converted share')
    const t=existing??await this.request<Transfer>('transfers',{
      source_transaction:id,transfer_group:group(o),destination,currency:balance.currency,amount:String(local),
      'metadata[jc_market]':o.token,'metadata[jc_role]':role,'metadata[jc_usd]':String(amount),
    },group(o)+'_'+role)
    checkTransfer(t,o,role,amount)
    check(t.amount===local&&t.currency===balance.currency&&t.destination===destination&&t.source_transaction===id&&
      t.reversed===false&&t.amount_reversed===0,'transfer')
    return {id:t.id,amount:t.amount,currency:t.currency}
  }
  async reverse(o:MarketOrder,transfer:string,role:Role,amount:number){
    checkRole(o,role,amount)
    check(transferID.test(transfer),'transfer')
    const t=await this.request<Transfer>('transfers/'+transfer)
    checkTransfer(t,o,role,amount)
    check(t.id===transfer&&((t.reversed===true&&t.amount_reversed===t.amount)||
      (t.reversed===false&&t.amount_reversed===0)),'reversal amount')
    const path='transfers/'+transfer+'/reversals'
    const r=t.reversed?checkList(t.reversals??await this.request<List<Reversal>>(path))[0]:
      await this.request<Reversal>(path,{amount:String(t.amount),'metadata[jc_market]':o.token,'metadata[jc_role]':role},
        group(o)+'_reverse_'+role)
    check(r&&r.object==='transfer_reversal'&&/^trr_[a-zA-Z0-9]+$/.test(r.id)&&r.transfer===transfer&&
      r.currency===t.currency&&r.amount===t.amount,'reversal')
    return r.id
  }
  async refund(o:MarketOrder,id:string){
    const c=await this.charge(o,id)
    check(!c.disputed&&(c.refunded||c.amount_refunded===0),'refund balance')
    // The dashboard may already have refunded this exact charge. Never send
    // another mutation in that case, or infer success from a pending refund.
    const r=c.refunded?checkList(await this.request<List<Refund>>('refunds?charge='+id)).find(row=>row.status==='succeeded'):
      await this.request<Refund>('refunds',{charge:id,amount:String(o.amount),'metadata[jc_market]':o.token},group(o)+'_refund')
    check(r&&r.object==='refund'&&/^re_[a-zA-Z0-9]+$/.test(r.id)&&r.charge===id&&r.amount===o.amount&&
      r.currency==='usd'&&r.status==='succeeded','refund')
    return r.id
  }
}
