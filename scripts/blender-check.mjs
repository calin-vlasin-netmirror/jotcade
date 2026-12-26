// Runs the real local Blender kit, re-imports its animated GLB, then tests the
// worker over loopback. All job files are temporary and synthetic.
import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
import {execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {randomBytes,randomUUID} from 'node:crypto'
import {copyFile,mkdir,mkdtemp,readFile,writeFile,stat,rm} from 'node:fs/promises'
import {gzipSync,gunzipSync} from 'node:zlib'
import {join,resolve,dirname,basename} from 'node:path'
import {pathToFileURL} from 'node:url'
import {blenderServer,blenderFailure,preflight} from './blender-worker.mjs'
const base=resolve('.tmp')
await mkdir(base,{recursive:true})
const temp=await mkdtemp(join(base,'blender-test-'))
const token=randomBytes(32).toString('hex')
const server=blenderServer(token)
try{
  assert.equal(blenderFailure('error while loading shared libraries: libXrender.so.1: private path',null,127,false),'missing-libXrender.so.1')
  assert.equal(blenderFailure('private object name',null,1,false),'exit-1')
  assert.equal(blenderFailure('', 'SIGKILL',null,true),'timeout')
  await preflight()
  buildSync({stdin:{contents:"export * from './src/studio3d/scene';export * from './src/importMesh';export * from './src/studio3d/blenderJob';export * from './src/studio3d/blender/readBlend'",resolveDir:process.cwd()},
    bundle:true,platform:'node',format:'esm',outfile:join(temp,'test.mjs')})
  const {newNode,defaultScene,readMesh,validBlenderJob,readBlend}=await import(pathToFileURL(join(temp,'test.mjs')))
  const hero={...newNode('hero','pilot'),motion:'walk',x:5,rx:15,texture:'metal'}
  const job={version:1,selected:'pilot',animate:true,quality:'mobile',scene:{...defaultScene(),nodes:[hero]}}
  assert(validBlenderJob(job))
  const py=join(temp,'build_scene.py')
  await copyFile('src/studio3d/blender/build_scene.py',py)
  await writeFile(join(temp,'job.json'),JSON.stringify(job))
  const exec=(...args)=>execFileSync(process.env.BLENDER_BIN||'blender',['--background','--factory-startup',
    '--disable-autoexec','-t','2','--python-exit-code','1',...args],{cwd:temp,timeout:45000,windowsHide:true,encoding:'utf8'})
  exec('--python',py)
  const blend=join(temp,'Jotcade.blend')
  assert((await stat(blend)).size>1000)
  const bytes=await readFile(join(temp,'Jotcade.glb'))
  const model=readMesh(bytes)
  assert(model.parts.some(p=>p.weights?.length))
  assert.equal(model.rig.bones.length,10)
  assert(model.rig.clips.some(c=>c.tracks.length>0))
  console.log('Blender kit exports a .blend and a Jotcade-readable GLB with',model.rig.bones.length,'bones and',model.rig.clips.length,'clip(s).')
  const render=exec(blend,'--python-expr',"import bpy; s=bpy.context.scene; s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=2;s.render.resolution_percentage=30;s.render.filepath='//sample.png';bpy.ops.render.render(write_still=True)")
  assert((await stat(join(temp,'sample.png'))).size>1000,render.slice(-200))
  await copyFile(join(temp,'sample.png'),join(base,'blender-hero-preview.png'))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const post=(body,secret=token,format='glb')=>fetch(origin+'/export',{
    method:'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json','X-Blender-Format':format},body:JSON.stringify(body)})
  assert.equal((await fetch(origin+'/ready',{headers:{Authorization:'Bearer '+token}})).status,204)
  assert.equal((await fetch(origin+'/ready')).status,401)
  assert.equal((await post(job,token,'python')).status,400)
  const native=await post(job,token,'blend')
  assert.equal(native.status,200)
  assert.equal(native.headers.get('Content-Type'),'application/x-blender')
  const exported=join(temp,'Cloud.blend')
  await writeFile(exported,Buffer.from(await native.arrayBuffer()))
  exec(exported,'--python-expr',"import bpy; assert bpy.context.scene.camera; assert len(bpy.data.armatures[0].bones)==10; assert len(bpy.data.actions)>0")
  console.log('Cloud .blend round trip preserved the camera, rig and actions.')
  assert.equal((await post(job,'unauthorized')).status,401)
  assert.equal((await post({version:1,script:'not allowed'})).status,400)
  assert.equal((await post({...job,selected:'x'.repeat(32000)})).status,413)
  assert.equal((await post({...job,quality:'unsupported'})).status,422)
  const cart={...newNode('box','lift'),motion:'path',poses:[[0,0,0,0,0,0],[0,4,0,0,90,0]]}
  const path=await post({...job,scene:{...job.scene,nodes:[cart]},selected:'lift'})
  assert.equal(path.status,200)
  const clip=readMesh(new Uint8Array(await path.arrayBuffer()))
  assert(clip.rig?.clips.some(c=>c.tracks.some(t=>t.path==='translation')))
  const all=['box','sphere','rock','tree','tower','cylinder','terrain','water','road','snow','fire','light','group'].map((k,i)=>({...newNode(k,'n'+i),x:i*2}))
  const out=await post({...job,scene:{...job.scene,nodes:all},animate:false,selected:''})
  assert.equal(out.status,200)
  const loaded=readMesh(new Uint8Array(await out.arrayBuffer()))
  assert(loaded.parts.length>=11)
  console.log('Authenticated Blender server produced a',loaded.parts.length,'part environment. Invalid requests refused.')
  // Capture the actual renderer, exercise the bounded service, then make an
  // edit in native Blender and read the result with the browser importer.
  await import('../src/studio3d/blender/capture-browser.mjs')
  const field=JSON.parse(await readFile(join(base,'frost-field.json'),'utf8'))
  field.identity=randomUUID()
  const sendField=body=>fetch(origin+'/export',{method:'POST',body,headers:{
    Authorization:'Bearer '+token,'Content-Type':'application/x-jotcade-field+gzip','X-Blender-Format':'field'}})
  assert.equal((await sendField(Buffer.alloc(20))).status,400)
  const response=await sendField(gzipSync(JSON.stringify(field)))
  assert.equal(response.status,200)
  assert.equal(response.headers.get('Content-Type'),'application/x-jotcade-blend+gzip')
  const filename=join(temp,'Battlefield.blend')
  const bytesIn=gunzipSync(Buffer.from(await response.arrayBuffer()),{maxOutputLength:96*1024**2})
  await writeFile(filename,bytesIn)
  const captured=await readBlend(bytesIn)
  const visible=captured.objects.filter(o=>o.id)
  assert(captured.objects.some(o=>o.name==='JC@'+field.identity))
  assert.equal(visible.length,field.roots.length)
  assert(visible.every(o=>!o.meshChanged&&!o.topologyChanged&&!o.unsupported.length))
  exec(filename,'--python-expr',`
import bpy
roots={o["jotcade_id"]:o for o in bpy.context.scene.objects if "jotcade_id" in o}
assert len(roots)>64 and any(i.packed_file for i in bpy.data.images)
tower=roots["tower-0-1"]
tower.name="Renamed tower"
tower.location.x=-6
tower.location.y=-6
roots["ground"].data.vertices[1000].co.z+=.2
bpy.ops.wm.save_as_mainfile(filepath=bpy.data.filepath,compress=False)
`)
  const {objects}=await readBlend(await readFile(filename))
  const tower=objects.find(o=>o.id==='tower-0-1')
  assert.equal(tower.name,'Renamed tower')
  assert.deepEqual(tower.location.slice(0,2),[-6,-6])
  assert.deepEqual(objects.filter(o=>o.meshChanged).map(o=>o.id),['ground'])
  assert(!objects.some(o=>o.topologyChanged))
  console.log('Read back one complete Frostveil .blend with',visible.length,'editable roots, a tower edit and a terrain edit.')
}finally{
  server.close()
  if(dirname(temp)===base&&basename(temp).startsWith('blender-test-'))await rm(temp,{recursive:true,force:true,maxRetries:2})
}
