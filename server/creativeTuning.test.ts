import {expect,test,vi} from 'vitest'
import {applyProgram} from './creativeProgram'
import {applyPrecision,precisionChange} from './creativeTuning'
import {prepareCreative,generateCreative} from './creative'
import {lighthouse} from '../src/creative/free/lighthouse'
import {creativeWorld} from '../src/creative/project'
import {runInteractions,type Interaction} from './creativeInteractions'
import {readComposition} from './creativeComposition'
import {createFree} from '../src/creative/free/game'
import {inputs} from '../src/creative/interactions'

const prompt='În jocul existent, schimbă doar recompensa pentru fiecare cristal deja livrat la far, de la 250 la 400 de puncte. Păstrează restul formulei de scor, grafica și toate comenzile, temporizatoarele, regulile și testele actuale.'
const patch={result:'project',selections:[0]}
function response(body:unknown){
  return Response.json({status:'completed',usage:{input_tokens:110,output_tokens:75,input_tokens_details:{cached_tokens:0}},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(body)}]}]})
}
test('an explicit edit only gives the provider existing matching literal IDs and still requires playtest and review',async()=>{
  const request=prepareCreative(prompt,creativeWorld(lighthouse),[],'3d')
  const wire=JSON.parse(request.body)
  expect(wire.text.format.name).toBe('jotcade_value_v1')
  expect(wire.max_output_tokens).toBeLessThan(600)
  expect(JSON.parse(wire.input).slots).toMatchObject([{file:'rescue',context:expect.stringContaining('s.lights*[[250]]')}])
  expect(request.body).not.toContain('function skiff')
  const review={checks:[{requirement:'Payment',status:'matched',evidence:'Only the crystal coefficient changed.'}],problems:[],tests:[]}
  const send=vi.fn<typeof fetch>().mockResolvedValueOnce(response(patch)).mockResolvedValueOnce(response(review))
  const record=vi.fn()
  const result=await generateCreative(request,'mock',send,record)
  expect(send).toHaveBeenCalledTimes(2)
  expect(record).toHaveBeenCalledWith(expect.objectContaining({outputTokens:150}))
  const report=JSON.parse(JSON.parse(String(send.mock.calls[1][1]?.body)).input)
  const measured=report.before.baseline.at(-1)
  expect(measured).toMatchObject({ticks:388,status:'won'})
  expect(report.replayed.at(-1).score-measured.score).toBe(600)
  expect(JSON.parse(String(send.mock.calls[1][1]?.body)).text.format.schema.properties.tests.items.properties.expect.enum).not.toContain('score')
  expect(report.before.identicalExcept.map((f:{id:string})=>f.id)).toEqual(['rescue'])
  const p=result.config.creative!
  const tests=readComposition(lighthouse)!.tests
  expect(readComposition(p)!.tests).toEqual(tests)
  expect(runInteractions(p,tests).every(r=>r.passed)).toBe(true)
  expect(p.scripts.filter(f=>f.id!=='rescue')).toEqual(lighthouse.scripts.filter(f=>f.id!=='rescue'))
  const a=createFree(lighthouse),b=createFree(p)
  for(const {duration,bits} of inputs(tests.at(-1)!.actions)!){
    for(let i=0;i<duration;i++){a.step(bits);b.step(bits)}
    expect(b.frame().commands).toEqual(a.frame().commands)
  }
  expect(a.state.status).toBe('won')
  expect(b.state.score-a.state.score).toBe(600)
})
test('only an explicit winning score and test update changes the assertion for that same winning route',async()=>{
  const change='Păstrează toate regulile și grafica. Modifică doar recompensa de la final de la 100 la 175 de puncte. Actualizează și testele pentru scorul nou.'
  const tests:Interaction[]=[{actions:'b',field:'score',op:'eq',value:0},{actions:'a',field:'score',op:'eq',value:100}]
  const p=applyProgram({result:'project',format:'2d',title:'Pilot',objective:'Press Space to deliver',memory:'',
    init:['s.reward=100;'],draw:["circle(500,200,80,'#ffcc00');"],update:[],modules:[],
    composition:{systems:[{id:'finish',label:'Delivery',dependsOn:[],update:['if(i.pressA){score(s.reward);win();}']}],tests,remove:[]}},'2d')
  const before=JSON.stringify(p)
  const request=prepareCreative(change,creativeWorld(p),[],'2d')
  const review={checks:[{requirement:'Score',status:'matched',evidence:'Reward and score assertion changed.'}],problems:[],tests:[]}
  const send=vi.fn<typeof fetch>().mockResolvedValueOnce(response(patch)).mockResolvedValueOnce(response(review))
  const game=(await generateCreative(request,'mock',send,vi.fn())).config.creative!
  expect(readComposition(game)?.tests).toEqual([tests[0],{...tests[1],value:175}])
  expect(JSON.stringify(p)).toBe(before)
  const observed=JSON.parse(JSON.parse(String(send.mock.calls[1][1]?.body)).input)
  expect(observed.before.baseline.at(-1)).toMatchObject({status:'won',score:100,ticks:1})
  expect(observed.replayed.at(-1)).toMatchObject({status:'won',score:175,ticks:1})
  for(const text of ['Change only the score from 100 to 175.','Only change score from 100 to 175. Do not update tests.',
    'Modifică doar scorul de la 100 la 175. Nu modifica testele.']){
    const kept=applyPrecision(p,precisionChange(p,text)!,patch)
    expect(readComposition(kept)?.tests).toEqual(tests)
  }
  const intermediate={...p,scripts:p.scripts.map(f=>f.id==='finish'?{...f,source:f.source.replace('win();','')}:f)}
  const other=applyPrecision(intermediate,precisionChange(intermediate,change)!,patch)
  expect(readComposition(other)?.tests).toEqual(tests)
  expect(runInteractions(other,tests)[1].passed).toBe(false)
})
test('exclude broad instructions, comments, strings, artwork, and edits outside the model selection',()=>{
  const project={...lighthouse,scripts:lighthouse.scripts.map(f=>{
    if(f.id==='init')return {...f,source:f.source+"\n// 250\ns.label='250';s.cash=250;s.limit=250;"}
    if(f.id==='draw')return {...f,source:f.source+"\ncircle(250,120,25,'#fafafa');"}
    return f
  })}
  for(const text of [prompt+' Adaugă și inamici.',prompt+' 45 secunde',prompt.replace('250','-250'),
    'Change winning from 250 to 400','Just change damage from 250 to 400%','Change only from 21001 to 50000']){
    expect(precisionChange(project,text)).toBeUndefined()
  }
  const change=precisionChange(project,'Only change cash and reward from 250 to 1000.')!
  expect(change.slots.map(s=>s.file)).toEqual(['init','init','rescue'])
  for(const selections of [[],[1,1],[5],[-1],['0'],[0.5]])expect(()=>applyPrecision(project,change,{...patch,selections})).toThrow()
  const next=applyPrecision(project,change,{...patch,selections:[2,0]})
  expect(next.scripts[0].source).toContain("s.label='250';s.cash=1000;s.limit=250;")
  expect(next.scripts[2]).toEqual(project.scripts[2])
  expect(()=>applyPrecision(next,change,patch)).toThrow()
  expect(()=>applyPrecision(project,change,{...patch,result:'rights'})).toThrow()
})
