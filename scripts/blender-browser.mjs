// Self-contained browser checks. No remote traffic, login or invoice.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import {readFile} from 'node:fs/promises'
import {gzipSync} from 'node:zlib'
import {unzipSync,strFromU8} from 'fflate'
import assert from 'node:assert/strict'
import {verifyBlenderEdge} from './blender-workerd.mjs'
import {decodeField} from './field-job.mjs'
import {processBlenderJob} from './blender-worker.mjs'
await verifyBlenderEdge()
const bundle=await build({
  stdin:{contents:`
    import {createRoot} from 'react-dom/client'
    import BlenderExport from './src/studio3d/BlenderExport'
    import FieldPanel from './src/studio3d/blender/FieldPanel'
    import {defaultScene,newNode} from './src/studio3d/scene'
    import {frostSpec} from './src/arena/frostveil/spec'
    const n={...newNode('tower','tower'),x:11}
    const t={...newNode('tree','tree'),x:3}
    const s={...defaultScene(),nodes:[n,t,{...newNode('terrain','hill'),hidden:true}]}
    const layers={...s,nodes:[{...newNode('group','forest'),ry:25},n,
      {...t,texture:'wood',parent:'forest',ry:15,rx:10,rz:-20},s.nodes[2]]}
    const map=location.pathname==='/map'
    createRoot(document.getElementById('root')).render(map?
      <FieldPanel scene={layers} arena={frostSpec} busy={()=>{}} locked={false} apply={review=>{window.applied=review.arena.mapEdits}}/>:
      <BlenderExport scene={s} selected={n.id}/>)
  `,loader:'tsx',resolveDir:process.cwd()},
  jsx:'automatic',platform:'browser',bundle:true,loader:{'.py':'text'},outdir:'.tmp/blender-test-ui',write:false,
})
const js=bundle.outputFiles.find(f=>f.path.endsWith('.js')).text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const issues=[],posts=[],jobs=[]
  let cloud=false,mesh
  const page=await browser.newPage({viewport:{width:360,height:740},acceptDownloads:true})
  page.setDefaultTimeout(45000)
  page.on('pageerror',e=>issues.push(e))
  await page.route('**/*',async r=>{
    const url=new URL(r.request().url())
    if(url.origin!=='http://127.0.0.1:8199')return r.abort()
    if(r.request().method()!=='GET')posts.push(r.request().method())
    if(url.pathname==='/api/blender'){
      if(r.request().method()==='GET')return r.fulfill({json:{configured:cloud,native:cloud}})
      const format=r.request().headers()['x-blender-format']
      if(format==='field'){
        assert.equal(r.request().headers()['content-type'],'application/x-jotcade-field+gzip')
        const field=JSON.parse(decodeField(r.request().postDataBuffer()))
        jobs.push({format,...field})
        // When the native binary is available, simulate a tower edit in the
        // original coordinate frame, then verify preview and explicit apply.
        field.roots.find(o=>o.id==='tower-0-1').p[0]=-6
        field.roots.find(o=>o.id==='tower-0-1').p[2]=6
        const body=process.env.BLENDER_BIN?await processBlenderJob(Buffer.from(JSON.stringify(field)),undefined,'field')
          :gzipSync('BLENDER-v402'+'x'.repeat(60))
        return r.fulfill({contentType:'application/x-jotcade-blend+gzip',body})
      }
      jobs.push({format,...r.request().postDataJSON()})
      if(format==='blend')return r.fulfill({contentType:'application/x-blender',body:'BLENDER-v402'+'x'.repeat(60)})
      if(format==='glb')return r.fulfill({contentType:'model/gltf-binary',body:mesh})
      return r.abort()
    }
    if(url.pathname==='/bundle.js')return r.fulfill({contentType:'text/javascript',body:js})
    return r.fulfill({contentType:'text/html',body:'<div id="root"></div><script src="/bundle.js"></script>'})
  })
  await page.goto('http://127.0.0.1:8199/')
  await page.locator('.blender-export summary').click()
  async function get(name){
    const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name}).click()])
    return readFile(await download.path())
  }
  function asGLB(data){
    assert.equal(data.toString('ascii',0,4),'glTF')
    const json=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
    assert(!json.buffers[0].uri)
    return json
  }
  const all=asGLB(await get('Download static GLB'))
  assert(all.nodes.some(n=>n.name==='Tree'))
  assert(!all.nodes.some(n=>n.name==='Terrain'))
  await page.getByLabel('Only Tower',{exact:false}).check()
  const selected=asGLB(await get('Download static GLB'))
  assert(selected.nodes.some(n=>n.name==='Tower'))
  assert(!selected.nodes.some(n=>n.name==='Tree'))
  const files=unzipSync(await get('Download Blender kit'))
  const job=JSON.parse(strFromU8(files['job.json']))
  assert.equal(job.scene.nodes.length,1)
  assert.equal(job.scene.nodes[0].x,0)
  assert.equal(job.selected,'tower')
  assert.equal(strFromU8(files['build_scene.py']),await readFile('src/studio3d/blender/build_scene.py','utf8'))
  assert.deepEqual(posts,[])
  cloud=true
  await page.goto('http://127.0.0.1:8199/')
  await page.locator('.blender-export summary').click()
  mesh=await get('Download static GLB')
  assert(asGLB(mesh).nodes.some(n=>n.name==='Tower'))
  const blend=await get('Download .blend from cloud')
  assert.equal(blend.toString('ascii',0,12),'BLENDER-v402')
  assert.deepEqual(await get('Build GLB on server'),mesh)
  assert.deepEqual(jobs.map(j=>j.format),['blend','glb'])
  assert.equal(jobs[0].selected,'')
  assert(jobs[0].scene.nodes.some(n=>n.id==='tower'))
  assert(!jobs[0].scene.nodes.some(n=>n.hidden))
  assert.deepEqual(posts,['POST','POST'])

  await page.goto('http://127.0.0.1:8199/map')
  await page.locator('.blender-export summary').click()
  assert.equal(await page.getByLabel('Map part').count(),0)
  const kit=unzipSync(await get('Download Blender kit'))
  assert.equal(strFromU8(kit['build_field.py']),await readFile('src/studio3d/blender/build_field.py','utf8'))
  const field=JSON.parse(strFromU8(kit['job.json']))
  assert.equal(field.version,2)
  assert.match(field.identity,/^[0-9a-f-]{36}$/)
  assert(field.ground.startsWith('iVBOR')&&field.meshes.some(m=>m.texture&&m.uv))
  const ids=field.roots.map(r=>r.id)
  assert(ids.length>64&&ids.includes('tower-0-1')&&ids.includes('waypoint-1-1'))
  assert(ids.includes('studio:tower')&&ids.includes('studio:tree')&&!ids.includes('studio:hill'))
  assert.equal(field.roots.find(r=>r.id==='studio:tree').parent,'studio:forest')
  assert(field.meshes.some(m=>m.pattern==='wood'&&m.uv))
  assert.deepEqual(posts,['POST','POST'])
  const file=await get('Export .blend')
  assert.equal(file.toString('ascii',0,12),'BLENDER-v402')
  assert.equal(jobs[2].format,'field')
  assert.equal(jobs[2].identity,field.identity)
  assert.deepEqual(jobs[2].roots.map(r=>r.id),ids)
  assert(!('customHeroes' in jobs[2]))
  const input=page.locator('input[type=file][aria-label="Import .blend"]')
  const load=buffer=>input.setInputFiles({name:'Map.blend',mimeType:'application/x-blender',buffer})
  await load(Buffer.from('not a map'))
  await page.getByRole('status').filter({hasText:'invalid'}).waitFor()
  assert.equal(await page.getByRole('button',{name:'Apply map edits'}).count(),0)
  if(process.env.BLENDER_BIN){
    await load(file)
    const apply=page.getByRole('button',{name:'Apply map edits'})
    await apply.waitFor()
    assert.equal(await page.evaluate(()=>window.applied),undefined)
    await apply.click()
    assert.deepEqual(await page.evaluate(()=>window.applied['tower-0-1']),{x:380,y:620})
  }
  assert.deepEqual(posts,['POST','POST','POST'])
  assert.deepEqual(issues,[])
  console.log('Browser verified visible layers, GLB, local kits, one complete cloud map and local import.'+
    (process.env.BLENDER_BIN?' Native edit preview and apply passed.':''))
}finally{
  await browser.close()
}
