// One opt-in cloud build against a fresh, disposable staging creator.
// Run only on staging. The replay assertions are not sent to the model.
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {editTrack,inspectFrame} from './studio-benchmark.mjs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {cases} from './creator-cases.mjs'
import {verifiedSteps} from './verified-steps.mjs'

const [name,tag,opt]=process.argv.slice(2)
assert(['smith','orbit'].includes(name)&&/^[a-z0-9-]{1,20}$/.test(tag)&&opt==='--metered-staging')
const autonomous=process.argv.includes('--autonomous')
const professional=name==='smith'&&!autonomous
const prompt=cases[name].prompt+(name==='smith'?
  ' Vreau două etape de construcție. Mai întâi tot jocul complet, apoi doar un efect de scântei la forjă, cu aceleași reguli.':
  ' Construiește tot jocul într-un singur pas verificabil.')
const origin='https://staging.jotcade.com',user={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
const path='local-report/quality/cloud-'+name+'-'+tag
mkdirSync('local-report/quality',{recursive:true})
const report={ok:false,name,tag,stage:'init',created:false,removed:false,events:[]}
const started=Date.now()
const output=()=>writeFileSync(path+'.json',JSON.stringify(report,null,2))
let browser,context,server,job
async function api(path,data){
  const r=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  if(!r.ok()){report.http=r.status();throw Error('HTTP '+r.status())}
  return r.json()
}
const action=(action,args={})=>api('/api/builds',{action,...args})
let errors=0
const open=async()=>{
  const page=await context.newPage()
  page.setDefaultTimeout(18000)
  page.on('pageerror',()=>errors++)
  await page.goto('/studio')
  return page
}
const screen=async(page,stage)=>{
  assert(await page.evaluate(()=>[document.documentElement,document.querySelector('dialog')].filter(Boolean).every(el=>el.scrollWidth<=el.clientWidth+2)))
  await page.screenshot({path:path+'-'+stage+'.png'})
}
async function poll(want){
  for(let attempt=0;attempt<180;attempt++){
    job=(await action('status',{id:job.id})).build
    if(report.events.at(-1)?.seq!==job.seq){
      const {seq,index,phase,status,costMicros,repairs,unknown,calls}=job
      report.events.push({elapsed:Date.now()-started,seq,index,phase,status,costMicros,repairs,unknown,calls})
      if(job.review&&job.phase==='repair'){
        report.visualRepairs??=[]
        if(!report.visualRepairs.includes(job.review))report.visualRepairs.push(job.review)
      }
      Object.assign(report,{costMicros,calls,unknown,repairs,steps:job.design?.steps.length,frames:job.milestones.map(m=>m.frames),error:job.error})
      output()
      console.log('Cloud',phase,index,status,calls,costMicros)
    }
    if(job.status===want)return
    if(job.status!=='running')throw Error('Unexpected state')
    await new Promise(resolve=>setTimeout(resolve,2100))
  }
  throw Error('Build timeout')
}
try{
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1440,height:990}})
  await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort())
  report.stage='signup'
  await api('/api/signup',user);report.created=true
  assert.equal((await api('/api/session')).username,user.username)
  report.stage='studio'
  let page=await open()
  const button=name=>page.getByRole('button',{name,exact:true})
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompt)
  await button(professional?'Build modes':'Review build').click()
  await page.getByLabel('Your brief',{exact:false}).waitFor()
  assert.equal(await page.locator('#cloud-prompt').inputValue(),prompt)
  if(professional)await page.getByRole('button',{name:/Professional Build/}).click()
  else await page.getByText('Autonomous Build',{exact:true}).waitFor()
  await screen(page,'modes')
  report.stage='start'
  await button(professional?'Create design':'Start cloud build').click()
  if(professional)await button('Continue in background').waitFor()
  else await page.locator('.flow-background').waitFor()
  await page.close()
  const {recent}=await action('history')
  assert.equal(recent.length,1)
  job=recent[0]
  report.stage='design'
  if(professional){
    await poll('ready')
    assert(job.design.steps.length>=2)
    page=await open()
    await page.setViewportSize({width:390,height:844})
    await button('Build modes').click()
    await page.locator('.cb-recent button').first().click()
    await button('Build step 1').waitFor()
    await screen(page,'phone')
    await button('Edit design').click()
    await page.locator('form textarea').first().fill('Atelierul de cristal')
    await button('Save design').click()
    await page.getByRole('heading',{name:'Atelierul de cristal'}).waitFor()
    await button('Run remaining').click()
    await button('Continue in background').waitFor()
    await page.close()
  }
  report.stage='background'
  await poll('complete')
  report.browser=job.milestones.map(m=>m.browser)
  assert(job.milestones.every(m=>m.frames>=2&&m.runs>0&&m.browser?.ticks?.length===m.frames&&
    m.browser.input&&m.browser.ticks.every((tick,i,a)=>Number.isSafeInteger(tick)&&(!i||tick>a[i-1]))&&
    m.browser.renderer===(name==='orbit'?'webgl2':'canvas2d')))
  assert.equal(job.milestones.length,job.design.steps.length)
  if(name==='smith')assert.equal(job.index,2)
  if(autonomous)assert.equal(job.mode,'autonomous')
  assert(job.costMicros>0&&job.unknown===0)
  report.stage='reopen'
  page=await open()
  await button('Build modes').click()
  await page.getByText('Quality Lab · recent builds').click()
  await screen(page,'lab')
  await page.locator('.cb-recent button').first().click()
  await page.locator('a.cb-open').waitFor()
  const steps=page.locator('details.cb-step')
  await steps.first().waitFor()
  assert.equal(await steps.count(),job.milestones.length)
  for(const step of await steps.all()){
    if(await step.getAttribute('open')===null)await step.locator(':scope > summary').click()
    await step.getByRole('region',{name:'Browser playtest'}).waitFor()
  }
  await screen(page,'saved')
  const {game}=await api('/api/games/'+job.projectId)
  const versions=verifiedSteps(job,game,await api('/api/games/'+game.id+'/history'))
  report.verifiedVersion=game.verifiedVersion
  report.verifiedSteps=versions.map(v=>v.version)
  assert.equal(game.config.creative.title,job.design.title)
  assert.equal(game.title,job.design.title)
  const {memory,quality}=await action('history',{projectId:game.id,version:game.version})
  assert(memory&&memory.verified.length)
  assert.equal(quality.completed,1)
  assert.equal(quality.checkpoints,job.index)
  assert.equal(quality.costMicros,job.costMicros)
  assert(job.milestones.every(step=>step.evidence.some(e=>e.role==='qa')))
  report.quality=quality
  assert(job.design.architecture)
  report.architecture=true
  report.guidedScreens=job.milestones.filter(m=>m.summary?.includes('Screen-guided play')).length
  report.manualChecks=job.milestones.map(step=>step.issues)
  report.browserMs=job.milestones.map(step=>step.browserMs)
  writeFileSync(path+'-game.json',JSON.stringify(game.config.creative,null,2))
  report.stage='replay'
  server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},envDir:false,cacheDir:'.tmp/cloud-lab-'+name,logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null}})
  const {motionTrace}=await server.ssrLoadModule('/server/vision/motion.ts')
  const {playScenarios}=await server.ssrLoadModule('/server/creativeScenarios.ts')
  report.trials=versions.map(({config:{creative:p}})=>cases[name].tests.map(([actions,expect,score])=>{
    const [run]=playScenarios(p,[{name,actions,expect,score:0,finalScore:score}])
    return {actions,actual:run.status,observed:run.finalPoints,pass:run.result==='matched'}
  }))
  output()
  report.stage='play'
  await page.locator('a.cb-open').click()
  await page.waitForURL(url=>url.pathname==='/studio/'+game.id)
  await button('Play preview').click()
  const canvas=page.getByTestId('free-play')
  await canvas.waitFor()
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>3)
  assert(Number(await canvas.getAttribute('data-draw-calls'))>0)
  report.playableMs=Date.now()-started
  report.frame=await inspectFrame(page,await canvas.screenshot({path:path+'-preview.png'}))
  report.track=await editTrack(server,game.config.creative,next=>cases[name].tests.every(([actions,expect,score])=>
    playScenarios(next,[{name,actions,expect,score:0,finalScore:score}])[0].result==='matched'))
  assert(report.frame.nonFlat)
  assert.equal(report.track.passed,10)
  report.pageErrors=errors
  assert.equal(errors,0)
  report.stage='independent checks'
  const motion=motionTrace(game.config.creative,cases[name].tests.find(([,expect])=>expect==='won')[0])
  report.motion=motion
  if(name==='orbit'){
    assert(!motion.some(m=>m.name==='ship'&&m.stationary),'Ship never changed position on a winning route.')
  }
  assert(report.trials.flat().every(t=>t.pass))
  if(autonomous){
    // A manual edit on this disposable account must not move the tested pin.
    report.stage='restore'
    const path='/api/games/'+game.id
    const draft={title:'Temporary edit',description:game.description,prompt:game.prompt,config:game.config}
    const edited=await api(path,{version:game.version,draft})
    assert.equal(edited.game.verifiedVersion,game.version)
    assert.equal(edited.game.version,game.version+1)
    // Load the new draft, then follow the actual same-project history link.
    await page.reload()
    await page.getByRole('link',{name:'Tested v'+game.version,exact:true}).click()
    await page.locator('.saved-revision .verified-draft').waitFor()
    await screen(page,'versions')
    const restored=page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST')
    await button('Restore version '+game.version).click()
    assert((await restored).ok())
    const final=(await api(path)).game
    assert.equal(final.version,game.version+2)
    assert.equal(final.title,game.title)
    assert.equal(final.verifiedVersion,game.version)
    assert.deepEqual(final.config,game.config)
    assert(!final.live)
    assert.equal((await action('status',{id:job.id})).build.calls,job.calls)
    report.restore={from:game.version,to:final.version}
    report.pageErrors=errors
    assert.equal(errors,0)
  }
  report.stage='done';report.ok=true
}catch(error){
  report.failure=error.name
  console.error(report.stage,error.name,error.stack?.split('\n').find(l=>l.includes('cloud-eval.mjs'))?.trim())
  process.exitCode=1
}finally{
  try{
    if(report.created){
      assert.equal((await api('/api/session')).username,user.username)
      if(job?.status==='running')await action('cancel',{id:job.id}).catch(()=>{})
      await api('/api/account/delete',{password:user.password})
      report.removed=true
    }
  }catch{process.exitCode=1}
  await browser?.close()
  await server?.close()
  report.elapsed=Date.now()-started;output()
  console.log(JSON.stringify({...report,events:undefined,trials:undefined}))
}
