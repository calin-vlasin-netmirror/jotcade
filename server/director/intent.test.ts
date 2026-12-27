import {expect,test,vi} from 'vitest'
import type {GameDesign} from '../../src/director/types'
import {buildStage,designGame} from '.'
import {buildDedicated} from './dedicated'

const prompt='Move right and press Space to deliver a parcel for 100 points. No music.\nPlay check 2D: right 10;a = 100 points'
const mechanics=[{quote:'press Space to deliver a parcel for 100 points',rule:'Pay on delivery',control:'a',effect:'increase',field:'score'}] as const
const guess='Add a harmonica soundtrack'
const design:GameDesign={
  title:'Parcel',concept:'Make a delivery',controls:'Right and Space',goal:'Deliver',format:'2d',audio:guess,
  art:'Golden sunset',constraints:['100 points','No music',guess],
  roles:[{role:'gameplay',brief:'Delivery'},{role:'qa',brief:guess}],
  architecture:{actors:'Courier',layout:'Village',progression:'Delivery',economy:'Points',
    systems:[{name:'Melody',input:'Spawn',output:guess}],conflicts:[]},
  steps:[{title:'Delivery',prompt:'Space delivers. '+guess,acceptance:guess,check:'controls',roles:['gameplay','qa'],
    proofs:[{label:'Delivery pays',effect:'score',control:'a',minimum:100}]}],
}
const project={
  result:'project',format:'2d',title:'Parcel',objective:'Space to deliver',memory:'',
  init:['s.reward=100;s.x=150;'],draw:["circle(s.x,200,80,'#ffcc00');"],update:[],modules:[],
  composition:{systems:[{id:'delivery',label:'Delivery',dependsOn:[],update:[
    'if(i.right)s.x+=35; if(i.pressA&&s.x>=500){score(s.reward);win();}',
  ]}],tests:[{actions:['right 10','a'],field:'score',op:'eq',value:100}],remove:[]},
}
const review={checks:[{requirement:'Delivery',status:'matched',evidence:'Space awards 100 points.'}],problems:[],tests:[]}
function provider(...responses:unknown[]){
  const send=vi.fn<typeof fetch>().mockImplementation(async()=>{
    if(!responses.length)throw Error('Unexpected provider call')
    return Response.json({status:'completed',usage:{input_tokens:101,output_tokens:52},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(responses.shift())}]}]})
  })
  const wire=(i:number)=>JSON.parse(String(send.mock.calls[i][1]?.body))
  return {send,wire,input:(i:number)=>JSON.parse(wire(i).input)}
}

test('unattended planning keeps source quotations and a full brief, including creator play checks',async()=>{
  const {draw,...logic}=project
  const service=provider({result:'design',outcome:'finite',hazardGoal:'none',mechanics,...design},logic,
    {result:'project',format:'2d',draw},{...review,goal:'win',experiments:[{id:1,actions:'right 10;a',comparison:'right 10;wait'}],checks:[
      {...review.checks[0],covers:[1,3]},{requirement:'No music',status:'matched',evidence:'There is no track.',covers:[2]},
    ]})
  const plan=await designGame({prompt,inferredPlan:true},'test',service.send,vi.fn())
  expect(plan.constraints).toEqual(['100 points','No music'])
  expect(service.wire(0).text.format.schema.properties.steps).toMatchObject({minItems:1,maxItems:2})
  expect(plan.steps[0].check).toBe('win')
  const output=await buildStage({prompt,design:plan,index:0,inferredPlan:true,components:true,recovery:'Recheck the delivery.'},'test',service.send,vi.fn())
  const builder=service.input(1),audit=service.input(3)
  expect(builder).toMatchObject({request:prompt,history:[],implementation:{
    title:plan.title,mechanics,suggestions:{step:plan.steps[0].prompt},discardedAttempt:'Recheck the delivery.',
  }})
  expect(builder.creatorChecks).toEqual([{actions:'right 10;a',field:'score',op:'eq',value:100}])
  expect(audit).toMatchObject({request:prompt,history:[],checklist:[
    {id:1,quote:'Move right and press Space to deliver a parcel for 100 points.'},{id:2,quote:'No music.'},{id:3,quote:'Play check 2D: right 10;a = 100 points'},
  ]})
  expect(JSON.stringify(audit)).not.toContain(guess)
  expect(output.playtest.checks).toContainEqual(expect.objectContaining({origin:'proof',requirement:'Mechanic 1 · increase',status:'matched'}))
  expect(output.memory.decisions).toEqual(plan.constraints)
  expect(output.memory.architecture).toBeUndefined()
  expect(output.witnesses).toEqual([{step:0,proof:0,actions:'right 10;a'},{step:0,proof:1,actions:'right 10;a'}])
  expect(output.playtest.combination?.tests[0]).toMatchObject({passed:true,actions:'right 10;a',field:'score'})
})

test('approved design decisions still reach the engineer and reviewer',async()=>{
  const service=provider(project,review)
  const output=await buildStage({prompt,design,index:0},'test',service.send,vi.fn())
  for(const i of [0,1]){
    const handoff=JSON.parse(service.input(i).history.at(-1).text)
    expect(handoff.approvedDesign.audio).toBe(guess)
    expect(handoff.currentStep.acceptance).toBe(guess)
  }
  expect(output.memory.architecture).toEqual(design.architecture)
})

test('an explicit build count takes priority over unattended defaults',async()=>{
  const request='Make this in four build steps. '+prompt
  const service=provider({result:'design',...design,mechanics,steps:Array(4).fill(design.steps[0])})
  const plan=await designGame({prompt:request,inferredPlan:true},'test',service.send,vi.fn())
  expect(plan.steps).toHaveLength(4)
  expect(service.wire(0).text.format.schema.properties.steps).toMatchObject({minItems:4,maxItems:4})
})

test('the native solver and settings patch honor the creator duration over an inferred suggestion',async()=>{
  const prompt='Make a rooftop Runner lasting 45 seconds.'
  const plan:GameDesign={...design,constraints:['45 seconds',guess],
    steps:[{...design.steps[0],prompt:'Run 90 seconds.',check:'win',proofs:[]}]}
  const patch={supported:true,jumpCount:null,speed:null,obstacles:null,pointsPerItem:null,durationSeconds:45,scenery:null}
  const service=provider(patch,{...patch,durationSeconds:90})
  const build=()=>buildDedicated('runner',{prompt,design:plan,index:0,inferredPlan:true},'test',service.send,vi.fn())
  const output=await build()
  expect(service.wire(0).input).toContain(prompt)
  expect(service.wire(0).input).not.toContain(guess)
  expect(output.playtest.won).toBe(true)
  expect(output.memory.decisions).toEqual(['45 seconds'])
  await expect(build()).rejects.toMatchObject({issue:'playtest',message:expect.stringContaining('45 seconds')})
  expect(plan.steps[0].prompt).toBe('Run 90 seconds.')
})
