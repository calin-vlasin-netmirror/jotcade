// Reproducible WebGL2 benchmark. Uses the actual online renderer and filtered
// snapshots, with simulation outside the measured window. No credentials or network.
import {build} from 'esbuild'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {hardwareLaunch,physicalGPU,stats} from './arena-hardware.mjs'

const film=process.argv.includes('--film')
const before=process.argv.includes('--before')
assert(!film||!before,'The film check uses the current graphics engine.')
const compare=process.argv.includes('--compare')
const study=process.argv.find(arg=>arg.startsWith('--study='))?.slice(8)
if(study!==undefined)assert(film&&!compare&&/^[a-z0-9-]+$/i.test(study),'Use --film --study=<label>')
const profile=process.argv.includes('--profile')
if(profile)assert(study,'Profile a named study')
const emberOnly=process.argv.includes('--ember-high')
if(emberOnly)assert(study,'Use --ember-high with a named study')
assert(!(compare&&before),'Use --before to record the old source tree, then --compare with current sources.')
const root=resolve(before?'.tmp/arena40-before':'.')
const out=study?resolve('local-report/quality/gpu75',study,'arena'):resolve(film?'.tmp/arena-gpu46':'.tmp/arena-gpu40',before?'before':'after')
mkdirSync(out,{recursive:true})
const ember=Object.assign({},...Object.values(JSON.parse(readFileSync('Frostveil/Ember-Crown-38.arena-modules.json','utf8'))))
const src=`
import {createRoot} from 'react-dom/client'
import OnlineField from './OnlineField'
import {initializeRoom,ARENA_ENGINE} from '../net/protocol'
import {viewArena} from '../world'
import {stepArena} from '../simulation'
import {frostSpec} from './spec'
import '../ui/arena.css'
const root=createRoot(document.querySelector('#root'))
const controls={current:null}
window.begin=(custom)=>{
  const state=initializeRoom(custom||frostSpec,7,{},ARENA_ENGINE)
  const frames=[]
  for(let i=0;i<34*(state.hz??10);i++){
    stepArena(state)
    if(state.tick>=160)frames.push(structuredClone(viewArena(state,0)))
  }
  let i=0
  function show(){
    root.render(<OnlineField room="BEADABCDAAAA" state={frames[i++]} seat={0}
      controls={controls} blocked={false} send={()=>{}} muted={true} aim={()=>{}}
      fallback={()=>{throw Error('3D fallback')}}/>)
  }
  show()
  window.run=()=>setInterval(show,1000/(state.hz??10))
}
window.cleanup=()=>root.unmount()
`
const bundle=await build({stdin:{contents:src,loader:'tsx',resolveDir:resolve(root,'src/arena/frostveil')},
  plugins:profile?[{name:'profile-material',setup(b){b.onLoad({filter:/[\\/]frostveil[\\/]field\.ts$/},args=>({
    loader:'ts',contents:readFileSync(args.path,'utf8').replace('engine.info.autoReset=false',`
      const original=engine.renderBufferDirect
      const materials=new Set()
      engine.renderBufferDirect=function(cam,sc,geo,mat,obj,group) {
        const start=performance.now()
        original.call(this,cam,sc,geo,mat,obj,group)
        const ms=performance.now()-start
        const key=[mat.id,obj.name,geo.id,Number(obj.count>0),Number(geo.drawRange.count>0)].join('/')
        if(!materials.has(key)){
          materials.add(key)
          if(game.state.tick>160)console.log('profile first use',game.state.tick,ms,mat.type,key)
        }
        if(ms>40)console.log('profile',game.state.tick,ms,mat.type,mat.id,geo.type,geo.attributes.position?.count,
          obj.type,obj.count,obj.name,obj.parent?.name,mat.name,mat.fragmentShader?.slice(0,80))
      }
      engine.info.autoReset=false
    `)
  }))}}]:[],
  bundle:true,write:false,outdir:out,format:'iife',jsx:'automatic',loader:{'.png':'dataurl','.woff2':'dataurl','.wav':'dataurl'},
  define:{'process.env.NODE_ENV':'"production"','import.meta.env.MODE':'"test"'}})
const source=ext=>bundle.outputFiles.find(f=>f.path.endsWith(ext)).text

// Sample the renderer's own loop, not an independent rAF counter. Timer queries
// are collected asynchronously. Do not force gl.finish() or a framebuffer read.
function instrument(quality){
  localStorage.setItem('jotcade.frostveil.quality',quality)
  const raf=window.requestAnimationFrame.bind(window)
  const data=window.data={cpu:[],gpu:[],dt:[],draw:[],triangles:[],scale:[],disjoint:0}
  let last=0,active=false,finish
  window.requestAnimationFrame=callback=>callback.name!=='loop'?raf(callback):raf(time=>{
    if(!active)return callback(time)
    const {gl,ext,pending,node}=window.measurement
    if(ext){
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
        for(const q of pending)gl.deleteQuery(q)
        pending.length=0
        data.disjoint++
      }
      while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
        const q=pending.shift()
        data.gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
        gl.deleteQuery(q)
      }
    }
    const q=ext&&pending.length<12?gl.createQuery():null
    if(q)gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
    const start=performance.now()
    callback(time)
    data.cpu.push(performance.now()-start)
    if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(q)}
    if(last)data.dt.push(time-last)
    last=time
    data.draw.push(+node.dataset.drawCalls)
    data.triangles.push(+node.dataset.triangles)
    data.scale.push(+node.dataset.scale)
    if(+node.dataset.tick>=finish)active=false
  })
  window.benchmark=async study=>{
    const node=document.querySelector('[data-testid=arena-3d-canvas]')
    const gl=node.getContext('webgl2')
    window.measurement={gl,node,ext:gl.getExtension('EXT_disjoint_timer_query_webgl2'),pending:[]}
    const timer=window.run()
    if(study)await new Promise(r=>setTimeout(r,1500))
    const start=+node.dataset.tick
    // Arena elapsed ticks are in 10 Hz units. A 20 Hz room advances by 0.5.
    finish=start+(study?70:80)
    active=true
    const deadline=performance.now()+13000
    while(active&&performance.now()<deadline)await new Promise(r=>raf(r))
    clearInterval(timer)
    if(active)throw Error('Renderer measurement timeout '+JSON.stringify({start,finish,frames:data.dt.length,...node.dataset}))
    for(const q of window.measurement.pending)gl.deleteQuery(q)
    return {...data,film:node.dataset.film,backend:node.dataset.backend,hz:+node.dataset.hz,width:node.width,height:node.height,ticks:+node.dataset.tick-start}
  }
}
const browser=await chromium.launch(hardwareLaunch)
const results=[]
try{
  const cases=[[1920,1080,'High'],[1280,720,'Medium']]
  if(film)cases.splice(1,0,[1920,1080,'Ultra'])
  for(const [width,height,quality] of cases){
    for(const [game,custom] of [['Frostveil',null],['Ember Crown',ember]]){
      if((profile||emberOnly)&&(game!==(emberOnly?'Ember Crown':'Frostveil')||quality!=='High'))continue
      const page=await browser.newPage({viewport:{width,height}})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      if(profile)page.on('console',msg=>{if(msg.text().startsWith('profile'))console.log(msg.text())})
      page.on('console',m=>{if(/GL_INVALID|shader error|context lost/i.test(m.text()))errors.push(m.text())})
      await page.route('**/*',r=>r.fulfill({contentType:'text/html',
        body:'<style>body{margin:0}</style><div class="rf"><div id="root" class="rf-field" style="height:100dvh;width:100vw"></div></div>'}))
      await page.goto('https://localhost/')
      await page.evaluate(instrument,quality)
      await page.addStyleTag({content:source('.css')})
      await page.addScriptTag({content:source('.js')})
      await page.evaluate(custom=>window.begin(custom),custom)
      await page.waitForFunction(()=>Number(document.querySelector('[data-testid=arena-3d-canvas]')?.dataset.drawCalls)>0)
      const renderer=await page.getByTestId('arena-3d-canvas').evaluate(physicalGPU)
      await page.waitForTimeout(2800)
      // Compiling shaders at cold start can temporarily lower resolution. Give
      // the normal adaptive controller a chance to recover before we compare.
      // Do not disable it or discard low-scale samples in the measured run.
      if(compare||before){
        await page.waitForFunction(()=>{
          const c=document.querySelector('[data-testid=arena-3d-canvas]')
          return +c.dataset.scale===1&&+c.dataset.fps>=55
        },null,{timeout:18000})
      }
      const session=profile&&await page.context().newCDPSession(page)
      if(session){
        await session.send('Profiler.enable')
        await session.send('Profiler.start')
      }
      const r=await page.evaluate(study=>window.benchmark(study),!!study).catch(error=>{
        if(errors.length)console.error(errors.slice(0,3))
        throw error
      })
      if(session){
        const trace=await session.send('Profiler.stop')
        writeFileSync(resolve(out,'arena.cpuprofile'),JSON.stringify(trace.profile))
        await session.detach()
      }
      if(film)assert.equal(r.film,quality==='Medium'?'Direct':quality,'Expected the selected render pipeline')
      const result={game,quality,film:r.film,backend:r.backend,hz:r.hz,renderer,chrome:browser.version(),width:r.width,height:r.height,ticks:r.ticks,
        fps:+(1000/stats(r.dt).avg).toFixed(2),frameMs:stats(r.dt),cpuSubmitMs:stats(r.cpu),
        gpuMs:r.gpu.length?stats(r.gpu):null,disjoint:r.disjoint,draw:stats(r.draw),triangles:stats(r.triangles),
        minScale:Math.min(...r.scale),maxScale:Math.max(...r.scale)}
      if(study){
        assert(r.ticks>=70&&r.dt.length>140,'Insufficient frames')
        assert(r.disjoint===0&&r.gpu.length>=.9*r.dt.length,'Missing GPU samples or disjoint clock')
        Object.assign(result,{viewport:[width,height],maxFrameMs:+Math.max(...r.dt).toFixed(2),
          maxGpuMs:+Math.max(...r.gpu).toFixed(2),maxCpuSubmitMs:+Math.max(...r.cpu).toFixed(2),
          over25:r.dt.filter(x=>x>25).length,over34:r.dt.filter(x=>x>34).length,over50:r.dt.filter(x=>x>50).length})
        writeFileSync(resolve(out,game+'-'+quality+'.json'),JSON.stringify(r))
      }
      console.log(JSON.stringify(result))
      if(!before)assert.equal(r.hz,20)
      assert(r.ticks>=(study?70:80)&&r.dt.length>80&&result.draw.p50>0&&result.triangles.p50>0)
      if(film){
        const clip=await page.getByTestId('arena-3d-canvas').boundingBox()
        await page.screenshot({path:resolve(out,game+'-'+quality+'.png'),clip})
      }else await page.screenshot({path:resolve(out,game+'-'+quality+'.jpg'),quality:88})
      await page.evaluate(()=>window.cleanup())
      assert.deepEqual(errors,[])
      results.push(result)
      writeFileSync(resolve(out,'metrics.json'),JSON.stringify(results,null,2))
      await page.close()
    }
  }
}finally{await browser.close()}

if(compare){
  const reference=JSON.parse(readFileSync(resolve(out,'../before/metrics.json'),'utf8'))
  for(const sample of results){
    const old=reference.find(s=>s.game===sample.game&&s.quality===sample.quality)
    assert(old,'Missing matching reference')
    for(const key of ['renderer','chrome','width','height','minScale','maxScale','ticks']){
      assert.equal(sample[key],old[key],'Incomparable '+key+' for '+sample.game)
    }
    assert(sample.triangles.avg<old.triangles.avg*.75,'Terrain culling regression')
    assert(sample.draw.avg<=old.draw.avg*1.03,'Draw-call regression')
    assert(sample.fps>=old.fps*.90,'Frame rate fell by more than 10%')
    assert(sample.frameMs.p95<=old.frameMs.p95*1.25,'Frame pacing regression')
    if(old.gpuMs)assert(sample.gpuMs?.n>60&&sample.gpuMs.avg<=old.gpuMs.avg*1.35,'GPU time regression or missing samples')
  }
  console.log('GPU comparison passed for both maps on High and Medium.')
}
