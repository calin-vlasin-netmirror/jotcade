import assert from 'node:assert/strict'
import {buildSync} from 'esbuild'
const bundled=buildSync({stdin:{resolveDir:process.cwd(),contents:[
  "export {createCreative} from './src/creative/physics'",
  "export {checkProject,fromBunker} from './src/creative/project'",
  "export {mazeAdventure} from './src/game3d/adventure'",
].join('\n')},bundle:true,write:false,format:'esm'})
const {createCreative,checkProject,fromBunker,mazeAdventure}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].contents).toString('base64'))
function measure(project){
  assert.deepEqual(checkProject(project),[])
  const timings=[]
  const sim=createCreative(project)
  for(let i=0;i<18000;i++){
    const start=performance.now()
    sim.step({turn:i%3?2:1,look:i%2?1:-1,forward:i%200<90?1:-1,fire:i%127===0,jump:i%121===0,use:i%100===1})
    timings.push(performance.now()-start)
  }
  const tape=sim.save()
  assert.equal(tape.length,72000)
  timings.sort((a,b)=>a-b)
  const start=performance.now()
  const restored=createCreative(project,tape)
  const elapsed=performance.now()-start
  assert.deepEqual(restored.state,sim.state)
  const p99=timings[Math.floor(timings.length*.99)]
  console.log(project.title,{p99StepMs:+p99.toFixed(3),replayMs:+elapsed.toFixed(1),ticks:sim.state.tick,bytes:tape.length})
  assert(p99<1000/30,'Simulation exceeded the 30 Hz frame budget')
  assert(elapsed<4000,'Ten-minute replay exceeded 4 s on this machine')
}
const project=fromBunker(mazeAdventure())
project.scripts.push({id:'bench',source:'on hurt -> heal 100'})
measure(project)
const scene=project.scenes[0]
scene.map=Array.from({length:64},(_,i)=>i===0||i===63?'#'.repeat(64):'#'+'.'.repeat(62)+'#')
const bot=scene.entities.find(e=>e.kind==='guard')
scene.entities=Array.from({length:100},(_,i)=>({...bot,id:'bot'+i,x:2.5+i%10*5,z:2.5+Math.floor(i/10)*5,speed:2}))
project.title='64x64 · 100 moving guards'
project.scripts[0].source='on kill if kills >= 100 -> win'
measure(project)
