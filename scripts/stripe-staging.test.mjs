import {test} from 'node:test'
import assert from 'node:assert/strict'
import target from '../server/staging/stripeSandbox.json' with {type:'json'}
import {provision} from './stripe-staging.mjs'
const testKey='sk_test_'+'x'.repeat(32)
function stub({id=target.account,wrongPrice=false,otherEndpoint=false}={}){
  const posts=[]
  const send=async (url,{body,headers,redirect})=>{
    assert.equal(redirect,'error')
    assert.equal(new URL(url).origin,'https://api.stripe.com')
    assert.equal(headers.Authorization,'Bearer '+testKey)
    const path=new URL(url).pathname
    if(path==='/v1/account')return Response.json({id})
    const fixtures={creator:['Creator',1299],pro:['Pro',2999],studio:['Studio',7999],pack:['Extra credits',499]}
    if(path==='/v1/prices'){
      const lookup_key=new URL(url).searchParams.get('lookup_keys[]')
      const sku=lookup_key.split('_')[2]
      return Response.json({data:[{id:'price_'+sku,product:'prod_'+sku,active:true,livemode:false,
        unit_amount:wrongPrice?1:fixtures[sku][1],lookup_key,currency:'usd',
        recurring:sku==='pack'?null:{interval:'month',interval_count:1}}]})
    }
    if(path.startsWith('/v1/products/')){
      const sku=path.split('_')[1]
      return Response.json({name:'Jotcade '+fixtures[sku][0],default_price:'price_'+sku,active:true,livemode:false})
    }
    if(!body)return Response.json({data:otherEndpoint&&path.endsWith('webhook_endpoints')?[{url:'https://example.invalid'}]:[]})
    assert.ok(headers['Idempotency-Key'].startsWith('jotcade-staging-'))
    posts.push(Object.fromEntries(body))
    const get=k=>body.get(k)
    if(path.endsWith('/configurations'))return Response.json({id:'bpc_test',active:true,livemode:false,features:{
      subscription_cancel:{enabled:true,mode:get('features[subscription_cancel][mode]')},payment_method_update:{enabled:true},
      subscription_update:{enabled:false},customer_update:{enabled:false}}})
    if(path.endsWith('/webhook_endpoints'))return Response.json({url:get('url'),status:'enabled',livemode:false,
      secret:'whsec_'+get('metadata[jotcade]'),enabled_events:[...body].filter(([k])=>k.startsWith('enabled_events')).map(([,v])=>v)})
    throw Error('Unexpected provider call')
  }
  return {posts,send}
}
test('no writes with live credentials, another sandbox or foreign endpoints',async()=>{
  let calls=0
  await assert.rejects(provision('sk_live_'+'x'.repeat(32),async()=>{calls++}))
  assert.equal(calls,0)
  for(const opts of [{id:'acct_other'},{otherEndpoint:true}]){
    const {posts,send}=stub(opts)
    await assert.rejects(provision(testKey,send))
    assert.deepEqual(posts,[])
  }
})
test('Jotcade offers, portal and signed destinations are dedicated to staging',async()=>{
  const {posts,send}=stub()
  const result=await provision(testKey,send)
  assert.equal(posts.length,3)
  assert.equal(posts[0]['features[subscription_update][enabled]'],'false')
  assert.deepEqual(Object.values(JSON.parse(result.STRIPE_TEST_CATALOG).prices),['price_creator','price_pro','price_studio','price_pack'])
  assert.deepEqual(posts.slice(-2).map(r=>r.url),['https://staging.jotcade.com/api/billing/studio-webhook','https://staging.jotcade.com/api/billing/webhook'])
  assert.notEqual(result.STUDIO_TEST_SIGNING,result.STRIPE_TEST_SIGNING)
  assert.equal(JSON.parse(result.STRIPE_TEST_CATALOG).account,target.account)
  await assert.rejects(provision(testKey,stub({wrongPrice:true}).send),/Price mismatch/)
})
