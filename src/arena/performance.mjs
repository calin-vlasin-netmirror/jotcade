import {build} from 'esbuild'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'

// Offline simulation only, without browser rendering or worker networking.
// node src/arena/performance.mjs [--balance]
const bundle=await build({
  stdin:{contents:"export * from './src/arena/index.ts';export {spawnWave} from './src/arena/units.ts'",resolveDir:process.cwd()},
  bundle:true,format:'esm',platform:'node',write:false,
})
const {defaultArena,createArena,stepArena,spawnWave,viewArena,HZ}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
function latency(durations){
  const sorted=durations.sort((a,b)=>a-b)
  const read=p=>Number(sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))].toFixed(3))
  return {medianMs:read(.5),p95Ms:read(.95),p99Ms:read(.99)}
}
for(const stress of [false,true]){
  const timings=[],snapshots=[]
  let peak=0,ticks=0
  for(let seed=1;seed<=4;seed++){
    const spec=defaultArena()
    spec.difficulty='hard'
    if(stress)spec.rules={creeps:12}
    const s=createArena(spec,seed)
    if(stress)for(let w=0;w<3;w++)spawnWave(s)
    for(let i=0;i<600&&s.winner===null;i++){
      const start=performance.now()
      stepArena(s)
      const end=performance.now()
      if(i%2===0){
        viewArena(s,0);viewArena(s,1)
        snapshots.push(performance.now()-end)
      }
      timings.push(end-start)
      ticks++
      peak=Math.max(peak,s.units.length)
    }
    assert.ok(s.units.every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)&&Number.isFinite(u.hp)))
  }
  const simulation=latency(timings)
  console.log({scenario:stress?'stacked waves':'5v5',ticks,peak,simulation,bothFogViews:latency(snapshots)})
  if(stress)assert.ok(peak>=250)
  assert.ok(simulation.p99Ms<1000/HZ,'p99 must fit inside a simulation tick')
}
if(process.argv.includes('--balance'))await import('./paired-balance.mjs')
