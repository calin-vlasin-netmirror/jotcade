/**
 * Run from the project root with node scripts/check-frostveil-end.mjs.
 * Bundle the actual game in memory. Playwright fulfills every request locally.
 * Supply a repeatable solo seed and stop at chosen fixed-step boundaries, but
 * never replace combat, decide the winner, or assign a fabricated result.
 */
import assert from 'node:assert/strict'
import {extname,basename,resolve} from 'node:path'
import {mkdirSync} from 'node:fs'
import {build} from 'esbuild'
import {chromium} from 'playwright'

const root=process.cwd()
// The original crossing fixture predates weather, bridges and Crownmaw.
// Both fixtures play a full victory and deterministic replay via the real HUD.
const legacy=process.argv.includes('--legacy')
const draftSeed=legacy?10:6
const gameDir=resolve(root,'src/arena/frostveil')
const output=resolve(root,'.tmp/frostveil-qa')
const tree={x:180,y:659}
const harness=`
import {createRoot} from 'react-dom/client'
import Frostveil from './Frostveil'
import {frostSpec} from './spec'
import {Round} from './round'
import {lineClear} from '../world'
import {drawVision} from './vision'
import {elevation} from './climate'

const qa=window.frostEnd={generation:0,goal:2,game:null}
const advance=Round.prototype.advance
Round.prototype.advance=function(){
  if(this!==qa.game){qa.game=this;qa.goal=2;qa.generation++}
  const end=Math.min(qa.goal,this.state.spec.minutes*600)
  while(this.state.tick<end&&!this.paused)advance.call(this)
}
qa.cover=tree=>{
  const state=qa.game.state,from={x:tree.x-55,y:tree.y},to={x:tree.x+55,y:tree.y}
  const canvas=document.createElement('canvas')
  canvas.width=240;canvas.height=120
  const ctx=canvas.getContext('2d')
  // One observer, so other allies cannot independently clear the same fog.
  const observer={...qa.game.me,...from,hp:1}
  drawVision(ctx,{...state,units:[observer]},p=>[(p.x-tree.x+120)*5,(p.y-tree.y)*4+300],5,.8)
  return {clear:lineClear(state,from,to),shade:ctx.getImageData(175,60,1,1).data[3],
    standing:state.terrain.some(t=>t.kind==='tree'&&t.x===tree.x&&t.y===tree.y)}
}
qa.treePosition=p=>{
  const {width,height}=document.querySelector('[aria-label="Battlefield"]').getBoundingClientRect()
  const {center,zoom}=qa.game, pitch=490/620
  const scale=width/(Math.min(660,Math.max(255,width/height*292))*zoom)
  return {
    x:width/2+(p.x-center.x)*scale,
    y:height/2+(p.y-center.y-pitch*(16+elevation(p.x,p.y)))*scale/Math.hypot(1,pitch)
  }
}
const config=structuredClone(frostSpec)
if(${legacy})delete config.art
createRoot(document.querySelector('main')).render(<Frostveil spec={config}/>)
`

const bundle=await build({
  stdin:{resolveDir:gameDir,loader:'tsx',contents:harness},
  bundle:true,write:false,jsx:'automatic',platform:'browser',format:'iife',target:'es2022',
  outdir:output,entryNames:'match',minify:true,define:{'process.env.NODE_ENV':'"production"','import.meta.env.MODE':'"test"'},
  loader:{'.wav':'file','.png':'file','.woff2':'file'},
  plugins:[{name:'repeatable-draft',setup(api){
    // Only override the seed passed to the initial round. The replay gets
    // its own seed, map, trades and commands through the normal tape path.
    api.onResolve({filter:/^\.\/round$/},args=>{
      if(basename(args.importer)==='Frostveil.tsx')return {path:'draft',namespace:'fixture'}
    })
    api.onLoad({filter:/.*/,namespace:'fixture'},()=>({resolveDir:gameDir,contents:`
      import {Round as LiveRound} from './round'
      export * from './round'
      export class Round extends LiveRound {
        constructor(id,lane,seed,spec){super(id,lane,${draftSeed},spec)}
      }`}))
  }}],
})
const files=new Map(bundle.outputFiles.map(file=>['/'+basename(file.path),file.contents]))
const types={'.css':'text/css','.js':'text/javascript','.png':'image/png','.woff2':'font/woff2','.wav':'audio/wav'}
const origin='http://127.0.0.1:38521'
const errors=[]
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage({viewport:{width:1200,height:780},serviceWorkers:'block'})
  page.setDefaultTimeout(30000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.route('**/*',route=>{
    const url=new URL(route.request().url()),path=url.pathname
    if(url.origin===origin){
      if(path==='/')return route.fulfill({contentType:'text/html',body:
        '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="match.css">'+
        '<style>body{margin:0}</style><main></main><script src="match.js"></script>'})
      if(files.has(path))return route.fulfill({contentType:types[extname(path)],body:Buffer.from(files.get(path))})
    }
    errors.push('Unexpected test request '+path)
    return route.abort()
  })
  await page.addInitScript(()=>{
    localStorage.setItem('jotcade.frostveil.quality','Low')
    // Observe the selected section of the original announcer recording.
    const start=AudioBufferSourceNode.prototype.start
    window.heraldOffsets=[]
    AudioBufferSourceNode.prototype.start=function(...args){
      if(args.length===3&&this.buffer?.duration>=args[1]+args[2])window.heraldOffsets.push(args[1])
      return start.apply(this,args)
    }
  })
  await page.goto(origin)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const tick=async goal=>{
    await page.evaluate(t=>{window.frostEnd.goal=t},goal)
    await page.waitForFunction(t=>Number(document.querySelector('.fv-match')?.dataset.tick)===t,goal)
  }
  const round=n=>page.waitForFunction(id=>window.frostEnd.generation===id&&
    Number(document.querySelector('.fv-match')?.dataset.tick)===2,n)
  const cover=()=>page.evaluate(p=>window.frostEnd.cover(p),tree)
  const solid={clear:false,shade:255,standing:true},gap={clear:true,shade:0,standing:false}
  const end=async()=>{
    await page.evaluate(()=>{window.frostEnd.goal=Infinity})
    await page.waitForFunction(()=>window.frostEnd.game.paused&&window.frostEnd.game.state.winner!==null)
  }
  const shot=async name=>{
    mkdirSync(output,{recursive:true})
    await page.screenshot({path:resolve(output,name+'.jpg'),quality:90})
  }
  await page.getByRole('button',{name:/^easy$/i}).click()
  await click('Enter battle')
  await round(1)
  assert.deepEqual(await cover(),solid)
  const map=page.getByLabel('Minimap'),field=page.getByLabel('Battlefield')
  const box=await map.boundingBox()
  await map.click({button:'right',position:{x:box.width*tree.x/1000,y:box.height*tree.y/1000}})
  await page.waitForFunction(()=>!window.frostEnd.game.follow)
  const position=await page.evaluate(p=>window.frostEnd.treePosition(p),tree)
  await field.hover({position})
  await page.waitForFunction(()=>document.querySelector('[aria-label="Battlefield"]').style.cursor==='pointer')
  await field.click({position})
  await tick(46)
  assert.equal(await page.evaluate(()=>window.frostEnd.game.me.windup?.chop),true)
  assert.deepEqual(await cover(),solid)
  await shot('chopping')
  await tick(60)
  assert.deepEqual(await cover(),gap)
  await page.keyboard.press('a')
  assert.equal(await page.evaluate(()=>window.frostEnd.game.pushing),true)
  await end()
  const result=await page.evaluate(()=>{
    const {state:s,tape}=window.frostEnd.game
    return {tick:s.tick,winner:s.winner,kills:s.kills,core:s.units.find(u=>u.kind==='core'&&u.team===1).hp,
      commands:tape.inputs.size,chop:tape.inputs.get(2)?.chop,bossDefeats:s.units.find(u=>u.boss)?.deaths}
  })
  assert.deepEqual(result.chop,tree)
  assert.ok(result.commands>1&&result.tick>60&&result.tick<6000)
  assert.equal(result.winner,0)
  assert.equal(result.core,0)
  if(legacy)assert.equal(result.tick,4679)
  else assert.ok(result.bossDefeats>0)
  await page.getByRole('heading',{name:'Victory'}).waitFor()
  await page.getByText(/Core shattered/).waitFor()
  await page.waitForFunction(()=>window.heraldOffsets.includes(14.2))
  assert.equal(await page.locator('.fv-scoregrid .fv-stats:not(.header)').count(),10)
  await page.locator('.fv-triumph').waitFor()
  assert.ok(await page.locator('.fv-triumph i').count()>0)
  await shot('victory')
  await click('Watch replay')
  await round(2)
  assert.deepEqual(await cover(),solid)
  await click('1×');await click('2×')
  assert.equal(await page.evaluate(()=>window.frostEnd.game.speed),4)
  await page.keyboard.press('i')
  assert.equal(await page.locator('.fv-stock').count(),0)
  await tick(60)
  assert.deepEqual(await cover(),gap)
  await shot('replay-cover')
  await click('Restart replay')
  await round(3)
  assert.deepEqual(await cover(),solid)
  await end()
  await page.getByText(/Replay ended/).waitFor()
  assert.equal(await page.evaluate(()=>{
    const g=window.frostEnd.game
    return g.ended&&JSON.stringify(g.state)===JSON.stringify(g.source.state)
  }),true,'The replay must reproduce the complete original match')
  await click('Results')
  await page.getByRole('heading',{name:'Victory'}).waitFor()
  await click('Choose hero')
  await page.getByRole('heading',{name:'Choose your hero'}).waitFor()
  assert.deepEqual(errors,[])
  console.log('Frostveil cover, chop, victory and deterministic replay passed.',result)
}catch(error){
  if(errors.length)console.error(errors)
  throw error
}finally{await browser.close()}
