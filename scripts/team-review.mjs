// --staging --metered runs two parallel discussions and one Creative edit
// including normal playtest/repair. Use only a temporary, unpublished game.
import assert from 'node:assert/strict'
import {openStudioTool} from './studio-controls.mjs'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const live=process.argv.includes('--staging')
const issues=[],cleanup=[]
if(live&&!process.argv.includes('--metered'))throw Error('Pass --metered for the real OpenAI check.')
let vision=0,total=0
let calls=0
const fake=body=>{
  assert.equal(body.text.format.name,'jotcade_creative_chat_v1')
  if(Array.isArray(body.input)){
    const [text,image]=body.input[0].content
    assert.equal(text.type,'input_text')
    assert.equal(image.type,'input_image')
    assert.match(image.image_url,/^data:image\/jpeg;base64,\/9j\//)
    assert.equal(body.store,false)
    vision++
  }
  calls++
  return {reply:'Use a clear cyan signal on the gate and preserve the escape route. Pass '+calls+'.',suggestions:[]}
}
const bundle=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:[
  "export {blackout} from './src/creative/blackout'",
  "export {orbit} from './src/creative/free/examples'",
  "export {creativeWorld} from './src/creative/project'",
].join('\n')}})
const {blackout,creativeWorld,orbit}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const {local,origin,login}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await creativeLocal(fake,issues)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const context=(creator=true)=>browser.newContext({baseURL:origin,viewport:{width:1400,height:940},serviceWorkers:'block',ignoreHTTPSErrors:!live,
  ...creator?{httpCredentials:{...login,origin,send:'always'}}:{}})
async function api(c,path,data){
  const r=await c.request.fetch(path,{method:data?'POST':'GET',data,maxRedirects:0,headers:{Origin:origin}})
  if(!r.ok())throw Error(path.split('/')[2]+' returned '+r.status())
  return r.json()
}
async function signup(){
  const c=await context()
  const user={username:'prod_'+randomUUID().slice(0,8),password:randomUUID()}
  await api(c,'/api/signup',user)
  cleanup.push(()=>api(c,'/api/account/delete',{password:user.password}))
  return c
}
let phase='setup',p
const shot=label=>p.screenshot({path:'.tmp/team-'+(live?'stage-':'local-')+label+'.png'})
const btn=name=>p.getByRole('button',{name,exact:true})
const id=name=>p.getByTestId(name)
try{
  const creator=await signup()
  const config=creativeWorld(orbit)
  const {game}=await api(creator,'/api/games',{draft:{config,prompt:'Private notes',title:config.title,description:config.description}})
  p=await creator.newPage()
  p.setDefaultTimeout(18000)
  p.on('pageerror',e=>issues.push(e.name))
  await p.goto('/studio/'+game.id)
  phase='sample'
  await btn('Play preview').click()
  await p.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>7)
  await openStudioTool(p,id('team-open'))
  await p.locator('.jc-team textarea').first().fill('Change only the large background planet to a vivid warm orange crescent with a gold edge. Preserve all game rules and controls.')
  await p.getByLabel('Parallel review').check()
  for(const role of ['Game designer','Game developer','Art director'])await btn(role).click()
  const permission=p.getByLabel('Send this frame to OpenAI for art review')
  assert.equal(await permission.isChecked(),false)
  await permission.check()
  if(live)await p.getByLabel('Build a tested preview after all reviews succeed').check()
  await shot('permission')
  phase='parallel'
  const reviews=[3,6].map(role=>p.waitForResponse(r=>r.url().endsWith('/api/team/review')&&r.request().postDataJSON().role===role,{timeout:65000}))
  const build=live?p.waitForResponse(r=>r.url().endsWith('/api/preview')&&r.request().method()==='POST',{timeout:175000}):undefined
  build?.catch(()=>{})
  await btn('Run team review').click()
  for(const r of await Promise.all(reviews)){
    const {frame,role}=r.request().postDataJSON()
    assert.equal(!!frame,role===3)
    const data=await r.json()
    console.log('Reviewer',role,r.status(),data.usage?.costMicros,'micro USD',data.reply?.slice(0,100))
    assert(r.ok()&&data.reply?.length>12&&data.usage?.costMicros>0)
    total+=data.usage.costMicros
  }
  if(build){
    phase='tested preview'
    const response=await build,data=await response.json()
    console.log('Preview',response.status(),data.code??'ok',data.receipt?.costMicros,'micro USD',data.playtest?.status,data.error?.slice(0,160))
    total+=data.receipt?.costMicros??0
    assert(response.ok()&&data.receipt?.costMicros>0&&data.playtest)
    assert.notEqual(data.config.creative.scripts[2].source,orbit.scripts[2].source)
    assert.match(data.config.creative.scripts[2].source,/#(?:f|e)[a-f0-9]{5}/i)
    await btn('Apply changes').waitFor()
    await btn('Play preview').click()
    await p.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>15)
    await shot('result')
    assert.equal((await api(creator,'/api/games/'+game.id)).game.version,1)
  }else{
    assert.equal(vision,1);assert.equal(calls,2)
    await btn('Use brief in chat').click()
    assert.match(await p.getByLabel('Message Jotcade AI').inputValue(),/QA tester/)
  }
  assert.deepEqual(issues,[])
  console.log('Estimated micro USD',total)
}catch(e){
  console.log('Failed during '+phase,issues.map(i=>i?.name??i))
  if(p)await shot('error').catch(()=>{})
  throw e
}finally{
  const cleared=await Promise.allSettled(cleanup.map(f=>f()))
  await browser.close()
  await local?.dispose()
  assert(cleared.every(r=>r.status==='fulfilled'),'Temporary account cleanup failed')
  console.log('Temporary accounts removed',cleared.length)
}
