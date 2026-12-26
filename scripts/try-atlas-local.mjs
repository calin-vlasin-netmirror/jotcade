// Capture the actual tick-zero game frames. Each world stores one full frame
// with small, pre-lit patches for its four paint and three clock variations.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import react from '@vitejs/plugin-react'
import {createServer} from 'vite'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU} from './arena-hardware.mjs'

const write=process.argv.includes('--write')
const output='src/try-previews'
if(write)mkdirSync(output,{recursive:true})
const server=await createServer({
  configFile:false,envDir:false,mode:'staging',plugins:[react()],cacheDir:'.tmp/try-atlas-vite',logLevel:'error',
  server:{host:'127.0.0.1',port:0,watch:null,hmr:false},
})
let browser
try{
  await server.listen()
  const {previewKey}=await server.ssrLoadModule('/src/tryPreviewKey.ts')
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const hardware=process.argv.includes('--hardware')
  browser=await chromium.launch(hardware?hardwareLaunch:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',viewport:{width:1080,height:768}})
  await page.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url())
    if(url.origin!==origin||req.method()!=='GET'||url.pathname.startsWith('/api/'))return route.abort()
    if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body></body></html>'})
    return route.continue()
  })
  await page.goto('/')
  const themes=await page.evaluate(async()=>{
    const native=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...rest){
      const result=native.call(this,type,...rest)
      if(type==='webgl2'&&result)window.actual=this
      return result
    }
    window.modules=await Promise.all(['lighthouse','api','render','game'].map(part=>import('/src/creative/free/'+part+'.ts')))
    return window.modules[1].backdropKinds
  })
  for(const theme of themes){
    const result=await page.evaluate(async ({theme,write})=>{
      const [{northlight,standardFlight,shipPaints,timeLimits},,{freeRenderer},{createFree}]=window.modules
      const make=(width,height)=>{
        const canvas=document.createElement('canvas')
        canvas.width=width
        canvas.height=height
        return canvas.getContext('2d',{willReadFrequently:true})
      }
      const atlas=make(960,620)
      function frame(settings){
        const image=make(960,540)
        const project=northlight({...standardFlight,theme,...settings})
        const renderer=freeRenderer(image.canvas,'3d',true,undefined,project)
        try{renderer.draw(createFree(project).frame())}finally{renderer.dispose()}
        return image
      }
      // The first draw populates the shared sprite stamp cache. Changing
      // clocks forces the HUD to repaint with those stamps before comparison.
      frame({duration:30})
      const base=frame({})
      atlas.drawImage(base.canvas,0,0)
      const reference=base.getImageData(0,0,960,540).data
      const patches=[]
      function tile(settings,x,y,w,h,offset){
        const image=frame(settings)
        const pixels=image.getImageData(0,0,960,540).data
        let missed=0,count=0,left=960,top=540,right=0,bottom=0
        for(let i=0;i<pixels.length;i+=4){
          if(![0,1,2].some(c=>Math.abs(pixels[i+c]-reference[i+c])>3))continue
          const px=(i/4)%960,py=Math.floor(i/3840)
          left=Math.min(left,px);top=Math.min(top,py)
          right=Math.max(right,px);bottom=Math.max(bottom,py)
          count++
          if(px<x||px>=x+w||py<y||py>=y+h)missed++
        }
        patches.push({settings,missed,count,left,top,right,bottom})
        atlas.drawImage(image.canvas,x,y,w,h,offset,540,w,h)
      }
      Object.keys(shipPaints).filter(p=>p!==standardFlight.paint).forEach((paint,i)=>tile({paint},420,355,120,80,120*i))
      timeLimits.filter(t=>t!==standardFlight.duration).forEach((duration,i)=>tile({duration},144,18,96,56,640+96*i))
      const unchanged=frame({recharge:2}).getImageData(0,0,960,540).data
      if(unchanged.some((n,i)=>Math.abs(n-reference[i])>3))throw Error('Shield recharge changed the starting frame')
      const data=atlas.canvas.toDataURL('image/webp',.90)
      const stored=await createImageBitmap(await (await fetch(write?data:'/src/try-previews/'+theme+'.webp')).blob())
      const check=make(960,620)
      check.drawImage(stored,0,0)
      stored.close()
      const before=atlas.getImageData(0,0,960,620).data
      const after=check.getImageData(0,0,960,620).data
      let worst=0
      // Compare individual 48 x 20 regions so a stale clock or small airship
      // cannot hide inside an otherwise matching 960 x 540 background.
      for(let y=0;y<620;y+=20)for(let x=0;x<960;x+=48){
        let delta=0
        for(let j=y;j<y+20;j++)for(let k=x;k<x+48;k++)for(let c=0;c<3;c++){
          const i=(j*960+k)*4+c
          delta+=Math.abs(before[i]-after[i])
        }
        worst=Math.max(worst,delta/(48*20*3))
      }
      return {patches,data,worst}
    },{theme,write})
    if(hardware&&theme===themes[0])console.log(await page.evaluate(physicalGPU,await page.evaluateHandle(()=>window.actual)))
    assert.ok(result.data.startsWith('data:image/webp;base64,'))
    const bytes=Buffer.from(result.data.split(',')[1],'base64')
    console.log(theme,bytes.length,'bytes, worst regional error',result.worst.toFixed(2))
    if(result.patches.some(p=>p.count<5||p.missed))console.log(result.patches)
    assert.ok(result.patches.every(p=>p.count>4&&p.missed===0),'Adjust rectangles to match the current game')
    assert.ok(result.worst<20,'Stored poster differs from the real scene. Inspect and recapture.')
    assert.ok(bytes.length<180000,'Preview exceeds the per-world budget')
    if(write)writeFileSync(output+'/'+theme+'.webp',bytes)
  }
  const manifest=output+'/version.json'
  if(write)writeFileSync(manifest,JSON.stringify({previewKey})+'\n')
  else assert.equal(JSON.parse(readFileSync(manifest,'utf8')).previewKey,previewKey,'Capture the updated game')
}finally{await browser?.close();await server.close()}
