// One local regression from the original v6 export, without modifying it.
// node scripts/direction-offline.mjs <v6.jotcade.json> [correction prompt]
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {buildSync} from 'esbuild'

const [file,prompt='Ai inversat săgețile. Corectează-le.']=process.argv.slice(2)
assert(file&&process.argv.length<=4,'Usage: node scripts/direction-offline.mjs <v6.jotcade.json> [prompt]')
const input=readFileSync(file,'utf8')
const original=JSON.parse(input.replace(/^\uFEFF/,''))
const prior=original.config?.creative??original.creative??original
assert.equal(prior.format,'3d','Expected the 3D Creative project exported from v6')
const initial=JSON.stringify(prior)

// Bundle only local, checked-in sources. The game is data for the restricted
// interpreter and never forms part of this module. Fail on any network use.
let requests=0
globalThis.fetch=()=>{requests++;throw Error('Network disabled for the local direction test')}
const code=buildSync({stdin:{resolveDir:fileURLToPath(new URL('../',import.meta.url)),contents:[
  "export {directionEdit} from './server/staging/directionEdit'",
  "export {directionSamples} from './server/director/controlRegression'",
  "export {pursuitRoute} from './server/director/pursuitRoute'",
  "export {checkProject,creativeWorld} from './src/creative/project'",
  "export {createFree,packFree} from './src/creative/free/game'",
  "export {inputs,readState,runInteractions} from './src/creative/interactions'",
  "export {readComposition} from './server/creativeComposition'",
].join('\n')},bundle:true,write:false,platform:'node',format:'esm',target:'node22'}).outputFiles[0].contents
const {directionEdit,directionSamples,pursuitRoute,checkProject,creativeWorld,createFree,packFree,
  inputs,readState,runInteractions,readComposition}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))

assert.deepEqual(checkProject(prior),[])
const result=directionEdit(creativeWorld(prior),prompt,[])
assert(result,'This prompt did not yield a deterministic direction fix')
const edited=result.candidate.config.creative
assert.deepEqual(checkProject(edited),[])
assert.equal(result.file,'steer')
assert.equal(result.revisedTests,1)
assert.deepEqual(edited.scripts.filter((s,i)=>s.source!==prior.scripts[i].source).map(s=>s.id),['update','steer'])
const source=(p,id)=>p.scripts.find(s=>s.id===id)?.source
for(const id of ['init','draw','drive','burst','chase','hazard','finish']){
  assert(source(prior,id)&&source(edited,id)===source(prior,id),'Changed or missing module '+id)
}
assert.equal(source(edited,'update').slice(source(edited,'update').indexOf('\n')),
  source(prior,'update').slice(source(prior,'update').indexOf('\n')))
const oldTests=readComposition(prior).tests,tests=readComposition(edited).tests
assert.deepEqual(tests,oldTests.map(test=>test.actions==='left'&&test.field==='s.heroX'&&test.op==='lt'?
  {...test,op:'gt'}:test))
assert(runInteractions(edited,tests).every(t=>t.passed))
const before=directionSamples(prior),after=directionSamples(edited)
assert.deepEqual(before.map(s=>s.tick),[3,9])
assert.deepEqual(after.map(s=>s.tick),[3,9])
assert(before.every(s=>s.tracking&&s.left>0&&s.right<0))
assert(after.every(s=>s.tracking&&s.left<0&&s.right>0))

// Compare the original and corrected game on the same physical route.
// A mirrored pair of keys must have identical effects tick by tick. Idle,
// Space and the three pursuing coyotes are exercised without steering too.
function step(old,game,bits){
  const mirrored=(bits&~3)|((bits&1)<<1)|((bits&2)>>1)
  old.step(packFree(mirrored))
  game.step(packFree(bits))
  assert.deepEqual(game.snapshot().rows,old.snapshot().rows)
  assert.deepEqual(game.state,old.state)
}
function sample(space){
  const old=createFree(prior),game=createFree(edited)
  const gap=()=>readState(game.snapshot(),'s.heroZ')-readState(game.snapshot(),'s.coyotes[0].z')
  const start=gap()
  for(let tick=1;tick<=9;tick++)step(old,game,tick===1&&space?16:0)
  const frame=game.snapshot()
  assert.equal(readState(frame,'s.coyotes.length'),3)
  return {speed:readState(frame,'s.speed'),gapChange:gap()-start}
}
const idle=sample(false),boost=sample(true)
assert(boost.speed>idle.speed&&boost.gapChange>0&&idle.gapChange<0,'Boost or pursuit behavior changed')
const route=pursuitRoute(edited)
assert(route,'No winning route found')
function replay(mask){
  const old=createFree(prior),game=createFree(edited)
  for(const move of inputs(route)){
    for(let i=0;i<move.duration&&game.state.status==='running';i++)step(old,game,move.bits&mask)
  }
  return game.state
}
const win=replay(255),noSpace=replay(255&~16),noArrows=replay(255&~3),noInput=replay(0)
assert.equal(win.status,'won')
assert.equal(win.score,240)
for(const state of [noSpace,noArrows,noInput])assert.equal(state.status,'lost')
assert.equal(requests,0)
assert.equal(JSON.stringify(prior),initial)
assert(readFileSync(file,'utf8')===input,'Original file changed')
console.log(JSON.stringify({prompt,requests,before,after,revisedTests:result.revisedTests,
  idle,boost,route,win,noSpace,noArrows,noInput},null,2))
