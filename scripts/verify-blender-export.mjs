// Verify the synthetic, downloaded battlefield from staging:studio3d -- --cloud.
import {execFileSync} from 'node:child_process'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

function run(args){
  const report=execFileSync(process.env.BLENDER_BIN||'blender',['--background','--factory-startup','--disable-autoexec','-t','2','--python-exit-code','1',...args],{windowsHide:true,encoding:'utf8',timeout:40000})
  const results=report.split('\n').filter(l=>l.startsWith('VERIFIED'))
  assert(results.length===1)
  console.log(results[0])
}
run([resolve(process.argv[2]||'.tmp/cloud45-map.blend'),'--python-expr',`
import bpy
scene = bpy.context.scene
objects = [o for o in scene.objects if 'jotcade_id' in o]
roots = {o['jotcade_id']:o for o in objects}
assert len(objects)==len(roots)>64
assert len([o for o in scene.objects if o.name.startswith('JC@')])==1
assert scene.camera and not bpy.data.texts
assert tuple(roots['tower-0-1'].location[:2])==(-6.,-6.)
assert tuple(roots['waypoint-1-1'].location[:2])==(.5,-.5)
assert roots['waypoint-1-1'].type=='EMPTY'
assert 'camp-46-588' in roots
ground = roots['ground'].data
assert len(ground.vertices)==193**2 and len(ground.uv_layers)==1
assert any(node.type=='TEX_IMAGE' and node.image and node.image.packed_file
    for material in ground.materials for node in material.node_tree.nodes)
triangles = sum(len(mesh.polygons) for mesh in bpy.data.meshes)
assert triangles>150000
print("VERIFIED cloud .blend",len(roots),"editable objects,",triangles,"triangles, packed ground and edited placements")
`])
