// Both staging Workers, the actual UI and ephemeral local SQLite. Only the
// Responses API is simulated. No external traffic, charges or public games.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
import {chooseGameType,chooseQuickBuild} from './studio-controls.mjs'

const sample=buildSync({entryPoints:['src/game2d/samples.ts'],format:'esm',bundle:true,write:false})
const {spaceSample}=await import('data:text/javascript;base64,'+Buffer.from(sample.outputFiles[0].contents).toString('base64'))
const original={...spaceSample,title:'Orbit Watch'}
const revised={...original,variables:['lives=5'],background:'#251246',
  instructions:original.instructions.replace('three get through','five get through')}
const idea='Protect the orbital relay from 12 drones. Move left or right and fire with Space.'
const edit='Give me five lives and change the sky to deep violet.'
const issues=[],calls=[],turns=[],saves=[],dismissals=[]
const dir='local-report/recovery'
mkdirSync(dir,{recursive:true})
function fixture(body){
  const name=body.text.format.name
  assert.equal(name,calls.length?'jotcade_world_edit_v1':'jotcade_world_v1')
  calls.push(name)
  return {game:calls.length===1?original:revised}
}
const {local,origin,login}=await creativeLocal(fixture,issues,{
  siteBundle:process.env.JOTCADE_LOCAL_SITE_BUNDLE,aiBundle:process.env.JOTCADE_LOCAL_AI_BUNDLE,
  assetDirectory:process.env.JOTCADE_LOCAL_SITE_ASSETS,
})
let browser,page,phase='setup'
const button=name=>page.getByRole('button',{name,exact:true})
const message=()=>page.getByRole('textbox',{name:'Message Jotcade AI'})
const ready=()=>page.locator('.chat-budget').filter({hasText:'Test mode'}).waitFor()
const chat=id=>'/api/studio-chat/'+id
const get=async(ctx,path)=>{
  const res=await ctx.request.get(path)
  assert.equal(res.status(),200,path)
  return res.json()
}
const write=(ctx,path,data)=>ctx.request.post(path,{headers:{Origin:origin},data})
const changed=(path)=>page.waitForResponse(res=>res.url()===origin+path&&res.request().method()==='POST')
const counts=(generations,versions)=>{
  assert.equal(calls.length,generations,phase+' provider calls')
  assert.equal(turns.length,generations,phase+' preview submissions')
  assert.equal(saves.length,versions,phase+' saves')
}
async function signup(){
  const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',
    viewport:{width:1380,height:920},httpCredentials:{...login,origin,send:'always'}})
  const username='pilot_'+randomUUID().slice(0,8)
  assert.equal((await write(context,'/api/signup',{username,password:randomUUID()})).status(),200)
  assert.equal((await get(context,'/api/session')).username,username)
  return context
}
async function studio(context,path){
  const p=await context.newPage()
  p.setDefaultTimeout(15000)
  p.on('pageerror',error=>issues.push(error.message))
  p.on('request',r=>{
    const u=new URL(r.url())
    if(u.protocol==='data:'||u.protocol==='blob:')return
    if(u.origin!==origin){issues.push('Unexpected origin');return}
    if(r.method()!=='POST')return
    if(u.pathname==='/api/preview')turns.push(r.postDataJSON())
    else if(/^\/api\/games(?:\/[0-9a-f-]{36})?$/.test(u.pathname))saves.push(r.postDataJSON())
    else if(u.pathname.startsWith('/api/studio-chat/'))dismissals.push(r.postDataJSON())
    else issues.push('Unexpected write '+u.pathname)
  })
  await p.goto(path)
  return p
}
async function snap(label,width,height){
  await page.setViewportSize({width,height})
  await page.locator('.studio-tabs').waitFor({state:width<=760?'visible':'hidden'})
  await page.evaluate(()=>document.fonts.ready)
  const bad=await page.locator('html,.chat-layout,.chat-feed,.chat-compose,.chat-buttons,.chat-review').evaluateAll(
    nodes=>nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.tagName))
  assert.deepEqual(bad,[],label+' overflow')
  await page.screenshot({path:dir+'/'+label+'-'+width+'.png',animations:'disabled'})
}
function assertOffer(history,version,position){
  const backup=history.recovery
  assert(backup&&backup.expires>Date.now(),'Active preview must be recoverable')
  assert.equal(backup.position,position)
  assert.equal(backup.version,version)
  assert.equal(history.cursor,position)
  assert.deepEqual(backup.config,version?revised:original)
}
try{
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  const owner=await signup(),other=await signup()
  phase='lose the response after the Worker has settled the first build'
  page=await studio(owner,'/studio')
  await ready()
  await chooseGameType(page,'2D Game')
  await message().fill(idea)
  await chooseQuickBuild(page)
  const thread=new URLSearchParams(new URL(page.url()).hash.slice(1)).get('thread')
  assert.match(thread,/^[a-f0-9-]{36}$/)
  let paid
  await page.route('**/api/preview',async route=>{
    if(route.request().method()!=='POST')return route.continue()
    // Settle on the server, then drop only the response to the browser.
    const upstream=await route.fetch({maxRetries:0,maxRedirects:0})
    paid={status:upstream.status(),data:await upstream.json()}
    await route.abort('connectionreset')
  })
  await Promise.all([
    page.waitForEvent('requestfailed',{predicate:r=>r.url()===origin+'/api/preview'&&r.method()==='POST'}),
    button('Generate game').click(),
  ])
  assert.equal(paid.status,200,paid.data.error)
  assert(paid.data.receipt.costMicros>0)
  assert.equal(paid.data.recoverable,true)
  assertOffer(await get(owner,chat(thread)),undefined,2)
  assert.deepEqual((await get(owner,'/api/games')).games,[])
  counts(1,0)
  await page.reload()
  await button('Restore preview').waitFor()
  await snap('restorable',1380,920)
  await page.setViewportSize({width:320,height:640})
  await page.reload()
  await button('Restore preview').waitFor()
  await snap('restorable',320,640)
  counts(1,0)
  await page.close()

  phase='cross-account checks'
  assert.equal((await other.request.get(chat(thread))).status(),404)
  assert.equal((await write(other,chat(thread),{dismiss:2})).status(),404)
  const stranger=await get(other,chat(randomUUID()))
  assert(!stranger.resumeThread&&!stranger.recovery)
  page=await studio(other,'/studio')
  await ready()
  assert.equal(await button('Open previous chat').count(),0)
  assert.equal(await button('Restore preview').count(),0)
  assert(!(await page.locator('body').innerText()).includes(idea))
  await page.close()
  assertOffer(await get(owner,chat(thread)),undefined,2)

  phase='new tab discovers the unsaved build'
  page=await studio(owner,'/studio')
  await button('Open previous chat').waitFor()
  assert(!(await page.locator('body').innerText()).includes(idea))
  await snap('return',390,844)
  await button('Open previous chat').click()
  await page.waitForURL(url=>url.hash==='#thread='+thread)
  await button('Restore preview').click()
  await button('Play preview').waitFor()
  counts(1,0)
  await page.reload()
  await button('Restore preview').waitFor()
  await snap('review',1380,920)
  await button('Restore preview').click()
  await button('Play preview').click()
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=game]')?.dataset.tick)>3)
  await button('Stop preview').click()
  await button('Save draft').waitFor()
  assert.deepEqual((await get(owner,'/api/games')).games,[])
  counts(1,0)
  phase='explicitly save the same build'
  await button('Save draft').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}(?:#preview)?$/)
  const id=new URL(page.url()).pathname.split('/').at(-1)
  const project=async()=>(await get(owner,'/api/games/'+id)).game
  const first=await project()
  assert.deepEqual(first.config,original)
  assert.equal(first.live,null)
  assert.equal(first.version,1)
  assert.equal(first.prompt,idea)
  assert.equal(saves[0].chatThread,thread)
  assert.equal(saves[0].chatCursor,2)
  const saved=await get(owner,chat(id))
  assert(!saved.recovery)
  assert.equal(saved.cursor,2)
  assert.equal(saved.messages[0].text,idea)
  assert(!(await get(owner,chat(randomUUID()))).resumeThread)
  assert.equal((await other.request.get(chat(id))).status(),404)
  counts(1,1)

  for(const [i,action] of ['Discard','Dismiss','Apply changes'].entries()){
    phase='reload paid edit and '+action
    const position=4+i*2
    await message().fill(edit)
    await chooseQuickBuild(page)
    const [response]=await Promise.all([changed('/api/preview'),button('Generate changes').click()])
    const result=await response.json()
    assert.equal(response.status(),200,result.error)
    assert.equal(result.recoverable,true)
    assert(result.receipt.costMicros>0)
    await button('Apply changes').waitFor()
    assertOffer(await get(owner,chat(id)),1,position)
    assert.deepEqual(await project(),first)
    counts(i+2,1)
    await page.reload()
    await button('Restore preview').waitFor()
    if(action!=='Dismiss'){
      await button('Restore preview').click()
      await button('Apply changes').waitFor()
    }
    assert.deepEqual(await project(),first)
    counts(i+2,1)
    const applying=action==='Apply changes'
    const [accepted]=await Promise.all([changed(applying?'/api/games/'+id:chat(id)),button(action).click()])
    assert.equal(accepted.status(),200)
    if(!applying){
      assert.deepEqual(await accepted.json(),{discarded:true})
      assert.deepEqual(dismissals.at(-1),{dismiss:position})
      assert.deepEqual(await project(),first)
    }
    assert(!(await get(owner,chat(id))).recovery)
    await page.reload()
    await ready()
    assert.equal(await button('Restore preview').count(),0)
    counts(i+2,applying?2:1)
  }
  const final=await project()
  assert.equal(final.live,null)
  assert.equal(final.version,2)
  assert.deepEqual(final.config,revised)
  assert.equal(saves[1].chatCursor,8)
  assert.equal(dismissals.length,2)
  assert.deepEqual(issues,[])
  console.log('PASS dropped response, clean tab, mobile, owner isolation, explicit save, discard, dismiss and apply. Four simulated builds, two explicit private saves.')
}catch(error){
  console.error('Failed during '+phase,issues)
  if(page&&!page.isClosed())await page.screenshot({path:dir+'/error.png'}).catch(()=>{})
  throw error
}finally{
  await browser?.close()
  await local.dispose()
}
