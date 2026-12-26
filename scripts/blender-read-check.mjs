// Exercise the same browser reader against native saves in a real Blender 4.2.
// Only our synthetic fixture is opened by the test Blender process.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFile,mkdir,mkdtemp,rm} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {buildSync} from 'esbuild'

const temp=resolve('.tmp')
await mkdir(temp,{recursive:true})
const dir=await mkdtemp(join(temp,'blend-read-'))
try{
  const js=join(dir,'reader.mjs')
  buildSync({entryPoints:['src/studio3d/blender/readBlend.ts'],bundle:true,platform:'browser',format:'esm',outfile:js})
  const {readBlend}=await import(pathToFileURL(js))
  execFileSync(process.env.BLENDER_BIN||'blender',[
    '--background','--factory-startup','--disable-autoexec','-t','2','--python-exit-code','1','--python-expr',
    "import bpy, numpy as np, hashlib\n"+
    "bpy.ops.wm.read_factory_settings(use_empty=True)\n"+
    "def put(name, key):\n"+
    "    bpy.ops.mesh.primitive_plane_add(size=2)\n"+
    "    o=bpy.context.object\n"+
    "    o.name=name; o.rotation_mode='XYZ'; o['jotcade_id']=key; o['jotcade_kind']='rock'\n"+
    "    pos=np.empty(len(o.data.vertices)*3,dtype='<f4'); o.data.vertices.foreach_get('co',pos)\n"+
    "    idx=np.empty(len(o.data.loops),dtype='<i4'); o.data.loops.foreach_get('vertex_index',idx)\n"+
    "    o['jotcade_hash']=hashlib.sha256(pos).hexdigest(); o['jotcade_indices']=hashlib.sha256(idx).hexdigest()\n"+
    "    o['jotcade_faces']=len(o.data.polygons)\n"+
    "    return o\n"+
    "def save(filename, compressed):\n"+
    "    bpy.ops.wm.save_as_mainfile(filepath="+JSON.stringify(dir)+ "+'/'+filename+'.blend',compress=compressed)\n"+
    "root=put('Shelf','rock-550-230'); child=put('Small','small'); child.parent=root\n"+
    "broken=put('Reordered','index'); deleted=put('Deleted','gone')\n"+
    "bpy.ops.object.empty_add(); bpy.context.object.name='JC@58df69cf-b727-4321-bd3b-c9f7d71a465b'\n"+
    "save('base',False)\n"+
    "root.name='Deal cu gheață'; root.location=(1,2,3); root.scale=(1.5,2,1); root.rotation_euler=(.4,.25,.8)\n"+
    "root.color=(.25,.5,.75,1); m=bpy.data.materials.new('Test'); m.diffuse_color=(.5,.25,1,1); root.data.materials.append(m)\n"+
    "root.data.vertices[0].co.z=2; broken.data.flip_normals()\n"+
    "child.constraints.new('LIMIT_SCALE'); child.modifiers.new('Smooth','SMOOTH'); child.delta_location[0]=2\n"+
    "bpy.data.objects.remove(deleted,do_unlink=True)\n"+
    "duplicate=broken.copy(); bpy.context.scene.collection.objects.link(duplicate)\n"+
    "save('edit',False); save('compressed',True)\n",
  ],{cwd:dir,timeout:45000,windowsHide:true,encoding:'utf8'})
  const base=await readFile(join(dir,'base.blend'))
  const {version,objects}=await readBlend(base)
  assert.equal(version,402)
  assert(objects.some(o=>o.name==='JC@58df69cf-b727-4321-bd3b-c9f7d71a465b'))
  assert(objects.some(o=>o.id==='gone'))
  assert(!objects.some(o=>o.meshChanged||o.topologyChanged))
  for(const name of ['edit','compressed']){
    const input=await readFile(join(dir,name+'.blend'))
    const {objects}=await readBlend(input)
    const root=objects.find(o=>o.id==='rock-550-230')
    assert.equal(root.name,'Deal cu gheață')
    assert.deepEqual(root.location,[1,2,3])
    assert.deepEqual(root.scale,[1.5,2,1])
    assert.deepEqual(root.rotation.map(n=>+n.toFixed(2)),[.4,.25,.8])
    assert.deepEqual(root.color,[.25,.5,.75,1])
    assert.deepEqual(root.materialColor,[.5,.25,1,1])
    assert(root.meshChanged&&!root.topologyChanged&&root.vertices[2]===2)
    assert(objects.filter(o=>o.id==='index').length===2)
    assert(objects.find(o=>o.id==='index').topologyChanged)
    assert(!objects.some(o=>o.id==='gone'))
    const child=objects.find(o=>o.id==='small')
    assert.equal(child.parent,root.name)
    assert.deepEqual(child.unsupported,['constraints','modifiers','delta transforms'])
    await assert.rejects(readBlend(input.subarray(0,input.length-17)))
  }
  const damage=Buffer.from(base)
  damage.writeUInt32LE(0x7fffffff,damage.indexOf('SDNANAME')+8)
  await assert.rejects(readBlend(damage))
  console.log('Native and compressed Blender 4.2 changes verified. IDs, hierarchy, transforms, vertex edits, topology, copies and deletion passed.')
}finally{
  await rm(dir,{recursive:true,force:true,maxRetries:2})
}
