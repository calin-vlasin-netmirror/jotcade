import {expect,test,vi} from 'vitest'
import type {GameDesign} from '../../src/director/types'
import {readComposition} from '../creativeComposition'
import {componentPlan,outputLeft,repairPlan} from '../creativeComponents'
import {prepareCreative} from '../creative'
import {isolateRepair} from '../creativeRepair'
import {buildStage} from '.'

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
  expect(built.config.creative!.scripts[2].source).toBe(draw[0])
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
