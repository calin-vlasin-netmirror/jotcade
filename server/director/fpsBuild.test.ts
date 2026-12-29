import {expect,test,vi} from 'vitest'
import {bunkerScene,mazeAdventure,moonlitAdventure} from '../../src/game3d/adventure'
import {createWorld,tickWorld,type WorldSpec} from '../../src/game2d/rules'
import * as simulation from '../../src/game3d/maze'
import type {GameDesign} from '../../src/director/types'
import type {DedicatedInput} from './dedicatedTypes'
import {buildFpsStep} from './fpsBuild'

const first='Labirint subteran 15x15 cu 2 cartele, 2 uși, 0 gardieni și 48 de cartușe.'
const second='Setează 3 gardieni care patrulează. Păstrează harta, cartelele și muniția.'
const design:GameDesign={
  title:'Sectorul albastru',format:'3d',concept:'Bunker',controls:'WASD',goal:'Escape',
  art:'Steel',audio:'Effects',roles:[],constraints:[],
  steps:[first,second].map(prompt=>({prompt,title:prompt,roles:['gameplay','qa'],check:'win',acceptance:'Recover every card, then reach the exit.'})),
}
const plan={prompt:first+' '+second,design,index:0}
const result={result:'maze',title:'An unrelated title',size:19,keys:1,enemies:6,ammo:24,seed:1938,behavior:'stationary'}
const light={maps:[],theme:'neon',lighting:'emergency',material:'metal',vegetation:'none',
  density:0,weather:'sparks',intensity:1,mist:0,decor:['pipes'],accent:'#ff7766'}
const usage=vi.fn()
function model(output:object){
  return vi.fn<typeof fetch>(async()=>Response.json({
    status:'completed',usage:{input_tokens:810,output_tokens:65},
    output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(output)}]}],
  }))
}
const build=(input:DedicatedInput,send:typeof fetch)=>buildFpsStep(input,'test',send,usage)

test('each incremental FPS checkpoint wins via player inputs and guard edits preserve the previous route, ammo and artwork',async()=>{
  const send=model(result)
  const start=await build(plan,send)
  expect(JSON.parse(String(send.mock.calls[0][1]?.body)).text.format.name).toBe('jotcade_maze_v2')
  expect(usage).toHaveBeenCalledWith({inputTokens:810,outputTokens:65,cachedTokens:0})
  const base=start.config as WorldSpec
  expect(base.title).toBe(design.title)
  expect(base.scene3d?.maze).toEqual({size:15,keys:2,enemies:0,ammo:48})
  expect(start.playtest).toMatchObject({won:true,status:'passed',runs:3})
  base.audio='both'
  const original=JSON.stringify(base)
  const update=model({...result,seed:9512})
  const next=await build({...plan,index:1,base,recovery:'Keep the map.'},update)
  expect(JSON.parse(String(update.mock.calls[0][1]?.body)).input).toContain('Keep the map.')
  expect(JSON.stringify(base)).toBe(original)
  const world=next.config as WorldSpec
  expect(world).toEqual({...base,scene3d:{...base.scene3d,maze:{...base.scene3d!.maze,enemies:3,behavior:'patrol'}}})
  const run=createWorld(world)
  const tape=simulation.solveMaze(world.scene3d!.maze!,world.scene3d!.seed)
  for(const mask of tape)tickWorld(run,mask)
  expect(run.status).toBe('won')
  expect(next.playtest.ticks).toBe(tape.length+20)
  expect(next.playtest.checks).toEqual(expect.arrayContaining([
    expect.objectContaining({origin:'proof',status:'matched',evidence:expect.stringContaining('Forward')}),
    expect.objectContaining({requirement:'Specialist · qa',status:'matched',evidence:expect.stringContaining('All 2 doors')}),
  ]))
})

test('an FPS visual repair can change the environment but cannot rewrite the tested mission',async()=>{
  const base=mazeAdventure()
  const send=model({environments:[light]})
  const edited=await build({...plan,base,repair:'Improve corridor lighting.'},send)
  const request=JSON.parse(String(send.mock.calls[0][1]?.body))
  expect(request.text.format.name).toBe('jotcade_spatial_environment_v1')
  expect(request.input).toContain('Improve corridor lighting.')
  expect(edited.config).toEqual({...base,atmosphere:expect.objectContaining({theme:'neon',lighting:'emergency'})})
  expect(edited.playtest.won).toBe(true)
  expect(base.atmosphere).toBeUndefined()
})

test('no game is accepted from a cosmetic rename, invalid output, unsupported mode or wrong base',async()=>{
  const base=mazeAdventure({...bunkerScene,maze:{size:15,keys:2,enemies:3,ammo:48,behavior:'patrol'}})
  await expect(build({...plan,base,index:1},model(result))).rejects.toMatchObject({issue:'no_change',status:422})
  await expect(build(plan,model({...result,seed:'first'}))).rejects.toMatchObject({issue:'rules',status:422})
  await expect(build(plan,model({...result,result:'unsupported'}))).rejects.toMatchObject({issue:'maze_options'})
  const send=model(result)
  await expect(build({...plan,base:moonlitAdventure()},send)).rejects.toMatchObject({status:400})
  expect(send).not.toHaveBeenCalled()
})

test('a valid opening frame and a nonempty input sequence never substitute for a confirmed extraction',async()=>{
  const truncated=vi.spyOn(simulation,'solveMaze').mockReturnValue([simulation.packMazeInput(1)])
  try{
    await expect(build(plan,model(result))).rejects.toMatchObject({issue:'playtest',status:422})
  }finally{
    truncated.mockRestore()
  }
})

test('changing ammo only leaves the patrol and keys intact, even with a different model seed',async()=>{
  const base=mazeAdventure({...bunkerScene,maze:{size:15,keys:2,enemies:3,ammo:48,behavior:'patrol'}})
  const prompt='Keep the patrolling guards and layout. Set ammo to 72.'
  const edit=await build({...plan,base,design:{...design,steps:[{...design.steps[0],prompt}]}},model(result))
  expect(edit.config).toEqual({...base,scene3d:{...base.scene3d,maze:{...base.scene3d!.maze,ammo:72}}})
})

test('large patrol layouts with minimal ammo prove victory using real blaster and movement input',async()=>{
  const prompt='Create a 25x25 maze with 3 keycards, 8 patrolling guards and 12 rounds.'
  const mission=await build({design:{...design,steps:[{...design.steps[0],prompt}]},index:0,prompt},model({...result,seed:56900}))
  expect(mission.playtest.won).toBe(true)
  expect(mission.mechanics).toContain('8 patrolling guards')
  expect(mission.mechanics).toContain('12 starting rounds and ammo pickups')
})
