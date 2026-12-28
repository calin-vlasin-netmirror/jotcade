// Local only. Ready formats in a real browser: a guest changes, plays and
// downloads one, a creator saves it in Studio and changes the options later.
// Ephemeral SQLite workers. No generation, external hosts or real accounts.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const from=process.argv.find(a=>a.startsWith('--build='))?.slice(8)
const issues=[],shots='.tmp/formats/'
mkdirSync(shots,{recursive:true})
const {local,origin,login}=await creativeLocal(()=>assert.fail('Unexpected generation'),issues,
  from?{siteBundle:from+'/worker/site.js',assetDirectory:from+'/dist'}:{})
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const executablePath=process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined)
const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']}).catch(async e=>{await local.dispose();throw e})
let phase='setup',active
async function visitor(name,width,height,credentials=false){
  const c=await browser.newContext({baseURL:origin,viewport:{width,height},isMobile:width<500,hasTouch:width<500,acceptDownloads:true,
    ignoreHTTPSErrors:true,serviceWorkers:'block',...(credentials&&{httpCredentials:{...login,origin,send:'always'}})})
  await c.route('**/*',route=>{
    const url=new URL(route.request().url())
    if(url.origin===origin||['data:','blob:','file:'].includes(url.protocol))return route.continue()
    issues.push(name+' blocked external request to '+url.hostname)
    return route.abort()
  })
  const p=await c.newPage()
  p.setDefaultTimeout(9000)
  p.on('pageerror',e=>issues.push(name+': '+e.message))
  p.on('console',m=>{if(m.type()==='error'&&!/status of 40[149]/.test(m.text()))issues.push(name+' console: '+m.text())})
  return {c,p}
}
try{
  phase='guest changes, plays and downloads'
  const guest=await visitor('guest',390,844)
  active=guest.p
  await guest.p.goto('/kits/catch')
  await guest.p.getByLabel('Game title',{exact:true}).fill('Apple Rain')
  await guest.p.getByRole('button',{name:'Play this version'}).click()
  await guest.p.locator('.free-player[data-phase=running]').waitFor()
  await guest.p.screenshot({path:shots+'phone.png'})
  const [file]=await Promise.all([guest.p.waitForEvent('download'),guest.p.getByRole('button',{name:/Download/}).click()])
  assert.equal(file.suggestedFilename(),'apple-rain.html')
  await file.saveAs(shots+'apple-rain.html')
  const offline=await guest.c.newPage()
  await offline.goto(pathToFileURL(shots+'apple-rain.html').href)
  await offline.getByText('Apple Rain').first().waitFor()
  await offline.close()

  phase='creator opens the format in Studio'
  const creator=await visitor('creator',1440,900,true)
  active=creator.p
  const signup=await creator.c.request.post('/api/signup',{data:{username:'mara_'+randomUUID().slice(0,6),password:randomUUID()},headers:{Origin:origin}})
  assert(signup.ok())
  await creator.p.goto('/kits')
  await creator.p.locator('.site-card img').last().scrollIntoViewIfNeeded()
  await creator.p.waitForFunction(()=>[...document.querySelectorAll('.site-card img')].every(i=>i.complete&&i.naturalWidth))
  await creator.p.evaluate(()=>scrollTo(0,0))
  await creator.p.screenshot({path:shots+'formats.png'})
  await creator.p.goto('/kits/snake')
  await creator.p.getByLabel('Game title',{exact:true}).fill('Garden Trail')
  await creator.p.getByRole('button',{name:'Open in Studio'}).click()
  await creator.p.waitForURL(/\/studio\/[a-f0-9-]{36}/,{timeout:20000})
  await creator.p.getByText('Garden Trail').first().waitFor()
  phase='creator changes the options of the saved project'
  await creator.p.goto('/my-games')
  await creator.p.getByRole('link',{name:'Change format options'}).click()
  await creator.p.waitForURL(/\/kits\/snake\?project=/)
  await creator.p.getByRole('button',{name:'Save to Garden Trail'}).waitFor()
  await creator.p.getByLabel('Game title',{exact:true}).fill('Forest Trail')
  await creator.p.getByRole('button',{name:'Save to Garden Trail'}).click()
  await creator.p.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  await creator.p.goto('/my-games')
  await creator.p.getByRole('heading',{name:'Forest Trail'}).waitFor()
  await creator.p.screenshot({path:shots+'my-games.png'})
  const {games}=await (await creator.c.request.get('/api/games/manage')).json()
  assert.equal(games.length,1)
  assert.equal(games[0].version,2)
  assert.deepEqual(issues,[])
  console.log('Formats passed: phone play, offline download, Studio project and later option changes.')
}catch(e){
  await active?.screenshot({path:shots+'failure.png'}).catch(()=>{})
  console.error('Failed during: '+phase,issues)
  throw e
}finally{
  await browser.close()
  await local.dispose()
}
