import {expect,test,vi} from 'vitest'
import {isMechanics,MAX_MECHANICS,type Mechanic} from '../../src/director/mechanics'
import {isGameDesign,type GameDesign} from '../../src/director/types'
import {designGame,type DesignInput} from './design'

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
function plan(input:DesignInput,rows?:unknown,outcome='finite'){
  const response={result:'design',outcome,assembly:'custom',hazardGoal:'none',...legacy,mechanics:rows}
  const send=vi.fn<typeof fetch>().mockResolvedValue(Response.json({
    status:'completed',usage:{input_tokens:120,output_tokens:150},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(response)}]}],
  }))
  const result=designGame(input,'test',send,vi.fn())
  return {result,send,request:()=>JSON.parse(String(send.mock.calls[0][1]?.body))}
}

test('the original planner call commits distinct rules, including an idle loss and a boundary loss',async()=>{
  const service=plan(automatic,mechanics)
  const design=await service.result
  expect(service.send).toHaveBeenCalledTimes(1)
  const request=service.request(),schema=request.text.format.schema
  expect(request.text.format.strict).toBe(true)
  expect(schema.required).toContain('mechanics')
  expect(schema.properties.mechanics.maxItems).toBe(MAX_MECHANICS)
  const variants=schema.properties.mechanics.items.anyOf
  const first=new Set<string>()
  for(const variant of variants){
    first.add(variant.required[0])
    expect(variant.additionalProperties).toBe(false)
    const terminal=['won','lost'].includes(variant.properties.effect.enum[0])
    expect([...variant.required].sort()).toEqual(['quote','rule','effect','control','field',...terminal?['condition']:[]].sort())
    if(terminal)expect(variant.properties.condition.anyOf).toMatchObject([
      {type:'null'},{required:['field','op','value'],additionalProperties:false},
    ])
  }
  expect(first.size).toBe(variants.length)
  expect(design.mechanics).toEqual(mechanics)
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

test('custom automatic planning cannot silently skip the contract or substitute a paraphrase',async()=>{
  for(const rows of [undefined,[],null,[move],[move,loss,loss],[loss,{...move,quote:'Go to the right.'}],[{...loss,control:'idle'}]]){
    await expect(plan(automatic,rows).result).rejects.toMatchObject({status:422,issue:'format'})
  }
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
  const revised=plan({prompt,revision,prior:{...legacy,mechanics}},mechanics)
  expect((await revised.result).mechanics).toEqual(mechanics)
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
