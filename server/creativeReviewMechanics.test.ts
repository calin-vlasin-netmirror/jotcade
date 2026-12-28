import {expect,test} from 'vitest'
import {creativeLimits} from '../src/creative/limits'
import type {CreativeProject} from '../src/creative/types'
import {MAX_MECHANICS,type Mechanic} from '../src/director/mechanics'
import {probeCreative} from './creativeProbe'
import {concerns,InvalidPlaytest,readReview,reviewOutput,reviewRequest} from './creativeReview'
import type {CreatorScope} from './director/acceptance'

const prompt='Stack three blocks to win. Lose if the tower tips, even on the final placement.'
const mechanics:Mechanic[]=[
  {quote:'Stack three blocks',rule:'Place a block',effect:'increase',control:'a',field:'s.height'},
  {quote:'Stack three blocks to win',rule:'Finish a stable stack',effect:'won',control:'a',field:'won'},
  {quote:'Lose if the tower tips',rule:'Tip the tower',effect:'lost',control:'a',field:'lost'},
]
const scope:CreatorScope={prompt,goal:'win',mechanics}
const game:CreativeProject={version:1,format:'2d',title:'Tower',objective:prompt,memory:'',scenes:[],scripts:[
  {id:'init',source:'s.height=0;'},
  {id:'update',source:'if(i.pressA){s.height++;if(i.right)lose();else if(s.height===3)win();}'},
  {id:'draw',source:"rect(420,400-s.height*30,120,30,'red');"},
]}
const probe=probeCreative(game,prompt)
const wire=(creatorScope?:CreatorScope)=>JSON.parse(reviewRequest({intent:prompt,history:[],creatorScope},game,probe,[],100000).body)
const verdict={goal:'win',checks:[{covers:[1,2],requirement:'Stacking',status:'matched',evidence:'Checks tipping before winning.'}],tests:[],problems:[]}
const win='a;wait;a;wait;a',lose='a;wait;a;wait;right+a'

test('a read-only display review sees both versions and the actual elapsed time on screen',()=>{
  const edited={...game,scripts:game.scripts.map(f=>f.id==='draw'?{...f,source:f.source+"\ntext('Time: '+floor(time),910,30,20,'#ffffff','right');"}:f)}
  const intent='Add only an elapsed timer.'
  const request={display:true,intent,history:[],project:game,creatorScope:{prompt:intent,goal:'play' as const}}
  const body=JSON.parse(reviewRequest(request,edited,probe,[],100000).body)
  expect(body.instructions).toContain('a presentation edit')
  const input=JSON.parse(body.input)
  expect(input.before.draw).toHaveLength(1)
  expect(input.candidate.draw).toHaveLength(2)
  expect(input.display.map((r:{text:string[]})=>r.text[0])).toEqual(['Time: 0','Time: 1','Time: 2'])
  expect(input.checklist).toHaveLength(1)
})
const experiments=[
  {id:1,actions:'a',comparison:'wait'},
  {id:2,actions:win,comparison:lose},
  {id:3,actions:lose,comparison:win},
]

test('a final review requires bounded input pairs for every mechanic, separate from source coverage and builder retests',()=>{
  const combination={mechanics:[],tests:[{actions:'a',field:'won',passed:false,ticks:1,outcome:'Observed 0'}]}
  const body=JSON.parse(reviewRequest({intent:'brief',history:[],creatorScope:scope},game,probe,[],100000,[],combination).body)
  const data=JSON.parse(body.input),schema=body.text.format.schema
  expect(data.request).toBe(prompt)
  expect(data.mechanics).toEqual(mechanics.map((m,i)=>({...m,id:i+1})))
  expect(data.checklist).toHaveLength(2)
  expect(data).not.toHaveProperty('goal')
  expect(schema.required).toEqual(expect.arrayContaining(['checks','retests','experiments']))
  const rows=schema.properties.experiments
  expect(rows).toMatchObject({minItems:3,maxItems:3,items:{additionalProperties:false,
    required:['id','actions','comparison'],properties:{id:{type:'integer',minimum:1,maximum:3}}}})
  const {actions,comparison}=rows.items.properties
  expect(new RegExp(actions.pattern).test(lose)).toBe(true)
  expect(new RegExp(actions.pattern).test('')).toBe(false)
  expect(new RegExp(comparison.pattern).test('')).toBe(true)
  for(const route of [actions,comparison]){
    expect(new RegExp(route.pattern).test('a'.repeat(201))).toBe(false)
    expect(new RegExp(route.pattern).test('win()')).toBe(false)
  }
  expect(body.max_output_tokens).toBe(reviewOutput(scope))
  expect(body.max_output_tokens).toBeGreaterThan(creativeLimits.reviewOutput)
  expect(body.instructions).not.toContain('700 total output tokens')
  for(const phrase of ['missing negative tests','proxy counter','coordinates in draw','last decisive move','shared setup','Only cycle'])
    expect(body.instructions).toContain(phrase)
})

test('the server owns the checklist mapping, including the last omission in a long prompt',()=>{
  for(let length=1;length<=12;length++){
    const request={...scope,prompt:Array.from({length},(_,i)=>'Task '+i+'.').join(' ')}
    const schema=wire(request).text.format.schema.properties.checks
    expect(schema.required).toHaveLength(Math.min(length,6))
    const checks=Object.fromEntries(schema.required.map((id:string)=>[id,{requirement:id,status:'matched',evidence:'Measured.'}]))
    const reply={checks,goal:'win',problems:[],tests:[]}
    const review=readReview(reply,request)
    expect(review.checks.flatMap(row=>row.covers)).toEqual(Array.from({length},(_,i)=>i+1))
    expect(concerns(review,request)).toEqual([])
    const last=schema.required.at(-1)
    checks[last].status='unverified'
    expect(concerns(readReview(reply,request),request)).toHaveLength(1)
    delete checks[last]
    expect(()=>readReview(reply,request)).toThrow(InvalidPlaytest)
    checks.wrong={requirement:'unrelated',status:'matched',evidence:'Not the requested check'}
    expect(()=>readReview(reply,request)).toThrow(InvalidPlaytest)
  }
})

test('legacy and deferred requests keep the normal schema and budget, explicit empty contracts still get an omission check',()=>{
  for(const legacy of [undefined,{prompt,mechanics},{prompt,goal:'win' as const},{...scope,deferred:['Stack']}]){
    const body=wire(legacy)
    expect(JSON.parse(body.input)).not.toHaveProperty('mechanics')
    expect(body.text.format.schema.properties).not.toHaveProperty('experiments')
    expect(body.max_output_tokens).toBe(creativeLimits.reviewOutput)
    expect(body.instructions).not.toContain('missing negative tests')
  }
  const empty=wire({...scope,mechanics:[]})
  expect(empty.text.format.schema.properties).not.toHaveProperty('experiments')
  expect(empty.instructions).toContain('missing negative tests')
  expect(readReview(verdict)).not.toHaveProperty('experiments')
})

test('the reviewer gets exact ending thresholds and must distinguish a loss at the threshold from unrelated failures',()=>{
  const prompt='Arrive with four birds to win. Fewer birds at arrival means you lose.'
  const condition={field:'s.birds',op:'lt' as const,value:4}
  const body=wire({prompt,goal:'win',mechanics:[
    {quote:'Arrive with four birds to win',rule:'Arrive with enough birds',control:'right',field:'won',effect:'won',condition:{...condition,op:'gte'}},
    {quote:'Fewer birds at arrival',rule:'Too few birds on arrival',control:'right',field:'lost',effect:'lost',condition},
  ]})
  const data=JSON.parse(body.input)
  expect(data.mechanics.map((m:Mechanic)=>m.condition)).toEqual([{...condition,op:'gte'},condition])
  expect(body.instructions).toContain('missing or incorrect terminal conditions')
  expect(body.instructions).toContain('same deciding event')
})

test('review preserves all candidate files or declines the review if they cannot fit',()=>{
  const expanded={...game,scripts:[...game.scripts,{id:'support',source:'//'+'.'.repeat(15000)+'end'}]}
  const get=(limit:number)=>reviewRequest({intent:prompt,creatorScope:scope,project:expanded,history:[]},expanded,probe,[],limit)
  const trimmed=get(32000)
  expect(trimmed.partial).toBe(true)
  const input=JSON.parse(JSON.parse(trimmed.body).input)
  expect(input.candidate.modules[0].source).toEqual([expanded.scripts[3].source])
  expect(input.mechanics).toHaveLength(3)
  expect(()=>get(20000)).toThrow('complete game files')
})

test('the reader preserves proposed routes, including cycles, without treating them as measured evidence',()=>{
  const cycle={id:4,actions:'wait 600',comparison:''}
  const read=readReview({...verdict,experiments:[...experiments,cycle],problems:['The collision test ignores the last placement.']})
  expect(read.experiments).toEqual([...experiments,cycle])
  expect(read.tests).toEqual([])
  expect(concerns(read,scope)).toEqual(['The collision test ignores the last placement.'])
})

test('the model cannot inject a different target, arbitrary object or unbounded route',()=>{
  const first=experiments[0]
  for(const bad of [null,{},[null],Array(MAX_MECHANICS+1).fill(first),
    ...[{field:'score'},{id:0},{id:1.5},{id:MAX_MECHANICS+1},{actions:['a']},{comparison:3},
      {actions:'a'.repeat(201)},{comparison:'a'.repeat(201)}].map(patch=>[{...first,...patch}])]){
    expect(()=>readReview({...verdict,experiments:bad})).toThrow(InvalidPlaytest)
  }
})
