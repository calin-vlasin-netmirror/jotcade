// Run from the repository root with --build. One metered Studio build on staging only.
import assert from 'node:assert/strict'
import {chooseQuickBuild} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'

const origin='https://staging.jotcade.com'
const creator={username:'mission_'+randomUUID().slice(0,8),password:randomUUID()}
const metric=n=>Number.isSafeInteger(n)&&n>=0?n:null
const category=value=>typeof value==='string'&&/^[a-z0-9_-]{1,48}$/.test(value)?value:null
let browser,ctx,created=false,armed=false,phase='setup',requests=0,blocked=0,pageErrors=0
const receipt={status:null,tokens:null,costMicros:null,diagnostic:null}
async function api(path,data){
  const r=await ctx.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200)
  if(path==='/api/signup')created=true
  return r.json()
}
async function verifyCreator(){
  assert.equal((await api('/api/session')).username,creator.username)
}

try{
  assert.deepEqual(process.argv.slice(2),['--build'])
  const prompt=readFileSync(new URL('../server/fixtures/command-bunker.txt',import.meta.url),'utf8').trim().replace(/\r\n?/g,'\n')
  assert(prompt.length>500&&prompt.length<=2400)
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  ctx=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960},serviceWorkers:'block'})
  const page=await ctx.newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror',()=>pageErrors++)
  const btn=name=>page.getByRole('button',{name,exact:true})
  await ctx.route('**/*',route=>{
    const request=route.request()
    const url=new URL(request.url())
    if(url.protocol==='data:'||url.protocol==='blob:')return route.continue()
    if(url.origin!==origin)return route.abort()
    if(request.method()==='GET')return route.continue()
    if(url.pathname.includes('/publish')){
      blocked++
      return route.abort()
    }
    if(url.pathname!=='/api/preview')return route.continue()
    const body=request.postDataJSON()
    if(armed&&requests===0&&request.method()==='POST'&&url.href===origin+'/api/preview'&&
       body?.prompt===prompt&&body.dimension==='creative'&&body.format==='fps'&&
       body.mode==='world'&&!body.projectId&&!body.version&&body.chat?.action==='build'&&body.chat.after===0){
      armed=false
      requests++
      return route.continue()
    }
    blocked++
    return route.abort()
  })
  phase='signup'
  await api('/api/signup',creator)
  await verifyCreator()
  phase='new Studio in Auto'
  await page.goto('/studio')
  const selector=page.getByTestId('game-type')
  await selector.waitFor()
  assert.equal(await selector.getAttribute('data-mode'),'auto')
  const input=page.getByRole('textbox',{name:'Message Jotcade AI'})
  await input.fill(prompt)
  await chooseQuickBuild(page)
  assert.equal(await input.inputValue(),prompt)
  phase='Generate game'
  armed=true
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:155000}),
    btn('Generate game').click(),
  ])
  receipt.status=res.status()
  const data=await res.json()
  receipt.tokens=metric(data.receipt?.tokens)
  receipt.costMicros=metric(data.receipt?.costMicros)
  receipt.diagnostic=category(data.diagnostic)??category(data.code)
  assert(res.ok())
  phase='single-stage FPS'
  const project=data.config.creative
  assert(project&&!project.format)
  assert.equal(project.scenes.length,1)
  const entities=project.scenes[0].entities
  phase='archive objective'
  const mission=project.scripts.find(script=>script.id==='mission')?.source??''
  assert(entities.some(e=>e.id==='archive'&&e.kind==='switch'))
  assert(/on use archive -> .*set cleared 1/.test(mission))
  phase='automatic weapon'
  assert(entities.some(e=>e.id==='gun'&&e.kind==='item'))
  assert(/on touch gun -> .*weapon automatic/.test(mission))
  phase='exit'
  assert(entities.some(e=>e.id==='evac'&&e.kind==='exit'))
  assert(/on touch evac if cleared == 1 -> win/.test(mission))
  phase='private draft'
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}$/)
  const id=new URL(page.url()).pathname.split('/').at(-1)
  const {game}=await api('/api/games/'+id)
  assert(!game.live&&game.version===1)
  assert.deepEqual(game.config.creative,project)
  assert(entities.some(e=>e.kind==='guard'&&e.speed>0))
  assert(entities.some(e=>e.id==='kit0')&&entities.some(e=>e.id==='supply0'))
  assert(mission.includes('weapon pistol')&&mission.includes('music battle'))
  mkdirSync('.tmp',{recursive:true})
  writeFileSync('.tmp/mission-staging.json',JSON.stringify(project))
  console.log('Map width, patrol count, won in simulation',project.scenes[0].map.length,entities.filter(e=>e.kind==='guard').length,data.playtest?.won)
  phase='play preview'
  await btn('Play preview').click()
  const start=page.getByTestId('mission-start')
  const canvas=page.getByTestId('creative-play')
  await start.or(canvas).first().waitFor()
  if(await start.isVisible())await start.click()
  await canvas.waitFor()
  await page.waitForFunction(()=>{
    const board=document.querySelector('[data-testid=creative-play]')
    return Number(board?.dataset.tick)>5&&Number(board?.dataset.triangles)>0
  })
  await page.screenshot({path:'.tmp/mission-staging.png'})
  await btn('Stop preview').click()
  phase='browser checks'
  assert.equal(requests,1)
  assert.equal(blocked,0)
  assert.equal(pageErrors,0)
  console.log('Verified Auto FPS mission, private save and live 3D preview.')
}catch{
  process.exitCode=1
  console.error('Mission test failed',{phase,requests,blocked,pageErrors})
}finally{
  armed=false
  console.log('Build metering',receipt)
  try{
    if(created){
      await verifyCreator()
      await api('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed.')
    }
  }catch{
    process.exitCode=1
    console.error('Temporary creator cleanup failed.')
  }
  await browser?.close().catch(()=>{process.exitCode=1})
}
