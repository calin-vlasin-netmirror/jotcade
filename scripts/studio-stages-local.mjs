// Exercise the real Studio, public player, simulation worker and both SQLite
// services. Only the discussion reply and the mobile controller are fixtures.
import assert from 'node:assert/strict'
import { createHash,randomUUID } from 'node:crypto'
import { existsSync,readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { Miniflare,Response,convertV4MiniflareOptions } from 'miniflare'
import { monitorOutput,sound } from './audio-meter.mjs'
import { checkActions,checkKit,equipPrompt,guarded,equipped,shopPrompt,questPrompt } from './ability-checks.mjs'

const quests=process.argv.includes('--quests')
const shop=quests || process.argv.includes('--shop')
const abilities=shop || process.argv.includes('--abilities')
const encounters=abilities || process.argv.includes('--encounters')
const worlds=encounters || process.argv.includes('--worlds')
const count=worlds?15:5
const later=worlds?12:4
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export { expandPlatformer } from './server/platformer'
  export { stagedGame } from './server/campaign'
  export { createWorld,tickWorld } from './src/game2d/rules'
  export { stageMoves } from './src/game2d/stage-playtest'
  export { WORLD_INPUTS } from './src/game2d/resume'
`},format:'esm',bundle:true,write:false})
const {expandPlatformer,stagedGame,createWorld,tickWorld,stageMoves,WORLD_INPUTS}=await import(
  'data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const initial={...expandPlatformer({
  kind:'platformer',title:"Giovanni's Moonlit Rescue",heroName:'Giovanni',
  theme:'garden',route:'terraces',seconds:60,heroColor:'orange',key:'none',
  goal:'rescue',lives:3,pickup:'coin',hazard:'spikes',
}),style:'smooth',audio:'both'}
const template=encounters?stagedGame(initial,15):initial
const original=quests?{...equipped(guarded(template)),shop:true}:shop?equipped(guarded(template)):abilities?guarded(template):template
const prompt=quests?questPrompt:shop?shopPrompt:abilities?equipPrompt:encounters?'Adaugă la Giovanni inamici care se mișcă, platforme mobile și câte un boss la finalul fiecărei lumi.':
  worlds?'Fă-mi la Giovanni 15 niveluri, 3 lumi și hărți mari cu scrolling, cu dificultate progresivă':
  'Fă-mi la Giovanni 5 stagii diferite cu dificultate progresivă'
const reply=quests?'Propun câte un ghid în fiecare lume, cu misiuni opționale și recompense în puncte și monede.':
  shop?'Propun un magazin cu upgrade-uri cumpărate cu monedele din joc și un inventar.':
  abilities?'Propun un scut, un magnet, un blaster, salt dublu și dash.':
  encounters?'Propun inamici care patrulează, platforme mobile și un boss la sfârșitul fiecărei lumi.':
  worlds?'Propun trei lumi, fiecare cu cinci niveluri și hărți mari cu scrolling.':
  'Propun cinci trasee diferite, cu platforme tot mai înguste și obstacole suplimentare.'
let calls=0,blocked=0,errors=0
async function provider(req){
  assert.equal(++calls,1,'A campaign edit must not send a second model request.')
  assert.equal(req.url,'https://api.openai.com/v1/responses')
  assert.equal(req.method,'POST')
  assert.equal(req.headers.get('authorization'),'Bearer local-stages-fixture')
  assert(!req.headers.has('cookie'))
  const body=await req.json()
  assert.equal(body.text.format.name,'jotcade_discuss_v1')
  assert.equal(body.store,false)
  const input=JSON.parse(body.input)
  assert.equal(input.request,prompt)
  assert.equal(input.current.title,original.title)
  return Response.json({
    status:'completed',usage:{input_tokens:1000,output_tokens:60},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({reply})}]}],
  })
}

// Trim padding at each actual transition. A single batch of inputs can
// contain the end of one stage and the start of another.
function solve(config){
  const world=createWorld(config),moves=[],ends=[]
  for(const [i,stage] of config.stages.entries()){
    assert.equal(world.stage,i+1)
    const score=world.score
    for(const mask of stageMoves(stage)){
      tickWorld(world,mask)
      moves.push(mask)
      if(world.status!=='running' || world.stage!==i+1)break
    }
    assert(world.score>score)
    assert.equal(world.status,i===count-1?'won':'running')
    ends.push(world.tick)
  }
  assert.equal(moves.length,world.tick)
  return {moves,ends,score:world.score,tape:moves.map(mask=>WORLD_INPUTS[mask]).join('')}
}

// Playwright cannot tap two directions at exact 30 Hz tick boundaries. Supply
// only the six input bits for each tick, keeping all requested batch lengths,
// clocks, workers, simulation results, rendering and storage unmodified.
function attachController(moves){
  const send=Worker.prototype.postMessage
  const indices=new WeakMap()
  Worker.prototype.postMessage=function(data,...rest){
    if(data?.spec?.stages && typeof data.tape==='string'){
      indices.set(this,data.tape.replace(/[!~.*@+]/g,'').length)
      let tape=data.tape
      this.addEventListener('message',({data})=>{
        if(data){tape+=data.inputs;window.lastSnapshot={frame:data.frame,tape}}
      })
    }else if(indices.has(this) && Array.isArray(data) && data[0]<64){
      const start=indices.get(this)
      data=data.map((_,i)=>moves[start+i]??0)
      indices.set(this,start+data.length)
    }
    return send.call(this,data,...rest)
  }
}

const login={username:'local',password:randomUUID()}
const common={modules:true,compatibilityDate:'2026-03-01'}
const options=workers=>convertV4MiniflareOptions({host:'127.0.0.1',port:0,https:true,cf:false,workers})
const local=new Miniflare(options([{...common,name:'site',script:'export default {fetch(){return Response.error()}}'}]))
const button=(page,name)=>page.getByRole('button',{name,exact:true})
async function capture(page,name){
  await page.evaluate(()=>document.fonts.ready)
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await page.screenshot({path:'.tmp/'+(quests?'quests-':shop?'shop-':abilities?'abilities-':encounters?'encounters-':worlds?'worlds-':'stages-')+name+'.png'})
}
let browser,phase='boot local Workers'
try{
  const {origin}=await local.ready
  assert.match(origin,/^https:\/\/127\.0\.0\.1:\d+$/)
  await local.setOptions(options([
    {
      ...common,name:'site',compatibilityFlags:['nodejs_compat'],
      script:readFileSync('.tmp/worker/site.js','utf8').replaceAll('https://staging.jotcade.com',origin),
      bindings:{STAGING_TEST_MODE:'open',STAGING_LOGIN:JSON.stringify({
        digest:createHash('sha256').update(login.username+':'+login.password).digest('hex'),expiresAt:Date.now()+300000,
      })},
      assets:{
        directory:'dist-staging',binding:'ASSETS',run_worker_first:true,
        routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true},assetConfig:{html_handling:'none'},
      },
      durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'stages'}},
      serviceBindings:{GENERATOR:'ai'},
      outboundService:()=>{blocked++;return new Response(null,{status:403})},
    },
    {
      ...common,name:'ai',compatibilityFlags:['nodejs_compat'], scriptPath:'.tmp/worker-ai/ai.js',
      bindings:{STAGING_TEST_MODE:'open',OPENAI_API_KEY:'local-stages-fixture'},
      durableObjects:{PREVIEW_QUOTA:{className:'StagingQuota',useSQLite:true,unsafeUniqueKey:'stages-q'}},
      outboundService:provider,
    },
  ]))
  assert.equal((await local.ready).origin,origin)
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')){
    process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  }
  const {chromium}=await import('playwright')
  browser=await chromium.launch({args:['--autoplay-policy=document-user-activation-required']})
  async function setup(moves){
    const context=await browser.newContext({
      baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',
      ...(moves||worlds?{viewport:{width:360,height:740},isMobile:true,hasTouch:true}:
        {viewport:{width:1440,height:960}}),
      ...(!moves?{httpCredentials:{...login,origin,send:'always'}}:{}),
    })
    context.setDefaultTimeout(18000)
    context.on('weberror',()=>errors++)
    await context.addInitScript(monitorOutput)
    if(moves)await context.addInitScript(attachController,moves)
    await context.route('**/*',route=>{
      if(new URL(route.request().url()).origin===origin)return route.continue()
      blocked++
      return route.abort()
    })
    return context.newPage()
  }
  const page=await setup()
  const api=async(path,data,client=page)=>{
    const res=await client.request.fetch(path,{...(data?{method:'POST',headers:{Origin:origin},data}:{}),maxRedirects:0})
    assert.equal(res.status(),200,path)
    return res.json()
  }
  phase='prepare the original one-level release'
  await api('/api/signup',{username:'stagecreator',password:randomUUID()})
  const draft={config:original,title:original.title,description:original.description,prompt:'An original garden rescue'}
  const {game}=await api('/api/games',{draft})
  const path='/api/games/'+game.id
  const read=async()=>(await api(path)).game
  const publish=async(version,expectedRelease)=>(await api(path+'/publish',{version,visibility:'unlisted',expectedRelease})).game.live
  const first=await publish(1,null)
  assert.equal((await page.goto('/studio/'+game.id)).status(),200)

  phase='discuss '+count+' stages in Romanian, then generate from history'
  const composer=page.getByRole('textbox',{name:'Message Jotcade AI',exact:true})
  await composer.fill(prompt)
  await button(page,'Send').click()
  await page.getByText(reply,{exact:true}).waitFor()
  assert.equal(await composer.inputValue(),'')
  const [result]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST'),
    button(page,'Generate changes').click(),
  ])
  assert.equal(result.status(),200)
  const proposal=await result.json()
  assert.equal(proposal.local,true)
  assert.equal(proposal.receipt?.costMicros??0,0)
  assert.equal(calls,1)
  const {config}=proposal
  assert.equal(config.stages.length,count)
  assert.equal(new Set(config.stages.map(s=>JSON.stringify(s.platforms))).size,count)
  assert.equal(config.style,original.style)
  assert.equal(config.audio,original.audio)
  if(abilities)checkKit(config,original)
  if(shop)assert.equal(config.shop,true)
  if(quests)assert.equal(config.quests,true)
  if(encounters){
    assert.deepEqual(config.stages.map(s=>s.platforms),original.stages.map(s=>s.platforms))
    assert(config.stages.every(s=>s.moving && s.enemies))
    assert.deepEqual(config.stages.flatMap((s,i)=>s.boss?[i+1]:[]),[5,10,15])
  }
  for(const [i,stage] of config.stages.entries()){
    if(worlds){
      assert.equal(stage.world,1+Math.floor(i/5))
      assert(stage.mapWidth>1600 && stage.mapHeight>480)
    }
    if(i){
      const previous=config.stages[i-1]
      assert(stage.width<previous.width && stage.seconds<previous.seconds)
      assert(stage.required>previous.required)
      assert(worlds?stage.spikes.length>=previous.spikes.length:stage.spikes.length>previous.spikes.length)
    }
  }
  const route=solve(config)
  if(worlds){
    await button(page,'Preview world 3').tap()
    assert.equal(await page.getByRole('tab',{name:'Preview'}).getAttribute('aria-selected'),'true')
    assert.equal(await page.getByRole('group',{name:'Preview stages'}).getByRole('button').count(),5)
  }else await button(page,'Apply changes').waitFor()
  assert.deepEqual((await read()).config,original)

  phase='select and play a single later stage'
  await button(page,'Preview stage '+later).click()
  await button(page,'Play stage '+later).waitFor()
  if(quests){
    const width=await page.locator('.preview-quest canvas').evaluate(node=>node.clientWidth)
    assert(width>=24 && width<=48,'Guide portrait should fit next to the stage name before loading the player')
  }
  await capture(page,'proposal')
  await button(page,'Play stage '+later).click()
  await page.waitForFunction(()=>Number(document.querySelector('canvas[data-tick]')?.dataset.tick)>=6)
  await page.getByTestId('stage-number').filter({hasText:'Stage '+later+'/'+count}).waitFor()
  if(abilities){
    phase='touch double jump, fire and dash'
    await checkActions(page,true)
    await capture(page,'actions')
  }else await page.keyboard.press('Space')
  await sound(page)
  if(quests){
    phase='talk to Lux by radio and explore both dialogue branches'
    await page.getByTestId('talk-guide').tap()
    await page.getByTestId('quest-dialog').waitFor()
    const line=()=>page.getByTestId('quest-line').innerText()
    const lines=[await line()]
    await page.getByTestId('quest-hint').tap()
    lines.push(await line())
    await page.getByTestId('quest-story').tap()
    lines.push(await line())
    assert.equal(new Set(lines).size,3)
    await page.getByTestId('quest-accept').tap()
    await page.getByTestId('quest-status').filter({hasText:'In progress'}).waitFor()
    await capture(page,'talk')
    await page.getByTestId('quest-close').tap()
  }
  if(shop){
    phase='empty stage shop'
    await button(page,'Open shop').tap()
    for(const id of ['boots','magnet','life','shield'])assert(await page.getByTestId('buy-'+id).isDisabled())
    await page.getByTestId('shop-close').tap()
  }
  await button(page,'Stop preview').click()
  if(worlds)await button(page,'Preview world 1').tap()
  await button(page,'Preview stage 1').click()
  await button(page,'Play preview').waitFor()
  if(worlds)await button(page,'Review in Chat').tap()

  phase='save the entire campaign, preserving the original release'
  const [saved]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+path && r.request().method()==='POST'),
    button(page,'Apply changes').click(),
  ])
  assert.equal(saved.status(),200)
  const edited=await read()
  assert.equal(edited.version,2)
  assert.deepEqual(edited.config,config)
  assert.deepEqual(edited.live,first)
  await page.reload()
  if(worlds){
    await page.getByRole('tab',{name:'Preview'}).tap()
    await button(page,'Preview world 3').tap()
  }
  await button(page,'Preview stage '+count).waitFor()
  await page.locator('.screen-poster').scrollIntoViewIfNeeded()
  await page.waitForFunction(()=>document.querySelector('.screen-poster canvas')?.width>=1600)
  await capture(page,'saved')
  const second=await publish(2,first.number)
  assert.notEqual(second.compatibility,first.compatibility)
  assert.equal(second.path,first.path)
  const {releases}=await api(path+'/releases')
  assert.equal(releases[0].gameplayChanged,true)
  assert.deepEqual(releases[1].snapshot.config,original)

  phase='open the unlisted campaign on mobile'
  const phone=await setup(route.moves)
  const published=(await api('/api'+second.path,undefined,phone)).game
  assert.deepEqual(published.config,config)
  assert(!JSON.stringify(published).includes(reply))
  const endpoint='/api/player/progress/'+published.slug
  const progress=()=>api(endpoint,undefined,phone)
  const waitStage=n=>phone.getByTestId('stage-number').filter({hasText:'Stage '+n+'/'+count}).waitFor({timeout:45000})
  const restore=async n=>{
    await button(phone,'Continue game').tap()
    await button(phone,'Resume').waitFor()
    await waitStage(n)
  }
  const cloudAt=async tick=>{
    await phone.waitForFunction(async({endpoint,tick})=>{
      const {save}=await (await fetch(endpoint)).json()
      return save?.checkpoint.tick===tick
    },{endpoint,tick},{polling:150})
    const {save}=await progress()
    assert.equal(save.checkpoint.tape,route.tape.slice(0,tick))
    return save
  }
  // Skip the several minutes of waiting only via genuine cloud saves. Every
  // input, including those between browser sessions, is replayed by SQLite's
  // account handler. Neither the game clock nor the worker result is mocked.
  const loadPrefix=async tick=>{
    const {player,release,save}=await progress()
    const {compatibility,gameId}=release
    const after=save?.checkpoint.tick??0
    assert(after<tick)
    const update=save ? {delta:{after,moves:route.tape.slice(after,tick)}} :
      {checkpoint:{schema:2,config:compatibility,tick,tape:route.tape.slice(0,tick)}}
    const result=await api(endpoint,{playerId:player.id,gameId,compatibility,
      round:save?.round??randomUUID(),revision:save?.revision??0,...update},phone)
    assert.equal((save?result.accepted:result.save).status,'paused')
  }
  const writes=[]
  if(worlds){
    phase='restore a verified mobile player save on a scrolling map'
    await api('/api/player/signup',{username:'worldplayer',password:randomUUID()},phone)
    await loadPrefix(route.ends[11]-165)
    phone.on('request',req=>{
      if(req.url()===origin+endpoint && req.method()==='POST')writes.push(req.postDataJSON())
    })
  }
  assert.equal((await phone.goto(second.path)).status(),200)
  if(worlds){
    await restore(12)
    const startX=Number(await phone.getByTestId('game').getAttribute('data-camera-x'))
    assert(startX>800)
    await button(phone,'Resume').tap()
    await phone.waitForFunction(x=>Number(document.querySelector('canvas[data-camera-x]')?.dataset.cameraX)>x+60,startX)
    await sound(phone)
    assert(Number(await phone.getByRole('progressbar',{name:'Map progress'}).getAttribute('aria-valuenow'))>50)
    if(quests){
      phase='accept an objective with progress on the phone'
      await phone.getByTestId('talk-guide').tap()
      await phone.getByTestId('quest-dialog').waitFor()
      await capture(phone,'offer')
      const before=await phone.evaluate(()=>window.lastSnapshot.frame)
      assert.equal(before.variables.questDone,1)
      await phone.getByTestId('quest-accept').tap()
      await phone.getByTestId('quest-status').filter({hasText:'Ready to claim'}).waitFor()
      route.tape=route.tape.slice(0,before.tick)+WORLD_INPUTS[68]+route.tape.slice(before.tick)
      await cloudAt(before.tick+1)
      await phone.getByTestId('quest-close').tap()
    }
    if(shop){
      phase='buy wing boots and an extra life on a phone'
      await button(phone,'Open shop').tap()
      await phone.getByTestId('run-shop').waitFor()
      await capture(phone,'market')
      const before=await phone.evaluate(()=>window.lastSnapshot.frame)
      assert(before.variables.wallet>=18)
      await phone.getByTestId('buy-boots').tap()
      await phone.waitForFunction(()=>window.lastSnapshot.frame.variables.boots===1)
      await phone.getByTestId('buy-life').tap()
      await phone.waitForFunction(()=>window.lastSnapshot.frame.variables.hearts===1)
      const bought=await phone.evaluate(()=>window.lastSnapshot.frame)
      assert.equal(bought.variables.lives,4)
      assert.equal(bought.variables.wallet,before.variables.wallet-18)
      assert.equal(bought.variables.collected,before.variables.collected)
      assert.equal(bought.stageTick,before.stageTick)
      assert.equal(bought.score,before.score)
      assert.equal(bought.tick,before.tick+2)
      assert.deepEqual(bought.objects,before.objects)
      route.tape=route.tape.slice(0,before.tick)+WORLD_INPUTS[67]+WORLD_INPUTS[65]+route.tape.slice(before.tick)
      await cloudAt(bought.tick)
      await phone.getByRole('tab',{name:'Inventory',exact:true}).tap()
      await phone.getByTestId('owned-boots').waitFor()
      await capture(phone,'inventory')
      await phone.getByTestId('shop-close').tap()
    }
  }else{
    await button(phone,'Play now').tap()
    await waitStage(1)
    await sound(phone)
    await capture(phone,'phone')
    await waitStage(2)
    await phone.waitForFunction(()=>window.lastSnapshot.frame.stageTick>=12)
  }
  const pausedStage=worlds?12:2
  phase='pause in stage '+pausedStage+' and restore the exact tick after reload'
  await button(phone,'Pause').tap()
  await button(phone,'Save & exit').waitFor()
  await phone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  const savedTick=Number(await phone.getByTestId('game').getAttribute('data-tick'))
  const paused=await phone.evaluate(()=>window.lastSnapshot)
  assert.equal(paused.frame.stage,pausedStage)
  assert.equal(paused.frame.tick,savedTick)
  assert.equal(paused.tape,route.tape.slice(0,savedTick))
  if(worlds){
    assert.equal((await cloudAt(savedTick)).score,paused.frame.score)
    await capture(phone,'paused')
  }
  await button(phone,'Save & exit').tap()
  await button(phone,'Continue game').waitFor()
  await phone.reload()
  await restore(pausedStage)
  assert.equal(Number(await phone.getByTestId('game').getAttribute('data-tick')),savedTick)
  assert.deepEqual(await phone.evaluate(()=>window.lastSnapshot),paused)
  await button(phone,'Resume').tap()
  if(quests){
    phase='claim the saved mission exactly once and sync the reward'
    await phone.getByTestId('quest-log').tap()
    await phone.getByTestId('quest-claim').waitFor()
    await capture(phone,'log')
    const before=await phone.evaluate(()=>window.lastSnapshot.frame)
    await phone.getByTestId('quest-claim').tap()
    await phone.getByTestId('quest-status').filter({hasText:'Claimed'}).waitFor()
    const after=await phone.evaluate(()=>window.lastSnapshot.frame)
    assert.equal(after.variables.wallet,before.variables.wallet+5)
    assert.equal(after.score,before.score+100)
    assert.equal(after.variables.collected,before.variables.collected)
    assert.equal(after.stageTick,before.stageTick)
    assert.equal(after.variables.journal,1<<11)
    assert.equal(await phone.getByTestId('quest-claim').count(),0)
    route.score+=100
    route.tape=route.tape.slice(0,before.tick)+WORLD_INPUTS[69]+route.tape.slice(before.tick)
    assert.equal((await cloudAt(after.tick)).score,after.score)
    await phone.getByTestId('quest-close').tap()
  }
  for(const number of worlds?[13]:[3,4,5]){
    phase='enter stage '+number
    await waitStage(number)
    assert.equal(await phone.getByText('You win!',{exact:true}).count(),0)
    await capture(phone,'phone-'+number)
  }
  if(worlds){
    phase='verify stage transition and resume near the last goal'
    assert(Number(await phone.getByTestId('game').getAttribute('data-camera-x'))<800)
    await button(phone,'Pause').tap()
    await button(phone,'Save & exit').waitFor()
    await phone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    await cloudAt(Number(await phone.getByTestId('game').getAttribute('data-tick')))
    await button(phone,'Save & exit').tap()
    await button(phone,'Continue game').waitFor()
    await loadPrefix(route.tape.length-(encounters?100:75))
    await phone.reload()
    await restore(15)
    if(encounters){
      phase='resume in a boss fight and verify the remaining health'
      const meter=phone.getByTestId('boss-health')
      const remaining=Number(await meter.getAttribute('aria-valuenow'))
      assert(remaining>0 && remaining<5)
      assert.equal(await meter.getAttribute('aria-valuemax'),'5')
      const restored=await phone.evaluate(()=>window.lastSnapshot.frame)
      if(quests)assert.equal(restored.variables.journal,1<<11)
      assert.equal(restored.variables.bossHp,remaining)
      assert.equal(restored.variables.battle,1)
      if(shop){
        assert.equal(restored.variables.boots,1)
        assert.equal(restored.variables.hearts,1)
        assert.equal(restored.variables.lives,4)
      }
      if(abilities){
        assert.equal(restored.variables.ward,1)
        await phone.locator('[data-ability="shield"][data-ready="true"]').waitFor()
      }
      await capture(phone,'battle')
    }
    await button(phone,'Resume').tap()
    if(encounters){
      await phone.waitForFunction(()=>window.lastSnapshot.frame.variables.bossHp===0)
      assert.equal(route.score,quests?6215:6115)
    }
  }
  phase='complete the last goal with the cumulative score'
  await phone.getByText('You win!',{exact:true}).waitFor({timeout:45000})
  assert.equal(Number(await phone.locator('.final-score strong').innerText()),route.score)
  const final=await phone.evaluate(()=>window.lastSnapshot)
  assert.equal(final.frame.stage,count)
  assert.equal(final.frame.status,'won')
  assert.equal(final.frame.variables.lives,shop?4:3)
  assert.equal(final.tape,route.tape)
  if(worlds){
    const victory=await cloudAt(final.frame.tick)
    assert.equal(victory.status,'won')
    assert.equal(victory.score,route.score)
    assert(writes.length>=3 && writes.every(write=>write.delta?.moves && !write.checkpoint))
  }
  await capture(phone,'won')

  // Replay the player's actual two tapes through a separate authenticated test
  // account. The server must derive the paused and won scores independently.
  phase='verify both checkpoints on the server'
  const {player,release}=await api(endpoint)
  const round=randomUUID()
  let revision=0
  for(const snapshot of [paused,final]){
    const checkpoint={schema:2,config:release.compatibility,tick:snapshot.frame.tick,tape:snapshot.tape}
    const {save}=await api(endpoint,{round,revision,playerId:player.id,gameId:release.gameId,
      compatibility:release.compatibility,checkpoint})
    assert.equal(save.status,snapshot===final?'won':'paused')
    assert.equal(save.score,snapshot.frame.score)
    assert.deepEqual(save.checkpoint,checkpoint)
    revision=save.revision
  }
  assert.equal((await api(endpoint)).save.score,route.score)
  assert.equal(calls,1)
  assert.equal(errors,0)
  assert.equal(blocked,0)
  console.log('Passed Studio stages. One simulated discussion, local edit,',count,'playable stages, mobile reload at tick',
    savedTick,'and server-verified victory at tick',final.frame.tick,'with score',route.score)
}catch(error){
  throw Error('Studio campaign test failed during '+phase,{cause:error})
}finally{
  await browser?.close()
  await local.dispose()
}
