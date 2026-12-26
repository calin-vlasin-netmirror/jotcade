// Opt-in network test, run via stripe-staging.ps1 -TestRenewal.
// Only create temporary accounts, never reuse a supplied customer or order.
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {offers} from '../src/studioOffers.ts'
import target from '../server/staging/stripeSandbox.json' with {type:'json'}
import {testRenewal,endRenewal} from './stripe-renewal.mjs'

const check=(ok,label)=>{if(!ok)throw Error('QA '+label)}
const site='https://staging.jotcade.com'

export async function runRenewal(key){
  check(site===target.site&&/^sk_test_[a-zA-Z0-9]{20,}$/.test(key),'sandbox only')
  const provider=async (path,data,method=data?'POST':'GET',requestId)=>{
    const r=await fetch('https://api.stripe.com/v1/'+path,{method,redirect:'error',signal:AbortSignal.timeout(18000),
      headers:{Authorization:'Bearer '+key,'Stripe-Version':'2024-06-20',
        ...(requestId?{'Idempotency-Key':'jotcade-check-'+requestId}:{})},body:data?new URLSearchParams(data):undefined})
    const json=await r.json()
    check(r.ok&&json.livemode!==true,'provider '+path.split(/[/?]/)[0]+' '+r.status)
    return json
  }
  check((await provider('account')).id===target.account,'wrong Stripe project')
  const prices=await provider('prices?lookup_keys%5B%5D=jotcade_staging_creator_v1')
  const price=prices.data[0]
  check(!prices.has_more&&prices.data.length===1&&price.active&&price.livemode===false&&price.currency==='usd'&&
    price.unit_amount===offers.creator.amount&&price.recurring?.interval==='month'&&price.recurring.interval_count===1,'Creator price')

  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  const auth='Basic '+Buffer.from(login.username+':'+login.password).toString('base64')
  const c={sku:'creator',username:'qa_'+randomUUID().replaceAll('-','').slice(0,13),password:randomUUID()}
  const call=async (path,data,expected=200)=>{
    const r=await fetch(site+'/api/'+path,{method:'POST',redirect:'error',headers:{Authorization:auth,
      'Content-Type':'application/json',Origin:site,...(c.cookie?{Cookie:c.cookie}:{})},
      body:JSON.stringify(data),signal:AbortSignal.timeout(20000)})
    const session=r.headers.get('set-cookie')?.split(';')[0]
    if(session)c.cookie=session
    check(r.status===expected,path+' expected '+expected+', got '+r.status)
    return r.json()
  }
  const plans=(action,expected)=>call('creator/plans',{action,sku:'creator'},expected)
  const read=()=>plans('status')
  await call('signup',{username:c.username,password:c.password})
  try{
    const before=await read()
    check(before.mode==='test'&&!before.credits&&!before.plan&&!before.history.length,'expected empty sandbox account')
    const open=await plans('checkout')
    const url=new URL(open.url)
    const id=url.pathname.split('/').at(-1)
    check(url.origin==='https://checkout.stripe.com'&&/^cs_test_[a-zA-Z0-9]+$/.test(id),'invalid Checkout')
    const path='checkout/sessions/'+id
    const s=await provider(path+'?expand%5B%5D=line_items')
    check(s.livemode===false&&s.url===open.url&&s.mode==='subscription'&&s.status==='open'&&
      s.customer===null&&s.payment_status==='unpaid'&&s.currency==='usd'&&s.amount_total===offers.creator.amount&&
      s.line_items.data.length===1&&s.line_items.data[0].price.id===price.id&&s.line_items.data[0].quantity===1&&
      s.metadata.studio_sku===c.sku&&/^[a-f0-9-]{36}$/.test(s.metadata.studio_order)&&
      s.success_url===site+'/my-games?plans=1&result=submitted'&&s.cancel_url===site+'/my-games?plans=1&result=cancelled','order mismatch')
    c.order=s.metadata.studio_order
    try{
      check((await plans('checkout')).url===open.url&&(await read()).credits===0,'duplicate session or early grant')
    }finally{
      // Checkout creates its own customer. Close the unpaid session before
      // linking a test-clock customer to this temporary order through Stripe.
      const expired=await provider(path+'/expire',{},'POST','expire-'+c.order)
      check(expired.status==='expired'&&expired.payment_status==='unpaid','pending Checkout')
    }
    await testRenewal({provider,read,c,price:price.id})
    await plans('checkout',409)
    const portal=await plans('portal')
    check(new URL(portal.url).origin==='https://billing.stripe.com','billing portal')
  }finally{
    await endRenewal({provider,read,c})
    // Wait for cancellation or expiration to unlock temporary account deletion.
    for(let i=0;i<5;i++){
      try{await call('account/delete',{password:c.password});break}
      catch(e){
        if(i===4||!e.message.endsWith('got 409'))throw e
        await delay(2000)
      }
    }
    console.log('Temporary creator removed')
  }
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  check(!process.stdin.isTTY,'use scripts/stripe-staging.ps1 -TestRenewal')
  await runRenewal(readFileSync(0,'utf8').trim())
}
