// Only the Jotcade sandbox. No live flag, hostname argument or account selector.
// Run with node --experimental-strip-types. All credentials stay in memory.
import {spawnSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {readFileSync} from 'node:fs'
import {createHmac} from 'node:crypto'
import {offers} from '../src/studioOffers.ts'
import target from '../server/staging/stripeSandbox.json' with {type:'json'}
import {checkAccount} from './staging-account.mjs'

const cli='node_modules/wrangler/bin/wrangler.js'
const sandbox='https://api.stripe.com/v1'
const version='2024-06-20'
const endpoint=kind=>target.site+'/api/billing/'+(kind==='studio'?'studio-':'')+'webhook'
function assert(ok,message){ if(!ok)throw new Error(message) }
function api(key,send){
  return async(path,params,idempotency)=>{
    const r=await send(sandbox+path,{method:params?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+key,'Stripe-Version':version,...(params?{'Idempotency-Key':'jotcade-staging-v1-'+idempotency}:{})},
      body:params?new URLSearchParams(params):undefined})
    const data=await r.json()
    const code=x=>typeof x==='string'&&/^[a-z_]{1,48}$/.test(x)?x:'unknown'
    assert(r.ok,'Stripe '+path.split('?')[0]+' '+r.status+' '+code(data.error?.code)+' '+code(data.error?.param))
    assert(data.livemode!==true,'Live object refused')
    return data
  }
}

export async function provision(key,send=fetch){
  assert(/^sk_test_[a-zA-Z0-9]{20,}$/.test(key),'Expected sandbox credential')
  const call=api(key,send)
  const identity=await call('/account')
  assert(identity.id===target.account,'The key does not belong to Jotcade Staging. No writes made.')
  const existing=await call('/webhook_endpoints?limit=100')
  assert(!existing.has_more&&existing.data.every(row=>Object.keys(target.events).some(k=>row.url===endpoint(k)&&row.metadata?.jotcade===k)),
    'Unexpected webhook configuration. Review sandbox isolation.')
  const prices={}
  for(const [sku,offer] of Object.entries(offers)){
    const lookup='jotcade_staging_'+sku+'_v1'
    const found=await call('/prices?lookup_keys%5B%5D='+lookup)
    // Created and checked in the dashboard. Never create a replacement for a missing SKU.
    assert(!found.has_more&&found.data.length===1,'Missing or ambiguous price for '+sku)
    const item=found.data[0]
    assert(item.active&&item.livemode===false&&item.lookup_key===lookup&&/^prod_[a-zA-Z0-9]+$/.test(item.product)&&
      item.currency==='usd'&&item.unit_amount===offer.amount&&/^price_[a-zA-Z0-9]+$/.test(item.id)&&
      (sku==='pack'?!item.recurring:item.recurring?.interval==='month'&&item.recurring?.interval_count===1),'Price mismatch for '+sku)
    const product=await call('/products/'+item.product)
    assert(product.livemode===false&&product.active&&product.name==='Jotcade '+offer.name&&
      product.default_price===item.id,'Product mismatch for '+sku)
    prices[sku]=item.id
  }
  const portals=await call('/billing_portal/configurations?limit=100')
  const portal=portals.data.find(c=>c.metadata?.jotcade==='staging-v1')??await call('/billing_portal/configurations',{
    'business_profile[headline]':'Jotcade Staging · Manage your test subscription',
    'features[customer_update][enabled]':'false','features[invoice_history][enabled]':'true',
    'features[payment_method_update][enabled]':'true','features[subscription_cancel][enabled]':'true',
    'features[subscription_cancel][mode]':'at_period_end','features[subscription_update][enabled]':'false',
    'metadata[jotcade]':'staging-v1',default_return_url:target.site+'/my-games?plans=1'
  },'portal')
  assert(portal.active&&portal.livemode===false&&portal.features.subscription_cancel.enabled&&
    portal.features.subscription_cancel.mode==='at_period_end'&&portal.features.payment_method_update.enabled&&
    !portal.features.subscription_update.enabled&&!portal.features.customer_update.enabled&&/^bpc_[a-zA-Z0-9]+$/.test(portal.id),'Portal mismatch')
  const secrets={STRIPE_TEST_SECRET:key,STRIPE_TEST_CATALOG:JSON.stringify({account:target.account,portal:portal.id,prices})}
  for(const [kind,events] of Object.entries(target.events)){
    const url=endpoint(kind)
    const previous=existing.data.filter(h=>h.url===url)
    assert(previous.length<=1,'Duplicate sandbox webhook')
    const settings={url,api_version:version,'metadata[jotcade]':kind,description:'Jotcade Staging '+kind}
    events.forEach((event,i)=>{settings['enabled_events['+i+']']=event})
    // A retry after a partially completed run must use the same idempotency key.
    // Stop when the original response may have expired. Never rotate a secret implicitly.
    assert(!previous.length||previous[0].created*1000>Date.now()-23*3600000,'Webhook already provisioned. Recover its existing signing secret in Stripe.')
    const hook=await call('/webhook_endpoints',settings,'hook-'+kind)
    assert(!hook.livemode&&hook.status==='enabled'&&hook.url===url&&hook.secret?.startsWith('whsec_')&&
      (!previous.length||previous[0].id===hook.id)&&hook.enabled_events.length===events.length&&
      events.every(e=>hook.enabled_events.includes(e)),'Webhook mismatch')
    secrets[kind==='studio'?'STUDIO_TEST_SIGNING':'STRIPE_TEST_SIGNING']=hook.secret
  }
  assert(secrets.STUDIO_TEST_SIGNING!==secrets.STRIPE_TEST_SIGNING,'Webhook signing secrets must differ')
  return secrets
}
function wrangler(env,action,payload){
  const config='wrangler.staging.jsonc'
  assert(/"name"\s*:\s*"jotcade-staging"/.test(readFileSync(config,'utf8')),'Unexpected worker config')
  const argv=[cli,'secret',action,'--config',config,'--name','jotcade-staging']
  if(env.JOTCADE_PROFILE)argv.push('--profile',env.JOTCADE_PROFILE)
  const run=spawnSync(process.execPath,argv,{env:{...env,WRANGLER_SEND_METRICS:'false'},encoding:'utf8',
    windowsHide:true,input:payload?JSON.stringify(payload):undefined,stdio:['pipe','pipe','pipe'],timeout:90000})
  assert(run.status===0,'Wrangler '+action+' failed. Verify staging credentials and bindings.')
  if(action==='list')return JSON.parse(run.stdout).map(s=>s.name)
}
export async function prepare(){
  const env=await checkAccount()
  const names=wrangler(env,'list')
  assert(!names.some(name=>/^(STRIPE_|STUDIO_TEST_SIGNING)/.test(name)),'Existing Stripe binding. Refusing to overwrite it.')
  return async key=>{
    const values=await provision(key)
    assert(!wrangler(env,'list').some(name=>/^(STRIPE_|STUDIO_TEST_SIGNING)/.test(name)),'Binding conflict. Refusing to overwrite it.')
    wrangler(env,'bulk',values)
    const present=wrangler(env,'list')
    assert(Object.keys(values).every(k=>present.includes(k)),'Incomplete secret upload')
    return async()=>{
      for(const kind of Object.keys(target.events)){
        const url=endpoint(kind)
        const signing=values[kind==='studio'?'STUDIO_TEST_SIGNING':'STRIPE_TEST_SIGNING']
        const t=Math.floor(Date.now()/1000)
        const body=JSON.stringify({type:'jotcade.sandbox_probe',livemode:false,created:t,data:{object:{}}})
        const signature=createHmac('sha256',signing).update(t+'.'+body).digest('hex')
        const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',
          'stripe-signature':'t='+t+',v1='+signature},body,redirect:'error',signal:AbortSignal.timeout(10000)})
        assert(response.status===204,'Staging '+kind+' probe status '+response.status)
      }
    }
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  assert(!process.stdin.isTTY,'Use the secure prompt in scripts/stripe-staging.ps1.')
  const apply=await prepare()
  const verify=await apply(readFileSync(0,'utf8').trim())
  console.log('Sandbox verified. Four offers, a billing portal and two webhook secrets configured.')
  await verify()
  console.log('Both signed webhook probes passed.')
}
