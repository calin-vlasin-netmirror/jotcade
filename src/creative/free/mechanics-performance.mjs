import {buildSync} from 'esbuild'
import assert from 'node:assert/strict'

// CPU simulation, draw-command construction and deterministic playback.
// This does not measure WebGL submission, network latency or provider time.
const source=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export {createFree,packFree} from './src/creative/free/game'
  export {mechanicCatalog,usedMechanics} from './src/creative/free/mechanics'
  export {encode} from './src/creative/tape'
`},bundle:true,format:'esm',write:false}).outputFiles[0].contents
const {createFree,packFree,mechanicCatalog,usedMechanics,encode}=
  await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'))

for(const format of ['2d','3d']){
  const ticks=900,agents=64
  const p={title:'Caravan',objective:'Protect the caravan.',format,version:1,scenes:[],memory:'',scripts:[
    {id:'init',source:`
      s.rows=Array(16).fill('................');s.talk={line:0};s.lines=[['Open',1],['Trade',0]]
      s.shop={wood:120};s.bag={gold:120};s.flags={};s.weather=['sun','hail','fog']
      s.car=body(0,0,1,1);s.car.hp=5000;s.guards=[];s.sold=0
      s.car.id='truck';s.p={x:0,y:0,id:'driver'};s.turn={};s.worker={x:0,y:0}
      s.base={x:0,y:0,hp:0,maxHp:1000};s.depot={x:0,y:0,stock:1000}
      s.book={};s.events={};s.faction=worldData(s.book,'guild','camp',{trust:0});scheduleEvent(s.events,'pay',30,30)
      boardVehicle(s.p,s.car,1)
      for(let k=0;k<${agents};k++)s.guards.push({x:k%16,y:floor(k/16),hp:15,hunger:10})
    `},
    {id:'update',source:`
      pilotVehicle(s.p,s.car,i.up?1:0,i.right?1:0,4,[])
      if(harvestNode(s.worker,s.depot,s.bag,'stone',1,1,2)){
        fortify(s.worker,s.base,s.bag,{stone:1},1,1)
        advanceTurn(s.turn,s.turn.seat||0,2,3)
      }
      if(takeEvent(s.events,'pay'))worldRule([],[[s.faction,'trust','+',1]])
      const sky=weatherAt(1,150,s.weather)
      for(let g of s.guards){
        seekPoint(g,s.car.x,s.car.y,6,.5)
        strike(g,s.car,1,1,30)
        survivalTick(g,90,sky==='hail'?2:1)
      }
      if(i.pressA&&dialogueChoice(s.talk,s.lines,0)&&trade(s.bag,s.shop,{gold:1},{wood:1})){
        if(exchange(s.bag,{wood:1},{plank:1})&&placeTile(s.rows,s.sold%16,floor(s.sold/16),'#',s.bag,{plank:1})){
          completeQuest(s.flags,'wall'+s.sold,s.bag,{},{food:1})
          s.sold++
        }
      }
      score(resource(s.bag,'food'))
      emitEvent('built',s.base.hp)
      emitEvent('round',s.turn.round)
    `},
    {id:'draw',source:`
      ${format==='3d'?'camera(10,8,15,5,0,0)':''}
      for(let g of s.guards){
        const h=terrainHeight(g.x,g.y,42,20,2)
        ${format==='3d'?"box(g.x,h,g.y,.5,1,.5,'blue')":"circle(450+g.x*4,270+g.y*4,4+h,'blue')"}
      }
      text(dialogueText(s.talk,s.lines)+' '+weatherAt(1,150,s.weather)+' '+dayPhase(600),40,40,15,'white')
    `},
  ]}
  assert.deepEqual(usedMechanics(p.scripts.map(f=>f.source).join('\n')),Object.keys(mechanicCatalog))
  const sim=createFree(p),times=[]
  let tape='',maxWork=0,maxDraw=0
  for(let n=0;n<ticks;n++){
    const bits=packFree(6|(n%10===0?16:0)),start=performance.now()
    maxWork=Math.max(maxWork,sim.step(bits))
    maxDraw=Math.max(maxDraw,sim.frame().commands.length)
    times.push(performance.now()-start)
    tape+=encode(bits)
  }
  assert.equal(sim.state.score,90)
  assert.equal(sim.eventValue('built'),450)
  assert.equal(sim.eventValue('round'),76)
  const replayStart=performance.now(),replayed=createFree(p,tape)
  const replayMs=performance.now()-replayStart
  assert.deepEqual(replayed.snapshot(),sim.snapshot())
  times.sort((a,b)=>a-b)
  const p95ms=times[Math.ceil(.95*ticks)-1]
  assert.ok(p95ms<1000/30&&maxWork<=40000&&maxDraw<=600)
  console.log({format,agents,ticks,p95ms:+p95ms.toFixed(3),maxWork,maxDraw,replayMs:+replayMs.toFixed(1),replay:'identical'})
}
