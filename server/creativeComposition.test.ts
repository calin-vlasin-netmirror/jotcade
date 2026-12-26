import {test,expect,vi} from 'vitest'
import {suggestEngine} from '../src/development/route'
import {turnBody,readPlaytest} from '../src/studioChat'
import {creativeWorld,checkProject} from '../src/creative/project'
import {createFree,packFree} from '../src/creative/free/game'
import {prepareCreative,generateCreative} from './creative'
import {applyProgram,programSamples} from './creativeProgram'
import {inputNotes,chordTrial} from './creativeControls'
import {readComposition} from './creativeComposition'
import {runInteractions} from './creativeInteractions'

const prompt='Joc 2D. A captează note, apoi B transformă două în vânt. C ridică zmeul doar dacă bat rafale.'
const systems=[
  {id:'launch',label:'Lift the kite in a gust',dependsOn:['wind'],update:[
    "if(i.pressC && eventValue('gust')===1){s.lift=1;score(30);win();}",
  ]},
  {id:'wind',label:'Trade two notes for a gust',dependsOn:['musicbox'],update:[
    "if(i.pressB&&exchange(s.bag,{note:2},{})){emitEvent('gust',1);}",
  ]},
  {id:'musicbox',label:'Catch notes',dependsOn:[],update:[
    'if(i.pressA)exchange(s.bag,{},{note:1});',
  ]},
]
const tests=[
  {actions:'a+b+c',field:'won',op:'eq',value:0},
  {actions:'a; wait; a+b+c',field:'won',op:'eq',value:1},
  {actions:'a; wait; a+b+c',field:'s.bag.note',op:'eq',value:0},
]
const wire=(format='2d')=>({result:'project',format,title:'Kite notes',memory:'Wind from music',
  objective:'Tap A for notes. Combine B and C to launch with two notes.',
  init:['s.bag={note:0};s.lift=0;'],update:[],modules:[],
  draw:format==='2d'?["clear('#222266');circle(320,300-s.lift*200,35,'#22ffff');"]:
    ["sky('#224455','#112233');camera(0,6,8,0,0,0);box(0,s.lift*2,0,2,1,2,'#33eeee');"],
  composition:{systems,tests,remove:[]}})
const review={checks:[{requirement:'Launch with wind',status:'matched',evidence:'Measured.'}],problems:[],tests:[]}
function provider(...values:object[]){
  const send=vi.fn<typeof fetch>()
  for(const value of values)send.mockResolvedValueOnce(Response.json({status:'completed',
    usage:{input_tokens:123,output_tokens:200,input_tokens_details:{cached_tokens:0}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(value)}]}]}))
  return {send,body:(index:number)=>JSON.parse(String(send.mock.calls[index][1]?.body))}
}

test.each(['2d','3d'] as const)('the %s generator example runs with the exact wire format shown to the model',format=>{
  const sample=programSamples[format]
  const p=applyProgram({...wire(format),...sample},format)
  const graph=readComposition(p)!
  expect(graph.systems).toHaveLength(sample.composition.systems.length)
  expect(graph.tests).toHaveLength(2)
  expect(runInteractions(p,graph.tests).map(r=>r.passed)).toEqual([true,true])
})

test('continuous conditions fire once at the requested tick, reset on interruption and survive save/restore',()=>{
  const input=programSamples['3d']
  const p=applyProgram({...wire('3d'),...input},'3d')
  const checks=runInteractions(p,[
    {actions:'c;right 44',field:'won',op:'eq',value:0},
    {actions:'c;right 44;wait;right 44',field:'won',op:'eq',value:0},
    {actions:'c;right 44;wait;right 45',field:'won',op:'eq',value:1},
    {actions:'right 90',field:'won',op:'eq',value:0},
  ])
  expect(checks.map(r=>r.passed)).toEqual([true,true,true,true])
  const observe=vi.fn(),victory=vi.fn()
  const near=runInteractions(p,[{actions:'c;right 44',field:'won',op:'eq',value:1}],victory,observe)
  expect(near[0]).toMatchObject({ticks:45,passed:false})
  expect(observe).toHaveBeenCalledWith(expect.any(String),{late:true,status:'running'})
  expect(victory).not.toHaveBeenCalled()
  const sim=createFree(p)
  sim.step(packFree(64))
  for(let i=0;i<30;i++)sim.step(packFree(2))
  const resumed=createFree(p,undefined,sim.snapshot())
  for(let i=0;i<15;i++)resumed.step(packFree(2))
  expect(resumed.state).toMatchObject({status:'won',score:50})
  const scan=readComposition(p)!.systems.find(s=>s.id==='scan')!
  const effect=scan.update.map(l=>l.replace('score(50);win();','score(score()+1);'))
  const q=applyProgram({...wire('3d'),...input,update:['if(i.b)win();'],composition:{...input.composition,systems:input.composition.systems.map(s=>s.id==='scan'?{...s,update:effect}:s)}},'3d')
  expect(runInteractions(q,[{actions:'c;right 90;wait;right 45',field:'score',op:'eq',value:2}])[0].passed).toBe(true)
})

test('a timed interaction uses the prerequisite for every tick and never spends on a rejected press',()=>{
  const systems=[
    {id:'gather',label:'Gather ore',dependsOn:[],update:{on:'pressA',when:'true',ticks:1,then:['s.ore++;']}},
    {id:'fuel',label:'Power the beacon',dependsOn:['gather'],update:{on:'pressB',when:'s.ore>=2',ticks:1,then:['s.ore-=2;s.until=tick+60;']}},
    {id:'signal',label:'Signal continuously',dependsOn:['fuel'],update:{on:'left',when:'tick<s.until',ticks:30,then:['score(80);win();']}},
  ]
  const p=applyProgram({...wire(),init:['s.ore=0;s.until=0;s.lift=0;'],composition:{systems,remove:[],tests}},'2d')
  const trials=runInteractions(p,[
    {actions:'a;b;left 60',field:'s.ore',op:'eq',value:1},
    {actions:'a;a;b;wait 40;left 30',field:'won',op:'eq',value:0},
    {actions:'a;a;b;left 29',field:'score',op:'eq',value:0},
    {actions:'a;a;b;left 30',field:'score',op:'eq',value:80},
  ])
  expect(trials.every(r=>r.passed)).toBe(true)
})

test('only explicitly requested simultaneous presses can repair an incomplete generated winning prediction',async()=>{
  const prompt='Țin apăsate simultan Stânga și Dreapta 15 tick-uri ca să obțin o încărcare. Q câștigă doar după aceea.'
  const response=chordWire('2d')
  response.composition.tests[2].actions=['left 15','c']
  const {send,body}=provider(response,review)
  const request=prepareCreative(prompt,undefined,[],'2d')
  const result=await generateCreative(request,'mock',send,vi.fn())
  expect(send).toHaveBeenCalledTimes(2)
  expect(body(0).instructions).toContain('Simultaneous controls left+right')
  expect(JSON.parse(body(1).input).previous.join(' ')).toContain('left 15;c')
  const project=result.config.creative!
  const checks=readComposition(project)!.tests
  expect(checks.map(t=>t.actions)).toEqual(['left+right 15','left 15','left+right 15;c'])
  expect(result.playtest.combination?.tests.every(t=>t.passed)).toBe(true)
  for(const t of [
    {actions:'left 14;c',field:'score',value:25},
    {actions:'left 15;c',field:'score',value:30},
    {actions:'left 15;c',field:'score',value:0},
    {actions:'left 15;c',field:'s.lift',value:1},
    {actions:'left 15;c',field:'lost',value:1},
    {actions:'left 15;left 15;c',field:'won',value:1},
  ])expect(chordTrial(project,[{...t,op:'eq'}],'left+right')).toBeUndefined()
})
test('suggests ordered edges and simultaneous holds based on control notation, not game names',()=>{
  expect(inputNotes('Apăs pe rând Sus, Dreapta, Jos pentru a activa codul.').order).toBe('up right down')
  expect(inputNotes('Press Space + E together.').chord).toBe('a+b')
  expect(inputNotes('Input code: left, right, left.').order).toBe('left right left')
  expect(inputNotes('Hold Up and Q at once.').chord).toBe('up+c')
  expect(inputNotes('Do not use left+right.').chord).toBeUndefined()
  expect(inputNotes('Use left and right arrows.').chord).toBeUndefined()
  expect(inputNotes('Press up+a. Now press down+b.').chord).toBeUndefined()
  expect(inputNotes('Apasă Stânga și Dreapta pe rând.').chord).toBeUndefined()
})

function chordWire(format:string,on='left+right',ticks=15,when='s.enabled'){
  const systems=[
    {id:'claim',label:'Claim the reward',dependsOn:['focus'],update:{on:'pressC',when:'s.counter>0',ticks:1,then:['score(s.counter*25);win();']}},
    {id:'focus',label:'Charge the token',dependsOn:['switcher'],update:{on,ticks,when,then:['s.counter++;']}},
    {id:'switcher',label:'Control the power',dependsOn:[],update:{on:'pressB',when:'true',ticks:1,then:['s.enabled=!s.enabled;']}},
  ]
  const tests=[
    {actions:[on+' '+ticks],field:'s.counter',op:'eq',value:1},
    {actions:[on.split('+')[0]+' '+ticks],field:'s.counter',op:'eq',value:0},
    {actions:[on+' '+ticks,'c'],field:'won',op:'eq',value:1},
  ]
  return {...wire(format),init:['s.lift=0;s.counter=0;s.enabled=true;s.held_focus=0;'],composition:{systems,tests,remove:[]}}
}

test.each(['2d','3d'] as const)('%s simultaneous held inputs compile through the public schema and verify the same combined action',async format=>{
  const response=chordWire(format)
  const {send,body}=provider(response,review)
  const request=prepareCreative('Combine two opposite directions to charge a token.',undefined,[],format)
  const result=await generateCreative(request,'mock',send,vi.fn())
  const rules=body(0).text.format.schema.properties.composition.anyOf[1].properties.systems.items.properties.update.properties
  const accepted=new RegExp(rules.on.pattern)
  for(const trigger of ['always','tap','click','pressA','pressUp','right','right+a','left+right+up','a+b+c+up+down+left+right'])expect(accepted.test(trigger)).toBe(true)
  for(const trigger of ['wait','tap+a','a+click','a++b','+right','left+','left+pressA','left+always','up+s.x'])expect(accepted.test(trigger)).toBe(false)
  expect(body(0).instructions).toContain('["up+b 12"]')
  const project=result.config.creative!
  expect(checkProject(project)).toEqual([])
  expect(result.playtest.combination!.tests.map(t=>t.passed)).toEqual([true,true,true])
  const graph=readComposition(project)!
  expect(graph.tests.map(t=>t.actions)).toEqual(['left+right 15','left 15','left+right 15;c'])
  const trials=runInteractions(project,[
    {actions:'left+right 14;left;left+right;c',field:'won',op:'eq',value:0},
    {actions:'left 15;right 15;c',field:'won',op:'eq',value:0},
    {actions:'left+right 14;right;left+right 15;c',field:'score',op:'eq',value:25},
    {actions:'left+right 30;wait;right+left 15;c',field:'score',op:'eq',value:50},
  ])
  expect(trials.map(t=>t.passed)).toEqual([true,true,true,true])
  const [mistake]=runInteractions(project,[{actions:'left 15',field:'s.counter',op:'eq',value:1}])
  expect(mistake.passed).toBe(false)
  expect(mistake.outcome).toContain('Observed 0')
})

test('all chord keys and the prerequisite must stay active, including across a save and resume',()=>{
  const p=applyProgram(chordWire('2d','right+a+up',5),'2d')
  const trial=(actions:string,value:number)=>({actions,field:'s.counter',op:'eq' as const,value})
  const outcomes=runInteractions(p,[
    trial('right+up+a 4;right+up;right+up+a',0),
    trial('right+up+a 4;right+up+a+b;right+up+a 6',0),
    trial('right+up+a 4;right+up+a+b;right+up+a;right+up+a+b;right+up+a 4',1),
    trial('up+right+a 16',1),
  ])
  expect(outcomes.every(t=>t.passed)).toBe(true)
  const sim=createFree(p)
  const keys=packFree(2|4|16)
  for(let i=0;i<4;i++)sim.step(keys)
  const saved=sim.snapshot(),resume=createFree(p,undefined,saved)
  resume.step(keys)
  resume.step(packFree(64))
  expect(resume.state).toMatchObject({score:25,status:'won'})
  const broken=createFree(p,undefined,saved)
  broken.step(packFree(2|16))
  broken.step(keys)
  broken.step(packFree(64))
  expect(broken.state).toMatchObject({score:0,status:'running'})
})

test('a one-tick chord keeps continuous behavior and malformed combinations cannot bypass the guard',()=>{
  const p=applyProgram(chordWire('2d','right+a',1,'s.enabled && (tick<10 || i.up)'),'2d')
  expect(runInteractions(p,[{actions:'a+right 12',field:'s.counter',op:'eq',value:9}])[0].passed).toBe(true)
  for(const on of ['a+a','up+right+up','right+','left+pressA','always+a','tap+right','a+click','left +right','a++b','a+0','up+s.x','left\n','right+up+down+left+a+b+c+a']){
    expect(()=>applyProgram(chordWire('2d',on,1),'2d')).toThrow(/Composition/)
  }
  expect(()=>applyProgram(chordWire('2d','right+a',1,'false)||(true'),'2d')).toThrow(/condition/)
})

test('invalid trigger expressions and impossible holds are rejected',()=>{
  const update={on:'always',when:'true',ticks:30,then:['win();']}
  for(const patch of [{ticks:0},{ticks:1.1},{ticks:55000},{on:'pressB'},{on:'tap'},{on:'x'},{when:'false)){};if((true'}]){
    const system={...systems[2],update:{...update,...patch}}
    expect(()=>applyProgram({...wire(),composition:{systems:[system],remove:[],tests}},'2d')).toThrow(/Composition/)
  }
})

test('Auto handles unfamiliar mechanics and linked rules without knowing a genre name',()=>{
  for(const idea of [prompt,'2D. Sing to cast a shadow then spend it on a riddle','Fiecare șoaptă devine o umbră, apoi umbra aprinde luna.',
    '3D. Echoes stack when you whistle. Spend them to stop a pendulum.']){
    expect(turnBody('session',0,'build',idea).dimension).toBe('creative')
  }
  const hybrid='Combine first person shooter and a rhythm puzzle while a choir changes the gravity.'
  expect(suggestEngine(hybrid)?.format).toBe('3d')
  expect(prepareCreative(hybrid).format).toBe('3d')
  expect(turnBody('session',0,'build',hybrid,undefined,'creative','fps').format).toBe('fps')
  expect(prepareCreative(hybrid,undefined,[],'2d').format).toBe('2d')
})

test.each(['2d','3d'] as const)('%s links producers first, applies simultaneous input and verifies real outcomes',async format=>{
  const {body,send}=provider(wire(format),review)
  const request=prepareCreative(prompt,undefined,[],format)
  const record=vi.fn()
  const result=await generateCreative(request,'mock',send,record)
  expect(body(0).text.format.schema.required).toContain('composition')
  expect(body(0).instructions).toContain('dependsOn')
  expect(body(0)).toMatchObject({reasoning:{effort:'low'},max_output_tokens:5600})
  expect(body(1).reasoning.effort).toBe('none')
  expect(record).toHaveBeenCalledWith({inputTokens:246,outputTokens:400,cachedTokens:0})
  expect(send).toHaveBeenCalledTimes(2)
  const graph=result.playtest.combination!
  expect(graph.mechanics.map(m=>m.id)).toEqual(['musicbox','wind','launch'])
  expect(graph.tests.map(t=>t.passed)).toEqual([true,true,true])
  expect(JSON.parse(body(1).input).combination).toEqual(graph)
  expect(JSON.parse(body(1).input).replayed.slice(0,2)).toEqual([
    {actions:'a+b+c',status:'running',score:0,ticks:1},
    {actions:'a; wait; a+b+c',status:'won',score:30,ticks:3},
  ])
  expect(result.playtest.won).toBe(true)
  expect(readPlaytest(result.playtest)?.combination).toEqual(graph)
  const project=result.config.creative!
  expect(checkProject(JSON.parse(JSON.stringify(project)))).toEqual([])
  const sim=createFree(project)
  sim.step(packFree(16));sim.step();sim.step(packFree(16+32+64))
  expect(sim.state).toMatchObject({score:30,status:'won'})
})

test('partial edit changes one system with no duplicate dispatch or changes to other systems',()=>{
  const p=applyProgram(wire(),'auto')
  const edit=prepareCreative('Make wind cheaper.',creativeWorld(p))
  const base=JSON.parse(JSON.parse(edit.body).input).current
  expect(base.composition.systems.map((s:{id:string})=>s.id)).toEqual(['musicbox','wind','launch'])
  expect(base.modules).toEqual([])
  expect(base.update).toEqual([])
  const changed={...systems[1],update:[systems[1].update[0].replace('note:2','note:1')]}
  const patch={...wire(),draw:[],init:[],composition:{systems:[changed],remove:[],
    tests:[{...tests[0],value:1}]}}
  const next=applyProgram(patch,'2d',p)
  expect(next.scripts.find(f=>f.id==='launch')).toEqual(p.scripts.find(f=>f.id==='launch'))
  expect(next.scripts[1].source.match(/step_wind\(\);/g)).toHaveLength(1)
  expect(runInteractions(next,readComposition(next)!.tests)[0].passed).toBe(true)
  expect(runInteractions(p,readComposition(p)!.tests)[0].outcome).toContain('Observed 0')
  expect(()=>applyProgram({...patch,composition:{systems:[],remove:['wind'],tests:[]}},'2d',p)).toThrow(/Missing dependency/)
  expect(()=>applyProgram({...patch,composition:null},'2d',p)).toThrow(/systems/)
  const manual=structuredClone(p)
  manual.scripts[1].source=manual.scripts[1].source.replace('step_wind();','')
  expect(readComposition(manual)).toBeUndefined()
})

test('accepts normal comparisons in labels and multiline bodies without allowing markup',()=>{
  const input=wire()
  input.composition.systems=systems.map(s=>({...s,label:'Pay >= 2 -> play',update:['// Game rule\n'+s.update[0]]}))
  const graph=readComposition(applyProgram(input,'auto'))
  expect(graph?.systems[0].label).toBe('Pay ≥ 2 → play')
  expect(graph?.systems[0].update[0]).toBe('// Game rule')
})

test('cycles, invalid functions, unreachable dependencies and malformed interaction checks are rejected',()=>{
  for(const selected of [
    [systems[1]], [systems[2],systems[2]], [{...systems[2],id:'init'}],
    [{...systems[2],dependsOn:['musicbox']}],
    [systems[0],{...systems[1],dependsOn:['launch']}],
    [{...systems[2],update:['} function other(){']}],
    [{...systems[2],label:'<a>'}],
  ])expect(()=>applyProgram({...wire(),composition:{systems:selected,remove:[],tests}},'2d')).toThrow(/Composition/)
  expect(()=>applyProgram({...wire(),composition:{systems,remove:[],tests:[{...tests[0],field:'s.missing()'}]}},'2d')).toThrow(/Invalid inputs/)
})

test('reviewer can repair predicted inputs only with measured evidence and the same outcome target',async()=>{
  const initial=wire()
  initial.composition.tests=[{...tests[1],actions:'a 2;b+c'}]
  const judge={...review,retests:[{index:0,test:tests[1]}]}
  const {send,body}=provider(initial,judge)
  const r=await generateCreative(prepareCreative(prompt),'mock',send,vi.fn())
  expect(JSON.parse(body(1).input).combination.tests[0].passed).toBe(false)
  expect(body(1).text.format.schema.required).toContain('retests')
  expect(r.playtest.combination?.tests[0]).toMatchObject({passed:true,actions:tests[1].actions})
  expect(r.playtest).toMatchObject({repaired:false,won:true})
  expect(readComposition(r.config.creative!)?.tests).toEqual([tests[1]])
  expect(r.config.creative?.scripts.slice(2)).toEqual(applyProgram(initial,'2d').scripts.slice(2))
})

const guessedStage={actions:'wait 120',field:'stage',op:'eq',value:2}
const stageTrial=(update:string[]=[],format='2d')=>({...wire(format),update,composition:{systems,tests:[guessedStage,tests[0]],remove:[]}})
const stageReviewer=(test=tests[1])=>({...review,retests:[{index:0,test}]})

test.each(['2d','3d'] as const)('%s can correct an invented idle stage prediction with a verified player win',async format=>{
  const initial=stageTrial([],format)
  const {send,body}=provider(initial,stageReviewer())
  const r=await generateCreative(prepareCreative(prompt,undefined,[],format),'mock',send,vi.fn())
  expect(send).toHaveBeenCalledTimes(2)
  expect(body(1).instructions).toContain('provisional builder test index 0')
  expect(JSON.parse(body(1).input).combination.tests[0]).toMatchObject({passed:false,ticks:120,field:'stage'})
  expect(r.playtest.combination?.tests[0]).toMatchObject({passed:true,actions:tests[1].actions,field:'won'})
  expect(r.playtest.checks.some(c=>c.evidence.includes('Waiting alone did not win'))).toBe(true)
  expect(readComposition(r.config.creative!)?.tests).toEqual([tests[1],tests[0]])
  expect(r.config.creative?.scripts.slice(2)).toEqual(applyProgram(initial,format).scripts.slice(2))
})

test('an actual level transition can be replayed with measured timing while keeping the original stage target',async()=>{
  const {send,body}=provider(stageTrial(['if(tick===131)stage(2);']),stageReviewer({...guessedStage,actions:'wait 131'}))
  const r=await generateCreative(prepareCreative(prompt+' Două niveluri.'),'mock',send,vi.fn())
  expect(JSON.parse(body(1).input).previous.join(' ')).toContain('wait 131')
  expect(readComposition(r.config.creative!)?.tests[0]).toEqual({...guessedStage,actions:'wait 131'})
})

test.each([
  ['a requested stage','Adaugă două niveluri.',stageTrial(),stageReviewer()],
  ['an exact deadline','Treci la etapa 2 după 120 ticks.',stageTrial(['if(tick===131)stage(2);']),stageReviewer({...guessedStage,actions:'wait 131'})],
  ['a stage which exists but is unreachable','',stageTrial(['if(tick<0)stage(2);']),stageReviewer()],
  ['a passive win','',stageTrial(['if(tick===121)win();']),stageReviewer({...tests[1],actions:'right 121'})],
  ['a reduced target','',stageTrial(),stageReviewer({...guessedStage,value:1})],
  ['an unsuccessful replay','',stageTrial(),stageReviewer({...tests[1],actions:'a'})],
  ['an unverified requirement','',stageTrial(),{...stageReviewer(),checks:[{...review.checks[0],status:'unverified'}]}],
  ['no independent approval','',stageTrial(),review],
] as const)('a stage test remains binding for %s',async(_,history,initial,judge)=>{
  const {send}=provider(initial,judge,initial)
  const request=prepareCreative(prompt,undefined,history?[{role:'user',text:history}]:[])
  await expect(generateCreative(request,'mock',send,vi.fn())).rejects.toThrow(/interaction\|stage\|wait 120\|Observed 1/)
})

const chasePrompt='A 3D chase. Change lanes to dodge the pack and reach the gate.'
const predictedWin={...tests[1],actions:'left;wait 120'}
const otherRoute={...tests[0],actions:'right'}
const evade={...predictedWin,actions:'left;wait 76;right;wait 43'}
function chaseTrial(update=[
  'if(i.left)s.start=1;if(i.right&&s.start&&tick>=75)s.safe=1;',
  'if(tick===90&&!s.safe)lose();if(tick===116&&s.safe)win();',
]){
  const trial=stageTrial(update,'3d')
  trial.init.push('s.safe=0;s.start=0;')
  trial.composition.tests=[predictedWin,otherRoute]
  return trial
}
test('a losing opening can be corrected before impact without another generation or a changed victory target',async()=>{
  const initial=chaseTrial()
  const {send,body}=provider(initial,stageReviewer(evade))
  const r=await generateCreative(prepareCreative(chasePrompt,undefined,[],'3d'),'mock',send,vi.fn())
  expect(send).toHaveBeenCalledTimes(2)
  const evidence=JSON.parse(body(1).input)
  expect(evidence.combination.tests[0]).toMatchObject({passed:false,ticks:90,field:'won'})
  expect(evidence.previous.join(' ')).toContain('["left","wait 76","right","wait 43"]')
  expect(readComposition(r.config.creative!)?.tests).toEqual([evade,otherRoute])
  expect(r.playtest).toMatchObject({won:true,repaired:false})
  expect(r.playtest.checks.some(c=>c.evidence.includes('Waiting alone did not win'))).toBe(true)
})
test('a measured forward win preserves the idle opening of the probe on replay',async()=>{
  const initial=chaseTrial(['if(i.up&&tick===45)win();if(tick===90)lose();'])
  const forward={...predictedWin,actions:'wait 12;up 33'}
  const {send,body}=provider(initial,stageReviewer(forward))
  const r=await generateCreative(prepareCreative(chasePrompt,undefined,[],'3d'),'mock',send,vi.fn())
  expect(JSON.parse(body(1).input).previous.join(' ')).toContain('["wait 12","up 33"]')
  expect(readComposition(r.config.creative!)?.tests[0]).toEqual(forward)
})
test('a second failed check blocks a guessed evasive route even when both replacements could pass',async()=>{
  const trial=chaseTrial()
  trial.composition.tests[1]={actions:'right;wait 120',field:'running',op:'eq',value:1}
  const judge={...review,retests:[{index:0,test:evade},{index:1,test:{...trial.composition.tests[1],actions:'right'}}]}
  const {send,body}=provider(trial,judge,trial)
  await expect(generateCreative(prepareCreative(chasePrompt,undefined,[],'3d'),'mock',send,vi.fn()))
    .rejects.toThrow(/interaction\|won\|left;wait 120\|Observed 0/)
  expect(JSON.parse(body(1).input).previous.join(' ')).not.toContain('Candidate retest')
})
test.each([
  ['no independent approval','',chaseTrial(),review],
  ['a fixed time','Win in exactly 120 ticks.',chaseTrial(),stageReviewer(evade)],
  ['prescribed inputs','Doar stânga.',chaseTrial(),stageReviewer(evade)],
  ['a win also reached by idle','',chaseTrial(['if(i.left)s.start=1;if(i.right&&tick>70)s.safe=1;if(tick===90&&s.start&&!s.safe)lose();if(tick===116)win();']),stageReviewer(evade)],
  ['a different goal','',chaseTrial(),stageReviewer({...evade,field:'running',actions:'right'})],
] as const)('a corrected 3D route is not accepted with %s',async(_,extra,initial,judge)=>{
  const {send}=provider(initial,judge,initial)
  await expect(generateCreative(prepareCreative(chasePrompt+extra,undefined,[],'3d'),'mock',send,vi.fn()))
    .rejects.toThrow(/interaction\|won\|left;wait 120\|Observed 0/)
})

test('repair keeps the original interaction checks even when the model replaces them',async()=>{
  const broken=wire()
  broken.composition.systems=systems.map(s=>s.id==='wind'?{...s,update:[s.update[0].replace('note:2','note:3')]}:s)
  const fixed=wire()
  fixed.composition.tests=[tests[0]]
  const {send,body}=provider(broken,{...review,retests:[{index:1,test:{...tests[1],value:0}}]},fixed,review)
  const r=await generateCreative(prepareCreative(prompt),'mock',send,vi.fn())
  expect(JSON.parse(body(2).input).repair.diagnostic).toContain('a; wait; a+b+c')
  expect(JSON.parse(body(1).input).previous.join(' ')).toContain('s.bag.note=0→1')
  expect(JSON.parse(body(2).input).repair.diagnostic).toContain('group@tick')
  expect(JSON.stringify(r.playtest)).not.toContain('group@tick')
  expect(r.playtest).toMatchObject({repaired:true,repairReason:'simulation',won:true})
  expect(r.playtest.combination!.tests).toHaveLength(3)
  expect(readComposition(r.config.creative!)!.tests).toEqual(tests)
  const bypass=provider(broken,review,{...broken,composition:null})
  await expect(generateCreative(prepareCreative(prompt),'mock',bypass.send,vi.fn())).rejects.toThrow(/interaction\|won\|a; wait; a\+b\+c\|Observed 0/)
})
