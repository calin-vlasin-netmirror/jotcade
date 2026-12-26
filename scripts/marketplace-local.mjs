// Local only. Uses the existing staging build and ephemeral SQLite workers.
// No external hosts, generation, payment keys, real accounts or deployment.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const issues=[]
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues)
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)
const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']}).catch(async e=>{await local.dispose();throw e})
const root='/api/games'
const path=root+'/exchange'
const draft={title:'Twilight Run',description:'Cross the skyline.',prompt:'seller private draft',
  config:{player:'fox',scene:'rooftops',lighting:'sunset',jumpCount:1,speed:'normal',obstacles:'normal',collectible:'coin',pointsPerItem:10,durationSeconds:30,seed:42}}
let phase='setup',active
const accounts=[]
const button=(page,name)=>page.getByRole('button',{name,exact:true})
const dialog=page=>page.getByRole('dialog')
const tab=(page,name)=>button(dialog(page),name).click()
const visible=(page,text)=>dialog(page).getByText(text,{exact:true}).first().waitFor()
async function api(c,url,data){
  const response=await c.request.fetch(url,{method:data?'POST':'GET',data,maxRedirects:0,headers:{Origin:origin}})
  assert(response.ok(),url+' returned '+response.status())
  return response.json()
}
async function signup(section,width,height){
  const c=await browser.newContext({baseURL:origin,viewport:{width,height},isMobile:width<500,hasTouch:width<500,
    ignoreHTTPSErrors:true,serviceWorkers:'block',httpCredentials:{...login,origin,send:'always'}})
  await c.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue()
    issues.push('Blocked external browser request to '+url.hostname)
    return route.abort()
  })
  const username=section+'_'+randomUUID().slice(0,6)
  const password=randomUUID()
  await api(c,'/api/signup',{username,password})
  accounts.push({c,password})
  const p=await c.newPage()
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>issues.push(e.message))
  return {username,c,p}
}
async function publish(c,title){
  const {game}=await api(c,root,{draft:{...draft,title}})
  const project=root+'/'+game.id
  const {game:{live}}=await api(c,project+'/publish',{version:1,visibility:'public',expectedRelease:null})
  return {project,live}
}
async function open(page,url='/my-games'){
  active=page
  await page.goto(url)
  await page.getByTestId('market-open').click()
  await dialog(page).locator('.lab-tabs').waitFor()
}
async function layout(page,label){
  await page.evaluate(async()=>{
    await document.fonts.ready
    await Promise.all(document.querySelector('dialog').getAnimations({subtree:true})
      .filter(a=>a.effect?.getTiming().iterations===1).map(a=>a.finished.catch(()=>{})))
  })
  const overflow=await dialog(page).evaluate(node=>{
    const candidates=[document.documentElement,node,...node.querySelectorAll('.lab-store,.lab-tabs,article,.lab-actions,button,a')]
    return candidates.filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+2)
      .map(n=>[n.nodeName,n.className,n.scrollWidth,n.clientWidth])
  })
  await page.screenshot({path:'.tmp/marketplace-'+label+'.png'})
  assert.deepEqual(overflow,[],label+' overflow '+JSON.stringify(overflow))
}
async function list(page,kind,price){
  await tab(page,'List')
  await visible(page,'The title shown is from your draft v2. The public game is still on v1.')
  assert.equal(await dialog(page).locator('select').first().locator('option:checked').textContent(),'Twilight Double · public v1 · draft v2')
  await dialog(page).getByRole('combobox',{name:/^Product/}).selectOption(kind)
  await dialog(page).getByRole('spinbutton').fill(String(price))
  const consent=dialog(page).getByRole('checkbox')
  assert(await button(dialog(page),'List on staging').isDisabled())
  await consent.check()
  if(kind==='premium')await layout(page,'list')
  await tab(page,'List on staging')
  await visible(page,'Listing saved. Check Browse.')
}
try{
  const seller=await signup('seller',390,844)
  const partner=await signup('partner',1280,800)
  const buyer=await signup('buyer',360,800)
  const {project,live}=await publish(seller.c,draft.title)
  await publish(partner.c,'Dawn Circuit')
  await api(seller.c,project,{version:1,draft:{...draft,title:'Twilight Double',config:{...draft.config,jumpCount:2}}})
  phase='mobile seller listing'
  await open(seller.p)
  await list(seller.p,'premium',105)
  await tab(seller.p,'Earnings')
  await dialog(seller.p).getByText(/Creator link · 90%/).click()
  const share=await dialog(seller.p).getByLabel('Share link').inputValue()
  assert(share.startsWith(origin+live.path+'?shop='))
  await dialog(seller.p).getByText('Invite a collaborator').click()
  await dialog(seller.p).getByLabel('Public creator handle').fill(partner.username)
  await dialog(seller.p).getByRole('checkbox').check()
  await layout(seller.p,'invite')
  await tab(seller.p,'Invite partner')
  await visible(seller.p,'Invitation saved in the creator’s marketplace library.')
  phase='desktop partner acceptance'
  await open(partner.p)
  await tab(partner.p,'Library')
  await tab(partner.p,'Accept terms')
  await tab(partner.p,'Start a private copy')
  await visible(partner.p,'Private copy created.')
  const privateLink=await dialog(partner.p).getByRole('link',{name:'Edit your copy'}).getAttribute('href')
  const fork=(await api(partner.c,root+'/'+privateLink.split('/').at(-1))).game
  assert.equal(fork.prompt,'')
  assert.equal(fork.live,null)
  assert.equal(fork.config.jumpCount,1)
  await layout(partner.p,'partner')
  phase='mobile buyer via creator link'
  await open(buyer.p,share)
  await layout(buyer.p,'shop')
  await dialog(buyer.p).getByRole('button',{name:/^(Buy|Unlock) for 105 coins$/}).click()
  await visible(buyer.p,'895 coins')
  await dialog(buyer.p).getByRole('link',{name:'Play edition'}).click()
  const editionURL=buyer.p.url()
  await buyer.p.getByRole('heading',{name:'Twilight Double'}).waitFor()
  await buyer.p.getByText(/Premium edition · v2/).waitFor()
  await button(buyer.p,'Play now').click()
  await buyer.p.locator('.player.active').waitFor()
  phase='mobile earnings and delisting'
  active=seller.p
  await tab(seller.p,'Earnings')
  await visible(seller.p,'71 test coins available')
  await visible(seller.p,'1 sale · 105 gross · 71 to you · 23 to partners · 11 to platform')
  await layout(seller.p,'earnings')
  phase='mobile creator earnings calculator'
  const calculator=dialog(seller.p).locator('.lab-estimate')
  await calculator.getByText('Help me earn',{exact:true}).click()
  await visible(seller.p,'40 extra test coins')
  await calculator.getByLabel('New visitors').fill('237')
  await calculator.getByLabel('Buyers (%)').fill('4.5')
  await visible(seller.p,'10 expected purchases · 1,050 gross')
  await visible(seller.p,'80 extra test coins')
  const totals=await calculator.locator('tbody td').evaluateAll(cells=>cells.map(c=>c.firstChild.textContent))
  assert.deepEqual(totals,['630','710','210','230','210','110'])
  await calculator.locator('table').scrollIntoViewIfNeeded()
  await layout(seller.p,'calculator')
  await calculator.getByLabel('Price in coins').fill('102')
  await calculator.getByRole('alert').waitFor()
  await calculator.getByLabel('Price in coins').fill('110')
  await tab(seller.p,'Review price in List')
  assert.equal(await dialog(seller.p).getByRole('spinbutton').inputValue(),'110')
  assert(await button(dialog(seller.p),'List on staging').isDisabled())
  assert.equal((await api(seller.c,path,{action:'browse'})).sales[0].price,105)
  await tab(seller.p,'Earnings')
  phase='mobile delisting'
  await tab(seller.p,'Stop listing')
  await visible(seller.p,'Removed from sale.')
  phase='delisted purchase and license receipt'
  await open(buyer.p,live.path)
  await visible(buyer.p,'Your previous edition · v2')
  await open(buyer.p)
  await tab(buyer.p,'Library')
  await dialog(buyer.p).getByRole('link',{name:'Save receipt'}).scrollIntoViewIfNeeded()
  await layout(buyer.p,'receipt')
  const [download]=await Promise.all([buyer.p.waitForEvent('download'),dialog(buyer.p).getByRole('link',{name:'Save receipt'}).click()])
  const license=JSON.parse(await readFile(await download.path(),'utf8'))
  assert.equal(license.sandbox,true)
  assert.equal(license.holder,buyer.username)
  assert.equal(license.receipt.release,1)
  assert.equal(license.receipt.premiumVersion,2)
  assert(!JSON.stringify(license).includes('seller private draft'))
  phase='refund reverses partner earnings'
  await dialog(buyer.p).getByText('Request a refund').click()
  await tab(buyer.p,'Does not work')
  await visible(buyer.p,'Request sent.')
  active=partner.p
  await tab(partner.p,'Earnings')
  await visible(partner.p,'23 test coins on hold')
  assert(await button(dialog(partner.p),'Simulate payout').isDisabled())
  active=seller.p
  await tab(seller.p,'Earnings')
  await tab(seller.p,'Refund 105 coins')
  await visible(seller.p,'Purchase refunded.')
  await visible(seller.p,'0 test coins available')
  assert.equal((await api(partner.c,path,{action:'browse'})).wallet.earned,0)
  active=buyer.p
  await buyer.p.goto(editionURL)
  await buyer.p.getByRole('alert').filter({hasText:'This premium edition is unavailable.'}).waitFor()
  phase='mobile template discovery and reuse'
  active=seller.p
  await list(seller.p,'template',50)
  await open(buyer.p)
  await visible(buyer.p,'1000 coins')
  await dialog(buyer.p).getByRole('searchbox').fill('@'+seller.username)
  await dialog(buyer.p).getByLabel('Product type').selectOption('template')
  await layout(buyer.p,'browse')
  await dialog(buyer.p).getByRole('button',{name:/^(Buy|Unlock) for 50 coins$/}).click()
  await visible(buyer.p,'Private copy added to My Games.')
  const link=dialog(buyer.p).getByRole('link',{name:'Open copy'})
  const href=await link.getAttribute('href')
  await link.click()
  await buyer.p.waitForURL(origin+href)
  const {game}=await api(buyer.c,root+'/'+href.split('/').at(-1))
  assert.deepEqual(game.config,draft.config)
  assert.equal(game.prompt,'')
  assert.equal(game.live,null)
  assert.deepEqual(issues,[])
  console.log('Marketplace browser checks passed: 360px and 390px mobile, 1280px desktop, premium, partner, direct sale, play, simulated calculator, delisting, JSON receipt, refund and template.')
}catch(error){
  console.error('Marketplace failure during '+phase,issues)
  if(active)await active.screenshot({path:'.tmp/marketplace-error.png'}).catch(()=>{})
  throw error
}finally{
  const results=await Promise.allSettled(accounts.map(({c,password})=>api(c,'/api/account/delete',{password})))
  await browser.close()
  await local.dispose()
  assert(results.every(r=>r.status==='fulfilled'),'Temporary account cleanup failed')
}
