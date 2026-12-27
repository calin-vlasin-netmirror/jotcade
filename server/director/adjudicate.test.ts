import {expect,test,vi} from 'vitest'
import type {PlaytestReport} from '../../src/creative/playtest'
import type {CreativeProject} from '../../src/creative/types'
import type {Mechanic} from '../../src/director/mechanics'
import type {GameDesign} from '../../src/director/types'
import {readComposition} from '../creativeComposition'
import {adjudicateMechanics,type MechanicReview} from './adjudicate'
import {buildStage} from '.'

const prompt='Move right and press Space at the gate to win.'
const move:Mechanic={quote:'Move right',rule:'Approach the gate',control:'right',effect:'increase',field:'s.x'}
const win:Mechanic={quote:'press Space at the gate to win',rule:'Open gate',control:'a',effect:'won',field:'won'}
const scope={prompt,mechanics:[move,win]}
const motion={id:1,actions:'right',comparison:'wait'}
const short={id:2,actions:'right 5;a',comparison:'right 5'}
const correct={id:2,actions:'right 10;a',comparison:'right 10'}
const fix={decision:'test',experiments:[correct]}
const report=():PlaytestReport=>({status:'passed',runs:0,ticks:0,repaired:false,won:false,checks:[]})
const game=(update='if(i.pressA&&s.x>=10)win();'):CreativeProject=>({
  version:1,format:'2d',title:'Gate',objective:prompt,memory:'',scenes:[],scripts:[
    {id:'init',source:'s.x=0;s.clock=0;'},
    {id:'update',source:'if(i.right)s.x++;'+update},
    {id:'draw',source:"circle(250+s.x*10,200,40,'#ffaa00');"},
  ],
})

test('unambiguous controller syntax, missing comparisons and idle cycles are corrected without a model',async()=>{
  const mechanics:Mechanic[]=[move,{...win,field:'score',effect:'increase'},
    {rule:'Cycle',quote:'Cycle',control:'idle',field:'s.clock',effect:'cycle'}]
  const rows=[{id:1,actions:'right 2',comparison:'RIGHT;right'},
    {id:2,actions:'right 10;Space;',comparison:''},{id:3,actions:'wait 2',comparison:'wait'}]
  const measured=report(),review=vi.fn()
  const result=await adjudicateMechanics(game('if(i.pressA&&s.x===10)score(1);s.clock=tick%2;'),
    measured,{prompt,mechanics},rows,review)
  expect(result).toEqual({failures:[],experiments:[
    {...rows[0],comparison:'wait'},correct,{...rows[2],comparison:''},
  ]})
  expect(review).not.toHaveBeenCalled()
  expect(measured.checks[1].evidence).toContain('tick 11')
  expect(measured.checks[3].requirement).toBe('Replay correction')
})

test('one independent decision supplies only failed inputs, then all original rules replay from spawn',async()=>{
  const candidate=game(),measured=report(),rows=[motion,short]
  const before=structuredClone({candidate,rows,scope})
  const review=vi.fn<MechanicReview>().mockResolvedValue(fix)
  const result=await adjudicateMechanics(candidate,measured,scope,rows,review)
  expect(review).toHaveBeenCalledOnce()
  const wire=JSON.parse(review.mock.calls[0][0]),payload=JSON.parse(wire.input)
  expect(payload).toMatchObject({request:prompt,candidate:{scripts:candidate.scripts},
    failedIds:[2],failures:[expect.stringContaining('running at tick 6')],experiments:rows,
    mechanics:[{...move,id:1},{...win,id:2}],measured:[expect.objectContaining({status:'matched'})]})
  expect(wire.max_output_tokens).toBe(600)
  expect(wire.text.format.schema.properties.experiments.items.properties.id.enum).toEqual([2])
  expect(result).toEqual({failures:[],experiments:[motion,correct]})
  expect({candidate,rows,scope}).toEqual(before)
  expect(measured).toMatchObject({ticks:49,runs:9,repaired:false,won:true})
  expect(measured.checks.map(c=>c.requirement)).toEqual(['Mechanic 1 · increase','Mechanic 2 · won','Replay correction'])
})

test('an inconclusive decision, new target, changed passing id or invalid replay never creates proof',async()=>{
  for(const answer of [undefined,{decision:'game',experiments:[]},{decision:'uncertain',experiments:[correct]},
    {...fix,game:{}},{...fix,experiments:[]},...[motion,{...correct,field:'won'},short,
      {...correct,actions:'win()'},{...correct,actions:'right 601;a'}].map(row=>({...fix,experiments:[row]}))]){
    const measured=report(),review=vi.fn<MechanicReview>().mockResolvedValue(answer)
    const outcome=await adjudicateMechanics(game(),measured,scope,[motion,short],review)
    expect(review).toHaveBeenCalledOnce()
    expect(outcome.failures).toHaveLength(1)
    expect(measured).toMatchObject({checks:[],won:false})
  }
})

test('a plausible new route must still prove the frozen threshold, with no partial victory credit',async()=>{
  const condition={field:'s.x',op:'gte' as const,value:11}
  const measured=report(),review=vi.fn<MechanicReview>().mockResolvedValue(fix)
  const outcome=await adjudicateMechanics(game(),measured,{prompt,mechanics:[move,{...win,condition}]},[motion,short],review)
  expect(outcome.failures[0]).toContain('observed 10')
  expect(measured).toMatchObject({checks:[],won:false})
})

test('a second winning comparison can be corrected only while preserving the demonstrated trigger',async()=>{
  const rows=[motion,{...correct,comparison:'right 10;wait;a'}]
  const review=vi.fn<MechanicReview>().mockResolvedValue(fix)
  const result=await adjudicateMechanics(game(),report(),scope,rows,review)
  expect(JSON.parse(JSON.parse(review.mock.calls[0][0]).input).comparisonOnly).toEqual([2])
  expect(result).toEqual({failures:[],experiments:[motion,correct]})
  for(const replacement of [{id:2,actions:'right 11;a',comparison:'right 11'},rows[1]]){
    const measured=report()
    const rejected=await adjudicateMechanics(game(),measured,scope,rows,async()=>({...fix,experiments:[replacement]}))
    expect(rejected.failures).toHaveLength(1)
    expect(measured.won).toBe(false)
  }
})

test('runtime faults and demonstrated violations are never offered to another reviewer',async()=>{
  const broken=game()
  broken.scripts[2].source="circle(300,200,30,'invalid.color');"
  const review=vi.fn<MechanicReview>().mockResolvedValue(fix)
  for(const candidate of [broken,game('if(i.pressA)lose();'),game('if(tick===5)win();')]){
    const measured=report()
    const outcome=await adjudicateMechanics(candidate,measured,scope,[motion,correct],review)
    expect(outcome.failures.length).toBeGreaterThan(0)
    expect(measured.checks).toEqual([])
  }
  const idleWin=game('if(i.a||!i.right)win();')
  const idle=await adjudicateMechanics(idleWin,report(),scope,[motion,{id:2,actions:'right+a',comparison:'wait'}],review)
  expect(idle.failures).toHaveLength(1)
  expect(review).not.toHaveBeenCalled()
})

test('the second replay shares the first simulation budget and provider errors propagate',async()=>{
  const candidate=game('if(i.right&&tick===600)for(let n=0;n<12;n++)s.gates[n]=true;if(i.down)score(0);')
  candidate.scripts[0].source+='s.gates=[];for(let n=0;n<12;n++)s.gates.push(false);'
  candidate.scripts[2].source="circle(120+s.x,270,10,'white');"
  const mechanics=Array.from({length:12},(_,i)=>({...move,rule:'Gate '+i,field:'s.gates['+i+']'}))
  const rows=mechanics.map((_,i)=>({...motion,id:i+1,actions:i?'right 600':'right 599'}))
  const review=vi.fn<MechanicReview>().mockResolvedValue({...fix,experiments:[{...motion,actions:'right 600'}]})
  const measured=report(),result=await adjudicateMechanics(candidate,measured,{prompt,mechanics},rows,review)
  expect(review,result.failures.join(' ')).toHaveBeenCalledOnce()
  expect(result.failures.join(' ')).toContain('budget exceeded')
  expect(measured.checks).toEqual([])
  const error=Error('review timeout')
  await expect(adjudicateMechanics(game(),report(),scope,[motion,short],async()=>{throw error})).rejects.toBe(error)
})

test('an automatic build corrects its generated route on the same game, keeping the creator check and one receipt',async()=>{
  const design:GameDesign={
    title:'Gate',format:'2d',concept:'Open gate',goal:'Enter',controls:'Right and Space',audio:'Quiet',art:'City',
    constraints:[],roles:[{role:'gameplay',brief:'Open gate'}],mechanics:scope.mechanics,
    steps:[{title:'Gate',prompt,acceptance:'Enter gate',check:'win',roles:['gameplay']}],
  }
  const checks=[{requirement:'Gate',status:'matched',evidence:'Approach then press Space',covers:[1,2]}]
  const answers=[
    {result:'project',format:'2d',title:'Gate',objective:prompt,memory:'',init:['s.x=0;'],update:[],modules:[],
      composition:{systems:[{id:'move',label:'Travel',dependsOn:[],update:[game().scripts[1].source]}],
        remove:[],tests:[{field:'won',op:'eq',value:1,actions:['right 10','a']}]}},
    {result:'project',format:'2d',draw:[game().scripts[2].source]},
    {goal:'win',checks,problems:[],tests:[],experiments:[motion,short]},fix,
  ]
  const send=vi.fn<typeof fetch>().mockImplementation(async()=>{
    if(!answers.length)throw Error('Unexpected provider request')
    return Response.json({status:'completed',usage:{input_tokens:90,output_tokens:40,input_tokens_details:{cached_tokens:0}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(answers.shift())}]}]})
  })
  const record=vi.fn()
  const output=await buildStage({design,index:0,inferredPlan:true,components:true,
    prompt:prompt+'\nPlay check 2D: right 10;a = win'},'test',send,record)
  expect(send).toHaveBeenCalledTimes(4)
  expect(JSON.parse(String(send.mock.calls[3][1]?.body)).text.format.name).toBe('jotcade_recheck_v1')
  expect(record).toHaveBeenCalledExactlyOnceWith({inputTokens:360,outputTokens:160,cachedTokens:0})
  expect(output.repaired).toBe(false)
  expect(readComposition(output.config.creative!)?.tests[0]).toEqual({field:'won',op:'eq',value:1,actions:'right 10;a'})
  expect(output.playtest.checks).toEqual(expect.arrayContaining([
    expect.objectContaining({origin:'creator',status:'matched'}),
    expect.objectContaining({requirement:'Replay correction'}),
    expect.objectContaining({requirement:'Repeatable victory'}),
    expect.objectContaining({requirement:'Visual response'}),
  ]))
})
