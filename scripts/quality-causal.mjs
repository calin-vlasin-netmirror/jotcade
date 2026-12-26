// node scripts/quality-causal.mjs
// Deterministic replay pairs. Only VM behavior is measured. No provider,
// renderer, network, account, real-money calls or creator projects.
import {buildSync} from 'esbuild'
import {writeFileSync,mkdirSync} from 'node:fs'
import {strict as assert} from 'node:assert'
process.on('uncaughtException',error=>{console.error(error.message);process.exitCode=1})
const source=buildSync({stdin:{resolveDir:process.cwd(),contents:
  "export {checkProofs} from './server/director/proofs';export {createFree} from './src/creative/free/game'"},
  bundle:true,platform:'node',format:'esm',write:false}).outputFiles[0].contents
const {checkProofs,createFree}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))
const keys=['up','down','left','right','a','b','c','tap']
const effects=['change','score','stage','won','lost','score','change','score']
const samples=[],errors=[]
let simulations=0,ticks=0,accepted=0,rejected=0,sandboxes=0
const count=1024
for(let seed=0;seed<count;seed++){
  const format=seed<512?'2d':'3d'
  const effectIndex=seed>>3&7,effect=effects[effectIndex],control=keys[seed%8]
  const other=control==='a'?'b':'a'
  const start=2+seed%20,points=43+(seed*17)%107
  const stages=2+seed%6
  const actions=other+' '+(start-1)+';'+(control==='tap'?'tap 420 240':control)+';wait 10'
  const trigger='i.'+control
  const minimum=effect==='stage'?stages:effect==='score'?points:0
  const proof={label:'Replay '+seed,control,effect,minimum}
  const design={steps:[{proofs:[proof]}]}
  for(const correct of [true,false]){
    const when='tick==='+start
    const condition=correct||effectIndex===5?when+'&&'+trigger:when
    // Missing causality can look convincing in an ordinary replay. The clock
    // ticks, unrelated controls work and the same outcome is still reached.
    const effectCode={
      won:'win()',lost:'lose()',change:'s.x+=5',
      stage:'s.ready=true',
      score:'score('+(effectIndex===5&&!correct?points-1:points)+')'
    }[effect]
    const game={version:1,format,title:'Proof '+seed,objective:'Directional replay',memory:'',scenes:[],scripts:[
      {id:'init',source:'s.x=0;s.y=0;s.ready=false;'},
      {id:'update',source:[
        's.timer=tick;s.jitter=rand();',
        effect==='change'||effect==='stage'?"emitEvent('sandbox',s.x);":'',
        'if(i.'+other+')s.y++;',
        'if('+condition+'){'+effectCode+';}',
        effect==='stage'?'if(s.ready&&stage()<'+stages+')stage(stage()+1);':'',
        effectIndex===7&&!correct?'score('+points+'+floor(20*rand()));':'',
      ].join('\n')},
      {id:'draw',source:format==='2d'?"circle(360+s.x,230+s.y,24,'cyan')":
        "sky('#273b5e','#8bcaee');camera(0,5,9,0,0,0);box(s.x,0,s.y,1,1,1,'cyan')"},
    ]}
    if(!seed){
      const sim=createFree(game)
      sim.step()
      assert(sim.frame().commands.length>0)
    }
    const report={ticks:0,runs:0,status:'passed',checks:[],won:false}
    const begin=performance.now()
    const {witnesses,failures}=checkProofs(game,design,0,report,[],[actions])
    samples.push(performance.now()-begin)
    if(failures.some(f=>f.includes('simulation failed')))throw Error('Fixture execution error '+seed)
    if(correct&&witnesses.length===1&&!failures.length)accepted++
    else if(!correct&&!witnesses.length&&failures.length)rejected++
    else errors.push({seed,format,effect,control,correct,failures})
    if(correct&&!['won','lost'].includes(effect)&&!report.won)sandboxes++
    simulations+=report.runs;ticks+=report.ticks
  }
}
samples.sort((a,b)=>a-b)
const summary={pairs:count,accepted,rejected,falsePositive:count-rejected,falseNegative:count-accepted,
  openEndedPositive:sandboxes,simulations,ticks,p95Ms:Number(samples[Math.ceil(samples.length*.95)-1].toFixed(3))}
mkdirSync('local-report/quality',{recursive:true})
writeFileSync('local-report/quality/causal.json',JSON.stringify({summary,errors},null,2))
console.log(summary)
assert.deepEqual(errors.slice(0,3),[])
