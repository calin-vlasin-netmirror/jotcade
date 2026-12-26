// Local by default, using both compiled workers and a deterministic provider.
// --staging explicitly exercises two OpenAI replies in a disposable private draft.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'
import { equipped, guarded } from './ability-checks.mjs'

const live=process.argv.includes('--staging')
const activation=process.argv.includes('--activation-only')
const chains=process.argv.includes('--chains')
const build=buildSync({stdin:{resolveDir:process.cwd(),contents:[
  "export { expandPlatformer } from './server/platformer'",
  "export { stagedGame } from './server/campaign'",
  "export { stageMoves } from './src/game2d/stage-playtest'",
].join('\n')},format:'esm',bundle:true,write:false})
const {expandPlatformer,stagedGame,stageMoves}=await import('data:text/javascript;base64,'+Buffer.from(build.outputFiles[0].contents).toString('base64'))
const original=expandPlatformer({kind:'platformer',title:"Giovanni's Moonlit Rescue",heroName:'Giovanni',theme:'garden',
  route:'terraces',seconds:60,goal:'rescue',lives:3,key:'none',pickup:'coin',hazard:'spikes',heroColor:'orange'})
const config={...equipped(guarded(stagedGame(original,15))),style:'smooth',quests:true,shop:true}
const draft={title:config.title,description:config.description,config,prompt:'An original private garden rescue project.'}
const prompt=chains?'Vreau ca NPC-urile din Giovanni sa poata genera misiuni noi din conversatie si sa pot avea mai multe misiuni pe nivel, legate intre ele.':
  activation?'Vreau sa pot sa discut liber cu NPC-urile din Giovanni folosind OpenAI, sa tina minte conversatia si sa imi dea misiuni in functie de ce discutam.':
  'Activează la Giovanni conversații libere cu NPC-urile prin OpenAI, cu memorie și misiuni personalizate.'
const prompts=chains?[
  'Salut, Pip! Porecla mea este FulgAzur. Aș vrea să ajut licuricii să își găsească drumul spre casă. Deocamdată doar salută-mă.',
  'Începe răspunsul cu porecla mea. Creează trei misiuni noi legate prin povestea de care ți-am spus. În ordine, strâng 2 monede, ajung la primul steag, apoi ating 10 monede în total.',
]:[
  'Salut, Pip! Spune-mi FulgAzur. Îmi plac misiunile foarte simple, cu o singură monedă. Deocamdată doar salută-mă.',
  'Începe răspunsul cu porecla mea și propune-mi acum misiunea pe care o prefer. Ce am de făcut?',
]
const steps=[
  {kind:'coins',goal:2,title:'Lumină în stuf',story:'Cu două scântei îi putem călăuzi pe licurici.'},
  {kind:'flag',goal:1,title:'Semnalul',story:'Aprinde lumina pe culmea de lângă steag.'},
  {kind:'coins',goal:10,title:'Drumul acasă',story:'Un șir de lumini îi va aduce înapoi în poiană.'},
]
const creator={username:'npc_'+randomUUID().slice(0,10).replace('-',''),password:randomUUID()}
const login=live?JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8')):{username:'local',password:randomUUID()}
let origin='https://staging.jotcade.com',local,providerCalls=0,errors=0
async function fake(req){
  assert.equal(req.url,'https://api.openai.com/v1/responses')
  assert.equal(req.headers.get('authorization'),'Bearer guide-fixture')
  assert(!req.headers.has('cookie'))
  const body=await req.json()
  assert.equal(body.store,false)
  assert.equal(body.text.format.name,'jotcade_guide_v2')
  const context=JSON.parse(body.input)
  assert.equal(context.message,prompts[providerCalls])
  assert.equal(context.history.length,providerCalls)
  assert.equal(context.guide.name,'Pip')
  assert(context.available.some(q=>q.variant===1))
  assert(!body.input.includes(draft.prompt) && !body.input.includes(creator.username))
  if(providerCalls)assert.equal(context.history[0].prompt,prompts[0])
  assert.equal(context.limits.coins,16)
  const answer=providerCalls++?(chains?
    {reply:'FulgAzur, să-i ajutăm împreună pe licurici!',offer:'none',chain:steps}:
    {reply:'FulgAzur, o monedă va aprinde felinarul. O cauți tu?',offer:'1',chain:[]}):
    {reply:'Salut, FulgAzur!',offer:'none',chain:[]}
  return Response.json({status:'completed',usage:{input_tokens:900,output_tokens:50},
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
    durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'guide'}},
    serviceBindings:{GENERATOR:'ai'},
    outboundService:()=>{errors++;return new Response(null,{status:403})},
  },{
    ...common,name:'ai',compatibilityFlags:['nodejs_compat'], scriptPath:'.tmp/worker-ai/ai.js',bindings:{STAGING_TEST_MODE:'open',OPENAI_API_KEY:'guide-fixture'},
    durableObjects:{PREVIEW_QUOTA:{className:'StagingQuota',useSQLite:true,unsafeUniqueKey:'guide-quota'}},outboundService:fake,
  }]))
  assert.equal((await local.ready).origin,origin)
}

let browser,context,page,registered=false,phase='boot',calls=0,cost=0,builds=0
const api=async(path,data)=>{
  const res=await context.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),200,path+' '+res.status())
  return res.json()
}
const snap=async name=>{
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await page.screenshot({path:'.tmp/npc-'+(chains?'chain-':'')+(live?'live-':'')+name+'.png'})
}
async function verify(){
  if(!live)await boot()
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const {chromium}=await import('playwright')
  browser=await chromium.launch()
  context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block',
    httpCredentials:{...login,origin,send:'always'},viewport:{width:1512,height:960},hasTouch:true})
  context.setDefaultTimeout(20000)
  assert((await api('/api/preview')).enabled)
  phase='create private project'
  await api('/api/signup',creator)
  registered=true
  const {game}=await api('/api/games',{draft})
  const path='/api/games/'+game.id
  page=await context.newPage()
  page.on('pageerror',()=>errors++)
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin===origin){
      if(req.method()==='GET'||(req.method()==='POST' && url.pathname===path))return route.continue()
      if(req.method()==='POST'){
        const body=req.postDataJSON()
        if(url.pathname==='/api/preview' && !builds && body.projectId===game.id && body.version===1 &&
          body.chat?.action==='build' && body.prompt===prompt){
          builds++
          return route.continue()
        }
        if(url.pathname==='/api/npc' && body.projectId===game.id && body.version===2){
          if(body.action==='read'||body.action==='forget')return route.continue()
          if(!activation && body.action==='send' && calls<2 && body.prompt===prompts[calls]){
            calls++
            return route.continue()
          }
        }
      }
    }
    errors++
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const tid=id=>page.getByTestId(id)
  phase='enable AI conversations through Studio'
  await page.goto('/studio/'+game.id)
  await page.getByRole('textbox',{name:'Message Jotcade AI',exact:true}).fill(prompt)
  const [preview]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST'),
    button('Generate changes').click(),
  ])
  const data=await preview.json()
  console.log('Studio response',preview.status(),'direct edit',data.local===true,'AI chat',!!data.config?.npcChat,
    'estimated USD',typeof data.receipt?.costMicros==='number'?data.receipt.costMicros/1e6:'no receipt')
  assert(data.local && data.config.npcChat && data.config.shop && data.config.quests)
  assert.deepEqual(data.config.stages,config.stages)
  await button('Apply changes').click()
  await button('Apply changes').waitFor({state:'hidden'})
  const saved=(await api(path)).game
  assert.equal(saved.version,2)
  assert.equal(saved.live,null)
  assert(saved.config.npcChat)
  async function chat(action,click){
    const [res]=await Promise.all([
      page.waitForResponse(r=>r.url()===origin+'/api/npc' && r.request().postDataJSON().action===action,{timeout:45000}),
      click(),
    ])
    assert.equal(res.status(),200,'NPC '+action+' HTTP '+res.status())
    const result=await res.json()
    if(action==='send'){
      assert(result.receipt?.tokens>0)
      cost+=result.receipt.costMicros
      console.log('NPC reply',calls,'offer',result.offer,'goals',result.chain?.map(q=>q.kind+' '+q.goal),'total estimated USD',cost/1e6)
    }
    return result
  }
  async function open(mobile){
    if(mobile)await page.getByRole('tab',{name:'Preview'}).click()
    await button('Play preview').click()
    await tid('talk-guide').waitFor()
    if(mobile)await tid('talk-guide').tap()
    else await page.keyboard.press('e')
    return chat('read',()=>tid('npc-chat-tab').click())
  }
  phase='desktop typing and first message'
  assert.equal((await open(false)).turns.length,0)
  if(activation){
    await tid('npc-input').waitFor()
    assert.equal(calls,0)
    assert.equal(errors,0)
    console.log('Passed: Romanian Studio request, private v2 saved, AI chat opened. No guide messages sent.')
    return
  }
  await tid('npc-input').pressSequentially(prompts[0])
  assert.equal(await tid('npc-input').inputValue(),prompts[0])
  const first=await chat('send',()=>tid('npc-input').press('Enter'))
  assert.equal(first.turns.length,1)
  await tid('npc-forget').waitFor()
  await snap('desktop')
  phase='restore history on mobile'
  await page.setViewportSize({width:360,height:740})
  await page.reload()
  // Only feed ordinary movement inputs, leaving quest selection, game state
  // and reward processing to the actual UI and simulation worker.
  await page.evaluate(moves=>{
    const send=Worker.prototype.postMessage
    let i=0
    Worker.prototype.postMessage=function(data,...args){
      if(window.walk && Array.isArray(data) && data[0]<64)data=data.map(()=>moves[i++]??0)
      return send.call(this,data,...args)
    }
  },stageMoves(config.stages[0]))
  assert.deepEqual((await open(true)).turns,first.turns)
  phase='recall nickname and preference'
  await tid('npc-input').fill(prompts[1])
  const next=await chat('send',()=>tid('npc-send').tap())
  assert.equal(next.turns.length,2)
  assert.match(next.turns[1].reply,/FulgAzur/i)
  await tid('npc-proposal').waitFor()
  const at=(i,status)=>page.locator('[data-testid=quest-step][data-index="'+i+'"][data-state="'+status+'"]')
  if(chains){
    const goals=items=>items.map(({kind,goal})=>({kind,goal}))
    assert.equal(next.offer,null)
    assert.deepEqual(goals(next.chain),goals(steps))
    assert.equal(new Set(next.chain.map(q=>q.title)).size,3)
    assert.match(JSON.stringify(next.chain)+next.turns[1].reply,/licuric/i)
    assert.equal(await tid('npc-proposal').getByTestId('quest-step').count(),3)
    for(const step of next.chain)assert((await tid('npc-proposal').innerText()).includes(step.title))
    await page.waitForFunction(()=>{
      const button=document.querySelector('[data-testid=npc-accept]')
      if(!button)return false
      const r=button.getBoundingClientRect(),x=r.x+r.width/2
      return [r.top+4,r.bottom-4].every(y=>button.contains(document.elementFromPoint(x,y)))
    })
  }else{
    assert.equal(next.offer,1)
    assert.equal(await tid('npc-proposal').getAttribute('data-variant'),'1')
  }
  await snap('mobile')
  phase='accept an adaptive quest, then clear memory'
  await tid('npc-accept').tap()
  await tid('npc-locked').waitFor()
  if(chains){
    await at(0,'current').waitFor()
    await at(1,'locked').waitFor()
    await at(2,'locked').waitFor()
    await snap('accepted')
  }else assert.match(await tid('npc-locked').innerText(),/Collect 1 coin/)
  const forget=async()=>{
    await tid('npc-forget').tap()
    const clear=await chat('forget',()=>tid('npc-forget-confirm').tap())
    assert.deepEqual(clear.turns,[])
    assert.equal(clear.offer,null)
    assert.equal(clear.chain,null)
    await tid('npc-locked').waitFor()
  }
  if(!chains)await forget()
  await page.evaluate(()=>{window.walk=true})
  await tid('quest-close').tap()
  for(let i=0;i<(chains?3:1);i++){
    phase='verify quest '+(i+1)+' and exact reward'
    await page.locator('[data-testid=quest-log][data-ready=true]').waitFor()
    await tid('quest-log').tap()
    await tid('quest-claim').waitFor()
    if(chains){
      await at(i,'ready').waitFor()
      await at(i,'ready').getByText(next.chain[i].title,{exact:true}).waitFor()
    }
    const before=Number(await tid('shop-wallet').innerText())
    await tid('quest-claim').tap()
    if(chains)await at(i,'completed').waitFor()
    if(!chains||i===2)await tid('quest-status').filter({hasText:'Claimed'}).waitFor()
    assert.equal(Number(await tid('shop-wallet').innerText()),before+3)
    assert.equal(await tid('quest-claim').count(),0)
    if(chains&&i<2){
      await at(i+1,'current').waitFor()
      await snap('step-'+(i+1))
      await tid('quest-close').tap()
    }
  }
  await snap('reward')
  if(chains){
    phase='clear conversation after earning three rewards'
    await tid('npc-chat-tab').tap()
    await forget()
    assert.equal(await tid('npc-accept').count(),0)
    assert.equal(await tid('npc-locked').locator('[data-state=completed]').count(),3)
  }
  assert.equal((await api('/api/npc',{action:'read',projectId:game.id,version:2,stage:1})).turns.length,0)
  assert.equal(builds,1)
  assert.equal(calls,2)
  if(!live)assert.equal(providerCalls,2)
  assert.equal(errors,0)
  console.log('Passed: creator prompt, desktop chat, mobile reload, memory, forget,',
    chains?'three generated quests, sequential unlock and payout.':'adaptive quest and payout.',live?'Real provider.':'Local provider.')
}
try{
  await verify()
}catch(error){
  process.exitCode=1
  console.error('Failure during',phase,error.name,error.stack?.match(/npc-chat.mjs:(\d+)/)?.[1],!live?error.message:'')
  if(page && !live)await page.screenshot({path:'.tmp/npc-failed.png'}).catch(()=>{})
}finally{
  try{
    if(registered){
      await api('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed.')
    }
  }finally{await browser?.close();await local?.dispose()}
}
