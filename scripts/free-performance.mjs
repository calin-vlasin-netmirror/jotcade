// Reproducible simulation benchmark. Rendering costs depend on the GPU.
import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'

const module=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export {orbit,rally} from './src/creative/free/examples'
  export {createFree,packFree} from './src/creative/free/game'
  export {encode} from './src/creative/tape'
`},bundle:true,write:false,format:'esm'})
const {orbit,rally,createFree,packFree,encode}=await import('data:text/javascript;base64,'+Buffer.from(module.outputFiles[0].contents).toString('base64'))
for(const game of [orbit,rally]){
  const g=createFree(game)
  const times=[]
  let calls=0
  const input=packFree(game.format==='2d'?0:4)
  for(let k=0;k<600;k++){
    const t0=performance.now()
    g.step(input)
    const frame=g.frame()
    times.push(performance.now()-t0)
    calls=Math.max(calls,frame.commands.length)
    assert.equal(frame.tick,k+1)
  }
  times.sort((a,b)=>a-b)
  const p95=times[Math.floor(times.length*.95)]
  assert(p95<1000/30,'Simulation should fit its fixed tick')
  const tape=encode(input).repeat(600)
  const start=performance.now()
  const replay=createFree(game,tape)
  const ms=performance.now()-start
  assert.deepEqual(replay.snapshot(),g.snapshot())
  assert.deepEqual(replay.frame(),g.frame())
  console.log(game.title,'600 ticks','p95 simulation + draw commands',p95.toFixed(2),'ms, max',calls,'commands, replay',ms.toFixed(1),'ms')
}
