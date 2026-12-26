// Local hardware benchmark of actual Creative 3D sessions and their workers.
// Pass a report label and 3D game JSON paths. Add a short sequence of
// non-terminal action taps to a specific file, e.g. game.json#up,a,down.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {basename,resolve} from 'node:path'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU,stats} from './arena-hardware.mjs'

const [label,...paths]=process.argv.slice(2)
assert(label&&/^[a-z0-9-]+$/i.test(label)&&paths.length,'Use node scripts/studio-gpu.mjs <label> <game.json> ...')
const out=resolve('local-report/quality/gpu75',label,'studio')
mkdirSync(out,{recursive:true})
const cases=paths.map(arg=>{
  const [path,sequence]=arg.split('#')
  const actions=sequence?.split(',')
  if(actions)assert(actions.length<=10&&actions.every(key=>/^(left|right|up|down|a|b|c)$/.test(key)),'Use at most ten action taps')
  const raw=readFileSync(path)
  const project=JSON.parse(raw)
  assert.equal(project.format,'3d',path)
  return {file:basename(path),sha256:createHash('sha256').update(raw).digest('hex'),project,actions}
})
cases.push({file:'expeditionDrive.ts',project:null})

// Wrap only the draw on each worker reply, without modifying production assets.
// A separate rAF counter would report 60 even if only 30 frames were drawn.
const dir=resolve('src/creative/free')
const source=readFileSync(resolve(dir,'session.ts'),'utf8')
const draw='view.draw(localizedFrame(next,locale))'
assert(source.includes(draw),'Review measurement hook after session changes')
const options={bundle:true,write:false,format:'esm',jsx:'automatic',loader:{'.png':'dataurl','.woff2':'dataurl','.wav':'dataurl'},
  define:{'process.env.NODE_ENV':'"production"','import.meta.env.MODE':'"test"'}}
const client=buildSync({...options,stdin:{resolveDir:dir,loader:'ts',
  contents:source.replace(draw,'window.measure(next.tick, sent, ()=>'+draw+')')+
  "\nimport {setGraphicsLevel} from '../../graphics/preferences'\n"+
  "import {expeditionDrive} from './expeditionDrive'\n"+
  "window.begin=(project,canvas,quality,events)=>{setGraphicsLevel(quality);return freeSession(project??expeditionDrive,canvas,'',true,events)}"
}}).outputFiles[0].text
const worker=buildSync({...options,entryPoints:[resolve(dir,'free.worker.ts')]}).outputFiles[0].text
const html='<!doctype html><style>body{margin:0}canvas{display:block;width:100vw;height:100vh}</style><canvas tabindex="0"></canvas><script type="module" src="/runner.js"></script>'

async function measure({project,quality,actions}){
  const canvas=document.querySelector('canvas')
  const data={ticks:[],cpu:[],gpu:[],worker:[],dt:[],widths:[],draw:[],triangles:[],disjoint:0}
  const pending=[]
  let gl,ext,prev,finished=false,reason
  const fail=message=>{reason=message;finished=true}
  function poll(){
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
  window.measure=(tick,sent,draw)=>{
    if(tick<75||finished)return draw()
    const now=performance.now()
    if(prev)data.dt.push(now-prev)
    prev=now
    data.worker.push(now-sent)
    if(!gl){
      gl=canvas.getContext('webgl2')
      ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
      if(!ext){fail('Missing WebGL2 timing extension');return draw()}
    }
    poll()
    const q=gl.createQuery()
    gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
    const start=performance.now()
    draw()
    data.cpu.push(performance.now()-start)
    gl.endQuery(ext.TIME_ELAPSED_EXT)
    pending.push(q)
    data.ticks.push(tick)
    data.widths.push(canvas.width)
    data.draw.push(+canvas.dataset.drawCalls)
    data.triangles.push(+canvas.dataset.triangles)
    if(tick>=255)finished=true
  }
  const bits={left:1,right:2,up:4,down:8,a:16,b:32,c:64}
  let at=0
  const game=window.begin(project,canvas,quality,{
    phase(){},fail,onFinish(){fail('Game ended before measurement')},
    frame({tick}){
      if(actions){
        const tap=at<actions.length&&tick>=80+at*150/actions.length
        game.press('benchmark',tap?bits[actions[at++]]:0)
      }else game.press('benchmark',Math.floor(tick/30)%2?1:2)
    },
  })
  window.cleanup=()=>game.dispose()
  const timeout=performance.now()+25000
  while(!finished&&performance.now()<timeout)await new Promise(requestAnimationFrame)
  if(reason||!finished)throw Error(reason||'Worker timeout')
  game.pause()
  for(let i=0;i<12&&pending.length;i++){await new Promise(requestAnimationFrame);poll()}
  return {...data,height:canvas.height,width:canvas.width,taps:at}
}
const browser=await chromium.launch(hardwareLaunch)
const results=[]
try{
  for(const {file,project,sha256,actions} of cases){
    const viewport={width:1920,height:1080}
    const quality='High'
    const page=await browser.newPage({viewport})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.on('console',m=>{if(/GL_INVALID|shader error|context lost/i.test(m.text()))errors.push(m.text())})
    await page.route('**/*',r=>{
      const url=new URL(r.request().url())
      if(url.origin!=='https://localhost')return r.abort()
      if(url.pathname==='/')return r.fulfill({contentType:'text/html',body:html})
      if(url.pathname==='/runner.js')return r.fulfill({contentType:'text/javascript',body:client})
      if(url.pathname==='/free.worker.ts')return r.fulfill({contentType:'text/javascript',body:worker})
      return r.abort()
    })
    await page.goto('https://localhost/')
    const r=await page.evaluate(measure,{quality,project,actions})
    assert.equal(r.taps,actions?.length??0)
    const renderer=await page.locator('canvas').evaluate(physicalGPU)
    const result={game:project?.title??'Duskline Outpost',file,sha256,quality,viewport,renderer,chrome:browser.version(),
      width:r.width,height:r.height,minWidth:Math.min(...r.widths),maxWidth:Math.max(...r.widths),
      input:actions??'alternating left/right',fps:+(1000/stats(r.dt).avg).toFixed(2),coalescedTicks:r.ticks.at(-1)-r.ticks[0]-r.dt.length,
      frameMs:stats(r.dt),maxFrameMs:+Math.max(...r.dt).toFixed(2),
      maxGpuMs:+Math.max(...r.gpu).toFixed(2),maxCpuSubmitMs:+Math.max(...r.cpu).toFixed(2),
      over50:r.dt.filter(x=>x>50).length,over67:r.dt.filter(x=>x>67).length,
      workerRoundTripMs:stats(r.worker),cpuSubmitMs:stats(r.cpu),gpuMs:stats(r.gpu),disjoint:r.disjoint,
      draw:stats(r.draw),triangles:stats(r.triangles)}
    console.log(JSON.stringify(result))
    assert(r.dt.length>=140&&result.draw.p50>0&&result.triangles.p50>0,'Insufficient active frames')
    assert(r.disjoint===0&&r.gpu.length>=.9*r.dt.length,'Missing GPU samples or disjoint clock')
    const id=String(results.length+1)
    writeFileSync(resolve(out,id+'.json'),JSON.stringify(r))
    await page.screenshot({path:resolve(out,id+'.png')})
    await page.evaluate(()=>window.cleanup())
    assert.deepEqual(errors,[])
    results.push(result)
    writeFileSync(resolve(out,'metrics.json'),JSON.stringify(results,null,2))
    await page.close()
  }
}finally{await browser.close()}
