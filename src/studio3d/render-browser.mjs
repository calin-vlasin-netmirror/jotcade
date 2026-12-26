import {buildSync} from 'esbuild'
import {chromium} from '@playwright/test'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'

// Exercise actual production renderers with small deterministic local worlds.
// Session updates emulate two authoritative snapshots with a reconnect gap.
const source=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three'
  import {mountStudio} from './src/studio3d/render'
  import {defaultScene,newNode,writeScene,validStudioScene} from './src/studio3d/scene'
  import {mountGuide} from './src/studio3d/guide'
  import {mazeAdventure,moonlitAdventure} from './src/game3d/adventure'
  import {createWorld,frame} from './src/game2d/rules'
  import {createRenderer} from './src/game3d/renderer'
  import {creativeRenderer} from './src/creative/renderer'
  import {createCreative} from './src/creative/physics'
  import {blackout} from './src/creative/blackout'
  import {neonRift} from './src/creative/free/neonRift'
  import {createFree} from './src/creative/free/game'
  import {freeRenderer} from './src/creative/free/render'
  import {Round} from './src/arena/frostveil/round'
  import {OnlineRound} from './src/arena/frostveil/onlineRound'
  import {frostSpec} from './src/arena/frostveil/spec'
  import {mountField} from './src/arena/frostveil/field'

  const [canvas,overlay,map]=document.querySelectorAll('canvas')
  const pause=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  const layer=defaultScene()
  layer.sky='#213449';layer.fog=.11
  const actor={...newNode('hero','runner'),color:'#dd6fde',motion:'wave'}
  layer.nodes.push(actor)
  window.run=async kind=>{
    let release,stats={}
    if(kind==='density'){
      const world=new T.Scene(),camera=new T.PerspectiveCamera(50,1.8,.1,120)
      const renderer=new T.WebGLRenderer({canvas})
      camera.position.set(5,9,26)
      camera.lookAt(0,1,0)
      for(let i=0;i<47;i++)layer.nodes.push({...newNode('tree','pine'+i),x:i%8*2-7,z:-3-Math.floor(i/8)*2})
      const land=newNode('terrain','ground')
      land.w=40;land.d=40;land.y=-.15
      layer.nodes.push(land,{...newNode('snow','weather')},{...newNode('fire','firepit'),x:2})
      if(!validStudioScene(layer))throw Error('Bad test scene')
      const live=mountStudio(world,layer)
      const times=[]
      for(let i=0;i<40;i++){
        const now=performance.now()
        live.update(i/30)
        renderer.render(world,camera)
        if(i>=10)times.push(performance.now()-now)
      }
      times.sort((a,b)=>a-b)
      stats={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
        p95SubmitMs:times[Math.floor(times.length*.95)],nodes:layer.nodes.length}
      release=()=>{live.dispose();renderer.dispose()}
    }else if(kind==='free'){
      actor.x=2.2;actor.z=-2
      const project={...neonRift,studio:layer}
      const view=freeRenderer(canvas,'3d',false,undefined,project)
      const game=createFree(project)
      for(let i=0;i<8;i++){game.step();view.draw(game.frame())}
      release=view.dispose
    }else if(kind==='fps'){
      actor.x=5.7;actor.z=8.7;actor.h=.9
      const project={...blackout,studio:layer}
      const view=creativeRenderer(canvas,project)
      const game=createCreative(project)
      view.draw(game.state)
      release=view.dispose
    }else if(kind==='maze'||kind==='platform'){
      const game=writeScene(kind==='maze'?mazeAdventure():moonlitAdventure(),layer)
      const state=frame(createWorld(game))
      if(state.maze){actor.x=state.maze.x;actor.z=state.maze.z-1.95;actor.h=.86}
      else {actor.z=1;actor.x=1}
      const view=createRenderer(canvas,game)
      view.render(state)
      release=view.dispose
    }else{
      const spec={...frostSpec,studio:layer},seed=13
      const solo=new Round(spec.heroes[0],1,seed,spec)
      const spectator=kind==='viewer'
      actor.x=spectator?0:(solo.me.x-500)/20+2
      actor.z=spectator?0:(solo.me.y-500)/20
      const game=kind==='solo'?solo:new OnlineRound(structuredClone(solo.state),spectator?null:solo.me.id,seed,()=>{},()=>{})
      const sound={play(){},movement(){},pressure(){}}
      release=mountField(game,canvas,overlay,map,()=>{},sound,'Low')
      await pause()
      if(game!==solo){
        for(const tick of [2,48]){
          const next=structuredClone(solo.state)
          next.tick=tick
          game.receive(next)
          await pause()
        }
        stats.tick=game.state.tick
      }
      await pause()
    }
    window.release=release
    return {calls:Number(canvas.dataset.drawCalls),triangles:Number(canvas.dataset.triangles),...stats}
  }
`},bundle:true,write:false,format:'iife'}).outputFiles[0].text
mkdirSync('.tmp',{recursive:true})
const hardware=process.argv.includes('--hardware')
const browser=await chromium.launch(hardware?{channel:'chrome',args:['--enable-gpu','--use-angle=d3d11','--force_high_performance_gpu']}:{args:['--enable-unsafe-swiftshader']})
try{
  for(const kind of ['density','free','fps','maze','platform','solo','online','viewer','mobile']){
    const width=kind==='mobile'?390:864
    const page=await browser.newPage({viewport:{width,height:Math.round(width*.6)}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
    await page.setContent('<style>body{margin:0}canvas{width:100%;height:100%;position:absolute}</style><canvas width="864" height="512"></canvas><canvas></canvas><canvas style="display:none"></canvas>')
    if(hardware&&kind==='density'){
      const device=await page.evaluate(()=>{
        const gl=document.createElement('canvas').getContext('webgl2')
        const ext=gl?.getExtension('WEBGL_debug_renderer_info')
        return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):''
      })
      console.log('Renderer',device)
      assert(device&&!/swiftshader|llvmpipe|basic render|software|warp/i.test(device),'Hardware WebGL required')
    }
    await page.addScriptTag({content:source})
    const result=await page.evaluate(id=>window.run(id),kind==='mobile'?'density':kind)
    await page.screenshot({path:'.tmp/studio3d-'+kind+'.png'})
    await page.evaluate(()=>window.release())
    await page.close()
    assert.deepEqual(errors,[])
    assert(result.calls>0&&result.triangles>0)
    if(kind==='online'||kind==='viewer')assert.equal(result.tick,48)
    if(kind==='mobile'||kind==='density')assert(result.calls<=22)
    console.log(kind,result)
  }
}finally{await browser.close()}
