import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'

const source=buildSync({stdin:{loader:'ts',resolveDir:process.cwd(),contents:`
  import {frostSpec} from './src/arena/frostveil/spec'
  import {mountField} from './src/arena/frostveil/field'
  import {Round} from './src/arena/frostveil/round'
  import {defaultScene,newNode} from './src/studio3d/scene'
  import {captureArena} from './src/studio3d/blender/capture'
  window.sample=()=>captureArena(frostSpec)
  window.modified=async()=>{
    const studio=defaultScene()
    studio.nodes=[
      {...newNode('group','home'),x:2,z:4,ry:30},
      {...newNode('tree','fir'),texture:'wood',parent:'home',x:1.5,y:3,rz:45},
      {...newNode('box','gone'),hidden:true},
      {...newNode('box','nested'),parent:'gone'},
      newNode('fire','bonfire'),
    ]
    const spec={...frostSpec,studio,art:{...frostSpec.art,landscape:'highlands'},
      visualEdits:{'core-0':{color:'#fcab11',s:[1,2,1],r:[0,.8,0],height:1.5}},
      sculpt:[[500,500,4]],meshEdits:{'core-0':{bastion:[[0,5,1,0]]}}}
    const field=await captureArena(spec)
    const game=new Round(spec.heroes[0],1,7,spec)
    game.panel='pause'
    const canvases=Array.from({length:3},()=>document.body.appendChild(document.createElement('canvas')))
    const [canvas,overlay,map]=canvases
    overlay.style.cssText='width:640px;height:480px'
    const triangles=await new Promise((resolve,reject)=>{
      const stop=mountField(game,canvas,overlay,map,()=>{},{play(){},pressure(){},movement(){}},'High',reject)
      requestAnimationFrame(()=>{stop();resolve(Number(canvas.dataset.triangles))})
    })
    const studioRoots=field.roots.filter(r=>r.id.startsWith('studio:'))
    const perRoot=id=>field.instances.filter(i=>i.root===id).map(i=>field.meshes[i.mesh])
    const vertex=(mesh,i)=>new Float32Array(Uint8Array.from(atob(mesh.pos),c=>c.charCodeAt(0)).buffer)[i]
    return {
      studioRoots,triangles,
      wood:perRoot('studio:fir').filter(m=>m.pattern==='wood'&&m.uv).length,
      fire:perRoot('studio:bonfire').length,
      core:field.roots.find(r=>r.id==='core-0'),
      coreX:vertex(perRoot('core-0')[0],0),
      groundY:vertex(perRoot('ground')[0],3*(96*193+96)+1),
      falls:field.meshes.some(m=>m.name==='Highland waterfalls'&&m.color&&m.opacity<1),
    }
  }
`},bundle:true,format:'iife',write:false}).outputFiles[0].text
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.addScriptTag({content:source})
  const raw=await page.evaluate(async()=>JSON.stringify(await window.sample()))
  const field=JSON.parse(raw)
  mkdirSync('.tmp',{recursive:true})
  writeFileSync('.tmp/frost-field.json',raw)
  const size=mesh=>Buffer.from(mesh.pos,'base64').length/12
  const triangles=mesh=>mesh.idx?Buffer.from(mesh.idx,'base64').length/12:size(mesh)/3
  console.log({bytes:raw.length,gz:gzipSync(raw).length,roots:field.roots.length,meshes:field.meshes.length,
    instances:field.instances.length,vertices:field.instances.reduce((a,i)=>a+size(field.meshes[i.mesh]),0),
    triangles:field.instances.reduce((a,i)=>a+triangles(field.meshes[i.mesh]),0)})
  assert.ok(field.ground.startsWith('iVBOR'))
  const ground=field.meshes.find(m=>m.texture)
  assert.equal(size(ground),193*193)
  assert.equal(triangles(ground),192*192*2)
  assert.equal(Buffer.from(field.ground,'base64').readUInt32BE(16),2048)
  assert.ok(field.instances.length>5000)
  assert.ok(field.meshes.some(m=>m.name==='River lights'&&m.glow))
  assert.ok(field.meshes.some(m=>m.name==='bastion'&&m.glaze&&m.color))
  const all=new Set(field.roots.map(r=>r.id))
  assert.ok(field.instances.every(i=>field.meshes[i.mesh]&&(!i.root||all.has(i.root))&&i.m.every(Number.isFinite)))
  for(const root of field.roots){
    const meshes=field.instances.filter(i=>i.root===root.id).map(i=>field.meshes[i.mesh].name)
    if(root.kind!=='waypoint')assert.ok(meshes.length,root.id)
    if(root.kind==='tower'||root.kind==='core')assert.deepEqual(meshes,['bastion','keystone'])
  }
  const modified=await page.evaluate(()=>window.modified())
  assert.ok(modified.triangles>5000)
  assert.deepEqual(modified.studioRoots.map(r=>r.id),['studio:home','studio:fir','studio:bonfire'])
  const child=modified.studioRoots[1]
  assert.deepEqual(child.p,[1.5,3,0])
  assert.equal(child.parent,'studio:home')
  assert.equal(child.r[2],Math.PI/4)
  assert.ok(modified.fire>=50&&modified.wood===4&&modified.falls)
  assert.equal(modified.core.color,'#fcab11')
  assert.deepEqual(modified.core.s,[1,2,1])
  const before=field.meshes[field.instances.find(i=>i.root==='core-0').mesh]
  assert.ok(Math.abs(modified.coreX-Buffer.from(before.pos,'base64').readFloatLE()-.25)<1e-5)
  assert.ok(Math.abs(modified.groundY-(-5+4-.42)/20)<1e-5)
  assert.deepEqual(errors,[])
}finally{await browser.close()}
