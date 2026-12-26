// Explicit opt-in only. One real, metered private build per invocation on staging.
// The expected sequences live outside the game and are never sent to the model.
import assert from 'node:assert/strict'
import {chooseQuickBuild} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {createServer} from 'vite'
import {chromium} from 'playwright'

import {cases as originals} from './creator-cases.mjs'
import {editTrack,inspectFrame} from './studio-benchmark.mjs'
import {matrix} from './studio-prompts.mjs'
const cases={...originals,...matrix}
const [name,tag,consent]=process.argv.slice(2)
assert(Object.hasOwn(cases,name)&&/^[a-z0-9-]{1,24}$/.test(tag)&&consent==='--metered-staging')
const {prompt,format,tests}=cases[name]
const origin='https://staging.jotcade.com'
const creator={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
const report={name,tag,format,ok:false,stage:'setup',created:false,removed:false}
const path='local-report/quality/'+name+'-'+tag
mkdirSync('local-report/quality',{recursive:true})
const remix=name==='remix'
let browser,context,server,generated=0,baseGame,ownPath='',starter=false
const metric=n=>Number.isSafeInteger(n)&&n>=0?n:null
const api=async (p,data)=>{
  const response=await context.request.fetch(p,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  if(response.status()!==200)report.http=response.status()
  assert.equal(response.status(),200)
  if(p==='/api/signup')report.created=true
  return response.json()
}

try{
  server=await createServer({configFile:false,envDir:false,cacheDir:'.tmp/quality-vite',logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null}})
  const {createFree,packFree}=await server.ssrLoadModule('/src/creative/free/game.ts')
  const {runLab}=await server.ssrLoadModule('/src/creative/lab.ts')
  const {playScenarios}=await server.ssrLoadModule('/server/creativeScenarios.ts')
  const {readDials}=await server.ssrLoadModule('/src/creative/free/tuning.ts')
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1440,height:980}})
  const page=await context.newPage()
  let errors=0
  page.on('pageerror',()=>errors++)
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    if(req.method()==='GET')return route.continue()
    if(url.pathname==='/api/preview'&&req.method()==='POST'&&!generated){
      const body=req.postDataJSON()
      if(body.prompt===prompt&&body.dimension==='creative'&&body.format===format&&body.chat?.action==='build'&&body.chat.after===0&&
        (remix?!!ownPath&&'/api/games/'+body.projectId===ownPath&&body.version===1:!body.projectId)){
        generated++
        return route.continue()
      }
      return route.abort()
    }
    if(req.method()==='POST'){
      if(url.pathname==='/api/games'&&!starter){
        starter=true
        return route.continue()
      }
      if(remix&&generated===1&&url.pathname===ownPath&&req.postDataJSON()?.version===1)return route.continue()
    }
    return route.abort()
  })
  report.stage='signup'
  await api('/api/signup',creator)
  assert.equal((await api('/api/session')).username,creator.username)
  report.stage='routing'
  if(remix){
    report.stage='playground'
    await page.goto('/try#orbit.Lagoon.90.2')
    await page.getByRole('button',{name:'Save to My Games',exact:true}).click()
    await page.waitForURL(/\/studio\/[a-f0-9-]{36}$/)
    ownPath='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
    const {game}=await api(ownPath)
    assert(game.version===1&&!game.live)
    baseGame=game.config.creative
    assert(baseGame.title==='Northlight Keeper')
    assert(baseGame.scripts[2].source.startsWith("backdrop('orbit')"))
    assert(baseGame.scripts[0].source.includes('#16e8c2'))
    report.stage='private edit'
  }else await page.goto('/studio')
  const input=page.getByRole('textbox',{name:'Message Jotcade AI'})
  await input.fill(prompt)
  await chooseQuickBuild(page)
  const btn=name=>page.getByRole('button',{name,exact:true})
  const began=Date.now()
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:155000}),
    (remix?page.getByRole('button',{name:/^(Build|Generate changes)$/}):btn('Generate game')).click(),
  ])
  report.stage='generation'
  const body=await res.json()
  Object.assign(report,{status:res.status(),costMicros:metric(body.receipt?.costMicros),tokens:metric(body.receipt?.tokens),
    code:/^[a-z_]{1,60}$/.test(body.code??'')?body.code:null,
    diagnostic:/^[a-z_]{1,60}$/.test(body.diagnostic??'')?body.diagnostic:null})
  if(!res.ok()&&body.error?.startsWith('Playtest failed after '))report.detail=body.error.slice(0,230)
  assert(res.ok())
  report.stage='save'
  report.recoverable=body.recoverable===true
  if(remix){
    const savedReply=await api('/api/studio-chat/'+ownPath.split('/').at(-1))
    report.backupMatches=!!savedReply.recovery&&savedReply.recovery.version===1&&savedReply.recovery.position===2
    assert(report.recoverable&&report.backupMatches)
    assert.deepEqual(savedReply.recovery.config,body.config)
    const {inputs}=await server.ssrLoadModule('/src/creative/interactions.ts')
    const actions='right 42;up 64;down 34;left 42;left 42;up 34;down 64;up 30;right 42'
    const before=createFree(baseGame),after=createFree(body.config.creative)
    let mismatches=0,visualChanges=0
    for(const {duration,bits} of inputs(actions)){
      for(let i=0;i<duration&&before.state.status==='running';i++){
        before.step(bits)
        after.step(bits)
        if(JSON.stringify(before.frame().commands)!==JSON.stringify(after.frame().commands))visualChanges++
        if(before.state.status!==after.state.status||before.state.score+before.snapshot().rows[0].lights*150!==after.state.score)mismatches++
      }
    }
    report.comparison={tick:before.state.tick,before:before.state.score,after:after.state.score,mismatches,visualChanges}
    assert.equal(mismatches,0)
    assert.equal(visualChanges,0)
    assert.equal(before.state.status,'won')
    assert.equal(after.state.score-before.state.score,600)
    assert.equal((await api(ownPath)).game.version,1)
    await btn('Apply changes').click()
    await page.getByText('Changes saved to your private draft.').waitFor()
  }
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}$/)
  const {game}=await api('/api/games/'+new URL(page.url()).pathname.split('/').at(-1))
  assert(!game.live&&game.version===(remix?2:1))
  const p=game.config.creative
  report.backupCleared=!(await api('/api/studio-chat/'+game.id)).recovery
  assert(report.backupCleared)
  report.settings=readDials(p).map(d=>d.label)
  if(name==='relay')report.adjustableReward=readDials(p).some(d=>d.value===45)
  assert(p.format===format)
  assert.deepEqual(p,body.config.creative)
  report.stage='scenario replay'
  const {commands}=createFree(p).frame()
  report.art={
    theme:commands.some(c=>c.op==='streamWorld')?null:commands.find(c=>c.op==='backdrop')?.args[0]??null,
    terrain:commands.find(c=>c.op==='streamWorld')?.args[2]??null,
    anchored:commands.filter(c=>c.op==='worldLabel').length,
    materials:[...new Set(commands.map(c=>c.material).filter(Boolean))],
    subjects:[...new Set(commands.filter(c=>c.op==='model'||c.op==='sprite').map(c=>c.args[0]))],
    draws:commands.length,
  }
  const mine=runLab({project:p,summary:true})
  if(name==='contract'){
    assert.deepEqual(body.playtest?.combination?.tests.slice(0,2).map(t=>[t.actions,t.field,t.passed]),[
      ['a;right;a;b','running',true],['a;right;a;left;b','score',true],
    ])
    assert.equal(body.playtest?.checks[0].requirement,'Your play check 1')
  }
  report.local={source:mine.source,passed:mine.rows.filter(t=>t.passed).length,total:mine.rows.length,notes:mine.notes}
  report.repaired=body.playtest?.repaired===true
  report.systems=body.playtest?.combination?.mechanics?.length
  report.trials=tests.map(([actions,expect,score])=>{
    const [run]=playScenarios(p,[{name,actions,expect,score:0,finalScore:score}])
    return {actions,expect,score,actual:run.status,observed:run.finalPoints,tick:run.ticks,pass:run.result==='matched'}
  })
  writeFileSync(path+'-game.json',JSON.stringify(p,null,2))
  report.stage='render'
  await btn('Play preview').click()
  const canvas=page.getByTestId('free-play')
  await canvas.waitFor()
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>3)
  assert(Number(await canvas.getAttribute('data-draw-calls'))>0)
  report.playableMs=Date.now()-began
  report.frame=await inspectFrame(page,await canvas.screenshot({path:path+'.png'}))
  if(Object.hasOwn(matrix,name)){
    report.stage='serial edits'
    report.track=await editTrack(server,p,next=>tests.every(([actions,expect,score])=>
      playScenarios(next,[{name,actions,expect,score:0,finalScore:score}])[0].result==='matched'))
    assert.equal(report.track.passed,10)
    assert(report.frame.nonFlat)
  }
  report.pageErrors=errors
  report.stage='independent checks'
  assert.equal(generated,1)
  assert.equal(errors,0)
  assert(mine.rows.every(t=>t.passed))
  assert(report.trials.every(t=>t.pass))
  if(name==='orbit'){
    assert(report.art.anchored>=2)
    assert.equal(report.art.terrain,null)
    assert.equal(report.art.theme,'orbit')
    const labels=commands.filter(c=>c.op==='worldLabel').map(c=>String(c.args[0]).toLowerCase())
    assert(labels.some(l=>l.includes('sol'))&&labels.some(l=>l.includes('luna')))
    // The two pads in this evaluation must have an open gap. Catch a
    // horizontal connecting base even if it's built from an ordinary box.
    const pads=commands.filter(c=>c.op==='box'&&c.material==='metal'&&c.args[3]>1&&c.args[5]>1)
    assert(pads.length>=2)
    const xs=pads.map(c=>c.args[0])
    const left=Math.min(...xs),right=Math.max(...xs)
    assert(right>left)
    const bridge=commands.some(({op,args:[x,, ,w,h,d]})=>op==='box'&&h<Math.min(w,d)/2&&x-w/2<=left&&x+w/2>=right)
    if(bridge)report.diagnostic='continuous_ground'
    assert(!bridge)
    const moving=createFree(p)
    const ships=()=>moving.frame().commands.filter(c=>c.op==='model'&&c.args[0]==='ship')
    const start=ships()
    moving.step(packFree(2))
    const end=ships()
    if(start.length!==1||end.length!==1||start[0].args[1]>=end[0].args[1])report.diagnostic='ship_position'
    assert(!report.diagnostic)
    moving.step(packFree(1))
    assert.equal(ships()[0].args[1],start[0].args[1])
  }
  if(name==='station')assert.equal(report.art.terrain,null)
  if(name==='relay')assert(report.adjustableReward,'No reward control')
  report.stage='complete'
  report.ok=true
}catch(e){
  report.failure=e?.name??'error'
  process.exitCode=1
}finally{
  try{
    if(report.created){
      assert.equal((await api('/api/session')).username,creator.username)
      await api('/api/account/delete',{password:creator.password})
      report.removed=true
    }
  }catch{process.exitCode=1}
  await browser?.close()
  await server?.close()
  writeFileSync(path+'.json',JSON.stringify(report,null,2))
  console.log(JSON.stringify(report))
}
