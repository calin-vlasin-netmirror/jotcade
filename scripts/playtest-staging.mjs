// Paid integration tests, opt in per case. All drafts stay private and the
// creator is removed on exit. Only allow one exact Build per selected case.
import assert from 'node:assert/strict'
import {chooseQuickBuild,assertCreativeFormat} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {buildSync} from 'esbuild'
const jobs={
  '2d':{
    idea:'Creează Lantern Courier, un joc 2D într-o grădină nocturnă. Eroul pornește în stânga. Cât timp țin apăsată săgeata dreapta, merge spre dreapta și aprinde automat trei felinare în ordine. Câte 25 de puncte și un sunet la fiecare. Câștig imediat la al treilea felinar cu 75 puncte. De la start până la victorie vreau cel mult 5 secunde ținând doar dreapta. Fără obstacole și fără alte condiții. Arată progresul.',
    key:'ArrowRight',points:75,ticks:150,
  },
  '3d':{
    idea:'La Alpine Drift, schimbă culoarea schiorului din albastru în portocaliu aprins. Păstrează traseul, comenzile, viteza, scorul, obiectivul și camera. Cu săgeata sus apăsată și fără viraje trebuie să ajung prin cele două porți centrale până la sosire și să câștig 500 de puncte.',
    key:'ArrowUp',points:500,ticks:200,
  },
}
const replay=process.argv.includes('--regression')
if(replay){
  assert(process.argv.includes('--2d'),'Use --regression with --2d to edit the saved late finish')
  jobs['2d'].idea='În Lantern Courier, schimbă culoarea bluzei personajului în portocaliu. Păstrează cele trei felinare, mișcarea, punctajul, sunetele și afișarea progresului. Câștig imediat la al treilea felinar cu 75 puncte. De la start până la victorie vreau cel mult 5 secunde ținând doar dreapta.'
}
const tasks=Object.keys(jobs).filter(format=>process.argv.includes('--'+format))
assert(tasks.length,'Explicitly choose --2d for a new game or --3d for a regression and edit')
const origin='https://staging.jotcade.com'
const mod=buildSync({stdin:{resolveDir:process.cwd(),contents:"export {createFree,packFree} from './src/creative/free/game';export {checkProject} from './src/creative/project';export {probeCreative} from './server/creativeProbe'"},bundle:true,write:false,format:'esm'})
const {createFree,packFree,checkProject,probeCreative}=await import('data:text/javascript;base64,'+Buffer.from(mod.outputFiles[0].contents).toString('base64'))
const example=JSON.parse(readFileSync('docs/examples/alpine-drift.json','utf8'))
// A late out-of-range gate read reproduces a runtime fault that a syntax or
// startup check cannot find. This affects only the in-memory test copy.
example.scripts[1].source+='\nif(tick===45 && i.up){s.lastGate=s.gates[4].hit;}'
assert.deepEqual(checkProject(example),[])
assert(probeCreative(example).issues.length>0)
if(process.argv.includes('--preflight')){
  console.log('Verified late failure in test copy, no network calls')
  process.exit(0)
}
const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const creator={username:'playtest_'+randomUUID().slice(0,8),password:randomUUID()}
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
const ctx=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960},serviceWorkers:'block'})
const page=await ctx.newPage()
page.setDefaultTimeout(28000)
const btn=name=>page.getByRole('button',{name,exact:true})
async function api(path,data){
  const r=await ctx.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200,'Staging API '+r.status())
  return r.json()
}
let created=false,stage='start',allowed='',baseId='',total=0
const errors=[]
page.on('pageerror',e=>errors.push(e.name))
await page.route('**/api/preview',route=>{
  const req=route.request()
  if(req.method()==='GET')return route.continue()
  const b=req.postDataJSON()
  if(allowed&&req.url()===origin+'/api/preview'&&req.method()==='POST'&&b.prompt===jobs[allowed].idea&&
    b.dimension==='creative'&&b.chat?.action==='build'&&b.format===allowed&&
    (baseId?b.projectId===baseId&&b.chat.thread===baseId&&b.version===1:b.mode==='world'&&!b.projectId)){
    allowed=''
    return route.continue()
  }
  errors.push('Unexpected generation')
  return route.abort()
})
async function draft(){
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const id=new URL(page.url()).pathname.split('/').at(-1)
  const {game}=await api('/api/games/'+id)
  assert(!game.live)
  return {id,game}
}
async function check(format){
  const job=jobs[format]
  baseId=''
  stage='select format'
  await page.goto('/studio?mode=creative&format='+format)
  await assertCreativeFormat(page,format)
  assert.equal((await api('/api/session')).username,creator.username)
  const original=format==='3d'?example:replay?JSON.parse(readFileSync('server/fixtures/late-finish.json','utf8')):null
  if(original){
    stage='private test copy'
    await page.locator('.project-import input').setInputFiles({name:'regression.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(original))})
    await btn('Save private copy').click()
    const {id,game}=await draft()
    assert.equal(game.version,1)
    assert.deepEqual(game.config.creative,original)
    baseId=id
  }
  stage='build'
  await page.getByLabel('Message Jotcade AI').fill(job.idea)
  await chooseQuickBuild(page)
  allowed=format
  const [res]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:155000}),btn('Build').click()])
  const data=await res.json()
  total+=data.receipt?.costMicros??0
  console.log(format,res.status(),data.diagnostic??data.code??'ok',data.receipt?.costMicros,'micro USD',data.receipt?.tokens,'tokens')
  assert(res.ok())
  const report=data.playtest,project=data.config.creative
  assert.equal(project.format,format)
  assert(!project.playtest&&!data.config.playtest)
  assert.deepEqual(checkProject(project),[])
  assert.deepEqual(probeCreative(project).issues,[])
  assert(report.ticks>0&&report.runs>=2&&report.checks.length>0)
  if(format==='2d')assert(report.checks.some(c=>c.requirement.includes('within 150 ticks with 75 points')&&c.status==='matched'))
  const artifact=format+(format==='2d'&&replay?'-regression':'')
  writeFileSync('.tmp/tested-'+artifact+'.json',JSON.stringify({report,project},null,2))
  console.log('Report',report.status,report.repairReason??'first pass',report.runs,'runs',report.ticks,'ticks',report.won?'observed win':'no win',report.checks.length,'checks')
  stage='verify draft version and report'
  const {game}=await draft()
  assert.equal(game.version,1)
  assert.deepEqual(game.config.creative,original??project)
  const panel=page.getByTestId('playtest-report')
  await panel.locator('summary').click()
  assert((await panel.innerText()).includes(report.checks[0].requirement))
  await page.screenshot({path:'.tmp/playtest-live-'+artifact+'.png'})
  await panel.locator('summary').click()
  stage='independent input replay'
  const sim=createFree(project)
  for(let j=0;j<job.ticks&&sim.state.status==='running';j++){
    sim.step(packFree(format==='2d'?2:4))
    if(j%5===0)sim.frame()
  }
  console.log('Control replay',sim.state)
  assert.equal(sim.state.status,'won')
  assert.equal(sim.state.score,job.points)
  stage='win in Studio'
  await btn('Play preview').click()
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>2)
  await page.keyboard.down(job.key)
  try{await page.locator('.free-player[data-phase=won]').waitFor()}
  finally{await page.keyboard.up(job.key)}
  assert.equal(await page.getByTestId('free-score').innerText(),String(job.points))
  await page.screenshot({path:'.tmp/playtest-won-'+artifact+'.png'})
  await btn('Stop preview').click()
  if(baseId){
    stage='accept corrected preview'
    await btn('Apply changes').click()
    await btn('Apply changes').waitFor({state:'hidden'})
    const saved=await draft()
    assert.equal(saved.game.version,2)
    assert.deepEqual(saved.game.config.creative,project)
  }
  console.log('Private browser victory verified',format,job.points)
}
try{
  await api('/api/signup',creator);created=true
  for(const format of tasks){
    try{await check(format)}
    catch(e){
      process.exitCode=1
      console.error('Failed',format,stage,e.name,e.stack?.match(/playtest-staging.mjs:(\d+)/)?.[1])
      await page.screenshot({path:'.tmp/playtest-error-'+format+'.png'}).catch(()=>{})
    }finally{allowed=''}
  }
  assert.equal(errors.length,0)
}finally{
  console.log('Total estimated micro USD',total)
  try{
    if(created){
      assert.equal((await api('/api/session')).username,creator.username)
      await api('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed')
    }
  }finally{await browser.close()}
}
