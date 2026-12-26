import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {hardwareLaunch,physicalGPU,stats} from './arena-hardware.mjs'
const hardware=process.argv.includes('--hardware')
const baseline=process.argv.includes('--baseline')
const folder='.tmp/characters47/'+(baseline?'before':'after')
mkdirSync(folder,{recursive:true})
const input=`
import * as T from 'three'
import {makeUnitVisual} from './models'
import {frostSpec,draftFrost} from './spec'
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
const scene=new T.Scene()
scene.background=new T.Color('#0a1122')
renderer.setSize(1520,650)
document.body.style.margin='0'
document.body.appendChild(renderer.domElement)
const camera=new T.OrthographicCamera(-66,66,29,-29,1,600)
camera.position.set(0,60,310)
camera.lookAt(0,18,0)
camera.updateProjectionMatrix()
const sun=new T.DirectionalLight(0xfff0d8,2.2),rim=new T.DirectionalLight(0x96e8ff,3)
sun.position.set(42,76,52)
rim.position.set(-19,32,-32)
scene.add(new T.HemisphereLight(0xd3edff,0x76546e,1.45),sun,rim)
window.render=async(type,baseline)=>{
  const pieces=[],players=[]
  const current=draftFrost(frostSpec.heroes[0],1,24)
  const units=type==='fort'?[current.units.find(u=>u.kind==='core'&&u.team===0),current.units.find(u=>u.kind==='tower'&&u.team===1),current.units.find(u=>u.boss)]:
    (type==='team'?[0,1,2,3]:[5,6,8,9]).map(i=>draftFrost(frostSpec.heroes[i],1,24).units[0])
  for(const [i,u] of units.entries()){
    if(!u)continue
    const actor=makeUnitVisual(u,frostSpec)
    actor.root.position.set((i-(units.length-1)/2)*(type==='fort'?44:32),type==='fort'?-3:0,0)
    actor.root.rotation.y=i===2?-.5:i===3?2.81:.21
    if(type==='fort')actor.root.scale.setScalar(.76)
    scene.add(actor.root)
    players.push(actor)
  }
  let material
  scene.traverse(p=>{if(!material&&p.isMesh)material=p.material})
  renderer.render(scene,camera)
  const start=performance.now()
  const layers=()=>renderer.properties.get(material).uniforms.reliefLayers?.value.image.width
  if(!baseline){
    while(layers()<=64&&performance.now()-start<19000)await new Promise(requestAnimationFrame)
    if(!(layers()>=256))throw Error('Missing streamed textures')
  }
  const bakeMs=Math.round(performance.now()-start)
  const interval=[]
  let last
  for(let i=0;i<(type==='team'?32:3);i++){ 
    const now=await new Promise(requestAnimationFrame)
    if(i>=3)interval.push(now-last)
    last=now
    players.forEach(actor=>actor.pose(i*.04,true,i%12===0?1:0))
    renderer.render(scene,camera)
  }
  for(let i=0;i<18;i++){
    players.forEach(actor=>actor.pose(i===17?2:1.32+i*.04,false,0,{ground:()=>0}))
  }
  renderer.render(scene,camera)
  const report={bakeMs,interval,side:layers(),calls:renderer.info.render.calls,triangles:renderer.info.render.triangles}
  players.forEach(actor=>actor.dispose())
  renderer.renderLists.dispose()
  return {...report,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures}
}
`
const code=buildSync({stdin:{contents:input,resolveDir:resolve(baseline?'.tmp/graphics47-before/src/arena/frostveil':'src/arena/frostveil'),loader:'ts'},write:false,bundle:true,format:'iife',define:{'import.meta.env':'{}'}}).outputFiles[0].text
const browser=await chromium.launch(hardware?hardwareLaunch:{args:['--enable-unsafe-swiftshader']})
try{
  const errors=[]
  const page=await browser.newPage({viewport:{width:1520,height:650}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,2800))})
  await page.addScriptTag({content:code})
  for(const type of ['team','team2','fort']){
    const info=await page.evaluate(args=>window.render(...args),[type,baseline])
    if(hardware&&type==='team')console.log(await page.locator('canvas').evaluate(physicalGPU))
    info.frameMs=info.interval.length?stats(info.interval):null
    delete info.interval
    await page.screenshot({path:folder+'/'+type+'.png'})
    console.log(type,info)
    assert.deepEqual(errors,[])
    assert.equal(info.geometries,0)
    assert.equal(info.textures,0)
  }
}finally{await browser.close()}
