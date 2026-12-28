import {expect,test,vi} from 'vitest'
import {creativeWorld} from '../../src/creative/project'
import type {CreativeProject} from '../../src/creative/types'
import {applyProgram} from '../creativeProgram'
import {readComposition} from '../creativeComposition'
import {generateCreative,prepareCreative} from '../creative'
import {correctionRequest,spliceFiles} from './incremental'
import {buildStage} from '.'
import type {GameDesign} from '../../src/director/types'

const prompt='Corectează comenzile inversate stânga și dreapta. Păstrează restul jocului.'
const project:CreativeProject={
  title:'Sleet',objective:'Skate to the edge.',version:1,memory:'Skate on ice',keyboard:{horizontal:'arrows'},
  scenes:[],format:'2d',scripts:[
    {id:'init',source:'s.x=480;'},
    {id:'update',source:'steer();if(s.x>=720)win();if(s.x<100)lose();'},
    {id:'draw',source:"circle(s.x,240,28,'#ffaa33');"},
    {id:'travel',source:'function steer(){s.x+=(i.left?6:0)-(i.right?6:0);}'},
  ],
}
const fragment={id:'travel',line:0,before:'(i.left?6:0)-(i.right?6:0)',after:'(i.right?6:0)-(i.left?6:0)'}
const patch={result:'patch',edits:[fragment],more:false}
const review={checks:[{requirement:'Movement',status:'matched',evidence:'Left goes left.'}],problems:[],tests:[]}
const run=(game:CreativeProject,brief:string,...answers:unknown[])=>{
  const record=vi.fn(),wires:Record<string,any>[]=[]
  const send=vi.fn<typeof fetch>(async(_,init)=>{
    const wire=JSON.parse(String(init?.body))
    wires.push({...wire,input:JSON.parse(wire.input)})
    if(!answers.length)throw Error('Unexpected generation')
    const reply=answers.shift()
    if(reply==='cut'||reply==='unmetered')return Response.json({
      status:'incomplete',incomplete_details:{reason:'max_output_tokens'},
      ...(reply==='cut'?{usage:{input_tokens:100,output_tokens:wire.max_output_tokens}}:{}),
    })
    return Response.json({status:'completed',usage:{input_tokens:100,output_tokens:80,input_tokens_details:{cached_tokens:0}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(reply)}]}]})
  })
  const request=prepareCreative(brief,creativeWorld(game))
  return {record,send,wires,start:()=>generateCreative(request,'mock',send,record)}
}

test('exact disjoint replacements are simultaneous, support repeated lines and reject stale or overlapping targets',()=>{
  const files=[{id:'move',source:'x+=1;\nx+=1;'}]
  const edit={id:'move',before:'x+=1;',after:'x-=1;',line:0}
  expect(spliceFiles(files,[{...edit,line:2}])?.[0].source).toBe('x+=1;\nx-=1;')
  for(const e of [edit,{...edit,line:3},{...edit,line:1,id:'../move'},{...edit,before:'x-=1;'}])
    expect(spliceFiles(files,[e])).toBeUndefined()
  expect(spliceFiles(files,[{...edit,line:1},{...edit,line:1,before:'+=1'}])).toBeUndefined()
  expect(spliceFiles(files,[{...edit,line:1},{...edit,line:2}],true)).toBeUndefined()
  const input=[{id:'travel',source:'i.left?i.right:0'}]
  expect(spliceFiles(input,['left','right'].map((key,i)=>({...fragment,before:key,after:i?'left':'right'})))?.[0].source)
    .toBe('i.right?i.left:0')
  expect(files[0].source).toBe('x+=1;\nx+=1;')
})
test.each([false,true])('a working boost with a missing gesture is independently replayed (first pose static: %s)',async defective=>{
  const prompt='On Space push with ski poles and accelerate to outrun the pursuing wolves.'
  const game:CreativeProject={title:'Glide',format:'3d',version:1,objective:'Outrun the wolves.',scenes:[],memory:'',scripts:[
    {id:'init',source:'s.z=0;s.wolfZ=15;s.timer=0;'},
    {id:'update',source:'if(i.pressA)s.timer=18;s.z-=(s.timer>0?15:9)*dt;if(s.timer>0)s.timer--;s.wolfZ-=11*dt;if(s.wolfZ<=s.z)lose();'},
    {id:'draw',source:"camera(0,3,s.z+8,0,0,s.z,55);sphere(0,.7,s.z,.7,'#ffa');"},
  ]}
  const design:GameDesign={title:'Glide',concept:'Skate',controls:'Space',format:'3d',audio:'Quiet',art:'Ice',
    goal:'Stay ahead',constraints:[],roles:[{role:'director',brief:'Skate'},{role:'design',brief:'Ice'},
      {role:'gameplay',brief:'Steer'},{role:'qa',brief:'Play'}],
    steps:[{title:'Glide',prompt,acceptance:'Poles move',check:'controls',roles:['gameplay','qa']}]}
  const draw='if(s.timer>0){'+[-1,1].map(side=>"line("+side+"*.9,1.2-s.timer*.02,s.z,"+side+"*1.25,.05,s.z+.4+s.timer*.065,'#321',.06);").join('')+'}'
  const frozen=draw.replaceAll('s.timer*.','7*.')
  const correction={result:'patch',more:false,edits:[{id:'draw',line:0,before:frozen,after:draw}]}
  const motion={result:'patch',x:'0',z:'s.z',countdown:'s.timer',palette:'steel',stroke:'strong',cadence:'single'}
  if(defective)game.scripts[2].source+='\n'+frozen
  const t=run(game,prompt,defective?correction:motion,review)
  const result=await buildStage({index:0,base:creativeWorld(game),prompt,editing:true,components:true,design},'mock',t.send,t.record)
  expect(t.wires.map(w=>w.text.format.name)).toEqual([defective?'jotcade_incremental_v1':'jotcade_action_layer_v1','jotcade_review_v1'])
  expect(t.wires[0].input.readOnly.map((f:{id:string})=>f.id)).toEqual(['init','update'])
  expect(t.wires[0].input.files.map((f:{id:string})=>f.id)).toEqual(['draw'])
  expect(t.wires.at(-1)!.input.behavior).toMatchObject({animation:{status:'measured'},boost:{status:'measured'}})
  expect(t.wires.at(-1)!.instructions).toContain('Independent action replays are complete')
  const scripts=result.config.creative!.scripts
  expect(scripts.slice(0,2)).toEqual(game.scripts.slice(0,2))
  if(defective)expect(scripts[2].source).toBe(game.scripts[2].source.replace(frozen,draw))
  else expect(scripts[2].source).toContain('jcPush')
})

test('uses the private function editor for a saved cloud game without rendering or generating a new program',async()=>{
  const design:GameDesign={title:'Sleet',concept:'Skate',controls:'Arrows',format:'2d',audio:'Quiet',art:'Ice',
    goal:'Fix movement',constraints:[],roles:[{role:'director',brief:'Skate'},{role:'design',brief:'Ice'},
      {role:'gameplay',brief:'Steer'},{role:'qa',brief:'Play'}],
    steps:[{title:'Steer',prompt,acceptance:'Move left',check:'controls',roles:['gameplay','qa']}]}
  const t=run(project,prompt,patch,review)
  const result=await buildStage({index:0,base:creativeWorld(project),prompt,editing:true,priorRequests:['A bear'],
    components:true,design},'mock',t.send,t.record)
  const game=result.config.creative!
  expect(t.wires.map(w=>w.text.format.name)).toEqual(['jotcade_incremental_v1','jotcade_review_v1'])
  expect(t.wires[0].input.priorRequests).toEqual(['A bear'])
  expect(game.scripts.at(-1)?.source).toContain(fragment.after)
  expect({...game,scripts:game.scripts.slice(0,3)}).toEqual({...project,scripts:project.scripts.slice(0,3)})
  expect(project.scripts.at(-1)?.source).toContain(fragment.before)
})
test('an edited preview is playable before review and verification reopens exactly those files',async()=>{
  const design:GameDesign={title:'Sleet',concept:'Skate',controls:'Arrows',format:'2d',audio:'Quiet',art:'Ice',
    goal:'Fix movement',constraints:[],roles:[{role:'gameplay',brief:'Steer'},{role:'qa',brief:'Play'}],
    steps:[{title:'Steer',prompt,acceptance:'Move left',check:'controls',roles:['gameplay','qa']}]}
  const input={index:0,base:creativeWorld(project),prompt,editing:true,components:true,inferredPlan:true,design}
  const t=run(project,prompt,patch,{...review,goal:'controls',checks:[{...review.checks[0],covers:[1,2]}],experiments:[]})
  const preview=await buildStage({...input,previewEdit:true},'mock',t.send,t.record)
  expect(preview.provisional).toBe(true)
  expect(preview.responseProbe?.tick).toBeGreaterThanOrEqual(4)
  expect(t.wires.map(w=>w.text.format.name)).toEqual(['jotcade_incremental_v1'])
  const result=await buildStage({...input,resume:preview.config.creative},'mock',t.send,t.record)
  expect(t.wires.map(w=>w.text.format.name)).toEqual(['jotcade_incremental_v1','jotcade_review_v1'])
  expect(result.config.creative).toEqual(preview.config.creative)
  expect(result.provisional).toBeUndefined()
  expect(project.scripts.at(-1)?.source).toContain(fragment.before)
})
test('after a measured truncation, edits one expression at a time, atomically, with a single charge record',async()=>{
  const first={...patch,more:true,edits:[{...fragment,before:'i.left?6',after:'i.right?6'}]}
  const second={...patch,edits:[{...fragment,before:'-(i.right?',after:'-(i.left?'}]}
  const t=run(project,prompt,'cut',first,second,review)
  const result=await t.start()
  expect(t.wires.map(w=>w.max_output_tokens)).toEqual([1700,750,750,900])
  expect(t.wires[2].input.files.at(-1).source).toContain('i.right?6:0)-(i.right?6')
  expect(result.config.creative!.scripts.at(-1)?.source).toContain(fragment.after)
  expect(result.repaired).toBe(true)
  expect(t.record).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({outputTokens:1940}))
  expect(project.scripts.at(-1)?.source).toContain(fragment.before)
})
test('a full program truncation on an ordinary existing edit switches to a tiny patch',async()=>{
  const t=run(project,'Make skating feel natural.','cut',patch,review)
  await t.start()
  expect(t.wires.map(w=>w.text.format.name)).toEqual(['jotcade_program_v1','jotcade_incremental_v1','jotcade_review_v1'])
  expect(t.wires[1].max_output_tokens).toBe(750)
})
test('does not repeat an unmetered request, concatenate fragments, or fall back to full generation after repeated truncation',async()=>{
  for(const mode of ['unmetered','cut']){
    const t=run(project,prompt,mode,'cut')
    await expect(t.start()).rejects.toMatchObject({issue:'incomplete'})
    expect(t.wires).toHaveLength(mode==='cut'?2:1)
    expect(t.record).toHaveBeenCalledTimes(mode==='cut'?1:0)
    expect(t.wires.every(w=>w.text.format.name==='jotcade_incremental_v1')).toBe(true)
  }
})
test('only one correction of an ambiguous anchor, no new project or edits outside the workspace',async()=>{
  const wrong={...patch,edits:[{...fragment,id:'not_a_file'}]}
  const t=run(project,prompt,wrong,wrong)
  await expect(t.start()).rejects.toMatchObject({issue:'rules'})
  expect(t.wires).toHaveLength(2)
  expect(t.wires[1].input.files).toEqual(t.wires[0].input.files)
})
test('an incorrect correction is measured against the original, then repaired using just the faulty code',async()=>{
  const t=run(project,prompt,{...patch,edits:[{...fragment,after:'(i.left?8:0)-(i.right?8:0)'}]},patch,review)
  const result=await t.start()
  expect(t.wires[1].input.diagnostic).toContain('still reversed')
  expect(result.repaired).toBe(true)
  expect(result.config.creative!.scripts[3].source).toContain(fragment.after)
})
test('composed programs preserve dispatch, source of unrelated systems and existing tests',async()=>{
  const prior=applyProgram({result:'project',format:'2d',title:'Ice',objective:'Move',memory:'',
    init:['s.x=480;'],draw:[project.scripts[2].source],update:[],modules:[],
    composition:{systems:[{id:'travel',label:'Steer',dependsOn:[],update:['s.x+='+fragment.before+';']},
      {id:'scoreline',label:'Done',dependsOn:['travel'],update:['if(s.x>=720)win();']}],
      tests:[{actions:['wait 5'],field:'s.x',op:'eq',value:480}],remove:[]}},'2d')
  const t=run(prior,prompt,patch,review)
  const result=await t.start()
  const next=result.config.creative!
  expect(readComposition(next)?.tests).toEqual(readComposition(prior)?.tests)
  expect(next.scripts.filter(f=>f.id!=='travel')).toEqual(prior.scripts.filter(f=>f.id!=='travel'))
  expect(t.wires[0].input.files.find((f:{id:string})=>f.id==='update').source).toBe('')
  expect(t.wires[0].input.current).toBeUndefined()
})
test('a truncated review gets a compact retry and never regenerates code',async()=>{
  const t=run(project,prompt,patch,'cut',review)
  const result=await t.start()
  expect(t.wires.map(w=>w.text.format.name)).toEqual(['jotcade_incremental_v1','jotcade_review_v1','jotcade_review_v1'])
  expect(result.repaired).toBe(true)
})
test('a reviewer cannot replace an inherited route with one that masks a regression',async()=>{
  const prior=applyProgram({result:'project',format:'2d',title:'Ice',objective:'Move',memory:'',
    init:['s.x=480;'],draw:[project.scripts[2].source],update:[],modules:[],
    composition:{systems:[{id:'travel',label:'Steer',dependsOn:[],update:['if(i.right)s.x+=2;if(s.x>=700)win();']}],
      tests:[{actions:['right 6'],field:'s.x',op:'eq',value:492}],remove:[]}},'2d')
  const bad={...patch,edits:[{...fragment,before:'s.x+=2;',after:'s.x+=4;'}]}
  const retests=[{index:0,test:{actions:['right 3'],field:'s.x',op:'eq',value:492}}]
  const t=run(prior,'Fix movement lag.',bad,{...review,retests},{result:'unsupported',edits:[],more:false})
  await expect(t.start()).rejects.toMatchObject({issue:'unsupported'})
  expect(t.wires[2].input.diagnostic).toContain('right 6')
  expect(readComposition(prior)?.tests[0].actions).toEqual('right 6')
})
test('never sends a full regeneration on refusal or commits an unfinished series of patches',async()=>{
  const partial={...patch,more:true}
  const t=run(project,prompt,partial,{result:'unsafe',edits:[],more:false})
  await expect(t.start()).rejects.toMatchObject({issue:'unsafe'})
  expect(t.wires).toHaveLength(2)
  expect(project.scripts.at(-1)?.source).toContain(fragment.before)
})
test('separates focused corrections from new content and explicit rewrites',()=>{
  for(const text of ['Când apăs stânga se duce la dreapta.',prompt,'Fix the collision','Change only jump speed','Inversează tastele','Rebind jump to Space'])expect(correctionRequest(text)).toBe(true)
  for(const text of ['Rescrie tot jocul','Add a new level','Create a new game'])expect(correctionRequest(text)).toBe(false)
})
