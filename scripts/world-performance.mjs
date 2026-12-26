import assert from 'node:assert/strict'
import { buildSync } from 'esbuild'

// Real interpreter and replay code. No calls to staging or to a model.
const entry=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export { createWorld, tickWorld, frame } from './src/game2d/rules'
  export { stageMoves } from './src/game2d/stage-playtest'
  export { WORLD_INPUTS, verifyWorld } from './src/game2d/resume'
  export { expandPlatformer } from './server/platformer'
  export { stagedGame, campaignCommand } from './server/campaign'
`},format:'esm',bundle:true,write:false})
const {createWorld,tickWorld,frame,stageMoves,WORLD_INPUTS,verifyWorld,expandPlatformer,stagedGame,campaignCommand}=
  await import('data:text/javascript;base64,'+Buffer.from(entry.outputFiles[0].contents).toString('base64'))
const body=(id,x,start)=>({id,shape:'ship',x,y:250,vx:0,vy:0,color:'#ABCDEF',w:12,h:12,start})
const stress={kind:'world',schema:1,theme:'space',background:'#222220',
  objects:[body('hero',400,true),body('shot',10,false),body('enemy',790,false)],
  rules:['hero => add y (down-up)*2; clamp','hero if tick<=30 => spawn shot; spawn enemy',
    'shot touch enemy => add score 1; destroy other; destroy','hero if tick>=1800 => win'],
  variables:[],title:'Stress',description:'Test',instructions:'Survive'}
function separated(grid){
  const w=createWorld(stress)
  if(!grid)for(const rule of w.rules)rule.spatial=false
  let work
  while(w.status==='running'){
    const before=w.remainingWork
    tickWorld(w,0)
    if(w.tick===100)work=before-w.remainingWork
  }
  return {grid,objects:w.objects.length,status:w.status,seconds:w.tick/30,work}
}
const scan=separated(false),indexed=separated(true)
assert.equal(scan.status,'error')
assert.equal(indexed.status,'won')
assert.equal(indexed.seconds,60)
assert.equal(indexed.objects,61)
assert(indexed.work*3<scan.work)
console.table([scan,indexed])

const base=stagedGame(expandPlatformer({kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',
  theme:'garden',route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',
  lives:3,seconds:60,key:'none',goal:'rescue'}),15)
const quests=process.argv.includes('--quests')
const shop=quests || process.argv.includes('--shop')
const abilities=shop || process.argv.includes('--abilities')
const encounters=abilities || process.argv.includes('--encounters')
const guarded=encounters ? campaignCommand(base,'Add patrolling enemies, moving platforms and a boss at the end of each world.',[]).config : base
const equipped=abilities ? campaignCommand(guarded,'Adaugă la Giovanni power-ups, arme și abilități speciale, double jump și dash.',[]).config : guarded
const market=shop ? campaignCommand(equipped,'Adaugă la Giovanni un inventar, un shop și upgrade-uri pe care să le cumpăr cu monedele colectate.',[]).config : equipped
const spec=quests ? campaignCommand(market,'Adaugă la Giovanni NPC-uri cu care să pot discuta, misiuni și recompense.',[]).config : market
if(quests)assert.equal(spec.quests,true)
if(shop)assert.equal(spec.shop,true)
if(abilities){
  assert.equal(spec.stages.length,15)
  assert(spec.stages.every(s=>s.enemies && s.moving && s.weapon==='blaster' && s.powerups==='both' && s.doubleJump && s.dash))
  assert.equal(spec.stages.filter(s=>s.boss).length,3)
}
const latency=[]
if(abilities){
  // Sample the combined attack and movement path without changing the
  // reference campaign tape used for replay comparisons across scenarios.
  const probe=createWorld(spec)
  for(const m of [16,0,0,0,0,16,32,0,0,0,0]){
    const start=performance.now()
    tickWorld(probe,m|8)
    frame(probe)
    latency.push(performance.now()-start)
  }
  const {burst,leap,firing}=probe.variables
  assert(burst>0 && leap>0 && firing>0,'Expected an active dash, double jump and blaster')
}
const w=createWorld(spec)
let tape='',lastGate=0
for(const [i,stage] of spec.stages.entries()){
  assert.equal(w.stage,i+1)
  lastGate=w.tick
  // Buy from earned coins at the start of stages two, three and four.
  const purchases=shop?([[],[67,64],[66,65],[66]][i]??[]):[]
  for(const m of [...purchases,...(quests?[68]:[]),...stageMoves(stage)]){
    const start=performance.now()
    tickWorld(w,m)
    frame(w)
    latency.push(performance.now()-start)
    tape+=WORLD_INPUTS[m]
    if(w.status!=='running' || w.stage>i+1)break
  }
}
assert.equal(w.status,'won')
assert.equal(w.score,quests?7240:encounters?6115:4390)
if(quests)assert.equal(w.variables.journal,32767)
assert.equal(w.variables.lives,shop?4:3)
if(shop){
  assert.equal(w.variables.pull,2)
  assert.equal(w.variables.boots,1)
  assert.equal(w.variables.wallet,spec.stages.reduce((n,s)=>n+s.platforms.length-2,0)-40+(quests?60:0))
  console.log('Shop replay with five purchases and all available coins.')
}
const point=tick=>({config:'bench',schema:2,tick,tape:tape.slice(0,tick)})
const checkpoint=point(lastGate)
const {boundary}=verifyWorld(spec,checkpoint,'bench')
const full=point(w.tick)
const verify=previous=>verifyWorld(spec,full,'bench',previous)
const cached={checkpoint,boundary}
const result=verify(cached)
assert.deepEqual(result.result,verify().result)
assert.equal(result.replayedTicks,w.tick-lastGate)
assert(result.replayedTicks*10<w.tick)
const percentile=(values,p)=>Number(values.sort((a,b)=>a-b)[Math.floor(values.length*p)].toFixed(4))
const median=fn=>{
  fn()
  return percentile(Array.from({length:7},()=>{
    const start=performance.now()
    fn()
    return performance.now()-start
  }),.5)
}
const metrics={scenario:quests?'quests':shop?'shop':abilities?'abilities':encounters?'encounters':'scrolling',
  stages:w.stage,ticks:w.tick,score:w.score,p95TickWithSnapshotMs:percentile(latency,.95),
  fullReplayMedianMs:median(()=>verify()),lastStageMedianMs:median(()=>verify(cached)),
  replayedTicks:result.replayedTicks,bytes:Buffer.byteLength(JSON.stringify(spec))}
console.log(metrics)
assert(metrics.p95TickWithSnapshotMs<2,'Simulation is using too much of the 33 ms tick interval.')
assert(metrics.fullReplayMedianMs<1000,'Campaign replay exceeded one second.')
