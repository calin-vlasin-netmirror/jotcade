// Real local site, AI Worker, private owner, scene editor, release and anonymous browser.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {chromium} from 'playwright'
import {creativeLocal} from './creative-local.mjs'
const errors=[]
const text='Fă turnul auriu și adaugă o lumină caldă în vârf.'
let calls=0,models=0
const {local,origin,login}=await creativeLocal(body=>{
  if(body.text.format.name==='jotcade_model3d_v1'){
    models++
    assert.equal(JSON.parse(body.input).concept,'An emerald robot with a gold visor.')
  const p={shape:'box',joint:'body',x:0,y:54,z:0,size:[40,40,22],rotation:[0,0,0],
    color:'#3edd80',glow:false,mirror:false}
  return {parts:[p,{...p,shape:'ball',y:90,size:[52,43,44],joint:'head'},
    {...p,x:-8,y:92,z:21,size:[6,8,3],joint:'head',color:'#ffd700',mirror:true,glow:true},
    {...p,x:-27,y:50,size:[12,30,12],shape:'capsule',joint:'leftArm',color:'#554444',mirror:true},
    {...p,x:-11,y:18,size:[16,36,20],joint:'leftLeg',color:'#553322',mirror:true}]}
  }
  assert.equal(body.text.format.name,'jotcade_scene_edit_v1')
  assert.equal(body.store,false)
  const input=JSON.parse(body.input)
  assert.equal(input.request,text)
  assert.equal(input.current.kind,'tower')
  assert.equal(input.current.h,8)
  calls++
  const fields=props=>Object.entries(props).map(([key,value])=>({key,value}))
  return {commands:[
    {op:'edit',kind:'box',fields:fields({color:'#f3bc5d',metal:'0.85'})},
    {op:'add',kind:'light',fields:fields({color:'#ffd347',glow:'3',y:'8.4',name:'Beacon'})},
  ]}
},errors)
let browser,page
const screenshot=async label=>{
  await page.screenshot({path:'.tmp/scene43-'+label+'.jpg',quality:87})
  const bad=await page.locator('.j3-main,.j3-editor,.j3-top,.j3-stage,.j3-layers,.j3-inspector,.j3-prompt,.chat-heading').evaluateAll(
    ns=>ns.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(n=>n.className))
  assert.deepEqual(bad,[],label+' overflows: '+bad.join(','))
}
try{
  browser=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  const options={baseURL:origin,ignoreHTTPSErrors:true,serviceWorkers:'block'}
  page=await browser.newPage({...options,httpCredentials:{...login,origin,send:'always'},viewport:{width:1440,height:940}})
  page.setDefaultTimeout(16000)
  page.on('pageerror',e=>errors.push(e.message))
  const btn=name=>page.getByRole('button',{name,exact:true})
  const byId=id=>page.getByTestId(id)
  const post=(url,data)=>page.request.post(url,{headers:{Origin:origin},data})
  assert.equal((await post('/api/signup',{username:'scene_'+randomUUID().slice(0,8),password:randomUUID()})).status(),200)
  await page.goto('/studio?mode=creative&format=3d')
  await btn('Try Neon Rift').click()
  await page.waitForURL(/\/studio\/[a-f0-9-]{36}/)
  const path='/api/games/'+new URL(page.url()).pathname.split('/').at(-1)
  await byId('studio3d-open').click()
  const view=byId('studio-viewport')
  await view.waitFor()
  const editor=page.locator('.j3-editor')
  const add=async kind=>{await byId('studio3d-add').click();await byId('add-'+kind).click()}
  await add('tower')
  await editor.getByLabel('Height',{exact:true}).fill('8')
  await editor.getByLabel('Height',{exact:true}).press('Enter')
  await editor.getByLabel('Describe a 3D edit').fill(text)
  const [reply]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/api/studio/scene')),btn('Ask AI').click()])
  assert.equal(reply.status(),200,JSON.stringify(await reply.json()).slice(0,260))
  await editor.getByText('Beacon',{exact:true}).waitFor()
  assert.equal(await editor.getByLabel('Object color').inputValue(),'#f3bc5d')
  await btn('Undo').click()
  await editor.getByText('Beacon',{exact:true}).waitFor({state:'hidden'})
  await btn('Redo').click()
  await editor.getByText('Beacon',{exact:true}).waitFor()
  await btn('Dismiss').click({timeout:300}).catch(()=>{})
  await screenshot('desktop')
  await add('terrain')
  await btn('Raise').click()
  const bounds=await view.boundingBox()
  await view.click({position:{x:bounds.width*.5,y:bounds.height*.5}})
  await add('hero')
  await btn('Animation').click()
  const motion=editor.getByRole('combobox',{name:/Motion/})
  await motion.selectOption('path')
  await btn('Capture pose').click()
  await editor.getByLabel('Y',{exact:true}).fill('2')
  await editor.getByLabel('Y',{exact:true}).press('Enter')
  await btn('Capture pose').click()
  await btn('Simulate').click()
  await btn('Stop').click()
  await btn('Restore pose 1').click()
  await motion.selectOption('wave')
  await btn('Physics').click()
  await editor.getByRole('combobox',{name:/Body/}).selectOption('dynamic')
  await btn('Simulate').click()
  await btn('Stop').click()
  await page.setViewportSize({width:390,height:844})
  await btn('Inspect').waitFor()
  await screenshot('phone')
  await btn('Inspect').click()
  await screenshot('inspect')
  await btn('Layers').click()
  await screenshot('layers')
  await page.setViewportSize({width:1440,height:940})
  await byId('studio3d-add').click()
  await btn('Generate or reuse a model').click()
  await editor.getByLabel('3D model idea').fill('An emerald robot with a gold visor.')
  await btn('Generate model').click()
  await editor.getByText('Model',{exact:true}).first().waitFor()
  await byId('studio3d-preview').click()
  await btn('Apply changes').click()
  await btn('Apply changes').waitFor({state:'hidden'})
  const saved=(await (await page.request.get(path)).json()).game
  assert.equal(saved.version,2)
  const scene=saved.config.creative.studio
  assert.equal(scene.nodes[1].parent,scene.nodes[0].id)
  assert.equal(scene.nodes[3].motion,'wave')
  assert.equal(scene.nodes[3].poses[1][1],2)
  assert(scene.nodes[2].heights.some(h=>h>0))
  assert.equal(models,1)
  assert.equal(scene.nodes[4].model.version,1)
  await page.reload()
  await byId('studio3d-open').click()
  await editor.getByText('Beacon',{exact:true}).waitFor()
  await btn('Close 3D Studio').click()
  const published=await post(path+'/publish',{version:2,visibility:'unlisted',expectedRelease:null})
  assert.equal(published.status(),200)
  const link=(await published.json()).game.live.path
  const guest=await browser.newPage(options)
  const release=(await (await guest.request.get('/api'+link)).json()).game
  assert.deepEqual(release.config.creative.studio,scene)
  assert.equal(release.prompt,undefined)
  await guest.goto(link)
  await guest.getByRole('button',{name:'Play now',exact:true}).click()
  await guest.locator('canvas:visible').first().waitFor()
  assert.equal(calls,1)
  assert.deepEqual(errors,[])
  console.log('3D Studio passed: Neon Rift, Romanian AI edit, hierarchy, undo and redo, sculpt, animated physics, mobile layout, save v2, reload, guest release.')
}catch(e){
  console.error(errors)
  if(page)await page.screenshot({path:'.tmp/scene43-error.jpg'})
  throw e
}finally{
  await browser?.close()
  await local.dispose()
}
