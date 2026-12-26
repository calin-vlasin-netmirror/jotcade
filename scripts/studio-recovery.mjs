// The real local Studio, site, accounts and AI Workers. Simulate a faulty
// model control trace followed by a corrected generation at the OpenAI boundary.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
import {chooseQuickBuild,chooseGameType,openStudioTool,checkStudioTool} from './studio-controls.mjs'

const idea='Fă-mi un joc cu o cursă prin canion numit Neon Rift.'
const plan='Format: 3D\n\n1. Build a single-stage canyon racer called Neon Rift. Keep the hovercar and timer.\n2. Place rocks on the route and a visible finish gate.\n3. Verify the player can cross the line.'
const game={
  result:'project',format:'3d',title:'Neon Rift',objective:'Hold Up to reach the gate.',memory:'Follow the car.',
  init:['s.z=6;'],
  update:['s.z=clamp(s.z+(i.up?-0.2:i.down?0.2:0),-8,8);','if(s.z<=-6){score(100);win();}'],
  draw:[
    "sky('#3162ab','#b3f7ff');","camera(0,5,s.z+7,0,0,s.z-4);","box(0,-0.2,0,8,0.4,24,'#353858');",
    "box(-3,1.9,-6,0.4,4,0.4,'#ff8d34');","box(3,1.9,-6,0.4,4,0.4,'#ff8d34');",
    "box(0,4,-6,6.4,0.4,0.4,'#ffc634');","model('car',0,0.4,s.z,2.4,'#ff4584');",
    "text('Hold Up to reach the gate',480,480,28,'#ffffff');",
  ],
}

let fixing=false
const issues=[]
function fixture(body){
  const input=JSON.parse(body.input)
  switch(body.text.format.name){
    case 'jotcade_plan_v1': return {reply:plan}
    case 'jotcade_program_v1':
      assert.equal(input.format,'3d')
      if(input.history.length){
        assert(input.history.some(m=>m.text===plan))
        assert(input.history.some(m=>m.text===idea))
      }
      fixing=body.instructions.includes('previous attempt failed a controls playtest')
      return game
    case 'jotcade_review_v1':
      return {checks:[{requirement:'Reach the gate',status:'matched',evidence:'A finish gate ends the race.'}],
        problems:[],tests:[{name:'Drive',actions:fixing?'up 75':'left 75',expect:'won',score:0}]}
    default: throw Error(body.text.format.name)
  }
}
const {local,origin,login}=await creativeLocal(fixture,issues)
let browser,page
const button=name=>page.getByRole('button',{name,exact:true})
const sent=[]
async function post(click,status){
  const [response]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST'),click()])
  const data=await response.json()
  assert.equal(response.status(),status,data.error)
  return data
}
async function snapshot(width,height,label){
  await page.setViewportSize({width,height})
  await page.locator('.studio-tabs').waitFor({state:width<=760?'visible':'hidden'})
  const overflow=await page.locator('html,.chat-heading,.studio-conversation,.chat-feed,.chat-compose,.chat-buttons,.dialog-body').evaluateAll(
    nodes=>nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className||n.tagName))
  assert.deepEqual(overflow,[],label+' '+overflow.join(','))
  await page.screenshot({path:'.tmp/recovery42-'+label+'.jpg',quality:85})
}
try{
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  const context=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',
    httpCredentials:{...login,origin,send:'always'},viewport:{width:1420,height:884}})
  page=await context.newPage()
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>issues.push(e))
  page.on('request',r=>{if(r.url()===origin+'/api/preview'&&r.method()==='POST')sent.push(r.postDataJSON())})
  const signup=await page.request.post('/api/signup',{headers:{Origin:origin},data:{username:'retry_'+randomUUID().slice(0,8),password:randomUUID()}})
  assert.equal(signup.status(),200)
  await page.goto('/studio')
  await page.getByTestId('game-type').waitFor()
  assert.equal(await page.getByTestId('developer-open').count(),0)
  await checkStudioTool(page,page.getByTestId('developer-open'))
  await page.getByTestId('game-type').click()
  await snapshot(375,812,'type')
  await page.keyboard.press('Escape')
  await chooseGameType(page,'Creative')
  const input=page.getByLabel('Message Jotcade AI')
  await input.fill(idea)
  await post(()=>openStudioTool(page,button('Plan')),200)
  const details=page.locator('.plan-details')
  await details.waitFor()
  assert.equal(await details.getAttribute('open'),null)
  await details.locator('summary').click()
  await details.getByText(/Verify the player/).waitFor()
  await details.locator('summary').click()
  await chooseQuickBuild(page)
  const data=await post(()=>button('Build').click(),422)
  assert.equal(data.diagnostic,'playtest_interaction')
  assert.match(data.error,/left 75/i)
  assert.match(data.error,/75.*running/i)
  const retry=button('Fix & retry')
  await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent==='Fix & retry'&&!b.disabled))
  await snapshot(390,844,'phone')
  await snapshot(320,640,'small')
  await snapshot(780,940,'tablet')
  await snapshot(1420,884,'desktop')
  assert.equal(sent.length,2)
  assert.equal(await page.getByText('Ready to build?').count(),0)
  await button('Try Neon Rift').waitFor()
  await post(()=>retry.click(),200)
  assert(fixing)
  assert.deepEqual(sent[2],{...sent[1],chat:{...sent[1].chat,repair:'playtest_behavior'}})
  await page.waitForURL(/\/studio\/[0-9a-f-]{36}/)
  await page.getByRole('heading',{name:'Neon Rift'}).first().waitFor()
  assert.equal(sent.length,3)
  await page.goto('/studio?mode=creative&format=3d')
  await button('Try Neon Rift').waitFor()
  const direct='Build Neon Rift, a 3D canyon hovercar race.'
  await input.fill(direct)
  await chooseQuickBuild(page)
  await post(()=>button('Build').click(),422)
  await button('Fix & retry').waitFor()
  assert.equal(await input.inputValue(),direct)
  assert.equal(await button('Try Neon Rift').count(),1)
  const [saved]=await Promise.all([
    page.waitForRequest(r=>r.url()===origin+'/api/games'&&r.method()==='POST'),
    button('Try Neon Rift').click()
  ])
  assert.equal(saved.postDataJSON().draft.prompt,direct)
  assert.equal(saved.postDataJSON().chatThread,undefined)
  await page.waitForURL(/\/studio\/[0-9a-f-]{36}/)
  await page.getByRole('heading',{name:'Neon Rift'}).first().waitFor()
  assert.equal(sent.length,4,'Free example must not use AI')
  assert.deepEqual(issues,[])
  console.log('Studio recovery passed. Plan, wrong controls, explicit retry, private draft, free starter and four viewport sizes.')
}catch(error){
  console.error(issues)
  if(page)await page.screenshot({path:'.tmp/recovery42-error.jpg'})
  throw error
}finally{
  await browser?.close()
  await local.dispose()
}
