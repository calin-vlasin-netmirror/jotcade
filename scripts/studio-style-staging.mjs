// Deploy verification for presentation settings. Optional chat checks only
// submit a single known local edit for a private, disposable game.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { buildSync } from 'esbuild'
import { isDeepStrictEqual } from 'node:util'
import { monitorOutput,sound,silence } from './audio-meter.mjs'

const origin='https://staging.jotcade.com'
const {username,password}=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const creator={username:'art_'+randomBytes(6).toString('hex'),password:randomUUID()}
const audio=process.argv.includes('--audio')
const verifyPrompt=audio || process.argv.includes('--chat')
const prompt=audio ? 'adaugarea de muzica cum am povestit - si feedback pentru jucator cand ia ceva sa u cand sre' :
  'vreau o grafica mai buna. Mi se pare tot prea pixelat'
const data=buildSync({entryPoints:['server/platformer.ts'],format:'esm',bundle:true,write:false})
const {expandPlatformer}=await import('data:text/javascript;base64,'+Buffer.from(data.outputFiles[0].contents).toString('base64'))
const config=expandPlatformer({kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',theme:'garden',
  route:'terraces',seconds:60,goal:'rescue',lives:3,key:'none',pickup:'coin',hazard:'spikes',heroColor:'orange'})
if (audio)config.style='smooth'
const expected=audio ? {...config,audio:'both'} : {...config,style:'smooth'}
const draft={title:config.title,description:config.description,config,prompt:'An original garden rescue platformer.'}
if (!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers')) {
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
}
const {chromium}=await import('playwright')
const browser=await chromium.launch({args:['--autoplay-policy=document-user-activation-required']})
const context=await browser.newContext({baseURL:origin,serviceWorkers:'block',
  httpCredentials:{origin,username,password,send:'always'},viewport:{width:1512,height:980}})
let registered=false,blocked=0,errors=0,phase='preflight'
const read=async(path,payload)=>{
  const res=await context.request.fetch(path,{method:payload?'POST':'GET',headers:{Origin:origin},data:payload,maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),200)
  return res.json()
}
try {
  assert((await read('/api/preview')).unlimited)
  phase='account'
  await read('/api/signup',creator)
  registered=true
  const {game}=await read('/api/games',{draft})
  const path='/api/games/'+game.id
  if(audio)await context.addInitScript(monitorOutput)
  const page=await context.newPage()
  page.setDefaultTimeout(16000)
  page.on('pageerror',()=>errors++)
  let submitted=false
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if (url.origin===origin && (req.method()==='GET' || (req.method()==='POST' && url.pathname===path)))return route.continue()
    if(verifyPrompt && !submitted && req.method()==='POST' && req.url()===origin+'/api/preview'){
      const input=req.postDataJSON()
      if(input.projectId===game.id && input.version===1 && input.chat?.action==='build' && input.prompt===prompt){
        submitted=true
        return route.continue()
      }
    }
    blocked++
    return route.abort()
  })
  const button=name=>page.getByRole('button',{name,exact:true})
  phase='open original'
  await page.goto('/studio/'+game.id)
  const view=page.locator('.screen-poster canvas')
  await view.waitFor()
  if(!audio){
    assert.equal(await button('Pixel art').getAttribute('aria-pressed'),'true')
    phase='smooth art'
    await button('Smooth HD').click()
    await button('Apply changes').waitFor()
    await page.waitForFunction(()=>document.querySelector('.screen-poster canvas')?.width>=1600)
    await page.screenshot({path:'.tmp/style-live.png'})
  }
  assert.equal((await read(path)).game.version,1)
  if(verifyPrompt){
    phase='presentation request in Romanian'
    if(!audio)await button('Discard').click()
    await page.getByRole('textbox',{name:'Message Jotcade AI',exact:true}).fill(prompt)
    const [result]=await Promise.all([
      page.waitForResponse(r=>r.request().method()==='POST' && r.url()===origin+'/api/preview'),
      button('Generate changes').click(),
    ])
    assert.equal(result.status(),200)
    const data=await result.json()
    assert.equal(data.local,true)
    assert.equal(data.receipt?.costMicros??0,0)
    assert.deepEqual(data.config,expected)
    await button('Apply changes').waitFor()
    assert.equal(await button('Smooth HD').getAttribute('aria-pressed'),'true')
    await page.waitForFunction(()=>{
      const poster=document.querySelector('.screen-poster canvas')
      return poster?.width>=1600 && poster.getContext('2d').getImageData(200,200,1,1).data[3]===255
    })
    await page.screenshot({path:audio?'.tmp/audio-live-chat.png':'.tmp/style-live-chat.png'})
    console.log('Romanian prompt passed on staging. Server confirmed local edit without OpenAI.')
  }
  phase='apply'
  const [response]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST' && r.url()===origin+path),
    button('Apply changes').click()])
  assert.equal(response.status(),200)
  await button('Apply changes').waitFor({state:'hidden'})
  const saved=(await read(path)).game
  assert.equal(saved.version,2)
  assert.equal(saved.live,null)
  assert(isDeepStrictEqual(saved.config,expected))
  phase='reload and play'
  await page.reload()
  await button('Play preview').waitFor()
  assert.equal(await button('Smooth HD').getAttribute('aria-pressed'),'true')
  await button('Play preview').click()
  await page.waitForFunction(()=>Number(document.querySelector('canvas[data-tick]')?.dataset.tick)>4)
  const screen=page.getByTestId('game')
  assert(await screen.evaluate(node=>node.width>=1600 && getComputedStyle(node).imageRendering==='auto'))
  if(audio){
    phase='audio playback and mute'
    await sound(page)
    await button('Mute sound').click()
    await silence(page)
    await button('Unmute sound').click()
    await sound(page)
  }else await screen.screenshot({path:'.tmp/style-live-game.png'})
  await button('Stop preview').click()
  if(audio)await silence(page)
  await page.setViewportSize({width:360,height:740})
  await page.getByRole('tab',{name:'Preview'}).click()
  await button('Smooth HD').waitFor()
  if(audio){
    phase='mobile preview audio'
    await button('Play preview').click()
    await sound(page)
    await page.screenshot({path:'.tmp/audio-live-mobile.png'})
    await button('Stop preview').click()
    await silence(page)
    console.log('Audio output passed on desktop and mobile viewport, including mute, unmute and exit.')
  }
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await button('Pixel art').click()
  await page.getByRole('tab',{name:'Chat'}).click()
  await button('Discard').click()
  assert.equal((await read(path)).game.version,2)
  assert.equal(errors+blocked,0)
  console.log('Passed staging art styles. Smooth HD, save v2, reload, embedded play, mobile comparison and discard. No AI request or publication.')
} catch(error) {
  process.exitCode=1
  console.error('Failed during',phase,error.name,error.stack?.match(/studio-style-staging.mjs:(\d+)/)?.[1])
} finally {
  try {
    if(registered){
      await read('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed.')
    }
  } finally { await browser.close() }
}
