// Local Studio to both Workers to game player. The AI response is the only fixture.
import assert from 'node:assert/strict'
import {chooseQuickBuild,assertCreativeFormat,chooseGameType,openStudioTool,openCreateOptions} from './studio-controls.mjs'
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { creativeLocal } from './creative-local.mjs'

const creator={username:'studio_'+randomUUID().slice(0,8),password:randomUUID()}
const issues=[]
const prompt='Creează un joc de pescuit. Mișcă barca spre dreapta ca să găsești peștele.'
const racing='Build a race on a bridge. Drive through the arch to win.'
const edit='Make the boat faster and paint it orange.'
const rejected='Add a moon above the boat.'
const plan='Steer a boat into the fishing zone to win.'
const game2={
  result:'project',format:'2d',title:'Sunny shoal',objective:'Move right to catch the fish.',memory:'Keep the sea calm.',
  init:['s.x=90;'],
  update:['s.x=clamp(s.x+(i.right?7:i.left?-7:0),50,910);','if(s.x>=800){score(20);win();}'],
  draw:[
    "gradient('#65bde8','#fdeec2');","circle(775,94,54,'#fff2b0');",
    "rect(0,320,960,220,'#248aa8');","sprite('cloud',250,130,60,'#f1fdff');",
    "triangle(s.x,185,s.x+50,267,s.x,267,'#FFEEBB');","rect(s.x-60,270,120,50,'#D03C6B',19);",
    "sprite('star',820,358,56,'#fff000');","text('Steer right to catch the fish',480,460,30,'#ffffff');",
  ],
}
const game3={
  result:'project',format:'3d',title:'Arch sprint',objective:'Hold Up to reach the gate.',memory:'Follow the car.',
  init:['s.z=6;'],
  update:['s.z=clamp(s.z+(i.up?-0.2:i.down?0.2:0),-8,8);','if(s.z<=-6){score(100);win();}'],
  draw:[
    "sky('#3162ab','#b3f7ff');","camera(0,5,s.z+7,0,0,s.z-4);","box(0,-0.2,0,8,0.4,24,'#353858');",
    "box(-3,1.9,-6,0.4,4,0.4,'#ff8d34');","box(3,1.9,-6,0.4,4,0.4,'#ff8d34');",
    "box(0,4,-6,6.4,0.4,0.4,'#ffc634');","model('car',0,0.4,s.z,2.4,'#ff4584');",
    "text('Hold Up to reach the gate',480,480,28,'#ffffff');",
  ],
}
let phase='start',calls=0

function fixture(body){
  calls++
  assert.equal(body.store,false)
  assert(!body.input.includes(creator.username))
  const {request,history,format,current,repair,candidate,before,observed}=JSON.parse(body.input)
  const name=body.text.format.name
  if(name==='jotcade_creative_chat_v1'){
    assert.equal(request,prompt)
    return {reply:'What if you steer right to catch a fish?'}
  }
  if(name==='jotcade_plan_v1'){
    assert(history.some(turn=>turn.text===prompt))
    return {reply:plan}
  }
  if(name==='jotcade_review_v1'){
    assert(observed.runs>0 && observed.ticks>0)
    if(format==='3d')return {
      checks:[
        {requirement:'Race through an arch',status:'matched',evidence:'Moving forward crosses the finish line.'},
        {requirement:'Bridge appearance',status:'unverified',evidence:'The simulation did not inspect rendered pixels.'},
      ],
      problems:[],tests:[{name:'Drive forward',actions:'up 75',expect:'won',score:0}],
    }
    assert.equal(format,'2d')
    if(before){
      assert.equal(request,edit)
      assert.deepEqual(before.update,game2.update)
      assert(candidate.update.join(' ').includes('?10'))
      if(!candidate.draw.join(' ').includes('#FF8933'))return {
        checks:[{requirement:'Orange boat',status:'missing',evidence:'The hull is still pink.'}],
        problems:['Paint the boat orange.'],tests:[],
      }
    }
    return {
      checks:before?[{requirement:'Orange boat',status:'matched',evidence:'The hull now uses orange paint.'}]:
        [{requirement:'Reach the fish',status:'matched',evidence:'Moving right reaches the target.'}],
      problems:[],tests:[{name:'Steer right',actions:'right 120',expect:'won',score:0}],
    }
  }
  assert.equal(name,'jotcade_program_v1')
  if(current){
    if(request===rejected)return {...game2,update:['s.speed = ;']}
    assert.equal(request,edit)
    assert.equal(format,'2d')
    assert.deepEqual(current.update,game2.update)
    if(repair)assert.match(repair.diagnostic,/orange/i)
    return {...game2,init:[],update:game2.update.map(line=>line.replace('?7','?10')),
      draw:repair?game2.draw.map(line=>line.replace('#D03C6B','#FF8933')):[]}
  }
  if(request===racing){
    assert(['auto','3d'].includes(format))
    assert(!repair)
    return game3
  }
  assert.equal(format,'2d')
  assert(history.some(turn=>turn.text===plan))
  if(!repair)return {...game2,update:['window.alert("hi");']}
  assert(repair.diagnostic)
  return game2
}

const {local,origin,login}=await creativeLocal(fixture,issues)
const options={baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block'}
let browser,page
const btn=(name,p=page)=>p.getByRole('button',{name,exact:true})
async function api(path,data,p=page){
  const res=await p.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),200,path+' '+res.status())
  return res.json()
}
async function grab(name,p=page){
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'page overflows at '+name)
  const overflow=await p.locator('.creative-starters, .chat-heading, .composer-tools, .chat-feed, .chat-compose, .chat-buttons, .studio-playpane').evaluateAll(
    nodes=>nodes.filter(n=>n.clientWidth && n.scrollWidth>n.clientWidth+2).map(n=>n.className))
  assert.deepEqual(overflow,[],'horizontal overflow at '+name+' '+overflow.join(', '))
  await p.screenshot({path:'.tmp/free-'+name+'.png'})
}
async function turn(action,expected,idea){
  if(idea)await page.getByLabel('Message Jotcade AI').fill(idea)
  if(action==='Build')await chooseQuickBuild(page)
  const [res]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST'),
    action==='Plan'?openStudioTool(page,btn(action)):btn(action).click(),
  ])
  const body=res.request().postDataJSON()
  assert.equal(body.dimension,'creative')
  assert.equal(body.format,expected)
  const data=await res.json()
  assert.equal(res.status(),200,data.error)
  assert.equal(data.messages.at(-1).action,action.toLowerCase())
  if(action==='Build'){
    assert(data.playtest?.runs>0)
    assert(data.playtest.won)
    assert(!Object.hasOwn(data.config,'playtest'))
    assert(!Object.hasOwn(data.config.creative,'playtest'))
    if(idea===edit)assert.equal(data.playtest.repairReason,'prompt')
    else if(idea===racing)assert.equal(data.playtest.status,'partial')
    else assert.equal(data.playtest.repairReason,'validation')
  }else assert(!data.playtest)
  return data.config?.creative
}
async function gamePath(type){
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const path='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  const {game}=await api(path)
  assert.equal(game.live,null)
  assert.equal(game.config.creative.format,type)
  await page.locator('.studio-screen[data-format="'+type+'"]').waitFor({state:'attached'})
  return path
}
async function play(p=page){
  await btn('Play preview',p).click()
  await running(p)
}
async function running(p){
  const canvas=p.getByTestId('free-play')
  await canvas.waitFor()
  await p.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>3)
  await p.locator('.free-player[data-phase="running"]').waitFor()
  const stats=await canvas.evaluate(c=>({...c.dataset}))
  assert(Number(stats.drawCalls)>0)
  const type=await p.locator('.studio-screen').first().evaluateAll(nodes=>nodes[0]?.dataset.format)
  if(type==='3d'){
    assert.equal(stats.renderer,'three')
    assert(Number(stats.triangles)>0)
  }else assert.equal(stats.renderer,'canvas')
  const rect=await canvas.boundingBox()
  assert(rect && rect.width>200 && Math.abs(rect.width/rect.height-16/9)<0.04,'unexpected game aspect ratio')
}
async function win(key,score){
  await page.keyboard.down(key)
  try {
    await page.locator('.free-player[data-phase="won"]').waitFor()
    assert.equal(await page.getByTestId('free-score').textContent(),String(score))
    await btn('Play again').waitFor()
  }
  finally {await page.keyboard.up(key)}
}

try{
  if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))process.env.PLAYWRIGHT_BROWSERS_PATH='0'
  const {chromium}=await import('playwright')
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  const ctx=await browser.newContext({...options,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:960}})
  ctx.setDefaultTimeout(24000)
  page=await ctx.newPage()
  page.on('pageerror',e=>issues.push(e))
  await api('/api/signup',creator)

  phase='Creative from Home, format selection'
  await page.goto('/')
  await page.getByLabel('Game idea').fill(prompt)
  await openCreateOptions(page)
  await btn('Open Creative Studio').click()
  await btn('Try Orbit').waitFor()
  await assertCreativeFormat(page,'auto')
  await grab('studio')
  await page.setViewportSize({width:320,height:640})
  await page.getByRole('tab',{name:'Chat'}).waitFor()
  await grab('compact')
  await page.setViewportSize({width:768,height:1024})
  await page.getByRole('tab',{name:'Chat'}).waitFor({state:'hidden'})
  await grab('tablet')
  await page.setViewportSize({width:1440,height:960})
  await chooseGameType(page,'2D')
  assert.equal(await page.getByLabel('Message Jotcade AI').inputValue(),prompt)
  phase='2D discussion, plan, reload and build with automatic repair'
  await turn('Discuss','2d')
  await turn('Plan','2d')
  await page.reload()
  await page.getByText('Implementation plan',{exact:true}).waitFor()
  await assertCreativeFormat(page,'2d')
  const first=await turn('Build','2d')
  assert.equal(first.format,'2d')
  assert.equal(calls,5)
  const path=await gamePath('2d')
  assert.equal((await api(path)).game.prompt,prompt)
  const report=page.getByTestId('playtest-report')
  await report.locator('summary').click()
  await report.getByText('Reach the fish',{exact:true}).waitFor()
  await report.getByText('Steer right',{exact:true}).waitFor()
  assert.match(await report.innerText(),/Draft v1/)
  assert.match(await report.innerText(),/A simulated player won/)
  assert.doesNotMatch(await report.innerText(),/No victory observed|Completion is unverified/)
  assert.equal(await report.getAttribute('data-status'),'passed')
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('jotcade.studio.playtest')),null)
  await grab('playtest-2d')
  await report.locator('summary').click()
  await page.getByLabel('Project files').click()
  await page.getByText(game2.memory,{exact:true}).waitFor()
  await page.getByText('Project checks passed',{exact:true}).waitFor()
  await grab('overview')

  phase='2D edit, play and apply'
  const edited=await turn('Build','2d',edit)
  assert.equal(edited.scripts.find(file=>file.id==='init').source,game2.init.join('\n'))
  assert(edited.scripts.find(file=>file.id==='draw').source.includes('#FF8933'))
  await btn('Apply changes').waitFor()
  await report.locator('summary').click()
  await report.getByText('Orange boat',{exact:true}).waitFor()
  assert.match(await report.innerText(),/Proposed changes/)
  assert.match(await report.innerText(),/prompt mismatch/)
  assert.doesNotMatch(await report.innerText(),/No victory observed|Completion is unverified/)
  assert.equal(await report.getAttribute('data-status'),'passed')
  await grab('playtest-edit')
  await report.locator('summary').click()
  assert.equal((await api(path)).game.version,1)
  await play()
  await grab('preview-2d')
  await win('ArrowRight',20)
  await btn('Stop preview').click()
  await btn('Apply changes').click()
  await btn('Apply changes').waitFor({state:'hidden'})
  assert.equal((await api(path)).game.version,2)
  await report.getByText(/Draft v2/).waitFor()

  phase='failed repair keeps the saved game and shows no stale report'
  await page.getByLabel('Message Jotcade AI').fill(rejected)
  await chooseQuickBuild(page)
  const [failed]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/preview' && r.request().method()==='POST'),
    btn('Build').click(),
  ])
  assert.equal(failed.status(),422)
  await page.getByRole('alert').filter({hasText:/Build stopped/}).waitFor()
  assert.equal(await report.count(),0)
  assert.equal(await page.getByLabel('Message Jotcade AI').inputValue(),rejected)
  assert.equal((await api(path)).game.version,2)
  await page.reload()
  await btn('Game settings').waitFor()
  assert.equal(await report.count(),0)

  phase='edit draw.js and export'
  await btn('Game settings').click()
  await btn('Files').click()
  await page.getByLabel('Project file',{exact:true}).selectOption('scripts/draw.js')
  await btn('Edit source').click()
  const code=page.getByLabel('File contents',{exact:true})
  const previous=await code.inputValue()
  await code.fill('window.alert(1)')
  await btn('Check & apply').click()
  await page.getByRole('dialog').getByRole('alert').waitFor()
  await code.fill(previous.replace('#FF8933','#55AA66'))
  await Promise.all([
    page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST'),
    btn('Check & apply').click(),
  ])
  const saved=(await api(path)).game
  assert.equal(saved.version,3)
  assert(saved.config.creative.scripts.find(file=>file.id==='draw').source.includes('#55AA66'))
  const [download]=await Promise.all([page.waitForEvent('download'),btn('Export JSON').click()])
  const bytes=readFileSync(await download.path())
  assert.deepEqual(JSON.parse(bytes),saved.config.creative)

  phase='mobile import and sample'
  await page.setViewportSize({width:390,height:844})
  await page.goto('/studio?mode=creative')
  await btn('Try Rally').waitFor()
  await grab('mobile')
  await page.locator('.project-import input').setInputFiles({name:'boat.json',mimeType:'application/json',buffer:bytes})
  await btn('Save private copy').click()
  const copy=await gamePath('2d')
  assert.notEqual(copy,path)
  assert.deepEqual((await api(copy)).game.config.creative,saved.config.creative)
  await page.goto('/studio?mode=creative&format=2d')
  await btn('Try Orbit').click()
  await gamePath('2d')
  await page.getByRole('tab',{name:'Preview'}).click()
  await play()
  await grab('mobile-orbit')
  await btn('Stop preview').click()

  phase='anonymous mobile release, play and resume'
  const release=(await api(path+'/publish',{version:3,visibility:'unlisted',expectedRelease:null})).game.live
  const guest=await browser.newPage({...options,viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  guest.on('pageerror',e=>issues.push(e))
  const published=(await api('/api'+release.path,undefined,guest)).game
  assert(!JSON.stringify(published).includes('playtest'))
  assert(!published.prompt)
  assert(!published.config.creative.memory)
  await guest.goto(release.path)
  await btn('Play now',guest).tap()
  await running(guest)
  await btn('Right',guest).tap()
  await grab('guest',guest)
  await btn('Pause',guest).tap()
  await btn('Save & exit',guest).tap()
  await btn('Continue game',guest).waitFor()
  await guest.reload()
  await btn('Continue game',guest).tap()
  await btn('Resume',guest).tap()
  await running(guest)
  await guest.close()

  phase='3D prompt picker, auto and explicit build'
  await page.setViewportSize({width:1280,height:860})
  await page.goto('/studio?mode=creative&format=3d')
  await btn('Skyline circuit').click()
  const circuit=await page.getByLabel('Message Jotcade AI').inputValue()
  assert.match(circuit,/3D racing/)
  await page.goto('/studio?mode=creative')
  await page.getByLabel('Message Jotcade AI').fill(circuit)
  await turn('Build',undefined,racing)
  await gamePath('3d')
  await page.goto('/studio?mode=creative&format=3d')
  await assertCreativeFormat(page,'3d')
  await turn('Build','3d',racing)
  await gamePath('3d')
  await page.setViewportSize({width:390,height:844})
  await page.getByRole('tab',{name:'Preview'}).click()
  await report.locator('summary').click()
  await report.getByText('Bridge appearance',{exact:true}).waitFor()
  assert.match(await report.innerText(),/Needs review/)
  assert.match(await report.innerText(),/Unverified/)
  await grab('playtest-mobile')
  await report.locator('summary').click()
  await page.setViewportSize({width:1280,height:860})
  await play()
  await grab('preview-3d')
  await win('ArrowUp',100)
  await btn('Stop preview').click()
  phase='3D sample'
  await page.goto('/studio?mode=creative')
  await btn('Try Rally').click()
  await gamePath('3d')
  assert.equal(await report.count(),0)
  await play()
  await grab('rally')
  assert.equal(calls,15)
  assert.deepEqual(issues,[])
  console.log('Creative passed. Auto, 2D, 3D, discuss, plan, repair, both wins, edit and apply, files, releases, touch, resume and samples.')
}catch(error){
  console.error('Creative failed at',phase,error,issues)
  if(page)await page.screenshot({path:'.tmp/free-error.png'}).catch(()=>{})
  process.exitCode=1
}finally{
  await browser?.close()
  await local.dispose()
}
