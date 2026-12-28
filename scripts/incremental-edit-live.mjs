// node scripts/incremental-edit-live.mjs --self-test [--browser]
// node scripts/incremental-edit-live.mjs <unique-tag> --metered-staging
// Seeds one private game via the creator API. The edit itself uses Studio's
// normal AI Game Developer, including the actual browser and cloud checks.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {isDeepStrictEqual} from 'node:util'
import {build} from 'esbuild'
import {inspectFrame} from './studio-benchmark.mjs'

const prompt='Corectează direcțiile inversate. Când apăs săgeata stânga, ursul trebuie să meargă la stânga, iar la dreapta să meargă la dreapta. Păstrează restul jocului.'
const brief='Joc 3D cu un urs pe patine. Pe un drum de gheață de 30 de metri evită stâncile cu săgețile stânga și dreapta. Lovirea unei stânci înseamnă înfrângere.'
const fixture={
  version:1,format:'3d',title:'Aurora Ice Run',keyboard:{horizontal:'arrows'},
  objective:'Condu ursul printre cele trei stânci până la poarta aurie. Folosește săgețile stânga și dreapta.',
  memory:brief,scenes:[],scripts:[
    {id:'init',source:'s.x=0;s.distance=0;s.rocks=[{x:0,d:8},{x:-2.5,d:16},{x:0,d:24}];'},
    {id:'update',source:[
      'steer();','s.distance+=0.125;','score(floor(s.distance));',
      'for(let n=0;n<3;n++){let rock=s.rocks[n];',
      'if(s.distance===rock.d && abs(rock.x-s.x)<1.1){lose();}}',
      'if(s.distance>=30){win();}',
    ].join('\n')},
    {id:'draw',source:[
      "backdrop('aurora');camera(0,5,9,0,0,-4,55);",
      "surface('ice',0,-0.2,-13,8,0.4,38,'#82d6ed');",
      "for(let side=-1;side<=1;side+=2){",
      "box(side*4.1,0,-13,0.3,0.55,38,'#e0f9ff');",
      "for(let n=0;n<8;n++){let z=s.distance-4*n;",
      "model('tree',side*5.4,0,z,2.7,'#14617a');",
      "box(side*3.8,0.02,z,0.15,0.06,1.5,'#1976a7');}",
      "box(side*3.7,1.5,s.distance-30,0.32,3,0.32,'#ffb02c');}",
      "box(0,3,s.distance-30,7.7,0.45,0.4,'#ffd465');",
      "for(let n=0;n<3;n++){let rock=s.rocks[n];",
      "model('rock',rock.x,0.44,s.distance-rock.d,1.48,'#55476c');}",
      "sphere(s.x,0.78,0,0.6,'#995536');sphere(s.x,1.57,0,0.54,'#c07a46');",
      "for(let side=-1;side<=1;side+=2){",
      "sphere(s.x+side*0.38,1.97,0,0.19,'#82472e');",
      "sphere(s.x+side*0.63,0.87,0,0.23,'#ad643e');",
      "box(s.x+side*0.25,0.23,0,0.32,0.31,0.72,'#152749');",
      "box(s.x+side*0.25,0.06,0,0.08,0.12,0.88,'#f1ffff');}",
      "cylinder(s.x,1.22,0,0.55,0.19,'#e84252');",
      "box(s.x+0.24,1.12,0.68,0.27,0.12,0.91,'#ff4c5c',-0.22);",
      "rect(24,24,185,46,'#0c213b',12);text(floor(s.distance)+' / 30 m',116,54,24,'#ddfcff','center');",
    ].join('\n')},
    {id:'steer',source:'function steer(){s.x=clamp(s.x+(i.left?0.16:0)-(i.right?0.16:0),-3,3);}'},
  ],
}

// Only the trusted, local interpreter is bundled. Never execute generated source in Node.
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:[
  "export {createFree,packFree} from './src/creative/free/game'",
  "export {checkProject,creativeWorld} from './src/creative/project'",
].join('\n')},bundle:true,write:false,format:'esm',platform:'node',target:'node22'})
const {createFree,packFree,checkProject,creativeWorld}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
function replay(project,fixed){
  assert.deepEqual(checkProject(project),[])
  return [0,1,2].map(mask=>{
    const sim=createFree(project)
    let x
    while(sim.state.status==='running'&&sim.state.tick<260){
      sim.step(packFree(mask))
      if(sim.state.tick===6)x=sim.frame().commands.find(c=>c.op==='sphere').args[0]
    }
    const {status,tick,score}=sim.state
    const left=fixed?mask===1:mask===2
    assert.equal(Math.sign(x),mask===0?0:left?-1:1,'Unexpected lateral direction')
    assert.deepEqual([status,tick,score],mask===0?['lost',64,8]:left?['lost',128,16]:['won',240,30])
    return {mask,x,status,tick,score}
  })
}

const [tag,opt,...extra]=process.argv.slice(2)
let context,browser,page,job
const baseline=replay(fixture,false)
if(tag==='--self-test'&&(!opt||opt==='--browser')&&!extra.length){
  const corrected=structuredClone(fixture)
  corrected.scripts[3].source='function steer(){s.x=clamp(s.x+(i.right?0.16:0)-(i.left?0.16:0),-3,3);}'
  assert.throws(()=>replay(fixture,true),/Unexpected lateral direction/)
  console.log({baseline,corrected:replay(corrected,true)})
  if(opt){
    browser=await launchBrowser()
    try{
      for(const [project,fixed] of [[fixture,false],[corrected,true]]){
        page=await browser.newPage({viewport:{width:960,height:720},serviceWorkers:'block'})
        await page.route('**/*',route=>{
          const url=new URL(route.request().url())
          if(url.origin!=='https://game.invalid'||!/^\/(qa-player\.html|assets\/[\w.-]+)$/.test(url.pathname))return route.abort()
          return route.fulfill({path:resolve('dist-qa',url.pathname.slice(1))})
        })
        await observe()
        await page.goto('https://game.invalid/qa-player.html')
        await page.evaluate(game=>window.mountJotcadeTest(game),{title:project.title,description:project.objective,config:creativeWorld(project)})
        console.log(await play(undefined,fixed))
        await page.close()
      }
    }finally{await browser.close()}
  }
  process.exit(0)
}
assert(tag&&/^[a-z0-9-]{1,30}$/.test(tag)&&opt==='--metered-staging'&&!extra.length)
const origin='https://staging.jotcade.com'
const path='local-report/quality/incremental-edit-'+tag
mkdirSync('local-report/quality',{recursive:true})
const report={ok:false,stage:'signup',starts:0,blocked:0,pageErrors:0,events:[],baseline}
writeFileSync(path+'.json',JSON.stringify(report),{flag:'wx'})
const save=()=>writeFileSync(path+'.json',JSON.stringify(report,null,2))
const user={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
async function api(path,data){
  const response=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  if(!response.ok()){report.http=response.status();throw Error('HTTP '+response.status())}
  return response.json()
}
const action=(action,args={})=>api('/api/builds',{action,...args})
const button=name=>page.getByRole('button',{name,exact:true})

// Read the real simulation worker's output without supplying or replacing
// inputs. Browser key events must affect the rendered bear in both directions.
async function play(label,fixed){
  if(label)await button('Play preview').click()
  const canvas=page.getByTestId('free-play')
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>1)
  assert.equal(await canvas.getAttribute('data-renderer'),'three')
  await canvas.focus()
  const evidence={}
  if(label)report[label]=evidence
  for(const [key,sign] of [['ArrowLeft',fixed?-1:1],['ArrowRight',fixed?1:-1]]){
    await page.keyboard.down(key)
    try{
      await page.waitForFunction(sign=>window.bear?.x*sign>0.12,sign,{timeout:10000})
      evidence[key]=await page.evaluate(()=>window.bear)
    }finally{await page.keyboard.up(key)}
  }
  const image=await canvas.screenshot(label?{path:path+'-'+label+'.png'}:{})
  evidence.image=await inspectFrame(page,image)
  assert(evidence.image.nonFlat)
  if(label)await button('Stop preview').click()
  return evidence
}

async function launchBrowser(){
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const {chromium}=await import('playwright')
  return chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
}
async function observe(){
  await page.addInitScript(()=>{
    const send=Worker.prototype.postMessage
    Worker.prototype.postMessage=function(data,...rest){
      if(data?.project?.format==='3d'){
        window.bear=undefined
        this.addEventListener('message',({data:{frame}})=>{
          const body=frame?.commands?.find(c=>c.op==='sphere')
          if(body)window.bear={tick:frame.tick,x:body.args[0]}
        })
      }
      return send.call(this,data,...rest)
    }
  })
}

try{
  browser=await launchBrowser()
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1360,height:920}})
  await api('/api/signup',user);report.created=true
  assert.equal((await api('/api/session')).username,user.username)
  report.stage='seed'
  const config=creativeWorld(fixture)
  const {game:base}=await api('/api/games',{draft:{title:config.title,description:config.description,prompt:brief,config}})
  const {id,version}=base
  assert(id&&!base.live&&version===1)
  assert(isDeepStrictEqual(base.config.creative,fixture))
  page=await context.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror',()=>report.pageErrors++)
  await observe()
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    if(req.method()!=='POST')return route.continue()
    if(url.pathname==='/api/builds'){
      const body=req.postDataJSON()
      if(['history','status'].includes(body.action))return route.continue()
      if(body.action==='start'&&++report.starts===1&&body.projectId===id&&body.version===version&&
        body.chatThread===id&&body.chatCursor===0&&body.prompt===prompt&&body.engine==='creative'&&
        body.mode==='autonomous'&&body.format==='3d')return route.continue()
    }else if(!['/api/preview','/api/games'].includes(url.pathname))return route.continue()
    report.blocked++;save()
    return route.abort()
  })
  report.stage='before'
  await page.goto('/studio/'+id)
  await page.locator('.chat-budget').filter({hasText:'Test mode'}).waitFor()
  await play('before',false)
  report.stage='edit';save()
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompt)
  const submit=page.locator('.chat-buttons').getByRole('button',{name:/^(?:Update game|Review build)$/})
  const confirmation=(await submit.innerText()).trim()==='Review build'
  if(confirmation)await submit.click()
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/builds'&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='start'),
    (confirmation?button('Start cloud build'):submit).click(),
  ])
  assert(response.ok())
  job=(await response.json()).build
  const deadline=Date.now()+12*60*1000
  while(true){
    const {seq,phase,status,version,verifiedVersion,costMicros,calls,repairs,error}=job
    if(report.events.at(-1)?.seq!==seq){
      const step={seq,phase,status,version,verifiedVersion,costMicros,calls,repairs,error}
      report.events.push(step);Object.assign(report,step)
      console.log(phase,status,'v'+version,costMicros)
      save()
    }
    assert.equal(job.projectId,id)
    if(status!=='running')break
    assert(Date.now()<deadline,'Cloud timeout')
    await wait(2000)
    job=(await action('status',{id:job.id})).build
  }
  report.stage='verify'
  const {game}=await api('/api/games/'+id)
  assert(game.id===id&&!game.live&&game.version>version&&game.version===job.version)
  assert.equal((await api('/api/games')).games.length,1)
  const {versions}=await api('/api/games/'+id+'/history')
  assert(isDeepStrictEqual(versions.find(v=>v.version===1)?.config,base.config))
  const edited=game.config.creative
  writeFileSync(path+'-edited.json',JSON.stringify(edited,null,2))
  report.changed=fixture.scripts.filter(f=>edited.scripts.find(g=>g.id===f.id)?.source!==f.source).map(f=>f.id)
  report.sameProject=true
  await page.locator('.preview-metadata').getByText('Draft v'+game.version,{exact:true}).waitFor()
  await page.getByRole('log').getByText(prompt,{exact:true}).waitFor()
  report.replay=replay(edited,true)
  await play('after',true)
  assert.deepEqual(report.changed,['steer'])
  assert.equal(edited.scripts.length,fixture.scripts.length)
  for(const field of ['title','format','objective','keyboard'])assert.deepEqual(edited[field],fixture[field])
  assert.equal(report.starts,1)
  assert.equal(report.blocked,0)
  assert.equal(report.pageErrors,0)
  assert(job.calls>0&&job.costMicros>0&&job.unknown===0)
  assert(job.status==='complete'&&job.version===job.verifiedVersion)
  report.ok=true;report.stage='done'
}catch(error){
  report.failure={type:error.name,line:error.stack?.match(/incremental-edit-live\.mjs:(\d+)/)?.[1]}
  if(error.name==='AssertionError'||error.name==='TimeoutError')console.log(report.stage,error.message.split('\n')[0].slice(0,130))
  if(page)await page.screenshot({path:path+'-failure.png',timeout:3000}).catch(()=>{})
  process.exitCode=1
}finally{
  try{
    if(report.created){
      assert.equal((await api('/api/session')).username,user.username)
      if(job?.status==='running')await action('cancel',{id:job.id}).catch(()=>{})
      await api('/api/account/delete',{password:user.password})
      report.removed=true
    }
  }catch{report.ok=false;report.cleanupFailed=true;process.exitCode=1}
  await browser?.close()
  save()
  console.log(JSON.stringify({...report,events:undefined}))
}
