// Local only. The public market in real browsers: a guest on a phone, a seller
// and a buyer who runs a contest with a purchased licence. Ephemeral SQLite
// workers, test coins, no external hosts, payment keys or real accounts.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {buildSync} from 'esbuild'
import {creativeLocal} from './creative-local.mjs'

const from=process.argv.find(a=>a.startsWith('--build='))?.slice(8)
const issues=[],shots='.tmp/market/'
mkdirSync(shots,{recursive:true})
const built=buildSync({bundle:true,write:false,format:'esm',platform:'node',stdin:{resolveDir:process.cwd(),contents:
  "export {buildKit,starterSpec} from './src/kits';export {creativeWorld} from './src/creative/project';export {baseConfig} from './src/game/engine'"}}).outputFiles[0].text
const {buildKit,starterSpec,creativeWorld,baseConfig}=await import('data:text/javascript;base64,'+Buffer.from(built).toString('base64'))
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues,
  from?{siteBundle:from+'/worker/site.js',assetDirectory:from+'/dist'}:{})
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)
const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']}).catch(async e=>{await local.dispose();throw e})
let phase='setup',active
async function visitor(name,width,height,credentials=false){
  const c=await browser.newContext({baseURL:origin,viewport:{width,height},isMobile:width<500,hasTouch:width<500,locale:'en-GB',
    ignoreHTTPSErrors:true,serviceWorkers:'block',...(credentials&&{httpCredentials:{...login,origin,send:'always'}})})
  await c.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin||['data:','blob:'].includes(url.protocol))return route.continue()
    issues.push(name+' blocked external request to '+url.hostname)
    return route.abort()
  })
  const p=await c.newPage()
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>issues.push(name+': '+e.message))
  p.on('console',m=>{if(m.type()==='error'&&!/status of 40[149]/.test(m.text()))issues.push(name+' console: '+m.text())})
  return {c,p}
}
async function creator(prefix,width,height){
  const who=await visitor(prefix,width,height,true),name=prefix+'_'+randomUUID().slice(0,6)
  const call=async(path,data)=>{
    const r=await who.c.request.post(path,{data,headers:{Origin:origin}})
    assert(r.ok(),path+' '+r.status()+' '+await r.text())
    return r.json()
  }
  await call('/api/signup',{username:name,password:randomUUID()})
  return {...who,name,call}
}
async function picture(p,name){
  await p.evaluate(()=>document.fonts.ready)
  await p.waitForTimeout(400)
  await p.screenshot({path:shots+name+'.png',fullPage:true})
  const wide=await p.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
  assert(wide<=1,name+' overflows by '+wide+'px')
}
try{
  const seller=await creator('nora',1440,900),buyer=await creator('milo',1440,900),guest=await visitor('guest',390,844)
  phase='empty market'
  active=guest.p
  await guest.p.goto('/market')
  await guest.p.getByRole('heading',{name:'No products on sale yet'}).waitFor()
  await picture(guest.p,'empty-phone')

  phase='seller publishes and lists'
  active=seller.p
  const publish=async(draft,kinds)=>{
    const {game}=await seller.call('/api/games',{draft})
    await seller.call('/api/games/'+game.id+'/publish',{version:game.version,visibility:'public'})
    for(const [kind,price] of kinds)await seller.call('/api/games/exchange',{action:'list',id:game.id,version:game.version,kind,price,license:true})
    return game
  }
  const kit=(id,title,more={})=>({title,description:'A quick '+title.toLowerCase()+' round for one player.',prompt:'',config:creativeWorld(buildKit({...starterSpec(id),title,...more}))})
  await publish(kit('catch','Berry Basket'),[['template',50],['contest',40]])
  await publish(kit('snake','Garden Snake'),[['template',0]])
  await publish(kit('quiz','Coffee Quiz'),[['contest',60]])
  await publish({title:'Fox Run',description:'Jump over the gaps.',prompt:'',config:{...baseConfig,durationSeconds:30},art:2},[['template',25],['frame',10]])
  await seller.p.goto('/my-games?sell=1')
  await seller.p.locator('.lab-store label',{hasText:/^Product/}).locator('select').selectOption('contest')
  await seller.p.getByText('run this version of',{exact:false}).waitFor()
  await seller.p.screenshot({path:shots+'sell.png'})

  phase='guest browses, filters and plays'
  active=guest.p
  await guest.p.reload()
  await guest.p.getByText('6 products').waitFor()
  await guest.p.locator('.market-card').last().scrollIntoViewIfNeeded()
  await guest.p.locator('.market-card .site-cover>div').first().waitFor()
  await picture(guest.p,'market-phone')
  await guest.p.getByRole('button',{name:'Contest licences'}).click()
  await guest.p.getByText('2 products').waitFor()
  assert.match(guest.p.url(),/\?type=contest$/)
  await guest.p.getByRole('searchbox').fill('berry')
  await guest.p.getByText('1 product',{exact:true}).waitFor()
  await guest.p.reload()
  await guest.p.getByText('1 product',{exact:true}).waitFor()
  assert.equal(await guest.p.getByRole('searchbox').inputValue(),'berry')
  await guest.p.locator('.market-card').click()
  await guest.p.getByRole('heading',{level:1,name:'Berry Basket'}).waitFor()
  await picture(guest.p,'product-phone')
  const product=new URL(guest.p.url()).pathname
  await guest.p.getByRole('button',{name:'Play the game'}).click()
  const frame=guest.p.frameLocator('.market-stage iframe')
  await frame.getByRole('button',{name:'Play here'}).click()
  await frame.locator('canvas').first().waitFor()
  await guest.p.waitForTimeout(800)
  await guest.p.screenshot({path:shots+'product-playing.png'})
  await guest.p.getByRole('link',{name:'@'+seller.name,exact:true}).first().click()
  await guest.p.getByRole('heading',{level:1,name:'@'+seller.name}).waitFor()
  await guest.p.getByText('6 products on sale').waitFor()
  await guest.p.goto('/market/'+randomUUID())
  await guest.p.getByRole('heading',{name:'This product is not available'}).waitFor()

  phase='home header'
  // The creator home page sits behind the staging login.
  active=buyer.p
  for(const [width,name] of [[390,'home-phone'],[1440,'home']]){
    const who=buyer.p
    await who.setViewportSize({width,height:900})
    await who.goto('/')
    if(width<500)await who.getByRole('button',{name:'Menu'}).click()
    const link=who.getByRole('link',{name:'Market',exact:true})
    await link.waitFor()
    if(width<500)await who.getByRole('button',{name:'Menu'}).click()
    else assert(await who.locator('.home-nav').evaluate(nav=>nav.offsetHeight<110),'The home header wraps to a second row')
    await who.getByRole('link',{name:/^Buy and sell on the market/}).scrollIntoViewIfNeeded()
    await who.evaluate(()=>scrollTo(0,0))
    await who.waitForTimeout(500)
    await who.screenshot({path:shots+name+'.png',fullPage:true})
    const wide=await who.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)
    assert(wide<=1,name+' overflows by '+wide+'px')
  }
  phase='buyer gets the licence'
  await buyer.p.goto('/market')
  await buyer.p.getByText('6 products').waitFor()
  await buyer.p.locator('.market-card').last().scrollIntoViewIfNeeded()
  await buyer.p.locator('.market-card .site-cover>div').first().waitFor()
  await picture(buyer.p,'market')
  await buyer.p.goto(product)
  await buyer.p.getByRole('heading',{level:1,name:'Berry Basket'}).waitFor()
  await picture(buyer.p,'product')
  await buyer.p.getByRole('link',{name:'Buy with a creator account'}).click()
  const shop=buyer.p.getByRole('dialog')
  await shop.getByRole('button',{name:'Buy for 40 coins'}).or(shop.getByRole('button',{name:'Unlock for 40 coins'})).click()
  await shop.getByText('Licence added.',{exact:false}).waitFor()
  await buyer.p.screenshot({path:shots+'bought.png'})
  await shop.getByRole('link',{name:'Create a contest'}).click()
  phase='contest with the licensed game'
  await buyer.p.waitForURL(/\/campaigns\/new\?licence=/)
  await buyer.p.getByLabel('Contest name',{exact:true}).fill('Basket Week')
  assert.match(await buyer.p.getByLabel('Game to play').inputValue(),/^licence:/)
  await buyer.p.getByLabel('Organiser',{exact:true}).fill('Corner Shop')
  await buyer.p.getByLabel('Contact for players').fill('hello@example.com')
  await buyer.p.getByRole('button',{name:'Fill in a template'}).click()
  await picture(buyer.p,'contest-licence')
  await buyer.p.getByRole('button',{name:'Save draft'}).click()
  await buyer.p.waitForURL(/\/campaigns\/[a-f0-9-]{36}$/)
  await buyer.p.getByRole('button',{name:'Publish contest'}).click()
  await buyer.p.getByRole('link',{name:'Open contest page'}).waitFor()
  await guest.p.goto(product)
  await guest.p.getByText('1 sale',{exact:true}).waitFor()
  const card=await guest.c.request.get(product,{headers:{'User-Agent':'Twitterbot/1.0'}})
  assert.match(await card.text(),/og:title" content="Berry Basket by @[\s\S]*og:image" content="[^"]+\/art\/kit-catch\.webp"/)
  assert.deepEqual(issues,[])
  console.log('Market passed: empty state, listing, guest search and play, seller page, licence purchase, contest and share card.')
}catch(e){
  await active?.screenshot({path:shots+'failure.png',fullPage:true}).catch(()=>{})
  console.error('Failed during: '+phase,issues)
  throw e
}finally{
  await browser.close()
  await local.dispose()
}
