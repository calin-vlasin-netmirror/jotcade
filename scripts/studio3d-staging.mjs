// Private throwaway account. No payments or publication. --live uses exactly
// one metered OpenAI request. --cloud checks a real map export, Blender 4.2 edit and reimport.
import assert from 'node:assert/strict'
import {decodeField} from './field-job.mjs'
import {randomUUID} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {chromium} from 'playwright'
import {unzipSync} from 'fflate'
const local=process.argv.includes('--local')
const live=process.argv.includes('--live'),cloud=process.argv.includes('--cloud')
assert(!(local&&(cloud||live)),'Run local tests separately')
const issues=[]
const mock=local?await (await import('./creative-local.mjs')).creativeLocal(body=>{
  assert.equal(body.text.format.name,'jotcade_battlefield_v1')
  const {selected,request}=JSON.parse(body.input)
  assert.equal(selected,'tower-0-1')
  assert(request.includes('Mută'))
  return {changes:[{op:'move',id:selected,kind:'tree',x:380,y:620}]}
},issues):null
const origin=mock?.origin??'https://staging.jotcade.com'
const {username,password}=mock?.login??JSON.parse(readFileSync('.dev.vars.staging-login.txt','utf8'))
mkdirSync('.tmp',{recursive:true})
const creator={username:'qa_'+randomUUID().slice(0,8),password:randomUUID()}
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
let ctx,registered=false,activePage
try{
  ctx=await browser.newContext({baseURL:origin,ignoreHTTPSErrors:local,serviceWorkers:'block',viewport:{width:1360,height:864},
    httpCredentials:{username,password,origin,send:'always'}})
  const page=activePage=await ctx.newPage()
  page.setDefaultTimeout(22000)
  const errors=[]
  let aiRequests=0,cloudRequests=0
  page.on('pageerror',e=>errors.push(e.name))
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin==='blob:'+origin||url.protocol==='blob:'&&url.origin===origin)return route.continue()
    if(url.origin!==origin)return route.abort()
    if(req.method()==='POST'&&url.pathname==='/api/studio/scene'&&(live||local)&&++aiRequests===1)return route.continue()
    if(req.method()==='POST'&&url.pathname==='/api/blender'&&cloud&&++cloudRequests<=3){
      const compressed=req.postDataBuffer()
      try{console.log('Verified map payload',compressed.length,decodeField(compressed).length)}
      catch(e){console.log('Invalid map',e.stack?.slice(0,420));if(compressed)writeFileSync('.tmp/failed45.gz',compressed)}
      return route.continue()
    }
    if(req.method()==='POST'&&!/^\/api\/games(?:\/[a-f0-9-]{36})?$/.test(url.pathname))return route.abort()
    return route.continue()
  })
  const r=await ctx.request.post('/api/signup',{headers:{Origin:origin},data:creator,maxRedirects:0})
  assert.equal(r.status(),200,'Test account unavailable')
  registered=true
  await page.goto('/studio?mode=creative&format=arena')
  const button=name=>page.getByRole('button',{name,exact:true})
  await button('Try Frostveil').click()
  await page.waitForURL(/\/studio\/[0-9a-f-]{36}/)
  const path='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  const open=page.getByTestId('studio3d-open')
  await open.click()
  await page.getByTestId('studio-viewport').waitFor()
  const tower=page.getByTestId('map-layer-tower-0-1'),x=page.getByTestId('map-x'),y=page.getByTestId('map-y')
  await tower.click()
  await page.screenshot({path:'.tmp/battlefield44-desktop.jpg'})
  async function exportMap(path){
    const summary=page.locator('.blender-export summary')
    await summary.click()
    await button('Export .blend').waitFor()
    const dl=page.waitForEvent('download',{timeout:162000}).catch(()=>null)
    const [res]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/blender')&&r.request().method()==='POST',{timeout:155000}),button('Export .blend').click()])
    if(!res.ok())console.log('Blender job failed',res.status(),(await res.text()).slice(0,190))
    assert.equal(res.status(),200,'Blender Cloud response')
    const file=await dl
    assert(file)
    const data=readFileSync(await file.path())
    assert.equal(data.subarray(0,12).toString(),'BLENDER-v402')
    writeFileSync(path,data)
    console.log('Cloud Blender',file.suggestedFilename(),data.length)
    await summary.click()
  }
  if(cloud)await exportMap('.tmp/Frostveil45.blend')
  const original=await x.inputValue()
  await x.fill('902');await y.fill('140')
  await button('Set position').click()
  await page.locator('.j3-toast[role=alert]').waitFor()
  assert(await button('Undo').isDisabled())
  await page.getByTestId('map-layer-core-0').click()
  await x.fill('95');await y.fill('905');await button('Set position').click()
  await button('Undo').click()
  await tower.click()
  assert.equal(await x.inputValue(),original)
  await button('Redo').click()
  await tower.click()
  if(live||local){
    await page.getByLabel('Describe a 3D edit').fill('Mută numai turnul albastru selectat la coordonatele exacte X 380 și Y 620, pe culoarul din mijloc. Lasă restul hărții neschimbat.')
    const [reply]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/studio/scene'),{timeout:60000}),button('Ask AI').click()])
    const data=await reply.json()
    assert.equal(reply.status(),200,data.error)
    assert.deepEqual(data.changes,[{op:'move',id:'tower-0-1',x:380,y:620}])
    assert.equal(aiRequests,1)
    console.log(local?'Local AI fixture passed':'Live OpenAI Romanian tower request passed',data.changes)
  }else{
    await x.fill('380');await y.fill('620');await button('Set position').click()
  }
  await page.waitForFunction(()=>document.querySelector('[data-testid="map-x"]')?.value==='380')
  assert.equal(await y.inputValue(),'620')
  await page.getByTestId('map-layer-waypoint-1-1').click()
  await x.fill('510');await y.fill('510');await button('Set position').click()
  await page.getByTestId('map-layer-camp-265-435').click()
  await x.fill('46');await y.fill('588');await button('Set position').click()
  await page.getByTestId('map-layer-camp-46-588').waitFor()
  if(cloud){
    await exportMap('.tmp/cloud45-map.blend')
    const edit=`import bpy,sys
objects={o.get("jotcade_id"):o for o in bpy.data.objects}
assert len(objects)>64 and any(i.packed_file for i in bpy.data.images)
tower=objects["tower-0-1"]
assert abs(tower.location.x+6)<.01 and abs(tower.location.y+6)<.01
tower.location.x=-5.5
tower.location.y=-5.5
tower.scale.z=1.2
tower.rotation_euler.z=0.45
tower.color=(0.3,0.8,1,1)
tower.data.vertices[0].co.z+=0.18
objects["ground"].data.vertices[8100].co.z+=0.35
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[-1], compress=True)`
    execFileSync(process.env.BLENDER_BIN||'blender',['--background','--factory-startup','--disable-autoexec','-t','2',
      resolve('.tmp/cloud45-map.blend'),'--python-exit-code','1','--python-expr',edit,'--',resolve('.tmp/cloud45-edited.blend')],
      {windowsHide:true,timeout:60000})
    const input=page.locator('.field-panel input[type=file]')
    await page.locator('.blender-export summary').click()
    await input.setInputFiles('.tmp/Frostveil45.blend')
    await page.getByText(/Different map or version/).waitFor()
    await input.setInputFiles('.tmp/cloud45-edited.blend')
    const apply=button('Apply map edits')
    try{await apply.waitFor({timeout:20000})}catch(e){console.log(await page.locator('.field-panel [role=status]').textContent());throw e}
    console.log('Import report',await page.locator('.field-review').innerText())
    await page.screenshot({path:'.tmp/import45.jpg'})
    await apply.click()
    await tower.click()
    assert.equal(await x.inputValue(),'390')
    await button('Undo').click()
    await tower.click()
    assert.equal(await x.inputValue(),'380')
    await button('Redo').click()
    await tower.click()
    assert.equal(await y.inputValue(),'610')
    await page.locator('.blender-export summary').click()
    await exportMap('.tmp/cloud45-reexport.blend')
    await page.locator('.blender-export summary').click()
    await input.setInputFiles('.tmp/cloud45-reexport.blend')
    await page.getByText('No supported changes detected.').waitFor()
    await page.locator('.blender-export summary').click()
  }
  await page.getByTestId('studio3d-add').click()
  await page.getByTestId('add-hero').click()
  await button('Animation').click()
  await page.getByRole('combobox',{name:'Motion'}).selectOption('wave')
  await button('Simulate').click()
  await button('Stop').click()
  const config=await ctx.request.get('/api/blender')
  assert.equal(config.status(),200)
  const {configured}=await config.json()
  await page.locator('.blender-export summary').click()
  for(const name of ['Download static GLB','Download Blender kit']){
    const [file]=await Promise.all([page.waitForEvent('download'),button(name).click()])
    const data=readFileSync(await file.path())
    if(name.endsWith('GLB'))assert.equal(data.subarray(0,4).toString(),'glTF')
    else{
      const zip=unzipSync(data)
      assert(zip['build_scene.py']&&zip['job.json'])
    }
  }
  await page.getByTestId('studio3d-preview').click()
  await button('Apply changes').click()
  await button('Apply changes').waitFor({state:'hidden'})
  const {game}=await (await ctx.request.get(path)).json()
  assert.equal(game.version,2)
  assert.equal(game.live,null)
  assert.equal(game.config.arena.studio.nodes[0].motion,'wave')
  assert.deepEqual(game.config.arena.mapEdits,{'core-0':{x:95,y:905},'tower-0-1':cloud?{x:390,y:610}:{x:380,y:620},'waypoint-1-1':{x:510,y:510}})
  assert(game.config.arena.terrain.some(t=>t.kind==='camp'&&t.x===46&&t.y===588))
  if(cloud){
    const a=game.config.arena,v=a.visualEdits['tower-0-1']
    assert.equal(v.s[1],1.2)
    assert.equal(v.r[1],.45)
    assert.notEqual(v.color,'#ffffff')
    assert.equal(a.meshEdits['tower-0-1'].bastion.length,1)
    assert.equal(a.sculpt.length,1)
    assert.equal(a.sculpt[0][2],7)
    console.log('Saved full Blender edit',v,a.sculpt)
  }
  await page.setViewportSize({width:390,height:844})
  await page.reload()
  await page.getByRole('tab',{name:'Chat'}).click()
  await open.click()
  await button('Layers').click()
  await page.locator('.j3-tree').getByText('Hero',{exact:true}).waitFor()
  await page.locator('.j3-mode').getByText('Map',{exact:true}).click()
  await tower.click()
  assert.equal(await x.inputValue(),cloud?'390':'380')
  await button('View').click()
  await page.waitForTimeout(480)
  await page.screenshot({path:'.tmp/battlefield44-mobile.jpg'})
  assert.deepEqual(errors,[])
  assert.deepEqual(issues,[])
  console.log(local?'Local':'Staging','private Frostveil passed: 3D edit, simulation, static GLB, Blender kit, v2 save, mobile reload. Remote Blender configured:',configured)
}catch(error){
  await activePage?.screenshot({path:'.tmp/battlefield44-error.jpg'}).catch(()=>{})
  throw error
}finally{
  try{
    if(registered){
      const res=await ctx.request.post('/api/account/delete',{headers:{Origin:origin},data:{password:creator.password},maxRedirects:0})
      assert(res.ok(),'Test account cleanup failed')
      console.log('Test account removed.')
    }
  }finally{await browser.close();await mock?.local.dispose()}
}
