// node --test scripts/rabbit-replay.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {checkRabbit} from './rabbit-replay.mjs'

const report={ok:true,starts:1,quick:0,status:'complete',steps:1,index:1,correctBrief:true,correctRoute:true,
  events:[{version:0}],early:{renderedBeforeVerification:true},verifiedSteps:[2],
  final:{version:2,reviewPending:false,verifiedVersion:2},
  checkpoints:[{version:2,proofs:[{note:'left;wait 6;a;wait 50 · tick 50 · won'}]}]}

function sample({start=1,cover='',ending='if(tick===36&&s.lane===1)lose();',gap='60-25*s.hits'}={}){
  return {format:'2d',scenes:[],scripts:[
    {id:'init',source:'s.lane='+start+';s.air=0;s.hits=0;'},
    {id:'update',source:`
      if(i.pressLeft)s.lane=max(0,s.lane-1);
      if(i.pressRight)s.lane=min(2,s.lane+1);
      if(i.pressA)s.air=6;
      s.air=max(0,s.air-1);
      if(tick===14&&s.lane===1)s.hits++;
      ${ending}
      if(tick===50)win();`},
    {id:'draw',source:`
      let gap=${gap};
      sprite('wolf',150-gap,210,32,'#fff');
      sprite('wolf',110-gap,220,32,'#fff');
      sprite('rabbit',150,210+s.lane*25-s.air*3,32,'#fff');
      ${cover}`},
  ]}
}

test('independent sprite observations, pursuit and deterministic game outcomes',()=>{
  const run=checkRabbit(sample(),report,true)
  assert.equal(run.ok,true,JSON.stringify(run))
  assert.equal(run.gameplay.idle.tick,36)
  assert.equal(run.gameplay.win.tick,50)
  assert.equal(run.gameplay.controls.jump.rise,15)
  assert.equal(run.gameplay.pursuit.status,'closer')
  assert.deepEqual(run,checkRabbit(sample(),report,true))
  assert.equal(checkRabbit(sample({start:0}),report).gameplay.controls.lane.reversed,true)
})

test('an idle win, translucent overlays, occlusion and a cosmetic hit marker are distinguished',()=>{
  const idle=checkRabbit(sample({ending:''}),report,true)
  assert.equal(idle.ok,false)
  assert.equal(idle.gameplay.checks.playerWin,false)
  const opaque=checkRabbit(sample({cover:"if(tick>4)rect(0,0,960,540,'#ff6b57');"}),report)
  assert.equal(opaque.ok,false)
  assert.equal(opaque.gameplay.visibility.idle.firstHiddenTick,5)
  const tint=checkRabbit(sample({cover:"rect(0,0,960,540,'#ff6b5720');",gap:'60'}),report)
  assert.equal(tint.gameplay.checks.rabbitInView,true)
  assert.equal(tint.gameplay.pursuit.status,'no sustained reduction')
  assert.ok(tint.warnings.length)
  assert.equal(tint.gameplay.checks.wolvesCloseAfterHit,false)
  assert.equal(tint.ok,false)
})

test('an incomplete build, a continuation and a missing result cannot prove a fresh build',()=>{
  for(const patch of [{events:[{version:1}]},{status:'stopped'},{starts:2},{verifiedSteps:[]}]){
    const run=checkRabbit(sample(),{...report,...patch},true)
    assert.equal(run.gameplay.ok,true)
    assert.equal(run.ok,false)
  }
  assert.equal(checkRabbit(null,report).ok,false)
})
