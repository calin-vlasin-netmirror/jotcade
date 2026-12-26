// A real Studio play, capture, cancel, download and decoded playback. All API
// responses are local fixtures, and the only recorded source is the game canvas.
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {mkdir} from 'node:fs/promises'
import react from '@vitejs/plugin-react'
import {chromium} from 'playwright'
import {createServer} from 'vite'
import {hardwareLaunch,physicalGPU} from './arena-hardware.mjs'

const native=process.argv.includes('--hardware')
const out=native?'local-report/highlights-native':'local-report/highlights'
const server=await createServer({
  configFile:false,envDir:false,plugins:[react()],cacheDir:'.tmp/clip-vite',
  mode:'staging',logLevel:'error',
  define:{'import.meta.env.JOTCADE_VERSION':JSON.stringify('0.0.0-local'),
    'import.meta.env.JOTCADE_BUILT_AT':JSON.stringify('2026-01-01 00:00:00')},
  server:{host:'127.0.0.1',port:0,hmr:false,watch:null},
})
let browser
async function playback(path){
  const page=await browser.newPage()
  try{
    await page.setContent('<input type=file><video muted playsinline></video>')
    await page.locator('input').setInputFiles(path)
    const result=await page.evaluate(async()=>{
      const v=document.querySelector('video')
      const thumb=document.createElement('canvas')
      thumb.width=80
      thumb.height=45
      const ctx=thumb.getContext('2d',{willReadFrequently:true})
      const seen=new Set()
      const url=URL.createObjectURL(document.querySelector('input').files[0])
      v.src=url
      function sample(){
        ctx.drawImage(v,0,0,80,45)
        const rgba=ctx.getImageData(0,0,80,45).data
        let hash=0
        for(let i=0;i<rgba.length;i+=4)hash=(Math.imul(hash,31)+(rgba[i]>>4))|0
        seen.add(hash)
        v.requestVideoFrameCallback(sample)
      }
      v.requestVideoFrameCallback(sample)
      try{
        await new Promise((resolve,reject)=>{
          v.onended=resolve
          v.onerror=()=>reject(Error('Could not decode the video'))
          setTimeout(()=>reject(Error('Playback did not finish')),30000)
          v.play().catch(reject)
        })
        return {width:v.videoWidth,height:v.videoHeight,seconds:v.currentTime,distinctFrames:seen.size}
      }finally{URL.revokeObjectURL(url)}
    })
    assert.equal(result.width,960)
    assert.equal(result.height,540)
    assert(result.distinctFrames>4)
    return result
  }finally{await page.close()}
}
try{
  await server.listen()
  const origin=new URL(server.resolvedUrls.local[0]).origin
  const {creativeWorld}=await server.ssrLoadModule('/src/creative/project.ts')
  const {orbit,rally}=await server.ssrLoadModule('/src/creative/free/examples.ts')
  browser=await chromium.launch(native?hardwareLaunch:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  await mkdir(out,{recursive:true})
  for(const project of [orbit,rally]){
    const config=creativeWorld(project)
    const game={config,id:randomUUID(),title:config.title,description:config.description,
      art:1,prompt:'',live:null,version:1,updated:Date.now(),plays:0}
    const page=await browser.newPage({baseURL:origin,serviceWorkers:'block',viewport:{width:1366,height:850}})
    page.setDefaultTimeout(20000)
    const issues=[],writes=[],downloads=[]
    page.on('console',m=>{if(m.type()==='error')console.log('Console',m.text().slice(0,480))})
    page.on('response',r=>{if(r.status()>=400)console.log('Failed',r.status(),r.url().slice(0,240))})
    page.on('pageerror',e=>issues.push(e.message))
    page.on('download',d=>downloads.push(d.suggestedFilename()))
    await page.addInitScript(()=>{
      const capture=HTMLCanvasElement.prototype.captureStream
      window.clipTracks=[]
      HTMLCanvasElement.prototype.captureStream=function(...args){
        if(this.isConnected)throw Error('Expected isolated gameplay')
        const stream=capture.apply(this,args)
        window.clipTracks.push(...stream.getTracks())
        return stream
      }
    })
    await page.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname
      if(url.origin!==origin)return route.abort()
      if(!path.startsWith('/api/'))return route.continue()
      if(req.method()!=='GET')writes.push(path)
      const send=json=>route.fulfill({json})
      if(path==='/api/session')return send({username:'clip_tester'})
      if(path.startsWith('/api/studio-chat/'))return send({messages:[],cursor:0})
      if(path==='/api/preview')return send({enabled:true,unlimited:true,remaining:99,personalRemaining:9})
      if(path==='/api/games/'+game.id)return send({game})
      return send({})
    })
    const btn=name=>page.getByRole('button',{name,exact:true})
    const lab=page.getByTestId('play-lab')
    const snap=async id=>{
      await page.screenshot({path:out+'/'+project.format+'-'+id+'.png'})
      const wide=await page.locator('html,dialog[open],.dialog-body,.lab,.lab-film,.lab-highlight').evaluateAll(nodes=>
        nodes.filter(n=>n.clientWidth&&n.scrollWidth>n.clientWidth+2).map(e=>e.className||e.tagName))
      assert.deepEqual(wide,[])
    }
    const tracksClosed=async n=>page.waitForFunction(count=>window.clipTracks.length===count&&
      window.clipTracks.every(t=>t.kind==='video'&&t.readyState==='ended'),n)
    try{
      await page.goto('/studio/'+game.id)
      await btn('Play preview').click()
      await page.locator('.free-player[data-phase=running]').waitFor()
      const board=page.getByTestId('free-play')
      if(native&&project.format==='3d') console.log(await board.evaluate(physicalGPU))
      await board.focus()
      await page.keyboard.down('ArrowUp')
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>30)
      await page.keyboard.down('ArrowLeft')
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>55)
      await page.keyboard.up('ArrowLeft')
      await page.keyboard.up('ArrowUp')
      await btn('Stop preview').click()
      await btn('Test game').click()
      await page.waitForSelector('.lab, .recovery-screen')
      await lab.locator('canvas[data-renderer]').waitFor()
      assert.equal(await btn('Export clip').count(),0)
      await btn('Last run').click()
      await btn('Export clip').waitFor()
      await snap('desktop')
      await btn('Export clip').click()
      await page.waitForFunction(()=>window.clipTracks.length===1)
      await btn('Cancel export').click()
      await tracksClosed(1)
      await btn('Export clip').click()
      await page.waitForFunction(()=>window.clipTracks.length===2)
      await btn('Automatic').click()
      await tracksClosed(2)
      assert.deepEqual(downloads,[])
      await btn('Last run').click()
      await btn('Pin check').click()
      await btn('Pinned (1)').click()
      await btn('Unpin check').waitFor()
      await page.setViewportSize({width:320,height:660})
      await btn('Export clip').scrollIntoViewIfNeeded()
      await snap('phone')
      const duration=parseFloat(await lab.locator('.lab-highlight small').innerText())
      const download=page.waitForEvent('download')
      await btn('Export clip').click()
      await lab.locator('progress').waitFor()
      await snap('progress')
      const video=await download
      await tracksClosed(3)
      assert.deepEqual(downloads,['jotcade-highlight.webm'])
      const path=out+'/'+project.format+'.webm'
      await video.saveAs(path)
      const result=await playback(path)
      assert(Math.abs(result.seconds-duration)<.65,JSON.stringify({duration,...result}))
      await page.keyboard.press('Escape')
      await page.setViewportSize({width:1366,height:850})
      await page.addInitScript(()=>{Object.defineProperty(window,'MediaRecorder',{value:undefined})})
      await page.reload()
      await btn('Test game').click()
      await btn('Pinned (1)').click()
      await btn('Unpin check').waitFor()
      assert.equal(await btn('Export clip').count(),0)
      await btn('Save frame').waitFor()
      assert.deepEqual(issues,[])
      assert.deepEqual(writes,[])
      console.log('PASS',project.title,{duration,...result})
    }catch(e){
      console.log(issues,writes,downloads,(await lab.innerText({timeout:1000}).catch(()=>''))?.slice(0,400))
      await page.screenshot({path:out+'/'+project.format+'-failure.png'})
      throw e
    }finally{await page.close()}
  }
}finally{
  await browser?.close()
  await server.close()
}
