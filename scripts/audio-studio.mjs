// Local, network-isolated browser check. Inspect real rendered Web Audio
// channel data as well as the mix saved by Studio at both breakpoints.
import {strict as assert} from 'node:assert'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {mkdirSync} from 'node:fs'

const out='local-report/audio'
mkdirSync(out,{recursive:true})
const worker=buildSync({entryPoints:['src/creative/free/free.worker.ts'],bundle:true,write:false,platform:'browser',format:'iife'}).outputFiles[0].text
const bundle=buildSync({
  stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
    import {createRoot} from 'react-dom/client'
    import './src/style.css'
    import AudioStudio from './src/creative/AudioStudio'
    import {mixMap} from './src/creative/audioProfile'
    import {creativeSound} from './src/creative/sound'
    import {orbit,rally} from './src/creative/free/examples'
    const fixture=location.search==='?3d'?rally:orbit
    const script="if(tick===1){stage(2);emitEvent('npcVoice','Hello!');sound('coin',820,270);}"
    const project={...fixture,scripts:fixture.scripts.map(f=>f.id==='update'?{...f,source:f.source+'\\n'+script}:f)}
    const root=createRoot(document.querySelector('main'))
    root.render(<AudioStudio close={()=>root.unmount()} project={project} preview={next=>{window.game=next;window.selected=mixMap(next)}}/>)
    window.simulate=source=>new Promise((resolve,reject)=>{
      const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}))
      const worker=new Worker(url)
      const timeout=setTimeout(()=>{worker.terminate();reject(Error('Simulation timeout'))},5000)
      worker.onmessage=({data})=>{
        if(data.frame?.tick===0){worker.postMessage([0,0]);return}
        clearTimeout(timeout)
        worker.terminate()
        URL.revokeObjectURL(url)
        if(data.error)reject(Error(data.error))
        else {window.gameFrame=data;resolve(data)}
      }
      worker.postMessage({project:window.game,resume:''})
    })
    window.measure=async()=>{
      const original=window.AudioContext
      const ctx=new OfflineAudioContext(2,44100,44100)
      // Queue deterministic notes before offline rendering starts. Browser
      // contexts remain suspended until then, unlike a live unlocked one.
      window.AudioContext=class{constructor(){return new Proxy(ctx,{get(target,key){
        if(key==='state')return 'running'
        const value=target[key]
        return typeof value==='function'?value.bind(target):value
      }})}}
      const sound=creativeSound(window.game.audio,window.selected)
      sound.unlock()
      const now=performance.now()
      sound.frame(window.gameFrame.frame,window.gameFrame,'en')
      const setupMs=performance.now()-now
      const result=await ctx.startRendering()
      window.AudioContext=original
      const rms=[0,1].map(c=>Math.sqrt(result.getChannelData(c).reduce((s,x)=>s+x*x,0)/result.length))
      return {setupMs,rms}
    }
  `},bundle:true,write:false,platform:'browser',outdir:out,format:'iife',jsx:'automatic',
  define:{'import.meta.env':'{"MODE":"portable","SSR":false}','process.env.NODE_ENV':'"production"'},
  loader:{'.webp':'dataurl','.svg':'dataurl','.png':'dataurl'},external:['/brand/*','/art/*','/jotcade.svg'],
})
const get=suffix=>bundle.outputFiles.find(f=>f.path.endsWith(suffix)).text
const browser=await chromium.launch()
try{
  for(const [format,width] of [['2d',375],['3d',1320]]){
    const page=await browser.newPage({viewport:{width,height:860},hasTouch:width<700})
    const issues=[]
    page.on('pageerror',e=>issues.push(String(e)))
    page.setDefaultTimeout(6000)
    await page.route('**/*',route=>route.request().isNavigationRequest()?route.fulfill({
      contentType:'text/html',body:'<!DOCTYPE html><meta name="viewport" content="width=device-width, initial-scale=1"><main></main>'
    }):route.abort())
    await page.goto('http://127.0.0.1/?'+format)
    await page.addStyleTag({content:get('.css')})
    await page.addScriptTag({content:get('.js')})
    await page.getByLabel('Describe your sound').fill('Muzică adaptivă în lumea 2 și sunete de ploaie')
    await page.getByRole('button',{name:'Try mix'}).click()
    assert.equal(await page.getByRole('combobox',{name:'Music'}).inputValue(),'adaptive')
    assert.equal(await page.getByRole('combobox',{name:'Ambience'}).inputValue(),'rain')
    await page.getByRole('button',{name:/Listen/}).click()
    await page.waitForTimeout(440)
    await page.getByRole('button',{name:'Stop'}).click()
    assert.equal(await page.locator('dialog').evaluate(d=>d.scrollWidth>d.clientWidth+1),false)
    await page.screenshot({path:out+'/'+format+'.png'})
    await page.getByRole('button',{name:'Preview changes'}).click()
    const selected=await page.evaluate(()=>window.selected)
    assert.equal(selected?.[0].stage,2)
    assert.equal(selected[0].mix.style,'adaptive')
    const events=await page.evaluate(source=>window.simulate(source),worker)
    assert.deepEqual([events.stage,events.cue,events.source,events.spoken],[2,'coin',[820,270],'Hello!'])
    const result=await page.evaluate(()=>window.measure())
    assert.ok(result.rms.every(v=>v>.001&&v<.5),JSON.stringify(result))
    assert.ok(result.rms[1]>result.rms[0],JSON.stringify(result))
    assert.deepEqual(issues,[])
    console.log({format,width,...result})
    await page.close()
  }
}finally{await browser.close()}
