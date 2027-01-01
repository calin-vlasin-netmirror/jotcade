import {expect,test,vi} from 'vitest'
import type {GameDesign} from '../../src/director/types'
import {readComposition} from '../creativeComposition'
import {componentPlan,outputLeft,repairPlan} from '../creativeComponents'
import {prepareCreative} from '../creative'
import {isolateRepair} from '../creativeRepair'
import {buildStage} from '.'
import {carriedDraft} from '../creativeSignals'
import type {Candidate} from '../staging/cloudTasks'

const prompt='Jump the obstacle to reach the goal.'
const design:GameDesign={
  title:'Garden',concept:'Jump',controls:'Space',goal:'Jump to finish',format:'2d',audio:'Quiet',
  art:'Spring',constraints:[],roles:[
    {role:'director',brief:'A short course'},{role:'design',brief:'Jump'},
    {role:'gameplay',brief:'Jump'},{role:'qa',brief:'Test victory'},
  ],
  steps:[{title:'Garden',prompt:'Jump to win',acceptance:'Jump to win',check:'win',roles:['gameplay','qa']}],
}
const win={actions:['right 10','a'],field:'won',op:'eq',value:1}
const idle={actions:['wait'],field:'running',op:'eq',value:1}
const game={
  result:'project',format:'2d',title:'Garden',objective:'Jump to finish',memory:'',
  init:['s.x=450;'],draw:["circle(s.x,285,80,'#ffcc00');"],update:[],modules:[],
  composition:{systems:[
    {id:'move',label:'Motion',dependsOn:[],update:['if(i.right)s.x+=1;']},
    {id:'finish',label:'Jump',dependsOn:['move'],update:['if(i.pressA&&s.x>=460)win();']},
  ],tests:[idle,win],remove:[]},
}
const review={checks:[{requirement:'Goal',status:'matched',evidence:'Jumped'}],problems:[],tests:[]}
function service(...replies:unknown[]){
  const record=vi.fn()
  const send=vi.fn<typeof fetch>().mockImplementation(async()=>{
    if(!replies.length)throw Error('Unexpected provider call')
    if(replies[0]==='limit'||replies[0]==='unknown'){
      const known=replies.shift()==='limit'
      return Response.json({status:'incomplete',incomplete_details:{reason:'max_output_tokens'},
        ...(known?{usage:{input_tokens:180,output_tokens:3600}}:{})})
    }
    return Response.json({status:'completed',usage:{input_tokens:90,output_tokens:40,input_tokens_details:{cached_tokens:0}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(replies.shift())}]}]})
  })
  const payload=(index:number)=>JSON.parse(JSON.parse(String(send.mock.calls[index][1]?.body)).input)
  const wire=(index:number)=>JSON.parse(String(send.mock.calls[index][1]?.body))
  return {record,send,payload,wire,build:(brief=prompt)=>buildStage({prompt:brief,design,index:0,components:true},'test',send,record)}
}


const {draw,...logic}=game
const view={result:'project',format:'2d',draw}
const rules:GameDesign['mechanics']=[
  {quote:'Move right',rule:'Advance',control:'right',effect:'increase',field:'s.x'},
  {quote:'jump to win',rule:'Jump after reaching the line',control:'a',effect:'won',field:'won'},
  {quote:'lose on contact',rule:'Touch the trap even when jumping',control:'b',effect:'lost',field:'lost'},
]
const brief='Move right, jump to win, lose on contact with a trap even on the last move.'
const plan={...design,mechanics:rules}
const audit={...review,goal:'win',checks:[{...review.checks[0],covers:[1]}],experiments:[
  {id:1,actions:'right 4',comparison:'wait 4'},
  {id:2,actions:'right 10;a',comparison:'right 10;wait'},
  {id:3,actions:'right 10;a+b',comparison:'right 10;a'},
]}
const trap='if(i.pressB)lose();'
const finish='if(i.pressA&&s.x>=460)win();'
function garden(correct:boolean){
  const [move,end]=logic.composition.systems
  return {...logic,composition:{...logic.composition,systems:[
    move,{...end,update:[correct?trap+'else '+finish:finish+'else '+trap]},
  ]}}
}
function generate(s:ReturnType<typeof service>){
  return buildStage({prompt:brief,design:plan,index:0,inferredPlan:true,components:true},'test',s.send,s.record)
}

const fresh={prompt:brief,design:plan,index:0,inferredPlan:true,components:true}
test('an empty final patch on a verified original replays the actual saved program in the same reservation',async()=>{
  const {config:base}=await generate(service(garden(true),view,audit))
  base.description='Keep the saved appearance.'
  const before=structuredClone(base)
  const design={...plan,steps:[{...plan.steps[0],check:'controls' as const},plan.steps[0]]}
  const input={...fresh,base,design,index:1,editing:false,allowFinalReplay:true}
  const check=service(garden(true),view,audit)
  const result=await buildStage(input,'test',check.send,check.record)
  expect(check.send).toHaveBeenCalledTimes(3)
  expect(check.record).toHaveBeenCalledExactlyOnceWith({inputTokens:270,outputTokens:120,cachedTokens:0})
  expect(check.wire(2).instructions).toContain('regression review')
  expect(result.config).toEqual(before)
  expect(result.replayedBase).toBe(true)
  expect(result.playtest.checks.map(c=>c.requirement)).toEqual(expect.arrayContaining([
    'Mechanic 3 · lost','Prompt coverage','Repeatable victory','Visual response',
  ]))
  expect(result.responseProbe).toBeDefined()
  for(const override of [{editing:true},{inferredPlan:false},{index:0},{repair:'Fix the artwork.'}]){
    await expect(buildStage({...input,...override},'test',check.send,check.record)).rejects.toThrow(/final step/)
  }
  expect(check.send).toHaveBeenCalledTimes(3)
})
test('a prior win cannot hide a failed loss check during a final replay',async()=>{
  const stage=service(garden(false),view)
  const {config:base}=await buildStage({...fresh,preview:true},'test',stage.send,stage.record)
  const prior=structuredClone(base)
  const {init,composition,update,modules}=garden(true)
  const check=service(garden(false),view,audit,{result:'project',format:'2d',init,composition,update,modules},audit)
  const repaired=await buildStage({...fresh,base,editing:false,allowFinalReplay:true},'test',check.send,check.record)
  expect(check.payload(3).repair.diagnostic).toContain('Mechanic 3 · lost')
  expect(repaired.replayedBase).toBeUndefined()
  expect(repaired.config).not.toEqual(prior)
  expect(repaired.repaired).toBe(true)
  expect(base).toEqual(prior)
})
test('repairing gameplay after a saved 3D preview retains the environment without another art request',async()=>{
  const input={...fresh,prompt:brief.replace('trap','trap in the rain'),design:{...plan,format:'3d' as const}}
  const environment={theme:'overgrown',lighting:'moonlight',material:'wood',vegetation:'moss',density:2,
    weather:'rain',intensity:2,mist:1,accent:'#3dcfee',decor:['rocks']}
  const stage=service({...garden(false),format:'3d'},{
    result:'project',format:'3d',draw:["camera(450,2,14,450,0,0);sphere(s.x,0,0,1,'#ffcc00');"],
    environments:[{maps:[],...environment}],
  })
  const preview=await buildStage({...input,preview:true},'test',stage.send,stage.record)
  const original=structuredClone(preview.config.creative!)
  expect(original.environments).toEqual([{id:'world',environment}])
  const {init,composition,update,modules}=garden(true)
  const check=service(audit,{result:'project',format:'3d',init,composition,update,modules},audit)
  const fixed=await buildStage({...input,resume:preview.config.creative},'test',check.send,check.record)
  expect(check.send).toHaveBeenCalledTimes(3)
  expect(check.wire(1).text.format.schema.required).not.toContain('environments')
  expect(fixed.repaired).toBe(true)
  expect(fixed.config.creative?.environments).toEqual(original.environments)
  expect(preview.config.creative).toEqual(original)
})
test('a truncated review retries the same evidence once without regenerating the game or changing tests',async()=>{
  const stage=service(garden(true),view)
  const draft=await buildStage({...fresh,preview:true},'test',stage.send,stage.record)
  const resume={...fresh,resume:draft.config.creative}
  const check=service('limit',audit)
  const tested=await buildStage(resume,'test',check.send,check.record)
  expect(check.send).toHaveBeenCalledTimes(2)
  expect(check.wire(1).input).toEqual(check.wire(0).input)
  expect(check.wire(1).text.format).toEqual(check.wire(0).text.format)
  expect(check.wire(1).text.format.name).toBe('jotcade_review_v1')
  expect(check.wire(1).max_output_tokens).toBeGreaterThan(check.wire(0).max_output_tokens)
  expect(check.record).toHaveBeenCalledExactlyOnceWith({inputTokens:270,outputTokens:3640,cachedTokens:0})
  expect(tested.config).toEqual(draft.config)
  expect(tested.repaired).toBe(true)
  expect(tested.playtest.checks.map(c=>c.requirement)).toContain('Mechanic 3 · lost')
  for(const replies of [['unknown'],['limit','limit']]){
    const rejected=service(...replies)
    await expect(buildStage(resume,'test',rejected.send,rejected.record)).rejects.toMatchObject({issue:'incomplete'})
    expect(rejected.send).toHaveBeenCalledTimes(replies.length)
  }
})
test('a real playable preview precedes QA, which reopens the exact files without rebuilding',async()=>{
  const stage=service(garden(true),view)
  const draft=await buildStage({...fresh,preview:true},'test',stage.send,stage.record)
  expect(stage.send).toHaveBeenCalledTimes(2)
  expect(draft).toMatchObject({provisional:true,playtest:{status:'partial'},memory:{verified:[]}})
  expect(draft.playtest.checks.map(c=>c.requirement)).toEqual(['Visual response','Automatic player'])
  expect(draft.autoplay).toEqual({verdict:expect.stringMatching(/clean|unsure/)})
  const check=service(audit)
  const tested=await buildStage({...fresh,resume:draft.config.creative},'test',check.send,check.record)
  expect(check.send).toHaveBeenCalledTimes(1)
  expect(tested.config).toEqual(draft.config)
  expect(tested.provisional).toBeUndefined()
  expect(tested.playtest.checks.map(c=>c.requirement)).toContain('Mechanic 3 · lost')
  expect(tested.playtest.checks.map(c=>c.requirement)).toContain('Prompt coverage')
})
test('an early reviewer estimate is checked against actual idle defeat before asking for new files',async()=>{
  const scenario=garden(true)
  scenario.composition.systems[1].update=['if(i.pressB||tick>=188)lose();else '+finish]
  const design:GameDesign={...plan,steps:[{...plan.steps[0],proofs:[{label:'Avoid the trap',control:'any',effect:'survive'}]}]}
  const stage=service(scenario,view)
  const draft=await buildStage({...fresh,design,preview:true},'test',stage.send,stage.record)
  const check=service({...audit,tests:[{name:'Captured',actions:'wait 90',expect:'lost',score:0}]})
  const tested=await buildStage({...fresh,design,resume:draft.config.creative},'test',check.send,check.record)
  expect(check.send).toHaveBeenCalledTimes(1)
  expect(check.payload(0).previous.join(' ')).toContain('lost, score 0 after 188 ticks')
  expect(tested.config).toEqual(draft.config)
  expect(tested.playtest.checks.find(c=>c.requirement==='Captured')).toMatchObject({
    status:'matched',evidence:expect.stringMatching(/running.*90 ticks.*lost.*188 ticks/),
  })
  expect(tested.playtest.checks.some(c=>c.requirement==='Repeatable victory')).toBe(true)
  expect(tested.playtest.checks.some(c=>c.requirement==='Mechanic 3 · lost')).toBe(true)
})
test('an inspected rendering patch may not touch the win system or alter tests',async()=>{
  const {repairWorkspace}=await import('./workspace')
  const stage=service(garden(false),view)
  const draft=await buildStage({...fresh,preview:true},'test',stage.send,stage.record)
  const base=draft.config.creative!
  const before=structuredClone(base)
  const edits=[{id:'finish',before:finish+'else '+trap,after:trap+'else '+finish}]
  const patch=await repairWorkspace(base,JSON.stringify({input:'{}',text:{format:{}}}),'Hidden player',async wire=>{
    expect(JSON.parse(JSON.parse(wire).input).writable).toEqual(['draw'])
    return {result:'patch',edits,probes:[]}
  },{part:'view',fields:['draw']})
  expect(patch).toBeUndefined()
  expect(base).toEqual(before)
})
test('a background correction uses the running files, protects the original and replays every goal',async()=>{
  const stage=service(garden(false),view)
  const draft=await buildStage({...fresh,preview:true},'test',stage.send,stage.record)
  const original=structuredClone(draft.config)
  const check=service(audit,
    {result:'inspect',edits:[],probes:[{actions:'right 10;a+b',field:'won'}]},
    {result:'patch',probes:[],edits:[{id:'finish',before:finish+'else '+trap,after:trap+'else '+finish}]},audit)
  const tested=await buildStage({...fresh,resume:draft.config.creative},'test',check.send,check.record)
  expect(check.send).toHaveBeenCalledTimes(4)
  expect(check.wire(1).text.format.name).toBe('jotcade_workspace_v1')
  expect(check.payload(1).diagnostic).toContain('Mechanic 3 · lost')
  expect(check.payload(2).observed[0].observed).toContain('Observed 1')
  expect(tested.config).not.toEqual(original)
  expect(draft.config).toEqual(original)
  expect(tested.playtest.repaired).toBe(true)
})
test('a static picture cannot earn early access, and a damaged checkpoint cannot trigger a paid call',async()=>{
  const stage=service(garden(true),{...view,draw:["circle(450,285,80,'#ffcc00');"]})
  await expect(buildStage({...fresh,preview:true},'test',stage.send,stage.record)).rejects.toThrow()
  expect(stage.send.mock.calls.length).toBeGreaterThan(2)
  const source=service(garden(true),view)
  const draft=await buildStage({...fresh,preview:true},'test',source.send,source.record)
  draft.config.creative!.scripts[1].source='while(true){}'
  const check=service()
  await expect(buildStage({...fresh,resume:draft.config.creative},'test',check.send,check.record)).rejects.toThrow()
  expect(check.send).not.toHaveBeenCalled()
})

test('a reviewer win route can disprove a bad builder prediction without a second generation',async()=>{
  const good=garden(true)
  const guessed={...good,composition:{...good.composition,tests:[idle,{...win,actions:['right 5','a']}]}}
  const s=service(guessed,view,{...audit,retests:[]})
  const result=await generate(s)
  expect(s.send).toHaveBeenCalledTimes(3)
  expect(s.wire(0).reasoning).toEqual({effort:'none'})
  expect(s.payload(1).implementation.mechanics).toEqual(rules)
  expect(s.payload(2).replayed[1].fields).toEqual({'s.x':455})
  expect(readComposition(result.config.creative!)?.tests[1].actions).toBe('right 10;a')
  expect(result.playtest.checks.filter(c=>c.origin==='proof'&&c.requirement.startsWith('Mechanic '))).toHaveLength(3)
})

test('a working win and an unrelated loss do not excuse winning on a simultaneous fatal hit',async()=>{
  const {init,composition,update,modules}=garden(true)
  const s=service(garden(false),view,audit,{result:'project',format:'2d',init,composition,update,modules},audit)
  const result=await generate(s)
  expect(result.repaired).toBe(true)
  expect(s.payload(3).repair.diagnostic).toContain('Mechanic 3 · lost')
  expect(s.payload(3).implementation.mechanics).toEqual(rules)
  expect(s.wire(3).text.format.schema.required).not.toContain('draw')
  expect(s.send).toHaveBeenCalledTimes(5)
  expect(result.playtest.checks).toContainEqual(expect.objectContaining({
    origin:'proof',requirement:'Mechanic 3 · lost',status:'matched',evidence:expect.stringContaining('lost vs won'),
  }))
})

test('components share one receipt and review the real assembly before returning it',async()=>{
  const s=service(logic,view,review)
  const built=await s.build()
  expect(s.wire(0).text.format.schema.required).not.toContain('draw')
  expect(s.wire(1).text.format.schema.required).toEqual(['result','format','draw'])
  expect(s.payload(1).acceptedLogic).toEqual(logic)
  expect(built.config.creative!.scripts[2].source).toBe(draw[0]+'\n// @jotcade-light-v1 day')
  expect(readComposition(built.config.creative!)?.systems).toEqual(logic.composition.systems)
  expect(built.repaired).toBe(false)
  expect(built.responseProbe).toMatchObject({actions:expect.stringContaining('right 10')})
  expect(built.playtest.checks.map(c=>c.requirement)).toEqual(expect.arrayContaining(['Repeatable victory','Visual response']))
  expect(s.record).toHaveBeenCalledExactlyOnceWith({inputTokens:270,outputTokens:120,cachedTokens:0})
})

test('a truncated drawing is regenerated once without another gameplay call and billed as a repair',async()=>{
  const s=service(logic,'limit',view,review)
  const result=await s.build()
  expect(s.wire(2).text.format.name).toBe('jotcade_view_v1')
  expect(s.payload(2).acceptedLogic).toEqual(logic)
  expect(s.wire(2).instructions).toContain('exceeded the output limit')
  expect(result.repaired).toBe(true)
  expect(s.record).toHaveBeenCalledExactlyOnceWith({inputTokens:450,outputTokens:3720,cachedTokens:0})
})

test('do not repeat an unmetered request or accept output outside the isolated view',async()=>{
  const s=service(logic,'unknown')
  await expect(s.build()).rejects.toMatchObject({issue:'incomplete'})
  expect(s.send).toHaveBeenCalledTimes(2)
  expect(s.record).not.toHaveBeenCalled()
  const other=service(logic,{...view,composition:null})
  await expect(other.build()).rejects.toMatchObject({issue:'format'})
  expect(other.send).toHaveBeenCalledTimes(2)
  const refused=service(logic,{...view,result:'unsafe'})
  await expect(refused.build()).rejects.toMatchObject({issue:'unsafe'})
  expect(refused.send).toHaveBeenCalledTimes(2)
})

test('a single broken system gets only a rule schema and cannot rewrite its neighbours',async()=>{
  const [move,finish]=logic.composition.systems
  const broken={...logic,composition:{...logic.composition,systems:[move,{...finish,update:['if(i.pressA){win();']}]}}
  const s=service(broken,view,{result:'project',format:'2d',rule:{on:'pressA',when:'s.x>=460',ticks:1,then:['win();']}},review)
  const result=await s.build()
  expect(s.wire(2).text.format.schema.required).toEqual(['result','format','rule'])
  expect(result.repaired).toBe(true)
  const metadata=readComposition(result.config.creative!)
  expect(metadata?.systems[0]).toEqual(move)
  expect(metadata?.systems[1].dependsOn).toEqual(['move'])
  expect(metadata?.tests.map(t=>t.actions)).toEqual(['wait','right 10;a'])
})

test('a claimed win cannot bypass an unearned ending and a repair must prove the new rules',async()=>{
  const [move,finish]=logic.composition.systems
  const bad={...logic,composition:{...logic.composition,systems:[move,{...finish,update:['if(i.pressA)win();']}]}}
  const {init,update,composition,modules}=logic
  const s=service(bad,view,review,{result:'project',format:'2d',init,update,composition,modules},review)
  const result=await s.build()
  expect(result.repaired).toBe(true)
  expect(JSON.stringify(s.payload(3))).toContain('Victory check')
  expect(result.playtest.won).toBe(true)
})

test('a static portrait despite working controls triggers a draw-only correction and a fresh proof',async()=>{
  const s=service(logic,{...view,draw:["circle(450,285,80,'#ffcc00');"]},review,view,review)
  const output=await s.build()
  expect(output.repaired).toBe(true)
  expect(s.wire(3).text.format.schema.required).toEqual(['result','format','draw'])
  expect(output.responseProbe).toBeDefined()
})

test('the 3D component plan preserves schema restrictions and refuses dimension switches',()=>{
  const body=prepareCreative('Fly between floating islands and collect three rings.',undefined,[],'3d').body
  const plan=componentPlan(body)!
  const part=plan.view({...logic,format:'3d'})
  expect(JSON.parse(part.body).text.format.schema.properties.format.enum).toEqual(['3d'])
  expect(()=>part.read(view)).toThrow()
  expect(outputLeft(11700,900)).toBe(400)
  expect(outputLeft(13001)).toBe(0)
  expect(outputLeft(NaN)).toBe(0)
})

test('a scoped simulation patch locks draw and metadata and a visual fix locks gameplay',()=>{
  const body=prepareCreative(prompt,undefined,[],'2d').body
  const rules=repairPlan(body,isolateRepair(game,'Playtest behavior mismatch. deadline',true)!,game)
  const changed={result:'project',format:'2d',init:['s.x=200;'],update:[],modules:[],composition:game.composition}
  expect(rules.merge(changed)).toEqual({...game,init:changed.init})
  expect(()=>rules.merge({...changed,draw:[]})).toThrow()
  const art=repairPlan(body,isolateRepair(game,'Playtest prompt mismatch. appearance',true)!,game)
  expect(art.merge(view)).toEqual(game)
  expect(()=>art.merge({...view,init:[]})).toThrow()
})

test('a game that runs travels with the error when its checks stop, and a measured failure never does',async()=>{
  const caught=async(...replies:unknown[])=>{
    try{await generate(service(...replies))}catch(error){return error}
    throw Error('Expected the step to stop')
  }
  const draft=carriedDraft<Candidate>(await caught(garden(true),view,'unknown'))
  expect(draft).toMatchObject({playtest:{status:'partial',checks:[]},memory:{title:'Garden',format:'2d',verified:[]}})
  expect(draft!.config).toMatchObject({creative:{title:'Garden',format:'2d'}})
  expect(draft!.playtest.runs).toBeGreaterThan(0)
  // Nothing was generated, so there is nothing to keep.
  expect(carriedDraft(await caught('unknown'))).toBeUndefined()
  // The trap loses to the goal in a measured replay. The later reply never comes.
  const broken=await caught(garden(false),view,audit,'unknown')
  expect(carriedDraft(broken)).toBeUndefined()
})

// Right alone wins this one at once. It runs, but nobody can really play it.
function hallway(finish:number){
  return {...logic,init:['s.x=300;'],composition:{remove:[],systems:[
    {id:'move',label:'Motion',dependsOn:[],update:['if(i.right)s.x+=4;if(i.left)s.x-=4;if(s.x>='+finish+')win();']},
    {id:'trap',label:'Trap',dependsOn:['move'],update:['if(i.pressB)lose();']},
  ],tests:[{actions:['right 5'],field:'s.x',op:'gt',value:300}]}}
}
const open={...fresh,prompt:'Move right to reach the goal.',design:{...design,mechanics:[{quote:'Move right',rule:'Advance',control:'right' as const,effect:'increase' as const,field:'s.x'}]},preview:true}
test('a game that one key wins at once is repaired before anyone sees it',async()=>{
  const stage=service(hallway(340),view,{...hallway(620),draw})
  const built=await buildStage(open,'test',stage.send,stage.record)
  expect(stage.send).toHaveBeenCalledTimes(3)
  expect(stage.payload(2).repair.diagnostic).toContain('Right alone wins the game')
  expect(built.config.creative!.scripts.map(f=>f.source).join()).toContain('s.x>=620')
  expect(built).toMatchObject({provisional:true,repaired:true,autoplay:{verdict:'clean'}})
  expect(stage.record).toHaveBeenCalledExactlyOnceWith({inputTokens:270,outputTokens:120,cachedTokens:0})
})
test('a repair of such a game never loses the version that runs, nor the bill',async()=>{
  const broken={...hallway(620),draw,init:['s.x=nowhere;']}
  for(const replies of [[{...hallway(330),draw}],[broken],['limit'],[]]){
    const stage=service(hallway(340),view,...replies)
    const built=await buildStage(open,'test',stage.send,stage.record)
    expect(built.config.creative!.scripts.map(f=>f.source).join()).toContain('s.x>=340')
    expect(built.playtest.checks.at(-1)).toMatchObject({requirement:'Automatic player',status:'unverified',evidence:expect.stringContaining('found a problem')})
    expect(stage.record).toHaveBeenCalledOnce()
    const [{outputTokens,lost}]=stage.record.mock.calls[0]
    expect(outputTokens).toBeGreaterThan(80)
    // The creator does not pay for a repair that never arrived.
    if(!replies.length)expect(lost).toBeGreaterThan(0)
  }
})
test('a wish for one tap is granted without a repair',async()=>{
  const stage=service(hallway(340),view)
  await buildStage({...open,prompt:'One tap to win. Move right to reach the goal.'},'test',stage.send,stage.record)
  expect(stage.send).toHaveBeenCalledTimes(2)
})
