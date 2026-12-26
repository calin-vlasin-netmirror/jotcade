// Local tests cover a public test marketplace in an ephemeral database.
// Staging uses one unlisted release, a private library, and no OpenAI calls.
import assert from 'node:assert/strict'
import {openStudioTool} from './studio-controls.mjs'
import {readFileSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const live=process.argv.includes('--staging')
const issues=[],cleanup=[]
let calls=0
const fake=body=>{
  assert.equal(body.text.format.name,'jotcade_creative_chat_v1')
  calls++
  return {reply:'Use a clear cyan signal on the gate and preserve the escape route. Pass '+calls+'.',suggestions:[]}
}
const bundle=buildSync({bundle:true,write:false,format:'esm',stdin:{resolveDir:process.cwd(),contents:[
  "export {moduleTemplates} from './src/creative/free/modules'",
  "export {blackout} from './src/creative/blackout'",
  "export {orbit} from './src/creative/free/examples'",
  "export {creativeWorld} from './src/creative/project'",
].join('\n')}})
const {blackout,creativeWorld,orbit,moduleTemplates}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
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
const file=()=>{
  const bytes=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0,1,0,0,1,1,1,0,1,0]).buffer)
  return {name:'fixture.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify({
    asset:{version:'2.0'},buffers:[{uri:'data:application/octet-stream;base64,'+bytes.toString('base64'),byteLength:bytes.length}],
    nodes:[{mesh:0}],scenes:[{nodes:[0]}],meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    bufferViews:[{buffer:0,byteLength:bytes.length}],accessors:[{bufferView:0,componentType:5126,count:6,type:'VEC3'}]}))}
}
let phase='setup',p
const shot=label=>p.screenshot({path:'.tmp/production-'+(live?'stage-':'local-')+label+'.png'})
const btn=name=>p.getByRole('button',{name,exact:true})
const id=name=>p.getByTestId(name)
try{
  const creator=await signup(),guest=await context(false)
  const config=creativeWorld(blackout)
  const {game}=await api(creator,'/api/games',{draft:{config,prompt:'Private notes',title:config.title,description:config.description}})
  const path='/api/games/'+game.id
  p=await creator.newPage()
  p.setDefaultTimeout(18000)
  p.on('pageerror',e=>issues.push(e.name))
  await p.goto('/studio/'+game.id)
  phase='team'
  await openStudioTool(p,id('team-open'))
  await p.getByRole('heading',{name:'AI production team'}).waitFor()
  await p.locator('.jc-team textarea').first().fill('Make the gate easier to spot.')
  await shot('team')
  if(!live){
    await btn('Run team review').click()
    await btn('Use brief in chat').click()
    assert.equal(calls,3)
    assert.match(await p.getByLabel('Message Jotcade AI').inputValue(),/cyan signal/)
    await openStudioTool(p,id('team-open'))
  }
  await p.locator('.jc-team summary').click()
  await p.getByLabel('Project memory').fill('Keep the entry door unlocked.')
  await btn('Preview memory change').click()
  await btn('Apply changes').click()
  await openStudioTool(p,id('scene-open'))
  await id('scene-board').waitFor()
  await shot('scene')
  await p.keyboard.press('Escape')
  await p.reload()
  assert.equal((await api(creator,path)).game.config.creative.memory,'Keep the entry door unlocked.')
  phase='model import'
  await openStudioTool(p,id('art-open'))
  await p.locator('button[data-art-slot^=model]').first().click()
  await p.locator('.mesh-control summary').click()
  await p.getByLabel('Import GLB or glTF').setInputFiles(file())
  await id('art-try').click()
  await btn('Apply changes').click()
  await p.getByText('Changes saved to your private draft.',{exact:true}).waitFor()
  const current=(await api(creator,path)).game
  assert.equal(current.version,3)
  const art='/api/artwork/'+Object.values(current.artwork)[0]
  assert.equal((await guest.request.get(art)).status(),404)
  const {game:{live:release}}=await api(creator,path+'/publish',{version:current.version,visibility:live?'unlisted':'public',expectedRelease:null})
  assert.equal((await guest.request.get(art)).status(),200)
  assert.equal((await api(guest,'/api'+release.path)).game.config.creative.memory,'')
  phase='market'
  await p.setViewportSize({width:390,height:844})
  await p.goto('/my-games')
  await id('market-open').click()
  await btn('List').click()
  if(!live){
    await p.locator('.lab-confirm input').check()
    await btn('List on staging').click()
    await p.getByText('Listing saved. Check Browse.').waitFor()
    const buyer=await signup()
    const exchange='/api/games/exchange'
    const catalog=await api(buyer,exchange,{action:'browse'})
    const offer=catalog.offers[0]
    const order={action:'buy',price:offer.price,id:offer.id}
    const {copy}=await api(buyer,exchange,order)
    assert.equal((await api(buyer,exchange,order)).copy,copy)
    const draft=(await api(buyer,'/api/games/'+copy)).game
    assert.equal(draft.prompt,'');assert.equal(draft.config.creative.memory,'');assert(!draft.artwork)
    await api(creator,exchange,{action:'list',id:game.id,license:true,kind:'frame',price:50,version:current.version})
    const store='/api/player/store'
    const g=await api(buyer,store,{action:'browse',slug:release.path.slice(6)})
    assert.equal(g.offers.length,1)
    await api(buyer,store,{action:'buy',price:50,id:g.offers[0].id})
    phase='asset packs'
    await api(creator,exchange,{action:'list',id:game.id,license:true,kind:'models',price:50,version:current.version})
    const samples=moduleTemplates.filter(t=>t.id.endsWith('_pack')).map(({id,source})=>({id,source}))
    assert.equal(samples.length,3)
    const level=creativeWorld({...orbit,scripts:[...orbit.scripts,...samples,{id:'extra',source:'function extraLife(n){ return n+1; }'}]})
    const fresh=await api(creator,'/api/games',{draft:{config:level,title:level.title,description:level.description,prompt:'Hidden'}})
    await api(creator,'/api/games/'+fresh.game.id+'/publish',{visibility:'public',version:1,expectedRelease:null})
    await api(creator,exchange,{action:'list',id:fresh.game.id,license:true,kind:'modules',price:50,version:1})
    const packs=await api(buyer,exchange,{action:'browse'})
    for(const name of ['models','modules']){
      const pack=packs.offers.find(o=>o.kind===name)
      assert(pack)
      await api(buyer,exchange,{action:'buy',id:pack.id,price:50})
    }
    const library=await api(buyer,'/api/artwork')
    assert.equal(library.assets.length,1)
    assert(!art.endsWith(library.assets[0].id))
    const moduleList=(await api(buyer,exchange,{action:'browse'})).modules
    assert.deepEqual(moduleList,level.creative.scripts.slice(3))
    await btn('Earnings').click()
    await p.getByText('200 test coins available').waitFor()
    await shot('store')
    const report=await api(creator,exchange,{action:'browse'})
    assert.equal(report.wallet.earned,200)
    await api(creator,exchange,{action:'settle',amount:200})
    phase='reusable content packs'
    for(const kind of ['maps','audio','textures','animations']){
      const isMap=kind==='maps'
      await api(creator,exchange,{action:'list',id:isMap?game.id:fresh.game.id,license:true,kind,price:25,version:isMap?current.version:1})
      const offer=(await api(buyer,exchange,{action:'browse'})).offers.find(o=>o.kind===kind)
      const result=await api(buyer,exchange,{action:'buy',id:offer.id,price:25})
      if(isMap)assert((await api(buyer,'/api/games/'+result.copy)).game.config.creative.scenes.length)
    }
    const purchases=await api(buyer,exchange,{action:'purchases'})
    for(const sample of samples)assert.equal(purchases.modules.filter(m=>m.id===sample.id).length,2)
    assert.equal((await api(buyer,'/api/player/membership',{slug:release.path.slice(6),action:'status'})).enabled,false)
  }else{
    await p.getByText(/Publish a public release first/).waitFor()
  }
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  await api(creator,path+'/unpublish',{version:3,expectedRelease:release.number})
  assert.equal((await guest.request.get(art)).status(),404)
  assert.deepEqual(issues,[])
  console.log('Production checks passed',live?'staging':'local','team requests simulated',calls)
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
