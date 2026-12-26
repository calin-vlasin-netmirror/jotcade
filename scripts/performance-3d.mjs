import assert from 'node:assert/strict'
import { buildSync } from 'esbuild'

// CPU-only, repeatable playthrough. The controller and JSON measurements
// run outside the hot path so that neither inflates tick or replay latency.
const entry=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export { createWorld, tickWorld, frame, FRAME_RATE, MAX_WORLD_BYTES } from './src/game2d/rules'
  export { stageMoves } from './src/game2d/stage-playtest'
  export { encodeWorldInput, verifyWorld } from './src/game2d/resume'
  export { BUY } from './src/game2d/shop'
  export { ACCEPT } from './src/game2d/quests'
  export { moonlitAdventure } from './src/game3d/adventure'
  export { pack3DInput } from './src/game3d/physics'
`},format:'esm',bundle:true,write:false})
const {createWorld,tickWorld,frame,FRAME_RATE,MAX_WORLD_BYTES,stageMoves,encodeWorldInput,
  verifyWorld,BUY,ACCEPT,moonlitAdventure,pack3DInput}=
  await import('data:text/javascript;base64,'+Buffer.from(entry.outputFiles[0].contents).toString('base64'))

const spec=moonlitAdventure()
const bytes=value=>Buffer.byteLength(JSON.stringify(value))
assert.equal(spec.stages.length,15)
assert.equal(spec.stages.filter(s=>s.boss).length,3)
assert(bytes(spec)<=MAX_WORLD_BYTES)

// Exercise lateral motion and overlapping actions before the route benchmark.
const probe=createWorld(spec)
for(const raw of [0,2|16,2|8,2|8|64,0,4|32,4|16,0,0,0])tickWorld(probe,pack3DInput(raw))
assert(probe.objects.find(o=>o.id==='hero').z<0)
assert(probe.variables.firing>0 && probe.variables.dashWait>0 && probe.variables.air===0)

const run=createWorld(spec),commands=[]
let lastGate=0,peakObjects=0,peakFrameBytes=0,minZ=0,maxZ=0
for(const [index,stage] of spec.stages.entries()){
  assert.equal(run.stage,index+1)
  lastGate=run.tick
  // Buy one extra life from earned coins and finish the local quest on every map.
  const purchases=index===1?[BUY+1]:[]
  for(const move of [...purchases,ACCEPT,...stageMoves(stage,spec.scene3d)]){
    tickWorld(run,move)
    commands.push(move)
    const z=run.objects.find(o=>o.id==='hero').z
    minZ=Math.min(minZ,z)
    maxZ=Math.max(maxZ,z)
    peakObjects=Math.max(peakObjects,run.objects.length)
    peakFrameBytes=Math.max(peakFrameBytes,bytes(frame(run)))
    if(run.status!=='running' || run.stage!==index+1)break
  }
}
assert.equal(run.status,'won')
assert.equal(run.variables.journal,32767)
assert.equal(run.variables.lives,9)
assert(maxZ>minZ)
const tape=commands.map(encodeWorldInput).join('')
assert.equal(tape.length,run.tick)
const checkpoint=tick=>({schema:2,config:'bench-3d',tick,tape:tape.slice(0,tick)})
const full=checkpoint(run.tick),gate=checkpoint(lastGate)
const previous={checkpoint:gate,boundary:verifyWorld(spec,gate,gate.config)?.boundary}
assert.equal(previous.boundary?.tick,lastGate)
const replay=prior=>verifyWorld(spec,full,full.config,prior)
const entire=replay(),resumed=replay(previous)
assert.deepEqual(entire.result,{stage:15,stageCount:15,status:'won',tick:run.tick,score:run.score})
assert.deepEqual(resumed.result,entire.result)
assert.equal(resumed.replayedTicks,run.tick-lastGate)
assert(resumed.replayedTicks*10<run.tick)

const latency=[]
function play(sample){
  const world=createWorld(spec)
  for(const move of commands){
    const start=sample?performance.now():0
    tickWorld(world,move)
    frame(world)
    if(sample)latency.push(performance.now()-start)
  }
  assert.equal(world.status,'won')
  assert.equal(world.score,run.score)
}
function percentile(values,p){
  return Number(values.sort((a,b)=>a-b)[Math.floor(values.length*p)].toFixed(4))
}
function median(fn){
  fn()
  return percentile(Array.from({length:7},()=>{
    const start=performance.now()
    fn()
    return performance.now()-start
  }),.5)
}
play(true)
const playMedianMs=median(()=>play(false))
const metrics={
  scenario:'3d',route:spec.scene3d.route,seed:spec.scene3d.seed,stages:run.stage,
  ticks:run.tick,simulatedSeconds:Number((commands.filter(move=>move<BUY).length/FRAME_RATE).toFixed(2)),
  score:run.score,minZ,maxZ,peakObjects,peakFrameBytes,
  specBytes:bytes(spec),checkpointBytes:bytes(full),playMedianMs,
  ticksPerSecond:Math.round(commands.length*1000/playMedianMs),
  p95TickWithSnapshotMs:percentile(latency,.95),p99TickWithSnapshotMs:percentile(latency,.99),
  fullReplayMedianMs:median(()=>replay()),lastStageMedianMs:median(()=>replay(previous)),
  replayedTicks:resumed.replayedTicks,
}
console.log(JSON.stringify(metrics,null,2))
assert(metrics.p95TickWithSnapshotMs<2,'Simulation is using too much of the 33 ms tick interval.')
assert(metrics.fullReplayMedianMs<1000,'Campaign replay exceeded one second.')
