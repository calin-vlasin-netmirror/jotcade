// Explicit, single-attempt staging check. Never called by the normal test suite.
import assert from 'node:assert/strict'
import {openCreateOptions} from './studio-controls.mjs'
import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { isDeepStrictEqual } from 'node:util'

const ideas = {
  stars:'Vreau un joc 2D în spațiu, cu fundal violet. Mișc o navă turcoaz în toate cele patru direcții cu săgețile și colectez trei stele aurii fixe, răspândite pe ecran. La contact, steaua dispare și primesc un punct. La 3 puncte câștig. Fără inamici.',
  catch:'Move a bright green paddle left and right at the bottom of a neon arcade. Catch one falling diamond at a time for one point. After a catch or a miss it falls again from a random position at the top. Win at five points. No enemies.',
  shooter:'Control a spaceship along the bottom with left and right arrows. Hold Action to shoot upwards. An enemy drone moves back and forth horizontally. Each hit scores one point and the drone keeps moving. Win after three hits.',
}
const [live,scenario,run,...other]=process.argv.slice(2)
assert(live==='--live' && Object.hasOwn(ideas,scenario) && /^[a-z0-9-]{1,24}$/.test(run??'') && !other.length,
  'Specify --live, a scenario (stars, catch or shooter) and a unique run label. One paid staging attempt.')
mkdirSync('.tmp',{recursive:true})
const path='.tmp/real-2d-'+run
const file=path+'.report.json'
assert(!existsSync(file),'This run label has already been used. Check the report before making a new request.')
const origin='https://staging.jotcade.com'
const prompt=ideas[scenario]
const {username,password}=JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
const account={username:'check_'+randomBytes(6).toString('hex'),password:randomUUID()}
const report={scenario,date:new Date().toISOString(),posts:0}
const save=()=>writeFileSync(file,JSON.stringify(report,null,2))
if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const browser=await chromium.launch()
const context=await browser.newContext({baseURL:origin,httpCredentials:{username,password,origin,send:'always'}})
let phase='preflight',registered=false
const request=async(url,data)=>{
  const res=await context.request.fetch(url,{method:data?'POST':'GET',maxRedirects:0,
    headers:{Origin:origin},data})
  if(!res.ok())throw Error('HTTP '+res.status())
  return res
}
const button=(page,name)=>page.getByRole('button',{name,exact:true})
try{
  const state=await (await request('/api/preview')).json()
  assert(state.enabled && state.remaining>0,'No shared allowance available')
  phase='account'
  await request('/api/signup',account)
  registered=true
  const page=await context.newPage()
  page.setDefaultTimeout(20000)
  await page.route('**/api/preview',async route=>{
    const req=route.request()
    if(req.method()==='GET')return route.continue()
    if(req.method()!=='POST' || req.url()!==origin+'/api/preview' || report.posts!==0 ||
        !isDeepStrictEqual(req.postDataJSON(),{prompt,mode:'world'}))return route.abort()
    report.posts++
    save()
    await route.continue()
  })
  phase='open Custom 2D'
  await page.goto('/')
  await button(page,'Log out').waitFor()
  await page.getByLabel('Game idea').fill(prompt)
  await openCreateOptions(page)
  assert.equal(await button(page,'Custom 2D').getAttribute('aria-pressed'),'true')
  const generate=button(page,'Generate with OpenAI')
  await generate.waitFor()
  assert(await generate.isEnabled())
  phase='generate'
  writeFileSync(file,JSON.stringify(report),{flag:'wx'})
  const waiting=page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:85000})
  await generate.click()
  const res=await waiting
  const data=await res.json()
  Object.assign(report,{status:res.status(),tokens:data.receipt?.tokens??null,costMicros:data.receipt?.costMicros??null,
    remaining:data.remaining,personalRemaining:data.personalRemaining})
  if(!res.ok()&&typeof data.error==='string'&&data.error.length<=240&&!/[<>]/.test(data.error))report.error=data.error
  save()
  console.log(JSON.stringify(report))
  assert(res.ok()&&report.posts===1&&data.config?.kind==='world')
  writeFileSync(path+'.json',JSON.stringify(data.config,null,2))
  assert(Number.isSafeInteger(report.costMicros)&&report.costMicros>=0&&report.costMicros<=50000)
  phase='verify preview'
  await page.getByText('Private preview',{exact:true}).waitFor()
  await button(page,'Save game').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]+$/)
  const project='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  const {game}=await (await request(project)).json()
  assert(game.version===1&&game.prompt===prompt&&isDeepStrictEqual(game.config,data.config))
  phase='publish unlisted'
  const {game:release}=await (await request(project+'/publish',{version:1,visibility:'unlisted'})).json()
  report.published=true
  const visitor=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
  const mobile=await visitor.newPage()
  mobile.setDefaultTimeout(20000)
  await mobile.route('**/*',route=>new URL(route.request().url()).origin===origin&&route.request().method()==='GET'?route.continue():route.abort())
  phase='public game'
  const info=await (await visitor.request.get(origin+'/api'+release.live.path)).json()
  assert(isDeepStrictEqual(info.game.config,data.config)&&!JSON.stringify(info).includes(prompt))
  await mobile.goto(origin+release.live.path)
  await button(mobile,'Play now').tap()
  await mobile.waitForFunction(()=>Number(document.querySelector('[data-testid=game]')?.dataset.tick)>4)
  await mobile.getByTestId('game').screenshot({path:path+'.png'})
  report.anonymous=true
  phase='win and replay'
  const result=spawnSync(process.execPath,['scripts/world-replay.mjs',path+'.json'],{windowsHide:true,timeout:30000,stdio:'pipe'})
  assert.equal(result.status,0)
  const victory=JSON.parse(readFileSync(path+'.tape.json','utf8'))
  report.win={status:victory.status,tick:victory.tick,score:victory.score}
  assert(victory.status==='won' && victory.score===(scenario==='catch'?5:3))
  console.log('Unlisted game playable anonymously on mobile. Winning replay verified.',report.win)
  phase='complete'
}catch(error){
  console.error('Stopped during',phase,error.name,error.stack?.match(/world-generation.mjs:(\d+)/)?.[1],
    /^HTTP \d+$/.test(error.message)?error.message:'')
  process.exitCode=1
}finally{
  if(registered){
    try{
      await request('/api/account/delete',{password:account.password})
      report.removed=true
      console.log('Removed temporary creator.')
    }catch{console.error('Temporary creator cleanup failed.');process.exitCode=1}
  }
  if(report.posts) {report.phase=phase;save()}
  await browser.close()
}
