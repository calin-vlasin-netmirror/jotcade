// Use only the synthetic cloud-eval games. Local, single-file previews
// contain no staging credential, project memory, creator identity or chat.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {chromium} from 'playwright'
import {createServer} from 'vite'

const latest=process.argv.includes('--studio75')
const dir=latest?'local-report/studio-66-75':'local-report/studio-57-65'
mkdirSync(dir,{recursive:true})
const read=file=>JSON.parse(readFileSync(file,'utf8'))
function load(name,tag){
  assert(/^[a-z0-9-]{1,20}$/.test(tag))
  const file='local-report/quality/cloud-'+name+'-'+tag
  const report=read(file+'.json')
  assert(report.ok&&report.removed&&report.trials.flat().every(r=>r.pass))
  return read(file+'-game.json')
}
const server=await createServer({configFile:false,envDir:false,cacheDir:'.tmp/studio-samples',optimizeDeps:{noDiscovery:true},logLevel:'error',server:{middlewareMode:true,hmr:false,watch:null}})
let browser
try{
  const {standalone}=await server.ssrLoadModule('/src/pocket/export.ts')
  const {creativeWorld}=await server.ssrLoadModule('/src/creative/project.ts')
  const {expeditionDrive}=await server.ssrLoadModule('/src/creative/free/expeditionDrive.ts')
  const {artStyles,setDirection}=await server.ssrLoadModule('/src/graphicsDirector.ts')
  const {recoverCamera}=await server.ssrLoadModule('/server/creativeOpening.ts')
  const {tideFoundry}=await server.ssrLoadModule('/src/creative/free/tideFoundry.ts')
  const [orbitTag=latest?'motion75':'studio58',smithTag=latest?'stage66':'studio58']=process.argv.slice(2).filter(v=>v!=='--studio75')
  const zip=readFileSync('dist-staging/pocket-runtime.zip')
  browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
  for(const [slug,project,keys,score] of [
    ...(latest?[['tide-foundry',tideFoundry,Array(3).fill(['Space','Space','KeyE','KeyQ']).flat(),300]]:[]),
    ['duskline',expeditionDrive],
    ['duskline-neon',setDirection(expeditionDrive,artStyles[0])],
    // Proofread menu copy is separate from the unmodified model reports.
    ['orbit',{...load('orbit',orbitTag),title:'Sol și Luna',
      objective:'Ai două deplasări cu săgețile. Ia o mostră pe Luna cu Spațiu și livreaz-o pe Sol cu E pentru 150 de puncte.'},['ArrowRight','Space','ArrowLeft','KeyE'],150],
    ['smith',{...load('smith',smithTag),
      objective:'Spațiu ia un cristal. E transformă două cristale în cheie. Deschide poarta cu Q când ai cheia și un cristal. Câștigi 120 de puncte.'},['Space','Space','KeyE','Space','KeyQ'],120]
  ]){
    if(latest&&slug==='orbit'){
      const draw=project.scripts.find(s=>s.id==='draw')
      draw.source=recoverCamera(draw.source)
    }
    // Improve legibility in the local gallery only. Keep the provider artifact unchanged.
    if(latest&&slug==='smith'){
      const draw=project.scripts.find(s=>s.id==='draw')
      draw.source=draw.source.replace("time-s.sparkAge,'#ff765c',12,10","time-s.sparkAge,'#ffda63',88,10")
    }
    const release={gameId:'local-sample',number:1,compatibility:'local',engine:2,schema:1}
    const html=await standalone({slug,title:project.title,config:creativeWorld(project),release},async path=>{
      assert.equal(path,'/pocket-runtime.zip')
      return new Response(zip)
    })
    const file=resolve(dir,slug+'.html')
    writeFileSync(file,html)
    const page=await browser.newPage({viewport:{width:1200,height:820},offline:true})
    let errors=0
    page.on('pageerror',()=>errors++)
    page.setDefaultTimeout(13000)
    await page.goto(pathToFileURL(file).href)
    await page.getByRole('button',{name:'Play game'}).click()
    const step=async n=>page.waitForFunction(t=>Number(document.querySelector('[data-testid=free-play]')?.dataset.tick)>=t,n)
    await step(5)
    await page.getByTestId('free-play').screenshot({path:dir+'/'+slug+'.png'})
    if(latest&&slug==='smith'){
      const sim=(await server.ssrLoadModule('/src/creative/free/game.ts')).createFree(project)
      const {inputs}=await server.ssrLoadModule('/src/creative/interactions.ts')
      const particles=()=>sim.frame().commands.filter(c=>c.op==='circle'&&Number(c.args[2])<=4&&Math.abs(Number(c.args[0])-330)<=90&&Math.abs(Number(c.args[1])-250)<=120).length===10
      for(const [actions,sparks] of [['b',false],['wait;a;a',false],['b',true],['wait 32',false]]){
        for(const {duration,bits} of inputs(actions))for(let j=0;j<duration;j++)sim.step(bits)
        assert.equal(particles(),sparks)
      }
      console.log('Verified timed forge sparks on successful crafting only')
    }
    if(keys){
      for(const key of keys){
        await page.keyboard.press(key,{delay:140})
        if(latest&&slug==='smith'&&key==='KeyE'){
          await page.waitForTimeout(155)
          await page.getByTestId('free-play').screenshot({path:dir+'/forge-sparks.png'})
        }
        await page.waitForTimeout(130)
      }
      await page.locator('.creative-overlay').filter({hasText:String(score)}).waitFor()
      assert.equal(Number(await page.getByTestId('free-score').innerText()),score)
    }
    await page.getByRole('button',{name:'Back to menu'}).click()
    await page.getByRole('heading',{name:project.title}).waitFor()
    assert.equal(errors,0)
    await page.close()
    console.log(slug,'offline',score??'started')
  }
}finally{await browser?.close();await server.close()}
