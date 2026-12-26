import {createHmac} from 'node:crypto'
import {expect,test} from 'vitest'
import {checkout,planEvent,stagingCheckout,syncSponsor} from './planCheckout'

import target from './stripeSandbox.json'
const catalog={account:target.account,portal:'bpc_test',prices:{pro:'price_pro',studio:'price_studio',creator:'price_creator',pack:'price_pack'}}
const env={STRIPE_TEST_CATALOG:JSON.stringify(catalog),STRIPE_TEST_SECRET:'sk_test_fake',STUDIO_TEST_SIGNING:'whsec_fake'}
const config=stagingCheckout(env)!
const token=crypto.randomUUID(),created=1800000000
const meta={studio_order:token,studio_sku:'pack'}
async function event(type:string,obj:object,change:object={},valid=true,send:typeof fetch=async()=>{throw Error('Unexpected network request')}){
  const body=JSON.stringify({type,created,data:{object:obj},livemode:false,...change})
  const signature=createHmac('sha256',valid?config.signing:'wrong').update(created+'.'+body).digest('hex')
  return planEvent(new Request(config.site,{method:'POST',headers:{'stripe-signature':'t='+created+',v1='+signature},body}),
    config,async data=>Response.json(data),created*1000,send)
}

test('studio checkout price is server owned, and live keys and redirect targets cannot cross into staging',async()=>{
  expect(stagingCheckout({...env,STRIPE_TEST_SECRET:'sk_live_example'})).toBeUndefined()
  expect(stagingCheckout({...env,JOTCADE_ENV:'production'})).toBeUndefined()
  expect(stagingCheckout({...env,STRIPE_TEST_CATALOG:'{}'})).toBeUndefined()
  const plan=()=>Response.json({action:'checkout',token,sku:'pro',amount:1,created:created*1000})
  const mismatch=await checkout(config,plan(),async (url,options)=>{
    expect(url).toBe('https://api.stripe.com/v1/account')
    expect(options?.body).toBeUndefined()
    return Response.json({id:'acct_other'})
  })
  expect(mismatch.status).toBe(503)
  const r=await checkout(config,plan(),async (url,options)=>{
    if(String(url).endsWith('/account'))return Response.json({id:target.account})
    const body=options!.body as URLSearchParams
    expect(body.get('line_items[0][price]')).toBe('price_pro')
    expect(body.get('subscription_data[metadata][studio_order]')).toBe(token)
    expect(body.get('mode')).toBe('subscription')
    return Response.json({url:'https://checkout.stripe.com/pay',livemode:false})
  })
  expect(await r.json()).toEqual({url:'https://checkout.stripe.com/pay'})
  expect((await checkout(config,plan(),async()=>Response.json({id:target.account,url:'https://example.org',livemode:false}))).status).toBe(502)
  expect((await checkout({...config,mode:'live'},plan())).status).toBe(400)
})

test('only authenticated fully paid orders and paid invoice renewals can post credits',async()=>{
  const type='checkout.session.completed'
  const obj={metadata:meta,mode:'payment',currency:'usd',payment_status:'paid',customer:'cus_one',payment_intent:'pi_one',amount_total:499,id:'cs_test_one'}
  expect((await event(type,obj,{},false)).status).toBe(400)
  expect((await event(type,obj,{livemode:true})).status).toBe(400)
  expect((await event(type,obj,{account:'acct_unexpected'})).status).toBe(400)
  expect((await event(type,{...obj,payment_status:'unpaid'})).status).toBe(204)
  expect((await event(type,{...obj,amount_total:1})).status).toBe(400)
  expect(await (await event(type,obj)).json()).toMatchObject({sku:'pack',payment:'pi_one',amount:499,token})
  const details={metadata:{...meta,studio_sku:'creator'},subscription:'sub_new'}
  const invoice={id:'in_one',status:'paid',amount_paid:1299,currency:'usd',customer:'cus_one',
    parent:{subscription_details:details},lines:{data:[{period:{start:created,end:created+86400*30}}]}}
  expect(await (await event('invoice.paid',invoice)).json()).toMatchObject({sku:'creator',subscription:'sub_new',expires:(created+86400*30)*1000})
  expect((await event('invoice.payment_failed',invoice)).status).toBe(204)
  expect((await event('charge.refunded',{payment_intent:'pi_one',refunded:false})).status).toBe(204)
  expect(await (await event('charge.refunded',{payment_intent:'pi_one',refunded:true})).json()).toEqual({action:'reverse',reference:'pi_one'})
})

test('sponsorship uses a server-selected Connect recipient and a 20% fee with a separate receipt type',async()=>{
  const order=Response.json({action:'sponsor',token,slug:'jade-run',destination:'acct_creator',created:created*1000})
  const r=await checkout(config,order,async (url,options)=>{
    if(String(url).endsWith('/account'))return Response.json({id:target.account})
    const body=options!.body as URLSearchParams
    expect(body.get('line_items[0][price_data][unit_amount]')).toBe('2500')
    expect(body.get('payment_intent_data[application_fee_amount]')).toBe('500')
    expect(body.get('payment_intent_data[transfer_data][destination]')).toBe('acct_creator')
    expect(body.get('metadata[studio_order]')).toBeNull()
    expect(body.get('metadata[studio_sponsor]')).toBe(token)
    expect(body.get('payment_intent_data[metadata][studio_sponsor]')).toBe(token)
    expect(body.get('success_url')).toBe(target.site+'/play/jade-run?sponsor=1&result=submitted')
    expect(new Headers(options?.headers).get('Idempotency-Key')).toBe('studio-'+token)
    return Response.json({id:'cs_test_sponsor',url:'https://checkout.stripe.com/pay',livemode:false})
  },async receipt=>{
    expect(receipt).toEqual({token,session:'cs_test_sponsor'})
    return Response.json({ok:true})
  })
  expect(r.ok).toBe(true)
})

const sponsor={metadata:{studio_sponsor:token},mode:'payment',currency:'usd',payment_status:'paid',payment_intent:'pi_one',
  amount_total:2500,id:'cs_test_sponsor',customer:'cus_test',status:'complete'}
const payment={id:'pi_one',amount:2500,amount_received:2500,application_fee_amount:500,transfer_data:{destination:'acct_creator'},
  metadata:sponsor.metadata,status:'succeeded',customer:'cus_test',livemode:false,currency:'usd'}
const charge={...payment,id:'ch_test',amount_captured:2500,payment_intent:'pi_one',refunded:false,paid:true,transfer:'tr_sponsor'}
const complete='checkout.session.completed'
test('signed sponsor partial refund snapshots never affect Studio grants or Club invoices',async()=>{
  const partial={...charge,amount_refunded:525}
  const post=(change:object={},valid=true)=>event('charge.refunded',{...partial,...change},{},valid)
  expect(await (await post()).json()).toEqual({action:'connectRefund',payment:'pi_one',amount:2500,transfer:'tr_sponsor',refunded:525})
  expect((await post({},false)).status).toBe(400)
  expect((await post({amount_refunded:2501})).status).toBe(400)
  for(const change of [{invoice:'in_other'},{metadata:meta},{metadata:{}},{transfer_data:null},{currency:'eur'},{livemode:true}])
    expect((await post(change)).status).toBe(204)
})
const provider=(intent:object={},latest:object={}):typeof fetch=>async(url,opts)=>{
  if(String(url).endsWith('/account'))return Response.json({id:target.account})
  const path=new URL(String(url))
  expect(path.origin+path.pathname).toBe('https://api.stripe.com/v1/payment_intents/pi_one')
  expect(path.searchParams.get('expand[]')).toBe('latest_charge')
  expect(opts?.redirect).toBe('manual')
  expect(new Headers(opts?.headers).get('Stripe-Version')).toBe('2024-06-20')
  return Response.json({...payment,latest_charge:{...charge,...latest},...intent})
}
test('a late webhook can be recovered only from the issued session and a verified destination charge',async()=>{
  const settled:object[]=[]
  const run=(change:object={},latest:object={})=>syncSponsor(config,{session:sponsor.id,token},
    async r=>{settled.push(r);return Response.json({ok:true})},async(url,opts)=>{
      if(String(url).endsWith('/checkout/sessions/'+sponsor.id))return Response.json({...sponsor,livemode:false,...change})
      return provider({},{created,...latest})(url,opts)
    })
  for(const change of [{id:'cs_test_other'},{livemode:true},{status:'open'},{payment_status:'unpaid'},
    {amount_total:1},{metadata:{studio_sponsor:crypto.randomUUID()}}])expect(await run(change)).toBe(false)
  expect(await run({},{transfer:null})).toBe(false)
  expect(settled).toHaveLength(0)
  expect(await run()).toBe(true)
  expect(settled[0]).toMatchObject({action:'sponsor',token,payment:'pi_one',transfer:'tr_sponsor',at:created*1000})
  expect(await run({status:'expired',payment_status:'unpaid',customer:null,payment_intent:null})).toBe(true)
  expect(settled[1]).toEqual({action:'sponsorExpire',token})
})
test('verified destination charges settle only the signed sponsorship, including prior full refunds',async()=>{
  const settle=(obj:object={},latest:object={})=>event(complete,{...sponsor,...obj},{},true,provider({},latest))
  const result={action:'sponsor',amount:2500,token,destination:'acct_creator',payment:'pi_one',transfer:'tr_sponsor',refunded:false}
  expect(await (await settle()).json()).toMatchObject(result)
  expect(await (await settle({},{refunded:true})).json()).toMatchObject({...result,refunded:true})
  expect(await (await settle({},{amount_refunded:125})).json()).toMatchObject({...result,partial:125})
  expect((await settle({amount_total:1})).status).toBe(400)
  expect((await settle({customer:'cus_other'})).status).toBe(400)
  expect((await settle({metadata:{...sponsor.metadata,...meta}})).status).toBe(400)
  expect((await settle({payment_status:'unpaid'})).status).toBe(204)
  expect((await event(complete,sponsor,{},false,provider())).status).toBe(400)
  const expired={...sponsor,status:'expired',payment_status:'unpaid',payment_intent:null,customer:null}
  expect(await (await event('checkout.session.expired',expired)).json()).toEqual({action:'sponsorExpire',token})
  expect((await event('checkout.session.expired',sponsor)).status).toBe(400)
})
test('incomplete provider data retries, foreign payments or incorrect fees cannot post earnings',async()=>{
  const receipt=(send:typeof fetch)=>event(complete,sponsor,{},true,send)
  expect((await receipt(async()=>Response.json({id:'acct_other'}))).status).toBe(503)
  expect((await receipt(provider({latest_charge:null}))).status).toBe(503)
  expect((await receipt(provider({},{transfer:null}))).status).toBe(503)
  for(const change of [{livemode:true},{id:'pi_other'},{application_fee_amount:499},{amount_received:1},
    {metadata:{studio_sponsor:crypto.randomUUID()}},{transfer_data:{destination:target.account}}]){
    expect((await receipt(provider(change))).status).toBe(400)
  }
  for(const change of [{livemode:true},{application_fee_amount:1},{amount_captured:1},{payment_intent:'pi_other'},
    {paid:false},{currency:'eur'},{transfer_data:{destination:'acct_other'}}]){
    expect((await receipt(provider({},change))).status).toBe(400)
  }
})
