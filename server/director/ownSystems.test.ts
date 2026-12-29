import {expect,test,vi} from 'vitest'
import {compileSystems,kitFor,playBase,systemsRequest,systemsResponse} from './ownSystems'
import {ownSamples} from './ownSamples'
import {compileAction} from './waveAction'
import {waveSamples} from './waveSamples'
import {compileBuild} from './buildBoard'
import {buildSamples} from './buildSamples'
import {compilePuzzle} from './puzzleBoard'
import {puzzleSamples} from './puzzleSamples'
import {ownFailure} from '../creativeRepair'
import {checkProject} from '../../src/creative/project'
import type {CreativeProject} from '../../src/creative/types'
import {isGameDesign} from '../../src/director/types'
import {buildStage,designGame} from '.'

vi.setConfig({testTimeout:60_000})
const [bear]=waveSamples,[orchard]=buildSamples,[oven]=puzzleSamples
const games:Record<keyof typeof ownSamples,()=>CreativeProject>={
  action:()=>compileAction(bear.answer,bear.title,'2d').project,
  build:()=>compileBuild(orchard.answer,orchard.title,'2d').project,
  puzzle:()=>compilePuzzle(oven.answer,oven.title).project,
}
const own=(game:CreativeProject)=>game.scripts.find(file=>file.id==='twist')!.source
test.each(Object.keys(ownSamples) as (keyof typeof ownSamples)[])('own systems join the %s base and the test player still wins',name=>{
  const before=games[name](),game=compileSystems(ownSamples[name],before)
  expect(checkProject(game)).toEqual([])
  expect(own(game)).toContain(ownSamples[name].systems[1].name)
  // Only the open file changes, and the name of the mechanic where it is shown.
  const changed=game.scripts.filter((file,k)=>file.source!==before.scripts[k].source).map(file=>file.id)
  expect(changed.filter(id=>!['init','update','rounds','panel','twist'].includes(id))).toEqual([])
  expect(playBase(game)).toMatchObject({verdict:'clean',won:{tick:expect.any(Number)}})
  // A repair starts from the finished file.
  expect(kitFor(game)).toBeDefined()
  expect(compileSystems(ownSamples[name],game).scripts).toEqual(game.scripts)
})
test('the request carries the rules of the game, not its drawing or its long header',()=>{
  const before=games.build(),step={title:'Seva',prompt:'Seva, furtuna și roiul.',acceptance:'Furtuna trece pe hartă',roles:['gameplay' as const,'qa' as const]}
  const body=JSON.parse(systemsRequest(orchard.prompt,before,step,{diagnostic:'Prea greu'})),input=JSON.parse(body.input)
  expect(body.text.format.name).toBe('jotcade_own_systems_v1')
  expect(Object.keys(body.text.format.schema.properties.code.properties)).toEqual(['init','step','kill','leak','build','wave','make','draw'])
  expect(input).toMatchObject({plan:step.prompt,language:'Romanian',repair:{diagnostic:'Prea greu'},game:{title:orchard.title,format:'2d'}})
  const ids=input.files.map((file:{id:string})=>file.id)
  expect(ids).toEqual(expect.arrayContaining(['init','twist','tools','foes','flow']))
  expect(ids).not.toEqual(expect.arrayContaining(['panel']))
  expect(JSON.stringify(input)).not.toContain('@jotcade-base')
  expect(new TextEncoder().encode(JSON.stringify(body)).length).toBeLessThan(100*1024)
})
const failing=(change:(answer:Record<string,any>)=>void,game=games.build())=>{
  const answer=structuredClone(ownSamples.build) as Record<string,any>
  change(answer)
  try{compileSystems(answer,game)}catch(error){return (error as Error).message}
  return 'passed'
}
test('a broken file is refused with a reason that helps the next answer',()=>{
  const game=games.build()
  expect(failing(a=>{a.code.step=['t.fill=;']},game)).toMatch(/^The code for step has an error\./)
  expect(failing(a=>{a.code.kill=['}','function other(){']},game)).toBe('The code for kill closes its function too early.')
  expect(failing(a=>{a.helpers.push('s.life=99;')},game)).toBe('Put only complete function declarations in helpers.')
  expect(failing(a=>{a.code.step.push('while(true){}')},game)).toMatch(/^The own systems did not pass validation\./)
  expect(failing(a=>{a.code.step.push('if(s.wave>1){let q=t.missing.x;}')},game)).toMatch(/^The game stopped while the test player used the own systems\./)
  expect(failing(a=>{a.code.wave.push('if(s.wave>1){s.life=0;finish(0);}')},game)).toMatch(/can no longer win/)
  expect(failing(a=>{a.code.step.push('hurtAll(999);')},game)).toMatch(/won without playing/)
  expect(failing(a=>{a.result='unsupported'},game)).toMatch(/custom mechanics/)
  expect(failing(a=>{a.helpers=Array(130).fill('// '+'x'.repeat(200))},game)).toMatch(/too long/)
})
test('the next attempt learns what failed and writes one small system',()=>{
  const before=games.build(),step={title:'Seva',prompt:'Seva, furtuna și roiul.',acceptance:'Furtuna trece pe hartă',roles:['gameplay' as const,'qa' as const]}
  const answer=structuredClone(ownSamples.build) as Record<string,any>
  answer.code.step=['t.fill=;']
  let fault:unknown
  try{compileSystems(answer,before)}catch(error){fault=error}
  expect(ownFailure(fault)).toMatch(/^The code for step has an error\./)
  const small=JSON.parse(systemsRequest(orchard.prompt,before,step,{diagnostic:ownFailure(fault)},true))
  expect(small.text.format.schema.properties.systems).toMatchObject({minItems:1,maxItems:1})
  expect(small.instructions).toContain('exactly ONE system')
  expect(small).toMatchObject({compact:true})
  expect(JSON.parse(systemsRequest(orchard.prompt,before,step))).not.toHaveProperty('compact')
  expect(JSON.parse(systemsRequest(orchard.prompt,before,step,{diagnostic:'x',rejected:answer}))).toMatchObject({compact:true})
})
test('a first line that is already written does not break the answer',()=>{
  const answer=structuredClone(ownSamples.build) as Record<string,any>
  answer.code.step.unshift('let t = s.tw;')
  expect(own(compileSystems(answer,games.build()))).toBe(own(compileSystems(ownSamples.build,games.build())))
})
test('the answer becomes a full project for the usual checks',()=>{
  const before=games.puzzle(),wire=systemsResponse(ownSamples.puzzle,before)
  expect(wire).toMatchObject({result:'project',format:'2d',title:before.title})
  expect((wire.modules as {id:string}[]).map(file=>file.id)).toEqual(before.scripts.slice(3).map(file=>file.id))
  expect(kitFor(undefined)).toBeUndefined()
  expect(kitFor({...before,scripts:before.scripts.map(file=>file.id==='flow'?{...file,source:file.source+'\n// changed'}:file)})).toBeUndefined()
})

const roles=['director','design','gameplay','qa'].map(role=>({role,brief:'Build and test the defense'}))
const first={title:'Livada',prompt:'Apără livada cu stupi și praștii.',acceptance:'Turnurile se pot pune',check:'win',proofs:[],roles:['gameplay','qa']}
const later={title:'Seva și furtuna',prompt:'Inamicii lasă sevă, norul lovește, roiul grăbește clădirile.',acceptance:'Norul trece pe hartă',check:'win',proofs:[],roles:['gameplay','qa']}
const plan={result:'design',format:'2d',assembly:'buildDefend',hazardGoal:'none',title:orchard.title,concept:'Apără livada',controls:'Atingere și taste',
  goal:'Rezistă opt valuri',art:'Livadă',audio:'Efecte',constraints:[],mechanics:[],roles,steps:[first,later]}
function service(...replies:unknown[]){
  const record=vi.fn(),bodies:{input:string;instructions:string;text:{format:{name:string}}}[]=[]
  const send=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{
    bodies.push(JSON.parse(String(init?.body)))
    if(!replies.length)throw Error('Unexpected provider request')
    return Response.json({status:'completed',usage:{input_tokens:111,output_tokens:57,input_tokens_details:{cached_tokens:12}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(replies.shift())}]}]})
  })
  return {record,send,bodies}
}
test('a complex order starts from a tested base and adds its own systems in a second step',async()=>{
  const {send,record,bodies}=service(plan,orchard.answer,ownSamples.build)
  const design=await designGame({prompt:orchard.prompt,autoRoute:true,inferredPlan:true,rich:true},'test',send,record)
  expect(bodies[0].instructions).toContain('For this COMPLEX order the rules of the tested bases change.')
  expect(design).toMatchObject({assembly:'buildDefend',steps:[{check:'controls',proofs:[{control:'right'}]},{title:later.title,prompt:later.prompt,check:'controls',proofs:[{effect:'manual'}]}]})
  expect(isGameDesign(design)).toBe(true)
  // The base may not refuse for a rule that the second step brings.
  const common={prompt:orchard.prompt,design,components:true,inferredPlan:true,rich:true}
  const base=await buildStage({...common,index:0,preview:true},'test',send,record)
  expect(base).toMatchObject({provisional:true,autoplay:{verdict:'clean',base:true}})
  expect(bodies[1].instructions).toContain('This is step one of two')
  expect(bodies[1].instructions).not.toContain('Return unsupported')
  expect(JSON.stringify(bodies[1].text)).not.toContain('unsupported')
  expect(JSON.parse(bodies[1].input)).toMatchObject({laterStep:{prompt:later.prompt},design:{steps:[{title:first.title}]}})
  expect(JSON.parse(bodies[1].input).design.steps).toHaveLength(1)
  const game=await buildStage({...common,index:1,base:base.config,memory:base.memory},'test',send,record)
  expect(send).toHaveBeenCalledTimes(3)
  expect(bodies[2].text.format.name).toBe('jotcade_own_systems_v1')
  expect(game).toMatchObject({provisional:true,autoplay:{verdict:'clean',base:true},playtest:{won:true},config:{title:orchard.title}})
  expect(own(game.config.creative!)).toContain('function myStorm()')
  // A finding of the browser rewrites only the same file.
  const fix=service(ownSamples.build)
  const repaired=await buildStage({...common,index:1,base:game.config,memory:game.memory,repair:'Norul acoperă indicatorul.',runtimeRepair:true},'test',fix.send,record)
  expect(JSON.parse(fix.bodies[0].input)).toMatchObject({repair:{diagnostic:'Norul acoperă indicatorul.'}})
  expect(repaired).toMatchObject({provisional:true,repaired:true})
})
test('a plan with one step or three still gives a complex game exactly one step for its own systems',async()=>{
  const architecture={actors:'Stupi',layout:'Livadă',progression:'Valuri',economy:'Miere',systems:[{name:'Seva',input:'inamici învinși',output:'roi'}],conflicts:[]}
  for(const [steps,text] of [[[first],'Seva: inamici învinși → roi.'],[[first,later,{...later,prompt:'Un al treilea sistem.'}],later.prompt+' Un al treilea sistem.']] as const){
    const {send,record}=service({...plan,architecture,steps})
    const design=await designGame({prompt:orchard.prompt,autoRoute:true,inferredPlan:true,rich:true},'test',send,record)
    expect(design.steps).toHaveLength(2)
    expect(design.steps[1].prompt).toContain(text)
    expect(isGameDesign(design)).toBe(true)
  }
})
test('own systems that break the game get one correction with the reason inside the same step',async()=>{
  const base=compileBuild(orchard.answer,orchard.title,'2d').project
  const broken={...ownSamples.build,code:{...ownSamples.build.code,step:['if(s.wave>1){let q=t.missing.x;}']}}
  const {send,record,bodies}=service({...plan},broken,ownSamples.build)
  const design=await designGame({prompt:orchard.prompt,autoRoute:true,inferredPlan:true,rich:true},'test',send,record)
  const {creativeWorld}=await import('../../src/creative/project')
  const game=await buildStage({prompt:orchard.prompt,design,index:1,base:creativeWorld(base),components:true,inferredPlan:true,rich:true},'test',send,record)
  expect(game).toMatchObject({provisional:true,repaired:true})
  expect(bodies[2].input).toContain('The game stopped while the test player used the own systems.')
})
