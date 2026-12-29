import {expect,test,vi} from 'vitest'
import {buildStage,designGame} from '.'
import {actionFits,buildingFits,puzzleFits} from './design'
import {buildRequest,compileBuild,mendBuild,playBuild} from './buildBoard'
import {buildSamples} from './buildSamples'
import {puzzleSamples} from './puzzleSamples'
import {readBuild} from '../../src/bases/build'
import {checkProject} from '../../src/creative/project'
import {isGameDesign,type GameDesign} from '../../src/director/types'
import type {PreviewError} from '../openai'

vi.setConfig({testTimeout:60_000})
const [orchard,relay,,,town]=buildSamples
const roles=['director','design','gameplay','qa'].map(role=>({role,brief:'Build and test the defense'}))
const step={title:'Orchard',prompt:'Defend the orchard with hives and slingshots.',acceptance:'Towers can be placed',check:'controls',proofs:[],roles:['gameplay','qa']}
const design={result:'design',format:'2d',assembly:'buildDefend',hazardGoal:'none',title:orchard.title,concept:'Apără livada',controls:'Atingere și taste',
  goal:'Rezistă opt valuri',art:'Livadă',audio:'Efecte',constraints:[],mechanics:[],roles,steps:[step]}
function mock(...replies:unknown[]){
  const record=vi.fn(),bodies:{input:string;instructions:string;text:{format:{name:string;schema:{properties:Record<string,{enum?:string[]}>}}}}[]=[]
  const send=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{
    bodies.push(JSON.parse(String(init?.body)))
    if(!replies.length)throw Error('Unexpected provider request')
    return Response.json({status:'completed',usage:{input_tokens:111,output_tokens:57,input_tokens_details:{cached_tokens:12}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(replies.shift())}]}]})
  })
  return {record,send,bodies}
}
test('one sentence becomes a finished tower defense in two requests, without a paid check',async()=>{
  const {send,record,bodies}=mock(design,orchard.answer)
  const plan=await designGame({prompt:orchard.prompt,autoRoute:true},'test',send,record)
  expect(bodies[0].text.format.schema.properties.assembly.enum).toContain('buildDefend')
  expect(bodies[0].instructions).toContain('buildDefend is a tested base')
  expect(plan).toMatchObject({assembly:'buildDefend',format:'2d',steps:[{check:'controls'}]})
  expect(plan.mechanics).toBeUndefined()
  expect(isGameDesign(plan)).toBe(true)
  const output=await buildStage({prompt:orchard.prompt,design:plan,index:0,preview:true,components:true,inferredPlan:true},'test',send,record)
  expect(send).toHaveBeenCalledTimes(2)
  expect(bodies[1].text.format.name).toBe('jotcade_build_board_v1')
  expect(output).toMatchObject({provisional:true,autoplay:{verdict:'clean'},playtest:{won:true}})
  expect(readBuild(output.config.creative)).toMatchObject({title:orchard.title,goal:'waves',locale:'ro'})
})
test('the plan decides between 2D and 3D',async()=>{
  const {send,record}=mock({...design,title:relay.title,format:'3d'},{...relay.answer,view:undefined})
  const plan=await designGame({prompt:relay.prompt,autoRoute:true},'test',send,record)
  const output=await buildStage({prompt:relay.prompt,design:plan,index:0,preview:true,components:true,inferredPlan:true},'test',send,record)
  expect(output.config.creative).toMatchObject({format:'3d'})
})
test('the base is not offered for a complex order or another kind of game',async()=>{
  for(const input of [{prompt:orchard.prompt,rich:true},{prompt:'A cat that chases butterflies in a garden.'}]){
    const {send,record,bodies}=mock({...design,assembly:'custom'})
    await designGame({...input,autoRoute:true},'test',send,record).catch(()=>undefined)
    expect(bodies[0].text.format.schema.properties.assembly?.enum??[]).not.toContain('buildDefend')
  }
})
const plain=(text:string)=>text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
test.each([
  ['Tower defense cu pinguini',true],['A tower defence game about bees',true],['Vreau să construiesc un oraș medieval',true],['City builder on Mars',true],['Build a small village with farms',true],
  ['Un joc în care ridici o fermă și o colonie',true],['Factory tycoon with candy',true],['Pune turnuri și apără castelul de goblini',true],['Space colony manager',true],
  ['First person castle defense with towers',false],['Climb the tower by jumping',false],['Turnul din Hanoi',false],['A MOBA with towers and lanes',false],['Minecraft with towers',false],
  ['Un joc cu pisici care prind pește',false],['Curse de mașini',false],['A puzzle about a tower',false],['RTS with a base and army',false],
] as const)('%s: %s',(text,fits)=>{
  expect(buildingFits(plain(text))).toBe(fits)
})
test('the bases are never offered for each other by their own examples',()=>{
  for(const {prompt} of buildSamples)expect([prompt,buildingFits(plain(prompt))||/^(?:apara reciful|port de pirati|castel medieval)/.test(plain(prompt)),puzzleFits(plain(prompt))]).toEqual([prompt,true,false])
  for(const {prompt} of puzzleSamples)expect([prompt,buildingFits(plain(prompt))]).toEqual([prompt,false])
})
test('small slips are mended without another request',()=>{
  const {answer}=orchard,buildings=answer.buildings as object[]
  const spec=mendBuild({...answer,locale:'custom',words:['x'],objective:'Apără <b>livada</b> '+'de gândaci '.repeat(20),
    buildings:buildings.map((item,k)=>k?{...item,makes:3,needs:0}:{...item,figure:'dragonfly',name:'',near:0}),map:{...answer.map as object,shape:'none',decor:['tree','house']}},orchard.title,'3d')
  expect(spec).toMatchObject({locale:'en',words:[],view:'3d',map:{shape:'bend',decor:['tree','rock']}})
  expect(spec.buildings[0]).toMatchObject({name:'Building 1',figure:'turret',near:-1})
  expect(spec.buildings.every(item=>item.makes===-1&&item.needs===-1)).toBe(true)
  expect(spec.objective).not.toMatch(/[<>]/)
})
test('a peaceful game drops what only makes sense with enemies',()=>{
  const gun={name:'Turn',figure:'turret',color:'#ff0000',trim:'#ffffff',role:'gun',price:1,makes:-1,needs:-1,near:-1}
  const spec=mendBuild({...town.answer,buildings:[gun,...(town.answer.buildings as {near:number}[]).map(item=>({...item,near:item.near<0?-1:item.near+1}))],foes:orchard.answer.foes,boss:orchard.answer.boss},town.title,'2d')
  expect(spec).toMatchObject({waves:0,foes:[],boss:null,map:{shape:'none'}})
  expect(spec.buildings.map(item=>[item.name,item.near<0?'':spec.buildings[item.near].name])).toEqual([['Ogor',''],['Moară','Ogor'],['Casă','Biserică'],['Târg',''],['Biserică','']])
})
test('a mechanic that stops the game gives way to its simple version, with a line that is true',()=>{
  const twist=orchard.answer.twist as object
  const good={init:[],step:[],kill:[],leak:[],build:[],wave:[],make:[],draw:[]}
  for(const part of [{step:['t.nowhere.x=1;']},{step:['if(true){']},{build:['fetch("https://example.com");']},{draw:['missing(1);']}]){
    const {project,codeError,fair}=compileBuild({...orchard.answer,twist:{...twist,code:{...good,...part}}},orchard.title,'2d')
    expect(codeError).toBeTruthy()
    expect(fair).toBe(true)
    expect(readBuild(project)?.twist).toMatchObject({code:null,hint:expect.stringContaining('25')})
    expect(checkProject(project)).toEqual([])
  }
})
test('an answer without a game explains why',()=>{
  const issue=(answer:Record<string,unknown>)=>{try{compileBuild(answer,'Game','2d')}catch(error){return (error as PreviewError).issue}}
  expect(issue({...orchard.answer,result:'unsupported'})).toBe('playtest')
  expect(issue({...orchard.answer,result:'rights'})).toBe('rights')
  expect(issue({...orchard.answer,buildings:[]})).toBe('rules')
  expect(issue({...orchard.answer,foes:[]})).toBe('rules')
})
test('the report of the test player is reused for exactly the same game',()=>{
  const {project}=compileBuild(orchard.answer,orchard.title,'2d'),report=playBuild(project)!
  expect(report).toMatchObject({verdict:'clean',won:{tick:expect.any(Number)},lost:{tick:expect.any(Number)}})
  expect(playBuild(project)).toBe(report)
  expect(playBuild({...project,scripts:project.scripts.slice(1)})).toBeUndefined()
})
test('the request to the model stays small',()=>{
  const body=buildRequest(orchard.prompt,design as unknown as GameDesign)
  expect(new TextEncoder().encode(body).length).toBeLessThan(26*1024)
})
