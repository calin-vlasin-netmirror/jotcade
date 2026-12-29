import {expect,test,vi} from 'vitest'
import {buildStage,designGame} from '.'
import {actionFits} from './design'
import {compileAction,playAction} from './waveAction'
import {waveSamples} from './waveSamples'
import {readAction} from '../../src/bases/action'
import {checkProject} from '../../src/creative/project'
import {isGameDesign} from '../../src/director/types'
import type {PreviewError} from '../openai'

// Each game is really played by the test player, also on a busy computer.
vi.setConfig({testTimeout:30_000})
const [bees]=waveSamples,dragon=waveSamples[5]
const idea=bees.prompt+' Vreau 4 valuri.'
const roles=['director','design','gameplay','qa'].map(role=>({role,brief:'Build and test the fight'}))
const step={title:'Lupta',prompt:'A bear defends a hive from wasps.',acceptance:'The bear moves and fights',check:'controls',proofs:[],roles:['gameplay','qa']}
const design={result:'design',format:'2d',assembly:'waveAction',hazardGoal:'none',title:bees.title,concept:'Apără stupul',controls:'Săgeți și Space',
  goal:'Trece de valuri',art:'Livadă',audio:'Efecte',constraints:[],mechanics:[],roles,steps:[step]}
function mock(...replies:unknown[]){
  const record=vi.fn(),bodies:{input:string;instructions:string;max_output_tokens:number;text:{format:{name:string;schema:{properties:Record<string,{enum?:string[]}>}}}}[]=[]
  const send=vi.fn<typeof fetch>().mockImplementation(async(_url,init)=>{
    bodies.push(JSON.parse(String(init?.body)))
    if(!replies.length)throw Error('Unexpected provider request')
    return Response.json({status:'completed',usage:{input_tokens:111,output_tokens:57,input_tokens_details:{cached_tokens:12}},
      output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(replies.shift())}]}]})
  })
  return {record,send,bodies}
}

test('one sentence becomes a finished action game in two requests, without a paid check',async()=>{
  const {send,record,bodies}=mock(design,bees.answer)
  const plan=await designGame({prompt:idea,autoRoute:true},'test',send,record)
  expect(bodies[0].text.format.schema.properties.assembly.enum).toContain('waveAction')
  expect(bodies[0].instructions).toContain('waveAction is a tested base')
  expect(plan).toMatchObject({assembly:'waveAction',steps:[{check:'controls'}]})
  expect(plan.steps).toHaveLength(1)
  expect(plan.mechanics).toBeUndefined()
  expect(isGameDesign(plan)).toBe(true)
  const output=await buildStage({prompt:idea,design:plan,index:0,preview:true,components:true,inferredPlan:true},'test',send,record)
  expect(send).toHaveBeenCalledTimes(2)
  expect(bodies[1].text.format.name).toBe('jotcade_wave_action_v1')
  expect(JSON.parse(bodies[1].input).prompt).toContain(idea)
  expect(bodies[1].text.format.schema.properties.camera.enum).toEqual(['arena2d','scroll2d','side2d'])
  expect(output).toMatchObject({provisional:true,autoplay:{verdict:'clean'},playtest:{won:true}})
  const spec=readAction(output.config.creative)!
  expect(spec).toMatchObject({title:bees.title,waves:4,goal:'defend',hero:{figure:'bear'}})
  expect(spec.twist.code?.step.length).toBeGreaterThan(5)
})
test('a 3D plan only offers 3D cameras',async()=>{
  const {send,record,bodies}=mock({...design,format:'3d',title:dragon.title},dragon.answer)
  const text=dragon.prompt+' Bătălie cu un boss.'
  const plan=await designGame({prompt:text,format:'3d',autoRoute:true},'test',send,record)
  expect(plan).toMatchObject({assembly:'waveAction',format:'3d'})
  const output=await buildStage({prompt:text,design:plan,index:0,preview:true,components:true,inferredPlan:true},'test',send,record)
  expect(bodies[1].text.format.schema.properties.camera.enum).toEqual(['arena3d','scroll3d'])
  expect(output.config.creative?.format).toBe('3d')
})
test('the base is not offered for a complex game or for another kind of game',async()=>{
  for(const input of [{prompt:idea,rich:true},{prompt:'A quiet puzzle about folding paper boats.'}]){
    const {send,record,bodies}=mock({...design,assembly:'custom'})
    await designGame({...input,autoRoute:true},'test',send,record).catch(()=>undefined)
    expect(bodies[0].text.format.schema.properties.assembly?.enum??[]).not.toContain('waveAction')
  }
})
test.each([
  ['Vreau un joc cu zombi care vin în valuri',true],['Space shooter with bosses',true],['Un cavaler se luptă cu dragoni în arenă',true],
  ['Survive a swarm of robot bees',true],['Apără castelul de monștri',true],
  ['Tower defense with waves of enemies',false],['A chess game against a robot',false],['Joc de curse cu inamici',false],['Fotbal cu roboți',false],
  ['First person zombie shooter',false],['A farm simulator',false],['Un joc cu pisici care prind pește',false],
] as const)('%s: %s',(text,fits)=>{
  expect(actionFits(text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase())).toBe(fits)
})
test('a mechanic that stops the game gives way to its simple version',()=>{
  for(const step of [['p.nowhere.x=1;'],['if(true){'],['fetch("https://example.com");']]){
    const twist=bees.answer.twist as {code:object}
    const {project,codeError,fair}=compileAction({...bees.answer,twist:{...twist,code:{...twist.code,step}}},bees.title)
    expect(codeError).toBeTruthy()
    expect(fair).toBe(true)
    expect(readAction(project)?.twist.code).toBeNull()
    expect(checkProject(project)).toEqual([])
  }
})
test('small slips are mended without another request',()=>{
  const {answer}=bees
  const {project}=compileAction({...answer,camera:'arena3d',locale:'custom',words:['x'],objective:'Apără <b>stupul</b> '+'de viespi '.repeat(20),
    figures:[{id:'bear',turn:false,parts:['circle 0 0 .8 body','blob 1 2 3','circle 0 -.6 .4 trim']}],
    hero:{...answer.hero as object,figure:'Bear',name:''},core:null},bees.title)
  const spec=readAction(project)!
  expect(spec).toMatchObject({camera:'arena2d',locale:'en',hero:{figure:'bear',name:bees.title},core:{figure:'reactor'}})
  expect(spec.figures[0].parts).toHaveLength(2)
  expect(spec.objective).not.toMatch(/[<>]/)
  expect(spec.objective.length).toBeLessThanOrEqual(110)
})
test('an answer without a game explains why',()=>{
  const issue=(answer:Record<string,unknown>)=>{try{compileAction(answer,'Game')}catch(error){return (error as PreviewError).issue}}
  expect(issue({...bees.answer,result:'unsupported'})).toBe('playtest')
  expect(issue({...bees.answer,result:'unsafe'})).toBe('unsafe')
  expect(issue({...bees.answer,foes:[]})).toBe('rules')
})
test('the report of the test player is reused for exactly the same game',()=>{
  const {project}=compileAction(bees.answer,bees.title)
  const report=playAction(project)!
  expect(report).toMatchObject({verdict:'clean',won:{tick:expect.any(Number)},lost:{tick:expect.any(Number)}})
  expect(playAction(project)).toBe(report)
  expect(playAction({...project,scripts:project.scripts.slice(1)})).toBeUndefined()
})
test('keeps characters out of the scenery and replaces labels that were never translated',()=>{
  const answer={...bees.answer,locale:'custom',words:['wave','boss','choose','start','core','time','won','lost','level','move','pick','incoming'],
    look:{...bees.answer.look as object,decor:['cloud','hero','enemy','flower']}}
  const spec=readAction(compileAction(answer,bees.title).project)!
  expect(spec.look.decor).toEqual(['cloud','flower'])
  expect(spec).toMatchObject({locale:'en',words:[]})
})
test('a mechanic without its code explains the rule that really runs',()=>{
  const twist={...bees.answer.twist as object,rule:{on:'gather',every:3,effect:'nova'},hint:'Strânge coji, apoi apasă E ca să eliberezi o undă.'}
  const empty=readAction(compileAction({...bees.answer,twist:{...twist,code:null}},bees.title).project)!
  expect(empty.twist.hint).toBe('La fiecare 3 obiecte adunate: o undă lovește tot în jur.')
  const broken=compileAction({...bees.answer,twist:{...twist,hint:'Strânge coji pentru o undă.',code:{init:[],step:['missing(1)'],kill:[],hurt:[],wave:[],draw:[]}}},bees.title)
  expect(broken.codeError).toBeTruthy()
  expect(readAction(broken.project)!.twist.hint).toContain('La fiecare 3 obiecte')
  const fine=readAction(compileAction({...bees.answer,twist:{...twist,hint:'Strânge trei coji pentru o undă.',code:null}},bees.title).project)!
  expect(fine.twist.hint).toBe('Strânge trei coji pentru o undă.')
})
