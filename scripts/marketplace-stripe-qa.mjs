// Operator-run sandbox QA. The Worker must already have two distinct test
// payees for qa_o_<tag> and qa_p_<tag>. No provider keys or IDs enter the UI.
// JOTCADE_MARKET_QA_TAG = 12 random lowercase hex characters.
// node scripts/marketplace-stripe-qa.mjs --staging --stripe-sandbox
// Repeat with the same tag to recover a pending run. --prepare stops at
// checkout, --cancel closes an unpaid checkout, --cleanup removes fixtures.
// Use --verify-unconnected with a fresh tag for the fail-closed test.
import {randomUUID} from 'node:crypto'
import {existsSync,readFileSync,renameSync,unlinkSync,writeFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {setTimeout as sleep} from 'node:timers/promises'
import {chromium} from 'playwright'
import target from '../server/staging/stripeSandbox.json' with {type:'json'}

const origin='https://staging.jotcade.com'
const exchange='/api/games/exchange'
const hosted='https://checkout.stripe.com'
const price=525
const tag=process.env.JOTCADE_MARKET_QA_TAG
const flag=value=>process.argv.includes('--'+value)
const check=(ok,what)=>{if(!ok)throw new CheckError(what)}
class CheckError extends Error {}
const uuid=s=>typeof s==='string'&&/^[a-f0-9-]{36}$/.test(s)
const account=key=>({username:'qa_'+key+'_'+tag,password:randomUUID()})
const draft={title:'Test skyline',description:'Temporary sandbox check.',prompt:'Private QA prompt',
  config:{player:'fox',scene:'rooftops',lighting:'sunset',jumpCount:1,speed:'normal',obstacles:'normal',collectible:'coin',pointsPerItem:10,durationSeconds:30,seed:42}}
let step='arguments',browser,login,run,path
const clients={}
const done=state=>['cancelled','expired','refunded'].includes(state)
function phase(message){step=message;console.log('QA · '+step)}

// The hosted URL, generated credentials and order token must not appear in
// console output, command lines or screenshots. Protect a local checkpoint
// for this Windows user so a network interruption never strands a paid order.
function dpapi(operation,data){
  const source=`$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security;
    $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd());
    $result=[Security.Cryptography.ProtectedData]::${operation}($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser);
    [Console]::Out.Write([Convert]::ToBase64String($result))`
  const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',source],
    {windowsHide:true,timeout:20000,encoding:'utf8',input:data.toString('base64')})
  check(r.status===0&&r.stdout?.trim(),'Windows DPAPI checkpoint failed')
  return Buffer.from(r.stdout.trim(),'base64')
}
function save(){
  const tmp=path+'.'+randomUUID()
  writeFileSync(tmp,dpapi('Protect',Buffer.from(JSON.stringify(run))),{flag:'wx'})
  renameSync(tmp,path)
}
async function api(who,url,body,expected=200){
  const response=await clients[who].request.fetch(url,{method:body?'POST':'GET',data:body,timeout:45000,
    headers:{Origin:origin},maxRedirects:0,maxRetries:0})
  const result=await response.json().catch(()=>null)
  const code=response.status()
  if(code!==expected){
    const hint=typeof result?.error==='string'&&/^[\w .,:!?$'()-]{1,160}$/.test(result.error)&&
      !/(?:https?|[a-z0-9_]{18,})/i.test(result.error)?' · '+result.error:''
    throw new CheckError(who+' '+(body?.action??url.split('/').at(-1))+' HTTP '+code+hint)
  }
  return result
}
const market=(who,action,data={},status=200)=>api(who,exchange,{action,...data},status)
const browse=who=>market(who,'browse')
const status=(cancel=false)=>market('b','stripeStatus',{token:run.token,...cancel?{cancel:true}:{}})
async function authenticate(){
  for(const key of ['o','p','b']){
    const identity=run[key]
    check(identity.username==='qa_'+key+'_'+tag&&uuid(identity.password),'fixture mismatch')
    if(identity.removed||(!identity.created&&(flag('cleanup')||flag('cancel'))))continue
    clients[key]=await browser.newContext({baseURL:origin,locale:'en-US',viewport:{width:1260,height:860},
      serviceWorkers:'block',httpCredentials:{username:login.username,password:login.password,origin,send:'always'}})
    const {username,password}=identity
    if(identity.cookie)await clients[key].addCookies([identity.cookie])
    if(!identity.cookie||(await api(key,'/api/session')).username!==username)
      await api(key,identity.created?'/api/login':'/api/signup',{username,password})
    identity.cookie=(await clients[key].cookies(origin)).find(c=>c.name==='__Host-jotcade')
    identity.created=true
    save()
    check((await api(key,'/api/session')).username===username,'wrong session')
  }
}
async function publish(key,title){
  const {game}=await api(key,'/api/games',{draft:{...draft,title}})
  check(uuid(game.id)&&game.version===1,'new project')
  const path='/api/games/'+game.id
  const {game:{live}}=await api(key,path+'/publish',{version:1,visibility:'public',expectedRelease:null})
  check(live.number===1&&/^\/play\/[a-z0-9-]+$/.test(live.path),'new release')
  run[key].project=path
  run[key].slug=live.path.slice(6)
  save()
}
async function setup(){
  phase('temporary creators and public releases')
  check((await api('o','/api/creator/plans',{action:'status'})).mode==='test','Stripe sandbox unavailable')
  if(!run.o.project)await publish('o','QA Skyline '+tag.slice(-4))
  if(!run.p.project)await publish('p','QA Lantern '+tag.slice(-4))
  if(!run.offer){
    phase('fixed premium snapshot and seller opt-in')
    if((await api('o',run.o.project)).game.version===1)
      await api('o',run.o.project,{version:1,draft:{...draft,title:'QA Double jump',config:{...draft.config,jumpCount:2}}})
    await market('o','list',{id:run.o.project.split('/').at(-1),version:1,draftVersion:2,kind:'premium',
      shareDraft:true,license:true,price,stripe:true})
    const row=(await browse('o')).sales.find(s=>s.slug===run.o.slug&&s.kind==='premium')
    check(uuid(row?.id)&&row.price===price,'wrong offer')
    run.offer=row.id
    save()
  }
  phase('partner invitation and 25% acceptance')
  if(!(await browse('o')).teams.some(t=>t.offer===run.offer))
    await market('o','invite',{id:run.offer,partner:run.p.username,percent:25,allowCopy:true})
  const team=(await browse('p')).teams.find(t=>t.offer===run.offer)
  check(uuid(team?.id)&&team.percent===25&&team.owner===run.o.username,'unexpected invitation')
  if(!team.accepted)await market('p','accept',{id:team.id,agree:true})
  check((await browse('o')).teams.find(t=>t.id===team.id)?.accepted,'collaboration not accepted')
  const offer=(await browse('b')).offers.find(o=>o.id===run.offer)
  if(flag('verify-unconnected')){
    check(offer&&!offer.owned&&!offer.stripe&&!offer.stripeDemo,'unexpected fallback recipient')
    await market('b','stripe',{id:run.offer,price,destination:'acct_invalid',partner:'acct_invalid2'},409)
    await market('b','premium',{id:run.offer},404)
    check(!(await browse('b')).pending.length,'unexpected checkout')
    await wallets()
    console.log('Unavailable Connect recipients block Checkout and premium access. No shared fallback or coin mutation.')
    return
  }
  check(!offer?.owned&&offer?.stripe&&offer.price===price&&offer.creator===run.o.username,'Stripe listing not ready')
  await market('b','premium',{id:run.offer},404)
  await wallets()
}
async function wallets(){
  for(const who of ['o','p','b']){
    const {wallet}=await browse(who)
    check(wallet.coins===1000&&wallet.earned===0&&wallet.paid===0,'unexpected test coin balance for '+who)
  }
}
function checkoutURL(url){
  const parsed=new URL(url)
  check(parsed.origin===hosted&&!parsed.username&&!parsed.password&&/^\/(?:[cg]\/)?pay\/cs_test_[a-zA-Z0-9]+\/?$/.test(parsed.pathname),
    'expected Stripe-hosted sandbox Checkout')
  return parsed
}
async function checkout(page){
  phase('Marketplace purchase button')
  await page.goto('/my-games')
  await page.getByTestId('market-open').click()
  const shop=page.getByRole('dialog')
  await shop.getByRole('searchbox').fill('@'+run.o.username)
  const buy=shop.getByTestId('market-stripe-buy')
  check((await buy.innerText()).includes('5.25'),'wrong sandbox price in Marketplace')
  // If the page closes mid-request, the same buyer + offer must resume
  // through the idempotent checkout route before cleanup.
  run.checkoutStarted=true
  save()
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+exchange&&r.request().method()==='POST'&&r.request().postDataJSON().action==='stripe',{timeout:45000}),
    buy.click({noWaitAfter:true})
  ])
  if(!res.ok()){
    if(res.status()<500){run.checkoutStarted=false;save()}
    throw new CheckError('checkout HTTP '+res.status())
  }
  // Navigating immediately can release the network body before Playwright
  // reads it. The authenticated retry must return the same reservation.
  await keepSession(await res.json().catch(()=>market('b','stripe',{id:run.offer,price})))
  const expected=checkoutURL(run.url)
  await page.waitForURL(u=>u.origin===hosted&&u.pathname===expected.pathname,{waitUntil:'domcontentloaded'})
}
async function keepSession(data){
  check(uuid(data.token),'missing order token')
  checkoutURL(data.url)
  run.url=data.url
  run.token=data.token
  save()
}
async function pay(page){
  phase('Stripe sandbox card form')
  check(checkoutURL(page.url()).pathname===checkoutURL(run.url).pathname,'unexpected Stripe session')
  const inputs=()=>page.frames().filter(frame=>/^https:\/\/(?:[a-z0-9-]+\.)*stripe\.com\//.test(frame.url()))
  const visible=async(selector,ms=1500)=>{
    const deadline=Date.now()+ms
    do {
      for(const f of inputs()){
        const field=f.locator(selector).filter({visible:true}).first()
        if(await field.isVisible().catch(()=>false))return field
      }
      await sleep(200)
    }while(Date.now()<deadline)
    throw new CheckError('Missing Stripe form control '+selector)
  }
  const email=await visible('#email, input[type=email], input[autocomplete=email]',15000)
  await email.fill('qa-'+tag+'@example.com')
  for(const f of inputs()){
    const choice=f.locator('[data-testid=card-accordion-item-button], [data-testid=card-accordion-item], [value=card]').filter({visible:true}).first()
    if(await choice.isVisible()){await choice.click();break}
  }
  const card=await visible('#cardNumber, [autocomplete=cc-number], input[name=cardNumber]',6000)
  phase('test Visa and synthetic billing details')
  // Hosted test UI only. Use the standard test Visa for a source-linked
  // transfer, or explicitly request the available-balance test card.
  // https://docs.stripe.com/testing#available-balance
  await card.fill(flag('immediate')?'4000000000000077':'4242424242424242')
  await (await visible('#cardExpiry, [autocomplete=cc-exp]')).fill('1234')
  await (await visible('#cardCvc, [autocomplete=cc-csc]')).fill('123')
  await (await visible('#billingName, [autocomplete=cc-name], input[name=billingName]')).fill('Test Buyer')
  for(const f of inputs()){
    const country=f.locator('select#billingCountry, select[name=billingCountry],select[autocomplete~=country]').first()
    if(await country.isVisible())await country.selectOption('US')
    const zip=f.locator('#billingPostalCode, [autocomplete~=postal-code],input[name=postalCode]').first()
    if(await zip.isVisible())await zip.fill('94107')
    const saveInfo=f.locator('input[name=enableStripePass], #enableStripePass, input[name=linkOptIn]').first()
    if(await saveInfo.isVisible()&&await saveInfo.isChecked())await saveInfo.uncheck()
  }
  const submit=await visible('[data-testid=hosted-payment-submit-button],button[type=submit]')
  check((await submit.innerText()).trim().startsWith('Pay'),'unexpected Stripe button')
  check(checkoutURL(page.url()).pathname===checkoutURL(run.url).pathname,'checkout changed')
  check(/(?:\$|USD)\s*5[.,]25\b/.test(await page.locator('body').innerText()),'wrong amount on Stripe page')
  phase('sandbox payment submission and return')
  run.submitted=true
  save()
  await submit.click({noWaitAfter:true})
  await page.waitForURL(u=>u.origin===origin&&u.pathname==='/my-games'&&u.searchParams.get('market')===run.token&&u.searchParams.get('result')==='success',
    {timeout:35000,waitUntil:'domcontentloaded'})
  phase('status on return to Jotcade')
  await page.getByText(/Stripe payment confirmed/).first().waitFor({timeout:60000})
}
async function waitForState(expected){
  let state
  for(let i=0;i<15;i++){
    if(i)await sleep(2500)
    state=(await status()).state
    if(state===expected||done(state))return state
  }
  throw new CheckError('expected '+expected+', received '+String(state).slice(0,20))
}
async function totals(state){
  for(const [key,role] of [['o','owner'],['p','partner']]){
    const sales=(await browse(key)).stripeSales?.filter(r=>r.offer===run.offer)??[]
    check(sales.length===(run.previous??0)+1&&sales.slice(1).every(x=>x.state==='refunded'),'expected one new '+role+' sale')
    const s=sales[0]
    check(s.gross===525&&s.owner===315&&s.partner===105&&s.platform===105&&!s.direct,'invalid USD allocation')
    check(s.role===role&&s.state===state&&s.transfers===2&&s.reversals===(state==='paid'?0:2),'wrong '+role+' settlement')
  }
  await wallets()
}
async function marketplace(who,tab){
  const page=await clients[who].newPage()
  await page.goto('/my-games')
  await page.getByTestId('market-open').click()
  const shop=page.getByRole('dialog')
  await shop.getByRole('button',{name:tab,exact:true}).click()
  return {page,shop}
}
async function assertEarnings(who,state){
  const {page,shop}=await marketplace(who,'Earnings')
  const row=shop.getByTestId('market-stripe-sale').first()
  await row.getByText(state==='paid'?/Transferred/:/Split reversed/).first().waitFor()
  check((await row.locator('dd').allTextContents()).join(',')==='$3.15,$1.05,$1.05','wrong earnings shown')
  check((await row.locator('.lab-your-share dd').innerText())===(who==='o'?'$3.15':'$1.05'),'wrong highlighted share')
  if(who==='o')await row.screenshot({path:'.tmp/market-stripe-'+state+'.png',animations:'disabled'})
  await page.close()
}
async function requestRefund(){
  const {page,shop}=await marketplace('b','Library')
  const receipt=await shop.getByRole('link',{name:'Save receipt',exact:true}).getAttribute('href')
  check(receipt?.startsWith('data:application/json;charset=utf-8,'),'missing receipt download')
  const license=JSON.parse(decodeURIComponent(receipt.slice(receipt.indexOf(',')+1)))
  check(license.holder===run.b.username&&license.receipt.offer===run.offer&&license.payment.method==='stripe_test'&&
    license.payment.currency==='USD'&&license.payment.cents===price,'receipt payment details')
  await shop.getByText('Request a refund',{exact:true}).click()
  await shop.getByRole('button',{name:'Accidental purchase',exact:true}).click()
  await shop.getByText('Request sent.',{exact:true}).waitFor()
  await page.close()
}
async function approveRefund(id){
  const {page,shop}=await marketplace('o','Earnings')
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+exchange&&r.request().method()==='POST'&&r.request().postDataJSON().action==='resolve',{timeout:45000}),
    shop.getByRole('button',{name:'Refund $5.25 via Stripe',exact:true}).click()
  ])
  const body=res.request().postDataJSON()
  check(body.id===id&&body.refund&&res.ok(),'unexpected refund action or status '+res.status())
  await page.close()
}
async function verifyAndReverse(){
  let state=(await status()).state
  if(!run.verified&&!done(state)){
    phase('verified payment, two transfers and premium access')
    state=await waitForState('paid')
    check(state==='paid','payment did not settle')
    await totals('paid')
    phase('creator and partner earnings in the browser')
    await assertEarnings('o','paid')
    await assertEarnings('p','paid')
    phase('premium gameplay on the buyer account')
    const {game}=await market('b','premium',{id:run.offer})
    check(game.premiumEdition===2&&game.config.jumpCount===2&&!game.prompt,'premium access')
    const page=await clients.b.newPage()
    await page.goto('/play/'+run.o.slug+'?edition='+run.offer)
    await page.getByRole('heading',{name:'QA Double jump'}).waitFor()
    await page.getByRole('button',{name:'Play now',exact:true}).click()
    await page.locator('.player.active').waitFor()
    await page.close()
    run.verified=true
    save()
    console.log('USD cents 525 · owner 315 · partner 105 · platform 105 · 2 transfers · premium play · unchanged coins')
  }
  if(run.verified&&!done(state)){
    phase('buyer refund case and seller approval')
    const receipt=(await browse('b')).receipts.find(r=>r.offer===run.offer)
    check(receipt,'missing buyer receipt')
    if(receipt.state==='active')await requestRefund()
    const claim=(await browse('o')).cases.find(c=>c.offer===run.offer&&c.buyer===run.b.username)
    if(claim&&state==='paid')await approveRefund(claim.id)
    state=await waitForState('refunded')
  }
  check(state==='refunded'&&run.verified,'unverified payment or refund')
  phase('refund, two reversals and revoked access')
  await totals('refunded')
  await assertEarnings('o','refunded')
  await market('b','premium',{id:run.offer},404)
  check((await browse('b')).receipts.find(r=>r.offer===run.offer)?.state==='refunded','buyer receipt not revoked')
  console.log('Full refund · 2 reversals · premium access revoked · unchanged coins')
}
async function cleanup(){
  phase('removing temporary accounts and releases')
  run.cleaning=true
  save()
  for(const key of ['b','p','o']){
    if(!run[key].created||run[key].removed)continue
    await api(key,'/api/account/delete',{password:run[key].password})
    run[key].removed=true
    save()
  }
  unlinkSync(path)
  console.log('Temporary Jotcade accounts removed')
}
async function main(){
  if(flag('self-test')){
    const bytes=Buffer.from(randomUUID())
    check(dpapi('Unprotect',dpapi('Protect',bytes)).equals(bytes),'DPAPI round trip')
    checkoutURL('https://checkout.stripe.com/c/pay/cs_test_abc#test')
    console.log('Offline check passed')
    return
  }
  check(origin===target.site&&flag('staging')&&flag('stripe-sandbox'),'pass --staging --stripe-sandbox')
  check(/^[a-f0-9]{12}$/.test(tag??''),'set JOTCADE_MARKET_QA_TAG to a random 12-digit hex string')
  path='.dev.vars.market-'+tag+'.bin'
  if(existsSync(path))run=JSON.parse(dpapi('Unprotect',readFileSync(path)).toString())
  else {
    check(!flag('cancel')&&!flag('cleanup'),'no matching QA session')
    run={tag,o:account('o'),p:account('p'),b:account('b')}
    save()
  }
  check(run.tag===tag,'checkpoint mismatch')
  login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)})
  phase('temporary Jotcade sign-in')
  await authenticate()
  if(flag('status')){
    check(run.token,'no current order')
    console.log('Order state',(await status()).state)
    for(const row of (await browse('o')).stripeSales.filter(s=>s.offer===run.offer))
      console.log('Earnings',row.state,row.transfers,row.reversals)
    return
  }
  if(run.cleaning)return cleanup()
  if(flag('new-after-refund')){
    check(!run.verified&&run.token&&(await status()).state==='refunded','previous order is not a refunded delivery failure')
    await market('b','premium',{id:run.offer},404)
    await wallets()
    run.previous=(run.previous??0)+1
    run.token=undefined;run.url=undefined;run.submitted=false;run.checkoutStarted=false
    save()
  }
  if(run.checkoutStarted&&!run.token){
    phase('recovering pending hosted Checkout')
    await keepSession(await market('b','stripe',{id:run.offer,price}))
  }
  if(flag('cancel')||flag('cleanup')){
    if(run.token){
      let {state}=await status()
      if(state==='open'&&flag('cancel'))state=(await status(true)).state
      check(done(state),'payment is still open, paid or processing. Resume this run before cleanup')
    }
    return cleanup()
  }
  const page=await clients.b.newPage()
  if(!run.token){
    await setup()
    if(flag('verify-unconnected'))return cleanup()
    await checkout(page)
  }
  const {state}=await status()
  if(state==='open'){
    phase('buyer-only status, no early entitlement and one checkout per listing')
    await market('p','stripeStatus',{token:run.token},404)
    await market('b','premium',{id:run.offer},404)
    await market('b','buy',{id:run.offer,price},409)
    const duplicate=await market('b','stripe',{id:run.offer,price})
    check(duplicate.token===run.token&&duplicate.url===run.url,'duplicate checkout changed')
    if(flag('prepare'))return console.log('Unpaid Checkout saved locally. Resume with the same tag.')
    check(!run.submitted||flag('retry-open'),'previous attempt still open. Check Stripe before passing --retry-open')
    if(page.url()==='about:blank'){
      phase('Resume checkout in Marketplace')
      const expected=checkoutURL(run.url)
      await page.goto('/my-games')
      await page.getByTestId('market-open').click()
      await page.getByRole('dialog').getByRole('button',{name:'Resume checkout',exact:true}).click({noWaitAfter:true})
      await page.waitForURL(u=>u.origin===hosted&&u.pathname===expected.pathname,{waitUntil:'domcontentloaded'})
    }
    await pay(page)
  }
  await verifyAndReverse()
  await cleanup()
}
try{await main()}catch(e){
  // Playwright errors can contain hosted URLs or request headers.
  console.error('QA stopped at '+step+' · '+(e instanceof CheckError?e.message:e.name))
  if(path&&existsSync(path))console.error('Encrypted checkpoint retained. Resume with the same QA tag.')
  process.exitCode=1
}finally{await browser?.close()}
