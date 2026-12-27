// Local integration only. Both Workers run with ephemeral SQLite storage in Miniflare.
// The site cannot send external requests. OpenAI responses come from the fixture below.
import assert from 'node:assert/strict'
import {chooseQuickBuild,assertCreativeFormat,chooseGameType,openStudioTool,openCreateOptions} from './studio-controls.mjs'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { creativeLocal } from './creative-local.mjs'

const creator={username:'creative_'+randomUUID().slice(0,8),password:randomUUID()}
const request='Creează o misiune în care folosesc un comutator pentru a deschide o poartă și ies pe culoar. '+
  'Buncărul este iluminat cu lămpi portocalii și verzi. Include lăzi de provizii și o ieșire distinctă. '.repeat(6).trim()
const plan='1. Build the switch room.\n2. Power the gate to unlock the extraction point.'
const memory='Keep the relay as a single-use activator.'
const edit='Fă o regulă nouă. La prima săritură primesc muniție bonus.'
const convert='Păstrează harta și adaugă un mesaj când sar.'
const initial={
  result:'project',title:'Relay station',objective:'Use the switch and move forward to the exit.',memory,
  removeScenes:[],removeScripts:[],
  scenes:[{
    id:'relay',name:'Generator hall',texture:'metal',wall:'#516683',floor:'#253643',sky:'#0C1834',
    spawn:'4.5 6.5 0',
    map:['#########','#.......#','#.......#','####.####','#.......#','#.......#','#.......#','#########'],
    entities:[
      'box crate 2.5 4.5 #B27542 | Supply crate',
      'switch1 switch 4.5 5.5 #FFA044 | Power',
      'gate door 4.5 3.5 #FF8833 | Bulkhead',
      'lamp light 5.5 4.5 #FF8833 | Lamp',
      'beacon light 2.5 5.5 #2CCFEA | Beacon',
      'escape exit 4.5 1.5 #77EEA2 | Exit',
    ],removeEntities:[],
  }],
  scripts:[{id:'power',source:[
    'on use switch1 if powered == 0 -> set powered 1; open gate; color lamp #77EEA2; sound power; message Gate online',
    'on touch escape if powered == 1 -> win',
  ].join('\n')}],
}
const patch={result:'project',title:'',objective:'',memory:'',removeScenes:[],removeScripts:[],scenes:[],scripts:[]}
const replies=[]
let browser,local,origin,ctx,page,phase='start'
const issues=[]

function fixture(body) {
  assert.equal(body.store,false)
  assert(!body.input.includes(creator.username))
  const {request:prompt,current,converting,history,repair}=JSON.parse(body.input)
  const name=body.text.format.name
  replies.push(name)
  if(name==='jotcade_creative_chat_v1'){
    assert.equal(prompt,request)
    return {reply:'Use a powered relay to unlock the door.'}
  }
  if(name==='jotcade_plan_v1'){
    assert(history.some(turn=>turn.text===request))
    return {reply:plan}
  }
  if(name==='jotcade_review_v1'){
    const {format,observed}=JSON.parse(body.input)
    assert.equal(format,'fps')
    assert(observed.runs>0 && observed.ticks>0)
    const check=prompt===edit||prompt===convert ?
      {requirement:'Jump feedback',status:'matched',evidence:'The jump rule displays a message.'} :
      {requirement:'Power the gate',status:'matched',evidence:'Using the switch opens the gate.'}
    return {checks:[check],problems:[],tests:[]}
  }
  assert.equal(name,'jotcade_creative_v1')
  if(!current){
    assert(history.some(turn=>turn.text===plan))
    // First patch fails validation. A single repair should fix the mission script.
    if(!repair)return {...initial,scripts:[{id:'power',source:'on touch escape -> open missingGate'}]}
    assert(repair.diagnostic)
    return initial
  }
  assert(!repair)
  if(converting){
    assert.equal(prompt,convert)
    assert.equal(current.scenes[0].id,'bunker')
    return {...patch,scripts:[{id:'jump',source:'on jump -> message In the air'}]}
  }
  assert.equal(prompt,edit)
  assert.equal(current.memory,memory)
  return {...patch,scripts:[{id:'bonus',source:'on jump if rewarded == 0 -> set rewarded 1; ammo 5; message Bonus ammo'}]}
}

const api=async(path,data,context=ctx)=>{
  const res=await context.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),200,path+' '+res.status())
  return res.json()
}
const btn=(name,p=page)=>p.getByRole('button',{name,exact:true})
const grab=async(name,p=page)=>{
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflows')
  await p.screenshot({path:'.tmp/creative-'+name+'.png'})
}
async function turn(action,prompt) {
  if(prompt)await page.getByLabel('Message Jotcade AI').fill(prompt)
  if(action==='Build')await chooseQuickBuild(page)
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST'),
    action==='Plan'?openStudioTool(page,btn(action)):btn(action).click(),
  ])
  const data=await res.json()
  assert.equal(res.status(),200,data.error)
  assert.equal(data.messages.at(-1).action,action.toLowerCase())
  return data
}
const gamePath=async()=>{
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  return '/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
}
const play=async(p=page)=>{
  await p.locator('.creative-player[data-phase="running"]').waitFor()
  const canvas=p.getByTestId('creative-play')
  await p.waitForFunction(()=>Number(document.querySelector('.creative-board')?.dataset.tick)>2)
  const info=await canvas.evaluate(c=>({calls:Number(c.dataset.drawCalls),triangles:Number(c.dataset.triangles)}))
  assert(info.calls>0 && info.calls<500)
  assert(info.triangles>0 && info.triangles<600000)
  return canvas
}

async function run(){
  const workers=await creativeLocal(fixture,issues)
  local=workers.local
  origin=workers.origin
  const {login}=workers
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const {chromium}=await import('playwright')
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  const opts={baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block'}
  ctx=await browser.newContext({...opts,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960}})
  ctx.setDefaultTimeout(21000)
  await api('/api/signup',creator)
  page=await ctx.newPage()
  page.on('pageerror',e=>issues.push(e))

  phase='long prompt from Home'
  await page.goto('/')
  await page.getByLabel('Game idea').fill(request)
  await openCreateOptions(page)
  await btn('Open Creative Studio').click()
  await page.waitForURL(/\/studio[#?]/)
  assert.equal(await page.getByLabel('Message Jotcade AI').inputValue(),request)
  await chooseGameType(page,'FPS')
  phase='discuss, plan, build and repair'
  await turn('Discuss')
  await turn('Plan')
  await page.getByText('Implementation plan',{exact:true}).waitFor()
  await grab('plan')
  const first=await turn('Build')
  assert.equal(first.config.creative.memory,memory)
  assert.equal(replies.length,5)
  assert.equal(first.playtest.repairReason,'validation')
  const path=await gamePath()
  const original=(await api(path)).game
  assert.equal(original.prompt,request)
  assert.equal(original.live,null)
  phase='project overview'
  const report=page.getByTestId('playtest-report')
  await report.locator('summary').click()
  await report.getByText('Power the gate',{exact:true}).waitFor()
  await report.locator('summary').click()
  await page.getByLabel('Project files').click()
  await page.getByText(memory,{exact:true}).waitFor()
  await page.getByText('Project checks passed',{exact:true}).waitFor()
  phase='edit rules, play and win'
  const edited=await turn('Build',edit)
  assert.equal(edited.config.creative.scripts.length,2)
  await btn('Apply changes').waitFor()
  assert(!edited.playtest.repaired)
  await report.locator('summary').click()
  await report.getByText('Jump feedback',{exact:true}).waitFor()
  await report.locator('summary').click()
  assert.equal((await api(path)).game.version,1)
  await btn('Play preview').click()
  await play()
  await page.getByText(/Use · Power/).waitFor()
  await grab('preview')
  await page.keyboard.press('Space')
  await page.getByText('Bonus ammo',{exact:true}).waitFor()
  await page.keyboard.press('e')
  await page.getByText('Gate online',{exact:true}).waitFor()
  await page.keyboard.down('w')
  await page.locator('.creative-player[data-phase="won"]').waitFor()
  await page.keyboard.up('w')
  await btn('Stop preview').click()
  await btn('Apply changes').click()
  await btn('Apply changes').waitFor({state:'hidden'})
  assert.equal((await api(path)).game.version,2)

  phase='edit file and validate'
  await btn('Game settings').click()
  await btn('Files').click()
  await page.getByLabel('Project file',{exact:true}).selectOption('scripts/bonus.jot')
  await btn('Edit source').click()
  const code=page.getByLabel('File contents',{exact:true})
  const previous=await code.inputValue()
  await code.fill('on jump -> unknown')
  await btn('Check & apply').click()
  await page.getByRole('dialog').getByRole('alert').waitFor()
  await code.fill(previous.replace('Bonus ammo','Extra ammo'))
  await Promise.all([
    page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST'),
    btn('Check & apply').click(),
  ])
  const saved=(await api(path)).game
  assert.equal(saved.version,3)
  assert.match(saved.config.creative.scripts[1].source,/Extra ammo/)
  const [download]=await Promise.all([page.waitForEvent('download'),btn('Export JSON').click()])
  const bytes=readFileSync(await download.path())
  assert.deepEqual(JSON.parse(bytes),saved.config.creative)

  phase='import private copy on mobile'
  await page.setViewportSize({width:390,height:844})
  await page.goto('/studio')
  await chooseGameType(page,'Creative')
  await assertCreativeFormat(page,'auto')
  await btn('Try Blackout').waitFor()
  await grab('mobile-studio')
  await page.locator('.project-import input').setInputFiles({name:'station.json',mimeType:'application/json',buffer:bytes})
  await btn('Save private copy').click()
  const copy=await gamePath()
  assert.notEqual(copy,path)
  assert.deepEqual((await api(copy)).game.config.creative,saved.config.creative)
  await page.getByRole('tab',{name:'Preview'}).click()
  await btn('Play preview').click()
  await play()
  await grab('mobile-preview')
  await btn('Stop preview').click()

  phase='guest release with a creator support link'
  await api('/api/games/support',{provider:'ko-fi',handle:'sample_author'})
  const release=(await api(path+'/publish',{version:3,visibility:'unlisted',expectedRelease:null})).game.live
  const phone=await browser.newContext({...opts,viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  const guest=await phone.newPage()
  guest.on('pageerror',e=>issues.push(e))
  const published=(await api('/api'+release.path,undefined,phone)).game
  assert(!published.prompt)
  assert(!published.config.creative.memory)
  await guest.goto(release.path)
  const support=guest.getByRole('link',{name:/Support @/})
  assert.equal(await support.getAttribute('href'),'https://ko-fi.com/sample_author')
  await btn('Play now',guest).tap()
  await play(guest)
  await btn('Use',guest).tap()
  await guest.getByText('Gate online',{exact:true}).waitFor()
  await grab('guest',guest)
  await btn('Pause',guest).tap()
  await btn('Save & exit',guest).tap()
  await btn('Continue game',guest).waitFor()
  await guest.reload()
  await btn('Continue game',guest).tap()
  await btn('Resume',guest).tap()
  await play(guest)
  await btn('Jump',guest).tap()
  await guest.getByText('Extra ammo',{exact:true}).waitFor()
  await guest.setViewportSize({width:844,height:390})
  await grab('guest-landscape',guest)
  await phone.close()

  phase='convert existing classic maze'
  await page.setViewportSize({width:1440,height:960})
  await page.goto('/studio')
  await page.getByRole('button',{name:/Try Iron Bunker Maze/}).click()
  const maze=await gamePath()
  await btn('Creative').click()
  await turn('Build',convert)
  await report.getByText(/Proposed changes/).waitFor()
  assert((await api(maze)).game.config.scene3d.maze)
  await btn('Play preview').click()
  await play()
  await grab('conversion')
  await btn('Stop preview').click()
  await btn('Apply changes').click()
  await btn('Apply changes').waitFor({state:'hidden'})
  const updated=(await api(maze)).game
  assert.equal(updated.config.creative.scenes[0].map.length,17)
  assert(updated.config.creative.scripts.some(file=>file.id==='jump'))
  phase='free Blackout sample'
  await page.goto('/studio?mode=creative')
  await btn('Try Blackout').click()
  const sample=await gamePath()
  const example=(await api(sample)).game
  assert.equal(example.live,null)
  assert.equal(example.config.creative.scenes.length,2)
  await btn('Play preview').click()
  await play()
  await grab('blackout')
  assert.equal(replies.length,9)
  assert.equal(replies.filter(name=>name==='jotcade_review_v1').length,3)
  assert.deepEqual(issues,[])
}
try{
  await run()
  console.log('Creative passed. Long prompt, discussion, plan, automatic repair, edit, win, files, import, guest resume, creator support, conversion and Blackout.')
}catch(error){
  console.error('Creative failed at',phase,error,issues)
  if(page)await page.screenshot({path:'.tmp/creative-error.png'}).catch(()=>{})
  process.exitCode=1
}finally{
  await browser?.close()
  await local?.dispose()
}
