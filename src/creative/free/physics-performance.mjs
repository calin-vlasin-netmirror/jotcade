import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'

// Execute the same project validator, parser, fixed-step simulation, draw
// command builder and replay path as the game. Timings exclude GPU work.
const bundle=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export {createFree,packFree} from './src/creative/free/game'
  export {physicsDemo} from './src/creative/free/physicsDemo'
  export {encode} from './src/creative/tape'
  export {checkProject} from './src/creative/project'
`},bundle:true,write:false,format:'esm'}).outputFiles[0].contents
const {createFree,packFree,physicsDemo,encode,checkProject}=await import('data:text/javascript;base64,'+Buffer.from(bundle).toString('base64'))
const garden={...physicsDemo,title:'24 bodies on the court',scripts:[
  {id:'init',source:`s.b=[boxBody3D(0,-.5,0,14,1,14,0)]
    for(let j=-1;j<=1;j+=2){
      s.b.push(boxBody3D(j*6.5,1,0,1,2,14,0))
      s.b.push(boxBody3D(0,1,j*6.5,14,2,1,0))
    }
    for(let j=0;j<19;j++){
      const x=(j%5-2)*1.7, z=(floor(j/5)-1.5)*2
      const b=j%2?sphereBody3D(x,1+j*.22,z,.36,.7):boxBody3D(x,1+j*.22,z,.8,.64,.77,1)
      b.bounce=.38;b.vz=sin(j)*2.4;b.vx=cos(j)*2.4;b.wx=.3;b.wz=-.5
      s.b.push(b)
    }`},
  {id:'update',source:`if(i.a&&tick%8===0)impulse3D(s.b[5+floor(tick/8)%19],sin(tick)*3,4,cos(tick)*3)
    const hits=stepBodies3D(s.b,-11)
    const r=raycast3D(s.b,0,10,0,0,-1,0,20)
    if(r.hit)score(hits)`},
  {id:'draw',source:`camera(0,9,16,0,1,0)
    for(let b of s.b)drawBody3D(b,b.contacts?'#ccffee':'#4466cc')`},
]}
const swings={...physicsDemo,title:'16 distance joints over water',scripts:[
  {id:'init',source:`s.b=[];s.links=[]
    for(let n=0;n<8;n++){
      const x=1.6*n-5.6
      s.b.push(boxBody3D(x,3,0,.3,.3,.3,0))
      s.b.push(sphereBody3D(x,1,0,.3,1))
      const b=boxBody3D(x,-1,0,.65,.6,.65,1)
      b.vz=4;b.wy=1
      s.b.push(b)
      s.links.push(distanceLink3D(3*n,3*n+1,2))
      s.links.push(distanceLink3D(3*n+1,3*n+2,2,.8))
    }`},
  {id:'update',source:`if(i.a)score(tick)
    stepBodies3D(s.b,-9.81,s.links,-1,0,2*cos(time))`},
  {id:'draw',source:`camera(0,4,15,0,1,0)
    for(let b of s.b)drawBody3D(b,'#bafcff')`},
]}
function measure(p,count,controls){
  assert.deepEqual(checkProject(p),[])
  const sim=createFree(p),steps=[],frames=[]
  let tape='',maxWork=0,maxDraw=0,work=0,mid
  for(let n=0;n<count;n++){
    const input=controls(n)
    assert.equal(sim.state.status,'running')
    const start=performance.now(),cost=sim.step(input),split=performance.now()
    const frame=sim.frame()
    steps.push(split-start)
    frames.push(performance.now()-start)
    work+=cost
    maxWork=Math.max(maxWork,cost)
    maxDraw=Math.max(maxDraw,frame.commands.length)
    tape+=encode(input)
    if(n+1===Math.floor(count/2))mid=JSON.parse(JSON.stringify(sim.snapshot()))
  }
  const final=sim.snapshot()
  const start=performance.now()
  assert.deepEqual(createFree(p,tape).snapshot(),final)
  const replayMs=performance.now()-start
  assert.deepEqual(createFree(p,tape,mid).snapshot(),final)
  const p95=values=>+values.sort((a,b)=>a-b)[Math.floor(.95*values.length)].toFixed(3)
  const stats={ticks:count,step95ms:p95(steps),frame95ms:p95(frames),maxWork,work,maxDraw,
    replayMs:+replayMs.toFixed(1),snapshotBytes:Buffer.byteLength(JSON.stringify(final)),status:sim.state.status}
  console.log(p.title,stats)
  assert.ok(stats.frame95ms<1000/30)
  assert.ok(maxWork<=40000&&maxDraw<=600&&work<=30000000)
  if(p===physicsDemo)assert.equal(sim.state.status,'won')
}
try{
  measure(physicsDemo,288,n=>{
    const x=[0,1.75,-1.75,0,-2.5,2.5][n/48]
    return x===undefined?packFree(0):packFree(128,480+40*x,265)
  })
  for(const p of [garden,swings])measure(p,600,()=>packFree(16))
}catch(e){
  console.error(e.message)
  process.exitCode=1
}
