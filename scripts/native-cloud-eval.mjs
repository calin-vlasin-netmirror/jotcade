// One paid staging build on a fresh disposable test account. No production target.
// node scripts/native-cloud-eval.mjs fps run01 --metered-staging
// Re-run the independent checks on the saved test files with --replay-local.
import {randomUUID} from 'node:crypto'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {inspectFrame} from './studio-benchmark.mjs'
import {verifiedSteps} from './verified-steps.mjs'

const prompts={
  balance:'Creează un MOBA numit Arcul Zorilor, 1v1, un singur culoar, 5 minute, valuri la 17 secunde, eroi standard și 450 aur la început, dificultate normală, temă pădure. Echilibrează automat meciurile. Construiește într-un singur pas.',
  fps:'Construiește un FPS 3D în două etape de construcție. Prima etapă: labirint subteran 15x15 cu 2 cartele, 2 uși, 0 gardieni și 48 de cartușe. În etapa a doua setează 3 gardieni care patrulează. Păstrează harta, cartelele și muniția.',
  runner:'Fă un Runner cu o vulpe pe acoperișuri la apus. Vreau două etape de construcție. Prima etapă durează 45 de secunde, cu viteză normală, săritură simplă, obstacole rare și 10 puncte pe monedă. În a doua etapă adaugă săritură dublă și crește recompensa la 20 de puncte pe monedă. Păstrează durata, viteza și obstacolele.',
  arena:'Creează un MOBA 3D original numit Bastionul Boreal în două etape de construcție. Pasul 1: 2v2, două culoare, 6 minute, o arenă de gheață cu ninsoare, 400 aur la început și valuri la 20 de secunde, cu eroii standard. Pasul 2: schimbă doar aurul inițial la 750 și adaugă în magazin Cristal Polar cu +25 damage, cost 900 aur, fără rețetă. Păstrează restul neschimbat.',
}
const [test,tag,flag]=process.argv.slice(2)
const balancing=test==='balance',name=balancing?'arena':test,count=balancing?1:2
assert(process.argv.length===5&&Object.hasOwn(prompts,test)&&/^[a-z0-9-]{1,20}$/.test(tag)&&['--metered-staging','--replay-local'].includes(flag),
  'Choose fps, runner, balance or arena, a short run tag and either --metered-staging or --replay-local.')
const origin='https://staging.jotcade.com',prompt=prompts[test]
const user={username:'lab_'+randomUUID().slice(0,8),password:randomUUID()}
const path='local-report/quality/native-cloud-'+test+'-'+tag
mkdirSync('local-report/quality',{recursive:true})
const started=Date.now()
const report={ok:false,name,tag,stage:'init',created:false,removed:false,pageErrors:0,events:[]}
const output=()=>writeFileSync(path+'.json',JSON.stringify(report,null,2))
let browser,context,page,job,server
async function api(path,data){
  const response=await context.request.fetch(path,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  if(!response.ok()){report.http=response.status();throw Error('Staging API request failed.')}
  return response.json()
}
const action=(action,args={})=>api('/api/builds',{action,...args})
async function open(url){
  page=await context.newPage()
  page.setDefaultTimeout(25000)
  page.on('pageerror',()=>report.pageErrors++)
  await page.goto(url,{waitUntil:'domcontentloaded'})
}
const button=name=>page.getByRole('button',{name,exact:true})
const shot=label=>page.screenshot({path:path+'-'+label+'.png',timeout:9000})
async function poll(){
  for(let i=0;i<220;i++){
    job=(await action('status',{id:job.id})).build
    if(report.events.at(-1)?.seq!==job.seq){
      const {seq,phase,index,status,costMicros,repairs,unknown,calls,engine,milestones,design,error}=job
      report.events.push({elapsed:Date.now()-started,seq,phase,index,status,costMicros,repairs,unknown,calls})
      Object.assign(report,{costMicros,repairs,unknown,calls,engine,milestones,steps:design?.steps,error})
      output()
      console.log('Cloud',phase,index,status,calls,costMicros)
    }
    if(job.status==='complete')return
    assert.equal(job.status,'running')
    await new Promise(resolve=>setTimeout(resolve,2100))
  }
  throw Error('Build timeout')
}

// Replay the actual saved files in the local engines with independent assertions.
// Neither test expectations nor the replay scripts are part of the AI requests.
async function verify(versions){
  server=await createServer({configFile:false,optimizeDeps:{noDiscovery:true,include:[]},envDir:false,cacheDir:'.tmp/native-cloud-'+name+'-'+tag,
    logLevel:'error',server:{middlewareMode:true,hmr:false,ws:false,watch:null}})
  const [a,b]=versions.map(v=>v.config)
  if(name==='fps'){
    const {createWorld,tickWorld}=await server.ssrLoadModule('/src/game2d/rules.ts')
    const {solveMaze}=await server.ssrLoadModule('/src/game3d/maze.ts')
    assert.equal(a.scene3d.route,'maze')
    assert.deepEqual(a.scene3d.maze,{size:15,keys:2,enemies:0,ammo:48})
    assert.deepEqual(b.scene3d,{...a.scene3d,maze:{...a.scene3d.maze,enemies:3,behavior:'patrol'}})
    return [a,b].map(config=>{
      const s=createWorld(config)
      const {maze,seed}=config.scene3d
      for(const input of solveMaze(maze,seed))tickWorld(s,input)
      assert.equal(s.status,'won')
      assert(s.maze.doors.length===2&&s.maze.doors.every(d=>d.open))
      return {ticks:s.tick,score:s.score,hp:s.maze.hp,guards:s.maze.enemies.length}
    })
  }
  if(name==='runner'){
    const {checkCourse}=await server.ssrLoadModule('/src/game/validator.ts')
    const {createRun,step}=await server.ssrLoadModule('/src/game/engine.ts')
    assert.deepEqual(a,{player:'fox',scene:'rooftops',lighting:'sunset',jumpCount:1,speed:'normal',obstacles:'sparse',
      collectible:'coin',pointsPerItem:10,durationSeconds:45,seed:a.seed})
    assert.deepEqual(b,{...a,jumpCount:2,pointsPerItem:20})
    assert(versions.every(v=>v.art==null))
    return [a,b].map(config=>{
      const run=createRun(config,'test')
      step(run,{jump:true});step(run);step(run,{jump:true})
      assert.equal(run.jumps,config.jumpCount)
      const result=checkCourse(config)
      assert(result.ok&&result.score>0&&result.score%config.pointsPerItem===0)
      return {jumps:run.jumps,score:result.score,gaps:result.jumpTicks.length}
    })
  }
  const {createArena,stepArena,defaultArena,HZ}=await server.ssrLoadModule('/src/arena/index.ts')
  if(balancing){
    const spec=a.arena
    for(const [field,value] of Object.entries({teamSize:1,lanes:1,minutes:5,startingGold:450,waveSeconds:17}))
      assert.equal(spec[field],value,field)
    const {improved}=await server.ssrLoadModule('/server/director/autoBalance.ts')
    const sample=(job??JSON.parse(readFileSync(path+'.json','utf8'))).milestones[0].balance
    assert(sample.matches>=4&&sample.ticks>0)
    if(sample.status==='adjusted'){
      assert(sample.changes.length>0&&sample.matches===16)
      assert(improved(sample.before,sample.candidate)&&improved(sample.holdout.before,sample.holdout.candidate))
      for(const {setting,to} of sample.changes)assert.equal(spec.rules[setting],to)
    }else assert.deepEqual(sample.changes,[])
    const match=createArena(spec,481)
    match.advanced={}
    for(let i=0;i<spec.minutes*60*HZ&&match.winner===null;i++)stepArena(match)
    assert(match.winner===0||match.winner===1)
    return [{winner:match.winner,ticks:match.tick,kills:match.kills,balance:sample.status}]
  }
  const one=a.arena,two=b.arena
  assert.equal(a.title,'Bastionul Boreal')
  assert.equal(b.title,a.title)
  for(const [field,value] of Object.entries({teamSize:2,lanes:2,minutes:6,theme:'ice',weather:'snow',startingGold:400,waveSeconds:20}))
    assert.equal(one[field],value,field)
  assert.deepEqual([...one.heroes].sort(),[...defaultArena().heroes].sort())
  assert(!one.customHeroes?.length&&!one.customItems?.length)
  assert.equal(two.customItems.length,1)
  assert.deepEqual(two,{...one,startingGold:750,customItems:two.customItems})
  const item=two.customItems[0]
  assert.equal(item.name,'Cristal Polar')
  assert.equal(item.stat,'damage')
  assert.equal(item.amount,25)
  assert.equal(item.cost,900)
  assert.deepEqual(item.recipe,[])
  // Confirm the shop rejects a 750 gold purchase and applies the stat at full price.
  const shop=createArena(two,55,{0:two.heroes[0]}),buyer=shop.units[0]
  const buy={0:{buy:item.id}},damage=buyer.damage
  stepArena(shop,buy)
  assert(!buyer.items.length&&buyer.gold===750)
  buyer.gold=item.cost
  stepArena(shop,buy)
  assert(buyer.items[0]===item.id&&buyer.gold===0&&buyer.damage===damage+25)
  return [one,two].map(spec=>{
    const s=createArena(spec,55)
    s.advanced={}
    for(let i=0;i<spec.minutes*60*HZ&&s.winner===null;i++)stepArena(s)
    assert(s.winner===0||s.winner===1)
    return {winner:s.winner,ticks:s.tick,kills:s.kills}
  })
}

async function play(){
  await open('/studio/'+job.projectId+'#preview')
  await button('Play preview').click()
  let canvas
  if(name==='fps'){
    canvas=page.getByTestId('scene-play')
    await page.waitForFunction(()=>Number(document.querySelector('[data-testid=scene-play]')?.dataset.tick)>1)
    await page.keyboard.down('w')
    try{await page.waitForFunction(()=>Number(document.querySelector('[data-testid=maze-hud]')?.dataset.keys)>0)}
    finally{await page.keyboard.up('w')}
    report.interaction='Collected the first keycard'
  }else if(name==='runner'){
    canvas=page.getByTestId('game').locator('canvas').first()
    await page.waitForFunction(()=>Number(document.querySelector('[data-testid=game]')?.dataset.tick)>1)
    for(const count of [1,2]){
      await page.keyboard.press('ArrowUp')
      await page.waitForFunction(n=>Number(document.querySelector('[data-testid=game]')?.dataset.jumps)===n,count,{timeout:3500})
    }
    report.interaction='Double jump'
  }else{
    await page.getByTestId('arena-practice').click()
    canvas=page.getByTestId('arena-board')
    await canvas.click()
    report.interaction='Practice match'
  }
  report.playableMs=Date.now()-started
  report.frame=await inspectFrame(page,await canvas.screenshot({path:path+'-preview.png'}))
  assert(report.frame.nonFlat)
  if(name==='arena'&&!balancing){
    await page.getByTestId('arena-shop').click()
    await page.getByRole('searchbox',{name:'Find items'}).fill('Cristal Polar')
    await button('Buy Cristal Polar for 900 gold').waitFor()
    report.interaction+=' and item shop'
  }
  await shot('play')
  assert.equal(report.pageErrors,0)
}

if(flag==='--replay-local'){
  try{
    const trials=await verify(JSON.parse(readFileSync(path+'-versions.json','utf8')))
    assert.deepEqual(trials,JSON.parse(readFileSync(path+'.json','utf8')).trials)
    console.log(name,'local replay matched',JSON.stringify(trials))
  }finally{await server?.close()}
}else try{
  const login=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  context=await browser.newContext({baseURL:origin,httpCredentials:{...login,origin,send:'always'},serviceWorkers:'block',viewport:{width:1440,height:990}})
  await context.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
  report.stage='signup'
  await api('/api/signup',user);report.created=true
  assert.equal((await api('/api/session')).username,user.username)
  report.stage='studio'
  await open('/studio')
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompt)
  await button('Review build').click()
  const engine=page.getByLabel('Build engine',{exact:true})
  await engine.waitFor()
  await shot('review')
  report.detected=await engine.inputValue()
  assert.equal(report.detected,name)
  assert.equal(await page.locator('#cloud-prompt').inputValue(),prompt)
  report.stage='start'
  const [response]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/builds'&&r.request().method()==='POST'&&r.request().postDataJSON()?.action==='start'),
    button('Start cloud build').click(),
  ])
  assert(response.ok())
  job=(await response.json()).build
  assert(job?.id)
  await page.close()
  report.stage='background'
  await poll()
  assert.equal(job.engine,name)
  assert.equal(job.mode,'autonomous')
  assert.equal(job.index,count)
  assert.equal(job.design.steps.length,count)
  assert.equal(job.milestones.length,count)
  assert(job.costMicros>0&&job.unknown===0)
  for(const m of job.milestones){
    assert(m.ticks>0&&m.runs>0&&m.frames>=2)
    assert(m.evidence.some(e=>e.role==='qa'&&e.passed))
    assert.equal(m.browser.renderer,name==='runner'?'canvas2d':'webgl2')
    assert(m.browser.input&&m.browser.width>=240&&m.browser.height>=135)
    assert.equal(m.browser.ticks.length,m.frames)
    assert(m.browser.ticks.every((t,i,a)=>Number.isSafeInteger(t)&&(!i||t>a[i-1])))
    if(name!=='arena')assert(m.won)
    else assert(m.balance?.ticks>0&&m.balance?.matches>=2)
  }
  report.stage='versions'
  const {game}=await api('/api/games/'+job.projectId)
  const versions=verifiedSteps(job,game,await api('/api/games/'+job.projectId+'/history'))
  report.verifiedSteps=versions.map(v=>v.version)
  writeFileSync(path+'-versions.json',JSON.stringify(versions.map(({version,title,config,art})=>({version,title,config,art})),null,2))
  const {quality,memory}=await action('history',{projectId:game.id,version:game.version})
  report.quality=quality
  assert(memory?.verified.length&&quality.completed===1&&quality.checkpoints===count&&quality.costMicros===job.costMicros)
  report.stage='replay'
  report.trials=await verify(versions)
  report.stage='play'
  await play()
  assert.equal((await action('status',{id:job.id})).build.calls,job.calls)
  report.stage='done'
  report.ok=true
}catch(error){
  report.failure=error.name
  report.where=error.stack?.split('\n').find(line=>line.includes('native-cloud-eval.mjs'))?.trim()
  if(context&&report.created)try{
    if(!page||page.isClosed()){
      await open(job?.projectId?'/studio/'+job.projectId+'#preview':'/studio')
      if(job?.projectId)await button('Play preview').waitFor({timeout:7000})
      else await button('Build modes').click({timeout:7000})
    }
    await shot('error')
  }catch{await shot('error').catch(()=>{})}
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
  await server?.close()
  report.elapsed=Date.now()-started
  output()
  console.log(JSON.stringify({...report,events:undefined,steps:undefined,milestones:undefined}))
}
