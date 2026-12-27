import {expect,test,vi} from 'vitest'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {GameDesign,Proof} from '../../src/director/types'
import {applyProgram} from '../creativeProgram'
import {runInteractions,type Interaction} from '../creativeInteractions'
import {conflictingPrediction,measuredPrediction,sameInputs} from '../creativeTestRepair'
import {checkProofs} from './proofs'
import {verifyGates} from './evidence'
import {reviewRoles} from './specialists'
import {buildStage} from '.'
import {readComposition} from '../creativeComposition'

const game=(update:string)=>applyProgram({
  format:'2d',title:'Delivery',objective:'Deliver a parcel',memory:'',result:'project',
  init:['s.x=0;s.ready=0;'],update:[update],draw:["circle(300+s.x,220,18,'#E7EBFF');"],
},'2d')
const plan=(proof?:Proof):GameDesign=>({
  title:'Delivery',format:'2d',concept:'Delivery',controls:'Right and E',goal:'Deliver',art:'City',audio:'Quiet',
  constraints:[],roles:[{role:'gameplay',brief:'Deliver'}],
  steps:[{title:'Deliver',prompt:'Deliver',acceptance:'Reach the target',check:proof?'controls':'win',
    roles:['gameplay'],...(proof?{proofs:[proof]}:{})}],
})
const report=():PlaytestReport=>({checks:[],runs:1,ticks:30,won:false,status:'passed',repaired:false})
const score:Interaction={field:'score',op:'gte',value:3,actions:'right 2'}

test('detects conflicting ranges and statuses on the physical tape without merging distinct presses',()=>{
  expect(sameInputs('right 2','RIGHT;right')).toBe(true)
  expect(sameInputs('a;a','a;wait;a')).toBe(true)
  expect(sameInputs('a 3','a;a')).toBe(false)
  expect(sameInputs('tap 480 270','tap 100 120')).toBe(false)
  const project=game('if(i.right)score(tick);')
  const conflict=(a:Interaction,b:Interaction)=>conflictingPrediction([a,b],runInteractions(project,[a,b]))
  const lower={...score,actions:'right;right',op:'lt' as const}
  expect(conflict(lower,score)).toEqual({index:1,other:0})
  expect(conflict({...lower,op:'lte'},score)).toBeUndefined()
  expect(conflict({...lower,actions:'right 1'},score)).toBeUndefined()
  expect(conflict({...lower,field:'running',op:'gt',value:0},{...score,field:'lost',value:1}))
    .toEqual({index:1,other:0})
})

test('timing evidence requires a real positive target and an idle comparison and never edits the failed test',()=>{
  const measure=(update:string,goal=score,inherited:Interaction[]=[])=>{
    const project=game(update),probe=report()
    const runs=runInteractions(project,[goal])
    const before=structuredClone(runs)
    const hint=measuredPrediction(project,[goal],runs,inherited,[{ticks:runs[0].ticks,status:'running'}],probe)
    expect(runs).toEqual(before)
    expect(probe.runs).toBeLessThanOrEqual(5)
    expect(probe.won).toBe(false)
    return hint
  }
  const movement='if(i.right)score(tick);'
  expect(measure(movement)).toContain('"actions":["right 3"]')
  expect(measure(movement,score,[{...score,actions:'right;right'}])).toBeUndefined()
  expect(measure('if(i.right)s.x++;score(tick);')).toBeUndefined()
  expect(measure(movement,{...score,op:'eq',value:0})).toBeUndefined()
  expect(measure(movement,{...score,field:'s.absent'})).toBeUndefined()
  expect(measure('if(i.pressA)s.ready=1;if(s.ready&&tick===9)score(3);',{...score,actions:'a'}))
    .toContain('"actions":["a","wait 30"]')
  expect(measure('if(i.right)s.x++;if(tick===48&&s.x===0)lose();',{actions:'wait 25',field:'lost',op:'eq',value:1}))
    .toContain('tick 48 while idle')
  const late={...score,actions:'right 20;wait 10;left 10;wait 20',value:100}
  const race='if(i.right)s.x++;if(tick===220){if(s.x>0){score(100);win();}else lose();}'
  expect(measure(race,late)).toContain('"actions":["right 20","wait 10","left 10","wait 560"]')
  expect(measure(race,late,[late])).toBeUndefined()
  expect(measure('if(i.right)s.x++;if(tick===220){score(100);win();}',late)).toBeUndefined()
  expect(measure(race,{...late,value:101})).toBeUndefined()
  expect(score.actions).toBe('right 2')
})

test('a gated action needs its own counterfactual even when movement works',()=>{
  const design=plan({label:'Deliver with E',control:'b',effect:'score',minimum:3})
  const project=game('if(i.right)s.x++;if(i.pressB&&s.x>=2)score(3);')
  const result=checkProofs(project,design,0,report(),[],['right 2'])
  expect(result.witnesses).toEqual([{step:0,proof:0,actions:'right 2;b'}])
  const changed=game('if(i.right)s.x++;if(s.x===2)score(3);')
  expect(checkProofs(changed,design,0,report(),result.witnesses).failures).toHaveLength(1)
})

test('first-tick input feedback can prove change but never a delayed score or arbitrary tap',()=>{
  const design=plan({label:'Flash',control:'tap',effect:'change'})
  const gameWithTap=game('s.ready=0;if(i.tap&&i.x<300)s.ready=1;if(i.up)score(1);')
  const checks=report()
  const proof=checkProofs(gameWithTap,design,0,checks)
  expect(proof.witnesses[0]?.actions).toBe('tap 240 270')
  expect(checks.checks[0]?.evidence).toContain('differed at tick 1')
  const pointerOnly=game('if(i.x<300)s.ready=1;if(i.up)score(1);')
  expect(checkProofs(pointerOnly,design,0,report(),proof.witnesses).failures).toHaveLength(1)
  const scorePlan=plan({label:'Reward',control:'tap',effect:'score'})
  expect(checkProofs(gameWithTap,scorePlan,0,report()).witnesses).toEqual([])
})

test('a timer win with unrelated movement fails the legacy win gate, a real reviewer route passes',()=>{
  const automated=game('if(i.right)s.x++;if(tick===35)win();')
  const playable=game('if(i.right)s.x++;if(s.x===35)win();')
  const check=(candidate:typeof playable)=>verifyGates(candidate,plan(),0,{...report(),won:true},[],['right 40'])
  expect(()=>check(automated)).toThrow('No player victory')
  expect(check(playable).join(' ')).toContain('winning run')
})

test('a discovered route with a broken terminal drawing cannot become proof',()=>{
  const candidate=game('if(i.right)s.x++;if(s.x>=20)win();')
  candidate.scripts.find(f=>f.id==='draw')!.source+="if(s.x>=20)circle(10,10,8,'invalid.color');"
  const design=plan({label:'Reach target',control:'any',effect:'won'})
  const result=checkProofs(candidate,design,0,report())
  expect(result.witnesses).toEqual([])
  expect(result.failures[0]).toContain('simulation failed')
})

test('a passing unchanged score alone cannot substantiate a gameplay effect',()=>{
  const staticGame=game('if(i.right)score(0);')
  const results=report()
  results.combination={mechanics:[],tests:runInteractions(staticGame,[{...score,op:'eq',value:0}])}
  reviewRoles(staticGame,plan(),0,results,[])
  expect(results.checks).toContainEqual(expect.objectContaining({requirement:'Specialist · gameplay',status:'unverified'}))
})

test('a reviewer can separate conflicting estimates while both original targets remain checked',async()=>{
  const design=plan({label:'Deliver parcels',control:'right',effect:'score',minimum:3})
  const candidate={
    format:'2d',title:'Delivery',objective:'Deliver a parcel',memory:'',result:'project',
    init:['s.x=0;'],update:[],draw:["circle(300+s.x,220,18,'#E7EBFF');"],modules:[],
    composition:{
      systems:[{id:'move',label:'Delivery',dependsOn:[],update:['if(i.right){s.x++;score(s.x);}']}],
      remove:[],tests:[{...score,actions:['right','right'],op:'lt'},{...score,actions:['right 2']}],
    },
  }
  const review={checks:[{requirement:'Delivery',status:'matched',evidence:'One point per tick'}],problems:[],tests:[],
    retests:[{index:1,test:{...score,actions:['right 3']}}]}
  const mock=(...answers:unknown[])=>vi.fn<typeof fetch>().mockImplementation(async()=>{
    if(!answers.length)throw Error('Unexpected provider request')
    return Response.json({status:'completed',usage:{input_tokens:90,output_tokens:40,input_tokens_details:{cached_tokens:0}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answers.shift())}]}]})
  })
  const send=mock(candidate,review)
  const result=await buildStage({design,index:0,prompt:'Deliver parcels.'},'test',send,vi.fn())
  expect(send).toHaveBeenCalledTimes(2)
  const evidence=JSON.parse(JSON.parse(String(send.mock.calls[1][1]?.body)).input).previous.join(' ')
  expect(evidence).toContain('identical inputs')
  expect(evidence).toContain('unchanged target at tick 3')
  expect(readComposition(result.config.creative!)?.tests).toEqual([
    {...score,actions:'right;right',op:'lt'},{...score,actions:'right 3'},
  ])
  const protectedSend=mock(candidate,review)
  await expect(buildStage({design,index:0,prompt:'Deliver parcels in exactly 2 ticks.'},'test',protectedSend,vi.fn()))
    .rejects.toMatchObject({status:422})
  expect(protectedSend).toHaveBeenCalledTimes(2)
})
