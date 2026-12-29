import {expect,test,vi} from 'vitest'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import type {Mechanic} from '../../src/director/mechanics'
import type {GameDesign} from '../../src/director/types'
import {packFree} from '../../src/creative/free/game'
import {playFree,winningTape} from '../freePlayer'
import {adjudicateMechanics} from './adjudicate'
import {automaticRoute,checkProofs,settleEndings} from './proofs'
import {buildStage,designGame} from '.'

// The way to the harbour takes 25 seconds and the air lasts 35. A recipe of
// 20 seconds shows neither ending, although both are easy to reach.
const init='s.x=100;s.air=1050;',move='if(i.right)s.x+=1;if(i.left)s.x-=1;'
const rules='s.air-=1;if(s.air<=0)lose();if(s.x>=850)win();'
const draw="clear('#0a3050');rect(850,200,60,140,'#caa24a');circle(s.x,270,24,'#ffcc00');"
const game:CreativeProject={version:1,format:'2d',title:'Harbour',objective:'Reach the harbour',memory:'',scenes:[],scripts:[
  {id:'init',source:init},{id:'update',source:move+rules},{id:'draw',source:draw}]}
const prompt='Move right to the harbour before the air runs out.'
const design:GameDesign={title:'Harbour',format:'2d',concept:prompt,goal:'Reach the harbour',controls:'Left and Right',audio:'Quiet',art:'Sea',
  constraints:[],roles:[{role:'gameplay',brief:'Swim'},{role:'qa',brief:'Test'}],
  steps:[{title:'Swim',prompt,acceptance:prompt,check:'win',roles:['gameplay','qa'],proofs:[{label:'Avoid defeat',control:'any',effect:'survive'}]}]}
const report=():PlaytestReport=>({status:'passed',runs:0,ticks:0,repaired:false,won:false,checks:[]})

test('a defeat that no short route shows stays open until the automatic player answers it',()=>{
  const measured={...report(),won:true}
  const first=checkProofs(game,design,0,measured,[],[],true)
  expect(first).toMatchObject({needsChallengeRepair:true,failures:[],open:[{step:0,proof:0},{step:0,proof:1}]})
  const settled=settleEndings(first,measured,'Won and lost.')
  expect(settled).toMatchObject({needsChallengeRepair:false,failures:[],open:[]})
  expect(settled.witnesses).toEqual([0,1].map(proof=>({step:0,proof,actions:automaticRoute})))
  expect(measured.checks).toEqual(first.open.map(({requirement})=>({origin:'proof',requirement,status:'matched',evidence:'Won and lost.'})))
  expect(measured.status).toBe('passed')
  // On a later step the same proof is strict, and the route of the player is not mistaken for a recipe.
  const strict=report(),next=checkProofs(game,design,0,strict,settled.witnesses)
  expect(next.failures).toHaveLength(2);expect(next.open.map(o=>o.failure)).toEqual(next.failures)
  expect(settleEndings(next,strict,'Won and lost.').failures).toEqual([])
})

const right:Mechanic={quote:'Move right',rule:'Swim',control:'right',effect:'increase',field:'s.x'}
const won:Mechanic={quote:'to the harbour',rule:'Arrive',control:'any',effect:'won',field:'won'}
const rows=[{id:1,actions:'right 4',comparison:'wait 4'},{id:2,actions:'right 200',comparison:'wait 200'}]
test('a plain ending is judged by the automatic player before a paid second opinion',async()=>{
  const review=vi.fn(),endings=vi.fn(async()=>'Won and lost.'),measured=report()
  const result=await adjudicateMechanics(game,measured,{prompt,mechanics:[right,won]},rows,review,endings)
  expect(result.failures).toEqual([]);expect(result.signal).toBeUndefined()
  expect(review).not.toHaveBeenCalled();expect(endings).toHaveBeenCalledOnce()
  expect(measured.won).toBe(true)
  expect(measured.checks.map(c=>c.requirement)).toEqual(['Mechanic 1 · increase','Mechanic 2 · won'])
})
test('the automatic player never answers for a threshold or for another rule',async()=>{
  const endings=vi.fn(async()=>'Won and lost.')
  const exact={...won,condition:{field:'s.x',op:'gte' as const,value:850}}
  expect((await adjudicateMechanics(game,report(),{prompt,mechanics:[right,exact]},rows,undefined,endings)).failures).toHaveLength(1)
  const wrong=await adjudicateMechanics(game,report(),{prompt,mechanics:[right,won]},[{...rows[0],actions:'left 4'},rows[1]],undefined,endings)
  expect(wrong.failures).toHaveLength(1);expect(wrong.failures[0]).toContain('Mechanic 1 · increase')
  const unseen=await adjudicateMechanics(game,report(),{prompt,mechanics:[right,won]},rows,undefined,async()=>undefined)
  expect(unseen.failures).toHaveLength(1)
})

test('a counter that lies beyond every recipe is shown by the recorded victory',async()=>{
  // The second floor starts after 25 seconds on the way, and the win after 33.
  const tower={...game,scripts:[{id:'init',source:'s.x=0;s.floor=1;s.air=1050;'},{id:'update',source:'if(i.right)s.x+=1;if(s.x>=750)s.floor=2;s.air-=1;if(s.air<=0)lose();if(s.x>=1000)win();'},game.scripts[2]]}
  const climb:Mechanic={quote:'the next floor',rule:'Climb',control:'any',effect:'increase',field:'s.floor'}
  const probes=[{id:1,actions:'right 400',comparison:'wait 400'}],tape=Array<number>(1000).fill(packFree(2)),review=vi.fn(),measured=report()
  const result=await adjudicateMechanics(tower,measured,{prompt,mechanics:[climb]},probes,review,undefined,async()=>tape)
  expect(result.failures).toEqual([]);expect(review).not.toHaveBeenCalled()
  expect(measured.checks[0]).toMatchObject({requirement:'Mechanic 1 · increase',status:'matched',evidence:expect.stringContaining('s.floor 1 → 2 at tick 750')})
  // No recording, a counter that also moves alone, and one that never moves prove nothing.
  expect((await adjudicateMechanics(tower,report(),{prompt,mechanics:[climb]},probes,undefined,undefined,async()=>undefined)).failures).toHaveLength(1)
  const alone={...tower,scripts:[tower.scripts[0],{id:'update',source:'if(i.right)s.x+=1;if(tick>=700)s.floor=2;if(s.x>=1000)win();'},game.scripts[2]]}
  expect((await adjudicateMechanics(alone,report(),{prompt,mechanics:[climb]},probes,undefined,undefined,async()=>tape)).failures).toHaveLength(1)
  expect((await adjudicateMechanics(tower,report(),{prompt,mechanics:[{...climb,effect:'decrease'}]},probes,undefined,undefined,async()=>tape)).failures).toHaveLength(1)
})
test('the automatic player keeps the presses of its victory out of the report',()=>{
  const near={...game,scripts:[{id:'init',source:'s.x=700;s.air=1050;'},...game.scripts.slice(1)]}
  const seen=playFree(near),tape=winningTape(seen)
  expect(seen.won).toBeTruthy();expect(tape).toHaveLength(seen.won!.tick)
  expect(JSON.stringify(seen).length).toBeLessThan(400)
})

function service(...replies:unknown[]){
  const bodies:any[]=[]
  const send=vi.fn<typeof fetch>().mockImplementation(async(_,options)=>{
    bodies.push(JSON.parse(String(options?.body)))
    if(!replies.length)throw Error('Unexpected provider call')
    return Response.json({status:'completed',usage:{input_tokens:90,output_tokens:40,input_tokens_details:{cached_tokens:0}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(replies.shift())}]}]})
  })
  return {send,bodies,record:vi.fn()}
}
test('the paid check of a saved game with a long way to go ends with proof instead of a stop',async()=>{
  const audit={goal:'win',checks:[{requirement:'Goal',status:'matched',evidence:'The harbour wins',covers:[1]}],problems:[],tests:[],experiments:rows}
  const check=service(audit)
  const result=await buildStage({prompt,design:{...design,mechanics:[right,won]},index:0,inferredPlan:true,components:true,
    resume:structuredClone(game)},'test',check.send,check.record)
  expect(check.send).toHaveBeenCalledOnce()
  expect(result.needsChallengeRepair).toBeUndefined()
  expect(result.playtest.won).toBe(true)
  const seen=Object.fromEntries(result.playtest.checks.map(c=>[c.requirement,c]))
  expect(seen['Repeatable victory']).toMatchObject({status:'matched',evidence:expect.stringContaining('The automatic player won')})
  expect(seen['Mechanic 2 · won'].status).toBe('matched')
  expect(seen['Automatic player']).toMatchObject({status:'matched',evidence:expect.stringMatching(/Won from the start in \d+ s.*Losing is possible too/)})
  expect(result.witnesses).toContainEqual({step:0,proof:expect.any(Number),actions:automaticRoute})
})
test('a normal original is planned as one build, a complex one or an explicit number is not',async()=>{
  const plan={result:'design',outcome:'finite',hazardGoal:'none',...design,mechanics:[],
    architecture:{actors:'Diver',layout:'Sea',progression:'One swim',economy:'None',systems:[{name:'Swim',input:'Keys',output:'Position'}],conflicts:[]}}
  const steps=async(input:object)=>{
    const s=service(plan)
    await designGame({prompt,inferredPlan:true,...input},'test',s.send,s.record).catch(()=>{})
    return [JSON.parse(s.bodies[0].input).exactBuildCount,s.bodies[0].text.format.schema.properties.steps.maxItems]
  }
  expect(await steps({})).toEqual([1,1])
  expect(await steps({rich:true})).toEqual([undefined,3])
  expect(await steps({prompt:prompt+' Build it in two build steps.'})).toEqual([2,2])
})
