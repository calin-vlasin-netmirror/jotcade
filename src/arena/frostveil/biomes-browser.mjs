// Run from the project root with node src/arena/frostveil/biomes-browser.mjs.
// Exercise the real orthographic renderer and depth shaders with no network.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'

const output=resolve('.tmp/arena-biomes')
mkdirSync(output,{recursive:true})
const code=`
import * as T from 'three'
import {createArena} from '../units'
import {defaultArena} from '../spec'
import {biomes} from './biomes'
import {lighting} from './lighting'
import {makeTerrain} from './terrain'
import {drawMap} from './minimap'
import {breakBridges} from '../bridges'
import {tunnelGates} from '../tunnels'

const canvas=document.querySelector('#field')
const renderer=new T.WebGLRenderer({canvas,preserveDrawingBuffer:true})
renderer.setSize(760,420)
const camera=new T.OrthographicCamera(-216,216,119.37,-119.37,1,1800)
window.render=(theme,lanes,timeOfDay,quality,art)=>{
  const spec={...defaultArena(),theme,lanes,timeOfDay,art,fog:false,terrain:[
    {x:385,y:434,kind:'tree'}, {x:511,y:412,kind:'tree'}, {x:392,y:281,kind:'rock'}, {x:455,y:343,kind:'camp'}
  ]}
  const state=createArena(spec,1)
  state.advanced={}
  const pos=art?{x:500,y:500}:{x:426,y:418}
  const scene=new T.Scene()
  const lights=lighting(renderer,scene,quality)
  const land=makeTerrain(scene,state,quality)
  const draw=t=>{
    state.tick=t
    camera.position.set(pos.x,620,pos.y+490)
    camera.lookAt(pos.x,0,pos.y)
    camera.updateProjectionMatrix()
    land.animate(t/10,.72,state.terrain,state)
    lights.render(state,camera,pos,.5,1)
    drawMap(document.querySelector('#map'),state,pos,432,303)
  }
  draw(10)
  const gl=renderer.getContext()
  const sample=new Uint8Array(760*420*4)
  gl.readPixels(0,0,760,420,gl.RGBA,gl.UNSIGNED_BYTE,sample)
  const avg=[0,0,0]
  for(let i=0;i<sample.length;i+=4)for(let k=0;k<3;k++)avg[k]+=sample[i+k]/(sample.length/4)
  const data={avg:avg.map(Math.round),textures:renderer.info.memory.textures,title:scene.children.find(n=>n.name.includes('Arena'))?.name,
    lanes:state.paths.length,birds:!!scene.getObjectByName('River flock')}
  window.bridge=()=>{
    breakBridges(state,{x:500,y:500},54)
    for(let n=1;n<=10;n++){
      const u=state.units[0]
      u.x=380+n*7;u.y=560
      state.tick=10+n
      land.animate(state.tick/10,.72,state.terrain,state)
    }
    draw(21)
    const pixels=new Uint8Array(sample.length)
    gl.readPixels(0,0,760,420,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
    let delta=0
    for(let y=192;y<228;y++)for(let x=369;x<391;x++){
      const off=4*(y*760+x)
      delta+=Math.abs(sample[off+2]-pixels[off+2])
    }
    return {marks:scene.getObjectByName('Tracks').count,delta}
  }
  window.keep=()=>{
    pos.x=867;pos.y=83
    draw(31)
  }
  window.visit=(key)=>{
    if(key==='falls'){
      if(!scene.getObjectByName('Highland waterfalls'))return false
      pos.x=366;pos.y=4
    }else{
      const gate=tunnelGates(spec)[0]
      if(!gate)return false
      pos.x=115;pos.y=gate.y
    }
    draw(42)
    return true
  }
  window.cleanup=()=>{
    state.terrain=state.terrain.filter(t=>t.kind!=='tree')
    draw(20);draw(32)
    lights.dispose()
    land.dispose()
    return {...renderer.info.memory}
  }
  return data
}
window.themes=Object.keys(biomes)
`
const bundle=await build({stdin:{contents:code,resolveDir:resolve('src/arena/frostveil')},bundle:true,write:false,format:'iife'})
const errors=[]
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:760,height:420}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.setContent('<style>body{margin:0}#map{position:absolute;left:6px;bottom:6px;width:106px;border:1px solid white}</style><canvas id="field"></canvas><canvas id="map"></canvas>')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const results=[]
  const themes=await page.evaluate(()=>window.themes)
  for(const [i,theme] of themes.entries()){
    const lanes=i%3+1
    const info=await page.evaluate(({theme,lanes})=>window.render(theme,lanes,'day','High'),{theme,lanes})
    assert.equal(info.lanes,lanes)
    assert.ok(info.title)
    assert.ok(info.avg.every(v=>v>=8&&v<245))
    results.push(info.avg.join(','))
    await page.screenshot({path:resolve(output,theme+'.jpg'),quality:91})
    const memory=await page.evaluate(()=>window.cleanup())
    assert.equal(memory.geometries,0)
    assert.equal(memory.textures,0)
  }
  assert.equal(new Set(results).size,5)
  const night=await page.evaluate(()=>window.render('forest',2,'night','High'))
  assert.notEqual(night.avg.join(','),results[themes.indexOf('forest')])
  await page.evaluate(()=>window.cleanup())
  for(const [i,settlement] of ['citadel','ruins','village','outpost'].entries()){
    const art={style:'cinematic',landscape:['crossing','highlands','delta','valley'][i],settlement,
      wildlife:i!==3,palette:'#a8beff',intensity:75,bridges:true,weatherEffects:true}
    const info=await page.evaluate(a=>window.render('ice',3,'dusk','Medium',a),art)
    assert.equal(info.birds,art.wildlife)
    const bridge=await page.evaluate(()=>window.bridge())
    assert(bridge.marks>0)
    assert(bridge.delta>1800,'Broken bridge must reveal the river')
    if(!i)await page.screenshot({path:resolve(output,'ford.jpg'),quality:92})
    await page.evaluate(()=>window.keep())
    await page.screenshot({path:resolve(output,settlement+'.jpg'),quality:92})
    if(art.landscape==='highlands'||art.landscape==='valley'){
      const name=art.landscape==='highlands'?'falls':'tunnel'
      assert(await page.evaluate(key=>window.visit(key),name))
      await page.screenshot({path:resolve(output,name+'.jpg'),quality:92})
    }
    const memory=await page.evaluate(()=>window.cleanup())
    assert.equal(memory.geometries+memory.textures,0)
  }
  assert.deepEqual(errors,[])
  console.log('Arena 3D biomes passed',themes,results)
}finally{await browser.close()}
