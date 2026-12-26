// Run from the repository root. Local Chromium only, no login or network.
import assert from 'node:assert/strict'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU,stats as timings} from './arena-hardware.mjs'

const native=process.argv.includes('--hardware')
const baseline=process.argv.includes('--baseline')
const path='.tmp/creative-render'+(native?'-gpu':'')+(baseline?'-before':'')
mkdirSync(path,{recursive:true})
const browserBuild=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {Color} from 'three'
  import {createFree,packFree} from './src/creative/free/game'
  import {orbit,rally} from './src/creative/free/examples'
  import {setGraphicsLevel} from './src/graphics/preferences'
  import {setAdaptiveResolution} from './src/game3d/resolution'
  import {freeRenderer} from './src/creative/free/render'
  import {colorReader,drawFlat} from './src/creative/free/drawing'
  import {makeScene} from './src/creative/free/scene'
  import bridge from './docs/examples/cloud-circuit.json'
  const games={orbit,rally,bridge}
  const camp=[
    {op:'sky',args:['#3574ae','#fecca3']},
    {op:'camera',args:[6,5,11,0,.85,0,45]},
    {op:'box',args:[0,-.55,0,12,1,8,'#376073']},
    {op:'box',args:[0,-.02,0,12,.12,8,'#86cf8c']},
    {op:'box',args:[-2,.55,0,2,1,2,'#fbc880',.32]},
    {op:'model',args:['hero',-2,2.05,0,2,'#ff9849',3.55]},
    {op:'model',args:['robot',.45,.84,2.15,1.6,'#f3f8ef',3.5]},
    {op:'model',args:['enemy',2.8,.84,.45,1.6,'#a44884',3.3]},
    {op:'model',args:['gem',.25,1.6,-1.35,1.3,'#75e8ff']},
    {op:'model',args:['crate',2,.65,-1,1.2,'#fbae55',-.08]},
    ...[-4.6,-2.3,1.8,4,5].map((x,i)=>({op:'model',args:['tree',x,1.64+i*.11,-3,3.2+i*.22,'#33997c']})),
    {op:'model',args:['rock',4.9,.69,1.5,1.55,'#677aa7']},
    {op:'text',args:['PINE RIDGE',24,31,22,'#ffffff','left']},
    {op:'text',args:['Gems   01  /  05',938,31,22,'#ffffff','right']},
    {op:'text',args:['Find the gem and reach the ridge',480,512,22,'#ffffff']},
  ]
  function frameFor(name){
    if(name==='camp')return {format:'3d',frame:{commands:camp,tick:20,score:0,status:'running'}}
    const project=games[name]
    const run=createFree(project)
    const input=packFree(name==='rally'?4:0)
    for(let i=0;i<(name==='rally'?26:12);i++)run.step(input)
    return {project,format:project.format,frame:run.frame()}
  }
  window.show=(name,tier,cssWidth)=>{
    setGraphicsLevel(tier)
    setAdaptiveResolution(false)
    const canvas=document.querySelector('canvas')
    canvas.style.width=cssWidth+'px'
    const {format,frame,project}=frameFor(name)
    const view=freeRenderer(canvas,format,false,undefined,project)
    view.draw(frame)
    view.draw(frame)
    window.cleanup=view.dispose
    window.play=()=>{
      const run=createFree(rally)
      return i=>{
        run.step(packFree(i<60?4:0))
        return view.draw(run.frame())
      }
    }
    // A nonempty scene must also have visible pixels, including on WebGL.
    // Keep the readback outside both timed paths.
    const probe=document.createElement('canvas')
    probe.width=64;probe.height=36
    const sampler=probe.getContext('2d')
    sampler.drawImage(canvas,0,0,64,36)
    const pixels=sampler.getImageData(0,0,64,36).data
    let dark=1e3,light=0
    for(let i=0;i<pixels.length;i+=4){
      const brightness=pixels[i]*.21+pixels[i+1]*.72+pixels[i+2]*.07
      dark=Math.min(dark,brightness)
      light=Math.max(light,brightness)
    }
    const stats={...canvas.dataset,width:canvas.width,height:canvas.height,contrast:Math.round(light-dark)}
    const gl=format==='3d'&&canvas.getContext('webgl2')
    if(gl){
      const ext=gl.getExtension('WEBGL_debug_renderer_info')
      stats.software=ext?/swiftshader|llvmpipe|software|basic render/i.test(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)):null
      stats.glError=gl.getError()
    }
    return stats
  }
  window.decals=()=>{
    const canvas=document.createElement('canvas')
    canvas.width=960;canvas.height=540
    const ctx=canvas.getContext('2d')
    const color=colorReader()
    const kinds=['car','ship','hero','robot','enemy','gem','coin','tree']
    const commands=Array.from({length:240},(_,i)=>({
      op:'sprite',args:[kinds[i%kinds.length],(i%20)*48+24,Math.floor(i/20)*45+22,40,'#96dcff',i*.9]
    }))
    const samples=[]
    for(let frame=0;frame<65;frame++){
      for(const command of commands)command.args[5]+=.02
      const start=performance.now()
      drawFlat(ctx,commands,color)
      if(frame>=5)samples.push(performance.now()-start)
    }
    samples.sort((a,b)=>a-b)
    return {median:samples[30],p95:samples[57]}
  }
  window.benchmark=()=>{
    setGraphicsLevel('Medium')
    const scene=makeScene(false)
    const horizon=new Color('#eee')
    const commands=Array.from({length:500},(_,i)=>({
      op:'model',args:[i%2?'robot':'tree',i%20,1,-Math.floor(i/20),2,'#6fb3f9']
    }))
    commands.unshift({op:'box',args:[10,-.25,-12,26,.5,28,'#345678']})
    const color=String
    const update=()=>scene.update(commands,color,horizon)
    update()
    function attributes(){
      return Object.values(scene.batches).flatMap(mesh=>[mesh.instanceMatrix,mesh.instanceColor])
    }
    const attrs=attributes()
    const version=attrs.map(a=>a.version)
    update()
    const staticChanges=attrs.filter((a,i)=>version[i]!==a.version).length
    const measure=(active)=>{
      const samples=[]
      for(let frame=0;frame<220;frame++){
        if(active)for(let j=1;j<commands.length;j+=2)commands[j].args[1]+=0.001
        const start=performance.now()
        update()
        const time=performance.now()-start
        if(frame>=20)samples.push(time)
      }
      samples.sort((a,b)=>a-b)
      return {median:samples[100],p95:samples[190]}
    }
    const report={staticChanges,still:measure(false),moving:measure(true)}
    scene.dispose()
    return report
  }
`},bundle:true,platform:'browser',format:'iife',write:false,define:{'import.meta.env':'{"MODE":"portable","SSR":false}'}})
// Read GPU timers asynchronously. Submission includes the actual simulation,
// command generation, renderer and HUD. GPU timings exclude compositor work.
async function racingTimings(){
  const gl=document.querySelector('canvas').getContext('webgl2')
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const tick=window.play()
  const gpu=[],cpu=[],interval=[],jobs=[]
  const raf=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  let last=0,invalid=0
  function collect(){
    if(!ext)return
    if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
      invalid+=jobs.length
      for(const q of jobs)gl.deleteQuery(q)
      jobs.length=0
    }
    while(jobs.length&&gl.getQueryParameter(jobs[0],gl.QUERY_RESULT_AVAILABLE)){
      const q=jobs.shift()
      gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
      gl.deleteQuery(q)
    }
  }
  for(let i=0;i<120;i++){
    const time=await raf()
    collect()
    const measure=i>=20
    if(measure&&ext){
      const q=gl.createQuery()
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
      jobs.push(q)
    }
    const start=performance.now()
    tick(i)
    if(measure){
      cpu.push(performance.now()-start)
      interval.push(time-last)
      if(ext)gl.endQuery(ext.TIME_ELAPSED_EXT)
    }
    last=time
  }
  for(let i=0;i<30&&jobs.length;i++){await raf();collect()}
  for(const q of jobs)gl.deleteQuery(q)
  return {gpu,cpu,interval,invalid,glError:gl.getError()}
}
// Lay out unmodified browser captures next to their pre-change counterparts.
// A baseline must be captured separately from the original renderer.
async function comparison(page){
  const data=(file,type)=>'data:'+type+';base64,'+readFileSync(file).toString('base64')
  const font=data('node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2','font/woff2')
  const logo=data('public/jotcade.svg','image/svg+xml')
  const source=(dir,name)=>data(dir+'/'+name+'.png','image/png')
  const capture=(name,title,detail)=>`
    <div class="description"><strong>${title}</strong><span>${detail}</span></div>
    <div class="pair">
      <img alt="${title} before" src="${source(path+'-before',name)}">
      <img alt="${title} after" src="${source(path,name)}">
    </div>`
  await page.setViewportSize({width:1800,height:1280})
  for(const [file,heading,rows] of [
    ['models','Creative 3D',[
      ['camp-Medium','Character detail','Ground contact, clearer silhouettes and readable instructions'],
      ['rally-Medium','Vehicle design','Rear lights, exhausts and faceted trees under a moving sky'],
    ]],
    ['play','Materials and sprites',[
      ['camp-High','High quality','Textured ground, contact shadows and atmospheric light'],
      ['orbit-Medium','2D arcade','Reworked enemy and ship decals'],
    ]],
  ]){
    await page.setContent(`<!doctype html><style>
      @font-face{font-family:DM;src:url(${font})}
      *{box-sizing:border-box}body{font:24px DM,system-ui;background:#0c0d12;color:#f5f7ff;padding:32px 50px 48px;margin:0}
      header,.description{display:flex;align-items:center;gap:20px}
      header{border-bottom:1px solid #32333c;padding-bottom:22px}
      header img{width:54px;height:54px}
      h1{font-size:40px;letter-spacing:-1.3px;margin:0;font-weight:740}
      header span{margin-left:auto;font-size:20px}
      span{color:#b5bace}
      .pair{display:grid;grid-template-columns:1fr 1fr;gap:24px}
      .pair img{width:100%;border-radius:12px;outline:1px solid #333649}
      .description{padding:24px 0 12px;font-size:24px}
      .description span{font-size:20px}
      .label{font-size:19px;font-weight:750;text-transform:uppercase;letter-spacing:1.8px;color:#a5abc3;margin-top:22px}
      .label b:last-child{color:#c0ff43}
    </style><header><img alt="" src="${logo}"><h1>Jotcade &nbsp; / &nbsp; ${heading}</h1>
      <span>Local browser capture &nbsp; · &nbsp; Same camera and game tick</span></header>
      <div class="pair label"><b>Before</b><b>After</b></div>${rows.map(row=>capture(...row)).join('')}`)
    await page.evaluate(()=>Promise.all([document.fonts.ready,...[...document.images].map(i=>i.decode())]))
    await page.screenshot({path:path+'/comparison-'+file+'.png',fullPage:true})
  }
}

const browser=await chromium.launch(native?hardwareLaunch:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
const results=[]
try{
  const page=await browser.newPage({viewport:{width:1000,height:570},serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',route=>route.abort())
  await page.setContent('<style>*{margin:0}canvas{display:block;aspect-ratio:16/9}</style><canvas></canvas>')
  await page.addScriptTag({content:browserBuild.outputFiles[0].text})
  const benchmark=await page.evaluate(()=>window.benchmark())
  console.log('500-model CPU preparation in ms, no GPU timing',benchmark)
  if(!baseline)assert.equal(benchmark.staticChanges,0)
  const decals=await page.evaluate(()=>window.decals())
  console.log('240-sprite Canvas submissions in ms, no GPU timing',decals)
  assert(benchmark.still.median<1000/30&&benchmark.moving.median<1000/30&&decals.median<1000/30)
  for(const [name,tier,w] of [
    ['camp','Medium',960],['camp','High',960],['camp','Low',480],['orbit','Medium',960],['orbit','Low',360],
    ['bridge','Medium',960],['rally','Medium',960],['rally','High',960],
  ]){
    await page.evaluate(()=>document.querySelector('canvas').replaceWith(document.createElement('canvas')))
    const stats=await page.evaluate(args=>window.show(...args),[name,tier,w])
    console.log(name,tier,JSON.stringify(stats))
    assert(stats.contrast>=32)
    assert.equal(stats.width,w)
    assert(Number(stats.drawCalls)>0)
    if(stats.renderer==='three'){
      if(native)stats.gpu=await page.locator('canvas').evaluate(physicalGPU)
      assert.equal(stats.glError,0)
      assert(Number(stats.triangles)>0)
    }
    await page.locator('canvas').screenshot({path:path+'/'+name+'-'+tier+'.png'})
    if(native&&name==='rally'){
      const {gpu,cpu,interval,invalid,glError}=await page.evaluate(racingTimings)
      assert.equal(glError,0)
      stats.performance={cpu:timings(cpu),interval:timings(interval),gpu:gpu.length?timings(gpu):null,invalid}
      console.log('Verified device, racing timings (ms)',stats.gpu,stats.performance)
    }
    results.push({name,tier,...stats})
    await page.evaluate(()=>window.cleanup())
  }
  if(process.argv.includes('--compare')){
    assert(!baseline&&!native,'Compare local software captures with their original baseline')
    await comparison(page)
  }
  assert.deepEqual(errors,[])
  writeFileSync(path+'/metrics.json',JSON.stringify({benchmark,decals,results},null,2))
}finally{await browser.close()}
