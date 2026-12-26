// One paid, staging-only build. Only the opening discussion is synthetic.
// node scripts/choice-cloud-eval.mjs <report-tag> --metered-staging
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright'
import {inspectFrame} from './studio-benchmark.mjs'
import {verifiedSteps} from './verified-steps.mjs'

const [tag,opt]=process.argv.slice(2)
assert(process.argv.length===4&&/^[a-z0-9-]{1,20}$/.test(tag)&&opt==='--metered-staging')
const origin='https://staging.jotcade.com'
const user={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
const path='local-report/quality/choice-cloud-'+tag
mkdirSync('local-report/quality',{recursive:true})
const started=Date.now()
const report={ok:false,tag,stage:'init',created:false,removed:false,starts:0,quick:0,pageErrors:0,events:[]}
const output=()=>writeFileSync(path+'.json',JSON.stringify(report,null,2))

const idea='Vreau un joc 3D cu un iepure urmărit de lupi pe o șosea din deșert. Ce variante îmi propui?'
const choice='Varianta 1. Implementam'
const selected='Mai multă tensiune și viteză'
const recommendation=[
  'Recomand: format 3D, cameră third-person, acțiune rapidă. Deschidere: iepurele pornește pe asfaltul încins din deșert, lupii ies dintre dune și se apropie în valuri.',
  'Jucătorul sare, alunecă și schimbă banda. Twist: căldura asfaltului afectează aderența. Victorie: scapi de haită până la o poartă de oază.',
].join('\n')
const history={cursor:2,messages:[
  {role:'user',action:'discuss',text:idea},
  {role:'assistant',action:'discuss',text:[
    'Îți propun trei variante:',
    '1) '+selected+';',
    '2) mai arcade, obstacole și power-up-uri pe șosea;',
    '3) mai strategic, urmăritorii schimbă culoarea asfaltului și traseul.',
    recommendation,
  ].join('\n'),suggestions:[
    {label:'Iepurele pe ruta deșertului',prompt:'Adaugă un motociclist rival.'},
    {label:'Viteză și capcane pe șosea',prompt:'Pune capcane electrice pe șosea.'},
    {label:'Urmărire în deșert',prompt:'Include un elicopter de salvare.'},
  ]},
]}
const expected=[idea,selected+'\n'+recommendation,choice].join('\n\n')
let browser,context,job
async function api(path,data){
  const r=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  if(!r.ok()){report.http=r.status();throw Error('HTTP '+r.status())}
  return r.json()
}
const action=(action,args={})=>api('/api/builds',{action,...args})
function record(){
  const {seq,index,phase,status,costMicros,repairs,unknown,calls,verifiedVersion,currentVersion,error,recovery,review}=job
  if(report.events.at(-1)?.seq===seq&&report.events.length)return
  const event={seq,index,phase,status,costMicros,repairs,unknown,calls,verifiedVersion,currentVersion,error,recovery,review}
  report.events.push({...event,elapsed:Date.now()-started})
  Object.assign(report,event,{steps:job.design?.steps.length,checkpoints:job.milestones.map(m=>({
    version:m.version,frames:m.frames,browser:m.browser,runs:m.runs,issues:m.issues,summary:m.summary,repaired:m.repaired,
  }))})
  output()
  console.log('Cloud',phase,index,status,calls,costMicros)
}
async function open(){
  const page=await context.newPage()
  page.setDefaultTimeout(25000)
  page.on('pageerror',()=>report.pageErrors++)
  return page
}
try{
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1440,height:990}})
  report.stage='signup'
  await api('/api/signup',user);report.created=true
  assert.equal((await api('/api/session')).username,user.username)
  report.stage='studio'
  const page=await open()
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    if(req.method()==='GET'&&url.pathname.startsWith('/api/studio-chat/')&&req.frame().page()===page)
      return route.fulfill({json:history})
    if(req.method()==='POST'&&url.pathname==='/api/preview'){
      report.quick++
      return route.abort()
    }
    if(req.method()==='POST'&&url.pathname==='/api/builds'){
      const body=req.postDataJSON()
      if(body.action==='start'){
        report.starts++
        report.correctBrief=body.prompt===expected
        report.correctRoute=body.mode==='autonomous'&&body.engine==='creative'&&!body.projectId&&['auto','3d'].includes(body.format)
        // Never pay for a duplicate, the wrong brief or the wrong engine.
        if(report.starts!==1||!report.correctBrief||!report.correctRoute)return route.abort()
      }
    }
    return route.continue()
  })
  await page.goto('/studio')
  await page.locator('.chat-budget').filter({hasText:'Test mode'}).waitFor()
  const type=page.getByTestId('game-type')
  await type.click()
  await page.getByRole('group',{name:'Generation mode'}).getByRole('button',{name:'Creative',exact:true}).click()
  assert.equal(await type.getAttribute('data-mode'),'creative')
  assert.equal(await type.getAttribute('data-format'),'auto')
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(choice)
  const build=page.getByRole('button',{name:'Build game',exact:true})
  await build.waitFor()
  await page.screenshot({path:path+'-choice.png'})
  report.stage='start'
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/builds'&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='start'),
    build.click(),
  ])
  report.startHttp=response.status()
  assert(response.ok())
  job=(await response.json()).build
  assert(job?.id&&job.mode==='autonomous')
  await page.close()
  report.stage='background'
  const deadline=Date.now()+12*60*1000
  record()
  while(job.status==='running'&&Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,2300))
    job=(await action('status',{id:job.id})).build
    record()
  }
  assert.notEqual(job.status,'running')
  assert.equal(report.starts,1)
  assert.equal(report.quick,0)
  assert.equal((await action('history')).recent.length,1)
  // A playable draft may exist even if browser review stopped at step one.
  if(job.projectId&&job.version){
    report.stage='draft'
    const {game}=await api('/api/games/'+job.projectId)
    report.draft={version:game.version,verifiedVersion:game.verifiedVersion,reviewPending:!!game.reviewPending,format:game.config.creative?.format,live:!!game.live}
    assert(!game.live&&game.version===job.version)
    assert.equal(!!game.reviewPending,!!job.playableVersion)
    if(job.status==='complete'){
      const versions=verifiedSteps(job,game,await api('/api/games/'+game.id+'/history'))
      report.verifiedSteps=versions.map(v=>v.version)
    }
    assert.equal(game.config.creative?.format,'3d')
    const source=game.config.creative.scripts.map(file=>file.source).join('\n')
    report.models=Array.from(new Set(Array.from(source.matchAll(/\bmodel\s*\(\s*['"]([a-z]+)['"]/gi),match=>match[1])))
    report.stage='play'
    const preview=await open()
    await preview.goto('/studio/'+game.id+'#preview')
    await preview.getByRole('button',{name:'Play preview',exact:true}).click()
    const canvas=preview.getByTestId('free-play')
    await canvas.waitFor()
    await preview.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>3)
    report.drawCalls=Number(await canvas.getAttribute('data-draw-calls'))
    assert(report.drawCalls>0)
    report.frame=await inspectFrame(preview,await canvas.screenshot({path:path+'-preview.png'}))
    assert(report.frame.nonFlat)
    assert(report.models.some(k=>/^(rabbit|hare|bunny|iepure)$/i.test(k))&&report.models.some(k=>/^(wolf|lup|wolves|lupi)$/i.test(k)),'Expected the two animal models')
  }
  report.stage='verify'
  assert.equal(job.status,'complete')
  assert(report.draft&&job.calls>0&&job.costMicros>0&&job.unknown===0)
  assert.equal(job.index,job.design.steps.length)
  assert.equal(job.milestones.length,job.index)
  assert(job.milestones.every(m=>m.frames>=2&&m.runs>0&&m.browser?.renderer==='webgl2'&&
    m.browser.input&&m.browser.ticks.length===m.frames&&m.browser.ticks.every((n,i,a)=>Number.isSafeInteger(n)&&(!i||n>a[i-1]))))
  assert.equal(report.pageErrors,0)
  report.stage='done';report.ok=true
}catch(error){
  report.failure=error.name
  report.where=error.stack?.split('\n').find(l=>l.includes('choice-cloud-eval.mjs'))?.trim()
  process.exitCode=1
}finally{
  try{
    if(report.created){
      assert.equal((await api('/api/session')).username,user.username)
      if(job?.status==='running')await action('cancel',{id:job.id}).catch(()=>{})
      await api('/api/account/delete',{password:user.password})
      report.removed=true
    }
  }catch{report.cleanupFailed=true;report.ok=false;process.exitCode=1}
  await browser?.close()
  report.elapsed=Date.now()-started;output()
  console.log(JSON.stringify({...report,events:undefined}))
}
