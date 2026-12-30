import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { Miniflare, Response, convertV4MiniflareOptions } from 'miniflare'
import {restingTick} from './studio-controls.mjs'

// Use the real platformer expansion, both Workers and an isolated SQLite
// database. The one simulated discussion must be the only model request.
const bundle = buildSync({ entryPoints:['server/platformer.ts'], bundle:true, format:'esm', write:false })
const { expandPlatformer } = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const original = expandPlatformer({
  kind:'platformer', title:'Giovanni in Rescue garden', heroName:'Giovanni',
  theme:'garden', route:'terraces', heroColor:'orange', pickup:'coin', hazard:'spikes',
  key:'required', goal:'rescue', seconds:60, lives:3,
})
assert(!('style' in original))
const smooth = { ...original, style:'smooth' }
const prompt = 'vreau o grafica mai buna. Mi se pare tot prea pixelat'
const reply = 'Îți propun o grafică mai curată, mai puțin pixelată, cu forme rotunjite într-o grădină luminată de lună. Păstrăm platformele și regulile actuale.'
const login = { username:'local', password:randomUUID() }
const calls = []
let errors = 0
let blocked = 0
async function provider(req) {
  calls.push(req.url)
  assert.equal(req.url,'https://api.openai.com/v1/responses')
  assert.equal(req.method,'POST')
  assert.equal(req.headers.get('authorization'),'Bearer local-style-fixture')
  assert(!req.headers.has('cookie'))
  const body = await req.json()
  assert.equal(body.text.format.name,'jotcade_discuss_v1')
  assert.equal(body.store,false)
  const input = JSON.parse(body.input)
  assert.equal(input.request,prompt)
  assert.equal(input.current.title,original.title)
  assert.equal(calls.length,1,'A graphics-only edit must not request another generation.')
  return Response.json({
    status:'completed', usage:{input_tokens:1000,output_tokens:60},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({reply})}]}],
  })
}

const common = { modules:true, compatibilityDate:'2026-03-01' }
const options = workers => convertV4MiniflareOptions({host:'127.0.0.1',port:0,https:true,cf:false,workers})
const local = new Miniflare(options([{...common,name:'site',script:'export default { fetch() { return Response.error() } }'}]))
const button = (page,name) => page.getByRole('button',{name,exact:true})
const poster = '#pane-preview .screen-poster .world-art canvas'
const board = '[data-testid=game]'
const waitForTick = (page,tick) => page.waitForFunction(({board,tick}) =>
  Number(document.querySelector(board)?.dataset.tick) >= tick,{board,tick})
async function capture(page, name) {
  await page.evaluate(() => document.fonts.ready)
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await page.screenshot({path:'.tmp/style-'+name+'.png',animations:'disabled'})
}

// Verify the actual canvas, independent of badges, overlay text and screenshot
// dimensions. Compare the same downsampled area of both rendered covers.
async function painted(page, selector, hd) {
  await page.waitForFunction(({selector,hd}) => {
    const node = document.querySelector(selector)
    return node?.clientWidth > 0 && (hd ? node.width>=1600 && node.height>=960 : node.width===800) &&
      node.getContext('2d').getImageData(node.width/2,node.height/2,1,1).data[3]===255
  },{selector,hd})
  if (hd) assert(!await page.locator(selector).evaluate(node =>
    ['pixelated','crisp-edges'].includes(getComputedStyle(node).imageRendering)))
}
async function cover(page,hd) {
  await painted(page,poster,hd)
  const [preview,chat] = await Promise.all([page.locator(poster).boundingBox(),page.locator('.chat-compose, .chat-review').boundingBox()])
  assert(preview && chat && preview.x>=chat.x+chat.width && preview.width>300,'Preview must be to the right of Studio chat.')
  return page.locator(poster).evaluate(canvas => {
    const tiny=document.createElement('canvas')
    tiny.width=160
    tiny.height=96
    const ctx=tiny.getContext('2d')
    ctx.drawImage(canvas,0,0,tiny.width,tiny.height)
    return [...ctx.getImageData(0,0,tiny.width,tiny.height).data]
  })
}

let browser
let phase='boot local Workers'
try {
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
      durableObjects:{STUDIO:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'style'}},
      serviceBindings:{GENERATOR:'ai'},
      outboundService:()=>{blocked++;return new Response(null,{status:403})},
    },
    {
      ...common,name:'ai',compatibilityFlags:['nodejs_compat'], scriptPath:'.tmp/worker-ai/ai.js',
      bindings:{STAGING_TEST_MODE:'open',OPENAI_API_KEY:'local-style-fixture'},
      durableObjects:{PREVIEW_QUOTA:{className:'StagingQuota',useSQLite:true,unsafeUniqueKey:'style-q'}},
      outboundService:provider,
    },
  ]))
  assert.equal((await local.ready).origin,origin)
  if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
    process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  }
  const {chromium}=await import('playwright')
  browser=await chromium.launch()
  async function setup(phone=false) {
    const context=await browser.newContext({
      baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',
      ...(phone ? {viewport:{width:390,height:844},isMobile:true,hasTouch:true} :
        {viewport:{width:1440,height:960},httpCredentials:{...login,origin,send:'always'}}),
    })
    context.setDefaultTimeout(18000)
    context.on('weberror',()=>errors++)
    await context.route('**/*',route=>{
      if (new URL(route.request().url()).origin===origin) return route.continue()
      blocked++
      return route.abort()
    })
    return context.newPage()
  }
  const page=await setup()
  const api=async(path,data,client=page)=>{
    const res=await client.request.fetch(path,{
      ...(data ? {method:'POST',headers:{Origin:origin},data} : {}),maxRedirects:0,
    })
    assert.equal(res.status(),200)
    return res.json()
  }
  phase='create and publish the original pixel art game'
  await api('/api/signup',{username:'gardenmaker',password:randomUUID()})
  assert.equal((await api('/api/preview')).unlimited,true)
  const draft={config:original,title:original.title,description:original.description,prompt:'A one minute garden platformer'}
  const {game}=await api('/api/games',{draft})
  const path='/api/games/'+game.id
  const read=async()=> (await api(path)).game
  const publish=async(version,expectedRelease)=> (await api(path+'/publish',{version,visibility:'unlisted',expectedRelease})).game.live
  const first=await publish(1,null)
  assert.match(first.path,/^\/play\/u\/[a-f0-9]{32}$/)

  phase='save an anonymous game on the original release'
  const phone=await setup(true)
  assert.equal((await phone.goto(first.path)).status(),200)
  await button(phone,'Play now').tap()
  await waitForTick(phone,6)
  await button(phone,'Pause').tap()
  await button(phone,'Save & exit').waitFor()
  const savedTick=await restingTick(phone)
  await button(phone,'Save & exit').tap()
  await button(phone,'Continue game').waitFor()

  phase='discuss the pixelated look'
  await page.bringToFront()
  const submissions=[]
  page.on('response',res=>{
    if (res.url()===origin+'/api/preview' && res.request().method()==='POST') submissions.push(res)
  })
  assert.equal((await page.goto('/studio/'+game.id)).status(),200)
  const composer=page.getByRole('textbox',{name:'Message Jotcade AI',exact:true})
  await composer.fill(prompt)
  await button(page,'Send').click()
  await page.getByText(reply,{exact:true}).waitFor()
  assert.equal(await composer.inputValue(),'')
  assert.equal(calls.length,1)
  assert.equal(submissions.length,1)
  assert((await submissions[0].json()).receipt.tokens>0)
  const before=await cover(page,false)
  await capture(page,'before')

  phase='preview the discussed style without another model request'
  await button(page,'Generate changes').click()
  await button(page,'Apply changes').waitFor()
  const after=await cover(page,true)
  const delta=after.filter((value,i)=>Math.abs(value-before[i])>12).length/after.length
  assert(delta>0.01,'HD preview must visibly differ from the original at the same display size.')
  assert.equal(calls.length,1)
  await capture(page,'after')
  assert.deepEqual((await read()).config,original)

  phase='play and discard the proposed style'
  await button(page,'Play preview').click()
  await waitForTick(page,4)
  await painted(page,board,true)
  const start=Number(await page.getByTestId('game').getAttribute('data-tick'))
  await page.keyboard.press('Space')
  await waitForTick(page,start+9)
  await capture(page,'playing')
  await button(page,'Stop preview').click()
  await button(page,'Discard').click()
  await composer.waitFor()
  assert.deepEqual(await cover(page,false),before)
  const unchanged=await read()
  assert.equal(unchanged.version,1)
  assert.deepEqual(unchanged.config,original)

  phase='compare art styles directly in Preview without a model call'
  await button(page,'Smooth HD').click()
  await button(page,'Apply changes').waitFor()
  assert.deepEqual(await cover(page,true),after)
  await button(page,'Pixel art').click()
  await composer.waitFor()
  assert.deepEqual(await cover(page,false),before)
  assert.equal(calls.length,1)

  phase='apply a direct style request and verify the saved revision'
  await composer.fill(prompt)
  await button(page,'Generate changes').click()
  await button(page,'Apply changes').waitFor()
  await painted(page,poster,true)
  const [saved]=await Promise.all([
    page.waitForResponse(res=>res.url()===origin+path && res.request().method()==='POST'),
    button(page,'Apply changes').click(),
  ])
  assert.equal(saved.status(),200)
  const edited=await read()
  assert.equal(edited.version,2)
  assert.deepEqual(edited.config,smooth)
  assert.deepEqual(edited.live,unchanged.live)
  for (const res of submissions.slice(1)) {
    assert.equal(res.status(),200)
    const data=await res.json()
    assert.equal(data.receipt?.tokens??0,0)
    assert.equal(data.receipt?.costMicros??0,0)
  }
  assert.equal(calls.length,1)

  phase='publish unchanged gameplay and restore the original anonymous save on mobile'
  const second=await publish(2,first.number)
  assert.equal(second.path,first.path)
  assert.equal(second.number,first.number+1)
  assert.equal(second.compatibility,first.compatibility)
  const {releases}=await api(path+'/releases')
  assert.equal(releases[0].gameplayChanged,false)
  assert.deepEqual(releases[1].snapshot.config,original)
  const published=(await api('/api'+second.path,undefined,phone)).game
  assert.deepEqual(published.config,smooth)
  assert(!('prompt' in published) && !JSON.stringify(published).includes(reply))
  await phone.bringToFront()
  await phone.reload()
  await button(phone,'Continue game').tap()
  await button(phone,'Resume').waitFor()
  assert.equal(Number(await phone.getByTestId('game').getAttribute('data-tick')),savedTick)
  await button(phone,'Resume').tap()
  await waitForTick(phone,savedTick+4)
  await painted(phone,board,true)
  await button(phone,'Action').tap()
  await waitForTick(phone,savedTick+13)
  await capture(phone,'phone')
  assert.equal(errors,0)
  assert.equal(blocked,0)
  assert.equal(calls.length,1)
  console.log('Passed offline Studio graphics test. Smooth preview, discard, apply, versioning and anonymous mobile resume. One discussion call.')
} catch (error) {
  const line=error.stack?.match(/studio-style-local\.mjs:(\d+)/)?.[1]??'?'
  throw Error('Studio graphics test failed during '+phase+' at line '+line+' ('+error.name+')')
} finally {
  await browser?.close()
  await local.dispose()
}
