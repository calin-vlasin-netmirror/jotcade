import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'

// These checks use the same interpreter as play sessions and server replays.
// GPU submission and canvas presentation are outside this benchmark.
const source=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export {createFree,packFree} from './src/creative/free/game'
  export {relay} from './src/creative/free/relay'
  export {tide} from './src/creative/free/tide'
  export {encode} from './src/creative/tape'
`},bundle:true,format:'esm',write:false}).outputFiles[0].contents
const {createFree,packFree,relay,tide,encode}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
const rows=Array.from({length:32},(_,i)=>i%4===2?'.....#.....#......#.....#.......':'.'.repeat(32))
const stress={...relay,title:'Streaming and navigation',format:'3d',scripts:[
  {id:'init',source:`s.field=navField(${JSON.stringify(rows)},31,31);s.agents=[];s.z=0;
    for(let k=0;k<128;k++)s.agents.push({x:k%32,y:floor(k/32)*4})`},
  {id:'update',source:`if(i.up)s.z+=2;for(let agent of s.agents)follow(agent);score(s.z)`},
  {id:'draw',source:`sky('#102a4c','#aecdeb');camera(0,24,s.z+32,0,0,s.z);
    for(let tile of nearbyChunks(0,s.z,8,4))box(tile.x,terrainHeight(tile.x,tile.z,71),tile.z,8,1,8,'#233c79');
    for(let agent of s.agents)sphere(agent.x-16,3,s.z+agent.y-16,.3,'#e4da57');
    burst3D(0,5,s.z,time%1,'#ee9046',3,24)`},
  {id:'navigation',source:`function follow(agent){
    let next=followField(s.field,agent.x,agent.y);
    if(next.found){agent.x=next.x;agent.y=next.y}
    if(agent.x===31&&agent.y===31){agent.x=0;agent.y=0}
  }`},
]}
const basin={...relay,title:'Full dynamic pool and sector store',scripts:[
  {id:'init',source:`enterScene('basin',1)
    for(let j=0;j<256;j++)chunkState(j,0).count=j
    s.fleet=[]
    for(let j=0;j<24;j++){
      const b=rigidBody(325+25*(j%8),100+floor(j/8)*39,33,32,2)
      b.angle=.05*j
      s.fleet.push(b)
    }`},
  {id:'update',source:`stepBodies(s.fleet,400,280,i.up?sin(time)*20:0,2)
    score(chunkState(tick%256,0).count)`},
  {id:'draw',source:`clear('#124789')
    for(let b of s.fleet)sprite('rock',b.x,b.y,32,'#b8e2ff',b.angle)`},
]}
for(const [project,ticks] of [[relay,600],[stress,600],[tide,600],[basin,600]]){
  const sim=createFree(project),timings=[]
  let tape='',maxWork=0,maxDraw=0
  for(let k=0;k<ticks;k++){
    const input=packFree(project===relay?0:4)
    const start=performance.now()
    maxWork=Math.max(maxWork,sim.step(input))
    maxDraw=Math.max(maxDraw,sim.frame().commands.length)
    timings.push(performance.now()-start)
    tape+=encode(input)
  }
  assert.deepEqual(sim.snapshot(),createFree(project,tape).snapshot())
  const p95=timings.sort((a,b)=>a-b)[Math.floor(timings.length*.95)]
  assert.ok(p95<1000/30)
  assert.ok(maxWork<=40000&&maxDraw<=600)
  console.log(project.title,{ticks,p95ms:+p95.toFixed(3),maxWork,maxDraw,replay:'identical'})
}
