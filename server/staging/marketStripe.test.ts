import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {MarketStripe} from './marketStripe'
import sandbox from './stripeSandbox.json'

const token=crypto.randomUUID(),order={token,amount:1000},group='jc_market_'+token
const back=sandbox.site+'/my-games?market='+token,session='cs_test_Market',url='https://checkout.stripe.com/c/pay/'+session
const item={livemode:false,metadata:{jc_market:token}}
const payment={...item,amount:1000,transfer_group:group,currency:'usd',status:'succeeded',customer:null}
const balance={object:'balance_transaction',amount:1000,currency:'usd',source:'ch_Market'}
const charge={...payment,id:'ch_Market',object:'charge',payment_intent:'pi_Market',paid:true,disputed:false,
  payment_method_details:{type:'card'},captured:true,refunded:false,amount_refunded:0,amount_captured:1000,balance_transaction:balance}
const intent={...payment,object:'payment_intent',id:'pi_Market',latest_charge:charge,amount_received:1000}
const checkout={...item,id:session,object:'checkout.session',client_reference_id:token,amount_total:1000,mode:'payment',
  currency:'usd',status:'open',payment_status:'unpaid',customer:null,url}
const paid={...checkout,status:'complete',payment_status:'paid',payment_intent:intent}
const transfer={livemode:false,object:'transfer',id:'tr_Creator',amount:600,currency:'usd',transfer_group:group,
  metadata:{jc_market:token,jc_role:'creator',jc_usd:'600'},source_transaction:charge.id,destination:'acct_Creator',
  amount_reversed:0,reversed:false}
const reversal={object:'transfer_reversal',id:'trr_Creator',transfer:transfer.id,amount:600,currency:'usd'}
const refund={object:'refund',id:'re_Market',charge:charge.id,amount:1000,currency:'usd',status:'succeeded'}
const list=(...data:object[])=>({object:'list',has_more:false,data})

beforeEach(()=>{vi.spyOn(console,'warn').mockImplementation(()=>{})})
afterEach(()=>{vi.restoreAllMocks()})

function setup(replies:object[],secret='sk_test_fake',account=sandbox.account){
  const calls:{url:string;key:string|null;params:URLSearchParams}[]=[]
  const send:typeof fetch=async (url,opt)=>{
    const req=new Request(url,opt),path=req.url.replace('https://api.stripe.com/v1/','')
    expect(req.redirect).toBe('manual')
    expect(req.headers.get('Authorization')).toBe('Bearer '+secret)
    expect(opt?.signal).toBeTruthy()
    const key=req.headers.get('Idempotency-Key')
    const params=new URLSearchParams(await req.text())
    calls.push({url:path,key,params})
    if(path==='account')return Response.json({id:account})
    expect(req.headers.get('Stripe-Version')).toBe('2024-06-20')
    if(req.method==='POST'){
      expect(key).toMatch(/^jc_market_/)
      expect(req.headers.get('Content-Type')).toContain('application/x-www-form-urlencoded')
    }else expect(key).toBeNull()
    const next=replies.shift()
    if(next instanceof Response)return next
    if(!next)throw Error('Unexpected request')
    return Response.json(next)
  }
  return {api:new MarketStripe(secret,send),calls}
}

test('only uses the pinned sandbox and safe return and checkout URLs',async()=>{
  const live=setup([],'sk_live_invalid')
  await expect(live.api.checkout(order,back,back)).rejects.toThrow('sandbox')
  expect(live.calls).toHaveLength(0)
  const other=setup([],undefined,'acct_Other')
  await expect(other.api.verify(order,session)).rejects.toThrow('sandbox')
  expect(other.calls.map(c=>c.url)).toEqual(['account'])
  const bad=setup([{...checkout,url:'https://checkout.stripe.com@wrong.invalid'},Response.redirect('https://wrong.invalid',307)])
  await expect(bad.api.checkout(order,'https://staging.jotcade.com.wrong.invalid',back)).rejects.toThrow('return URL')
  await expect(bad.api.verify(order,'cs_live_market')).rejects.toThrow('session')
  expect(bad.calls).toHaveLength(0)
  await expect(bad.api.checkout(order,back,back)).rejects.toThrow('checkout')
  await expect(bad.api.checkout(order,back,back)).rejects.toThrow('request failed')
  expect(bad.calls).toHaveLength(3)
})

test('logs only the fixed operation, status and recognized error code',async()=>{
  const problem=(code:string)=>Response.json({error:{code,message:'private buyer details',request_log_url:'https://example.invalid/'+token}},
    {status:400,headers:{'request-id':'req_private'}})
  const {api}=setup([transfer,problem('balance_insufficient'),problem('private_'+token)])
  await expect(api.reverse(order,transfer.id,'creator',600)).rejects.toMatchObject({operation:'reverse',code:'balance_insufficient',status:400})
  await expect(api.verify(order,session)).rejects.toThrow('unknown_error')
  expect(vi.mocked(console.warn).mock.calls).toEqual([
    ['Stripe marketplace reverse request failed (400, balance_insufficient).'],
    ['Stripe marketplace verify request failed (400, unknown_error).'],
  ])
})

test('charges once on platform with server price and opaque identifiers only',async()=>{
  const {api,calls}=setup([checkout,checkout,paid])
  for(let i=0;i<2;i++)await expect(api.checkout(order,back,back)).resolves.toEqual({session,url})
  expect(calls[1]).toEqual(calls[2])
  expect(calls[1].key).toBe(group+'_checkout')
  expect(calls[1].url).toBe('checkout/sessions')
  const params=Object.fromEntries(calls[1].params)
  expect(params).toMatchObject({client_reference_id:token,'payment_method_types[0]':'card','metadata[jc_market]':token,
    'payment_intent_data[metadata][jc_market]':token,'payment_intent_data[transfer_group]':group,
    'line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':'1000'})
  expect(JSON.stringify(params)).not.toMatch(/destination|application_fee|customer_email/)
  await expect(api.verify(order,session)).resolves.toEqual({status:'paid',charge:charge.id,payment:intent.id,refunded:0,disputed:false})
  expect(calls[3].url).toBe('checkout/sessions/'+session+'?expand%5B%5D=payment_intent.latest_charge')
})

test('distinguishes open, expired and pending and never expires a paid checkout',async()=>{
  const expired={...checkout,status:'expired'}
  const {api,calls}=setup([checkout,{...checkout,status:'complete'},checkout,expired,expired,paid])
  await expect(api.verify(order,session)).resolves.toEqual({status:'open'})
  await expect(api.verify(order,session)).resolves.toEqual({status:'pending'})
  await api.expire(order,session)
  await api.expire(order,session)
  await expect(api.expire(order,session)).rejects.toThrow('cancellation')
  expect(calls.filter(c=>c.key).map(c=>c.url)).toEqual(['checkout/sessions/'+session+'/expire'])
})

test('binds Checkout, intent and card charge to the exact order',async()=>{
  for(const override of [{id:'cs_test_Wrong'},{client_reference_id:'other'},{livemode:true},{currency:'ron'},{amount_total:999},
    {subscription:'sub_other'},{metadata:{}},{mode:'subscription'}]){
    await expect(setup([{...paid,...override}]).api.verify(order,session)).rejects.toThrow('session')
  }
  for(const override of [{amount_received:998},{transfer_group:'other'},{transfer_data:{}},{application_fee_amount:10},
    {currency:'ron'},{metadata:{}},{customer:'cus_Another'},{status:'processing'},{latest_charge:null},{livemode:true}]){
    await expect(setup([{...paid,payment_intent:{...intent,...override}}]).api.verify(order,session)).rejects.toThrow('payment')
  }
  for(const override of [{payment_intent:'pi_Other'},{disputed:null},{refunded:true},{amount_refunded:-1},{amount_refunded:1001},
    {customer:'cus_Other'},{amount_captured:1},{livemode:true},{transfer:'tr_Else'},{payment_method_details:{type:'ach'}}]){
    await expect(setup([{...paid,payment_intent:{...intent,latest_charge:{...charge,...override}}}]).api.verify(order,session)).rejects.toThrow()
  }
  for(const n of [0,500,1000]){
    const c={...charge,refunded:n===1000,amount_refunded:n,disputed:n===0}
    const {api}=setup([{...paid,payment_intent:{...intent,latest_charge:c}}])
    await expect(api.verify(order,session)).resolves.toMatchObject({status:'paid',disputed:n===0,refunded:n})
  }
})

test('two transfers share the source charge, role keys differ and an unknown outcome reconciles read-only',async()=>{
  const partner={...transfer,id:'tr_Partner',destination:'acct_Partner',amount:200,
    metadata:{...transfer.metadata,jc_role:'partner',jc_usd:'200'}}
  const {api,calls}=setup([list(),charge,transfer,list(transfer),charge,partner,list(transfer,partner),charge,list(transfer,partner)])
  const owner=()=>api.transfer(order,charge.id,'creator',transfer.destination,600)
  await expect(owner()).resolves.toEqual({id:transfer.id,amount:600,currency:'usd'})
  await expect(api.transfer(order,charge.id,'partner',partner.destination,200)).resolves.toEqual({id:partner.id,amount:200,currency:'usd'})
  await expect(owner()).resolves.toMatchObject({id:transfer.id})
  await expect(api.find(order,charge.id,'partner',partner.destination,200)).resolves.toMatchObject({id:partner.id})
  const posts=calls.filter(c=>c.key)
  expect(posts.map(p=>p.key)).toEqual([group+'_creator',group+'_partner'])
  expect(posts.map(p=>p.params.get('amount'))).toEqual(['600','200'])
  for(const p of posts){
    expect(p.url).toBe('transfers')
    expect(Object.fromEntries(p.params)).toMatchObject({source_transaction:charge.id,transfer_group:group,'metadata[jc_market]':token})
  }
})

test('applies the gross settlement ratio once and reverses the exact RON transfer',async()=>{
  const local={...transfer,currency:'ron',amount:2759}
  const undo={...reversal,amount:2759,currency:'ron'}
  const {api,calls}=setup([list(),{...charge,balance_transaction:{...balance,currency:'ron',amount:4599}},local,
    local,undo,{...local,reversed:true,amount_reversed:2759,reversals:list(undo)}])
  await expect(api.transfer(order,charge.id,'creator',transfer.destination,600)).resolves.toEqual({id:local.id,amount:2759,currency:'ron'})
  for(let i=0;i<2;i++)await expect(api.reverse(order,transfer.id,'creator',600)).resolves.toBe(reversal.id)
  const posts=calls.filter(c=>c.key)
  expect(posts.map(p=>p.params.get('amount'))).toEqual(['2759','2759'])
  expect(posts[0].params.get('currency')).toBe('ron')
  expect(posts[1].key).toBe(group+'_reverse_creator')
})

test('stops for unrelated group, partial reversal, wrong destination, missing balance or refunded charge',async()=>{
  const run=(replies:object[])=>setup(replies).api.transfer(order,charge.id,'creator',transfer.destination,600)
  for(const rows of [list({...transfer,destination:'acct_Wrong'}),list({...transfer,metadata:{}}),list(transfer,transfer),
    list({...transfer,source_transaction:'ch_Wrong'}),{...list(),has_more:true}]){
    await expect(run([rows,charge,transfer])).rejects.toThrow()
  }
  for(const change of [{disputed:true},{amount_refunded:1},{balance_transaction:null},{balance_transaction:{...balance,amount:999}}]){
    const {api,calls}=setup([list(),{...charge,...change},transfer])
    await expect(api.transfer(order,charge.id,'creator',transfer.destination,600)).rejects.toThrow('settlement')
    expect(calls.some(c=>c.key)).toBe(false)
  }
  await expect(run([list(),charge,{...transfer,livemode:true}])).rejects.toThrow('transfer')
  await expect(setup([{...transfer,amount_reversed:10}]).api.reverse(order,transfer.id,'creator',600)).rejects.toThrow('reversal amount')
  await expect(setup([transfer]).api.reverse(order,transfer.id,'partner',600)).rejects.toThrow('transfer')
  await expect(setup([]).api.transfer(order,charge.id,'creator',sandbox.account,600)).rejects.toThrow('recipient')
})

test('recovers a successful external refund, and never retries a partial or disputed balance',async()=>{
  const fully={...charge,refunded:true,amount_refunded:1000}
  const {api,calls}=setup([charge,refund,fully,list(refund),{...charge,amount_refunded:1},{...charge,disputed:true}])
  for(let i=0;i<2;i++)await expect(api.refund(order,charge.id)).resolves.toBe(refund.id)
  for(let i=0;i<2;i++)await expect(api.refund(order,charge.id)).rejects.toThrow('refund balance')
  expect(calls.filter(c=>c.key).map(c=>c.key)).toEqual([group+'_refund'])
  for(const row of [{...refund,status:'pending'},{...refund,amount:99},{...refund,charge:'ch_Else'}]){
    await expect(setup([charge,row]).api.refund(order,charge.id)).rejects.toThrow('refund')
  }
})
