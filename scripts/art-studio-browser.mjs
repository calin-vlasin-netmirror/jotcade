// Exercise the React editor against an isolated, in-memory StudioStore.
// All browser requests are intercepted. There is no generator binding.
import assert from 'node:assert/strict'
import {existsSync,readFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH&&existsSync('node_modules/playwright-core/.local-browsers'))
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const bundle=(contents,options={})=>buildSync({
  bundle:true,write:false,stdin:{resolveDir:process.cwd(),loader:'tsx',contents},
  define:{'import.meta.env.MODE':'"staging"','process.env.NODE_ENV':'"production"'},
  jsx:'automatic',...options,
}).outputFiles[0].text
const script=bundle(`
  export {StudioStore} from './server/staging/accounts'
  export default {fetch:(request,env)=>env.DB.getByName('fixture').fetch(request)}
`,{format:'esm',external:['node:crypto']})
const client=bundle(`
  import {createRoot} from 'react-dom/client'
  import {ArtStudio} from './src/ArtStudio'
  import {moonlitAdventure} from './src/game3d/adventure'
  import {rigSample} from './src/game3d/rigAsset.fixture'
  const root=createRoot(document.querySelector('main'))
  window.config=moonlitAdventure()
  window.openStudio=game=>root.render(<ArtStudio key={game.id} game={game} prompt="" onClose={()=>root.render(null)}
    onPreview={art=>window.chosen=art}/>)
  window.fixture=()=>{
    const canvas=document.createElement('canvas')
    canvas.width=96;canvas.height=64
    const ctx=canvas.getContext('2d')
    const png=color=>{
      ctx.fillStyle=color;ctx.fillRect(0,0,96,64)
      return canvas.toDataURL()
    }
    const doc=JSON.parse(new TextDecoder().decode(rigSample()))
    const material=doc.materials[0]
    material.pbrMetallicRoughness={baseColorTexture:{index:0},metallicRoughnessTexture:{index:1}}
    material.normalTexture={index:2}
    doc.images=['#f03015','#005098','#8080ff'].map(color=>({uri:png(color)}))
    doc.textures=doc.images.map((_,source)=>({source}))
    const gradient=ctx.createLinearGradient(0,0,96,64)
    gradient.addColorStop(0,'#22304c');gradient.addColorStop(1,'#297580')
    return {doc,image:png(gradient)}
  }
`,{loader:{'.css':'empty'}})
const mf=new Miniflare(convertV4MiniflareOptions({
  cf:false,modules:true,script,compatibilityDate:'2026-03-01',compatibilityFlags:['nodejs_compat'],
  durableObjects:{DB:{className:'StudioStore',useSQLite:true,unsafeUniqueKey:'graphics'}},
}))
const origin='https://graphics.invalid'
const send=(path,body,session='')=>mf.dispatchFetch(origin+path,{
  headers:{'Content-Type':'application/json',Cookie:session},
  ...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)}),
})
async function signup(username){
  const response=await send('/api/signup',{username,password:crypto.randomUUID()})
  assert.equal(response.status,200)
  return response.headers.get('Set-Cookie').split(';')[0]
}
let browser,page
const errors=[]
try{
  const owner=await signup('art_owner'),other=await signup('art_other')
  const request=(path,body)=>send(path,body,owner)
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
  page=await browser.newPage({viewport:{width:1280,height:870},reducedMotion:'reduce'})
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url())
    assert.equal(url.origin,origin)
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><main></main>'})
    assert.match(url.pathname,/^\/api\/artwork/)
    const body=req.postDataJSON()??undefined
    if(body)assert(body.importMesh||body.importImage||body.savePack,'Unexpected generation request')
    const res=await request(url.pathname,body)
    await route.fulfill({status:res.status,contentType:res.headers.get('Content-Type'),body:Buffer.from(await res.arrayBuffer())})
  })
  await page.goto(origin)
  for(const file of ['style','art-studio'])await page.addStyleTag({content:readFileSync('src/'+file+'.css','utf8')})
  await page.addScriptTag({content:client})
  const config=await page.evaluate(()=>window.config)
  const draft={config,title:config.title,description:config.description,prompt:'Studio checks'}
  const create=async()=>{
    const result=await (await request('/api/games',{draft})).json()
    assert(result.game,result.error)
    await page.evaluate(game=>window.openStudio(game),result.game)
    return result.game.id
  }
  const project=await create()
  const {image,doc}=await page.evaluate(()=>window.fixture())
  const file={name:'landscape.png',mimeType:'image/png',buffer:Buffer.from(image.split(',')[1],'base64')}
  const btn=name=>page.getByRole('button',{name,exact:true})
  const preview=page.getByTestId('art-preview')
  const slot=name=>page.locator('[data-art-slot="'+name+'"]').click()
  for(const name of ['background','texture']){
    await slot(name)
    await page.locator('.mesh-control summary').click()
    await page.getByLabel('Import '+name,{exact:true}).setInputFiles(file)
    await preview.waitFor()
    const [width,height]=await preview.evaluate(async image=>{await image.decode();return [image.naturalWidth,image.naturalHeight]})
    assert.deepEqual([width,height],[name==='background'?1536:1024,1024])
  }
  await slot('modelHero')
  await page.locator('.mesh-control summary').click()
  await page.getByLabel('Import GLB or glTF').setInputFiles({
    name:'rig.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify(doc)),
  })
  await page.locator('[data-testid="art-preview"][data-ready="true"]').waitFor()
  const color=await preview.evaluate(c=>Array.from(c.getContext('2d').getImageData(c.width/2,c.height/2,1,1).data))
  assert(color[0]>color[1]*2&&color[3]===255,'Expected red PBR surface, got '+color)
  await page.getByText('Gameplay animations',{exact:true}).click()
  await page.getByLabel('jump motion').selectOption('1')
  await btn('Save a copy').click()
  await page.getByTestId('art-library').locator('button').nth(1).waitFor()
  await page.locator('[data-testid="art-preview"][data-ready="true"]').waitFor()
  await page.locator('.art-collection summary').click()
  await btn('Foundry').click()
  await page.getByLabel('Collection name').fill('Bronze')
  await btn('Save collection').click()
  await btn('Update collection').waitFor()
  const {assets,packs}=await (await request('/api/artwork')).json()
  assert.equal(assets.length,4)
  assert.equal(packs.length,1)
  const pack=packs[0]
  assert.match(pack.direction,/copper/)
  const modelPath='/api/artwork/'+pack.artwork.modelHero
  const saved=await (await request(modelPath)).json()
  assert.deepEqual(saved.rig.motions,{jump:1})
  assert.equal(saved.parts[0].color,'#ffffff')
  const channel=key=>[...Buffer.from(saved.atlas[key],'base64').subarray(0,4)]
  assert.deepEqual(channel('base'),[240,48,21,152])
  assert.deepEqual(channel('mask'),[128,128,255,80])
  assert.equal((await request('/api/artwork',{savePack:{...pack,revision:0}})).status,409)
  assert.equal((await send('/api/artwork',{savePack:pack},other)).status,404)
  assert.deepEqual((await (await send('/api/artwork',undefined,other)).json()).packs,[])
  assert.equal((await send(modelPath)).status,404)
  assert.equal((await request('/api/artwork',{slot:'texture',importImage:'bad data'})).status,422)
  await page.setViewportSize({width:390,height:844})
  await page.locator('.promo-card summary').click()
  for(const [format,size] of [['Link preview',[1200,630]],['Square post',[1080,1080]],['Vertical story',[1080,1920]]]){
    await page.locator('.promo-card select').selectOption(format)
    await btn('Create image').click()
    const canvas=page.locator('.promo-card canvas')
    await canvas.waitFor()
    assert.deepEqual(await canvas.evaluate(c=>[c.width,c.height]),size)
    const [download]=await Promise.all([page.waitForEvent('download'),btn('Save PNG').click()])
    const bytes=readFileSync(await download.path())
    assert.equal(bytes.toString('ascii',1,4),'PNG')
    assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20)],size)
  }
  assert(await page.locator('.art-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Mobile overflow')
  await create()
  await page.locator('.art-collection summary').click()
  await btn('Bronze · 3 compatible').click()
  await page.getByTestId('art-try').click()
  assert.deepEqual(await page.evaluate(()=>window.chosen),pack.artwork)
  assert.deepEqual(errors,[])
  console.log('Art Studio OK · image imports, textured rig, clip binding, private collection, mobile and three PNG exports')
}catch(error){
  console.error(errors,await page?.locator('[role=alert]').allTextContents())
  throw error
}finally{
  await browser?.close()
  await mf.dispose()
}
