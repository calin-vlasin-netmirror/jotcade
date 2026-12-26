// No flags runs entirely on localhost. --staging --metered requests one
// vision review, a discussion and a generation on a private disposable game.
import assert from 'node:assert/strict'
import {chooseQuickBuild,openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {existsSync,readFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const live=process.argv.includes('--staging')
assert.equal(live,process.argv.includes('--metered'),'Use --staging --metered together for the real AI check')
const goal='Răspunde în română. Verifică vizual lizibilitatea coridorului din imagine. Vreau două etape. În prima activează patrularea celor 4 gardieni. În a doua crește muniția la 60 de gloanțe. Păstrează harta, titlul și cele 3 cartele.'
const note='Păstrează harta originală a buncărului și comenzile WASD.'
const proposed={
  brief:note+' Gardienii vor patrula. Jucătorul caută trei cartele pentru a evada.',
  observations:'Buncărul are 4 gardieni staționari și 3 cartele.',
  visual:'Conturul coridorului e vizibil, dar ușile pot fi greu de distins. Încearcă o lumină mai caldă.',
  steps:[
    {title:'Gardieni mobili',prompt:'Activează patrularea celor 4 gardieni. Păstrează harta și restul setărilor.',test:'Mergi înainte cu W și verifică dacă gardienii se mișcă.'},
    {title:'Mai multă muniție',prompt:'Schimbă muniția la 60 de gloanțe. Păstrează harta.',test:'Apasă F și verifică muniția rămasă.'},
  ],
}
const issues=[],calls=[]
function fixture(body){
  const schema=body.text.format.name
  calls.push(schema)
  assert.equal(body.store,false)
  if(schema==='jotcade_director_v1'){
    const [text,image]=body.input[0].content
    assert.equal(image.type,'input_image')
    assert.match(image.image_url,/^data:image\/jpeg;base64,\/9j\//)
    const {current,implementation,context,request}=JSON.parse(text.text)
    assert.equal(request,goal)
    assert.equal(current.engine,'Bunker FPS')
    assert.equal(implementation.mazeReplay.won,true)
    assert.equal(context.brief,note)
    return proposed
  }
  const data=JSON.parse(body.input)
  assert.equal(data.privateBrief,proposed.brief)
  assert(!body.input.includes('data:image'))
  if(schema==='jotcade_discuss_v1')return {reply:'Da, cei 4 gardieni pot patrula prin coridoare.',suggestions:[]}
  assert.equal(schema,'jotcade_maze_v2')
  return {result:'maze',title:'Iron Bunker Maze',seed:2317,size:17,keys:3,enemies:4,ammo:48,behavior:'patrol'}
}

async function offline(){
  const dir='.tmp/director-27'
  const {build}=await import('vite')
  await build({mode:'staging',logLevel:'error',build:{outDir:dir+'/assets'}})
  buildSync({entryPoints:['server/staging/ai.ts','server/staging/site.ts'],bundle:true,format:'esm',
    outdir:dir,external:['node:*','cloudflare:*']})
  return creativeLocal(fixture,issues,{assetDirectory:dir+'/assets',siteBundle:dir+'/site.js',aiBundle:dir+'/ai.js'})
}
const {origin,login,local}=live?
  {origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await offline()
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
const user={username:'dir_'+randomUUID().slice(0,8),password:randomUUID()}
let browser,page,created=false,phase='start',cost=0
const id=test=>page.getByTestId(test)
const button=name=>page.getByRole('button',{name,exact:true})
const panel=()=>page.getByRole('dialog',{name:'Game Director'})
const shot=name=>page.screenshot({path:'.tmp/director-'+(live?'live-':'local-')+name+'.png'})
async function api(path,data,expected=200){
  const response=await page.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRedirects:0,maxRetries:0})
  assert.equal(response.status(),expected,path+' returned '+response.status())
  return response.json()
}
async function submit(target,endpoint='/api/preview'){
  const [response]=await Promise.all([page.waitForResponse(r=>r.url()===origin+endpoint&&r.request().method()==='POST',{timeout:90000}),target.click()])
  const data=await response.json()
  assert(response.ok(),phase+' returned '+response.status()+' '+(data.error??''))
  if(endpoint==='/api/preview')assert(!('frame' in response.request().postDataJSON()))
  else assert(response.request().postDataJSON().frame.startsWith('data:image/jpeg;base64,/9j/'))
  const micros=(data.usage??data.receipt)?.costMicros
  assert(micros>0,'Missing usage in '+phase)
  cost+=micros
  console.log(phase,'estimated micro USD',micros)
  return data
}
try{
  browser=await chromium.launch({executablePath:process.env.JOTCADE_CHROMIUM||(existsSync(chrome)?chrome:undefined),
    args:['--enable-unsafe-swiftshader']})
  page=await browser.newPage({baseURL:origin,viewport:{width:1410,height:933},serviceWorkers:'block',ignoreHTTPSErrors:!live,
    httpCredentials:{...login,origin,send:'always'}})
  page.on('pageerror',error=>issues.push(error))
  page.setDefaultTimeout(20000)
  await api('/api/signup',user)
  created=true
  assert.equal((await api('/api/session')).username,user.username)
  phase='private 3D game'
  await page.goto('/studio')
  await button('Try Iron Bunker Maze').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const projectId=new URL(page.url()).pathname.split('/').at(-1)
  const path='/api/games/'+projectId,doc=path+'/director'
  const {game}=await api(path)
  assert.equal(game.live,null)
  assert.equal(game.config.scene3d.route,'maze')
  await button('Play preview').click()
  await page.locator('canvas[data-testid=scene-play][data-renderer=three][data-draw-calls]').waitFor()
  await openStudioTool(page,id('game-director'))
  const brief=panel().getByLabel(/Private design brief/)
  await brief.fill(note)
  await button('Save brief and plan').click()
  await panel().getByRole('status').waitFor()
  assert.deepEqual(await api(doc),{brief:note,version:1,revision:1,steps:[]})
  const consent=panel().getByLabel(/Send this frame to OpenAI/)
  assert.equal(await consent.isChecked(),false)
  const detail=await panel().getByRole('img').evaluate(async image=>{
    await image.decode()
    const canvas=document.createElement('canvas')
    const ctx=canvas.getContext('2d')
    ctx.drawImage(image,0,0,32,32)
    return new Set(ctx.getImageData(0,0,32,32).data).size
  })
  assert(detail>20,'3D frame looks empty')
  await consent.check()
  await panel().getByLabel(/What should improve/).fill(goal)
  await shot('consent')
  phase='Romanian Director review'
  const {review}=await submit(id('director-plan'),'/api/director')
  assert.match([review.observations,review.brief,review.visual].join(' '),/[ăâîșț]/i)
  assert(review.visual.length>12&&review.steps.length>=2)
  console.log('Review',review.visual,'First step',review.steps[0].prompt)
  await id('director-result').waitFor()
  await shot('proposal')
  assert.equal((await api(doc)).brief,note)
  await button('Replace brief and plan for review').click()
  await button('Save brief and plan').click()
  await panel().getByRole('status').waitFor()
  const saved=await api(doc)
  assert.deepEqual(saved.steps,review.steps.map(step=>({...step,done:false})))
  assert.equal(saved.brief,review.brief.trim())
  assert.equal(saved.revision,2)
  assert(!JSON.stringify((await api(path)).game).includes(saved.brief))
  await button('Use in chat').first().click()
  assert.equal(await page.getByLabel('Message Jotcade AI').inputValue(),review.steps[0].prompt)
  phase='Romanian discussion'
  const chat=await submit(button('Send'))
  assert(chat.reply?.trim().length>10)
  console.log('Discussion',chat.reply.slice(0,180))
  phase='private preview'
  // Send a precise standalone instruction so the check remains deterministic
  // even if the review suggests the two edits in a different order.
  await page.getByLabel('Message Jotcade AI').fill('Activează patrularea celor 4 gardieni. Păstrează harta, titlul și toate celelalte setări.')
  await chooseQuickBuild(page)
  const edit=await submit(button('Generate changes'))
  assert.deepEqual(edit.config.scene3d,{...game.config.scene3d,maze:{...game.config.scene3d.maze,behavior:'patrol'}})
  assert.equal((await api(path)).game.version,1)
  await id('director-checks').waitFor()
  assert.match(await id('director-checks').innerText(),/Gameplay signature changed/)
  await button('Play preview').click()
  await page.locator('canvas[data-testid=scene-play][data-renderer=three][data-draw-calls]').waitFor()
  await page.waitForFunction(()=>!!document.querySelector('.maze-hud')?.dataset.patrol)
  const patrol=await id('maze-hud').getAttribute('data-patrol')
  await page.waitForFunction(previous=>{
    const hud=document.querySelector('.maze-hud')?.dataset
    return hud?.alert==='patrol'&&hud.patrol&&hud.patrol!==previous
  },patrol)
  await shot('preview')
  await button('Stop preview').click()
  await button('Apply changes').click()
  await button('Apply changes').waitFor({state:'hidden'})
  phase='persistence'
  await page.reload()
  const updated=(await api(path)).game
  assert.equal(updated.version,2)
  assert.equal(updated.live,null)
  assert.deepEqual(updated.config,edit.config)
  assert.deepEqual(await api(doc),saved)
  await api(doc,saved,409)
  await page.setViewportSize({width:390,height:844})
  await openStudioTool(page,id('game-director'))
  await panel().getByText(/This plan was saved on v1/).waitFor()
  assert.equal(await brief.inputValue(),saved.brief)
  assert(await panel().evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Director overflows mobile dialog')
  await shot('mobile')
  await panel().locator('.jc-director-step input').first().check()
  await button('Save brief and plan').click()
  await panel().getByRole('status').waitFor()
  const checked=await api(doc)
  assert.equal(checked.version,2)
  assert.equal(checked.revision,3)
  assert(checked.steps[0].done)
  assert.equal((await api(path)).game.version,2)
  const history=await api('/api/studio-chat/'+projectId)
  assert.equal(history.messages.length,4)
  assert(!JSON.stringify([history,checked]).includes('data:image'))
  if(!live)assert.deepEqual(calls,['jotcade_director_v1','jotcade_discuss_v1','jotcade_maze_v2'])
  assert.deepEqual(issues,[])
  console.log('Private 3D draft v2, Director revision 3, chat, metering and mobile verified. Estimated micro USD',cost)
}catch(error){
  console.error('Failed during',phase,issues)
  if(page)await shot('error').catch(()=>{})
  throw error
}finally{
  try{
    if(created){await api('/api/account/delete',{password:user.password});console.log('Temporary creator removed')}
  }finally{
    await browser?.close()
    await local?.dispose()
  }
}
