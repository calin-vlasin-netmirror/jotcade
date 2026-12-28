// Staging smoke test. Use a temporary creator, private drafts only, no payment or AI requests.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'

const origin='https://staging.jotcade.com'
const stripe=process.argv.includes('--stripe')
const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM,args:['--enable-unsafe-swiftshader']})
const issues=[]
const temp={username:'pilot_'+randomUUID().slice(0,12).replaceAll('-',''),password:randomUUID()}
let owner,created=false
const make=async (width,auth)=>{
  const page=await browser.newPage({baseURL:origin,viewport:{width,height:933},serviceWorkers:'block',
    ...(auth?{httpCredentials:{...login,origin,send:'always'}}:{})})
  page.setDefaultTimeout(20000)
  page.on('pageerror',e=>issues.push(e.message))
  return page
}
const send=async (path,data)=>{
  const res=await owner.request.post(path,{headers:{Origin:origin},data,maxRedirects:0})
  assert.equal(res.status(),200,path+' failed with '+res.status())
  return res.json()
}
try{
  const guest=await make(390,false)
  const meta=await guest.request.get('/play/pulse-patrol',{headers:{'User-Agent':'JotcadeCardCheck'}})
  const html=await meta.text()
  assert(html.includes('Pulse Patrol · Jotcade')&&html.includes(origin+'/brand/pulse-patrol-hd.webp'))
  await guest.goto('/explore')
  await guest.getByText('Daily challenge',{exact:true}).waitFor()
  await guest.getByRole('button',{name:'Weekly jam'}).waitFor()
  await guest.getByPlaceholder('Search games or creators').waitFor()
  await guest.waitForLoadState('networkidle')
  assert(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await guest.screenshot({path:'.tmp/stage-discovery.png'})
  await guest.getByRole('link',{name:'Join challenge'}).click()
  await guest.getByLabel('Embed code').waitFor()
  assert.match(await guest.getByLabel('Embed code').inputValue(),/https:\/\/staging\.jotcade\.com\/embed\//)
  const embed=await guest.goto('/embed/rooftop-rush')
  assert.match(embed.headers()['content-security-policy'],/frame-ancestors 'self' https:/)
  await guest.getByRole('button',{name:'Play here'}).click()
  await guest.locator('canvas').first().waitFor()
  console.log('Staging guest · social preview, Explore on mobile, daily leaderboard and playable game embed confirmed')
  owner=await make(1410,true)
  await send('/api/signup',temp)
  created=true
  const status=await send('/api/creator/plans',{action:'status'})
  assert(['preview','test','off'].includes(status.mode))
  assert.equal(status.unlimited,true)
  // Invited testers create for free and can switch the coin flow on.
  assert.equal(status.coins.tester,true)
  assert.equal(status.coins.active,false)
  const unauthorized=await owner.request.post('/api/admin',{headers:{Origin:origin},data:{action:'finance',period:'today'}})
  assert.equal(unauthorized.status(),403)
  for(const hook of ['webhook','studio-webhook']){
    const reply=await guest.request.post('/api/billing/'+hook,{data:{type:'jotcade.sandbox_probe'}})
    assert.equal(reply.status(),status.mode==='test'?400:404)
  }
  const internal=await guest.request.get('/internal/checkpoint')
  assert([401,403,404].includes(internal.status()))
  console.log('Staging isolation · finance, recovery and unsigned webhook requests denied')
  if(stripe){
    assert.equal(status.mode,'test')
    const connect=await send('/api/games/connect',{action:'status'})
    assert(!connect.active&&!connect.connected&&!connect.payouts&&!connect.url)
    const payout=await send('/api/games/payouts',{action:'status'})
    assert(!payout.enabled&&!payout.payouts.length&&!payout.balances.length)
    const refund=await owner.request.post('/api/admin/refund',{headers:{Origin:origin},data:{}})
    assert.equal(refund.status(),403)
    await owner.goto('/my-games?connect=return')
    const wallet=owner.getByRole('dialog',{name:'Earnings & payouts'})
    await wallet.getByRole('button',{name:'Connect with Stripe'}).waitFor()
    await wallet.getByRole('button',{name:'Payouts',exact:true}).click()
    await wallet.getByText('No payouts yet.',{exact:false}).waitFor()
    await wallet.getByRole('button',{name:'Sales',exact:true}).click()
    await wallet.getByText('No payments yet.',{exact:false}).waitFor()
    await wallet.getByRole('button',{name:'Close',exact:true}).click()
    console.log('Connect · no status granted by a return URL, payouts and sales empty, admin refund denied')
    assert.equal(status.credits,0)
    assert.equal(status.canManage,false)
    assert.deepEqual(status.history,[])
    // A valid SKU would open an unpaid order and block account cleanup until expiry.
    const invalid=await owner.request.post('/api/creator/plans',{headers:{Origin:origin},maxRedirects:0,
      data:{action:'checkout',sku:'invalid-smoke-sku'}})
    assert.equal(invalid.status(),400)
  }
  await owner.goto('/my-games?plans=1'+(stripe?'&result=submitted':''))
  const modal=owner.getByRole('dialog',{name:'Coins',exact:true})
  await modal.getByText('Coins from a plan last until the end of its month',{exact:false}).waitFor()
  if(stripe){
    await modal.getByText('Stripe sandbox · Use test cards only',{exact:true}).waitFor()
    await modal.getByText('Checkout submitted. Refresh to check payment confirmation.',{exact:true}).waitFor()
    for(const [name,price,units] of [
      ['Creator','$12.99','1,500 coins every month'],['Pro','$29.99','3,750 coins every month'],
      ['Studio','$79.99','11,000 coins every month'],['500 coins','$4.99','One-time pack · No expiry']
    ]){
      const row=modal.locator('.plan-grid > div').filter({has:owner.getByText(name,{exact:true})})
      await row.getByText(price,{exact:true}).waitFor()
      await row.getByText(units,{exact:true}).waitFor()
      const button=row.getByRole('button',{name:'Choose '+name,exact:true})
      assert.equal(await button.textContent(),'Test')
      assert(await button.isEnabled())
    }
    assert.deepEqual(await send('/api/creator/plans',{action:'status'}),status)
    console.log('Staging sandbox · all four offers verified, unknown SKU denied, return URL alone grants no coins')
  }
  console.log('Staging creator · Plans mode '+status.mode+', unlimited staging preserved')
  await owner.goto('/studio?template=pulse-patrol')
  await owner.getByLabel('Game title').fill('Private pilot')
  await owner.getByRole('button',{name:'Create private draft'}).click()
  await owner.waitForURL(/studio\/[a-f0-9-]{36}/)
  const id=new URL(owner.url()).pathname.split('/').at(-1)
  const {game}=await (await owner.request.get('/api/games/'+id)).json()
  assert.equal(game.kit.family,'patrol')
  assert.equal(game.live,null)
  await owner.getByRole('button',{name:'Play preview',exact:true}).click()
  await owner.locator('[data-kit=patrol]').waitFor()
  console.log('Staging creator · private HD template persisted and played')
  assert.deepEqual(issues,[])
}finally{
  try{if(created){await send('/api/account/delete',{password:temp.password});console.log('Temporary creator removed')}}finally{await browser.close()}
}
