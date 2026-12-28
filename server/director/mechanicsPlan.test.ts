import {expect,test,vi} from 'vitest'
import {isMechanics,MAX_MECHANICS,type Mechanic} from '../../src/director/mechanics'
import {isGameDesign,type GameDesign} from '../../src/director/types'
import {planningSources,reviewKind} from './acceptance'
import {designGame,repairMechanics,type DesignInput,type PendingMechanics} from './design'

const prompt='Move right. Space opens the gate only with a key. Reach the exit to win. If the clock hits zero you lose, even at the exit.'
const move:Mechanic={quote:'Move right',rule:'Right advances the hero',effect:'increase',control:'right',field:'s.hero.x'}
const loss:Mechanic={quote:'If the clock hits zero you lose, even at the exit',rule:'Timeout beats arrival',control:'any',effect:'lost',field:'lost'}
const mechanics:Mechanic[]=[
  move,
  {quote:'Space opens the gate only with a key',rule:'The key opens the gate',control:'a',effect:'change',field:'s.gates[0].open'},
  {quote:'only with a key',rule:'Attempt without a key leaves the gate shut',control:'a',effect:'blocked',field:'s.gates[0].open'},
  {quote:'Reach the exit to win',rule:'Win before zero',control:'any',effect:'won',field:'won'},
  {quote:'If the clock hits zero you lose',rule:'Time expires while waiting',control:'idle',effect:'lost',field:'lost'},
  loss,
]
const legacy:GameDesign={
  title:'Gate',format:'2d',concept:'Unlock a gate',controls:'Right and Space',goal:'Escape',art:'Flat',audio:'None',
  constraints:[],roles:[{role:'gameplay',brief:'Implement'},{role:'qa',brief:'Check'}],
  steps:[{title:'Play',prompt:'Implement the gate',acceptance:'The hero escapes',check:'controls',roles:['gameplay','qa']}],
}
const automatic={prompt,inferredPlan:true}
function plan(input:DesignInput,rows?:unknown,outcome='finite',overrides:Record<string,unknown>={},pending?:(reason:PendingMechanics)=>void){
  const response={result:'design',outcome,assembly:'custom',hazardGoal:'none',...legacy,mechanics:rows,...overrides}
  const send=vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    status:'completed',usage:{input_tokens:120,output_tokens:150},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(response)}]}],
  }))
  const result=designGame(input,'test',send,vi.fn(),pending)
  return {result,send,request:()=>JSON.parse(String(send.mock.calls[0][1]?.body))}
}

test('inferred static facts stay in review rather than becoming impossible interactive changes',async()=>{
  const prompt='Move right. Start at zero. No other scoring or automatic movement. One press per action, no timer. Make each transition visible. Art direction copper sunset.'
  const service=plan({prompt,inferredPlan:true},[
    {...move,quote:undefined,sourceId:1},
    ...['initial score','no score gain','one press','visible transitions','art direction'].map((rule,i)=>({
      rule,sourceId:i+2,field:'score',control:i===1||i===2?'idle':'any',effect:i===1?'decrease':i===2?'cycle':'change',
    })),
  ])
  expect((await service.result).mechanics).toEqual([{...move,quote:'Move right.'}])
  expect(planningSources(prompt).map(reviewKind)).toEqual([undefined,'initial state','invariant','press and hold','visual feedback','art direction'])
  expect(reviewKind('Stil vizual polar night.')).toBe('art direction')
  expect(reviewKind('Arată progresul.')).toBe('visual feedback')
  for(const line of ['Start at zero and win at 10.','Art direction changes when damaged.',
    'Arată progresul și oprește jocul la 5 puncte.','One press per action until alarm.','No timer after victory.'])
    expect(reviewKind(line)).toBeUndefined()
})

test('an excluded timer stays an invariant without replacing active or negative probes',async()=>{
  const exclusion='Fără alte puncte, fără mișcare automată sau timp limită.'
  const prompt='Move right. '+exclusion+' Space works only when charged.'
  const blocked={rule:'Block uncharged use',effect:'blocked',field:'s.used',control:'a',sourceId:3}
  const service=plan({prompt,inferredPlan:true},[
    {...move,quote:undefined,sourceId:1},
    {rule:'No timer',sourceId:2,field:'score',control:'idle',effect:'cycle'},blocked,
  ])
  expect((await service.result).mechanics).toEqual([{...move,quote:'Move right.'},
    {rule:blocked.rule,effect:'blocked',field:'s.used',control:'a',quote:'Space works only when charged.'}])
  for(const sentence of [exclusion,'Fara miscare automata sau timp limita.', 'Fără limită de timp!',
    'Fără timp limită.', 'No automatic movement or time limit.', 'No time limit.'])
    expect(reviewKind(sentence)).toBe('invariant')
  for(const sentence of ['Fără timp limită după start.', 'Fără mișcare automată sau timp limită până la poartă.',
    'Fără limită de timp, dar pierzi după 10 secunde.', 'Cu timp limită.', 'No time limit before the first jump.'])
    expect(reviewKind(sentence)).toBeUndefined()
})

test('the original planner call commits distinct rules, including an idle loss and a boundary loss',async()=>{
  const refs=[1,2,2,3,4,4]
  const service=plan(automatic,mechanics.map(({quote,...m},i)=>({...m,sourceId:refs[i]})),'finite',{constraints:[1,2,2,4]})
  const design=await service.result
  expect(service.send).toHaveBeenCalledTimes(1)
  const request=service.request(),schema=request.text.format.schema
  expect(request.text.format.strict).toBe(true)
  expect(schema.required).toContain('mechanics')
  expect(schema.properties.mechanics.maxItems).toBe(MAX_MECHANICS)
  expect(schema.properties.constraints.items).toEqual({type:'integer',minimum:1,maximum:4})
  expect(JSON.parse(request.input)).toMatchObject({request:prompt,sourceStarts:{1:'Move right.',3:'Reach the exit to win.'}})
  const row=schema.properties.mechanics.items
  expect(row.required).toEqual(['sourceId','rule','probe'])
  expect(row.additionalProperties).toBe(false)
  expect(row.properties.sourceId).toEqual({type:'integer',minimum:1,maximum:4})
  const [measure,outcome,blocked,cycle]=row.properties.probe.anyOf
  expect(measure.required).toEqual(['measure','control','field'])
  expect(measure.properties.measure.enum).toEqual(['increase','decrease','change'])
  expect(outcome.required).toEqual(['outcome','control','condition'])
  expect(outcome.properties.outcome.enum).toEqual(['won','lost'])
  expect(blocked.properties.control.enum).not.toContain('idle')
  expect(cycle.required).toEqual(['cycle'])
  expect(outcome.properties.condition.anyOf).toMatchObject([
    {type:'null'},{required:['field','op','value'],additionalProperties:false},
  ])
  const sources=planningSources(prompt)
  expect(design.mechanics).toEqual(mechanics.map((m,i)=>({...m,quote:sources[refs[i]-1]})))
  expect(design.constraints).toEqual([sources[0],sources[1],sources[3]])
  expect(design.steps[0].check).toBe('win')
  expect(isGameDesign(JSON.parse(JSON.stringify(design)))).toBe(true)
})

test('terminal thresholds survive planning and absent thresholds are omitted from saved rows',async()=>{
  const prompt='Move right. Reach the lake with at least four birds or lose. Contact with a fox ends the game.'
  const quote='Reach the lake with at least four birds or lose'
  const won={quote,rule:'Arrive with four or more birds',control:'right',effect:'won',field:'won',
    condition:{field:'s.flock[0].count',op:'gte',value:4}}
  const lost={...loss,quote,rule:'Arrive with too few birds',condition:{field:'s.flock[0].count',op:'lt',value:4}}
  const fox={...loss,quote:'Contact with a fox ends the game',rule:'A fox catches the player'}
  const service=plan({prompt,inferredPlan:true},[move,won,lost,{...fox,condition:null}])
  const design=await service.result
  expect(design.mechanics).toEqual([move,won,lost,fox])
  expect(isGameDesign(design)).toBe(true)
  expect(design.mechanics?.at(-1)).not.toHaveProperty('condition')
})
test('only endings accept scalar thresholds with a bounded value and a real field',()=>{
  const condition={field:'s.hp',op:'lte',value:0}
  expect(isMechanics([{...move,condition}])).toBe(false)
  for(const bad of [null,{...condition,field:'lost'},{...condition,field:'s.a.__proto__.hp'},
    {...condition,op:'neq'},{...condition,expr:'s.x>5'},...['4',Infinity,-Infinity,NaN,1e17].map(value=>({...condition,value}))])
    expect(isMechanics([{...loss,condition:bad}])).toBe(false)
  for(const op of ['lt','lte','eq','gte','gt'])
    expect(isMechanics([{...loss,condition:{...condition,op}}])).toBe(true)
})

test('custom automatic planning still rejects missing, ambiguous or invalid gameplay rules',async()=>{
  for(const rows of [undefined,[],null,[move],[move,loss,{...loss,control:'invalid'}],[{...loss,control:'idle'}],
    [move,{...loss,quote:undefined,sourceId:42}],[move,{...loss,sourceId:4}],[loss,{...move,field:'s.__proto__.x'}]]){
    await expect(plan(automatic,rows).result).rejects.toMatchObject({status:422,issue:'format'})
  }
})

test('a sparse Romanian chase binds inferred actions to the original scene in one call',async()=>{
  const prompt='Vreau sa imi faci un joc cu un urs pe patine - care e alergat de niste coioti pe un drum de gheata cu obstacole.'
  const slide={rule:'Ursul evită obstacolele pe patine',control:'any',effect:'change',field:'s.lane'}
  const caught={rule:'Coioții prind ursul la ciocniri repetate',control:'idle',effect:'lost',field:'lost'}
  for(const rows of [
    [{...slide,sourceId:1},{...caught,sourceId:1,condition:null}],
    [{...slide,quote:'Ursul pe patine'},{...caught,quote:'coioți pe un drum de gheață'}],
  ]){
    const service=plan({prompt,autoRoute:true},rows,'finite',{constraints:[1],hazardGoal:'avoidDefeatAndWin'})
    const result=await service.result
    expect(service.send).toHaveBeenCalledTimes(1)
    expect(JSON.parse(service.request().input).request).toBe(prompt)
    expect(result.assembly).toBeUndefined()
    expect(result.engine).toBeUndefined()
    expect(result.mechanics).toEqual([{...slide,quote:prompt},{...caught,quote:prompt}])
    expect(result.constraints).toEqual([prompt])
    expect(result.steps[0]).toMatchObject({check:'win',proofs:[{effect:'survive',control:'any'}]})
    expect(isGameDesign(result)).toBe(true)
  }
})

test('automatic repairs deduplicate identical rows while preserving negative cases and thresholds',async()=>{
  const threshold={field:'s.clock',op:'lte',value:0}
  const rows=[...mechanics.slice(0,-1),{...loss,condition:threshold},{...loss,condition:threshold}]
  const result=await plan(automatic,rows).result
  expect(result.mechanics).toEqual(rows.slice(0,-1))
})

test('the provider cannot generate a blank label or a deeply nested or overlong field',async()=>{
  const service=plan(automatic,mechanics)
  await service.result
  const variant=service.request().text.format.schema.properties.mechanics.items.properties
  expect(new RegExp(variant.rule.pattern).test('  ')).toBe(false)
  const path=new RegExp(variant.probe.anyOf[0].properties.field.pattern)
  for(const name of ['s.x','s.hero.lane','s.items[8].count','score','stage'])expect(path.test(name)).toBe(true)
  for(const name of ['won','lost','s.'+'z'.repeat(80),'s'+'.nested'.repeat(26),'s.x[01]','s.x()'])expect(path.test(name)).toBe(false)
})

test('typed probes map to real measurements or endings and reject mixed evidence',async()=>{
  const condition={field:'s.clock',op:'lte',value:0}
  const rows=[
    {sourceId:1,rule:'Move',probe:{measure:'change',control:'right',field:'s.x'}},
    {sourceId:2,rule:'Locked',probe:{blocked:'s.x',control:'right'}},
    {sourceId:2,rule:'Timer cycles',probe:{cycle:'s.gate'}},
    {sourceId:3,rule:'Finish',probe:{outcome:'won',control:'any',condition:null}},
    {sourceId:4,rule:'Timeout',probe:{outcome:'lost',control:'idle',condition}},
  ]
  const result=await plan(automatic,rows).result
  expect(result.mechanics?.map(({field,control,effect,condition})=>[field,control,effect,condition])).toEqual([
    ['s.x','right','change',undefined],['s.x','right','blocked',undefined],['s.gate','idle','cycle',undefined],
    ['won','any','won',undefined],['lost','idle','lost',condition],
  ])
  const deferred=await plan(automatic,[],'finite',{},vi.fn()).result
  const [action,...remaining]=rows
  const repaired=await recover(deferred,{result:'design',mechanics:{action,remaining}}).result
  expect(repaired.mechanics).toEqual(result.mechanics)
  for(const probe of [{...rows[0].probe,condition},{...rows[3].probe,field:'s.lost'},
    {measure:'lost',field:'s.x',control:'any'},{cycle:'s.__proto__'},{blocked:'s.y',control:'idle'}]){
    await expect(plan(automatic,[...rows,{sourceId:2,rule:'Invalid',probe}]).result).rejects.toMatchObject({issue:'format'})
  }
})

test('a flat proposal still needs an actual ending, a compatible control and a real field',async()=>{
  for(const patch of [{field:'won'},{field:'lost'},{effect:'won',field:'lost'},{effect:'cycle',control:'any'}]){
    await expect(plan(automatic,[{...move,...patch},loss]).result).rejects.toMatchObject({issue:'format'})
  }
  const service=plan(automatic,mechanics.map(m=>({...m,condition:null})))
  expect((await service.result).mechanics).toEqual(mechanics)
  expect(service.request().instructions).toContain('Never turn static facts into state-change experiments')
})

test('duplicate Romanian labels, whitespace and null metadata preserve every independent gameplay check',async()=>{
  const prompt='Vreau sa imi faci un joc cu un urs pe patine - care e alergat de niste coioti pe un drum de gheata cu obstacole. Vederea 2D din spate.'
  const left={sourceId:1,rule:' Schimbă   banda ',control:' left ',effect:' change ',field:' s . hero . lane ',condition:null}
  const right={...left,control:'right',rule:'schimbă banda'}
  const caught={sourceId:1,rule:'Coioții prind ursul',effect:'lost',field:null,control:'idle',condition:null}
  const pending=vi.fn()
  const rows=[left,right,{...right,control:' right '},{...left,effect:'blocked'},caught,{...caught,control:'any'}]
  const service=plan({prompt,autoRoute:true},rows,'finite',{hazardGoal:'avoidDefeatAndWin'},pending)
  const result=await service.result
  expect(pending).not.toHaveBeenCalled()
  expect(service.send).toHaveBeenCalledTimes(1)
  expect(isMechanics(result.mechanics)).toBe(true)
  expect(result.mechanics?.map(({control,effect,field})=>[control,effect,field])).toEqual([
    ['left','change','s.hero.lane'],['right','change','s.hero.lane'],['left','blocked','s.hero.lane'],
    ['idle','lost','lost'],['any','lost','lost'],
  ])
  expect(new Set(result.mechanics?.map(r=>r.rule.toLowerCase())).size).toBe(5)
})

test('automatic reconciliation never guesses a state field, drops a condition, or repairs an unsafe path',async()=>{
  for(const patch of [{field:null},{field:'s . __proto__ . x'},{field:'s. hero . constructor '},
    {condition:{field:'s.clock',op:'eq',value:5}},{control:null},{control:'idle',effect:'blocked'}]){
    await expect(plan(automatic,[{...move,...patch},loss]).result).rejects.toMatchObject({issue:'format'})
  }
})

test.each(['unsafe','unsupported','rights'])('a %s result stops before any source repairs',async result=>{
  const pending=vi.fn()
  const service=plan(automatic,[],'finite',{result},pending)
  await expect(service.result).rejects.toMatchObject({issue:result})
  expect(service.send).toHaveBeenCalledTimes(1)
  expect(pending).not.toHaveBeenCalled()
})

test('only a valid, fresh automatic plan can defer its entire mechanic contract for first play',async()=>{
  const cases:[PendingMechanics,unknown,string][]=[
    ['missing',[],prompt],
    ['invalid',[move,{...loss,condition:{field:'s.__proto__.clock',op:'eq',value:0}}],prompt],
    ['source',[move,{...loss,quote:undefined,sourceId:99}],prompt],
    ['loss',[move],prompt],
    ['excludedLoss',[move,{...loss,quote:'Nu poți pierde.'}],'Move right. Nu poți pierde.'],
  ]
  for(const [reason,rows,prompt] of cases){
    const pending=vi.fn()
    const service=plan({prompt,inferredPlan:true},rows,'finite',{},pending)
    const design=await service.result
    expect(isGameDesign(design)).toBe(true)
    expect(design.mechanics).toBeUndefined()
    expect(design.steps[0].check).toBe('win')
    expect(service.send).toHaveBeenCalledTimes(1)
    expect(pending).toHaveBeenCalledExactlyOnceWith(reason)
  }
  const pending=vi.fn()
  await plan(automatic,mechanics,'finite',{},pending).result
  await expect(plan(automatic,[],'finite',{steps:[]},pending).result).rejects.toMatchObject({issue:'format'})
  await expect(plan({prompt:'A non-interactive light show.',inferredPlan:true},[null],'passive',{},pending).result)
    .rejects.toMatchObject({issue:'format'})
  const manual={prompt,prior:{...legacy,mechanics},revision:'Change the gate color.'}
  await expect(plan(manual,[],'finite',{},pending).result).rejects.toMatchObject({issue:'format'})
  expect(pending).not.toHaveBeenCalled()
})

function recover(design:GameDesign,response:unknown){
  const record=vi.fn()
  const send=vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    status:'completed',usage:{input_tokens:80,output_tokens:121},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(response)}]}],
  }))
  return {result:repairMechanics(prompt,design,'test',send,record),send,record}
}
test('a metered recovery can add validated rules only, without rewriting the plan or copying candidate code',async()=>{
  const design=await plan(automatic,[move],'finite',{},vi.fn()).result
  const original=JSON.stringify(design)
  const refs=[1,2,2,3,4,4]
  const [action,...remaining]=mechanics.map(({quote,...m},i)=>({...m,sourceId:refs[i],condition:null}))
  const service=recover(design,{result:'design',mechanics:{action,remaining},
    title:'Replacement',steps:[]})
  const updated=await service.result
  expect(isGameDesign(updated)).toBe(true)
  expect(updated).toEqual({...design,mechanics:mechanics.map((m,i)=>({...m,quote:planningSources(prompt)[refs[i]-1]}))})
  expect(JSON.stringify(design)).toBe(original)
  expect(service.send).toHaveBeenCalledTimes(1)
  expect(service.record).toHaveBeenCalledExactlyOnceWith({inputTokens:80,outputTokens:121,cachedTokens:0})
  const body=JSON.parse(String(service.send.mock.calls[0][1]?.body))
  expect(body.text.format).toMatchObject({name:'jotcade_game_mechanics_v1',strict:true,schema:{required:['result','mechanics']}})
  const shape=body.text.format.schema.properties.mechanics
  expect(shape.required).toEqual(['action','remaining'])
  const actions=shape.properties.action.properties.probe.anyOf
  expect(actions).toHaveLength(3)
  for(const row of actions)expect(row.properties.control.enum).not.toContain('idle')
  expect(shape.properties.remaining.items.properties.probe.anyOf[1].properties.control.enum).toContain('idle')
  expect(shape.properties.remaining.maxItems).toBe(MAX_MECHANICS-1)
  expect(JSON.parse(body.input)).toEqual({request:prompt,design,sourceStarts:expect.any(Object),creatorChecks:[]})
})
test('a failed recovery cannot approve missing or excluded requirements, bypass refusal or overwrite committed mechanics',async()=>{
  for(const result of ['rights','unsafe','unsupported','design']){
    const service=recover(legacy,{result,mechanics:[move]})
    await expect(service.result).rejects.toMatchObject({issue:result==='design'?'format':result})
    expect(service.send).toHaveBeenCalledTimes(1)
  }
  const service=recover({...legacy,mechanics},{result:'design',mechanics:[move]})
  await expect(service.result).rejects.toMatchObject({status:400})
  expect(service.send).not.toHaveBeenCalled()
  expect(service.record).toHaveBeenCalledExactlyOnceWith({inputTokens:0,outputTokens:0,cachedTokens:0})
})

test('every automatic interactive checkpoint requires live input, including a provisional first step',async()=>{
  const steps=Array(2).fill({...legacy.steps[0],check:'play'})
  const service=plan({...automatic,format:'2d'},mechanics,'finite',{steps})
  const result=await service.result
  expect(result.steps.map(step=>step.check)).toEqual(['controls','win'])
  expect(result.steps.every(step=>Array.isArray(step.proofs))).toBe(true)
  expect(service.request().text.format.schema.properties.format.enum).toEqual(['2d'])
})

test.each(['Pierzi dacă se termină timpul.','La zero pierd.','Game over on contact.','You lose after three misses.',
  'Play check 2D: wait 5 = lose'])('keeps the requested loss in %s',async suffix=>{
  await expect(plan({prompt:'Move right.\n'+suffix,inferredPlan:true},[move]).result).rejects.toThrow('loss condition')
})
test.each(['You lose a point on contact.','Pierzi o viață.','Enemies die.','No loss condition.','Nu poți pierde.','You never lose.'])(
  'does not add an ending for %s',async suffix=>{
    const service=plan({prompt:'Move right. '+suffix,inferredPlan:true},[move],'openEnded')
    expect((await service.result).mechanics).toEqual([move])
  })
test('an explicit exclusion of losing cannot be replaced with defeat',async()=>{
  const input={prompt:'Move right. You cannot lose.',inferredPlan:true}
  await expect(plan(input,[move,{...loss,quote:'You cannot lose'}],'openEnded').result).rejects.toThrow('excludes')
})
test('a generated hazard suggestion cannot force a forbidden idle defeat',async()=>{
  const input={prompt:'Move right. You cannot lose.',inferredPlan:true}
  const action={label:'Move',control:'right',effect:'change'}
  const service=plan(input,[move],'openEnded',{hazardGoal:'avoidDefeatAndWin',constraints:[2],
    steps:[{...legacy.steps[0],proofs:[action,{label:'Survive',control:'any',effect:'survive'}]}]})
  const result=await service.result
  expect(result.constraints).toEqual(['You cannot lose.'])
  expect(result.steps[0]).toMatchObject({check:'controls',proofs:[action]})
  expect(result.mechanics).toEqual([move])
})

test('passive scenes can have no rules or a timed cycle without adding controls',async()=>{
  const input={prompt:'A non-interactive show. A light blinks.',inferredPlan:true}
  expect((await plan(input,[],'passive').result).mechanics).toBeUndefined()
  const blink={quote:'A light blinks',rule:'A light turns on and off',control:'idle',field:'s.lit',effect:'cycle'}
  expect((await plan(input,[blink],'passive').result).mechanics).toEqual([blink])
})
test('legacy plans and ordinary approved planning keep their schema, revisions of a contract can retain it',async()=>{
  expect(isGameDesign(legacy)).toBe(true)
  const manual=plan({prompt})
  expect((await manual.result).mechanics).toBeUndefined()
  expect(manual.request().text.format.schema.properties.mechanics).toBeUndefined()
  const revision='Reverse the gate color.'
  const input={prompt,revision,prior:{...legacy,mechanics}}
  const revised=plan(input,mechanics)
  expect((await revised.result).mechanics).toEqual(mechanics)
  expect(revised.request().text.format.schema.properties.mechanics.items.anyOf[0].required).toContain('quote')
  await expect(plan(input,[{...move,quote:'Go to the right.'},loss]).result).rejects.toMatchObject({issue:'format'})
})
test('the shared reader bounds each rule and accepts only replayable fields, controls and effects',()=>{
  const dozen=Array.from({length:12},(_,i)=>({...move,rule:'Rule '+i}))
  expect(isMechanics(dozen)).toBe(true)
  expect(isMechanics([...dozen,loss])).toBe(false)
  expect(isMechanics([move,{...move,rule:' RIGHT  advances the hero '}])).toBe(false)
  for(const patch of [{field:'s.x()'},{field:'s.a[00]'},{field:'s.constructor.x'},{field:'s.__proto__'},{field:'s.prototype'},
    {field:'s.'+'x'.repeat(79)},{field:'running'},{field:'lost'},{effect:'won'},{effect:'lost',field:'won'},
    {control:'idle',effect:'blocked'},{effect:'cycle'},{control:'space'},{effect:'manual'},{quote:' '},{rule:'x'.repeat(161)},
    {quote:'x'.repeat(241)},{rule:'unsafe\u202e'},{action:'wait'}]){
    expect(isGameDesign({...legacy,mechanics:[{...move,...patch}]}),JSON.stringify(patch)).toBe(false)
  }
  expect(isGameDesign({...legacy,assembly:'lanePursuit',mechanics})).toBe(false)
  for(const field of ['score','stage','s.items[1].hp'])expect(isMechanics([{...move,field}])).toBe(true)
})
test('automatic planning leaves room for the entire creator brief',async()=>{
  const service=plan({prompt:prompt.padEnd(6000,' '),autoRoute:true},mechanics)
  await service.result
  const request=service.request()
  expect(JSON.parse(request.input).request).toHaveLength(6000)
  expect(request.max_output_tokens).toBeLessThanOrEqual(4000)
})

test('the long brief index retains exact, bounded passages across Unicode boundaries',async()=>{
  const tail='Fără arme sau muzică.'
  const prompt='x'.repeat(239)+'🐻'+' Pe gheață cu obstacole'.repeat(240)+'. '+tail
  const sources=planningSources(prompt)
  expect(sources.join('').replace(/\s/g,'')).toBe(prompt.replace(/\s/g,''))
  expect(sources.every(s=>s.length<=240&&s.trim()&&prompt.includes(s)&&!/[\uD800-\uDBFF]$/.test(s))).toBe(true)
  expect(sources.at(-1)).toBe(tail)
  const service=plan({prompt,autoRoute:true},[{...move,quote:'Pe gheata cu obstacole!'}],'finite',{constraints:[sources.length]})
  const result=await service.result
  expect(result.mechanics?.[0].quote).toContain('Pe gheață cu obstacole')
  expect(result.constraints).toEqual([tail])
  expect(JSON.parse(service.request().input).request).toBe(prompt)
})
