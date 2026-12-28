import {createHmac} from 'node:crypto'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {afterAll,beforeAll,expect,test} from 'vitest'
import {planEvent,stagingCheckout} from './planCheckout'
import target from './stripeSandbox.json'
import type {PlanStatus,SKU} from '../../src/studioOffers'

// Real webhook verifier and ledger, isolated SQLite database per test and a
// fixed clock for renewals. No provider, network credential or real user.
const initial=Date.UTC(2026,0,1)/1000
const month=31*86400
const config=stagingCheckout({
  STRIPE_TEST_CATALOG:JSON.stringify({account:target.account,portal:'bpc_mock',
    prices:{creator:'price_a',pro:'price_b',studio:'price_c',pack:'price_d'}}),
  STRIPE_TEST_SECRET:'sk_test_fixture',STUDIO_TEST_SIGNING:'whsec_fixture',
})!
let mf:Miniflare
beforeAll(async()=>{
  const script=buildSync({
    bundle:true,write:false,format:'esm',platform:'browser',external:['node:crypto'],
    stdin:{resolveDir:process.cwd(),contents:`
      import {studioOrder,setCreditMode,settleOrder} from './server/staging/studioCredits'
      import {initUsage,reserve,settle} from './server/staging/usage'
      export class Buyer {
        constructor(ctx){ this.storage=ctx.storage; initUsage(this.storage.sql) }
        async fetch(req) {
          const {action,body,now,user,unlimited}=await req.json()
          const db=this.storage.sql
          return this.storage.transactionSync(()=>{
            setCreditMode(db,'test')
            if(action==='receipt')return settleOrder(db,body,'test')
            if(action==='reserve')return Response.json(reserve(db,user,body.id,1,now,'create',unlimited))
            if(action==='settle')return Response.json(settle(db,body.id,body.success,{inputTokens:50,outputTokens:30,cachedTokens:0},now)??null)
            return studioOrder(db,user,body,now,'test',unlimited)
          })
        }
      }
      export default {fetch:(req,env)=>env.DB.getByName(new URL(req.url).pathname).fetch(req)}
    `},
  }).outputFiles[0].text
  mf=new Miniflare(convertV4MiniflareOptions({cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
    durableObjects:{DB:{className:'Buyer',useSQLite:true,unsafeUniqueKey:'subscriptions'}}}))
  await mf.ready
},30000)
afterAll(async()=>{await mf?.dispose()})

function fixture(){
  const url='https://fixture.invalid/'+crypto.randomUUID()
  let time=initial
  async function post(action:string,body:object,user='buyer',unlimited=false){
    const result=await mf.dispatchFetch(url,{method:'POST',body:JSON.stringify({action,body,user,unlimited,now:time*1000})})
    return new Response(await result.text(),{status:result.status})
  }
  async function order(sku:SKU,user='buyer'){
    const response=await post('order',{action:'checkout',sku},user)
    expect(response.status).toBe(200)
    const {token}=await response.json() as {token:string}
    return {studio_order:token,studio_sku:sku}
  }
  async function event(type:string,object:object,status=200){
    const body=JSON.stringify({type,created:time,livemode:false,data:{object}})
    const sign=createHmac('sha256',config.signing).update(time+'.'+body).digest('hex')
    const req=new Request(config.site,{method:'POST',headers:{'stripe-signature':'t='+time+',v1='+sign},body})
    const result=await planEvent(req,config,b=>post('receipt',b),time*1000)
    expect(result.status,type).toBe(status)
  }
  async function build(success:boolean,unlimited=false){
    const id=crypto.randomUUID()
    expect(await (await post('reserve',{id},'buyer',unlimited)).json()).toEqual({ok:true})
    await post('settle',{id,success})
  }
  const state=async(user='buyer',unlimited=false)=>(await post('order',{action:'status'},user,unlimited)).json() as Promise<PlanStatus>
  return {order,event,post,state,build,clock:(seconds:number)=>{time=seconds}}
}
const pack=(metadata:object)=>({id:'cs_test_pack',metadata,currency:'usd',amount_total:499,mode:'payment',
  payment_status:'paid',customer:'cus_A',payment_intent:'pi_A'})
const link=(metadata:object)=>({id:'cs_test_month',metadata,mode:'subscription',customer:'cus_A',subscription:'sub_A'})
const expired=(metadata:object,mode='payment')=>({metadata,id:'cs_test_expired',mode,status:'expired',payment_status:'unpaid'})
function invoice(metadata:object,number:number,amount=1299){
  const start=initial+number*month
  return {id:'in_'+number,status:'paid',subscription:'sub_A',subscription_details:{metadata},currency:'usd',customer:'cus_A',
    amount_paid:amount,payment_intent:'pi_'+number,lines:{data:[{period:{start,end:start+month}}]}}
}

test.each([['creator',1299,20],['pro',2999,60],['studio',7999,160]] as const)(
  '%s grants only paid monthly units, replaces them at renewal and honors the paid term on cancellation',
  async(sku,amount,units)=>{
    const {order,event,state,clock,post}=fixture()
    const metadata=await order(sku)
    const first=invoice(metadata,0,amount)
    await event('checkout.session.completed',link(metadata))
    await event('checkout.session.completed',link(metadata))
    expect(await state()).toMatchObject({credits:0,canManage:true})
    await event('invoice.payment_failed',first,204)
    await event('invoice.paid',{...first,amount_paid:amount-1},400)
    expect((await state()).credits).toBe(0)
    await event('invoice.paid',first)
    await event('invoice.paid',first)
    expect(await state()).toMatchObject({credits:units,plan:sku,expires:(initial+month)*1000})
    expect((await post('order',{action:'checkout',sku})).status).toBe(409)
    clock(initial+month)
    expect((await state()).credits).toBe(0)
    const next=invoice(metadata,1,amount)
    await event('invoice.paid',next)
    await event('invoice.paid',first)
    await event('customer.subscription.deleted',{id:'sub_A',metadata})
    await event('checkout.session.completed',link(metadata))
    const after=await state()
    expect(after.credits).toBe(units)
    expect(after.history).toHaveLength(2)
    clock(initial+2*month)
    expect((await state()).credits).toBe(0)
    expect(await order(sku)).not.toEqual(metadata)
  })

test('open mode leaves grants intact, metering uses free then monthly then non-expiring units and releases a failed build',async()=>{
  const {order,event,state,build,clock}=fixture()
  const purchase=pack(await order('pack'))
  await event('checkout.session.completed',purchase)
  await event('checkout.session.async_payment_succeeded',purchase)
  const details=await order('creator')
  await event('invoice.paid',invoice(details,0))
  await event('checkout.session.completed',link(details))
  await build(true)
  expect((await state()).credits).toBe(30)
  await build(true,true)
  expect(await state('buyer',true)).toMatchObject({credits:30,unlimited:true})
  await build(false)
  expect((await state()).credits).toBe(30)
  await build(true)
  const status=await state()
  expect(status.credits).toBe(29)
  expect(status.history.find(h=>h.sku==='creator')?.remaining).toBe(19)
  expect(status.history.find(h=>h.sku==='pack')?.remaining).toBe(10)
  clock(initial+month)
  expect((await state()).credits).toBe(10)
  await build(true)
  await build(true)
  expect((await state()).credits).toBe(9)
})

test('early full refunds, invoice voids and disputes survive payment retries',async()=>{
  const {order,event,state}=fixture()
  const purchase=pack(await order('pack'))
  await event('charge.refunded',{refunded:true,payment_intent:purchase.payment_intent})
  await event('checkout.session.completed',purchase)
  const first=invoice(await order('creator'),0)
  await event('invoice.paid',first)
  expect((await state()).credits).toBe(20)
  await event('charge.refunded',{refunded:false,invoice:first.id},204)
  expect((await state()).credits).toBe(20)
  await event('charge.dispute.created',{payment_intent:first.payment_intent})
  await event('invoice.voided',first)
  await event('invoice.paid',first)
  expect((await state()).credits).toBe(0)
  expect((await state()).history.every(item=>!!item.voided)).toBe(true)
})

test('only a signed, unpaid expired session releases the matching pending order',async()=>{
  const {order,event,state}=fixture()
  const first=await order('pack')
  const old=expired(first)
  await event('checkout.session.expired',{...old,payment_status:'paid'},400)
  await event('checkout.session.expired',{...old,mode:'subscription'},400)
  expect(await order('pack')).toEqual(first)
  await event('checkout.session.expired',old)
  const retry=await order('pack')
  expect(retry).not.toEqual(first)
  await event('checkout.session.expired',old)
  expect(await order('pack')).toEqual(retry)
  expect((await state()).credits).toBe(0)
  await event('checkout.session.completed',pack(first))
  await event('checkout.session.expired',old)
  await event('checkout.session.completed',pack(first))
  expect((await state()).credits).toBe(10)
})

test('late paid subscription after expiration recovers once and blocks a second plan until cancellation',async()=>{
  const {order,event,state,post,clock}=fixture()
  const first=await order('creator')
  await event('checkout.session.expired',expired(first,'subscription'))
  await event('invoice.paid',invoice(first,0))
  await event('checkout.session.expired',expired(first,'subscription'))
  expect((await state()).credits).toBe(20)
  clock(initial+month)
  expect((await post('order',{action:'checkout',sku:'pro'})).status).toBe(409)
  await event('customer.subscription.deleted',{id:'sub_A',metadata:first})
  expect(await order('pro')).not.toEqual(first)
})

test('reusing an external receipt, payment or subscription across buyers cannot transfer a customer or credit',async()=>{
  const {order,event,state}=fixture()
  const first=pack(await order('pack'))
  await event('checkout.session.completed',first)
  const foreign=pack(await order('pack','other'))
  await event('checkout.session.completed',{...foreign,id:'cs_test_unrelated'},409)
  await event('checkout.session.completed',{...foreign,payment_intent:'pi_other'},409)
  expect(await state('other')).toMatchObject({credits:0,canManage:false})
  await event('checkout.session.completed',{...foreign,id:'cs_test_unrelated',payment_intent:'pi_other',customer:'cus_B'})
  const mine=await order('creator'),other=await order('creator','other')
  await event('checkout.session.completed',link(mine))
  await event('checkout.session.completed',{...link(other),customer:'cus_B'},409)
  await event('invoice.paid',{...invoice(other,0),customer:'cus_B'},409)
  await event('invoice.paid',invoice(mine,0))
  expect((await state()).credits).toBe(30)
  expect((await state('other')).credits).toBe(10)
})
