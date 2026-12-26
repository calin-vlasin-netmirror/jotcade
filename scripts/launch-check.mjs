// Exercise anonymous and owner flows. Remote mode only reads public pages.
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
import {existsSync,readFileSync} from 'node:fs'
import {unzipSync} from 'fflate'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
const issues=[],remote=process.argv.includes('--staging')
const {local,origin,login}=remote?{origin:'https://staging.jotcade.com'}:await creativeLocal(()=>assert.fail('unexpected generation'),issues)
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
let browser,phase
try{
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined),args:['--enable-unsafe-swiftshader']})
  async function open(width,admin=false){
    const page=await browser.newPage({baseURL:origin,ignoreHTTPSErrors:!remote,viewport:{width,height:915},
      ...(admin?{httpCredentials:{...login,origin,send:'always'}}:{})})
    page.setDefaultTimeout(18000)
    page.on('pageerror',e=>issues.push(e.message))
    return page
  }
  const click=(p,name)=>p.getByRole('button',{name,exact:true}).click()
  const fit=async page=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal scroll in '+phase)
  const guest=await open(390)
  phase='family playlist'
  const requests=[]
  guest.on('request',req=>requests.push(new URL(req.url()).pathname))
  await guest.goto('/explore?family=1')
  await click(guest,'Rooftop Rush')
  await guest.locator('canvas').first().waitFor()
  await fit(guest)
  assert(!requests.some(path=>/^\/api\/(player|reviews|games|billing|explore)/.test(path)))
  phase='play feed'
  await guest.goto('/explore')
  await guest.getByText('Daily challenge',{exact:true}).waitFor()
  await click(guest,'Play feed')
  const modal=guest.getByRole('dialog')
  await modal.locator('iframe').waitFor()
  const first=await modal.locator('iframe').getAttribute('src')
  await click(guest,'Next ↓')
  await guest.waitForFunction(url=>document.querySelector('iframe')?.getAttribute('src')!==url,first)
  await modal.locator('iframe').waitFor()
  await fit(guest)
  phase='challenge'
  await guest.goto('/play/rooftop-rush?beat=123&v=1')
  await guest.getByText(/Friend challenge · Beat 123/).waitFor()
  await guest.locator('.community-thread summary').click()
  await guest.getByRole('button',{name:'Log in to join',exact:true}).waitFor()
  await fit(guest)
  await guest.goto('/play/rooftop-rush?beat=123&v=2')
  await guest.getByText(/challenge has expired/).waitFor()
  const zip=await guest.request.get('/portable-runtime.zip')
  assert(zip.ok()&&unzipSync(await zip.body())['index.html'])
  console.log('Family arcade, mobile play feed, score links, expired challenge and runtime passed')
  if(!remote){
    const owner=await open(1320,true)
    const send=async(path,data,code=200)=>{
      const res=await owner.request.post(path,{headers:{Origin:origin},data})
      assert.equal(res.status(),code,path+' returned '+res.status())
      return res.json()
    }
    phase='public template'
    await send('/api/signup',{username:'creator_qa',password:randomUUID()})
    await owner.goto('/studio?template=rooftop-rush')
    await owner.getByLabel('Game title').fill('Morning Bridge')
    await click(owner,'Create private draft')
    await owner.waitForURL(/studio\/[a-f0-9-]{36}/)
    const project=new URL(owner.url()).pathname.split('/').at(-1)
    const path='/api/games/'+project+'/publish'
    await send(path,{version:1,visibility:'public',changelog:'Send me your password'},422)
    const release=await send(path,{version:1,visibility:'public'})
    await owner.goto('/my-games')
    phase='experiment'
    await click(owner,'Player insights')
    await click(owner,'Open playtest lab')
    await click(owner,'Run A/B')
    await owner.locator('button[aria-pressed=true]').filter({hasText:'Run A/B'}).waitFor()
    await click(owner,'Use hint')
    await owner.locator('button[aria-pressed=true]').filter({hasText:'Use hint'}).waitFor()
    const link=await owner.getByLabel('Campaign link').inputValue()
    assert.equal(link,origin+release.game.live.path+'?via=discord')
    await guest.goto(link)
    await guest.locator('.play-options summary').click()
    await guest.getByLabel(/Count my return/).check()
    await guest.getByLabel(/Record next run/).check()
    const verified=guest.waitForResponse(r=>r.url().endsWith('/finish'))
    await click(guest,'Play now')
    await guest.locator('.play-tip').waitFor()
    assert.equal((await verified).status(),200)
    await guest.getByText('Save clip',{exact:true}).waitFor()
    assert(await guest.locator('.clip-tools video').evaluate(v=>v.src.startsWith('blob:')))
    await click(owner,'Refresh playtest lab')
    await owner.getByRole('rowheader',{name:'discord',exact:true}).waitFor()
    const lab=await send('/api/games/insights',{project,action:'lab'})
    assert.deepEqual(lab.channels,[{channel:'discord',starts:1,verified:1}])
    assert.equal(lab.spots.length,1)
    assert.equal(lab.retention.guests,1)
    await owner.locator('.loss-map span').first().waitFor()
    await owner.setViewportSize({width:390,height:890})
    await fit(owner)
    await owner.screenshot({path:'.tmp/lab-34.png'})
    await click(owner,'Close')
    phase='portable release'
    await click(owner,'Export game')
    await owner.getByLabel(/distribution rights/).check()
    const download=owner.waitForEvent('download')
    await click(owner,'Download ZIP')
    const contents=unzipSync(readFileSync(await (await download).path()))
    assert(contents['web/game.json']&&contents['web/index.html'])
    const game=JSON.parse(new TextDecoder().decode(contents['web/game.json']))
    assert.equal(game.title,'Morning Bridge')
    assert(!game.creator&&!game.prompt)
    phase='discussion and reactions'
    await owner.goto(release.game.live.path)
    await owner.locator('.community-thread summary').click()
    const input=owner.getByLabel('Game comment')
    await input.fill('Send me your password')
    await click(owner,'Post comment')
    await owner.getByText(/Remove private contact details/).waitFor()
    await input.fill('Can you get all the coins?')
    await click(owner,'Post comment')
    await click(owner,'Refresh')
    await owner.getByText('Can you get all the coins?').waitFor()
    const fan=await open(390,true)
    const joined=await fan.request.post('/api/signup',{headers:{Origin:origin},data:{username:'fan_34',password:randomUUID()}})
    assert(joined.ok())
    await fan.goto(release.game.live.path)
    await fan.locator('.community-thread summary').click()
    await click(fan,'Like · 0')
    await fan.getByText('Liked · 1',{exact:true}).waitFor()
    await click(fan,'Report & hide')
    await fan.getByText('No comments yet.',{exact:true}).waitFor()
    await click(owner,'Delete comment')
    await owner.getByText('No comments yet.',{exact:true}).waitFor()
    console.log('Public comments, opt-in likes, filtering, reporting and removal passed')
    console.log('Owner publishing, moderation, A/B, replay check, clip, retention, lost position, channel, mobile and export passed')
  }
  assert.deepEqual(issues,[])
}catch(e){console.error(phase,issues);throw e}
finally{await browser?.close();await local?.dispose()}
