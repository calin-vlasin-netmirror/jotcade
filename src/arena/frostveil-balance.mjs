import assert from 'node:assert/strict'
import {build} from 'esbuild'

// Local, deterministic all-bot runs. Vary the draft and rotate the chosen
// hero through all ten slots. A timeout is reported separately from a siege.
const runs=Number(process.argv[2]??20)
assert.ok(Number.isInteger(runs)&&runs>0&&runs<=1000)
const bundle=await build({
  stdin:{contents:"export * from './src/arena/frostveil/spec.ts';export * from './src/arena/simulation.ts';export {HZ} from './src/arena/types.ts'",resolveDir:process.cwd()},
  bundle:true,format:'esm',platform:'node',write:false,
})
const {draftFrost,stepArena,frostSpec,HZ}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'))
const calls=new Set(),wins=[0,0],samples=[]
let ticks=0,timeout=0,kills=0
for(let i=0;i<runs;i++){
  const id=frostSpec.heroes[i%frostSpec.heroes.length]
  const state=draftFrost(id,i%3,i+1)
  state.units[0].bot=true
  while(state.winner===null){
    const start=performance.now()
    stepArena(state)
    samples.push(performance.now()-start)
    if(state.tick%HZ===0)for(const side of Object.values(state.advanced.tactics)){
      for(const order of Object.values(side.orders))calls.add(order.kind)
    }
  }
  assert.ok(state.units.every(u=>Number.isFinite(u.x)&&Number.isFinite(u.y)&&Number.isFinite(u.hp)&&u.items.length<=6))
  if(!state.units.some(t=>t.kind==='core'&&t.hp===0))timeout++
  ticks+=state.tick
  kills+=state.kills[0]+state.kills[1]
  wins[state.winner]++
}
samples.sort((a,b)=>a-b)
const p99Ms=samples[Math.floor(samples.length*.99)]
console.log({runs,wins,timeout,meanSeconds:Math.round(ticks/runs/HZ),killsPerGame:kills/runs,ticks,
  p99Ms:Number(p99Ms.toFixed(3)),orders:[...calls].sort()})
assert.ok(p99Ms<1000/HZ,'p99 must fit inside the simulation timestep')
