// Prepares the Stripe sandbox that sells coins through Managed Payments.
// Test keys only, never the account of the creators' market. No live option.
// Run it through scripts/stripe-coins.ps1, which asks for the key without showing it.
import {spawnSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createHmac} from 'node:crypto'
import {offers} from '../src/studioOffers.ts'
import market from '../server/staging/stripeSandbox.json' with {type:'json'}
import shop from '../server/staging/coinShop.json' with {type:'json'}
import {checkAccount} from './staging-account.mjs'

const back=market.site+'/my-games?plans=1'
const names=['COINS_TEST_SECRET','COINS_TEST_SIGNING','COINS_TEST_SETUP']
// https://docs.stripe.com/payments/managed-payments, read on 2026-12-29.
const countries='CA US AT BE BG CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IT LI LT LU LV MT NL NO PL PT RO SE SI SK AU HK JP SG'.split(' ')
function assert(ok,message){ if(!ok)throw new Error(message) }

// Says what is wrong with a pasted key without repeating any part of it that is secret.
export function keyProblem(key){
  if(/^sk_test_[a-zA-Z0-9]{20,}$/.test(key))return
  const kind=key.match(/^(sk_live_|pk_test_|pk_live_|rk_test_|rk_live_|whsec_)/)?.[1]
  const seen=!key?'Nothing was pasted.':kind?'The pasted key starts with '+kind+'.':
    (key.match(/sk_test_/g)?.length??0)>1?'The key was pasted more than once.':'The pasted text is not a Stripe secret key.'
  return seen+' Expected a sandbox secret key that starts with sk_test_. Nothing was changed.'
}
// Whatever a message holds, no key or signing secret reaches the screen or the file.
export const clean=(text,key='')=>(key?text.split(key).join('[key]'):text).replace(/\b(?:[srp]k_(?:test|live)_|whsec_)[A-Za-z0-9*]+/g,'[key]')

// Asks Stripe whose key it is. Runs first, so a key of another sandbox can be replaced at once.
export async function owner(key,expected='',send=fetch){
  const again=message=>{throw Object.assign(new Error(message),{again:true})}
  const problem=keyProblem(key)
  if(problem)again(problem)
  const r=await send('https://api.stripe.com/v1/account',{redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+key,'Stripe-Version':shop.version}})
  if(r.status===401)again('Stripe does not accept this key. Copy the secret key of the coins sandbox again.')
  assert(r.ok,'Stripe /account '+r.status)
  const account=await r.json()
  assert(/^acct_[A-Za-z0-9]+$/.test(account.id),'Unknown account')
  const name=String(account.settings?.dashboard?.display_name||account.business_profile?.name||'').replace(/[^\p{L}\p{N} .,&'()-]/gu,'').slice(0,60)
  const whose='This key belongs to '+(name?'"'+name+'"':'a sandbox without a name')+' ('+account.id+')'
  if(account.id===market.account)again(whose+', the sandbox of the creators\' market. Coins need the key of the separate sandbox'+(expected?' '+expected:'')+'. Nothing was changed.')
  if(expected&&account.id!==expected)again(whose+'. Coins need the key of '+expected+'. Nothing was changed.')
  return whose+'.'
}

export async function provision(key,send=fetch,now=Date.now()){
  const problem=keyProblem(key)
  assert(!problem,problem)
  const word=x=>typeof x==='string'&&/^[a-z_]{1,60}$/.test(x)?x:'unknown'
  const call=async(path,params,idempotency)=>{
    const r=await send('https://api.stripe.com/v1'+path,{method:params?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+key,'Stripe-Version':shop.version,...(idempotency?{'Idempotency-Key':'jotcade-coins-v1-'+idempotency}:{})},
      body:params?new URLSearchParams(params):undefined})
    const data=await r.json()
    assert(r.status!==401,'Stripe does not accept this key. Copy the secret key of the coins sandbox again.')
    assert(r.ok,'Stripe '+path.split('?')[0]+' '+r.status+' '+word(data.error?.code)+' '+word(data.error?.param))
    assert(data.livemode!==true,'Live object refused')
    return data
  }
  const account=await call('/account')
  assert(/^acct_[A-Za-z0-9]+$/.test(account.id),'Unknown account')
  assert(account.id!==market.account,'This is the sandbox of the creators\' market. Stripe does not offer Managed Payments together with Connect. Create a separate sandbox for coins.')
  assert(countries.includes(account.country),'Stripe does not offer Managed Payments to a business in '+(/^[A-Z]{2}$/.test(account.country)?account.country:'this country')+'.')
  // The only real proof that it is switched on. The page is closed again at once.
  const page=await call('/checkout/sessions',{mode:'payment','managed_payments[enabled]':'true',success_url:back,
    'line_items[0][quantity]':'1','line_items[0][price_data][currency]':'usd','line_items[0][price_data][unit_amount]':String(offers.pack.amount),
    'line_items[0][price_data][tax_behavior]':'inclusive','line_items[0][price_data][product_data][name]':'Jotcade setup check',
    'line_items[0][price_data][product_data][tax_code]':shop.taxCodes.pack})
    .catch(e=>{throw new Error('Managed Payments is not ready in this sandbox. Turn it on in the Stripe Dashboard under Settings, Managed Payments. ('+e.message+')')})
  assert(page.managed_payments?.enabled===true,'Stripe did not take over the sale. Check Managed Payments in the Dashboard.')
  await call('/checkout/sessions/'+page.id+'/expire',{})

  const portals=await call('/billing_portal/configurations?limit=100')
  const portal=portals.data.find(c=>c.metadata?.jotcade==='coins-v1')??await call('/billing_portal/configurations',{
    'business_profile[headline]':'Jotcade · Your plan','features[customer_update][enabled]':'false','features[invoice_history][enabled]':'true',
    'features[payment_method_update][enabled]':'true','features[subscription_cancel][enabled]':'true',
    'features[subscription_cancel][mode]':'at_period_end','features[subscription_update][enabled]':'false',
    'metadata[jotcade]':'coins-v1',default_return_url:back},'portal')
  assert(portal.active&&portal.features.subscription_cancel.enabled&&portal.features.subscription_cancel.mode==='at_period_end'&&
    !portal.features.subscription_update.enabled&&/^bpc_[a-zA-Z0-9]+$/.test(portal.id),'Portal mismatch')

  const hooks=await call('/webhook_endpoints?limit=100'),previous=hooks.data.filter(h=>h.url===shop.webhook)
  // Stripe shows a signing secret only once. The same request within a day returns it again.
  assert(!hooks.has_more&&(!previous.length||previous.length===1&&previous[0].created*1000>now-23*3600000),
    'This sandbox already has a webhook for coins. Delete it in the Stripe Dashboard and run this again.')
  const settings={url:shop.webhook,api_version:shop.version,'metadata[jotcade]':'coins',description:'Jotcade coins'}
  shop.events.forEach((event,i)=>{settings['enabled_events['+i+']']=event})
  const hook=await call('/webhook_endpoints',settings,'hook')
  assert(hook.status==='enabled'&&hook.url===shop.webhook&&/^whsec_/.test(hook.secret??'')&&(!previous.length||previous[0].id===hook.id)&&
    shop.events.every(e=>hook.enabled_events.includes(e)),'Webhook mismatch')
  return {COINS_TEST_SECRET:key,COINS_TEST_SIGNING:hook.secret,COINS_TEST_SETUP:JSON.stringify({account:account.id,portal:portal.id})}
}

function wrangler(env,action,payload){
  const config='wrangler.staging.jsonc'
  assert(/"name"\s*:\s*"jotcade-staging"/.test(readFileSync(config,'utf8')),'Unexpected worker config')
  const argv=['node_modules/wrangler/bin/wrangler.js','secret',action,'--config',config,'--name','jotcade-staging']
  if(env.JOTCADE_PROFILE)argv.push('--profile',env.JOTCADE_PROFILE)
  const run=spawnSync(process.execPath,argv,{env:{...env,WRANGLER_SEND_METRICS:'false'},encoding:'utf8',
    windowsHide:true,input:payload?JSON.stringify(payload):undefined,stdio:['pipe','pipe','pipe'],timeout:90000})
  assert(run.status===0,'Cloudflare refused to '+(action==='list'?'list':'save')+' the settings of staging.')
  if(action==='list')return JSON.parse(run.stdout).map(s=>s.name)
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  // The window may close before anyone reads it, so the outcome is also kept in a file that git ignores.
  let key=''
  const report=text=>{
    const line=clean(text,key)
    try{mkdirSync('.tmp',{recursive:true});writeFileSync('.tmp/stripe-coins-result.txt',new Date().toISOString()+' '+line+'\n')}catch{/* The screen still shows it. */}
    return line
  }
  try{
    assert(!process.stdin.isTTY,'Use the hidden prompt in scripts/stripe-coins.ps1.')
    key=readFileSync(0,'utf8').trim()
    console.log(await owner(key,process.env.JOTCADE_COINS_ACCOUNT))
    const env=await checkAccount()
    assert(!wrangler(env,'list').some(name=>names.includes(name)),'Staging already has a coin shop. Remove the three COINS_TEST_ secrets first. docs/coin-payments.md says how.')
    const values=await provision(key)
    wrangler(env,'bulk',values)
    const present=wrangler(env,'list')
    assert(names.every(name=>present.includes(name)),'Not every setting was saved.')
    console.log('The sandbox is ready. Checking that staging accepts its messages.')
    const probe=async()=>{
      const t=Math.floor(Date.now()/1000),body=JSON.stringify({type:'jotcade.sandbox_probe',livemode:false,created:t,data:{object:{}}})
      const signature=createHmac('sha256',values.COINS_TEST_SIGNING).update(t+'.'+body).digest('hex')
      return (await fetch(shop.webhook,{method:'POST',headers:{'Content-Type':'application/json','Stripe-Signature':'t='+t+',v1='+signature},
        body,redirect:'error',signal:AbortSignal.timeout(10000)})).status
    }
    // New settings need a few seconds to reach every server.
    let status=0
    for(let i=0;i<6&&status!==204;i++){
      if(i)await new Promise(done=>setTimeout(done,5000))
      status=await probe().catch(()=>0)
    }
    assert(status===204,'Staging answered '+status+' to a signed test message.')
    console.log(report('Done. Coins on staging are now sold through Stripe Managed Payments, in test mode.'))
    console.log('Buy a pack on '+back+' with the test card 4242 4242 4242 4242.')
  }catch(e){
    console.error('\nStopped: '+report(e instanceof Error?e.message:'Setup failed.'))
    // 2 lets the window ask for another key.
    process.exitCode=e?.again?2:1
  }
}
