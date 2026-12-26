// Run with node src/game2d/artwork-browser.mjs. Everything, including the
// generated-image stand-ins, stays inside the browser. No provider or server.
import { existsSync } from 'node:fs'
import { buildSync } from 'esbuild'

if(!process.env.PLAYWRIGHT_BROWSERS_PATH && existsSync('node_modules/playwright-core/.local-browsers'))
  process.env.PLAYWRIGHT_BROWSERS_PATH='0'
const { chromium }=await import('playwright')
const code=buildSync({
  bundle:true,write:false,format:'iife',globalName:'renderTest',
  stdin:{resolveDir:process.cwd(),contents:[
    "export { gameRenderer, paintCover } from './src/game2d/world-render'",
    "export { spaceSample } from './src/game2d/samples'",
    "export { mount } from './src/game/scene'",
    "export { createRun } from './src/game/engine'",
  ].join('\n')},
}).outputFiles[0].text

const browser=await chromium.launch()
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',error=>errors.push(error))
  await page.addScriptTag({content:code})
  const tests=await page.evaluate(async()=>{
    const {gameRenderer,paintCover,spaceSample,mount,createRun}=window.renderTest
    const make=()=>document.createElement('canvas')
    const colors=['#ff0000','#00ff00','#0000ff','#ff00ff']
    async function sprite(...colors){
      const image=new Image()
      const surface=make()
      surface.width=surface.height=colors.length>1?256:128
      const ctx=surface.getContext('2d')
      for(const [i,color] of colors.entries()){
        ctx.fillStyle=color
        ctx.fillRect(i%2*128,Math.floor(i/2)*128,128,128)
      }
      image.src=surface.toDataURL()
      await image.decode()
      return image
    }
    const art={
      hero:await sprite(...colors),enemy:await sprite('#00ffff'),pickup:await sprite('#ffff00'),
      platform:await sprite('#ff6600'),background:await sprite('#121212'),decoration:await sprite('#ff9955'),
    }
    const results=[]
    const body=(id,shape,x)=>({id,shape,x,y:240,uid:x,start:true,vx:0,vy:0,w:32,h:40,color:'#eeeeee'})
    const objects=[body('hero','hero',120),body('foe1','drone',280),body('coin','coin',400),body('ledge','bar',520)]
    const buffer=make()
    buffer.width=800;buffer.height=480
    const copy=buffer.getContext('2d',{willReadFrequently:true})
    const inspect=(canvas,msg,x,y,color)=>{
      copy.drawImage(canvas,0,0,800,480)
      const pixel=copy.getImageData(x,y,1,1).data
      const actual='#'+Array.from(pixel.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('')
      if(actual!==color)throw Error(msg+' expected '+color+' got '+actual)
    }
    const check=(canvas,msg)=>{
      inspect(canvas,msg+' hero',120,240,colors[0])
      inspect(canvas,msg+' enemy',280,240,'#00ffff')
      inspect(canvas,msg+' pickup',400,240,'#ffff00')
      inspect(canvas,msg+' platform',520,240,'#ff6600')
      inspect(canvas,msg+' background',610,340,'#121212')
    }
    for(const scroll of [false,true])for(const style of [undefined,'smooth']){
      const spec={...spaceSample,style,objects,variables:[],...(scroll?{mapWidth:1600,mapHeight:480}:{})}
      const snapshot={...spec,variables:{},status:'running',tick:0}
      const before=JSON.stringify(snapshot)
      const msg=[style??'pixel',scroll?'scroll':'fixed'].join(' ')
      const cover=make()
      paintCover(spec,cover,art)
      check(cover,msg+' cover')
      for(const fallback of scroll?[false,true]:[false]){
        const canvas=make()
        if(fallback){
          const get=canvas.getContext.bind(canvas)
          canvas.getContext=(type,...args)=>type==='webgl'?null:get(type,...args)
        }
        const render=gameRenderer(spec,canvas,art)
        render(snapshot)
        check(canvas,msg+' play')
        for(const i of [1,2,3]){
          const hero={...objects[0],x:120+i*8,vy:i===2?-4:0}
          const next=[hero,...objects.slice(1)]
          if(i===3)next.push(body('laser','bolt',570))
          render({...snapshot,objects:next,tick:5*i})
          inspect(canvas,msg+' pose '+i,hero.x,hero.y,colors[i])
        }
        render.dispose()
        if(JSON.stringify(snapshot)!==before)throw Error('Renderer mutated simulation state')
        results.push(msg+' '+canvas.dataset.renderer)
      }
    }
    const holder=document.body.appendChild(document.createElement('div'))
    const run=createRun()
    let dispose
    await new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Runner not ready')),6000)
      dispose=mount(holder,run,undefined,()=>({}),{
        fail:reject,frame(){},
        ready(){
          run.status='paused'
          requestAnimationFrame(()=>requestAnimationFrame(()=>{clearTimeout(timeout);resolve()}))
        },
      },art)
    })
    const game=holder.querySelector('canvas')
    inspect(game,'Runner hero',167,330,colors[0])
    inspect(game,'Runner roof',360,377,'#ff6600')
    inspect(game,'Runner coin',Math.round(run.coins[0].x*800/960),Math.round(run.coins[0].y*480/540),'#ffff00')
    // Runner layers a 10% night tint on the background.
    inspect(game,'Runner background',410,165,'#131214')
    if(copy.getImageData(74,272,1,1).data[0]<150)throw Error('Runner decoration hidden below the roof')
    dispose()
    return [...results,'Runner']
  })
  if(errors.length)throw errors[0]
  console.log('Passed artwork checks:',tests.join(', '))
}finally{await browser.close()}
