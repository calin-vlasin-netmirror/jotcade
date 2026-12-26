// Browser verification of the public starter, draft and instant lighting on staging.
// No OpenAI. Block generation even if a button changes behavior.
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {series} from './studio-benchmark.mjs'
import {chromium} from 'playwright'

assert.equal(process.argv[2],'--staging')
const origin='https://staging.jotcade.com'
const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const user={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1440,height:990}})
const path='local-report/quality/duskline'
mkdirSync('local-report/quality',{recursive:true})
let blocked=0,created=false,errors=0
const api=async (path,data)=>{
  const r=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  assert(r.ok(),path+' HTTP '+r.status())
  return r.json()
}
try{
  await context.route('**/*',r=>{
    const req=r.request(),url=new URL(req.url())
    if(url.origin!==origin)return r.abort()
    if(req.method()==='POST'&&(url.pathname==='/api/preview'||url.pathname==='/api/builds'&&req.postDataJSON().action!=='history')){
      blocked++
      return r.abort()
    }
    return r.continue()
  })
  await api('/api/signup',user);created=true
  assert.equal((await api('/api/session')).username,user.username)
  const page=await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror',()=>errors++)
  const button=name=>page.getByRole('button',{name,exact:true})
  const play=async tag=>{
    await button('Play preview').click()
    await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>5)
    const canvas=page.getByTestId('free-play')
    assert(Number(await canvas.getAttribute('data-draw-calls'))>0)
    await canvas.screenshot({path:path+'-'+tag+'.png'})
    await button('Stop preview').click()
  }
  await page.goto('/studio')
  await button('Try Duskline Outpost').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const game=async ()=>(await api('/api/games/'+new URL(page.url()).pathname.split('/').at(-1))).game
  const before=await game()
  assert.equal(before.title,'Duskline Outpost')
  assert.equal(before.version,1)
  assert(!before.live)
  await play('sunset')
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill('Schimbă doar iluminarea în neon.')
  await button('Preview lighting').click()
  await button('Apply changes').click()
  await page.getByText('Changes saved to your private draft.').waitFor()
  const after=await game()
  assert.equal(after.version,2)
  assert(!after.live)
  const scripts=g=>g.config.creative.scripts
  const simulation=g=>scripts(g).filter(s=>s.id!=='draw')
  assert.deepEqual(simulation(before),simulation(after))
  const graphics=g=>scripts(g).find(s=>s.id==='draw').source
  assert.notEqual(graphics(before),graphics(after))
  assert.match(graphics(after),/@jotcade-light-v1 neon/)
  await page.reload()
  await play('neon')
  await button('Edit scene').click()
  await button('Polar night').click()
  await button('Undo canvas edit').click()
  await button('Redo canvas edit').click()
  await button('Review in Studio').click()
  await button('Discard').click()
  await button('Audio').click()
  await page.getByLabel('Describe your sound').fill('Adaugă ambianță de ploaie.')
  await button('Try mix').click()
  await button('Preview changes').click()
  await button('Discard').click()
  await page.goto('/studio')
  await button('Try Tide Foundry').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const reef=await game()
  assert.equal(reef.title,'Tide Foundry')
  assert(!reef.live)
  const box=page.getByRole('textbox',{name:'Message Jotcade AI'})
  let prior=reef
  for(const [kind,text] of series){
    await box.fill(text)
    await button('Preview '+kind).click()
    const saved=page.waitForResponse(r=>r.url()===origin+'/api/games/'+reef.id&&r.request().method()==='POST')
    await button('Apply changes').click()
    assert((await saved).ok())
    await box.waitFor()
    const latest=await game()
    assert.equal(latest.version,prior.version+1)
    assert(!latest.live)
    assert.deepEqual(simulation(latest),simulation(reef))
    assert.notEqual(graphics(latest),graphics(prior))
    prior=latest
    console.log('Tide Foundry',kind,'saved v'+latest.version)
  }
  await page.reload()
  await play('tide')
  await button('Performance').click()
  await button('Review in chat').waitFor()
  await page.screenshot({path:path+'-test.png'})
  await button('Review in chat').click()
  assert((await box.inputValue()).includes('FPS'))
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('tab',{name:'Chat'}).click()
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).waitFor()
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await page.getByRole('tab',{name:'Preview'}).click()
  await button('Edit scene').waitFor()
  await page.screenshot({path:path+'-phone.png'})
  assert.equal(errors,0)
  assert.equal(blocked,0)
  console.log('Duskline & Tide Foundry passed. Eleven private versions, scene undo/redo, live 2D + 3D, audio and lighting, mobile Chat, no AI calls.')
}finally{
  try{
    if(created){
      assert.equal((await api('/api/session')).username,user.username)
      await api('/api/account/delete',{password:user.password})
      console.log('Disposable creator removed.')
    }
  }finally{await browser.close()}
}
