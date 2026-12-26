// Requires a staging build and dry-run worker bundles. Uses an isolated creator,
// an unlisted test game and an anonymous touch browser, with no AI charges.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const live=process.argv.includes('--staging')
const issues=[],cleanup=[]
const fake=()=>{throw Error('Unexpected external API call')}
const {local,origin,login}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await creativeLocal(fake,issues)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const context=(creator=true)=>browser.newContext({baseURL:origin,viewport:{width:1400,height:940},serviceWorkers:'block',ignoreHTTPSErrors:!live,
  ...creator?{httpCredentials:{...login,origin,send:'always'}}:{}})
async function api(c,path,data){
  const r=await c.request.fetch(path,{method:data?'POST':'GET',data,maxRedirects:0,headers:{Origin:origin}})
  if(!r.ok())throw Error(path.split('/')[2]+' returned '+r.status())
  return r.json()
}
async function signup(){
  const c=await context()
  const user={username:'tile_'+randomUUID().slice(0,8),password:randomUUID()}
  await api(c,'/api/signup',user)
  cleanup.push(()=>api(c,'/api/account/delete',{password:user.password}))
  return c
}
let mobile
const start=async(p,name)=>p.getByRole('button',{name,exact:true}).click()
const entries=[]
async function check(p,compact){
  let responses=0
  p.on('response',r=>{if(r.url().endsWith('/api/world/tiles')){responses++;if(!r.ok())issues.push(r.status())}})
  await start(p,compact?'Play now':'Play preview')
  await p.getByTestId('free-play').waitFor()
  await p.waitForFunction(n=>{
    const c=document.querySelector('[data-testid=free-play]')
    if(!c?.dataset.streamStats)return false
    const stats=JSON.parse(c.dataset.streamStats)
    return stats.active===n&&stats.renderer.removals>0&&stats.pending===0&&+c.dataset.tick>=28
  },compact?9:25,{timeout:45000})
  const data=await p.getByTestId('free-play').evaluate(c=>({...c.dataset}))
  const stats=JSON.parse(data.streamStats)
  console.log(compact?'Guest mobile':'Studio desktop',stats.received,'tiles received',stats.bytes,'bytes',stats.renderer.removals,'evicted',stats.fallback,'fallback',data.drawCalls,'draw calls')
  assert(responses>0&&stats.received>=stats.active-1&&stats.fallback===0)
  assert(+data.streamVisible>0&&+data.streamInstances>0&&stats.renderer.allocations<=stats.active)
  assert.equal(data.renderer,'three')
  await p.screenshot({path:'.tmp/world-'+(live?'remote':'local')+(compact?'-mobile':'-desktop')+'.png'})
  return stats
}
try{
  const creator=await signup()
  const p=await creator.newPage()
  p.on('pageerror',e=>issues.push(e.name))
  await p.goto('/studio?mode=creative&format=3d')
  await start(p,'Try Sky Courier')
  await p.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const path='/api/games/'+new URL(p.url()).pathname.split('/').pop()
  await check(p,false)
  const {game}=await api(creator,path+'/publish',{version:1,visibility:'unlisted',expectedRelease:null})
  assert.match(game.live.path,/^\/play\/u\/[a-f0-9]{32}$/)
  await p.goto('/studio?mode=creative&format=3d')
  mobile=await browser.newContext({baseURL:origin,hasTouch:true,isMobile:true,viewport:{width:390,height:844},ignoreHTTPSErrors:!live})
  const guest=await mobile.newPage()
  guest.on('pageerror',e=>issues.push(e.name))
  await guest.goto(game.live.path)
  await check(guest,true)
  await start(guest,'Pause')
  await start(guest,'Save & exit')
  await guest.getByRole('button',{name:'Continue game',exact:true}).waitFor()
  await guest.reload()
  await start(guest,'Continue game')
  await start(guest,'Resume')
  await guest.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.streamTiles)===9)
  await mobile.close()
  await start(p,'Try Lantern Strike')
  await p.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  await start(p,'Play preview')
  await p.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>8)
  const canvas=p.getByTestId('free-play')
  await canvas.click()
  await p.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>24)
  const data=await canvas.evaluate(c=>({...c.dataset}))
  assert.equal(data.renderer,'three')
  assert(!data.streamStats&&+data.drawCalls>0)
  await p.screenshot({path:'.tmp/physics-'+(live?'remote':'local')+'.png'})
  console.log('Terrain resume and physics preview passed')
  assert.deepEqual(issues,[])
}catch(err){
  console.log('Browser problems',issues.map(i=>i?.name??i))
  for(const c of browser.contexts())for(const p of c.pages())entries.push(await p.locator('body').innerText().then(t=>t.slice(-260)).catch(()=>'-'))
  console.log(entries)
  throw err
}finally{
  const cleared=await Promise.allSettled(cleanup.map(f=>f()))
  await browser.close()
  await local?.dispose()
  assert(cleared.every(r=>r.status==='fulfilled'),'Temporary account cleanup failed')
  console.log('Temporary accounts removed',cleared.length)
}
