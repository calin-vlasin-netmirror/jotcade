import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'
import { monitorOutput, silence, sound } from './audio-meter.mjs'

const bundle=buildSync({entryPoints:['server/platformer.ts'],bundle:true,format:'esm',write:false})
const {expandPlatformer}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const original={...expandPlatformer({
  kind:'platformer',title:"Giovanni's Moonlit Rescue",heroName:'Giovanni',
  theme:'garden',route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',
  key:'none',goal:'rescue',seconds:60,lives:3,
}),style:'smooth'}
const prompt='adaugarea de muzica cum am povestit - si feedback pentru jucator cand ia ceva sa u cand sre'
const reply='Adaugă muzică ambientală calmă pentru grădina de noapte, sunete la sărituri și monede și un jingle scurt la final.'
const login={username:'local',password:randomUUID()}
let calls=0,blocked=0,errors=0
async function provider(req){
  assert.equal(++calls,1,'An audio-only edit must not generate the game again.')
  assert.equal(req.url,'https://api.openai.com/v1/responses')
  assert.equal(req.method,'POST')
  assert.equal(req.headers.get('authorization'),'Bearer local-audio-fixture')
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

const button=(page,name)=>page.getByRole('button',{name,exact:true})
const playing=page=>page.waitForFunction(()=>Number(document.querySelector('[data-testid=game]')?.dataset.tick)>=6)
const common={modules:true,compatibilityDate:'2026-03-01'}
const options=workers=>convertV4MiniflareOptions({host:'127.0.0.1',port:0,https:true,cf:false,workers})
const local=new Miniflare(options([{...common,name:'site',script:'export default {fetch(){return Response.error()}}'}]))
let browser,phase='boot local Workers'
try{
  const {origin}=await local.ready
  assert.match(origin,/^https:\/\/127\.0\.0\.1:\d+$/)
  await local.setOptions(options([
    {
      ...common,name:'site',compatibilityFlags:['nodejs_compat'],
      script:readFileSync('.tmp/worker/site.js','utf8').replaceAll('https://staging.jotcade.com',origin),
      bindings:{STAGING_TEST_MODE:'open',STAGING_LOGIN:JSON.stringify({
        digest:createHash('sha256').update(login.username+':'+login.password).digest('hex'),expiresAt:Date.now()+240000,
      })},
      assets:{
        directory:'dist-staging',binding:'ASSETS',run_worker_first:true,
        routerConfig:{has_user_worker:true,invoke_user_worker_ahead_of_assets:true},assetConfig:{html_handling:'none'},
      },
      durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'audio'}},
      serviceBindings:{GENERATOR:'ai'},
      outboundService:()=>{blocked++;return new Response(null,{status:403})},
    },
    {
      ...common,name:'ai',compatibilityFlags:['nodejs_compat'], scriptPath:'.tmp/worker-ai/ai.js',
      bindings:{STAGING_TEST_MODE:'open',OPENAI_API_KEY:'local-audio-fixture'},
      durableObjects:{PREVIEW_QUOTA:{className:'StagingQuota',useSQLite:true,unsafeUniqueKey:'audio-q'}},
      outboundService:provider,
    },
  ]))
  assert.equal((await local.ready).origin,origin)
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')){
    process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  }
  const {chromium}=await import('playwright')
  browser=await chromium.launch({args:['--autoplay-policy=document-user-activation-required']})
  async function setup(phone=false){
    const context=await browser.newContext({
      baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',
      ...(phone?{viewport:{width:360,height:740},isMobile:true,hasTouch:true}:
        {viewport:{width:1440,height:960},httpCredentials:{...login,origin,send:'always'}}),
    })
    context.setDefaultTimeout(18000)
    context.on('weberror',()=>errors++)
    await context.addInitScript(monitorOutput)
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
    assert.equal(res.status(),200)
    return res.json()
  }
  const create=async config=>(await api('/api/games',{draft:{
    config,title:config.title,description:config.description,prompt:'An original garden platformer',
  }})).game

  phase='create the silent game'
  await api('/api/signup',{username:'gardenaudio',password:randomUUID()})
  const game=await create(original)
  const path='/api/games/'+game.id
  const read=async()=>(await api(path)).game
  const publish=async(version,expectedRelease)=>(await api(path+'/publish',{version,visibility:'unlisted',expectedRelease})).game.live
  const first=await publish(1,null)
  assert.equal((await page.goto('/studio/'+game.id)).status(),200)
  phase='discuss music and player feedback in Romanian'
  const composer=page.getByRole('textbox',{name:'Message Jotcade AI',exact:true})
  await composer.fill(prompt)
  await button(page,'Send').click()
  await page.getByText(reply,{exact:true}).waitFor()
  assert.equal(await composer.inputValue(),'')
  assert.equal(calls,1)
  phase='generate the discussed edit with an empty composer'
  const [result]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST'),
    button(page,'Generate changes').click(),
  ])
  assert.equal(result.status(),200)
  const proposal=await result.json()
  const expected={...original,audio:'both'}
  assert.equal(proposal.local,true)
  assert.equal(proposal.receipt?.costMicros??0,0)
  assert.deepEqual(proposal.config,expected)
  await button(page,'Apply changes').waitFor()
  assert.deepEqual((await read()).config,original)
  assert.equal(calls,1)
  await silence(page)
  await page.screenshot({path:'.tmp/audio-proposal.png'})

  phase='hear music in the embedded preview'
  await button(page,'Play preview').click()
  await playing(page)
  await sound(page)
  phase='mute and unmute real preview output'
  await button(page,'Mute sound').click()
  await button(page,'Unmute sound').waitFor()
  await silence(page)
  await button(page,'Unmute sound').click()
  await sound(page)
  phase='stop playback and apply the private edit'
  await button(page,'Stop preview').click()
  await silence(page)
  const [saved]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+path && r.request().method()==='POST'),
    button(page,'Apply changes').click(),
  ])
  assert.equal(saved.status(),200)
  const edited=await read()
  assert.equal(edited.version,2)
  assert.deepEqual(edited.config,expected)
  assert.deepEqual(edited.live,first)
  await page.reload()
  await button(page,'Play preview').click()
  await playing(page)
  await sound(page)
  await button(page,'Stop preview').click()
  await silence(page)

  phase='publish audio without changing gameplay or erasing the prior release'
  const second=await publish(2,first.number)
  assert.equal(second.compatibility,first.compatibility)
  assert.equal(second.path,first.path)
  const {releases}=await api(path+'/releases')
  assert.equal(releases[0].gameplayChanged,false)
  assert.deepEqual(releases[1].snapshot.config,original)
  const phone=await setup(true)
  const published=(await api('/api'+second.path,undefined,phone)).game
  assert.deepEqual(published.config,expected)
  assert(!JSON.stringify(published).includes(reply))
  phase='start sound with a guest tap on mobile'
  assert.equal((await phone.goto(second.path)).status(),200)
  await button(phone,'Play now').waitFor()
  await silence(phone)
  await button(phone,'Play now').tap()
  await playing(phone)
  await sound(phone)
  await button(phone,'Mute sound').waitFor()
  await phone.screenshot({path:'.tmp/audio-phone.png'})
  assert(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  phase='pause, resume and exit on mobile'
  await button(phone,'Pause').tap()
  await button(phone,'Resume').waitFor()
  await silence(phone)
  await button(phone,'Resume').tap()
  await sound(phone)
  await button(phone,'Pause').tap()
  await button(phone,'Save & exit').tap()
  await button(phone,'Continue game').waitFor()
  await silence(phone)

  // With music off, each effect can be heard in isolation. One coin falls
  // onto the stationary hero after two seconds. Moving right after the test
  // jump reaches the friend on the first ledge, triggering a separate jingle.
  phase='listen for a coin pickup with effects only'
  const fx=structuredClone(original)
  fx.title='Garden sound check'
  fx.audio='effects'
  Object.assign(fx.objects.find(o=>o.id==='prize1'),{x:80,y:32,vy:6})
  Object.assign(fx.objects.find(o=>o.id==='goal'),{x:140,y:406})
  Object.assign(fx.objects.find(o=>o.id==='signal'),{x:140,y:361})
  const fxGame=await create(fx)
  await page.bringToFront()
  await page.goto('/studio/'+fxGame.id)
  await button(page,'Play preview').click()
  await playing(page)
  await silence(page)
  await sound(page)
  await page.locator('output[aria-label="Score"]',{hasText:/^10$/}).waitFor()
  await silence(page)
  phase='listen for an actual jump with effects only'
  await page.keyboard.press('ArrowUp')
  await sound(page)
  await silence(page)
  phase='hear a separate victory jingle'
  const landed=Number(await page.getByTestId('game').getAttribute('data-tick'))+31
  await page.waitForFunction(tick=>Number(document.querySelector('[data-testid=game]')?.dataset.tick)>=tick,landed)
  await page.keyboard.down('ArrowRight')
  await page.getByText('You win!',{exact:true}).waitFor()
  await page.keyboard.up('ArrowRight')
  await sound(page)
  await button(page,'Stop preview').click()
  await silence(page)
  assert.equal(calls,1)
  assert.equal(errors,0)
  assert.equal(blocked,0)
  console.log('Passed offline Studio audio. One simulated discussion, local edit, audible music, mute, coin, jump, victory, cleanup, save, publish and mobile pause/resume.')
}catch(error){
  throw Error('Studio audio test failed during '+phase,{cause:error})
}finally{
  await browser?.close()
  await local.dispose()
}
