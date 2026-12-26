import {expect,test} from 'vitest'
import {compatibilitySource} from '../catalog'
import {checkWorld,createWorld,tickWorld,validateWorld,frame,inputLimit} from '../game2d/rules'
import {decodeMazeInput,encodeMazeInput,verifyWorld} from '../game2d/resume'
import {worldCues} from '../game2d/world-audio'
import {mazeAdventure,moonlitAdventure,bunkerScene} from './adventure'
import {solveMaze,MAZE_LIMIT,packMazeInput} from './maze'
import {validScene3D} from './spec'
import {suggestsMaze3D} from './intent'

test('the home picker and Studio recognize Romanian and English maze requests while respecting 2D',()=>{
  for(const idea of ['Vreau un labirint','O ușă și două chei','Un shooter la persoana întâi','An FPS', 'Bunker maze']){
    expect(suggestsMaze3D(idea)).toBe(true)
  }
  for(const idea of ['Un labirint 2D','A platformer at 60 fps','No maze','Fără labirint']){
    expect(suggestsMaze3D(idea)).toBe(false)
  }
})

test('the standalone FPS format cannot mix in platform stages, scripts or unchecked scene data',()=>{
  const base=mazeAdventure()
  expect(validateWorld(base)).toBeNull()
  expect(checkWorld(base)).toEqual({ok:true})
  expect(inputLimit(base)).toBe(MAZE_LIMIT)
  for(const change of [{stages:moonlitAdventure().stages},{shop:true},{rules:['hero => win']},{style:'smooth'}]){
    expect(validateWorld({...base,...change})).toBeTruthy()
  }
  for(const change of [{size:12},{keys:4},{ammo:11},{enemies:9},{walls:[false]}]){
    expect(validScene3D({...bunkerScene,maze:{...bunkerScene.maze,...change}})).toBe(false)
  }
  expect(validScene3D({...bunkerScene,camera:'third'})).toBe(false)
  expect(validScene3D({...bunkerScene,route:'straight'})).toBe(false)
})

test('FPS progress compatibility includes geometry and loadout and excludes cosmetic details',()=>{
  const base=mazeAdventure(),key=compatibilitySource(base)
  expect(compatibilitySource(mazeAdventure({...bunkerScene,sky:'day',heroColor:'#FFCC00'}))).toBe(key)
  for(const change of [{keys:1},{size:21},{ammo:20},{enemies:0}]){
    expect(compatibilitySource(mazeAdventure({...bunkerScene,maze:{...bunkerScene.maze!,...change}}))).not.toBe(key)
  }
  expect(compatibilitySource(mazeAdventure({...bunkerScene,seed:66}))).not.toBe(key)
  expect(compatibilitySource(moonlitAdventure())).not.toBe(key)
})

test('verified FPS replays keep tick counts, reject alias symbols and never trust a claimed victory',()=>{
  const spec=mazeAdventure(),world=createWorld(spec)
  const moves=solveMaze(bunkerScene.maze!,bunkerScene.seed)
  const tape=moves.map(encodeMazeInput).join('')
  const save={schema:2,config:'fps',tape,tick:moves.length}
  expect(tape.length).toBe(3*save.tick)
  for(let i=0;i<moves.length;i++){
    const input=decodeMazeInput(tape,i)
    expect(input).toBe(moves[i])
    tickWorld(world,input)
  }
  expect(frame(world).maze!.doors.every(d=>d.open)).toBe(true)
  expect(verifyWorld(spec,save,'fps')?.result).toEqual({status:'won',tick:save.tick,score:world.score})
  expect(verifyWorld(spec,{...save,tick:60,tape:tape.slice(0,180)},'fps')?.result.status).toBe('running')
  for(const partial of [{score:100000},{tape:tape.slice(1)},{tape:'___'+tape.slice(3)},
    {tape:tape+'AAA',tick:moves.length+1},{config:'other'},{tick:tape.length}]){
    expect(verifyWorld(spec,{...save,...partial},'fps')).toBeNull()
  }
})

test('mouse movement, strafing, firing and reloading are replayed together with sound cues',()=>{
  const spec=mazeAdventure(),world=createWorld(spec)
  const before=structuredClone(frame(world))
  const shot=packMazeInput(1,-1,15,-12,true,false)
  tickWorld(world,decodeMazeInput(encodeMazeInput(shot),0))
  expect(worldCues(spec)(before,frame(world))).toContain('fire')
  expect(world.maze!.pitch).toBeLessThan(0)
  expect(world.maze!.ammo).toBe(11)
  expect(world.maze!.x).not.toBe(before.maze!.x)
  tickWorld(world,packMazeInput(0,0,0,0,false,true))
  expect(world.maze!.reload).toBeGreaterThan(0)
})
