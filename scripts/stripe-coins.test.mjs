import {test} from 'node:test'
import assert from 'node:assert/strict'
import market from '../server/staging/stripeSandbox.json' with {type:'json'}
import shop from '../server/staging/coinShop.json' with {type:'json'}
import {clean,keyProblem,owner,provision} from './stripe-coins.mjs'

const key='sk_test_'+'x'.repeat(32),now=Date.UTC(2026,0,5)
function stub({id='acct_coins',country='RO',managed=true,hooks=[]}={}){
  const posts=[]
  const send=async(url,{method,body,headers,redirect})=>{
    const {origin,pathname}=new URL(url)
    assert.equal(origin,'https://api.stripe.com')
    assert.equal(redirect,'error')
    assert.equal(headers['Stripe-Version'],shop.version)
    const path=pathname.slice(3)
    if(path==='/account')return Response.json({id,country})
    if(method==='GET')return Response.json({has_more:false,data:path==='/webhook_endpoints'?hooks:[]})
    posts.push({path,...Object.fromEntries(body)})
    if(path==='/checkout/sessions')return managed===true?Response.json({id:'cs_test_a',livemode:false,managed_payments:{enabled:true}}):
      managed==='ignored'?Response.json({id:'cs_test_a',livemode:false,managed_payments:null}):Response.json({error:{code:'managed_payments_not_enabled',message:'private text'}},{status:400})
    if(path==='/checkout/sessions/cs_test_a/expire')return Response.json({livemode:false})
    if(path==='/billing_portal/configurations')return Response.json({id:'bpc_coins',active:true,livemode:false,features:{
      subscription_cancel:{enabled:true,mode:'at_period_end'},subscription_update:{enabled:false}}})
    if(path==='/webhook_endpoints')return Response.json({id:'we_1',livemode:false,status:'enabled',url:body.get('url'),secret:'whsec_fixture',
      enabled_events:[...body].filter(([k])=>k.startsWith('enabled_events')).map(([,v])=>v)})
    throw Error('Unexpected call')
  }
  return {posts,send}
}
test('refuses a live key, the market account and unsupported countries before any change',async()=>{
  let calls=0
  await assert.rejects(provision('sk_live_'+'x'.repeat(32),async()=>{calls++}))
  assert.equal(calls,0)
  for(const [options,reason] of [[{id:market.account},/separate sandbox/],[{country:'MD'},/business in MD/]]){
    const {posts,send}=stub(options)
    await assert.rejects(provision(key,send,now),reason)
    assert.deepEqual(posts,[])
  }
})
test('explains a wrong key without showing it',async()=>{
  assert.equal(keyProblem(key),undefined)
  for(const [text,reason] of [['',/Nothing was pasted/],['pk_test_'+'x'.repeat(99),/starts with pk_test_\./],['rk_test_'+'x'.repeat(99),/starts with rk_test_\./],
    [key+key,/more than once/],['hello there',/not a Stripe secret key/]]){
    assert.match(keyProblem(text),reason)
    assert.doesNotMatch(keyProblem(text),/xxx|hello/)
  }
  await assert.rejects(provision(key,async()=>Response.json({error:{message:'Invalid API Key provided: '+key}},{status:401}),now),
    e=>/does not accept this key/.test(e.message)&&!e.message.includes('xxx'))
  assert.equal(clean('a '+key+' b sk_test_12***89 c whsec_abc',key),'a [key] b [key] c [key]')
})
test('names the sandbox behind a key and asks for another one when it is not the right one',async()=>{
  const is=(id,name)=>async()=>Response.json({id,settings:{dashboard:{display_name:name}}})
  assert.equal(await owner(key,'acct_coins',is('acct_coins','Coins')),'This key belongs to "Coins" (acct_coins).')
  assert.equal(await owner(key,'',is('acct_coins','')),'This key belongs to a sandbox without a name (acct_coins).')
  for(const [id,expected,reason] of [[market.account,'acct_coins',/"Shop" .*creators' market.* acct_coins\./],[market.account,'',/creators' market/],['acct_other','acct_coins',/"Shop" \(acct_other\)\. Coins need the key of acct_coins/]])
    await assert.rejects(owner(key,expected,is(id,'Shop')),e=>e.again===true&&reason.test(e.message)&&!e.message.includes('xxx'))
  await assert.rejects(owner(key,'',async()=>Response.json({},{status:401})),e=>e.again===true)
  await assert.rejects(owner(key,'',async()=>Response.json({},{status:500})),e=>!e.again)
})
test('stops when Managed Payments is off, without repeating the text of Stripe',async()=>{
  const off=stub({managed:false})
  await assert.rejects(provision(key,off.send,now),e=>/Turn it on/.test(e.message)&&!e.message.includes('private'))
  assert.equal(off.posts.length,1)
  await assert.rejects(provision(key,stub({managed:'ignored'}).send,now),/did not take over/)
})
test('closes the trial page and creates one portal and one webhook',async()=>{
  const {posts,send}=stub(),values=await provision(key,send,now)
  assert.deepEqual(posts.map(p=>p.path),['/checkout/sessions','/checkout/sessions/cs_test_a/expire','/billing_portal/configurations','/webhook_endpoints'])
  assert.equal(posts[3].url,shop.webhook)
  assert.equal(posts[3].api_version,shop.version)
  assert.deepEqual(values,{COINS_TEST_SECRET:key,COINS_TEST_SIGNING:'whsec_fixture',COINS_TEST_SETUP:'{"account":"acct_coins","portal":"bpc_coins"}'})
  const old={id:'we_0',url:shop.webhook,created:now/1000-48*3600}
  await assert.rejects(provision(key,stub({hooks:[old]}).send,now),/already has a webhook/)
})
