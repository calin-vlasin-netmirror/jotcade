// Single paid Creative 2D build with an empty history. Staging only.
// node scripts/early-draft-eval.mjs <report-tag> --metered-staging [--short|--bear]
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {inspectFrame} from './studio-benchmark.mjs'
import {verifiedSteps} from './verified-steps.mjs'

const [tag,opt,variant]=process.argv.slice(2)
const short=variant==='--short'
const bear=variant==='--bear'
assert(process.argv.length===(short||bear?5:4)&&/^[a-z0-9-]{1,20}$/.test(tag)&&opt==='--metered-staging')
const origin='https://staging.jotcade.com'
const user={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
const prompt=bear?'Vreau sa imi faci un joc cu un urs pe patine - care e alergat de niste coioti pe un drum de gheata cu obstacole. Vederea 2D din spate.':short?'Un iepure cu patine cu rotile in picioare urmarit de lupi care alearga pe un drum asfaltat in desert.':'Creează un joc 2D în care un iepure pe patine cu rotile fuge de o haită de lupi pe o șosea asfaltată din deșert. Vreau să văd iepurele pe role, lupii care îl urmăresc și drumul printre dune. Iepurele înaintează automat. Cu săgețile stânga și dreapta schimb banda ca să evit obstacolele, iar cu Space sar peste ele. Dacă mă împiedic, lupii se apropie. Pierd dacă mă prind și câștig dacă trec linia de sosire la oază.'
const path='local-report/quality/early-draft-'+tag
mkdirSync('local-report/quality',{recursive:true})
const started=Date.now()
const elapsed=()=>Date.now()-started
const report={ok:false,tag,prompt,stage:'init',created:false,removed:false,starts:0,quick:0,pageErrors:0,events:[]}
const output=()=>writeFileSync(path+'.json',JSON.stringify(report,null,2))
let browser,context,job,early
async function api(path,data){
  const r=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  if(!r.ok()){report.http=r.status();throw Error('HTTP '+r.status())}
  return r.json()
}
const action=(action,args={})=>api('/api/builds',{action,...args})
const draft=game=>({version:game.version,verifiedVersion:game.verifiedVersion??null,reviewPending:game.reviewPending??false,live:!!game.live,
  format:game.config.creative?.format,title:game.title,elapsed:elapsed()})
const failure=error=>({failure:error.name,where:error.stack?.split('\n').find(l=>l.includes('early-draft-eval.mjs'))?.trim()})
function record(){
  const {seq,index,phase,status,version,playableVersion,verifiedVersion,currentVersion,costMicros,repairs,unknown,calls,error,recovery,review,progress,automaticCostMicros}=job
  if(report.events.at(-1)?.seq===seq&&report.events.length)return
  if(job.firstPlayable)report.firstPlayable=job.firstPlayable
  if(bear&&job.design?.mechanics)report.mechanics=job.design.mechanics
  if(job.verificationCalls)report.verificationCalls=job.verificationCalls
  if(job.design)report.assembly=job.design.assembly??'custom'
  if(job.design&&!report.plan)report.plan=job.design.steps.map(({title,check,proofs})=>({title,check,proofs}))
  const event={seq,index,phase,status,version,playableVersion,verifiedVersion,currentVersion,costMicros,repairs,unknown,calls,error,recovery,review,progress,automaticCostMicros}
  report.events.push({...event,elapsed:elapsed()})
  Object.assign(report,event,{steps:job.design?.steps.length,checkpoints:job.milestones.map(m=>({
    version:m.version,frames:m.frames,browser:m.browser,runs:m.runs,issues:m.issues,summary:m.summary,repaired:m.repaired,won:m.won,
    proofs:m.evidence?.filter(e=>e.role.startsWith('Requirement ')),
  }))})
  output()
  console.log('Cloud',phase,index,status,'playable',playableVersion,'verified',verifiedVersion,calls,costMicros)
}
async function play(page,label,result){
  const canvas=page.getByTestId('free-play')
  if(!await canvas.isVisible())await page.getByRole('button',{name:'Play preview',exact:true}).click()
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>3)
  result.renderedMs=elapsed()
  if(label==='early'){
    const {build}=await action('status',{id:job.id})
    result.afterRender={status:build.status,index:build.index,phase:build.phase,verifiedVersion:build.verifiedVersion??null}
    result.renderedBeforeVerification=build.status==='running'&&build.index===0&&!build.verifiedVersion
  }
  const stats=await canvas.evaluate(el=>({renderer:el.dataset.renderer,drawCalls:Number(el.dataset.drawCalls),tick:Number(el.dataset.tick)}))
  Object.assign(result,stats)
  assert.equal(result.renderer,'canvas')
  assert(result.drawCalls>0)
  const image=Buffer.from(await canvas.evaluate(el=>el.toDataURL('image/png').split(',')[1]),'base64')
  writeFileSync(path+'-'+label+'.png',image)
  result.frame=await inspectFrame(page,image)
  assert(result.frame.nonFlat)
  if(label==='early')return
  // Exercise only real controls. A running clock alone doesn't prove a lane change.
  await canvas.focus()
  result.inputs=[]
  for(const key of ['ArrowLeft','ArrowRight','Space',...(bear?['ArrowUp']:[])]){
    await page.keyboard.press(key,{delay:115})
    result.inputs.push({key,tick:Number(await canvas.getAttribute('data-tick'))})
  }
  assert(result.inputs.at(-1).tick>result.tick)
  await page.keyboard.press('KeyP')
  await page.locator('.free-player[data-phase="paused"]').waitFor({timeout:3000})
  await page.keyboard.press('KeyP')
  await page.locator('.free-player[data-phase="running"]').waitFor({timeout:3000})
  result.pauseResume=true
}

async function showEarly(page,snapshot){
  const initial=report.early={elapsed:elapsed(),version:snapshot.playableVersion,index:snapshot.index,phase:snapshot.phase}
  const id=snapshot.projectId
  // Fetch the private draft and wait for Studio's own status refresh in parallel.
  const read=api('/api/games/'+id).then(({game})=>{initial.api=draft(game)}).catch(error=>{initial.apiError=failure(error)})
  try{
    const preview=page.locator('.build-preview-status')
    const link=preview.getByRole('link',{name:'Open editor',exact:true})
    await link.waitFor({timeout:12000})
    initial.linkMs=elapsed()
    const href=new URL(await link.getAttribute('href'),origin)
    assert.equal(href.origin,origin)
    assert.equal(href.pathname,'/studio/'+id)
    assert.equal(href.hash,'#preview')
    assert.equal(await page.getByRole('dialog').count(),0)
    initial.progress=(await page.locator('.flow-background').innerText()).match(/(\d+)\/\d+ verified/)?.[1]
    initial.pending=await preview.filter({hasText:'Private v'+initial.version+' · Checks pending'}).isVisible()
    // Render the game directly in the conversation without navigating to the editor.
    initial.openedMs=elapsed()
    await play(page,'early',initial)
    initial.capturedMs=elapsed()
  }catch(error){
    Object.assign(initial,failure(error))
    await page.screenshot({path:path+'-early-failure.png',timeout:3000}).catch(()=>{})
  }finally{
    await read
    output()
  }
}

try{
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  browser=await chromium.launch()
  context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1440,height:990}})
  report.stage='signup'
  await api('/api/signup',user);report.created=true
  assert.equal((await api('/api/session')).username,user.username)
  assert.equal((await action('history')).recent.length,0)
  report.stage='studio'
  const page=await context.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror',()=>report.pageErrors++)
  // No fixtures. Limit the run to one real autonomous request for this exact brief.
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    if(req.method()==='POST'&&url.pathname==='/api/preview'){
      report.quick++
      return route.abort()
    }
    if(req.method()==='POST'&&url.pathname==='/api/builds'){
      const body=req.postDataJSON()
      if(body.action==='start'){
        report.starts++
        report.correctBrief=body.prompt===prompt
        report.correctRoute=body.mode==='autonomous'&&body.engine==='creative'&&!body.projectId&&(short||bear?['auto','2d'].includes(body.format):body.format==='2d')
        if(report.starts!==1||!report.correctBrief||!report.correctRoute)return route.abort()
      }
    }
    return route.continue()
  })
  await page.goto('/studio')
  await page.locator('.chat-budget').filter({hasText:'Test mode'}).waitFor()
  const type=page.getByTestId('game-type')
  report.mode=await type.getAttribute('data-mode')
  assert.equal(report.mode,'auto')
  assert.equal(await type.getAttribute('data-format'),'auto')
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompt)
  const build=page.getByRole('button',{name:'Build game',exact:true})
  await build.waitFor()
  await page.screenshot({path:path+'-prompt.png'})
  report.stage='start'
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/builds'&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='start'),
    build.click(),
  ])
  report.startHttp=response.status()
  assert(response.ok())
  job=(await response.json()).build
  assert(job?.id&&job.mode==='autonomous'&&(short||bear?['auto','2d'].includes(job.format):job.format==='2d'))
  report.stage='background'
  const deadline=Date.now()+12*60*1000
  for(;;){
    record()
    if(job.status!=='running'||Date.now()>=deadline)break
    if(!early&&job.projectId&&job.playableVersion&&job.index===0&&!job.verifiedVersion){
      assert.equal(job.playableVersion,job.version)
      early=showEarly(page,job).catch(error=>{report.earlyError=failure(error)})
    }
    await new Promise(resolve=>setTimeout(resolve,early?1900:1100))
    job=(await action('status',{id:job.id})).build
  }
  await early
  assert.notEqual(job.status,'running')
  if(job.projectId&&job.version){
    report.stage='saved'
    const {game}=await api('/api/games/'+job.projectId)
    report.final=draft(game)
    // Keep the public-format creative project for offline replay. No account, prompt or build metadata.
    if(game.config.creative?.format==='2d')writeFileSync(path+'-game.json',JSON.stringify(game.config.creative,null,2))
    assert(!game.live&&game.version===job.version)
    assert.equal(game.config.creative?.format,'2d')
    const history=await action('history',{projectId:game.id,version:game.version})
    report.quality=history.quality
    if(job.status==='complete'){
      const versions=verifiedSteps(job,game,await api('/api/games/'+game.id+'/history'))
      report.verifiedSteps=versions.map(v=>v.version)
    }
    report.stage='play'
    // Force a cold mount even when the unverified draft kept the same URL.
    await Promise.race([page.close(),new Promise(resolve=>setTimeout(resolve,3000))])
    const preview=await context.newPage()
    preview.setDefaultTimeout(45000)
    preview.on('pageerror',()=>report.pageErrors++)
    await preview.goto('/studio/'+game.id+'#preview',{waitUntil:'domcontentloaded'})
    await play(preview,'final',report.final)
  }
  report.stage='verify'
  assert.equal(report.starts,1)
  assert.equal(job.prompt,prompt)
  if(bear){
    assert.equal(job.firstPlayable?.early,true)
    assert.equal(job.verificationCalls,1)
    assert.equal(job.design?.format,'2d')
    assert(job.milestones.at(-1)?.evidence?.some(e=>e.role==='Prompt coverage'&&e.passed))
    assert(job.milestones.at(-1)?.browser?.response?.pixels>0)
  }
  if(short){
    assert.equal(job.design?.assembly,'lanePursuit')
    assert.equal(job.design.steps.length,1)
    const evidence=job.milestones[0]?.evidence??[]
    assert(job.milestones[0]?.won)
    assert(evidence.filter(e=>e.role.startsWith('Requirement ')&&e.passed).length>=4)
    const snapshot=JSON.parse(readFileSync(path+'-game.json','utf8'))
    const drawing=snapshot.scripts.find(file=>file.id==='draw')
    for(const asset of ['rabbit','wolf','dunes','#272936'])assert(JSON.stringify(drawing).includes(asset),'Missing '+asset)
  }
  assert.equal(report.quick,0)
  assert.equal((await action('history')).recent.length,1)
  assert.equal(job.status,'complete')
  assert(report.final&&job.calls>0&&job.costMicros>0&&job.unknown===0)
  assert.equal(report.final.verifiedVersion,report.final.version)
  assert.equal(report.final.reviewPending,false)
  assert.equal(job.verifiedVersion,report.final.version)
  assert.equal(job.index,job.design.steps.length)
  assert.equal(job.milestones.length,job.index)
  assert.equal(report.quality.completed,1)
  assert.equal(report.quality.checkpoints,job.index)
  assert.equal(report.quality.costMicros,job.costMicros)
  assert(job.milestones.every(m=>m.frames>=2&&m.runs>0&&m.browser?.renderer==='canvas2d'&&
    m.browser.input&&m.browser.ticks.length===m.frames&&m.browser.ticks.every((n,i,a)=>Number.isSafeInteger(n)&&(!i||n>a[i-1]))))
  assert.equal(report.pageErrors,0)
  report.stage='verify-early'
  const first=report.early
  assert(first?.api&&!first.api.live&&first.api.format==='2d'&&!first.api.verifiedVersion)
  assert.equal(first.api.reviewPending,true)
  assert.equal(first.api.version,first.version)
  assert(first.pending&&first.progress==='0'&&first.openedMs&&first.frame?.nonFlat&&!first.failure&&!report.earlyError)
  assert.equal(first.renderedBeforeVerification,true)
  report.stage='done';report.ok=true
}catch(error){
  Object.assign(report,failure(error))
  process.exitCode=1
}finally{
  try{
    await early
    if(report.created){
      assert.equal((await api('/api/session')).username,user.username)
      if(job?.status==='running')await action('cancel',{id:job.id}).catch(()=>{})
      await api('/api/account/delete',{password:user.password})
      report.removed=true
    }
  }catch{report.cleanupFailed=true;report.ok=false;process.exitCode=1}
  await browser?.close()
  report.elapsed=elapsed();output()
  console.log(JSON.stringify({...report,events:undefined}))
}
