// Both workers in Miniflare by default. With --staging use one private
// disposable creator, at most two explicit requests (one for FPS), no public release.
import assert from 'node:assert/strict'
import {chooseQuickBuild,chooseGameType} from './studio-controls.mjs'
import {createHash,randomUUID} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {Miniflare,Response,convertV4MiniflareOptions} from 'miniflare'
import {buildSync} from 'esbuild'

const live=process.argv.includes('--staging')
const patrol=process.argv.includes('--patrol')
const maze=patrol||process.argv.includes('--maze')
const sampleOnly=process.argv.includes('--sample')
assert(!(patrol&&sampleOnly),'Patrol tests require one edit. Use --maze --sample to skip generation.')
const creator={username:'scene_'+randomUUID().slice(0,8),password:randomUUID()}
const login=live?JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8')):{username:'local',password:randomUUID()}
let local,origin='https://staging.jotcade.com',page,browser,ctx,registered=false,phase='start'
let calls=0,providers=0,cost=0,errors=0,patrolId
const prompts=patrol?[
  'Adaugă inamici care patrulează, mă detectează și mă urmăresc prin labirint. Păstrează harta și numărul de gardieni.',
]:maze?[
  'Creează un FPS 3D numit Iron Bunker Maze. Labirint 17x17 cu pereți metalici, 3 uși încuiate, 3 cartele, 4 gardieni, 48 de gloanțe și o ieșire.',
  'Schimbă labirintul la 19x19, cu 2 cartele, 2 uși și 6 gardieni. Păstrează titlul.',
]:[
  'Creează un platformer fantasy original numit Lantern Rescue. Vreau 3 niveluri, cer cu lună, erou cavaler, castel, cameră la persoana a treia, double jump și boss la final.',
  'Păstrează nivelurile și gameplay-ul. Schimbă camera la persoana întâi, cerul la apus și redesenează monedele ca niște cristale albastre.',
]
async function fake(req){
  assert.equal(req.url,'https://api.openai.com/v1/responses')
  assert.equal(req.headers.get('authorization'),'Bearer fixture')
  assert(!req.headers.has('cookie'))
  const body=await req.json()
  assert.equal(body.store,false)
  if(maze){
    assert.equal(body.text.format.name,'jotcade_maze_v2')
    const data=JSON.parse(body.input)
    assert.equal(data.request,prompts[providers])
    assert(!body.input.includes(creator.username))
    if(patrol)assert.equal(data.current.seed,2317)
    const edit=providers++===1
    const answer={result:'maze',title:'Iron Bunker Maze',seed:2317,size:edit?19:17,keys:edit?2:3,enemies:edit?6:4,ammo:48,
      behavior:patrol?'patrol':'stationary'}
    return Response.json({status:'completed',usage:{input_tokens:950,output_tokens:62},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}]})
  }
  assert.equal(body.text.format.name,'jotcade_3d_v1')
  const data=JSON.parse(body.input)
  assert.equal(data.request,prompts[providers])
  assert(!body.input.includes(creator.username))
  const edit=providers++===1
  if(edit)assert.equal(data.current.scene.camera,'third')
  const answer={
    result:'adventure',title:'Lantern Rescue',description:'Recover the lantern above the clouds.',
    ...(edit?{coinArt:{palette:['#1437BA','#19ABFC','#CCFFFF'],
      rows:['.....11.....','....1331....','...132221...','..13222221..','.1332222221.','132332222221',
        '122232222221','.1223222221.','..12232221..','...122221...','....1221....','.....11.....']}}:{}),
    scene:{style:'fantasy',camera:edit?'first':'third',route:'winding',sky:edit?'sunset':'moonlight',
      seed:2317,hero:'knight',landmark:'castle',surface:'grass',heroColor:'#FF9B3F'},
    count:3,lives:5,audio:'both',shop:false,quests:true,npcChat:true,
    changes:edit?[]:[{stage:0,name:null,theme:'keep',seconds:null,required:null,width:null,mirror:false,
      enemies:null,moving:null,boss:true,doubleJump:true,dash:null,weapon:'keep',powerups:'keep'}],
  }
  return Response.json({status:'completed',usage:{input_tokens:1400,output_tokens:310},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answer)}]}]})
}

async function boot(){
  const common={modules:true,compatibilityDate:'2026-03-01'}
  const options=workers=>convertV4MiniflareOptions({host:'127.0.0.1',port:0,https:true,cf:false,workers})
  local=new Miniflare(options([{...common,name:'site',script:'export default {fetch(){return Response.error()}}'}]))
  origin=(await local.ready).origin
  assert.match(origin,/^https:\/\/127\.0\.0\.1:\d+$/)
  await local.setOptions(options([{
    ...common,name:'site',compatibilityFlags:['nodejs_compat'],
    script:readFileSync('.tmp/worker/site.js','utf8').replaceAll('https://staging.jotcade.com',origin),
    bindings:{STAGING_TEST_MODE:'open',STAGING_LOGIN:JSON.stringify({
      digest:createHash('sha256').update(login.username+':'+login.password).digest('hex'),expiresAt:Date.now()+300000,
    })},
    assets:{directory:'dist-staging',binding:'ASSETS',run_worker_first:true,
      routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true},assetConfig:{html_handling:'none'}},
    durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'scene'}},
    serviceBindings:{GENERATOR:'ai'},outboundService:()=>{errors++;return new Response(null,{status:403})},
  },{
    ...common,name:'ai',compatibilityFlags:['nodejs_compat'], scriptPath:'.tmp/worker-ai/ai.js',bindings:{STAGING_TEST_MODE:'open',OPENAI_API_KEY:'fixture'},
    durableObjects:{PREVIEW_QUOTA:{className:'StagingQuota',useSQLite:true,unsafeUniqueKey:'scene-quota'}},outboundService:fake,
  }]))
  await local.ready
}
const api=async(path,data,context=ctx)=>{
  const res=await context.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),200,path+' '+res.status())
  return res.json()
}
const btn=(name,p=page)=>p.getByRole('button',{name,exact:true})
const snap=async(name,p=page)=>{
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflows')
  await p.screenshot({path:'.tmp/3d-'+(live?'live-':'')+name+'.png'})
}
const running=async p=>{
  const canvas=p.locator('canvas[data-testid="scene-play"][data-renderer="three"][data-draw-calls]')
  await canvas.waitFor({state:'visible'})
  const info=await canvas.evaluate(c=>({calls:Number(c.dataset.drawCalls),triangles:Number(c.dataset.triangles),camera:c.dataset.camera}))
  assert(info.calls>0 && info.calls<500)
  assert(info.triangles>0 && info.triangles<600000)
  console.log('Rendered',info)
  return canvas
}
async function verifyProgress(path,game,release,slug){
  const entry=buildSync({stdin:{resolveDir:process.cwd(),contents:[
    "export { stageMoves } from './src/game2d/stage-playtest'",
    "export { encodeWorldInput } from './src/game2d/resume'",
  ].join('\n')},format:'esm',bundle:true,write:false})
  const {stageMoves,encodeWorldInput}=await import('data:text/javascript;base64,'+Buffer.from(entry.outputFiles[0].contents).toString('base64'))
  const endpoint='/api/player/progress/'+slug
  const {player,release:identity}=await api(endpoint)
  assert.equal(identity.compatibility,release.compatibility)
  const {config,title,description,prompt}=game
  const tape=Array.from(stageMoves(config.stages[0],config.scene3d)).slice(0,250).map(encodeWorldInput).join('')
  assert.equal(tape.length,250)
  const checkpoint={schema:2,config:release.compatibility,tick:tape.length,tape}
  const {save}=await api(endpoint,{playerId:player.id,gameId:identity.gameId,compatibility:release.compatibility,
    round:randomUUID(),revision:0,checkpoint})
  assert.equal(save.status,'paused')
  const republish=async(version,scene3d)=>{
    await api(path,{version,draft:{title,description,prompt,config:{...config,scene3d}}})
    return (await api(path+'/publish',{version:version+1,visibility:'unlisted',expectedRelease:version})).game.live
  }
  const cosmetic=await republish(1,{...config.scene3d,heroColor:'#0011FF',camera:'first'})
  assert.equal(cosmetic.compatibility,release.compatibility)
  assert.deepEqual((await api(endpoint)).save.checkpoint,checkpoint)
  const mechanics=await republish(2,{...config.scene3d,route:'straight'})
  assert.notEqual(mechanics.compatibility,release.compatibility)
  assert(!(await api(endpoint)).save)
  await republish(3,config.scene3d)
  assert.deepEqual((await api(endpoint)).save.checkpoint,checkpoint)
  console.log('Cloud progress survived cosmetic release, isolated route change and restoration.')
}
async function generate(edit=false){
  const prompt=prompts[edit&&!patrol?1:0]
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(prompt)
  await chooseQuickBuild(page)
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST',{timeout:88000}),
    btn(edit?'Generate changes':'Generate game').click(),
  ])
  const data=await res.json()
  cost+=data.receipt?.costMicros??0
  console.log('Build',res.status(),data.code??'ok',data.config?.scene3d?.maze??data.config?.stages?.length,data.config?.scene3d?.camera,data.config?.scene3d?.sky)
  assert.equal(res.status(),200)
  if(maze){
    const scene=data.config.scene3d
    assert.equal(scene.route,'maze')
    assert.equal(scene.camera,'first')
    assert.equal(data.config.title,'Iron Bunker Maze')
    if(patrol)assert.deepEqual(scene.maze,{size:17,keys:3,enemies:4,ammo:48,behavior:'patrol'})
    else assert.deepEqual(scene.maze,{size:edit?19:17,keys:edit?2:3,enemies:edit?6:4,ammo:48})
    assert(!data.config.stages)
    return data.config
  }
  assert.equal(data.config?.scene3d?.camera,edit?'first':'third')
  assert.equal(data.config.scene3d.sky,edit?'sunset':'moonlight')
  if(edit)assert.equal(data.config.coinArt?.rows.length,12)
  assert.equal(data.config.stages.length,3)
  assert.equal(data.config.stages.at(-1).boss,true)
  assert(data.config.stages.every(s=>s.doubleJump))
  return data.config
}

async function movingGuard(p){
  const hud=p.getByTestId('maze-hud')
  await p.waitForFunction(()=>!!document.querySelector('.maze-hud')?.dataset.patrol)
  const first=await hud.getAttribute('data-patrol')
  assert.equal(first.split(',').filter(v=>Number.isFinite(Number(v))).length,2)
  await p.waitForFunction(start=>{
    const data=document.querySelector('.maze-hud')?.dataset
    return data?.alert==='patrol' && data.patrol && data.patrol!==start
  },first)
}

async function editPatrol(path,original){
  phase='edit only the disposable Iron Bunker Maze through Studio chat'
  assert.equal((await api('/api/session')).username,creator.username)
  assert.equal(original.version,1)
  assert.equal(original.title,'Iron Bunker Maze')
  assert.equal(original.config.scene3d.maze.behavior,undefined)
  assert.equal(path,'/api/games/'+original.id)
  patrolId=original.id
  const draft=await generate(true)
  assert.equal(calls,1)
  if(!live)assert.equal(providers,1)
  assert.deepEqual(draft.scene3d,{...original.config.scene3d,maze:{...original.config.scene3d.maze,behavior:'patrol'}})
  const unchanged=(await api(path)).game
  assert.equal(unchanged.version,1)
  assert.deepEqual(unchanged.config,original.config)
  phase='play moving guards before applying'
  await btn('Apply changes').waitFor()
  await btn('Play preview').click()
  await running(page)
  await movingGuard(page)
  await snap('patrol-preview')
  await btn('Stop preview').click()
  phase='save the patrol as a new private version'
  await btn('Apply changes').click()
  await btn('Apply changes').waitFor({state:'hidden'})
  const saved=(await api(path)).game
  assert.equal(saved.version,2)
  assert.equal(saved.live,null)
  assert.deepEqual(saved.config,draft)
  await page.reload()
  return saved
}

async function verifyMaze(opts,report){
  phase='open Iron Bunker Maze'
  await page.goto('/studio')
  await page.getByRole('button',{name:/Try Iron Bunker Maze/}).click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const path='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  const {game:original}=await api(path)
  assert.equal(original.config.scene3d.route,'maze')
  assert.equal(original.live,null)
  const game=patrol?await editPatrol(path,original):original
  await btn('Play preview').click()
  const canvas=await running(page)
  const hud=page.getByTestId('maze-hud')
  const until=(p,fn)=>p.waitForFunction(fn)
  await until(page,()=>document.querySelector('.maze-hud')?.dataset.ammo==='12')
  if(patrol)await movingGuard(page)
  await snap(patrol?'patrol-saved':'bunker')
  phase='shoot, reload, turn and collect the first key'
  await page.keyboard.press('f')
  await until(page,()=>Number(document.querySelector('.maze-hud').dataset.ammo)<12)
  await page.keyboard.press('r')
  await until(page,()=>document.querySelector('.maze-hud').dataset.ammo==='12')
  await page.keyboard.down('w')
  await until(page,()=>document.querySelector('.maze-hud').dataset.keys==='1')
  await page.keyboard.up('w')
  await page.keyboard.down('ArrowRight')
  await until(page,()=>Math.abs(Number(document.querySelector('.maze-hud').dataset.yaw))>.04)
  await page.keyboard.up('ArrowRight')
  assert(Number(await hud.getAttribute('data-z'))<15)
  await page.keyboard.press('p')
  await btn('Resume').click()
  await canvas.click()
  await until(page,()=>Number(document.querySelector('.maze-hud').dataset.ammo)<12)
  if(await page.evaluate(()=>!!document.pointerLockElement)){
    await page.evaluate(()=>document.exitPointerLock())
    await btn('Resume').waitFor()
  }
  await btn('Stop preview').click()
  if(!live){
    phase='public guest mobile FPS and local save'
    const release=(await api(path+'/publish',{version:game.version,visibility:'unlisted',expectedRelease:null})).game.live
    const phone=await browser.newContext({...opts,viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const guest=await phone.newPage()
    guest.on('pageerror',report)
    const published=(await api('/api'+release.path,undefined,phone)).game
    assert(!published.prompt)
    await guest.goto(release.path)
    await btn('Play now',guest).tap()
    const screen=await running(guest)
    await guest.getByTestId('maze-hud').waitFor()
    if(patrol)await movingGuard(guest)
    await btn('Fire',guest).tap()
    await until(guest,()=>Number(document.querySelector('.maze-hud').dataset.ammo)<12)
    await snap(patrol?'patrol-phone':'maze-phone',guest)
    const bounds=await screen.boundingBox()
    const cdp=await phone.newCDPSession(guest)
    for(const [type,offset] of [['touchStart',0],['touchMove',50],['touchEnd',50]]){
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:
        [{x:bounds.x+bounds.width/2+offset,y:bounds.y+bounds.height/2}]})
    }
    await until(guest,()=>Math.abs(Number(document.querySelector('.maze-hud').dataset.yaw))>.1)
    await btn('Pause',guest).tap()
    try{
      await btn('Save & exit',guest).tap({timeout:12000})
    }catch(error){
      await guest.screenshot({path:'.tmp/3d-mobile-pause-failed.png'}).catch(()=>{})
      throw error
    }
    await guest.reload()
    await btn('Continue game',guest).tap()
    await btn('Resume',guest).tap()
    await until(guest,()=>Math.abs(Number(document.querySelector('.maze-hud')?.dataset.yaw))>.1)
    if(patrol)await movingGuard(guest)
    await guest.setViewportSize({width:844,height:390})
    await btn('Resume',guest).tap()
    await guest.getByTestId('maze-hud').waitFor()
    await snap(patrol?'patrol-landscape':'maze-landscape',guest)
    await phone.close()
    phase='cloud replay end to end'
    const entry=buildSync({stdin:{resolveDir:process.cwd(),contents:[
      "export { solveMaze,createMaze,stepMaze } from './src/game3d/maze'",
      "export { encodeMazeInput } from './src/game2d/resume'",
    ].join('\n')},format:'esm',bundle:true,write:false})
    const {solveMaze,createMaze,stepMaze,encodeMazeInput}=await import('data:text/javascript;base64,'+Buffer.from(entry.outputFiles[0].contents).toString('base64'))
    const endpoint='/api/player/progress/'+published.slug
    const {player,release:identity}=await api(endpoint)
    const cfg=game.config.scene3d,inputs=solveMaze(cfg.maze,cfg.seed),round=randomUUID()
    const tape=inputs.map(encodeMazeInput).join('')
    const saveAt=async(revision,tick,id=round)=>{
      const checkpoint={schema:2,config:release.compatibility,tick,tape:tape.slice(0,tick*3)}
      const {save}=await api(endpoint,{playerId:player.id,gameId:identity.gameId,compatibility:release.compatibility,round:id,revision,checkpoint})
      assert.deepEqual(save.checkpoint,checkpoint)
      return save
    }
    assert.equal((await saveAt(0,50)).status,'paused')
    const won=await saveAt(1,inputs.length)
    assert.equal(won.status,'won')
    console.log('Verified unlisted guest FPS on mobile and cloud victory at tick',inputs.length)
    if(patrol){
      // Find the first real sighting on the winning input tape. Let the server
      // verify it, then the browser must restore that same encounter via Continue.
      phase='restore a verified pursuit from cloud progress'
      const state=createMaze(cfg.maze,cfg.seed)
      const first=inputs.findIndex(move=>{
        stepMaze(state,move)
        return state.enemies.some(g=>g.hp>0 && g.mode==='chase')
      })
      assert(first>0 && first<inputs.length-1,'Patrol solution never triggered pursuit')
      assert.equal((await saveAt(won.revision,first+1,randomUUID())).status,'paused')
      await page.goto(release.path)
      await btn('Continue game').click()
      await btn('Resume').click()
      await page.waitForFunction(()=>{
        const data=document.querySelector('.maze-hud')?.dataset
        return data?.alert==='chase' && Number(data.pursuers)>0
      })
      await snap('patrol-chase')
      console.log('Restored a real chase at tick',first+1)
    }
  }
  if(patrol||sampleOnly)return
  phase='generate a maze from a Romanian prompt'
  await page.goto('/studio')
  await chooseGameType(page,'3D Game')
  await btn('Bunker FPS prompt').click()
  assert.match(await page.getByRole('textbox',{name:'Message Jotcade AI'}).inputValue(),/Iron Bunker Maze/)
  await generate()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const generated='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  assert.equal((await api(generated)).game.config.scene3d.route,'maze')
  if(!live){
    phase='edit the maze and version the settings'
    await generate(true)
    await btn('Apply changes').click()
    await btn('Apply changes').waitFor({state:'hidden'})
    assert.equal((await api(generated)).game.version,2)
    assert.equal(providers,2)
  }
  await page.reload()
  await btn('Play preview').click()
  await running(page)
  await hud.waitFor()
  await snap('maze-prompt')
  assert.equal(calls,live?1:2)
}
async function verify(){
  if(!live)await boot()
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const {chromium}=await import('playwright')
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  const opts={baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block'}
  ctx=await browser.newContext({...opts,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960}})
  ctx.setDefaultTimeout(27000)
  phase='sign up'
  await api('/api/signup',creator)
  registered=true
  page=await ctx.newPage()
  const report=err=>{errors++;console.log('Page error',err.name,!live?err.message:'')}
  page.on('pageerror',report)
  await page.route('**/api/preview',route=>{
    const req=route.request()
    if(req.method()==='GET')return route.continue()
    const data=req.postDataJSON()
    const target=patrol?patrolId && data.projectId===patrolId && data.chat?.thread===patrolId && data.version===1
      : calls===0?data.dimension==='3d':data.version===1
    if(!sampleOnly && req.url()===origin+'/api/preview' && req.method()==='POST' &&
        calls<(patrol||live&&maze?1:2) && prompts[calls]===data.prompt && data.chat?.action==='build' && target){
      calls++
      return route.continue()
    }
    errors++
    return route.abort()
  })
  if(maze)return verifyMaze(opts,report)
  phase='free example'
  await page.goto('/studio')
  await page.getByRole('button',{name:/Try Giovanni 3D/}).click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const path='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  const {game}=await api(path)
  assert.equal(game.config.stages.length,15)
  assert.equal(game.config.stages.filter(s=>s.boss).length,3)
  assert.equal(game.version,1)
  assert(!game.live)
  assert.equal(calls,0)
  phase='interactive WebGL preview'
  await btn('Play preview').click()
  const canvas=await running(page)
  await snap('desktop')
  await page.locator('button[data-testid="scene-camera"]').click()
  await page.locator('[data-testid="scene-play"][data-camera="first"]').waitFor()
  await snap('first')
  await page.keyboard.press('c')
  await page.locator('[data-testid="scene-play"][data-camera="third"]').waitFor()
  const x=await canvas.getAttribute('data-camera-x')
  await page.keyboard.down('w')
  await page.waitForFunction(start=>document.querySelector('[data-testid="scene-play"]')?.dataset.cameraX!==start,x)
  await page.keyboard.up('w')
  await page.getByTestId('talk-guide').click()
  await page.getByTestId('story-paths').locator('summary').click()
  await page.getByTestId('story-rescue').click()
  await page.getByTestId('quest-status').filter({hasText:/In progress|Ready to claim/}).waitFor()
  await page.getByTestId('quest-close').click()
  await btn('Stop preview').click()
  if(!live){
    phase='unlisted guest play on phone'
    const release=(await api(path+'/publish',{version:1,visibility:'unlisted',expectedRelease:null})).game.live
    const phone=await browser.newContext({...opts,viewport:{width:390,height:844},hasTouch:true,isMobile:true})
    const guest=await phone.newPage()
    guest.on('pageerror',report)
    const published=(await api('/api'+release.path,undefined,phone)).game
    assert.deepEqual(published.config,game.config)
    assert(!published.prompt)
    await guest.goto(release.path)
    await btn('Play now',guest).tap()
    await running(guest)
    await guest.getByTestId('scene-controls').waitFor()
    await snap('phone',guest)
    await phone.close()
    phase='cloud save and release compatibility'
    await verifyProgress(path,game,release,published.slug)
  }
  if(sampleOnly)return
  phase='generate from Romanian in 3D mode'
  await page.goto('/studio')
  await chooseGameType(page,'3D Game')
  const initial=await generate()
  phase='save and edit a 3D game'
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const editedPath='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  assert.notEqual(path,editedPath)
  const edited=await generate(true)
  assert.deepEqual(edited.stages,initial.stages)
  assert.equal((await api(editedPath)).game.version,1)
  await btn('Apply changes').click()
  await btn('Apply changes').waitFor({state:'hidden'})
  const saved=(await api(editedPath)).game
  assert.equal(saved.version,2)
  assert.deepEqual(saved.config,edited)
  assert(!saved.live)
  await page.reload()
  await btn('Play preview').click()
  await running(page)
  await page.locator('[data-testid="scene-play"][data-camera="first"]').waitFor()
  await snap('generated')
  assert.equal(calls,2)
  if(!live)assert.equal(providers,2)
}
try{
  await verify()
  assert.equal(errors,0)
  console.log(patrol?'Passed patrol chat edit, preview, movement and versioning.':maze?'Passed maze FPS, example, controls.':'Passed 3D Studio, example, controls, dialogue.',live?'Staging.':'Local guest release.',calls,'builds.')
}catch(error){
  process.exitCode=1
  console.error('Failure during',phase,error.name,error.stack?.match(/studio-3d.mjs:(\d+)/)?.[1],!live?error.message:'')
  if(page)await page.screenshot({path:'.tmp/3d-failed.png'}).catch(()=>{})
}finally{
  console.log('Generation receipts, micro USD',cost)
  try{
    if(registered){
      await api('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed.')
    }
  }finally{await browser?.close();await local?.dispose()}
}
