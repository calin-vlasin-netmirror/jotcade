import {expect,test,vi} from 'vitest'
import {creativeWorld} from '../src/creative/project'
import {generateCreative,prepareCreative} from './creative'
import {applyProgram} from './creativeProgram'
import {readComposition} from './creativeComposition'
import {playScenarios,type Scenario} from './creativeScenarios'
import {finalScoreConstraint,reconcileTiming} from './creativeReviewEvidence'
import {markSimulationSignal,simulationSignal} from './creativeSignals'

const prompt='Jump to finish and win with exactly 75 points.'
const win={actions:'right 8;a',field:'won',op:'eq',value:1}
const idle={actions:'wait 30',field:'running',op:'eq',value:1}
function game(format:'2d'|'3d'='2d',target=win,rule='if(i.pressA&&s.x>=8){score(75);win();}'){
  return applyProgram({result:'project',format,title:'Takeoff',objective:'Jump to finish.',memory:'',
    init:['s.x=0;'],update:[],modules:[],
    draw:format==='2d'?["circle(400+s.x,285,25,'#ffcc00');"]:["camera(0,4,7,0,0,0);box(s.x,0,0,1,1,1,'#ffcc00');"],
    composition:{systems:[{id:'run',label:'Run',dependsOn:[],update:['if(i.right)s.x++;']},
      {id:'jump',label:'Jump',dependsOn:['run'],update:[rule]}],tests:[idle,target],remove:[]}},format)
}
const approval={checks:[{requirement:'Finish',status:'matched',evidence:'Cross and jump',covers:[1]}],
  tests:[],problems:[],goal:'win'}
const scenario:Scenario={name:'Finish',actions:'right 5;a',expect:'won',score:0}
function fixture(...reviews:unknown[]){
  const send=vi.fn<typeof fetch>()
  for(const review of reviews)send.mockResolvedValueOnce(Response.json(review==='truncated'?
    {status:'incomplete',incomplete_details:{reason:'max_output_tokens'},usage:{input_tokens:200,output_tokens:900}}:
    {status:'completed',usage:{input_tokens:100,output_tokens:50},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(review)}]}]}))
  const record=vi.fn()
  const verify=vi.fn<()=>string[]>(()=>[])
  const run=(resume=game(),text=prompt)=>{
    const request={...prepareCreative(text,undefined,[],resume.format),victoryBrief:text,components:true,
      creatorScope:{prompt:text,goal:'win' as const,mechanics:[{quote:text,rule:'Jump to win',effect:'won' as const,field:'won',control:'a' as const}]}}
    return generateCreative(request,'test',send,record,verify,undefined,{resume})
  }
  const wire=(index:number)=>JSON.parse(String(send.mock.calls[index][1]?.body))
  return {send,record,verify,run,wire}
}

test.each(['2d','3d'] as const)('a %s reviewer estimate may use measured button timing without touching gameplay',async format=>{
  const stage=fixture({...approval,tests:[scenario,{...scenario,expect:'score',score:75}]})
  const start=game(format),before=structuredClone(start)
  const result=await stage.run(start)
  expect(result.config.creative).toEqual(before)
  expect(start).toEqual(before)
  expect(stage.send).toHaveBeenCalledTimes(1)
  expect(stage.verify).toHaveBeenCalledOnce()
  expect(result.playtest.repaired).toBe(true)
  const checks=result.playtest.checks.filter(c=>c.evidence.includes('replayed twice'))
  expect(checks).toHaveLength(2)
  expect(checks.every(c=>c.status==='matched'&&c.evidence.includes('score 75'))).toBe(true)
})

test('an exact score is preserved when a separate experiment corrects predicted controls',async()=>{
  const stage=fixture({...approval,experiments:[{id:1,actions:win.actions,comparison:'right 8'}]})
  const result=await stage.run(game('2d',{...win,actions:'left 8;a'}))
  expect(readComposition(result.config.creative!)?.tests).toEqual([idle,win])
  expect(stage.verify).toHaveBeenCalledOnce()
  expect(stage.send).toHaveBeenCalledOnce()
})

test('a second assessment sees identical evidence, retains prior tests and is counted',async()=>{
  const first={...approval,goal:'play',tests:[{...scenario,actions:'wait 20',expect:'running'}]}
  const stage=fixture(first,approval)
  const result=await stage.run()
  expect(stage.send).toHaveBeenCalledTimes(2)
  expect(stage.wire(0).input).toEqual(stage.wire(1).input)
  expect(stage.wire(1).instructions).toContain('unchanged game')
  expect(result.playtest.checks.some(c=>c.evidence.includes('after 20 ticks'))).toBe(true)
  expect(result.playtest.repaired).toBe(true)
  expect(stage.record).toHaveBeenCalledWith({inputTokens:200,outputTokens:100,cachedTokens:0})
})

test('a recheck cannot drop a negative case or turn it into a successful review',async()=>{
  const stage=fixture({...approval,goal:'play',tests:[{...scenario,actions:win.actions,expect:'running'}]},approval)
  const result=await stage.run().catch(error=>error)
  expect(simulationSignal(result)).toBe('unverified')
  expect(stage.verify).not.toHaveBeenCalled()
  expect(stage.send).toHaveBeenCalledTimes(2)
})

test.each([
  ['reviewer gave no coverage',{...approval,checks:approval.checks.map(({covers,...row})=>row)},'evaluator'],
  ['goal mismatch',{...approval,goal:'play'},'evaluator'],
  ['unverified reading',{...approval,checks:[{...approval.checks[0],status:'unverified'}]},'unverified'],
  ['cut-off reviewer output','truncated','evaluator'],
])('%s cannot spend the patch allowance',async(_,verdict,signal)=>{
  const stage=fixture(verdict,verdict)
  const error=await stage.run().catch(e=>e)
  expect(simulationSignal(error)).toBe(signal)
  expect(stage.send).toHaveBeenCalledTimes(2)
  expect(stage.verify).not.toHaveBeenCalled()
  expect(stage.wire(1).text.format.name).toBe('jotcade_review_v1')
})

test('a score estimate that contradicts a measured requested win cannot trigger a rewrite',async()=>{
  const stage=fixture({...approval,tests:[{...scenario,actions:win.actions,expect:'score',score:42}]})
  const error=await stage.run().catch(e=>e)
  expect(simulationSignal(error)).toBe('evaluator')
  expect(stage.send).toHaveBeenCalledOnce()
})

test('a failed inferred control without independent evidence remains unresolved',async()=>{
  const stage=fixture(approval)
  const error=await stage.run(game('3d',{...win,actions:'left 5'})).catch(e=>e)
  expect(simulationSignal(error)).toBe('unverified')
  expect(stage.send).toHaveBeenCalledOnce()
  expect(stage.verify).not.toHaveBeenCalled()
})

test.each([
  ['2d',{...win,actions:'left 2;up 2;a'},false,'unverified'],
  ['3d',{actions:'right 20;a',field:'s.x',op:'gt',value:20},false,'unverified'],
  ['2d',win,false,'gameplay'],
  ['2d',{...win,actions:'left 2;up 2;a'},true,'gameplay'],
] as const)('a %s inherited prediction needs a prior pass or explicit creator check (%j, creator=%s)',async(format,target,authored,signal)=>{
  const prior=game(format,target)
  const patch={result:'project',format,title:'',objective:'',memory:'',init:['s.x=-1;'],update:[],draw:[],modules:[],
    composition:{systems:[],tests:[],remove:[]}}
  // Returning identical bytes on a repair stops the loop with the original diagnosis.
  const stage=fixture(patch,format==='2d'?{...approval,tests:[{...scenario,actions:target.actions}]}:approval,patch)
  const request={...prepareCreative(prompt,creativeWorld(prior),[],format),
    creatorChecks:authored?[readComposition(prior)!.tests[1]]:[]}
  const error=await generateCreative(request,'test',stage.send,stage.record,stage.verify).catch(e=>e)
  expect(error.message).toContain('Playtest behavior mismatch. interaction')
  expect(simulationSignal(error)).toBe(signal)
  expect(stage.send).toHaveBeenCalledTimes(signal==='unverified'?2:3)
  expect(stage.verify).not.toHaveBeenCalled()
  expect(readComposition(prior)?.tests).toEqual([idle,target])
})

test('a director signal is trusted only by identity and cannot authorize a pass',async()=>{
  const stage=fixture(approval)
  const rejected=markSimulationSignal(['Missing experiment'],'evaluator')
  expect(simulationSignal({...rejected,signal:'gameplay'})).toBeUndefined()
  stage.verify.mockReturnValue(rejected)
  const error=await stage.run().catch(e=>e)
  expect(simulationSignal(error)).toBe('evaluator')
  expect(stage.send).toHaveBeenCalledOnce()
})

test('rewriting a guess never relaxes deadlines, other controls, losses, missing points, or idle wins',()=>{
  const target=game()
  const meter={runs:0,ticks:0}
  const [trial]=playScenarios(target,[scenario])
  expect(finalScoreConstraint(prompt)).toBe(75)
  expect(finalScoreConstraint('Câștig și primesc exact 118 puncte doar la ultima acțiune reușită.')).toBe(118)
  for(const text of ['Hold Right.','Win in 6 ticks.','Press Space and wait.']){
    expect(finalScoreConstraint(prompt+' '+text)).toBeUndefined()
    expect(reconcileTiming(target,trial,[win.actions],prompt+' '+text,meter)).toBe(trial)
  }
  expect(reconcileTiming(target,trial,['right 8;b'],prompt,meter)).toBe(trial)
  for(const modified of [{...trial,status:'lost' as const},{...trial,test:{...scenario,expect:'lost' as const}},
    {...trial,test:{...scenario,atTick:6}},{...trial,test:{...scenario,perGate:75}}])
    expect(reconcileTiming(target,modified,[win.actions],prompt,meter)).toBe(modified)
  for(const rule of ['if(i.pressA&&s.x>=8){score(1);win();}','if(tick>=100){score(75);win();}'])
    expect(reconcileTiming(game('2d',win,rule),trial,['right 100;a'],prompt,meter)).toBe(trial)
})
