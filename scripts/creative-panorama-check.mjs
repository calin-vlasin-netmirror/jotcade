// Local Creative 3D renderer check. No route, generated project or server is changed.
import assert from 'node:assert/strict'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import {chromium} from 'playwright'
import {hardwareLaunch,physicalGPU,stats} from './arena-hardware.mjs'

const native=process.argv.includes('--hardware')
const reports=process.argv.includes('--reports')
const output='.tmp/creative-panorama'+(native?'-gpu':'')
mkdirSync(output,{recursive:true})
const games={bridge:JSON.parse(readFileSync('docs/examples/cloud-circuit.json','utf8'))}
if(reports)for(const name of ['beacon','harbor'])games[name]=JSON.parse(readFileSync('local-report/quality/'+name+'-r2-game.json','utf8'))
const script=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  import {createFree,packFree} from './src/creative/free/game'
  import {lighthouse} from './src/creative/free/lighthouse'
  import {inputs} from './src/creative/interactions'
  import {freeRenderer} from './src/creative/free/render'
  import {backdropKinds} from './src/creative/free/api'
  import {defaultScene} from './src/studio3d/scene'
  import {setGraphicsLevel} from './src/graphics/preferences'
  import {setAdaptiveResolution} from './src/game3d/resolution'
  window.kinds=backdropKinds
  window.setup=async({project,poster,tier,width,source})=>{
    if(project==='northlight')project=lighthouse
    setGraphicsLevel(tier)
    setAdaptiveResolution(false)
    const canvas=document.createElement('canvas')
    canvas.width=width
    canvas.height=width*9/16
    canvas.style.width=width+'px'
    document.body.replaceChildren(canvas)
    let artwork
    if(source==='studio')project.studio={...defaultScene(),sky:'#ff5533'}
    if(source==='artwork'){
      const sample=document.createElement('canvas')
      const brush=sample.getContext('2d')
      brush.fillStyle='#76339b'
      brush.fillRect(0,0,sample.width,sample.height)
      const background=new Image()
      background.src=sample.toDataURL()
      await background.decode()
      artwork={background}
    }
    const view=freeRenderer(canvas,'3d',poster,artwork,project)
    const frame=project?createFree(project).frame():{tick:0,status:'running',score:0,commands:[]}
    const base=frame.commands
    const gl=poster?undefined:canvas.getContext('webgl2')
    window.draw=({kind,override,pan=0,tick=0,illustrated})=>{
      let commands=base.slice()
      if(illustrated){
        // Exercise the actual VM draw calls on a temporary art direction pass.
        // No change to dimensions, colors, models, camera or update scripts.
        const game=structuredClone(project)
        const draw=game.scripts.find(s=>s.id==='draw')
        let i=0
        draw.source=draw.source.replaceAll('box(',()=>"surface('"+(illustrated.skins[i++]||'metal')+"',")
        draw.source+=";backdrop('"+illustrated.kind+"');"
        commands=createFree(game).frame().commands
        const boxes=cmds=>cmds.filter(c=>c.op==='box').map(c=>c.args)
        if(!commands.some(c=>c.material)||JSON.stringify(boxes(commands))!==JSON.stringify(boxes(base)))
          throw Error('Material pass did not preserve geometry for '+project.title+' '+JSON.stringify([boxes(commands),boxes(base)]))
      }
      if(kind)commands.push({op:'backdrop',args:[kind]})
      if(source==='terrain')commands.push({op:'streamWorld',args:[123,7,'alpine']})
      if(override)commands.push({op:'clear',args:['#422064']})
      if(!project)commands.push({op:'camera',args:[pan,0,6,pan,0,0,55]})
      frame.commands=commands
      frame.tick=tick
      view.draw(frame)
    }
    window.capture=opts=>{
      const start=performance.now()
      window.draw(opts)
      const ms=performance.now()-start
      return {image:canvas.toDataURL('image/png'),ms,glError:gl?.getError()??0,calls:+canvas.dataset.drawCalls,triangles:+canvas.dataset.triangles}
    }
    window.benchmark=kind=>{
      if(!project)return tick=>window.draw({kind,pan:Math.sin(tick*.025)*12,tick})
      const run=createFree(project),input=packFree(0)
      const flight=project===lighthouse
        ?inputs('right 42;up 64;down 34;left 42;left 42;up 34;down 64;up 30;right 42').flatMap(s=>Array(s.duration).fill(s.bits))
        :undefined
      window.flightResult=()=>{
        const final=run.frame()
        view.draw(final)
        return {tick:final.tick,status:final.status,score:final.score,image:canvas.toDataURL('image/png')}
      }
      return tick=>{
        run.step(flight?flight[tick]:input)
        const next=run.frame()
        if(kind)next.commands.push({op:'backdrop',args:[kind]})
        view.draw(next)
      }
    }
    window.closeView=()=>{delete window.flightResult;view.dispose()}
  }
`},bundle:true,platform:'browser',format:'iife',write:false,define:{'import.meta.env':'{"MODE":"portable","SSR":false}'}})

async function measure({kind,frames=120}){
  const gl=document.querySelector('canvas').getContext('webgl2')
  const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const draw=window.benchmark(kind)
  const samples=[],pending=[],cpu=[]
  const wait=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  for(let i=0;i<frames+28;i++){
    await wait()
    if(ext){
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
        for(const q of pending.splice(0))gl.deleteQuery(q)
      }
      while(pending.length&&gl.getQueryParameter(pending[0],gl.QUERY_RESULT_AVAILABLE)){
        const q=pending.shift()
        samples.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
        gl.deleteQuery(q)
      }
    }
    if(i>=frames){
      if(!pending.length)break
      continue
    }
    if(i>=20&&ext){
      const q=gl.createQuery()
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
      pending.push(q)
    }
    const start=performance.now()
    draw(i)
    if(i>=20){
      cpu.push(performance.now()-start)
      if(ext)gl.endQuery(ext.TIME_ELAPSED_EXT)
    }
  }
  for(const q of pending)gl.deleteQuery(q)
  return {cpu,samples,error:gl.getError()}
}

// D3D11 can round a few translucent rain/HUD samples differently even on
// consecutive captures of the same 432×243 card without a backdrop. Inspect
// decoded pixels only on that hardware poster path. Gameplay stays byte exact.
async function comparePoster([before,after]){
  async function pixels(src){
    const img=new Image()
    img.src=src
    await img.decode()
    const canvas=document.createElement('canvas')
    canvas.width=img.naturalWidth
    canvas.height=img.naturalHeight
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    ctx.drawImage(img,0,0)
    return ctx.getImageData(0,0,canvas.width,canvas.height)
  }
  const [a,b]=await Promise.all([pixels(before),pixels(after)])
  if(a.width!==432||a.height!==243||a.width!==b.width||a.height!==b.height)throw Error('Unexpected poster size')
  let changed=0,maxRGB=0,maxAlpha=0
  for(let i=0;i<a.data.length;i+=4){
    const delta=j=>Math.abs(a.data[i+j]-b.data[i+j])
    const rgb=Math.max(delta(0),delta(1),delta(2))
    if(rgb)changed++
    maxRGB=Math.max(maxRGB,rgb)
    maxAlpha=Math.max(maxAlpha,delta(3))
  }
  return {changed,maxRGB,maxAlpha}
}

async function board(page,name,rows){
  const html=rows.map(([label,files])=>`<h2>${label}</h2><div>${files.map(file=>`<img src="data:image/png;base64,${readFileSync(output+'/'+file+'.png').toString('base64')}">`).join('')}</div>`).join('')
  const logo=readFileSync('public/jotcade.svg').toString('base64')
  await page.setViewportSize({width:1664,height:900})
  await page.setContent(`<!doctype html><style>
    *{box-sizing:border-box}
    body{margin:0;padding:28px 40px 44px;background:#0c0d12;color:#f5f7ff;font:19px system-ui}
    h1,h2,div{display:flex;align-items:center;gap:24px}
    h1{margin:0 0 16px;letter-spacing:-1px;border-bottom:1px solid #33323e;padding-bottom:20px}
    h1 img{width:50px;height:50px}
    h2{font-size:19px;font-weight:500;margin:18px 0 12px;color:#c4c7dc}
    div img{width:780px;border-radius:10px}
    span{margin-left:auto;font-size:20px;letter-spacing:0;color:#bcd3ff}
  </style><h1><img src="data:image/svg+xml;base64,${logo}">Creative 3D<span>${name}</span></h1>${html}`)
  await page.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())))
  await page.screenshot({path:output+'/'+name+'.png',fullPage:true})
}

const browser=await chromium.launch(native?hardwareLaunch:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800},serviceWorkers:'block'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',route=>route.abort())
  await page.addScriptTag({content:script.outputFiles[0].text})
  const kinds=await page.evaluate(()=>window.kinds)
  const results={compilations:{},timings:{}}
  const setup=(project,tier='Medium',poster=false,width=960,source)=>page.evaluate(options=>window.setup(options),{project,poster,tier,width,source})
  const capture=async(name,kind,options={})=>{
    const result=await page.evaluate(options=>window.capture(options),{kind,...options})
    assert.equal(result.glError,0)
    if(name)writeFileSync(output+'/'+name+'.png',Buffer.from(result.image.split(',')[1],'base64'))
    return result
  }
  const close=()=>page.evaluate(()=>window.closeView())
  await setup()
  if(native)results.gpu=await page.locator('canvas').evaluate(physicalGPU)
  const baseline=await capture()
  const clear=await capture(undefined,undefined,{override:true})
  const originals=new Set()
  for(const kind of kinds){
    const first=await capture(kind,kind)
    results.compilations[kind]=+first.ms.toFixed(2)
    originals.add(first.image)
    assert.equal(first.calls,baseline.calls)
    assert.equal(first.triangles,baseline.triangles)
    assert.ok((await capture(undefined,kind,{pan:10})).image!==first.image,'Expected camera parallax for '+kind)
    assert.ok((await capture(undefined,kind)).image===first.image,'Expected repeatable camera for '+kind)
    assert.ok((await capture(undefined,kind,{override:true})).image===clear.image,'Custom clear lost to '+kind)
  }
  assert.equal(originals.size,kinds.length)
  assert.ok((await capture()).image===baseline.image,'Unexpected residual sky')
  const sky=await capture(undefined,'aurora')
  assert.ok((await capture(undefined,'aurora',{tick:60})).image!==sky.image)
  await page.emulateMedia({reducedMotion:'reduce'})
  assert.ok((await capture(undefined,'aurora',{tick:60})).image===sky.image)
  await page.emulateMedia({reducedMotion:'no-preference'})
  async function benchmark(name,frames=120){
    for(const kind of name==='northlight'?[undefined]:[undefined,'aurora']){
      const {cpu,samples,error}=await page.evaluate(measure,{kind,frames})
      assert.equal(error,0)
      results.timings[name+'-'+(kind||'default')]={cpu:stats(cpu),gpu:samples.length?stats(samples):null}
    }
  }
  if(native)await benchmark('camera')
  await close()
  for(const [name,game] of Object.entries(games)){
    await setup(game)
    const before=await capture(name+'-before')
    for(const kind of kinds){
      const changed=await capture(name+'-'+kind,kind)
      assert.equal(changed.calls,before.calls)
      assert.equal(changed.triangles,before.triangles)
      assert.ok(changed.image!==before.image,'No visual change in '+name+' for '+kind)
    }
    const illustrated={
      beacon:{kind:'orbit',skins:['ice','ice','neon','neon']},
      harbor:{kind:'aurora',skins:['ice','water','stone','stone','stone','stone','wood','metal','glass','neon','neon','neon','neon']},
      bridge:{kind:'reef',skins:['water','ice','glass','stone','stone']},
    }[name]
    const art=await capture(name+'-art',undefined,{illustrated})
    assert.ok(art.image!==before.image)
    assert.equal(art.triangles,before.triangles)
    assert.ok((await capture()).image===before.image,'Lighting leaked into '+name)
    if(native&&name!=='bridge')await benchmark(name)
    await close()
  }
  if(native){
    await setup('northlight')
    await capture('northlight-start')
    await benchmark('northlight',388)
    const {status,tick,score,image}=await page.evaluate(()=>window.flightResult())
    assert.equal(status,'won')
    assert.equal(tick,388)
    writeFileSync(output+'/northlight-win.png',Buffer.from(image.split(',')[1],'base64'))
    results.flight={status,tick,score}
    await close()
  }
  for(const [tier,poster] of [['High',false],['Low',false],['Low',true]]){
    const game=games.beacon||games.bridge
    await setup(game,tier,poster,poster?432:960)
    const before=await capture()
    const themed=await capture(poster?'card':tier,'aurora')
    assert.ok(themed.image!==before.image)
    if(poster){
      await close()
      await setup(game,tier,true,432)
    }
    const restored=await capture()
    assert.equal(restored.calls,before.calls)
    assert.equal(restored.triangles,before.triangles)
    if(native&&poster&&restored.image!==before.image){
      const diff=await page.evaluate(comparePoster,[before.image,restored.image])
      results.posterDelta=diff
      assert.ok(!diff.maxAlpha&&diff.maxRGB<=1&&diff.changed<=4,'Expected clean poster after backdrop '+JSON.stringify(diff))
    }else assert.ok(restored.image===before.image,'Expected clean '+tier+' after backdrop'+(poster?' on poster':''))
    await close()
  }
  const plain={...games.bridge,environments:undefined}
  // Check the same shared poster renderer without the weather pass as well.
  await setup(plain,'Low',true,432)
  const dry=await capture()
  assert.ok((await capture(undefined,'aurora')).image!==dry.image)
  await close()
  await setup(plain,'Low',true,432)
  assert.ok((await capture()).image===dry.image,'Unexpected lighting or backdrop on plain poster')
  await close()
  for(const source of ['studio','artwork','terrain']){
    await setup(plain,'Medium',true,432,source)
    const original=await capture()
    assert.ok((await capture(undefined,'reef')).image===original.image,'Expected precedence for '+source)
    await close()
  }
  await page.setViewportSize({width:390,height:844})
  await setup(games.beacon||plain,'Medium',false,390)
  const mobile=await capture()
  assert.ok((await capture('compact','orbit')).image!==mobile.image)
  assert.ok((await capture()).image===mobile.image)
  await close()
  assert.deepEqual(errors,[])
  await board(page,'Panoramas',[
    ['Aurora   /   Grove',['aurora','grove']],
    ['Reef   /   Dunes',['reef','dunes']],
    ['Orbit   /   Skyline',['orbit','skyline']],
  ])
  if(reports)await board(page,'Original games and new backdrops',[
    ['Beacon   /   Aurora',['beacon-before','beacon-aurora']],
    ['Harbor   /   Skyline',['harbor-before','harbor-skyline']],
  ])
  if(reports)await board(page,'Backdrops and materials',[
    ['Twin Beacons   /   Orbit, ice and neon',['beacon-before','beacon-art']],
    ['Aurora Port   /   Aurora, water and stone',['harbor-before','harbor-art']],
  ])
  writeFileSync(output+'/results.json',JSON.stringify(results,null,2))
  console.log(output,results.gpu||'software',JSON.stringify(results.timings))
}finally{
  await browser.close()
}
