// Validate a downloaded Solar Harbor project in the real interpreter without
// a network, a user session, or any provider calls.
import {readFileSync} from 'node:fs'
import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'
const project=JSON.parse(readFileSync(process.argv[2]??'.tmp/free-live-solar-harbor.json','utf8'))
const b=buildSync({bundle:true,format:'esm',write:false,stdin:{resolveDir:process.cwd(),contents:[
  "export {createFree,packFree} from './src/creative/free/game'",
  "export {probeCreative} from './server/creativeProbe'",
].join('\n')}})
const {probeCreative,createFree,packFree}=await import('data:text/javascript;base64,'+Buffer.from(b.outputFiles[0].contents).toString('base64'))
const issues=probeCreative(project,'Camera urmărește nava din spate. Fără obstacole pe centru.').issues
console.log('Camera and sightline checks',issues)
const trials=[]
for(const [name,mask] of [['keyboard',4],['touch',128],['idle',0],['left',5],['right',6]]){
  const sim=createFree(project)
  const awards=[],levels=[],cameras=[]
  let ship
  for(let tick=0;tick<=330&&sim.state.status==='running';tick++){
    const score=sim.state.score
    sim.step(packFree(mask))
    if(sim.state.score!==score)awards.push(sim.state.score)
    if(sim.state.track?.intensity!==levels.at(-1))levels.push(sim.state.track?.intensity)
    if(tick%15===0){
      const f=sim.frame()
      const cam=f.commands.find(c=>c.op==='camera')
      if(cam)cameras.push(cam.args.slice(0,3))
      if(tick===90)ship=f.commands.find(c=>c.op==='model'&&c.args[0]==='ship')?.args.slice(1,4)
    }
  }
  const trial={name,status:sim.state.status,ticks:sim.state.tick,awards,levels:levels.length,ship,
    movingCamera:new Set(cameras.map(x=>JSON.stringify(x))).size>1}
  console.log(JSON.stringify(trial))
  trials.push(trial)
}
assert.deepEqual(issues,[])
for(const row of trials.slice(0,2)){
  assert.equal(row.status,'won')
  assert.deepEqual(row.awards,[100,200,300])
  assert(row.levels>=3)
  assert(row.movingCamera)
}
if(trials[3].ship&&trials[4].ship)assert(trials[3].ship[0]<trials[4].ship[0])
