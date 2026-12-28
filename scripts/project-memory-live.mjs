// Real Studio, disposable creator, two metered cloud builds and one local edit.
// node scripts/project-memory-live.mjs <unique-tag> --metered-staging [--2d|--course|--rabbit|--rink]
// node scripts/project-memory-live.mjs <unique-tag> --metered-staging --resume=<tag-of-verified-rink>
// node scripts/project-memory-live.mjs --self-test   (offline, no account)
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {setTimeout as wait} from 'node:timers/promises'
import {isDeepStrictEqual} from 'node:util'
import {build} from 'esbuild'
import {chooseGameType} from './studio-controls.mjs'
import {inspectFrame} from './studio-benchmark.mjs'

// Bundle the trusted interpreter only. Generated projects are always data.
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:[
  "export {createFree,packFree} from './src/creative/free/game'",
  "export {HZ} from './src/creative/tape'",
  "export {remapControls} from './src/director/editScope'",
  "export {creativeWorld} from './src/creative/world'",
].join('\n')},bundle:true,write:false,format:'esm',platform:'node',target:'node22'})
const {createFree,packFree,HZ,remapControls,creativeWorld}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const remap='Schimbă doar tastele de mișcare laterală din A și D în săgețile stânga și dreapta.'

function replay(original,edited){
  // Compare the same inputs in both versions, including the visible playfield.
  const samples=[],directions=new Set()
  for(const mask of [0,1,2]){
    const a=createFree(original),b=createFree(edited)
    for(let t=1;t<=10*HZ&&a.state.status==='running';t++){
      const input=packFree(t<7?mask:0)
      a.step(input);b.step(input)
      assert.equal(b.state.score,a.state.score)
      assert.equal(b.state.status,a.state.status)
      if(t!==6&&t%HZ!==1)continue
      const left=a.frame().commands,right=b.frame().commands
      const playfield=cmds=>cmds.filter(c=>c.op!=='text'&&!(c.op==='rect'&&c.args[0]>500&&c.args[1]<140))
      const prior=playfield(left)
      assert(isDeepStrictEqual(prior,playfield(right)),'The playfield changed during a HUD edit')
      if(t===6)directions.add(JSON.stringify(prior))
      if(mask===0&&t<=2*HZ+1){
        const clock=right.find(({op,args:[text,x,y]})=>op==='text'&&/^Timp\s*:/i.test(text)&&x>480&&x<=960&&y>0&&y<150)
        assert(clock,'Missing timer in the top right')
        const seconds=Number(clock.args[0].match(/\d+/)?.[0])
        assert.equal(seconds,Math.floor(t/HZ))
        samples.push(seconds)
      }
    }
  }
  assert(directions.size>=2,'Lateral input has no visual effect')
  assert(samples.includes(0)&&samples.includes(1),'The timer did not advance')
  return {directions:directions.size,seconds:samples}
}

const [tag,opt,variant,...extra]=process.argv.slice(2)
if(tag==='--self-test'&&!opt){
  const make=clock=>({format:'2d',scripts:[
    {id:'init',source:'s.x=480;'},
    {id:'update',source:'if(i.left)s.x--;if(i.right)s.x++;score(s.x);'},
    {id:'draw',source:"circle(s.x,220,50,'#aaa');"+clock},
  ]})
  const base=make('')
  assert.deepEqual(remapControls(remap,base),{...base,keyboard:{horizontal:'arrows'}})
  const withTimer=make("text('Timp: '+floor(time),850,45,22,'#fff');")
  assert.equal(replay(base,withTimer).directions,3)
  assert.throws(()=>replay(base,base),/Missing timer/)
  assert.throws(()=>replay(base,make("circle(33,200,20,'#fff');")),/playfield changed/)
  console.log('Offline project continuity checks passed')
  process.exit(0)
}
const resume=variant?.match(/^--resume=([a-z0-9-]{1,30})$/)?.[1]
assert(tag&&/^[a-z0-9-]{1,30}$/.test(tag)&&opt==='--metered-staging'&&(resume||!variant||['--2d','--course','--rabbit','--rink'].includes(variant))&&!extra.length,
  'Provide a unique tag and --metered-staging to authorize the two staging builds.')
const origin='https://staging.jotcade.com'
const first=variant==='--rink'||resume?
  'Joc 2D simplu, pe un patinoar. Un urs pe patine pornește în centru. Țin apăsat A pentru stânga sau D pentru dreapta. Câștig când ajung la steaua de pe marginea dreaptă. Fără alte reguli.':
  variant==='--rabbit'?
  'Un iepure cu patine cu rotile in picioare urmarit de lupi care alearga pe un drum asfaltat in desert.':
  variant==='--course'?
  'Joc 2D. Un urs pe patine urmărit de doi coioți pe un drum de gheață cu trei benzi. Ursul avansează automat, pornește la mijloc. A mută o bandă la stânga, D o bandă la dreapta. Un singur obstacol pe mijloc la secunda 3. Pierzi dacă îl lovești. Câștigi la secunda 6 dacă l-ai evitat.':
  'Vreau sa imi faci un joc cu un urs pe patine - care e alergat de niste coioti pe un drum de gheata cu obstacole. Vederea 2D din spate. Folosesc A si D pentru a schimba banda.'
const change='Adaugă doar un cronometru vizibil în colțul dreapta sus cu textul „Timp: ” urmat de numărul întreg de secunde scurse de la început. Păstrează toate comenzile, regulile și grafica.'
const path='local-report/quality/project-memory-'+tag
mkdirSync('local-report/quality',{recursive:true})
const report={stage:'signup',ok:false,mode:variant??'auto',starts:[],jobs:[],pageErrors:0,blocked:0}
writeFileSync(path+'.json',JSON.stringify(report),{flag:'wx'})
const output=()=>writeFileSync(path+'.json',JSON.stringify(report,null,2))
const user={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
let context,browser,page,job,expected
async function api(path,data){
  const res=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  if(!res.ok()){report.http=res.status();throw Error('HTTP '+res.status())}
  return res.json()
}
const action=(action,args={})=>api('/api/builds',{action,...args})
const button=name=>page.getByRole('button',{name,exact:true})
const message=()=>page.getByRole('textbox',{name:'Message Jotcade AI'})
async function cloud(prompt,chatThread,chatCursor,base){
  const entry={events:[]}
  report.jobs.push(entry)
  await message().fill(prompt)
  expected={chatThread,chatCursor,prompt,projectId:base?.id,version:base?.version}
  const submit=page.locator('.chat-buttons').getByRole('button',{name:/^(?:Build game|Update game|Review build)$/})
  await submit.waitFor()
  const confirmation=(await submit.innerText()).trim()==='Review build'
  if(confirmation)await submit.click()
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/builds'&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='start'),
    (confirmation?button('Start cloud build'):submit).click(),
  ])
  entry.http=response.status()
  assert(response.ok())
  job=(await response.json()).build
  assert.equal(job.projectId,base?.id)
  assert.equal(job.version,base?.version??0)
  if(confirmation)await page.getByRole('dialog',{name:'AI Game Developer'}).waitFor({state:'hidden'})
  const deadline=Date.now()+12*60*1000
  while(true){
    const {seq,phase,status,index,version,verifiedVersion,projectId,costMicros,calls,repairs,error}=job
    if(entry.events.at(-1)?.seq!==seq){
      entry.events.push({seq,phase,status,index,version,verifiedVersion,costMicros,calls,repairs,error})
      Object.assign(entry,{status,version,verifiedVersion,costMicros,calls,repairs,error})
      console.log(report.stage,status,phase,index,'v'+version,costMicros)
      output()
    }
    if(base)assert.equal(projectId,base.id)
    if(status!=='running')break
    assert(Date.now()<deadline,'Cloud build timeout')
    await wait(2000)
    job=(await action('status',{id:job.id})).build
  }
  assert(job.projectId&&job.version>(base?.version??0),'The build did not produce a new saved version')
  const {game}=await api('/api/games/'+job.projectId)
  assert(!game.live&&game.version===job.version&&game.config.creative?.format==='2d')
  assert(job.calls>0&&job.costMicros>0&&job.unknown===0)
  await page.waitForURL(url=>url.pathname==='/studio/'+game.id)
  await page.locator('.preview-metadata').getByText('Draft v'+game.version,{exact:true}).waitFor()
  await page.getByRole('log').getByText(prompt,{exact:true}).waitFor()
  writeFileSync(path+'-'+report.stage+'.json',JSON.stringify(game.config.creative,null,2))
  return game
}

async function play(label){
  await button('Play preview').click()
  const canvas=page.getByTestId('free-play')
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>2)
  await canvas.focus()
  for(const key of ['KeyA','KeyD'])await page.keyboard.press(key,{delay:85})
  assert(await page.evaluate(()=>window.observedBits.length>0&&window.observedBits.every(x=>x===0)),'A or D still active')
  await page.keyboard.press('ArrowLeft',{delay:85})
  assert(await page.evaluate(()=>window.observedBits.includes(1)&&!window.observedBits.includes(2)))
  await page.keyboard.press('ArrowRight',{delay:85})
  const bits=await page.evaluate(()=>window.observedBits)
  report[label]={bits:[...new Set(bits)]}
  assert(bits.includes(1)&&bits.includes(2),'Arrow control masks')
  const bytes=Buffer.from(await canvas.evaluate(c=>c.toDataURL('image/png').split(',')[1]),'base64')
  writeFileSync(path+'-'+label+'.png',bytes)
  report[label].frame=await inspectFrame(page,bytes)
  assert(report[label].frame.nonFlat)
  await button('Stop preview').click()
}

try{
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const {chromium}=await import('playwright')
  browser=await chromium.launch()
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1440,height:990}})
  await api('/api/signup',user);report.created=true
  assert.equal((await api('/api/session')).username,user.username)
  assert.equal((await action('history')).recent.length,0)
  page=await context.newPage()
  page.setDefaultTimeout(35000)
  page.on('console',msg=>{
    if(msg.type()==='error')console.log('Browser',msg.text().split('\n')[0].slice(0,200),new URL(msg.location().url||origin).pathname)
  })
  page.on('response',r=>{if(r.status()>=400)console.log('Response',r.status(),new URL(r.url()).pathname)})
  page.on('requestfailed',r=>console.log('Unavailable',new URL(r.url()).pathname,r.failure()?.errorText))
  page.on('pageerror',()=>report.pageErrors++)
  await page.addInitScript(()=>{
    const send=Worker.prototype.postMessage
    window.observedBits=[]
    Worker.prototype.postMessage=function(data,...rest){
      if(data?.project?.format==='2d')window.observedBits=[]
      if(Array.isArray(data)&&data.every(Number.isInteger))window.observedBits.push(...data.map(x=>x&255))
      return send.call(this,data,...rest)
    }
  })
  // Never create a second project or fall back to unplanned, paid Quick requests.
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin)return route.abort()
    if(req.method()!=='POST')return route.continue()
    if(url.pathname==='/api/builds'){
      const body=req.postDataJSON()
      if(body.action==='start'){
        const {chatThread,chatCursor,prompt,projectId,version}=body
        const valid=report.starts.length<2&&body.mode==='autonomous'&&body.engine==='creative'&&
          isDeepStrictEqual({chatThread,chatCursor,prompt,projectId,version},expected)
        report.starts.push({valid,chatCursor,version,bound:!!projectId,sameThread:chatThread===expected?.chatThread,samePrompt:prompt===expected?.prompt})
        expected=undefined;output()
        if(valid)return route.continue()
      }else if(['status','history'].includes(body.action))return route.continue()
    }else if(!['/api/preview','/api/games'].includes(url.pathname))return route.continue()
    report.blocked++;output()
    return route.abort()
  })
  await page.goto('/studio')
  const ready=page.locator('.chat-budget').filter({hasText:'Test mode'})
  const reload=button('Reload page')
  await ready.or(reload).first().waitFor()
  if(await reload.isVisible()){
    await page.reload()
    await ready.or(reload).first().waitFor()
    assert(await ready.isVisible(),'Studio failed to load')
  }
  if(variant==='--2d')await chooseGameType(page,'2D')
  let thread=new URLSearchParams(new URL(page.url()).hash.slice(1)).get('thread')
  assert(thread)
  report.stage='create'
  let base
  if(resume){
    report.stage='import'
    const prior='local-report/quality/project-memory-'+resume
    const previous=JSON.parse(readFileSync(prior+'.json','utf8'))
    const initial=previous.jobs[0]
    assert(previous.mode==='--rink'&&initial.status==='complete'&&initial.version===initial.verifiedVersion)
    const config=creativeWorld(JSON.parse(readFileSync(prior+'-create.json','utf8')))
    const {game}=await api('/api/games',{draft:{title:config.title,description:config.description,prompt:first,config}})
    base=game
    thread=game.id
    await page.goto('/studio/'+game.id)
    await ready.waitFor()
  }else base=await cloud(first,thread,0)
  const prompts=resume?[]:[first]
  report.stage='controls'
  const id=base.id
  await message().fill(remap)
  assert(remapControls(remap,base.config.creative),'Base game lacks both left and right movement controls')
  await button('Preview controls').click()
  const [save]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/games/'+id&&r.request().method()==='POST'),
    button('Apply changes').click(),
  ])
  assert(save.ok())
  const {game}=await api('/api/games/'+id)
  assert.equal(game.id,id)
  assert.equal(game.version,base.version+1)
  const original=base.config.creative,edited=game.config.creative
  const {keyboard,...rest}=edited
  assert.equal(keyboard?.horizontal,'arrows')
  assert(isDeepStrictEqual({...original,keyboard:undefined},{...rest,keyboard:undefined}),'Controls edit changed the game')
  report.local={version:game.version,sameGame:true,keyboard}
  await play('remapped')
  report.stage='reload'
  await page.reload()
  if(!resume)await page.getByRole('log').getByText(first,{exact:true}).waitFor()
  await page.getByRole('log').getByText(remap,{exact:true}).waitFor()
  const chat=await api('/api/studio-chat/'+id)
  const cursor=chat.cursor??chat.messages.length
  assert.deepEqual(chat.messages.filter(m=>m.role==='user').map(m=>m.text),[...prompts,remap])
  if(!resume)assert.equal((await api('/api/studio-chat/'+thread)).projectId,id)
  const restored=await context.newPage()
  try{
    await restored.goto(resume?'/studio/'+id:'/studio#thread='+thread)
    await restored.waitForURL(url=>url.pathname==='/studio/'+id)
    await restored.getByRole('log').getByText(remap,{exact:true}).waitFor()
    await restored.locator('.studio-nav h1').filter({hasText:resume?game.title:game.title+' · v'+game.version}).waitFor()
    if(resume)await restored.locator('.preview-metadata').getByText('Draft v'+game.version,{exact:true}).waitFor()
  }finally{
    await restored.close()
    await page.bringToFront()
  }
  report.restored=true
  report.stage='timer'
  const final=await cloud(change,id,cursor,game)
  assert.equal(final.id,id)
  assert.equal(final.title,base.title)
  assert.deepEqual(final.config.creative.keyboard,keyboard)
  const finalChat=await api('/api/studio-chat/'+id)
  assert.deepEqual(finalChat.messages.filter(m=>m.role==='user').map(m=>m.text),[...prompts,remap,change])
  const {versions}=await api('/api/games/'+id+'/history')
  assert(isDeepStrictEqual(versions.find(v=>v.version===base.version)?.config,base.config))
  assert.equal((await api('/api/games')).games.length,1)
  assert.equal(report.starts.length,resume?1:2)
  assert.equal(report.blocked,0)
  report.stage='verify'
  await play('final')
  report.replay=replay(edited,final.config.creative)
  const added=final.config.creative
  assert.deepEqual(added.scripts.filter(f=>f.id!=='draw'),edited.scripts.filter(f=>f.id!=='draw'))
  assert(added.scripts.find(f=>f.id==='draw').source.startsWith(edited.scripts.find(f=>f.id==='draw').source+'\n'))
  report.onlyAddedDisplay=true
  if(variant==='--course'){
    report.routes=[]
    for(const key of [0,1,2]){
      const run=createFree(added)
      for(let t=1;t<=6*HZ&&run.state.status==='running';t++)run.step(packFree(t===1?key:0))
      report.routes.push(run.state.status)
    }
    assert.deepEqual(report.routes,['lost','won','won'])
  }
  if(variant==='--rink'||resume){
    const routes=[]
    for(const key of [0,1,2]){
      const prior=createFree(edited),next=createFree(added)
      for(let t=1;t<=20*HZ&&prior.state.status==='running';t++){
        prior.step(packFree(key));next.step(packFree(key))
        assert.equal(prior.state.status,next.state.status)
        assert.equal(prior.state.score,next.state.score)
      }
      routes.push(next.state.status)
    }
    report.routes=routes
    assert.deepEqual(routes,['running','running','won'])
  }
  assert.equal(report.pageErrors,0)
  assert(report.jobs.every(j=>j.status==='complete'&&j.version===j.verifiedVersion))
  report.stage='done';report.ok=true
}catch(error){
  report.failure={type:error.name,line:error.stack?.match(/project-memory-live\.mjs:(\d+)/)?.[1]}
  if(error.name==='AssertionError'||error.name==='TimeoutError')console.log(report.stage,error.message.split('\n')[0].slice(0,120))
  if(page)await page.screenshot({path:path+'-failure.png',timeout:2500}).catch(()=>{})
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
  report.costMicros=report.jobs.reduce((sum,j)=>sum+(j.costMicros??0),0)
  output()
  console.log(JSON.stringify({...report,jobs:report.jobs.map(({events,...summary})=>summary)}))
}
