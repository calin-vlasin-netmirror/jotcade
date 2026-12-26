// Offline, reproducible stress check with no OpenAI or Cloudflare calls.
import {buildSync} from 'esbuild'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
const build=buildSync({entryPoints:['src/game3d/maze.ts'],bundle:true,format:'esm',write:false})
const {createMaze,solveMaze,stepMaze,MAZE_LIMIT}=await import('data:text/javascript;base64,'+Buffer.from(build.outputFiles[0].contents).toString('base64'))
const batch=Number(process.argv[2]??10)
let completed=0,total=0,ticks=0,maxTicks=0,maxMs=0,detected=0,searches=0
const failures=[]
function run(options,seed){
  const tape=solveMaze(options,seed)
  const state=createMaze(options,seed)
  let seen=false,searched=false
  const start=performance.now()
  for(const move of tape){
    stepMaze(state,move)
    if(!seen)seen=state.enemies.some(e=>e.mode==='chase')
    if(!searched)searched=state.enemies.some(e=>e.mode==='search')
  }
  const ms=performance.now()-start
  if(state.status==='won')completed++
  else if(failures.length<6)failures.push({options,seed,status:state.status,tick:state.tick})
  total++
  detected+=Number(seen)
  searches+=Number(searched)
  ticks+=state.tick
  maxMs=Math.max(maxMs,ms)
  maxTicks=Math.max(maxTicks,state.tick)
  assert(state.tick<=MAZE_LIMIT && state.tick===tape.length)
  return {tick:state.tick,seen,searched,status:state.status}
}
console.log('Iron Bunker Maze',run({size:17,keys:3,enemies:4,ammo:48,behavior:'patrol'},2317))
for(let size=11;size<=25;size+=2)for(let keys=1;keys<=3;keys++)for(let i=0;i<batch;i++){
  run({size,keys,enemies:8,ammo:12,behavior:'patrol'},1+(i*7907)%99999)
}
console.log({completed,total,ticks,maxTicks,detected,searches,maxMs})
if(failures.length){console.error(JSON.stringify(failures));process.exitCode=1}
