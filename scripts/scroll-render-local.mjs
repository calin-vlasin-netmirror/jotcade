import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { buildSync } from 'esbuild'

// No network or provider credentials. Sweep actual campaign ledges with a
// synthetic camera track to isolate rendering from physics and the AI worker.
if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const {chromium}=await import('playwright')
const bundle=buildSync({bundle:true,write:false,format:'iife',stdin:{resolveDir:process.cwd(),contents:`
  import { gameRenderer, paintCover } from './src/game2d/world-render'
  import { campaignStages, stageWorld } from './src/game2d/stages'
  import { spaceSample } from './src/game2d/samples'
  const stages=campaignStages('garden',15).map((s,i)=>({...s,
    enemies:true,moving:true,...((i+1)%5?{}:{boss:true}),
    doubleJump:true,dash:true,powerups:'both',weapon:i%2?'boomerang':'blaster',
  }))
  window.scene={gameRenderer,paintCover,stageWorld,spec:{...spaceSample,objects:[],stages,quests:true}}
`}})
const browser=await chromium.launch()
try {
  for(const backend of ['webgl','canvas']){
    const page=await browser.newPage({viewport:{width:800,height:480}})
    await page.setContent('<style>body{margin:0}canvas{width:800px;height:480px}</style>')
    await page.addScriptTag({content:bundle.outputFiles[0].text})
    const result=await page.evaluate(async backend=>{
      const {gameRenderer,paintCover,stageWorld,spec}=window.scene
      if(backend==='canvas'){
        const get=HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext=function(type,...args){
          return type==='webgl'?null:get.call(this,type,...args)
        }
      }
      const target=document.body.appendChild(document.createElement('canvas'))
      const copy=document.createElement('canvas')
      copy.width=80
      copy.height=48
      const ctx=copy.getContext('2d',{willReadFrequently:true})
      function readback(source=target){
        ctx.drawImage(source,0,0,80,48)
        const pixels=new Uint32Array(ctx.getImageData(0,0,80,48).data.buffer)
        if(new Set(pixels).size<32)throw Error('Blank viewport')
        return pixels.reduce((hash,color)=>(Math.imul(hash,31)+color)|0,0)
      }
      const measurements=[]
      for(const style of ['smooth',undefined]){
        const world={...spec,style}
        const render=gameRenderer(world,target)
        const timings=[]
        let duration=0
        for(const i of [0,4,5,9,14]){
          const level=stageWorld(world,i)
          const objects=level.objects.map((obj,uid)=>({...obj,uid}))
          const variables={lives:3,checkpoint:0,region:world.stages[i].world,mission:i+1,quest:0,questDone:0,
            facing:1,firing:0,burst:0,leap:0,ward:0,magnet:0}
          const frame={...level,stage:i+1,status:'running',objects,variables}
          render({...frame,tick:0})
          if(target.dataset.renderer!==backend)throw Error('Expected '+backend+', got '+target.dataset.renderer)
          const initial=readback()
          // Keep all ability overlays hot during the sweep. Compare the same
          // pose and camera first so a missing effects atlas cannot pass.
          const active={...variables,firing:14,burst:2,leap:7,ward:1,magnet:120,
            ...(world.stages[i].boss?{battle:1,bossHp:1,warning:6}:{})}
          render({...frame,tick:0,variables:active})
          const effects=readback()
          if(initial===effects)throw Error('Missing ability effects on stage '+(i+1))
          active.quest=1
          active.questDone=1
          render({...frame,tick:0,variables:active})
          if(effects===readback())throw Error('Missing quest marker on stage '+(i+1))
          const {platforms}=world.stages[i]
          const count=platforms.length*2
          let previous={...frame,tick:0}
          const start=performance.now()
          for(let n=1;n<=count;n++){
            const [x,y]=platforms[Math.floor((platforms.length-1)*n/count)]
            const next={...frame,tick:n*12,variables:active,objects:objects.map(o=>{
              if(o.id==='hero')return {...o,x,y:y-30}
              if(o.id==='shot' || o.id==='boomerang')return {...o,x:x+60,y:y-33,vx:14}
              return o
            })}
            const now=performance.now()
            render(next,previous,n===count?1:.5)
            timings.push(performance.now()-now)
            previous=next
          }
          if(initial===readback() || Number(target.dataset.cameraX)<level.mapWidth-850)
            throw Error('Camera did not follow level '+(i+1))
          duration+=performance.now()-start
        }
        timings.sort((a,b)=>a-b)
        measurements.push({scenario:'encounters + abilities',style:style??'pixel',frames:timings.length,
          medianSubmitMs:timings[Math.floor(timings.length*.5)],
          p95SubmitMs:timings[Math.floor(timings.length*.95)],
          msPerFrameIncludingReadback:duration/timings.length})
        render.dispose()
      }
      const cover=target.cloneNode()
      paintCover({...spec,style:'smooth'},cover)
      readback(cover)
      // A large author-defined wall must still render when spawned after
      // initialization, even if its padded sprite exceeds the atlas width.
      const standalone=stageWorld(spec,14)
      const wall={...standalone.objects[0],id:'wall',start:false,w:800,h:230}
      const draw=gameRenderer({...standalone,objects:[...standalone.objects,wall]},target)
      const objects=standalone.objects.map((obj,uid)=>({...obj,uid}))
      const state={...standalone,tick:0,status:'running',objects,variables:{lives:3,checkpoint:0}}
      draw(state)
      const before=readback()
      draw({...state,objects:[...objects,{...wall,x:400,y:standalone.mapHeight-220,uid:99}]})
      if(readback()===before)throw Error('Missing spawned sprite')
      draw.dispose()
      if(backend==='webgl'){
        const extension=target.getContext('webgl').getExtension('WEBGL_lose_context')
        if(extension){
          const level=stageWorld(spec,14)
          const render=gameRenderer(level,target)
          const frame={...level,tick:0,status:'running',variables:{lives:3,checkpoint:2},
            objects:level.objects.map((obj,uid)=>({...obj,uid}))}
          render(frame)
          const lost=new Promise(resolve=>target.addEventListener('webglcontextlost',resolve,{once:true}))
          extension.loseContext()
          await lost
          render({...frame,tick:1})
          if(target.dataset.renderer!=='canvas' || !target.nextElementSibling)
            throw Error('No fallback after context loss')
          readback(target.nextElementSibling)
          render.dispose()
          if(target.nextElementSibling)throw Error('Canvas fallback was not released')
        }
      }
      return measurements
    },backend)
    for(const row of result) {
      console.log(backend,row)
      // Check CPU submission, not device-dependent software raster throughput.
      assert(row.medianSubmitMs<8,'Median frame submission exceeded the 8 ms budget.')
    }
    await page.close()
  }
} finally {
  await browser.close()
}
