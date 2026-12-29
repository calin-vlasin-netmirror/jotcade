// Local only. Buys coins in the real page and the real Workers, with a stand-in
// for Stripe, then gives the money back. Needs a staging build and dry-run bundles.
// node scripts/coin-shop-local.mjs [--screenshots]
import assert from 'node:assert/strict'
import {createHmac,randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {Response} from 'miniflare'
import {creativeLocal} from './creative-local.mjs'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const pictures=process.argv.includes('--screenshots'),shots='.tmp/coin-shop/',issues=[]
mkdirSync(shots,{recursive:true})
const charge={id:'ch_1',object:'charge',livemode:false,amount:499,currency:'usd',paid:true,captured:true,created:Math.floor(Date.now()/1000)-5,payment_intent:'pi_1',
  amount_refunded:0,disputed:false,balance_transaction:{object:'balance_transaction',currency:'eur',amount:449,fee:134,fee_details:[{type:'withheld_tax',amount:78}]}}
const intent={id:'pi_1',object:'payment_intent',livemode:false,amount:499,currency:'usd',status:'succeeded',latest_charge:charge}
let session
const stripe=async request=>{
  const {origin,pathname}=new URL(request.url)
  if(origin!=='https://api.stripe.com'||request.headers.get('Authorization')!=='Bearer sk_test_coins'){issues.push('Unexpected request');return new Response(null,{status:403})}
  if(pathname==='/v1/account')return Response.json({id:'acct_coins'})
  if(pathname==='/v1/checkout/sessions'){
    const body=new URLSearchParams(await request.text())
    session={id:'cs_test_1',object:'checkout.session',livemode:false,mode:body.get('mode'),status:'open',payment_status:'unpaid',currency:'usd',amount_subtotal:499,amount_total:499,
      managed_payments:{enabled:body.get('managed_payments[enabled]')==='true'},metadata:{studio_order:body.get('metadata[studio_order]'),studio_sku:body.get('metadata[studio_sku]'),studio_seller:body.get('metadata[studio_seller]')},
      url:'https://checkout.stripe.com/c/pay/cs_test_1'}
    return Response.json(session)
  }
  if(pathname==='/v1/checkout/sessions/cs_test_1')return Response.json({...session,payment_intent:intent})
  if(pathname==='/v1/payment_intents/pi_1')return Response.json(intent)
  issues.push('Unexpected path '+pathname)
  return new Response(null,{status:404})
}
const {local,origin}=await creativeLocal(()=>new Response(null,{status:500}),issues,{outbound:stripe,site:{STAGING_ACCESS:'public',STUDIO_COINS:'on',COIN_SELLER:'managed',
  COINS_TEST_SECRET:'sk_test_coins',COINS_TEST_SIGNING:'whsec_coins',COINS_TEST_SETUP:'{"account":"acct_coins","portal":"bpc_coins"}'}})
const browser=await chromium.launch()
try{
  const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,locale:'ro-RO',serviceWorkers:'block',viewport:{width:1280,height:900}})
  await context.addInitScript(()=>{localStorage['jotcade.language']??='ro'})
  await context.route('https://checkout.stripe.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Stripe</h1>'}))
  const post=(path,data,headers={})=>context.request.post(path,{data,headers:{Origin:origin,...headers}})
  assert((await post('/api/signup',{username:'buyer_'+randomUUID().slice(0,6),password:randomUUID()})).ok())
  const page=await context.newPage()
  page.on('pageerror',e=>issues.push(e.message))
  await page.goto('/my-games?plans=1')
  await page.getByText('Prețul include deja TVA-ul.').waitFor()
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  if(pictures)await page.screenshot({path:shots+'offers.png'})
  await page.locator('dialog .plan-grid > div').filter({hasText:'$4.99'}).getByRole('button').click()
  await page.waitForURL('https://checkout.stripe.com/**')

  const tell=async(type,object,signing='whsec_coins')=>{
    const t=Math.floor(Date.now()/1000),body=JSON.stringify({type,livemode:false,created:t,data:{object}})
    return (await context.request.post('/api/billing/coins-webhook',{data:Buffer.from(body),headers:{'Content-Type':'application/json',
      'Stripe-Signature':'t='+t+',v1='+createHmac('sha256',signing).update(t+'.'+body).digest('hex')}})).status()
  }
  const paid=async()=>(await (await post('/api/creator/plans',{action:'status'})).json()).coins.paid
  assert.equal(await paid(),0)
  Object.assign(session,{status:'complete',payment_status:'paid',customer:'cus_1',total_details:{amount_tax:87},customer_details:{address:{country:'RO'}}})
  assert.equal(await tell('checkout.session.completed',session,'whsec_wrong'),400)
  assert.equal(await tell('checkout.session.completed',session),200)
  assert.equal(await paid(),500)
  await page.goto('/my-games?plans=1&result=submitted')
  await page.locator('.coin-balance').getByText('500 cumpărate').waitFor().catch(()=>issues.push('The bought coins are not on the page'))
  if(pictures)await page.screenshot({path:shots+'bought.png'})
  charge.amount_refunded=499
  assert.equal(await tell('charge.refunded',charge),200)
  assert.equal(await paid(),0)
  assert.deepEqual(issues,[])
  console.log('Coin shop passed: offer, checkout, confirmed payment, refund.')
}finally{
  await browser.close()
  await local.dispose()
}
