// Two deterministic, private edits on a disposable staging project. No release.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { monitorOutput, sound, silence } from './audio-meter.mjs'
import { checkActions,checkKit,equipPrompt,equipped,guarded,questPrompt,removeQuests,removeShop,shopPrompt,swapPrompt } from './ability-checks.mjs'

const origin='https://staging.jotcade.com'
const quests=process.argv.includes('--quests')
const shop=quests || process.argv.includes('--shop')
const abilities=shop || process.argv.includes('--abilities')
const encounters=abilities || process.argv.includes('--encounters')
const worlds=encounters || process.argv.includes('--worlds')
const count=worlds?15:5, later=quests?6:encounters?10:worlds?8:4
const {username,password}=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const creator={username:'route_'+randomBytes(5).toString('hex'),password:randomUUID()}
const build=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export { expandPlatformer } from './server/platformer'
  export { stageMoves } from './src/game2d/stage-playtest'
  export { stagedGame } from './server/campaign'
`},format:'esm',bundle:true,write:false})
const {expandPlatformer,stageMoves,stagedGame}=await import('data:text/javascript;base64,'+Buffer.from(build.outputFiles[0].contents).toString('base64'))
const config={...expandPlatformer({kind:'platformer',title:"Giovanni's Moonlit Rescue",heroName:'Giovanni',
  theme:'garden',route:'terraces',seconds:60,goal:'rescue',lives:3,key:'none',pickup:'coin',hazard:'spikes',heroColor:'orange'}),
  style:'smooth',audio:'both'}
const template=encounters?stagedGame(config,15):worlds?stagedGame(config,5):config
const base=quests?{...equipped(guarded(template)),shop:true}:shop?equipped(guarded(template)):abilities?guarded(template):template
const draft={title:base.title,description:base.description,config:base,prompt:'An original garden rescue platformer.'}
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')){
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
}
const {chromium}=await import('playwright')
const browser=await chromium.launch({args:['--autoplay-policy=document-user-activation-required']})
const context=await browser.newContext({baseURL:origin,serviceWorkers:'block',
  httpCredentials:{origin,username,password,send:'always'},viewport:{width:1512,height:1000},hasTouch:abilities})
let registered=false,phase='preflight',errors=0
const api=async(path,payload)=>{
  const res=await context.request.fetch(path,{method:payload?'POST':'GET',headers:{Origin:origin},data:payload,maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),200)
  return res.json()
}
try{
  assert((await api('/api/preview')).unlimited)
  phase='private fixture'
  await api('/api/signup',creator)
  registered=true
  const {game}=await api('/api/games',{draft})
  const path='/api/games/'+game.id
  const read=async()=>(await api(path)).game
  await context.addInitScript(monitorOutput)
  const page=await context.newPage()
  page.setDefaultTimeout(17000)
  page.on('pageerror',()=>errors++)
  const prompts=quests?[questPrompt,removeQuests]:shop?[shopPrompt,removeShop]:abilities?[equipPrompt,swapPrompt]:
    encounters?['Adaugă la Giovanni inamici care se mișcă, platforme mobile și câte un boss la finalul fiecărei lumi.', 'Scoate inamicii din nivelul 15.']:
    worlds?['Fă-mi la Giovanni 15 niveluri în 3 lumi, cu hărți mari cu scrolling și dificultate progresivă.', 'Fă nivelul 15 mai ușor.']:
    ['Fă-mi la Giovanni 5 stagii diferite, cu dificultate progresivă.', 'Fă stagiul 3 mai ușor.']
  let calls=0
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin===origin && (req.method()==='GET' || (req.method()==='POST' && url.pathname===path)))return route.continue()
    if(req.url()===origin+'/api/preview' && req.method()==='POST' && calls<prompts.length) {
      const input=req.postDataJSON()
      if(input.projectId===game.id && input.version===calls+1 && input.chat?.action==='build' && input.prompt===prompts[calls]){
        calls++
        return route.continue()
      }
    }
    errors++
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  const turn=async i=>{
    await page.getByRole('textbox',{name:'Message Jotcade AI',exact:true}).fill(prompts[i])
    const [res]=await Promise.all([
      page.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST'),
      button('Generate changes').click(),
    ])
    assert.equal(res.status(),200)
    const data=await res.json()
    assert.equal(data.local,true)
    assert.equal(data.receipt?.costMicros??0,0)
    await button('Apply changes').waitFor()
    return data.config
  }
  phase='generate '+count+' stages'
  await page.goto('/studio/'+game.id)
  const campaign=await turn(0)
  if(quests)assert.equal(campaign.quests,true)
  if(shop)assert.equal(campaign.shop,true)
  if(encounters){
    if(abilities)checkKit(campaign,base)
    else assert.deepEqual(campaign.stages,guarded(base).stages)
    assert.equal(campaign.audio,'both')
    assert.equal(campaign.style,'smooth')
  }else assert.deepEqual(campaign.stages,stagedGame(base,count).stages)
  assert.equal(new Set(campaign.stages.map(s=>JSON.stringify(s.platforms))).size,count)
  assert.equal((await read()).version,1)
  phase='isolated stage '+later
  if(worlds){
    await button('Preview world 2').click()
    await button('Play stage 6').waitFor()
    // Act only as a controller for the local preview. No changes to
    // worker output, frame timings, saved state or server requests.
    if(!abilities || shop)await page.evaluate(moves=>{
      const send=Worker.prototype.postMessage
      const indices=new WeakMap()
      Worker.prototype.postMessage=function(data,...args){
        if(data?.spec?.mapWidth)indices.set(this,0)
        if(Array.isArray(data) && indices.has(this) && data[0]<64){
          const first=indices.get(this)
          data=data.map((_,i)=>moves[first+i]??0)
          indices.set(this,first+data.length)
        }
        return send.call(this,data,...args)
      }
    },stageMoves(campaign.stages[later-1]))
  }
  await button('Preview stage '+later).click()
  await button('Play stage '+later).waitFor()
  await page.locator('.screen-poster').scrollIntoViewIfNeeded()
  await page.waitForFunction(()=>document.querySelector('.screen-poster canvas')?.width>=1600)
  await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.playState==='running' &&
    a.effect.getTiming().iterations===1).map(a=>a.finished.catch(()=>{}))))
  const prefix='.tmp/'+(quests?'quests':shop?'shop':abilities?'abilities':encounters?'encounters':worlds?'worlds':'stages')+'-live'
  await page.screenshot({path:prefix+'.png'})
  await button('Play stage '+later).click()
  await page.getByTestId('stage-number').filter({hasText:'Stage '+later+'/'+count}).waitFor()
  await sound(page)
  if(quests){
    phase='talk to Nori and accept a side quest'
    const tid=id=>page.getByTestId(id)
    await page.keyboard.press('e')
    await tid('quest-dialog').waitFor()
    assert.match(await tid('quest-dialog').innerText(),/Nori/)
    await page.screenshot({path:prefix+'-talk.png'})
    const lines=[await tid('quest-line').innerText()]
    for(const id of ['quest-story','quest-hint']){
      await tid(id).click()
      lines.push(await tid('quest-line').innerText())
    }
    assert.equal(new Set(lines).size,3)
    await tid('quest-accept').click()
    await tid('quest-status').filter({hasText:'In progress'}).waitFor()
    await tid('quest-close').click()
    phase='finish the quest and collect the reward'
    await page.locator('[data-testid=quest-log][data-ready=true]').waitFor({timeout:24000})
    await page.keyboard.press('q')
    await tid('quest-claim').waitFor()
    assert.equal(await tid('quest-progress').innerText(),'5/5')
    const balance=Number(await tid('shop-wallet').innerText())
    await tid('quest-claim').click()
    await tid('quest-status').filter({hasText:'Claimed'}).waitFor()
    assert.equal(Number(await tid('shop-wallet').innerText()),balance+4)
    assert.equal(await tid('quest-claim').count(),0)
    await page.screenshot({path:prefix+'-log.png'})
    await tid('quest-close').click()
  }
  if(shop){
    phase='spend six earned coins while paused'
    await page.waitForFunction(()=>Number(document.querySelector('[data-testid=shop-wallet]')?.textContent)>=6)
    await page.keyboard.press('b')
    await page.getByTestId('run-shop').waitFor()
    await page.screenshot({path:prefix+'-play.png'})
    const coins=Number((await page.getByTestId('shop-balance').textContent()).match(/\d+/)[0])
    const tick=Number(await page.getByTestId('game').getAttribute('data-tick'))
    await page.getByTestId('buy-magnet').click()
    await page.waitForFunction(n=>Number(document.querySelector('[data-testid=shop-balance]').textContent.match(/\d+/)[0])===n,coins-6)
    assert.equal(Number(await page.getByTestId('game').getAttribute('data-tick')),tick+1)
    await page.getByTestId('shop-close').click()
    await page.keyboard.press('i')
    await page.getByTestId('owned-magnet').waitFor()
    await page.screenshot({path:prefix+'-inventory.png'})
    await page.getByTestId('shop-return').click()
  }else if(abilities){
    phase='desktop jump, fire and dash'
    await checkActions(page)
    await page.screenshot({path:prefix+'-play.png'})
  }else if(worlds){
    phase='camera follow'
    const y=Number(await page.getByTestId('game').getAttribute('data-camera-y'))
    await page.waitForFunction(y=>{
      const camera=document.querySelector('canvas[data-camera-x]')?.dataset
      return Number(camera?.cameraX)>280 && Math.abs(Number(camera?.cameraY)-y)>10
    },y)
    console.log('Camera moved in both directions.',await page.getByTestId('game').getAttribute('data-renderer'))
    await page.screenshot({path:prefix+'-play.png'})
    if(encounters){
      phase='battle with Tideclaw'
      const meter=page.getByTestId('boss-health')
      await meter.waitFor({timeout:60000})
      assert.equal(await meter.getAttribute('aria-valuemax'),'4')
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid=boss-health]')?.getAttribute('aria-valuenow')??4)<4)
      await page.screenshot({path:prefix+'-battle.png'})
      await page.getByText('Stage cleared!',{exact:true}).waitFor()
      console.log('Tideclaw defeated in desktop preview.')
    }
  }
  await button('Stop preview').click()
  await silence(page)
  phase='save the full campaign'
  await button('Apply changes').click()
  await button('Apply changes').waitFor({state:'hidden'})
  const saved=await read()
  assert.equal(saved.version,2)
  assert.equal(saved.live,null)
  assert.deepEqual(saved.config,campaign)
  await page.reload()
  phase=quests?'preview quest removal':shop?'preview shop removal':'edit just one stage'
  const tuned=await turn(1)
  const changed=worlds?14:2
  if(quests){
    assert.equal(tuned.quests,undefined)
    assert.equal(tuned.shop,true)
    assert.deepEqual(tuned.stages,campaign.stages)
  }else if(shop){
    assert.equal(tuned.shop,undefined)
    assert.deepEqual(tuned.stages,campaign.stages)
  }else if(abilities){
    assert.deepEqual(tuned.stages[changed],{...campaign.stages[changed],weapon:'boomerang'})
  }else if(encounters){
    const copy=structuredClone(campaign.stages[changed])
    delete copy.enemies
    assert.deepEqual(tuned.stages[changed],copy)
  }else{
    assert.equal(tuned.stages[changed].seconds,campaign.stages[changed].seconds+5)
    assert.equal(tuned.stages[changed].required,campaign.stages[changed].required-1)
    assert(tuned.stages[changed].width>campaign.stages[changed].width)
  }
  for(const [i,s] of campaign.stages.entries())if(i!==changed)assert.deepEqual(tuned.stages[i],s)
  if(abilities && !shop){
    await button('Apply changes').click()
    await button('Apply changes').waitFor({state:'hidden'})
    const stored=await read()
    assert.equal(stored.version,3)
    assert.equal(stored.live,null)
    assert.deepEqual(stored.config,tuned)
    await page.reload()
  }else{
    await button('Discard').click()
    assert.deepEqual((await read()).config,campaign)
  }
  phase='mobile stage selection'
  await page.setViewportSize({width:360,height:740})
  await page.getByRole('tab',{name:'Preview'}).click()
  if(worlds)await button('Preview world 3').click()
  await button('Preview stage '+count).click()
  await button('Play stage '+count).click()
  await page.getByTestId('stage-number').filter({hasText:'Stage '+count+'/'+count}).waitFor()
  await sound(page)
  await page.waitForFunction(()=>Number(document.querySelector('canvas[data-tick]')?.dataset.tick)>12)
  if(quests){
    phase='talk to Lux in the final stage on mobile'
    await page.getByTestId('talk-guide').tap()
    await page.getByTestId('quest-dialog').waitFor()
    assert.match(await page.getByTestId('quest-dialog').innerText(),/Nova Warden/)
  }else if(shop){
    phase='fresh mobile wallet and inventory'
    await button('Open shop').tap()
    await page.getByTestId('run-shop').waitFor()
    assert(await page.getByTestId('buy-magnet').isDisabled())
  }else if(abilities){
    phase='mobile jump, boomerang and dash'
    await checkActions(page,true)
  }
  await page.screenshot({path:prefix+'-mobile.png'})
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  if(quests){
    await page.getByTestId('quest-accept').tap()
    await page.getByTestId('quest-status').filter({hasText:'In progress'}).waitFor()
    await page.getByTestId('quest-close').tap()
  }else if(shop){
    await page.getByRole('tab',{name:'Inventory',exact:true}).tap()
    await page.getByTestId('shop-close').tap()
  }
  await button('Stop preview').click()
  assert.equal(calls,2)
  assert.equal(errors,0)
  console.log('Staging passed.',count,'stages, desktop play, v2 reload,',quests?'two guides, choices, claimed reward, magnet purchase, discard removal':shop?'magnet purchase, inventory, discard removal':abilities?'v3 with boomerang':'discard',
    'and final mobile stage with sound. No publication or model calls.')
}catch(error){
  process.exitCode=1
  console.error('Failure during',phase,error.name,error.stack?.match(/studio-stages-staging.mjs:(\d+)/)?.[1])
}finally{
  try{
    if(registered){
      await api('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed.')
    }
  }finally{await browser.close()}
}
