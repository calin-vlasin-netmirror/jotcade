import {createHmac} from 'node:crypto'
import {expect,test} from 'vitest'
import {planEvent,stagingCheckout} from './planCheckout'
import sandbox from './stripeSandbox.json'

const catalog={account:sandbox.account,portal:'bpc_test',prices:{pro:'price_pro',studio:'price_studio',creator:'price_creator',pack:'price_pack'}}
const env={STRIPE_TEST_SECRET:'sk_test_mock',STUDIO_TEST_SIGNING:'whsec_market_test',STRIPE_TEST_CATALOG:JSON.stringify(catalog)}
const config=stagingCheckout(env)!
const token=crypto.randomUUID(),metadata={jc_market:token},session='cs_test_Market',payment='pi_Market'
const checkout={id:session,metadata,mode:'payment',currency:'usd',payment_status:'paid',amount_total:525,status:'complete',payment_intent:payment}
const charge={id:'ch_Market',metadata,amount:525,amount_refunded:525,refunded:true,currency:'usd',payment_intent:payment}
const complete='checkout.session.completed',created=1800000000
type Options={override?:object;key?:string;header?:string;age?:number;append?:string;disabled?:boolean;status?:number}

async function deliver(type:string,data:object,opt:Options={}){
  const body=JSON.stringify({type,created,livemode:false,data:{object:data},...opt.override})
  const signature=createHmac('sha256',opt.key??config.signing).update(created+'.'+body).digest('hex')
  const req=new Request(config.site+'/api/billing/studio-webhook',{method:'POST',body:body+(opt.append??''),
    headers:{'stripe-signature':opt.header??'t='+created+',v1='+signature}})
  const applied:object[]=[]
  const res=await planEvent(req,opt.disabled?undefined:config,async value=>{
    applied.push(value)
    return new Response(null,{status:opt.status??204})
  },(created+(opt.age??0))*1000,async()=>{throw Error('Unexpected provider request')})
  return {status:res.status,applied}
}
const rejected={status:400,applied:[]}

test('market checkout events can only trigger an existing session check and propagate a retry',async()=>{
  const applied=[{action:'marketSync',token,session}]
  for(const type of [complete,'checkout.session.async_payment_succeeded','checkout.session.expired']){
    const data=type.endsWith('.expired')?{...checkout,payment_status:'unpaid',status:'expired',payment_intent:null}:checkout
    expect(await deliver(type,data)).toEqual({status:204,applied})
  }
  // No amount, recipient, entitlement or status from the webhook is accepted.
  expect(await deliver(complete,{...checkout,amount_total:1,destination:'acct_Other',owner_amount:1},{status:503}))
    .toEqual({status:503,applied})
  expect(await deliver('checkout.session.created',checkout)).toEqual({status:204,applied:[]})
})

test('invalid, malformed, modified and stale marketplace signatures never reach the store',async()=>{
  for(const opt of [{header:''},{header:'t='+created+',v1=bad'},{key:'whsec_other'},{append:' '},{age:301},{age:-301}]){
    expect(await deliver(complete,checkout,opt)).toEqual(rejected)
  }
  expect(await deliver(complete,checkout,{disabled:true})).toEqual({status:404,applied:[]})
})

test('rejects foreign, live, subscription and mixed-purpose sandbox events',async()=>{
  for(const override of [{livemode:true},{account:'acct_Other'},{created:null},{data:null}]){
    expect(await deliver(complete,checkout,{override})).toEqual(rejected)
  }
  for(const change of [{id:'cs_live_wrong'},{id:'cs_test_../x'},{mode:'subscription'},{subscription:'sub_X'},{currency:'eur'}]){
    expect(await deliver(complete,{...checkout,...change})).toEqual(rejected)
  }
  for(const extra of [{jc_market:'bad'},{studio_order:token},{studio_sku:'pack'},{studio_sponsor:token}]){
    const mixed={...metadata,...extra}
    expect(await deliver(complete,{...checkout,metadata:mixed})).toEqual(rejected)
    expect(await deliver('charge.refunded',{...charge,metadata:mixed})).toEqual(rejected)
  }
})

test('full and partial refunds and disputes reconcile by payment, without granting or reversing credits',async()=>{
  const receipt={status:204,applied:[{action:'marketSync',token,payment}]}
  expect(await deliver('charge.refunded',charge)).toEqual(receipt)
  expect(await deliver('charge.refunded',{...charge,refunded:false,amount_refunded:25})).toEqual(receipt)
  expect(await deliver('charge.dispute.created',{id:'dp_Test',payment_intent:payment,metadata})).toEqual(receipt)
  for(const type of ['charge.refunded','charge.dispute.created']){
    for(const payment_intent of [undefined,'pi_bad/path','in_Wrong']){
      expect(await deliver(type,{...charge,payment_intent})).toEqual(rejected)
    }
  }
  // Stripe disputes may be missing the metadata from the original charge.
  expect(await deliver('charge.dispute.created',{id:'dp_Test',payment_intent:payment}))
    .toEqual({status:204,applied:[{action:'reverse',reference:payment}]})
})
