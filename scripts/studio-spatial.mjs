// One temporary private creator on staging. Only --generate permits the three
// fixed environment builds. All publication and reset tests use Miniflare only.
import assert from 'node:assert/strict'
import {chooseQuickBuild,checkStudioTool,openStudioTool} from './studio-controls.mjs'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const live=process.argv.includes('--staging'), generate=!live || process.argv.includes('--generate')
const creator={username:'maps_'+randomUUID().slice(0,8),password:randomUUID()}
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:[
  "export {mazeAdventure} from './src/game3d/adventure'",
  "export {creativeWorld} from './src/creative/project'",
  "export {blackout} from './src/creative/blackout'",
  "export {rally} from './src/creative/free/examples'",
  "export {compatibilitySource} from './src/catalog'",
].join('\n')},write:false,format:'esm',bundle:true})
const {mazeAdventure,creativeWorld,blackout,rally,compatibilitySource}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const cases=[
  {mode:'maze',scope:'Maze',initial:mazeAdventure(),board:'scene-play',theme:'neon',weather:'sparks',vegetation:'none',
    prompt:'Transformă decorul din Iron Bunker Maze într-un buncăr cyberpunk neon cu pereți metalici, cabluri, țevi și scântei. Iluminare de urgență, accente violet. Fără vegetație. Păstrează traseul și gardienii.'},
  {mode:'fps',scope:'Map 2',initial:creativeWorld(blackout),board:'creative-play',theme:'overgrown',weather:'fireflies',vegetation:'vines',
    prompt:'O stație abandonată invadată de liane pe pereți, cu câteva ciuperci decorative, ceață ușoară, licurici și lumini verzi. Păstrează harta.'},
  {mode:'3d',scope:'3D world',initial:creativeWorld(rally),board:'free-play',theme:'ice',weather:'snow',vegetation:'pines',
    prompt:'Un peisaj arctic de gheață în lumina zilei, cu brazi înzăpeziți, cristale albastre și ninsoare. Fără ceață.'},
]
const promptFor=c=>c.mode==='maze'?c.prompt:'Environment ['+c.scope+']: '+c.prompt
const resetFor=c=>'Environment ['+c.scope+']: Reset environment to default.'
const issues=[]
let index=0,phase='setup',path,registered=false,count=0,providers=0,cost=0,allowed
const fake=body=>{
  assert.equal(body.text.format.name,'jotcade_spatial_environment_v1')
  assert.equal(body.store,false)
  assert(!body.input.includes(creator.username))
  const {format,selected,request,maps}=JSON.parse(body.input)
  const c=cases[index]
  assert.equal(request,promptFor(c))
  assert.equal(c.mode,format)
  assert.deepEqual(selected,index===1?[2]:[1])
  assert.equal(maps.length,1)
  providers++
  return {environments:[{maps:[],theme:c.theme,material:index===2?'ice':'metal',lighting:index?'day':'emergency',
    vegetation:c.vegetation,density:index?3:0,weather:c.weather,intensity:2,mist:index===1?1:0,
    accent:['#BB44FF','#55EE88','#25C6FF'][index],decor:[['pipes','cables'],['mushrooms','vines'],['crystals']][index]}]}
}
const {origin,local,login}=live?{origin:'https://staging.jotcade.com',login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await creativeLocal(fake,issues)
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const options={baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block'}
const context=await browser.newContext({...options,viewport:{width:1440,height:1000},httpCredentials:{...login,origin,send:'always'}})
const page=await context.newPage()
page.setDefaultTimeout(22000)
page.on('pageerror',e=>issues.push(e.name))
page.on('console',msg=>{if(msg.type()==='error'&&/shader error|WebGL: INVALID/i.test(msg.text()))issues.push('WebGL error')})
await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url())
  if(url.origin!==origin)return route.abort()
  if(req.method()==='POST' && url.pathname!==path){
    if(url.pathname==='/api/preview'&&generate&&allowed){
      const data=req.postDataJSON()
      if(data.chat?.action==='build' && data.prompt===allowed && '/api/games/'+data.projectId===path &&
          (!live || (count===index && data.version===1 && data.prompt===promptFor(cases[index])))){
        allowed=undefined
        count++
        return route.continue()
      }
    }
    issues.push('Unexpected write '+url.pathname)
    return route.abort()
  }
  return route.continue()
})
async function api(url,data,ctx=context){
  const r=await ctx.request.fetch(url,{method:data?'POST':'GET',data,headers:{Origin:origin},maxRetries:0,maxRedirects:0})
  assert.equal(r.status(),200,'HTTP '+r.status()+' for '+url)
  return r.json()
}
const id=name=>page.getByTestId('environment-'+name)
const btn=name=>page.getByRole('button',{name,exact:true})
const file=name=>'.tmp/spatial-'+(live?'staging-':'local-')+cases[index].mode+'-'+name+'.png'
const snap=async name=>{
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await page.screenshot({path:file(name)})
}
async function build(prompt,button){
  allowed=prompt
  const [r]=await Promise.all([page.waitForResponse(r=>r.url()===origin+'/api/preview'&&r.request().method()==='POST',{timeout:96000}),button.click()])
  const data=await r.json()
  assert.equal(r.status(),200,'Preview '+r.status()+' '+(data.error??''))
  if(prompt===resetFor(cases[index]))assert(data.local&&!data.receipt)
  else {
    assert(data.receipt?.costMicros>0)
    cost+=data.receipt.costMicros
    console.log(phase,'cost micros',data.receipt.costMicros)
    if(index)assert(data.playtest?.runs>0 && data.playtest.status==='passed')
  }
  return data.config
}
async function run(c){
  phase=c.mode+' setup'
  const base=c.initial
  const {game}=await api('/api/games',{draft:{title:base.title,description:base.description,config:base,prompt:'Private scene test'}})
  path='/api/games/'+game.id
  const first=!live&&(await api(path+'/publish',{version:1,visibility:'unlisted',expectedRelease:null})).game.live
  await page.goto('/studio/'+game.id)
  await checkStudioTool(page,id('open'))
  let button
  if(c.mode==='maze'&&generate){
    await page.getByRole('textbox',{name:'Message Jotcade AI'}).fill(c.prompt)
    await chooseQuickBuild(page)
    button=btn('Generate changes')
  }else{
    await openStudioTool(page,id('open'))
    await id('scope').selectOption(c.scope)
    await id('prompt').fill(c.prompt)
    await snap('dialog')
    button=id('generate')
  }
  if(!generate)return
  phase=c.mode+' build'
  const config=await build(promptFor(c),button)
  const item=config.atmosphere??config.creative?.environments?.[0]?.environment
  console.log(c.mode,JSON.stringify(item))
  assert.equal(item.theme,c.theme)
  assert.equal(item.weather,c.weather)
  assert.equal(item.vegetation,c.vegetation)
  assert.equal(compatibilitySource(config),compatibilitySource(base))
  const stripped=structuredClone(config)
  if(index){
    assert.deepEqual(config.creative.environments.map(e=>e.id),[index===1?blackout.scenes[1].id:'world'])
    delete stripped.creative.environments
  }else delete stripped.atmosphere
  assert.deepEqual(stripped,base)
  phase=c.mode+' preview'
  await id('changes').waitFor()
  if(index===1)assert.equal(await page.getByTestId('preview-map').inputValue(),'1')
  assert.equal((await api(path)).game.version,1)
  await btn('Play preview').click()
  const canvas=page.getByTestId(c.board)
  await canvas.waitFor()
  await page.waitForFunction(board=>Number(document.querySelector('[data-testid="'+board+'"]')?.dataset.triangles)>0,c.board)
  const metrics=await canvas.evaluate(c=>({calls:+c.dataset.drawCalls,triangles:+c.dataset.triangles}))
  console.log(c.mode,metrics)
  assert(metrics.calls>0&&metrics.triangles<600000)
  await canvas.screenshot({path:file('scene')})
  await snap('preview')
  await btn('Stop preview').click()
  phase=c.mode+' apply'
  const [save]=await Promise.all([page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST'),btn('Apply changes').click()])
  assert.equal(save.status(),200)
  const saved=(await api(path)).game
  assert.equal(saved.version,2)
  assert.deepEqual(saved.config,config)
  await page.reload()
  await checkStudioTool(page,id('open'))
  if(!live){
    const second=(await api(path+'/publish',{version:2,visibility:'unlisted',expectedRelease:first.number})).game.live
    assert.equal(first.compatibility,second.compatibility)
    const guest=await browser.newContext(options)
    const released=(await api('/api'+second.path,undefined,guest)).game
    if(index)assert.deepEqual(released.config.creative.environments,config.creative.environments)
    else assert.deepEqual(released.config.atmosphere,item)
    assert(!JSON.stringify(released).includes(c.prompt))
    await guest.close()
  }
  phase=c.mode+' phone'
  await page.setViewportSize({width:375,height:812})
  await openStudioTool(page,id('open'))
  await id('scope').selectOption(c.scope)
  await id('reset').waitFor()
  await snap('phone')
  if(!live){
    phase=c.mode+' free reset'
    assert.deepEqual(await build(resetFor(c),id('reset')),base)
  }
  await page.setViewportSize({width:1440,height:1000})
}
try{
  await api('/api/signup',creator)
  registered=true
  for(;index<cases.length;index++)await run(cases[index])
  assert.equal(count,generate?live?3:6:0)
  if(!live)assert.equal(providers,3)
  assert.deepEqual(issues,[])
  console.log('Spatial environments passed',live?'private staging':'local',cost,'micros')
}catch(e){
  console.error('Failed during',phase,count,'posts',issues.map(String).slice(0,3))
  if(cases[index])await snap('failure').catch(()=>{})
  throw e
}finally{
  try{
    if(registered){await api('/api/account/delete',{password:creator.password});console.log('Temporary creator removed.')}
  }finally{await browser.close();await local?.dispose()}
}
