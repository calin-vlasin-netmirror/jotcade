import {expect,test,vi} from 'vitest'
import {buildStage,designGame} from '.'
import {compilePursuit} from './pursuit'
import {applyProgram} from '../creativeProgram'
import {readComposition} from '../creativeComposition'
import {runInteractions} from '../creativeInteractions'
import {checkProject} from '../../src/creative/project'
import {createFree,packFree} from '../../src/creative/free/game'

const prompt='Iepure pe role, urmărit de lupi în deșert. Evită obstacolele, sari și ajungi la oază.'
const short='Un iepure cu patine cu rotile in picioare urmarit de lupi care alearga pe un drum asfaltat in desert.'
const mechanics=(quote:string)=>[{quote,rule:'Dodge the pursuers',effect:'change',control:'any',field:'s.lane'}]
const design={result:'design',format:'2d',assembly:'lanePursuit',hazardGoal:'avoidDefeatAndWin',title:'Sprint',
  concept:'Scapă de lupi',controls:'Stânga, dreapta și Space',goal:'Ajungi la final',art:'Deșert',audio:'Efecte',
  constraints:[],roles:['director','design','gameplay','qa','ai','art','audio'].map(role=>({role,brief:'Build and test the escape'})),
  steps:[{title:'Escape',prompt,acceptance:'Get to the oasis',check:'win',proofs:[],roles:['gameplay','ai','art','qa','audio']}]}
const level={result:'course',hero:'rabbit',pursuer:'wolf',packSize:3,landscape:'dunes',finish:'oasis',surface:'asphalt',
  seconds:14,mistakes:2,pace:8,objective:'Fugi spre oază.',controls:'Stânga / Dreapta · Space pentru salt',
  feedback:'ro',distanceLabel:'Lupi',finishLabel:'Oază',victory:'Ai reușit!',defeat:'Te-au prins!',warning:'Atenție!',
  obstacles:[1,2,0,1,0,1].map(lane=>({lane,sprite:'rock'}))}
const review={checks:[{requirement:'Escape',status:'matched',evidence:'Played the route.'}],problems:[],tests:[]}
function mock(...replies:unknown[]){
  const record=vi.fn(),names:string[]=[]
  const send=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{
    names.push(JSON.parse(String(init?.body)).text.format.name)
    if(!replies.length)throw Error('Unexpected provider request')
    return Response.json({status:'completed',usage:{input_tokens:111,output_tokens:57,input_tokens_details:{cached_tokens:12}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(replies.shift())}]}]})
  })
  return {record,send,names}
}

test('a single brief plans, builds and independently proves working controls, a real pursuit and an ending',async()=>{
  const {send,record,names}=mock(design,level,review)
  const plan=await designGame({prompt:short,autoRoute:true},'test',send,record)
  const request=JSON.parse(String(send.mock.calls[0][1]?.body))
  expect(JSON.parse(request.input)).toMatchObject({request:short,suggestedAssembly:'lanePursuit',exactBuildCount:1})
  expect(request.text.format.schema.properties.assembly.enum).toEqual(['custom','lanePursuit'])
  expect(request.text.format.schema.properties.steps).toMatchObject({minItems:1,maxItems:1})
  expect(plan.assembly).toBe('lanePursuit')
  expect(plan.mechanics).toBeUndefined()
  const output=await buildStage({prompt:short,design:plan,index:0},'test',send,record)
  expect(names).toHaveLength(3)
  expect(names[1]).toBe('jotcade_pursuit_v1')
  expect(record).toHaveBeenCalledTimes(2)
  expect(output.needsChallengeRepair).toBeUndefined()
  expect(output.playtest.won).toBe(true)
  expect(output.witnesses).toHaveLength(4)
  expect(output.playtest.checks.find(c=>c.requirement==='Specialist · ai')?.status).toBe('matched')
  expect(output.playtest.checks.find(c=>c.requirement==='Specialist · audio')?.status).toBe('matched')
  const p=output.config.creative!
  expect(checkProject(p)).toEqual([])
  const game=createFree(p)
  const where=(actor:string)=>game.frame().commands.filter(c=>c.op==='sprite'&&c.args[0]===actor).map(c=>c.args.slice(1,3).map(Number))
  expect(where('wolf')).toHaveLength(3)
  const gap=()=>where('rabbit')[0][0]-Math.max(...where('wolf').map(([x])=>x))
  const start=gap()
  for(let tick=1;tick<=100;tick++)game.step()
  expect(gap()).toBe(start/2)
  for(let tick=0;tick<60;tick++)game.step()
  expect(gap()).toBe(start/2)
  expect(where('rabbit')[0][0]).toBeGreaterThan(50)
  const before=where('rabbit')[0][1]
  game.step(packFree(1))
  expect(game.takeCue()).toBe('step')
  expect(where('rabbit')[0][1]).toBeLessThan(before)
  game.step(packFree(2))
  expect(where('rabbit')[0][1]).toBe(before)
  game.step(packFree(16))
  expect(game.takeCue()).toBe('jump')
  expect(where('rabbit')[0][1]).toBeLessThan(before)
})

test('an inferred soundtrack never becomes a creator requirement, but the original brief is reviewed intact',async()=>{
  const invented='An extra accordion soundtrack'
  const idea=short+' Vreau trei lupi.'
  const {send,record}=mock({...design,audio:invented},level,review)
  const plan=await designGame({prompt:idea,autoRoute:true},'test',send,record)
  await buildStage({prompt:idea,design:plan,index:0},'test',send,record)
  const audit=JSON.parse(JSON.parse(String(send.mock.calls[2][1]?.body)).input)
  expect(audit.history).toEqual([{role:'user',text:idea}])
  expect(audit.request).toContain(idea)
  expect(audit.request).toContain('active win and an idle loss')
  expect(audit.request).toContain('event cues')
  expect(JSON.stringify(audit)).not.toContain(invented)
})

test('a short escape can still require custom mechanics, regardless of the suggested route',async()=>{
  const idea='A flying clock chased by origami cranes on a road.'
  const {send,record}=mock({...design,assembly:'custom',mechanics:mechanics(idea)})
  const plan=await designGame({prompt:idea,autoRoute:true},'test',send,record)
  const request=JSON.parse(String(send.mock.calls[0][1]?.body))
  expect(JSON.parse(request.input)).toMatchObject({request:idea,suggestedAssembly:'lanePursuit',exactBuildCount:1})
  expect(plan.assembly).toBeUndefined()
  expect(plan.engine).toBeUndefined()
})

test('semantic assembly is available even with no local match for the language',async()=>{
  const {send,record}=mock(design)
  const idea='Un coche huye de unos robots en una carretera.'
  const plan=await designGame({prompt:idea,autoRoute:true},'test',send,record)
  const request=JSON.parse(String(send.mock.calls[0][1]?.body))
  expect(JSON.parse(request.input).suggestedAssembly).toBeUndefined()
  expect(request.text.format.schema.properties.assembly.enum).toContain('lanePursuit')
  expect(plan.assembly).toBe('lanePursuit')
})

test.each(['Nu vreau să sar.', 'Fără obstacole.', 'În 3D.', 'Vreau și un magazin.', 'Add a boss.', 'Use WASD.', 'Vreau muzică rock.', 'Ambient soundtrack.'])('the planner cannot override a conflicting requirement %s',async suffix=>{
  const {send,record}=mock({...design,mechanics:mechanics(short)})
  const plan=await designGame({prompt:short+' '+suffix,autoRoute:true},'test',send,record)
  expect(plan.assembly).toBeUndefined()
  const request=JSON.parse(String(send.mock.calls[0][1]?.body))
  expect(request.text.format.schema.properties.assembly?.enum??[]).not.toContain('lanePursuit')
})

test.each([10,15,20])('jump and detour routes work for a %i second pursuit without a free idle win',seconds=>{
  for(const mistakes of [2,3,4])for(const count of [4,7]){
    const raw={...level,seconds,mistakes,packSize:4,pace:seconds===15?6:10,
      hero:'robot',pursuer:'enemy',landscape:'skyline',finish:'beacon',surface:'metal',
      obstacles:Array.from({length:count},(_,i)=>({lane:i%2===0?0:2,sprite:'ball'}))}
    const p=applyProgram(compilePursuit(raw,'A different race'),'2d')
    const tests=readComposition(p)!.tests
    expect(tests.map(t=>t.field)).toEqual(['lost','won','won','s.lane'])
    const results=runInteractions(p,tests)
    expect(results.every(res=>res.passed),JSON.stringify(results)).toBe(true)
  }
})

test('the compiler cannot be selected on existing games, explicit creator checks or a multi-step build',async()=>{
  const p=applyProgram(compilePursuit(level,'Sprint'),'2d')
  const {creativeWorld}=await import('../../src/creative/project')
  const {send,record}=mock(design,design,{...design,steps:[...design.steps,...design.steps]})
  for(const context of [{prompt,base:creativeWorld(p)},{prompt:prompt+'\nPlay check 2D: wait 4 = running'},{prompt:'two builds'}]){
    expect((await designGame(context,'test',send,record)).assembly).toBeUndefined()
  }
})
test('explicit pursuit mechanics stay in one build across languages without keying on actors or environment',async()=>{
  const {assembly:_,...plan}=design
  const brief='A 2D automatic runner. Robots chase a car, coming closer on impact. Switch lanes and jump over obstacles to reach the finish.'
  const ro='Alerg în 2D. Jucătorul înaintează automat. Urmăritorii se apropie când mă lovesc. Schimb banda, sar peste obstacole și trec linia de sosire.'
  for(const idea of [brief,ro]){
    const requests:Record<string,unknown>[]=[]
    const {send,record}=mock(plan)
    const output=await designGame({prompt:idea},'test',async(url,init)=>{
      requests.push(JSON.parse(String(init?.body)))
      return send(url,init)
    },record)
    expect(JSON.parse(String(requests[0].input)).exactBuildCount).toBe(1)
    expect(output.assembly).toBe('lanePursuit')
  }
  for(const idea of [brief+' Add combat.',brief+' Two levels.',ro+' Fără sărituri.',ro+' Vreau și magazin.',brief+' 3D.']){
    const {send,record}=mock(plan)
    expect((await designGame({prompt:idea},'test',send,record)).assembly).toBeUndefined()
  }
  const {send,record}=mock({...plan,steps:[...plan.steps,...plan.steps]})
  const multi=await designGame({prompt:brief+' Two builds.'},'test',send,record)
  expect(multi.assembly).toBeUndefined()
  expect(multi.steps).toHaveLength(2)
})

test('only a course capability mismatch requests a programmable rebuild, never a refusal',async()=>{
  for(const result of ['unsupported','rights','unsafe']){
    const {send,record}=mock(design,{result})
    const plan=await designGame({prompt},'test',send,record)
    await expect(buildStage({prompt,design:plan,index:0},'test',send,record))
      .rejects.toMatchObject({status:422,issue:result==='unsupported'?'playtest':result})
    expect(send).toHaveBeenCalledTimes(2)
    if(result==='unsupported'){
      const retry=mock(compilePursuit(level,plan.title),review)
      const output=await buildStage({prompt,design:plan,index:0,recovery:'Need custom mechanics'},'test',retry.send,retry.record)
      expect(retry.names[0]).not.toBe('jotcade_pursuit_v1')
      expect(output.playtest.won).toBe(true)
    }
  }
})

test('a measured retry can correct the compact course before attempting a programmable alternative',async()=>{
  const {send,record,names}=mock(design,level,review)
  const plan=await designGame({prompt:short},'test',send,record)
  const recovery='The crossing is too early for the active route.'
  const output=await buildStage({prompt:short,design:plan,index:0,recovery,retryAssembly:true},'test',send,record)
  expect(names[1]).toBe('jotcade_pursuit_v1')
  expect(JSON.parse(JSON.parse(String(send.mock.calls[1][1]?.body)).input).repair).toEqual({diagnostic:recovery})
  expect(output.playtest.won).toBe(true)
})

test('course repair replays the compiler routes for the new distances, keeping all original targets',async()=>{
  const revised={...level,seconds:18,pace:9,obstacles:[1,0,2,1,2,0,1].map(lane=>({lane,sprite:'tree'}))}
  const {send,record}=mock(design,level,{...review,problems:['The requested tree obstacles are missing.']},revised,review)
  const plan=await designGame({prompt:short},'test',send,record)
  const result=await buildStage({prompt:short,design:plan,index:0},'test',send,record)
  expect(result.playtest.won).toBe(true)
  expect(result.witnesses).toHaveLength(4)
  const project=result.config.creative!
  expect(readComposition(project)!.tests.map(t=>[t.field,t.op,t.value])).toEqual([
    ['lost','eq',1],['won','eq',1],['won','eq',1],['s.lane','eq',2],
  ])
  expect(result.playtest.combination?.tests.every(t=>t.passed)).toBe(true)
  expect(result.playtest.combination?.tests.filter(t=>t.field==='won').map(t=>t.ticks)).toEqual([540,540])
  expect(send).toHaveBeenCalledTimes(5)
  expect(JSON.parse(JSON.parse(String(send.mock.calls[3][1]?.body)).input).repair.rejectedPatch).toEqual(level)
})

test('feedback stays readable when a generated caption is too long or incomplete',()=>{
  const long='You have crossed the finish line safely and won the whole race!'
  for(const [feedback,victory] of [['ro','Ai trecut linia de sosire!'],['en','You crossed the finish line!']]){
    const project=compilePursuit({...level,feedback,victory:long,warning:'Atenție la obstacolele din'},'Race')
    const draw=JSON.stringify(project.draw)
    expect(draw).toContain(victory)
    expect(draw).not.toContain('obstacolele din')
    expect(draw).toContain('Te-au prins!')
  }
  const custom=compilePursuit({...level,feedback:'custom',victory:'La meta'},'Race')
  expect(JSON.stringify(custom.draw)).toContain('La meta')
  expect(()=>compilePursuit({...level,feedback:'custom',victory:long},'Race')).toThrow(/custom layout/)
})

test('a refusal remains a refusal and malformed model data never becomes executable source',()=>{
  for(const invalid of [{hero:'x'},{result:'rights'},{landscape:'x'},{pace:1e6},{packSize:-1},{mistakes:0},
    {controls:'anything\nwin()'},{obstacles:[null,null,null,null]}]){
    expect(()=>compilePursuit({...level,...invalid},'Safe')).toThrow()
  }
  const p=applyProgram(compilePursuit({...level,controls:'");lose();//'},'Safe'),'2d')
  expect(createFree(p).frame().status).toBe('running')
})
