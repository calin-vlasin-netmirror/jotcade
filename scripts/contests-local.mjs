// Local only. A complete contest in real browsers: organiser, two players on
// different screens and an iframe on another site. Uses ephemeral SQLite workers.
// No external hosts, generation, payment keys, real accounts or deployment.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const from=process.argv.find(a=>a.startsWith('--build='))?.slice(8)
const issues=[],shots='.tmp/contests/'
mkdirSync(shots,{recursive:true})
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues,
  from?{siteBundle:from+'/worker/site.js',assetDirectory:from+'/dist'}:{})
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)
const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader',
  // The invented shop is public while this server is local. Chrome would block that frame.
  '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessForSubframeNavigations']}).catch(async e=>{await local.dispose();throw e})
const other='https://shop.example'
let phase='setup',active
async function visitor(name,width,height,credentials=false){
  const c=await browser.newContext({baseURL:origin,viewport:{width,height},isMobile:width<500,hasTouch:width<500,locale:'en-GB',acceptDownloads:true,
    ignoreHTTPSErrors:true,serviceWorkers:'block',...(credentials&&{httpCredentials:{...login,origin,send:'always'}})})
  await c.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue()
    if(url.origin===other&&url.pathname==='/')return route.fulfill({contentType:'text/html',body:`<title>Shop</title><h1>Our shop</h1><iframe src="${origin}/embed/c/${url.searchParams.get('c')}" style="width:100%;height:1500px;border:0"></iframe>`})
    if(url.origin===other)return route.fulfill({status:404,body:''})
    issues.push(name+' blocked external request to '+url.hostname)
    return route.abort()
  })
  const p=await c.newPage()
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>issues.push(name+': '+e.message))
  p.on('console',m=>{if(m.type()==='error'&&!/status of 40[149]/.test(m.text()))issues.push(name+' console: '+m.text())})
  return {c,p}
}
async function picture(p,name){
  await p.evaluate(()=>document.fonts.ready)
  await p.screenshot({path:shots+name+'.png',fullPage:true})
  const wide=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
  assert(wide<=1,name+' overflows by '+wide+'px')
}
// Starts a round and leaves the hero where it is until time runs out.
async function round(scope,page){
  await scope.locator('.free-player[data-phase=running]').waitFor({timeout:15000})
  await scope.getByTestId('free-play').click({position:{x:60,y:60}})
  await page.keyboard.press('Space')
}
try{
  phase='organiser creates a contest'
  const owner=await visitor('organiser',1440,900,true)
  active=owner.p
  const signup=await owner.c.request.post('/api/signup',{data:{username:'baker_'+randomUUID().slice(0,6),password:randomUUID()},headers:{Origin:origin}})
  assert(signup.ok())
  await owner.p.goto('/campaigns')
  await owner.p.getByRole('heading',{level:1}).waitFor()
  await picture(owner.p,'landing')
  await owner.p.goto('/campaigns/new?format=catch')
  const field=name=>owner.p.getByLabel(name,{exact:true})
  assert(await owner.p.getByRole('button',{name:'Publish contest'}).isDisabled())
  await field('Contest name').fill('Berry Rush')
  await field('Organiser').fill('Corner Bakery')
  await field('Prize (optional)').fill('A birthday cake for twelve')
  await owner.p.getByLabel('Contact for players').fill('hello@example.com')
  await owner.p.getByLabel('Introduction').fill('Catch berries for the new summer menu.')
  await owner.p.getByLabel('Button text (optional)').fill('See the menu')
  await owner.p.getByLabel('Button link').fill('https://shop.example/menu')
  await owner.p.getByLabel('Round length').selectOption('30')
  await owner.p.getByText('Required',{exact:true}).click()
  await owner.p.getByRole('button',{name:'Fill in a template'}).click()
  const past=await owner.p.evaluate(()=>{const d=new Date(Date.now()-3600000);return new Date(d-d.getTimezoneOffset()*60000).toISOString().slice(0,16)})
  await field('Opens').fill(past)
  assert.equal(await owner.p.getByLabel('Name in the game').inputValue(),'Corner Bakery')
  await picture(owner.p,'editor')
  await owner.p.getByRole('button',{name:'Save draft'}).click()
  await owner.p.waitForURL(/\/campaigns\/[a-f0-9-]{36}$/)
  await owner.p.getByRole('button',{name:'Publish contest'}).click()
  await owner.p.getByRole('link',{name:'Open contest page'}).waitFor()
  const link=await owner.p.getByRole('textbox',{name:'Link',exact:true}).inputValue()
  assert.match(link,/\/c\/berry-rush-[a-z0-9]{5}$/)
  const slug=link.split('/').pop()

  phase='players without an account, at the same time'
  const phone=await visitor('phone',390,844),framed=await visitor('framed',1280,1600)
  await phone.p.goto('/c/'+slug)
  await phone.p.getByRole('heading',{name:'Berry Rush'}).waitFor()
  await picture(phone.p,'player-phone-start')
  await framed.p.goto(other+'/?c='+slug)
  const frame=framed.p.frameLocator('iframe')
  await phone.p.getByRole('button',{name:'Play',exact:true}).click()
  active=framed.p
  await frame.getByRole('button',{name:'Play',exact:true}).click()
  await Promise.all([round(phone.p,phone.p),round(frame,framed.p)])
  active=phone.p
  await phone.p.getByRole('heading',{name:/^Save your score/}).waitFor({timeout:60000})
  await picture(phone.p,'player-phone-form')
  await phone.p.getByLabel('Name shown on the leaderboard').fill('Ana')
  await phone.p.getByLabel('Email address').fill('ana@example.com')
  await phone.p.getByText('I accept the contest rules.').click()
  await phone.p.getByText(/^I am at least/).click()
  await phone.p.getByRole('button',{name:'Enter the contest'}).click()
  await phone.p.locator('.contest-me').getByText('Ana').waitFor()
  await picture(phone.p,'player-phone-done')
  await phone.p.reload()
  await phone.p.locator('.contest-me').getByText('Ana').waitFor()
  phase='contest inside another site'
  active=framed.p
  await frame.getByRole('heading',{name:/^Save your score/}).waitFor({timeout:30000})
  await frame.getByLabel('Name shown on the leaderboard').fill('Bob')
  await frame.getByLabel('Email address').fill('bob@example.com')
  await frame.getByText('I accept the contest rules.').click()
  await frame.getByText(/^I am at least/).click()
  await frame.getByRole('button',{name:'Enter the contest'}).click()
  await frame.locator('.contest-board [data-you=true]').getByText('Bob').waitFor()
  await picture(framed.p,'player-embedded')

  phase='results'
  active=owner.p
  await owner.p.reload()
  await owner.p.getByRole('cell',{name:'bob@example.com'}).waitFor()
  await picture(owner.p,'results')
  const [file]=await Promise.all([owner.p.waitForEvent('download'),owner.p.getByRole('button',{name:'Download CSV'}).click()])
  const csv=await readFile(await file.path(),'utf8')
  assert.match(csv,/ana@example\.com/)
  assert.equal(csv.trim().split('\r\n').length,3)
  await owner.p.getByRole('button',{name:'Watch the best round of Ana'}).click()
  await owner.p.getByRole('button',{name:'4×'}).click()
  await owner.p.waitForFunction(()=>document.querySelector('.contest-watch progress')?.value>.3)
  await owner.p.screenshot({path:shots+'watch.png'})
  await owner.p.getByRole('button',{name:'Close'}).click()
  owner.p.on('dialog',d=>void d.accept())
  await owner.p.getByRole('button',{name:'End contest now'}).click()
  await owner.p.getByText('The contest is closed.').waitFor()
  phase='after the contest'
  active=phone.p
  await phone.p.reload()
  await phone.p.getByText('Final results are below.',{exact:false}).waitFor()
  assert.equal(await phone.p.getByRole('button',{name:'Play',exact:true}).count(),0)
  await phone.p.getByText('Your data').click()
  await phone.p.getByRole('button',{name:'Remove my entry'}).click()
  await phone.p.getByRole('button',{name:'Yes, remove'}).click()
  await phone.p.getByText('Your entry was removed.').waitFor()
  await owner.p.goto('/campaigns/mine')
  await owner.p.getByRole('heading',{name:'Berry Rush'}).waitFor()
  await picture(owner.p,'mine')
  assert.deepEqual(issues,[])
  console.log('Contest passed: draft, publish, phone player, embedded player, results, replay, close and removal.')
}catch(e){
  await active?.screenshot({path:shots+'failure.png',fullPage:true}).catch(()=>{})
  console.error('Failed during: '+phase,issues,active?.frames().map(f=>f.url()))
  throw e
}finally{
  await browser.close()
  await local.dispose()
}
