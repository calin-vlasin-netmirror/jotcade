// Runs against local Workers by default. --staging --metered makes a plan and two real builds.
import assert from 'node:assert/strict'
import {openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync,existsSync} from 'node:fs'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const live=process.argv.includes('--staging')
assert.equal(live,process.argv.includes('--metered'))
const issues=[],calls=[]
const first='Creează jocul 2D Solar Drop. În init s.x=90. Mișcă bila cu săgețile stânga și dreapta. Câștigă la x >= 700. Desenează bila albastră #2266ff.'
// A strictly visual request now pins the original update script. In the
// regression fixture request a real mechanic too, so the saved check still
// catches an update that breaks Right before the candidate can be committed.
const second=live?'Schimbă numai culoarea bilei în #ff7722. Păstrează s.x=90 în init și comenzile.':
  'Schimbă bila în #ff7722 și permite mișcare spre stânga. Păstrează s.x=90 și deplasarea la dreapta.'
const brief='Două etape, un joc original, fără sunet.\n1. '+first+'\n2. '+second
let regress=false
function fixture(body){
  const name=body.text.format.name
  calls.push(name)
  if(name==='jotcade_plan_v1')return {reply:'1. '+first+' | draw: scena de început arată bila albastră fără input, după 1 tick\n2. '+second+' | visible #ff7722'}
  if(name==='jotcade_review_v1')return {checks:[{requirement:'Move right',status:'matched',evidence:'The ball moves right.'}],problems:[],tests:[]}
  // A correction of a saved game is a small edit of its files, not a new program.
  if(name==='jotcade_incremental_v1'){
    const {files}=JSON.parse(body.input),swap=(id,before,after)=>{
      assert(files.find(f=>f.id===id)?.source.includes(before),id+' without '+before)
      return {id,line:0,before,after}
    }
    return {result:'patch',more:false,edits:[swap('draw','#2266ff','#ff7722'),
      ...(regress?[swap('update','if(i.right)s.x+=4;','if(i.left)s.x+=4;')]:[])]}
  }
  assert.equal(name,'jotcade_program_v1')
  const {current}=JSON.parse(body.input)
  return {result:'project',format:'2d',title:'Solar Drop',objective:'Use arrows to reach the far side.',memory:'Keep the ball in view.',
    init:['s.x=90;'],update:[regress?'if(i.left)s.x+=4;if(s.x>=700)win();':'if(i.right)s.x+=4;if(i.left)s.x-=4;if(s.x>=700)win();'],
    draw:["clear('#080833');circle(s.x,210,25,'"+(current?'#ff7722':'#2266ff')+"');circle(700,210,14,'#ffbb33');"],modules:[]}
}
// The fast release gate tests the exact frontend prepared by build:staging.
// Never pair an old scratch UI from a previous run with fresh validators.
async function offline(){
  const isolated=process.argv.includes('--isolated')
  const dir=isolated?'.tmp/dev50-retry':'.tmp/dev50'
  const fast=!isolated&&process.argv.includes('--fast')&&existsSync('dist-staging/index.html')
  const assetDirectory=fast?'dist-staging':dir+'-site',outdir=dir+'-workers'
  if(!fast){
    const {build}=await import('vite')
    await build({mode:'staging',envDir:false,logLevel:'error',build:{outDir:assetDirectory,emptyOutDir:false}})
  }
  const {buildSync}=await import('esbuild')
  buildSync({entryPoints:['server/staging/ai.ts','server/staging/site.ts'],bundle:true,format:'esm',outdir,external:['node:*','cloudflare:*']})
  return creativeLocal(fixture,issues,{assetDirectory,siteBundle:outdir+'/site.js',aiBundle:outdir+'/ai.js'})
}
const {origin,login,local}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await offline()
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const user={username:'dev_'+randomUUID().slice(0,8),password:randomUUID()}
let browser,page,created=false,cost=0
const button=name=>page.getByRole('button',{name,exact:true})
const panel=()=>page.getByRole('dialog',{name:'Manual steps'})
async function api(path,data){
  const r=await page.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRedirects:0,maxRetries:0})
  assert(r.ok(),path+' '+r.status())
  return r.json()
}
async function waitFor(selector){
  await panel().locator(selector+', [role=alert]').first().waitFor({timeout:live?320000:32000})
  if(await panel().getByRole('alert').count())throw Error(await panel().getByRole('alert').textContent())
}
try{
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined),args:['--enable-unsafe-swiftshader']})
  page=await browser.newPage({baseURL:origin,viewport:{width:1350,height:865},serviceWorkers:'block',ignoreHTTPSErrors:!live,httpCredentials:{...login,origin,send:'always'}})
  page.setDefaultTimeout(16000)
  page.on('pageerror',e=>issues.push(e.message))
  page.on('response',async r=>{
    if(r.request().method()==='POST'&&r.url()===origin+'/api/preview'){
      const data=await r.json().catch(()=>({})),micros=(data.usage??data.receipt)?.costMicros??0
      console.log('Generation service',r.status(),micros,'micro USD',data.error??'')
      cost+=micros
    }
  })
  await api('/api/signup',user);created=true
  await page.goto('/studio')
  const composer=page.getByRole('textbox',{name:'Message Jotcade AI'})
  if(!live){
    const long='Creează un FPS 3D. Soldatul trebuie să ajungă în camera de comandă. '.repeat(36).slice(0,1536)
    await composer.fill(long)
    await openStudioTool(page,button('Manual steps'))
    await panel().getByText(/Shorten this brief by 336 characters/).waitFor()
    assert(await button('Plan with AI').isDisabled())
    assert.equal(await panel().getByLabel(/Project brief/).inputValue(),long.trim())
    await button('Use full prompt in Creative').click()
    assert.equal(await composer.inputValue(),long)
    assert.equal(calls.length,0)
    await composer.fill('')
  }
  await openStudioTool(page,button('Manual steps'))
  await panel().getByLabel(/Project brief/).fill(brief)
  await button('Plan with AI').click()
  await waitFor('[aria-label="Step 1"]')
  const steps=panel().locator('.dev-step')
  assert((await steps.count())>=2)
  console.log('AI plan steps',await steps.count())
  if(!live){
    const test=panel().getByLabel('Test 1',{exact:true})
    assert.equal(await test.inputValue(),'draw')
    await panel().getByText('Manual review in Preview').waitFor()
    await button('Remove review note').click()
    await test.fill('draw: scena de început arată bila albastră')
    await button('Build next step').click()
    await panel().getByRole('alert').waitFor()
    assert.equal(calls.length,1)
    await panel().getByRole('button',{name:/Move description to manual review/}).click()
    assert.equal(await test.inputValue(),'draw')
  }
  while(await steps.count()>2)await steps.last().getByRole('button',{name:'Remove'}).click()
  // Review the AI plan and set exact, language-independent acceptance criteria.
  for(const [i,v] of [first,second].entries()){
    await panel().getByLabel('Step '+(i+1),{exact:true}).fill(v)
    await panel().getByLabel('Test '+(i+1),{exact:true}).fill(i?'visible #ff7722':'right 10: state.x > 90')
  }
  if(!live){
    regress=true
    const buildsSent=[]
    await page.route('**/api/preview',route=>{
      const r=route.request()
      if(r.method()!=='POST'||r.postDataJSON().chat?.action!=='build')return route.continue()
      buildsSent.push(r.postDataJSON())
      if(buildsSent.length===1)return route.fulfill({status:422,json:{diagnostic:'syntax',error:'One file did not parse.'}})
      return route.continue()
    })
    await button('Build all & save').click()
    await panel().getByRole('alert').filter({hasText:'One file did not parse'}).waitFor()
    assert(await button('Build all & save').isDisabled())
    assert(await button('Build next step').isDisabled())
    assert.equal(buildsSent.length,1)
    const previous=buildsSent[0]
    await page.route('**/api/studio-chat/'+previous.chat.thread,route=>
      route.fulfill({json:{messages:[],cursor:previous.chat.after+2}}),{times:1})
    await button('Fix & retry step 1').click()
    await panel().getByRole('alert').filter({hasText:'No generation used'}).waitFor()
    assert.equal(buildsSent.length,1)
    await button('Fix & retry step 1').click()
    await panel().getByRole('alert').filter({hasText:'Check 1 failed'}).waitFor()
    assert.deepEqual(buildsSent,[previous,{...previous,chat:{...previous.chat,repair:'playtest_rules'}}])
    assert.equal((await api('/api/studio-chat/'+previous.chat.thread)).recovery,undefined)
    assert.equal((await api('/api/studio-chat/'+randomUUID())).resumeThread,undefined)
    assert.match(await panel().getByRole('alert').textContent(),/Check 1 failed/)
    assert.equal((await api('/api/games')).games.length,0)
    const retry=button('Recheck & save · no AI')
    assert(await retry.isDisabled())
    const check=panel().getByLabel('Test 1',{exact:true})
    const goal=panel().getByLabel('Step 1',{exact:true})
    const attempts=calls.length
    await check.fill('right 10: state.name == 1')
    await retry.click()
    await panel().getByRole('alert').filter({hasText:'missing number'}).waitFor()
    assert.match(await panel().getByRole('alert').textContent(),/state\.x/)
    assert.equal(calls.length,attempts)
    assert.equal((await api('/api/games')).games.length,0)
    await goal.fill('Start with a different objective.')
    assert.equal(await retry.count(),0)
    await goal.fill(first)
    regress=false
    await button('Build all & save').click()
    await panel().getByRole('alert').filter({hasText:'missing number'}).waitFor()
    const builds=calls.length
    await check.fill('')
    assert(await retry.isDisabled())
    await check.fill('right 10: state.x > 90')
    await page.setViewportSize({width:320,height:740})
    assert(await panel().evaluate(el=>el.scrollWidth<=el.clientWidth+1))
    await retry.click()
    await waitFor('button.primary:has-text("Open saved game")')
    assert.equal(calls.length,builds)
    assert.equal((await api('/api/games')).games[0].version,1)
    assert.equal(await retry.count(),0)
    await page.setViewportSize({width:1350,height:865})
    // A later step cannot replace or relax an earlier accepted check.
    regress=true
    await button('Build all & save').click()
    await panel().getByRole('alert').filter({hasText:'Check 1 failed'}).waitFor()
    assert.match(await panel().getByRole('alert').textContent(),/Step 2 broke a saved check/)
    assert.equal(await retry.count(),0)
    assert.equal((await api('/api/games')).games[0].version,1)
    assert(await button('Build all & save').isDisabled())
    assert.equal((await api('/api/studio-chat/'+buildsSent.at(-1).chat.thread)).recovery,undefined)
    regress=false
  }
  await button(live?'Build all & save':'Fix & retry step 2').click()
  await waitFor('.dev-step:nth-of-type(2) code')
  await button('Open saved game').waitFor()
  assert.equal(await panel().locator('.dev-step code').count(),2)
  await button('Open saved game').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const id=new URL(page.url()).pathname.split('/').at(-1)
  const path='/api/games/'+id
  const {game}=await api(path)
  assert.equal(game.version,2)
  assert.equal(game.live,null)
  const saved=await api(path+'/development')
  assert.equal(saved.revision,2)
  assert.deepEqual(saved.steps.map(t=>t.version),[1,2])
  assert.equal(saved.brief,brief)
  assert.match(saved.steps[0].evidence,/state.x = /)
  assert.match(saved.steps[1].evidence,/matching draw/)
  if(!live)assert.equal(saved.steps[0].review,'scena de început arată bila albastră')
  assert(!JSON.stringify(await api(path+'/history')).includes('matching draw'))
  await button('Play preview').click()
  await button('Stop preview').click()
  await page.setViewportSize({width:375,height:800})
  await page.getByRole('tab',{name:'Chat'}).click()
  const nextBrief='Adaugă o medalie la final.'
  if(!live)await composer.fill(nextBrief)
  await openStudioTool(page,button('Manual steps'))
  if(!live){
    await panel().getByText(/Your saved plan is open/).waitFor()
    const field=panel().getByLabel(/Project brief/)
    assert.equal(await field.inputValue(),brief)
    await button('Use Studio message as brief').click()
    assert.equal(await field.inputValue(),nextBrief)
    assert.equal((await api(path+'/development')).brief,brief)
    await field.fill(brief)
  }
  await button('Recheck saved steps').click()
  await panel().getByText(/Plan checked against/).waitFor()
  assert(await panel().evaluate(el=>el.scrollWidth<=el.clientWidth+1))
  await button('Save plan').click()
  await panel().getByText('Private plan saved.').waitFor()
  assert.equal((await api(path+'/development')).revision,3)
  if(!live){
    await panel().getByText('Convert a private copy').click()
    await button('Adapt view to 3D · no AI').click()
    await page.waitForURL(url=>!url.pathname.endsWith(id)&&url.pathname.startsWith('/studio/'))
    const copy=(await api('/api/games/'+new URL(page.url()).pathname.split('/').at(-1))).game
    assert.equal(copy.config.creative.format,'3d')
    assert.equal((await api(path)).game.version,2)
  }
  assert.deepEqual(issues,[])
  assert(cost>0)
  console.log('Verified private v2, automatic checks, replay, mobile and resume. Estimated micro USD',cost)
}catch(e){
  console.log('Issues',issues,'fixtures',calls,'cost micro USD',cost)
  if(page)await page.screenshot({path:'.tmp/developer-error.png'}).catch(()=>{})
  throw e
}finally{
  try{if(created){await api('/api/account/delete',{password:user.password});console.log('Temporary creator removed')}}
  finally{await browser?.close();await local?.dispose()}
}
