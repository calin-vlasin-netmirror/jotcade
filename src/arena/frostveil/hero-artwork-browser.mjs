// Requires the local dist-staging build and both dry-run Workers.
// This imports a local skinned GLB through Art Studio. No live generation.
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {randomUUID} from 'node:crypto'
import {resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {openStudioTool} from '../../../scripts/studio-controls.mjs'
import {creativeLocal} from '../../../scripts/creative-local.mjs'

const code=buildSync({stdin:{resolveDir:resolve('src/arena/frostveil'),contents:`
  export {rigSample} from '../../game3d/rigAsset.fixture'
  import {frostSpec} from './spec'
  import {arenaWorld} from '../project'
  export const config=arenaWorld(frostSpec,'Northern Crowns')
`},bundle:true,write:false,platform:'node',format:'esm'})
const {config,rigSample}=await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].contents).toString('base64'))
const issues=[]
const {local,origin,login}=await creativeLocal(()=>{throw Error('No AI request expected')},issues,{r2:true})
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
const creator={username:'gear_'+randomUUID().slice(0,7),password:randomUUID()}
const opts={baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block',viewport:{width:1380,height:950}}
const studio=await browser.newContext({...opts,httpCredentials:{...login,origin,send:'always'}})
const guest=await browser.newContext(opts)
let registered=false,phase='signup'
async function open(ctx){
  const p=await ctx.newPage()
  p.setDefaultTimeout(26000)
  p.on('pageerror',e=>issues.push(e.message))
  p.on('console',m=>{if(m.type()==='error'&&/shader|webgl/i.test(m.text()))issues.push(m.text().slice(0,250))})
  await p.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort())
  return p
}
async function api(path,data){
  const r=await studio.request.fetch(path,{method:data?'POST':'GET',headers:{Origin:origin},data,maxRedirects:0})
  assert.equal(r.status(),200,phase+' HTTP '+r.status()+' '+path)
  return r.json()
}
let page
const btn=name=>page.getByRole('button',{name,exact:true})
const shot=label=>page.screenshot({path:'.tmp/arena-heroes/'+label+'.jpg',quality:92})
mkdirSync('.tmp/arena-heroes',{recursive:true})
try{
  await api('/api/signup',creator)
  registered=true
  phase='create draft'
  const {game}=await api('/api/games',{draft:{title:config.title,description:config.description,prompt:'Original arena',config}})
  const path='/api/games/'+game.id
  page=await open(studio)
  await page.goto('/studio/'+game.id)
  phase='model import'
  await openStudioTool(page,page.getByTestId('art-open'))
  await page.locator('[data-art-slot="modelHero"]').click()
  await page.getByTestId('arena-model-target').selectOption('vaeli')
  await page.locator('.mesh-control summary').click()
  const [upload]=await Promise.all([
    page.waitForResponse(r=>r.url()===origin+'/api/artwork'&&r.request().method()==='POST'),
    page.getByLabel('Import GLB or glTF').setInputFiles({
      name:'hero.glb',mimeType:'model/gltf-binary',buffer:Buffer.from(rigSample(true))
    })
  ])
  assert.equal(upload.status(),200)
  const id=(await upload.json()).asset.id
  await page.locator('canvas[data-testid="art-preview"][data-ready="true"]').waitFor()
  await shot('glb-editor')
  phase='save'
  await page.getByTestId('art-try').click()
  await btn('Apply changes').click()
  await btn('Apply changes').waitFor({state:'hidden'})
  const {game:updated}=await api(path)
  assert.equal(updated.version,2)
  assert.equal(updated.artwork.modelHero,id)
  assert.equal(updated.config.arena.modelSlots.modelHero,'vaeli')
  const url='/api/artwork/'+id
  assert.equal((await guest.request.get(url)).status(),404)
  phase='unlisted guest'
  const {game:{live:release}}=await api(path+'/publish',{version:2,visibility:'unlisted',expectedRelease:null})
  page=await open(guest)
  await page.goto(release.path)
  const [res]=await Promise.all([page.waitForResponse(r=>r.url()===origin+url),
    page.getByTestId('frostveil-practice').click()])
  assert.equal(res.status(),200)
  const mesh=await res.json()
  assert.equal(mesh.rig.bones.length,2)
  assert(mesh.rig.clips.length>0)
  await page.locator('.fv-grid').getByRole('button',{name:'Vaeli',exact:true}).click()
  await btn('Enter battle').click()
  await page.waitForFunction(()=>Number(document.querySelector('.fv-match')?.dataset.tick)>5)
  await shot('glb-loaded')
  assert.deepEqual(issues,[])
  console.log('Arena GLB upload, assignment, privacy, publication and guest 3D rendering passed.')
}catch(error){
  console.error(phase,issues.slice(0,2))
  if(page)await shot('glb-failure').catch(()=>{})
  throw error
}finally{
  try{if(registered)await api('/api/account/delete',{password:creator.password})}
  finally{await browser.close();await local.dispose()}
}
