// Test the native Blender round trip on a synthetic multi-layer field or a real renderer capture.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdtemp,readFile,writeFile,rm,stat,copyFile,mkdir} from 'node:fs/promises'
import {join,resolve,basename,dirname} from 'node:path'
import {execFileSync} from 'node:child_process'
import {deflateSync,crc32} from 'node:zlib'

function canvas(){
  const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
  const chunk=(name,bytes)=>Buffer.concat([u32(bytes.length),Buffer.from(name),bytes,u32(crc32(bytes,crc32(name)))])
  const scan=Buffer.from([0,55,88,165,111,177,224])
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([u32(2),u32(2),Buffer.from([8,2,0,0,0])])),
    chunk('IDAT',deflateSync(Buffer.concat([scan,scan]))),
    chunk('IEND',Buffer.alloc(0))
  ]).toString('base64')
}
function fixture(){
  const encode=(v,type=Float32Array)=>Buffer.from(new type(v).buffer).toString('base64')
  const frame=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
  const roots=[
    {id:'ground',name:'Snow',kind:'ground',p:[0,0,0]},
    {id:'waypoint-1-1',kind:'waypoint',name:'Mid bend',p:[0,0,0]},
    {id:'tower-0-1',kind:'tower',name:'Blue mid tower',p:[-6,1,6],color:'#33ccff'},
    {id:'studio:lamp',kind:'light',name:'Light',p:[0,2,0],parent:'tower-0-1',r:[.1,.2,.3],s:[1.3,1.1,.75]},
    ...Array.from({length:72},(_,i)=>({id:'tree-'+i+'-50',kind:'tree',name:'Birch '+i,p:[i/2-18,0,-16]})),
  ]
  return {version:2,identity:randomUUID(),ground:canvas(),sky:'#122543',sun:'#fff2dc',ambient:1.22,roots,
    meshes:[
      {name:'Ground',pos:encode([-25,0,-25,25,0,-25,-25,0,25,25,0,25]),idx:encode([0,2,1,1,2,3],Uint32Array),
        uv:encode([0,1,1,1,0,0,1,0]),material:'#ffffff',texture:true},
      {name:'Top',pos:encode([-1,0,0,1,0,0,0,4,0]),color:encode([1,0,0,0,1,0,0,0,1]),material:'#aaccee',glow:.1,
        uv:encode([0,1,1,1,0,0]),pattern:'wood',glaze:encode([1,0,.8,.1,0,1])},
    ],instances:[
      ...roots.filter(r=>r.kind!=='waypoint'&&r.kind!=='light').map(r=>({mesh:r.id==='ground'?0:1,root:r.id,m:frame})),
      {mesh:1,root:'tower-0-1',m:[...frame.slice(0,12),1,4,5,1]},
      {mesh:1,m:frame,tint:'#ffc880'},
    ]}
}

const folder=resolve('.tmp')
await mkdir(folder,{recursive:true})
const tmp=await mkdtemp(join(folder,'field-test-'))
const builder=resolve('src/studio3d/blender/build_field.py')
const input=process.argv[2]
const job=input?JSON.parse(await readFile(input,'utf8')):fixture()
job.identity??=randomUUID()
const run=(...args)=>execFileSync(process.env.BLENDER_BIN||'blender',[
  '--background','--factory-startup','--disable-autoexec','-t','2','--python-exit-code','1',...args,
],{cwd:tmp,encoding:'utf8',windowsHide:true,stdio:'pipe',timeout:90000})
try{
  const jobFile=join(tmp,'job.json'),blend=join(tmp,'Jotcade.blend')
  await writeFile(jobFile,JSON.stringify(job))
  const started=Date.now()
  const build=run('--python',builder)
  const ms=Date.now()-started,size=(await stat(blend)).size
  console.log('Export',size,'bytes,',ms,'ms',build.match(/Built Jotcade.*/)?.[0])
  assert(size<96*1024**2)
  const header=(await readFile(blend)).subarray(0,12).toString()
  assert.match(header,/^BLENDER-v4\d\d$/)
  const verify=run(blend,'--python-expr',String.raw`
import bpy, json, base64, hashlib
import numpy as np
from pathlib import Path
job = json.loads(Path('job.json').read_text(encoding='utf-8'))
scene = bpy.context.scene
roots = {o['jotcade_id']:o for o in scene.objects if 'jotcade_id' in o}
assert set(x['id'] for x in job['roots']) == set(roots)
assert len(roots)>64, len(roots)
assert scene.camera and scene.camera.data.type == 'ORTHO'
assert not bpy.data.texts
assert bpy.data.objects['JC@'+job['identity']].hide_viewport
image = bpy.data.images['Battlefield • baked ground']
assert bytes(image.packed_file.data)==base64.b64decode(job['ground'])
assert len(roots['ground'].data.uv_layers) == 1
for descriptor in job['roots']:
    root = roots[descriptor['id']]
    x,y,z = descriptor['p']
    assert np.allclose(root.location, (x,-z,y))
    assert root.rotation_mode=='XYZ'
    if descriptor.get('parent'):
        assert root.parent == roots[descriptor['parent']]
    if root.type == 'MESH':
        mesh = root.data
        assert mesh.color_attributes['Albedo'].domain=='POINT'
        assert root['jotcade_faces']==len(mesh.polygons)
        pos=np.empty(3*len(mesh.vertices),dtype='<f4')
        mesh.vertices.foreach_get('co',pos)
        idx=np.empty(len(mesh.loops),dtype='<i4')
        mesh.loops.foreach_get('vertex_index',idx)
        assert root['jotcade_hash']==hashlib.sha256(pos).hexdigest(),root.name
        assert root['jotcade_indices']==hashlib.sha256(idx).hexdigest(),root.name
    if descriptor['kind']=='waypoint':
        assert root.empty_display_type=='CIRCLE' and root.show_in_front
if 'studio:lamp' in roots:
    from mathutils import Matrix
    basis = Matrix.Rotation(np.pi/2,4,'X')
    xyz = Matrix.Rotation(.1,4,'X') @ Matrix.Rotation(.2,4,'Y') @ Matrix.Rotation(.3,4,'Z')
    lamp = roots['studio:lamp']
    assert np.allclose(lamp.rotation_euler.to_matrix(),(basis @ xyz @ basis.inverted()).to_3x3(),atol=1e-6)
    assert np.allclose(lamp.scale,(1.3,.75,1.1))
    assert bpy.data.images['Studio • wood'].packed_file
    assert roots['tower-0-1'].data.attributes['Metallic'].data[0].value==1
    assert roots['tower-0-1'].data.attributes['Roughness'].data[2].value==1
    assert np.allclose(roots['tower-0-1'].data.vertices[5].co,(1,-5,8))
    assert np.allclose(lamp.matrix_world.translation,(-6,-6,3))
print('Verified field',len(roots),'roots',sum(len(m.polygons) for m in bpy.data.meshes),'triangles',len(bpy.data.materials),'materials')
`)
  console.log(verify.match(/Verified field.*/)?.[0])
  if(input){
    await copyFile(blend,join(folder,'frost-field.blend'))
  }else{
    if(process.env.KEEP_FIELD_FIXTURE){
      await copyFile(blend,join(folder,'fixture45.blend'))
      await copyFile(jobFile,join(folder,'fixture45.json'))
    }
    // Never overwrite a locally edited .blend.
    assert.throws(()=>run('--python',builder),/Command failed/)
    await rm(blend)
    // Reject cyclic parenting and data URLs even if they contain a valid image.
    job.roots[1].parent=job.roots[1].id
    await writeFile(jobFile,JSON.stringify(job))
    assert.throws(()=>run('--python',builder),/Command failed/)
    delete job.roots[1].parent
    job.ground='data:image/png;base64,'+job.ground
    await writeFile(jobFile,JSON.stringify(job))
    assert.throws(()=>run('--python',builder),/Command failed/)
  }
}finally{
  if(dirname(tmp)===folder&&basename(tmp).startsWith('field-test-'))await rm(tmp,{recursive:true,force:true,maxRetries:2})
}
