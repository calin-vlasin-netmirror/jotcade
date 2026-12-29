import {expect,test,vi} from 'vitest'
import {buildStage,designGame} from '.'
import {actionFits,puzzleFits} from './design'
import {compilePuzzle,mendPuzzle,playPuzzle,puzzleRequest} from './puzzleBoard'
import {puzzleSamples} from './puzzleSamples'
import {readPuzzle} from '../../src/bases/puzzle'
import {checkProject} from '../../src/creative/project'
import {isGameDesign,type GameDesign} from '../../src/director/types'
import type {PreviewError} from '../openai'

vi.setConfig({testTimeout:30_000})
const [oven,,,groups,,,pairs,,,,,,birds]=puzzleSamples
const roles=['director','design','gameplay','qa'].map(role=>({role,brief:'Build and test the puzzle'}))
const step={title:'Puzzle',prompt:'Guess a five letter word from the kitchen.',acceptance:'Letters can be typed',check:'controls',proofs:[],roles:['gameplay','qa']}
const design={result:'design',format:'2d',assembly:'puzzleBoard',hazardGoal:'none',title:oven.title,concept:'Ghicește cuvântul',controls:'Tastatură și atingere',
  goal:'Rezolvă rundele',art:'Bucătărie',audio:'Efecte',constraints:[],mechanics:[],roles,steps:[step]}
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

test('one sentence becomes a finished puzzle in two requests, without a paid check',async()=>{
  const {send,record,bodies}=mock(design,oven.answer)
  const plan=await designGame({prompt:oven.prompt,autoRoute:true},'test',send,record)
  expect(bodies[0].text.format.schema.properties.assembly.enum).toContain('puzzleBoard')
  expect(bodies[0].instructions).toContain('puzzleBoard is a tested 2D base')
  expect(plan).toMatchObject({assembly:'puzzleBoard',format:'2d',steps:[{check:'controls'}]})
  expect(plan.mechanics).toBeUndefined()
  expect(isGameDesign(plan)).toBe(true)
  const output=await buildStage({prompt:oven.prompt,design:plan,index:0,preview:true,components:true,inferredPlan:true},'test',send,record)
  expect(send).toHaveBeenCalledTimes(2)
  expect(bodies[1].text.format.name).toBe('jotcade_puzzle_board_v1')
  expect(output).toMatchObject({provisional:true,autoplay:{verdict:'clean'},playtest:{won:true}})
  expect(readPuzzle(output.config.creative)).toMatchObject({title:oven.title,puzzle:'guess',locale:'ro'})
})
test('the base is not offered for a complex order, for 3D or for another kind of game',async()=>{
  for(const input of [{prompt:oven.prompt,rich:true},{prompt:oven.prompt,format:'3d' as const},{prompt:'A cat that chases butterflies in a garden.'}]){
    const {send,record,bodies}=mock({...design,assembly:'custom'})
    await designGame({...input,autoRoute:true},'test',send,record).catch(()=>undefined)
    expect(bodies[0].text.format.schema.properties.assembly?.enum??[]).not.toContain('puzzleBoard')
  }
})
test('a puzzle plan is always flat',()=>{
  const {result,hazardGoal,mechanics,...plan}=design
  void [result,hazardGoal,mechanics]
  const steps=[{...step,proofs:[{label:'Move',control:'right',effect:'change'}]}]
  expect(isGameDesign({...plan,steps})).toBe(true)
  expect(isGameDesign({...plan,steps,format:'3d'})).toBe(false)
})
const plain=(text:string)=>text.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
test.each([
  ['Un joc de cuvinte zilnic',true],['A daily word game about birds',true],['Sudoku cu animale',true],['Quiz despre istoria României',true],['Match three with candies',true],
  ['Un puzzle cu oglinzi și lumină',true],['2048 cu pisici',true],['Sort coloured water in bottles',true],['Rebus pentru copii',true],['Memory cu fructe',true],
  ['A platformer with puzzles',false],['Escape room puzzle with a story',false],['Tetris with gems',false],['A chess puzzle',false],['Puzzle shooter with enemies',false],
  ['Un joc cu pisici care prind pește',false],['3D puzzle cube',false],['Curse de mașini',false],['Space shooter with bosses',false],
] as const)('%s: %s',(text,fits)=>{
  expect(puzzleFits(plain(text))).toBe(fits)
})
test('the two bases are never offered for the same order by their own examples',()=>{
  for(const {prompt} of puzzleSamples)expect([prompt,puzzleFits(plain(prompt)),actionFits(plain(prompt))]).toEqual([prompt,true,false])
})
test('small slips are mended without another request',()=>{
  const {answer}=pairs
  const spec=mendPuzzle({...answer,limit:'mistakes',locale:'custom',words:['x'],objective:'Găsește <b>perechile</b> '+'din pădure '.repeat(20),
    pieces:[...(answer.pieces as {name:string;figure:string}[]).map((piece,k)=>k?piece:{...piece,figure:'dragonfly',name:''})]},pairs.title)
  expect(spec).toMatchObject({limit:'time',locale:'en',words:[]})
  expect(spec.pieces[0].name).toBe('Piece 1')
  expect(spec.objective).not.toMatch(/[<>]/)
  expect(spec.objective.length).toBeLessThanOrEqual(110)
  // One bad entry goes. The rest of the content stays.
  const list=groups.answer.content as {name:string;items:string[]}[]
  const kept=mendPuzzle({...groups.answer,content:[{name:'Broken',items:['one']},...list,list[0]]},groups.title)
  expect(kept.content).toHaveLength(list.length)
})
test('a long puzzle stays inside one run',()=>{
  const numbers=puzzleSamples.find(({answer})=>answer.puzzle==='numbers')!
  expect(mendPuzzle({...numbers.answer,rounds:12},numbers.title).rounds).toBe(3)
})
test('a mechanic that stops the game gives way to its simple version, with a line that is true',()=>{
  const twist=pairs.answer.twist as {code:object}
  for(const part of [{step:['t.nowhere.x=1;']},{step:['if(true){']},{step:['fetch("https://example.com");']},{draw:['missing(1);']}]){
    const {project,codeError,fair}=compilePuzzle({...pairs.answer,twist:{...twist,code:{...twist.code,...part}}},pairs.title)
    expect(codeError).toBeTruthy()
    expect(fair).toBe(true)
    expect(readPuzzle(project)?.twist).toMatchObject({code:null,hint:expect.stringContaining('25')})
    expect(checkProject(project)).toEqual([])
  }
})
test('an answer without a game explains why',()=>{
  const issue=(answer:Record<string,unknown>)=>{try{compilePuzzle(answer,'Game')}catch(error){return (error as PreviewError).issue}}
  expect(issue({...oven.answer,result:'unsupported'})).toBe('playtest')
  expect(issue({...oven.answer,result:'rights'})).toBe('rights')
  expect(issue({...groups.answer,content:[]})).toBe('rules')
  expect(issue({...birds.answer,pieces:[]})).toBe('rules')
})
test('the report of the test player is reused for exactly the same game',()=>{
  const {project}=compilePuzzle(birds.answer,birds.title),report=playPuzzle(project)!
  expect(report).toMatchObject({verdict:'clean',won:{tick:expect.any(Number)}})
  expect(playPuzzle(project)).toBe(report)
  expect(playPuzzle({...project,scripts:project.scripts.slice(1)})).toBeUndefined()
})
test('the request to the model stays small',()=>{
  const body=puzzleRequest(oven.prompt,design as unknown as GameDesign)
  expect(new TextEncoder().encode(body).length).toBeLessThan(24*1024)
})
