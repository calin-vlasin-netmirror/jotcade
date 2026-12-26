// Exercise an exported Studio draft with the real 3D simulation, without any online calls.
import {build} from 'esbuild'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
const offline=process.argv.includes('--offline')
const files=process.argv.slice(2).filter(arg=>arg!=='--offline')
assert(files.length,'Pass one or more .arena-modules.json paths')
const built=await build({stdin:{resolveDir:process.cwd(),contents:[
  "export {Round} from './src/arena/frostveil/round.ts'",
  "export {parseModules} from './src/arena/studio/modules.ts'",
  "export {HZ} from './src/arena/types.ts'",
].join('\n')},bundle:true,platform:'node',format:'esm',write:false})
const {Round,parseModules,HZ}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].contents).toString('base64'))
for(const file of files){
  const spec=parseModules(JSON.parse(readFileSync(file,'utf8')))
  assert(spec,'Invalid export in '+file)
  const game=new Round(spec.heroes[0],spec.lanes-1,701,spec)
  assert.equal(game.state.units.filter(u=>u.kind==='hero').length,2*spec.teamSize)
  assert.equal(game.state.paths.length,spec.lanes)
  game.pushLane()
  for(let i=0;game.state.winner===null&&i<=spec.minutes*60*HZ;i++){
    if(!game.pushing&&game.me.hp>0)game.pushLane()
    game.advance()
    assert(game.state.units.every(u=>[u.x,u.y,u.hp].every(Number.isFinite)))
  }
  assert.notEqual(game.state.winner,null)
  const replay=game.replay()
  for(let i=0;i<game.state.tick;i++)replay.advance()
  assert.equal(replay.ended,true)
  assert.deepEqual(replay.state,game.state)
  console.log(file,spec.teamSize+'v'+spec.teamSize,'ticks',game.state.tick,'winner',game.state.winner,'exact replay passed')
  if(offline){
    const {chromium}=await import('playwright')
    const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']})
    try{
      const page=await browser.newPage({viewport:{width:1366,height:768}})
      const errors=[]
      page.on('pageerror',e=>errors.push(e.message))
      await page.route(/^https?:/,route=>{errors.push('External request');return route.abort()})
      await page.goto(pathToFileURL(resolve(file.replace(/\.arena-modules\.json$/,'.html'))).href)
      assert.equal(await page.locator('.fv-grid button').count(),spec.heroes.length)
      await page.getByRole('button',{name:'Enter battle',exact:true}).click()
      await page.waitForFunction(()=>Number(document.querySelector('.fv-match')?.dataset.tick)>=15)
      assert.equal(await page.locator('.fv-team>span').count(),2*spec.teamSize)
      assert.deepEqual(errors,[])
      console.log(await page.title(),'offline launch passed')
    }finally{await browser.close()}
  }
}
