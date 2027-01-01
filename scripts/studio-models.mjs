// Exercise the full browser -> site -> generator -> storage -> game path.
// Live mode only touches one disposable private draft, with one request per
// role when explicitly passed --generate. Publication is always local only.
import assert from 'node:assert/strict'
import {openStudioTool} from './studio-controls.mjs'
import {randomUUID} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'

const live=process.argv.includes('--staging'), r2=process.argv.includes('--r2')
const generate=!live || process.argv.includes('--generate')
const creator={username:'model_'+randomUUID().slice(0,8),password:randomUUID()}
const entries=buildSync({stdin:{resolveDir:process.cwd(),contents:[
  "export {moonlitAdventure,mazeAdventure} from './src/game3d/adventure'",
  "export {isModelSpec} from './src/modelSpec'",
].join('\n')},bundle:true,format:'esm',write:false})
const {moonlitAdventure,mazeAdventure,isModelSpec}=await import('data:text/javascript;base64,'+
  Buffer.from(entries.outputFiles[0].contents).toString('base64'))
const config=moonlitAdventure()
const draft={title:'Lantern Ridge',description:config.description,prompt:'Private three dimensional world.',config}
const requests=[
  {slot:'modelHero',style:'Fantasy',prompt:'Un cavaler cu coif turcoaz cu aripi aurii, vizieră întunecată, pelerină portocalie și cizme mari.'},
  {slot:'modelEnemy',style:'Sci-fi',prompt:'A crimson robot sentry with a single glowing amber eye, chunky shoulder armor and articulated steel boots.'},
  {slot:'modelProp',style:'Low poly',prompt:'A floating mint-green crystal framed by two golden rings and four sapphire points. A magical collectible.'},
]
const issues=[], ids={}, paid=[],metrics=[]
let path, registered=false,phase='setup', malformed=false, submitted=0
function provider(body) {
  assert.equal(body.model,'gpt-5.4-mini')
  assert.equal(body.store,false)
  assert(!JSON.stringify(body).includes(creator.username))
  assert.equal(body.text.format.name,'jotcade_model3d_v1')
  const {style,concept}=JSON.parse(body.input)
  const role=requests.findIndex(r=>r.prompt===concept && style===r.style)
  assert(role>=0)
  paid.push(role)
  if(malformed) return {parts:[]}
  const p={shape:'box',joint:'body',x:0,y:54,z:0,size:[40,40,22],rotation:[0,0,0],
    color:['#189a91','#cc2330','#39dd66'][role],glow:false,mirror:false}
  return {parts:[p,{...p,shape:'ball',y:90,size:[52,43,44],joint:'head'},
    {...p,x:-8,y:92,z:21,size:[6,8,3],joint:'head',color:'#ffd700',mirror:true,glow:true},
    {...p,x:-27,y:50,size:[12,30,12],shape:'capsule',joint:'leftArm',color:'#554444',mirror:true},
    {...p,x:-11,y:18,size:[16,36,20],joint:'leftLeg',color:'#553322',mirror:true}]}
}
const {origin,login,local}=live?{origin:'https://staging.jotcade.com',
  login:JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))}:await creativeLocal(provider,issues,{r2})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const options={baseURL:origin,ignoreHTTPSErrors:!live,serviceWorkers:'block'}
const account={...options,httpCredentials:{...login,origin,send:'always'}}
const ctx=await browser.newContext({...account,viewport:{width:1440,height:980}})
const guest=await browser.newContext(options)
const page=await ctx.newPage()
page.setDefaultTimeout(22000)
page.on('pageerror',e=>issues.push(e.name))
page.on('console',msg=>{if(msg.type()==='error'&&/shader error|WebGL: INVALID/i.test(msg.text())) issues.push('WebGL error')})
const id=name=>page.getByTestId('art-'+name)
const role=slot=>page.locator('[data-art-slot="'+slot+'"]')
const btn=name=>page.getByRole('button',{name,exact:true})
await page.route('**/*',route=>{
  const req=route.request(), url=new URL(req.url())
  if(url.origin!==origin) return route.abort()
  if(req.method()==='POST' && url.pathname!==path) {
    const expected=requests[submitted]
    if(url.pathname==='/api/artwork' && generate && expected &&
       Object.entries(expected).every(([k,v])=>req.postDataJSON()[k]===v)) {
      submitted++
      return route.continue()
    }
    issues.push('Unexpected write '+url.pathname)
    return route.abort()
  }
  return route.continue()
})
async function api(url,data,context=ctx,status=200,key) {
  const response=await context.request.fetch(url,{method:data?'POST':'GET',data,maxRetries:0,maxRedirects:0,
    headers:{Origin:origin,...(key?{'Idempotency-Key':key}:{})}})
  assert.equal(response.status(),status,'HTTP '+response.status()+' for '+url+' in '+phase)
  return response.json()
}
async function model(assetId,status,context=guest) {
  const res=await context.request.get('/api/artwork/'+assetId,{maxRedirects:0})
  assert.equal(res.status(),status)
  if(status===200) {
    assert.match(res.headers()['content-type'],/^application\/json/)
    assert.equal(res.headers()['cache-control'],'private, no-cache')
    assert.equal(res.headers()['cross-origin-resource-policy'],'same-origin')
    const file=await res.json()
    assert(isModelSpec(file))
    assert.deepEqual(Object.keys(file).sort(),['parts','version'])
    return file
  }
}
const snap=async suffix=>{
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
  await page.screenshot({path:'.tmp/models-'+(live?'staging-':'local-')+suffix+'.png'})
}
async function ready() {
  await page.locator('canvas[data-testid="art-preview"][data-ready="true"]').waitFor()
}
async function run(){
  phase='setup'
  await api('/api/signup',creator)
  registered=true
  const initial=(await api('/api/games',{draft})).game
  path='/api/games/'+initial.id
  await page.goto('/studio/'+initial.id)
  await openStudioTool(page,id('open'))
  for (const r of requests) assert(await role(r.slot).isVisible())
  if (!generate) return
  for (const r of requests) {
    phase=r.slot
    await role(r.slot).click()
    await id('prompt').fill(r.prompt)
    await id('style').selectOption({label:r.style})
    const [response]=await Promise.all([
      page.waitForResponse(res=>res.url()===origin+'/api/artwork'&&res.request().method()==='POST',{timeout:152000}),
      id('generate').click(),
    ])
    const data=await response.json()
    assert.equal(response.status(),200,'Request '+r.slot+' failed '+response.status()+' '+(data.error??''))
    const {asset,costMicros}=data
    assert.equal(asset.slot,r.slot)
    assert.equal(asset.prompt,r.prompt)
    ids[r.slot]=asset.id
    const spec=await model(asset.id,200,ctx)
    await model(asset.id,404)
    assert(costMicros>0)
    console.log(r.slot,'parts',spec.parts.length,'USD micros',costMicros)
    await ready()
    await id('preview').press('ArrowRight')
    if (r.slot!=='modelProp') await btn('Walk').click()
    await btn('Reset view').click()
    await snap(r.slot)
    if (!live) await api('/api/artwork',r,ctx,409,response.request().headers()['idempotency-key'])
  }
  assert.equal(submitted,3)
  phase='preview'
  await id('try').click()
  assert.equal((await api(path)).game.version,1)
  await btn('Preview stage 2').click()
  await btn('Play stage 2').click()
  const canvas=page.locator('canvas[data-testid="scene-play"][data-renderer="three"][data-draw-calls]')
  await canvas.waitFor({state:'visible'})
  const info=await canvas.evaluate(c=>({calls:Number(c.dataset.drawCalls),triangles:Number(c.dataset.triangles)}))
  assert(info.calls>0 && info.triangles>0 && info.triangles<600000)
  metrics.push(info)
  await snap('gameplay')
  await btn('Stop preview').click()
  phase='apply'
  const [save]=await Promise.all([page.waitForResponse(r=>r.url()===origin+path&&r.request().method()==='POST'),
    btn('Apply changes').click()])
  assert.equal(save.status(),200)
  const saved=(await api(path)).game
  assert.equal(saved.version,2)
  assert.deepEqual(saved.artwork,ids)
  assert.deepEqual(saved.config,draft.config)
  await page.reload()
  await openStudioTool(page,id('open'))
  await role('modelHero').click()
  await ready()
  await page.setViewportSize({width:375,height:790})
  await id('remove').click()
  await id('library').locator('[data-art-id="'+ids.modelHero+'"]').click()
  await ready()
  await id('preview').scrollIntoViewIfNeeded()
  await snap('phone')
  assert.equal(submitted,3)
  assert.equal((await api('/api/artwork')).assets.length,3)
  if(live) return
  phase='reuse in maze'
  const maze=mazeAdventure()
  const mazeDraft={title:maze.title,description:maze.description,prompt:'Private test.',config:maze}
  const bunker=(await api('/api/games',{draft:{...mazeDraft,artwork:{modelEnemy:ids.modelEnemy,modelProp:ids.modelProp}}})).game
  assert.equal(bunker.artwork.modelEnemy,ids.modelEnemy)
  await api('/api/games',{draft:{...mazeDraft,artwork:{modelHero:ids.modelHero}}},ctx,400)
  await api('/api/games',{draft:{...mazeDraft,artwork:{texture:ids.modelEnemy}}},ctx,400)
  phase='release'
  const first=(await api(path+'/publish',{version:2,visibility:'unlisted',expectedRelease:null})).game.live
  for (const asset of Object.values(ids)) await model(asset,200)
  const publicGame=JSON.stringify(await api('/api'+first.path,undefined,guest))
  assert(!publicGame.includes(requests[0].prompt) && publicGame.includes(ids.modelHero))
  const other=await browser.newContext(account)
  await api('/api/signup',{username:'other_maker',password:randomUUID()},other)
  await api('/api/games',{draft:saved},other,400)
  assert.equal((await api('/api/artwork',undefined,other)).assets.length,0)
  await api(path,{version:2,draft:{...draft,artwork:{}}})
  await model(ids.modelHero,200)
  const next=(await api(path+'/publish',{version:3,visibility:'unlisted',expectedRelease:first.number})).game.live
  assert.equal(first.compatibility,next.compatibility)
  await model(ids.modelHero,404)
  const restored=(await api(path+'/rollback',{version:3,number:first.number,expectedRelease:next.number})).game.live
  await model(ids.modelHero,200)
  await api(path+'/unpublish',{version:3,expectedRelease:restored.number})
  await model(ids.modelHero,404)
  phase='invalid model'
  malformed=true
  await api('/api/artwork',requests[0],ctx,422,randomUUID())
  assert.deepEqual(paid,[0,1,2,0])
  assert.equal((await api('/api/artwork')).assets.length,3)
}
try {
  await run()
  assert.deepEqual(issues,[])
  console.log('3D Art Studio OK',live?'staging private':r2?'local R2':'local SQLite',metrics)
} catch (e) {
  console.error('Model test failed in',phase,live?'':issues.map(String).slice(0,2))
  if (!live) await snap('failure').catch(()=>{})
  throw e
} finally {
  try {
    if (registered) {
      await api('/api/account/delete',{password:creator.password})
      console.log('Disposable creator removed.')
    }
  } finally {
    await browser.close()
    await local?.dispose()
  }
}
