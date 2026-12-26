// Production accounts, live releases and creator drafts are never touched.
// --staging --generate permits two fixed builds. No retries or public links.
import assert from 'node:assert/strict'
import {checkStudioTool,openStudioTool} from './studio-controls.mjs'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const live=process.argv.includes('--staging'), generate=!live || process.argv.includes('--generate')
const creator={username:'env_'+randomUUID().slice(0,8),password:randomUUID()}
const bundle=buildSync({entryPoints:['src/game3d/adventure.ts'],write:false,format:'esm',bundle:true})
const {moonlitAdventure}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const config=moonlitAdventure()
const draft={title:config.title,description:config.description,prompt:'Private scenery test',config}
const ideas=[
  'O pădure fermecată cu stejari, ciuperci luminoase, o cascadă și licurici. Noapte cu lumină de lună, ceață slabă și ploaie ușoară.',
  'În lumea 2 vreau tundră cu brazi deși, cristale turcoaz, castel, ninsoare și lumină la răsărit. Păstrează regulile jocului.',
]
const prompts=['Environment [Stage 3]: '+ideas[0],ideas[1],'Environment [Stage 3]: Reset environment to default.']
const forest={biome:'forest',lighting:'moonlight',vegetation:'oaks',density:2,weather:'rain',intensity:1,mist:1,
  decor:['waterfall','fireflies','mushrooms'],surface:'grass',landmark:'none',accent:'#22CEDB'}
const snow={...forest,biome:'tundra',lighting:'dawn',weather:'snow',vegetation:'pines',density:3,decor:['crystals'],landmark:'castle'}
const issues=[]
let posted=0,providers=0,phase='setup',path,registered=false,cost=0
const fake=body=>{
  assert.equal(body.text.format.name,'jotcade_environment_v1')
  assert.equal(body.store,false)
  assert(!body.input.includes(creator.username))
  const input=JSON.parse(body.input)
  assert.equal(input.request,prompts[providers])
  assert.deepEqual(input.current.map(s=>s.stage),providers?[6,7,8,9,10]:[3])
  assert.deepEqual(input.selected,input.current.map(s=>s.stage))
  return {environments:[{...(providers++?snow:forest),stages:[]}]}
}
const {origin,local,login}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await creativeLocal(fake,issues)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const options={baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block'}
const context=await browser.newContext({...options,viewport:{width:1440,height:990},httpCredentials:{...login,origin,send:'always'}})
const page=await context.newPage()
page.setDefaultTimeout(19000)
page.on('pageerror',err=>issues.push(err.name))
page.on('console',msg=>{if(msg.type()==='error'&&/shader error|WebGL: INVALID/i.test(msg.text()))issues.push('WebGL error')})
await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.origin!==origin)return route.abort()
  if(req.method()==='POST' && url.pathname!==path){
    if(url.pathname==='/api/preview'&&generate&&posted<(live?2:3)){
      const data=req.postDataJSON()
      if(data.chat?.action==='build' && data.prompt===prompts[posted] && '/api/games/'+data.projectId===path && data.version===posted+1){
        posted++
        return route.continue()
      }
    }
    issues.push('Unexpected write '+url.pathname)
    return route.abort()
  }
  return route.continue()
})
async function api(url,data,ctx=context) {
  const res=await ctx.request.fetch(url,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  assert.equal(res.status(),200,'HTTP '+res.status()+' for '+url)
  return res.json()
}
const id=k=>page.getByTestId('environment-'+k)
const btn=name=>page.getByRole('button',{name,exact:true})
const snap=async suffix=>{
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await page.screenshot({path:'.tmp/environment-'+(live?'staging-':'local-')+suffix+'.png'})
}
const build=async button=>{
  const [r]=await Promise.all([page.waitForResponse(res=>res.url()===origin+'/api/preview'&&res.request().method()==='POST',{timeout:102000}),button.click()])
  const data=await r.json()
  assert.equal(r.status(),200,'Preview '+r.status()+' '+(data.error??''))
  if(posted<=2){
    assert(data.receipt?.costMicros>0)
    cost+=data.receipt.costMicros
    console.log(phase,'cost micros',data.receipt.costMicros)
  }else assert(data.local&&!data.receipt)
  return data.config
}
async function verify(candidate,before,indices,expected) {
  const {stages,...rest}=candidate
  const {stages:old,...oldRest}=before
  assert.deepEqual(rest,oldRest)
  assert.equal(stages.length,15)
  for(const [i,stage] of stages.entries()){
    if(!indices.includes(i+1)){assert.deepEqual(stage,old[i]);continue}
    assert.deepEqual({...stage,environment:undefined},{...old[i],environment:undefined})
    const e=stage.environment
    if(i+1===indices[0])console.log('Stage',i+1,JSON.stringify(e))
    assert.equal(e.weather,expected.weather)
    assert.equal(e.lighting,expected.lighting)
    assert.equal(e.vegetation,expected.vegetation)
    assert(e.decor.includes(expected.decor[0]))
  }
  await id('changes').waitFor()
  await page.getByTestId('preview-environment').filter({hasText:expected.weather}).waitFor()
  assert.deepEqual((await api(path)).game.config,before)
  await btn('Play stage '+indices[0]).click()
  const canvas=page.locator('canvas[data-testid="scene-play"][data-renderer=three][data-draw-calls]')
  await canvas.waitFor()
  await page.waitForFunction(()=>Number(document.querySelector('[data-testid=scene-play]')?.dataset.triangles)>0)
  const info=await canvas.evaluate(c=>({calls:+c.dataset.drawCalls,triangles:+c.dataset.triangles}))
  console.log('Render',info)
  assert(info.triangles<600000)
  await snap(expected.weather)
  await canvas.screenshot({path:'.tmp/environment-'+(live?'staging-':'local-')+expected.weather+'-scene.png'})
  await btn('Stop preview').click()
  const [save]=await Promise.all([page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST'),btn('Apply changes').click()])
  assert.equal(save.status(),200)
  const saved=(await api(path)).game
  assert.equal(saved.version,posted+1)
  assert.deepEqual(saved.config,candidate)
  await page.reload()
  await checkStudioTool(page,id('open'))
}
async function run(){
  await api('/api/signup',creator)
  registered=true
  const initial=(await api('/api/games',{draft})).game
  path='/api/games/'+initial.id
  let first
  if(!live)first=(await api(path+'/publish',{version:1,visibility:'unlisted',expectedRelease:null})).game.live
  await page.goto('/studio/'+initial.id)
  phase='stage dialog'
  await openStudioTool(page,id('open'))
  assert.equal(await id('scope').locator('option').count(),19)
  await id('scope').selectOption('Stage 3')
  await id('prompt').fill(ideas[0])
  await snap('dialog')
  if(!generate)return
  const one=await build(id('generate'))
  await verify(one,config,[3],forest)
  phase='world chat'
  await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(ideas[1])
  const two=await build(btn('Generate changes'))
  await verify(two,one,[6,7,8,9,10],snow)
  phase='phone'
  await page.setViewportSize({width:375,height:812})
  await openStudioTool(page,id('open'))
  await id('scope').selectOption('World 2')
  await id('reset').waitFor()
  await snap('phone')
  assert.equal(posted,2)
  if(live)return
  phase='local publication and reset'
  const second=(await api(path+'/publish',{version:3,visibility:'unlisted',expectedRelease:first.number})).game.live
  assert.equal(first.compatibility,second.compatibility)
  const guest=await browser.newContext(options)
  const released=(await api('/api'+second.path,undefined,guest)).game
  assert.deepEqual(released.config,two)
  assert(!JSON.stringify(released).includes('pădure fermecată'))
  await guest.close()
  await id('scope').selectOption('Stage 3')
  const third=await build(id('reset'))
  assert.deepEqual(third.stages[2],config.stages[2])
  assert.deepEqual(third.stages.slice(5,10),two.stages.slice(5,10))
  assert.equal(providers,2)
  assert.equal(posted,3)
}
try{
  await run()
  assert.deepEqual(issues,[])
  console.log('Environment studio passed',live?'private staging':'local',cost,'micros')
}catch(e){
  console.error('Failed during',phase,posted,'posts',issues.map(String).slice(0,2))
  await snap('failure').catch(()=>{})
  throw e
}finally{
  try{
    if(registered){
      await api('/api/account/delete',{password:creator.password})
      console.log('Temporary creator removed.')
    }
  }finally{
    await browser.close()
    await local?.dispose()
  }
}
