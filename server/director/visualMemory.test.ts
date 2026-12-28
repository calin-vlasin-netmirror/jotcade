import {expect,it} from 'vitest'
import {orbit} from '../../src/creative/free/examples'
import {arenaWorld} from '../../src/arena/project'
import {mazeAdventure} from '../../src/game3d/adventure'
import {baseConfig} from '../../src/game/engine'
import {isDesignMemory} from '../../src/director/types'
import {recapProject} from './evidence'
import {dedicatedVisualMemory,visualMemory} from './visualMemory'

it('records renderer choices for the dedicated engines without saving asset references',()=>{
  const arena=arenaWorld()
  const visual=dedicatedVisualMemory(arena)
  expect(visual?.subjects).toEqual(arena.arena.heroes.slice(0,12))
  expect(visual?.scenery).toContain(arena.arena.theme)
  expect(dedicatedVisualMemory(mazeAdventure())?.scenery).toContain('first person')
  expect(dedicatedVisualMemory(baseConfig,1)?.scenery).toEqual(['rooftops','blossom'])
  expect(dedicatedVisualMemory(baseConfig,null)?.scenery).toContain('sunset')
})

function project(draw:string,format:'2d'|'3d'='2d'){
  return {...orbit,format,scripts:orbit.scripts.map(file=>file.id==='draw'?{...file,source:draw}:file)}
}

it('remembers opening models, materials, and camera from the saved scene without copying text',()=>{
  const memory=recapProject(project("camera(0,6,11,0,1,0,55);sky('#abc','#012');surface('ice',0,0,0,10,1,50,'#77f');model('wolf',1,2,3,1.5,'#CCC');worldLabel('PRIVATE',0,0,0,24,'#000');",'3d'))
  expect(memory.visual).toEqual({
    camera:[0,6,11,0,1,0,55],palette:['#abc','#012','#77f','#ccc'],
    scenery:['sky #abc #012','surface ice #77f'],subjects:['model wolf 1.5 #ccc'],
  })
  expect(isDesignMemory(JSON.parse(JSON.stringify(memory)))).toBe(true)
  expect(memory.verified).toEqual([])
  expect(isDesignMemory({...memory,visual:{...memory.visual,camera:[Infinity,0,1,0,1,0]}})).toBe(false)
  expect(isDesignMemory({...memory,visual:{...memory.visual,privateText:'PRIVATE'}})).toBe(false)
})

it('records changes to the opening art and ignores unrelated logic or captions',()=>{
  const draw="backdrop('dunes');sprite('rabbit',20,40,48,'#fff');text('PRIVATE',20,10,22,'#eee');"
  const game=project(draw)
  const first=visualMemory(game)
  expect(first).toEqual({palette:['#fff'],scenery:['backdrop dunes'],subjects:['sprite rabbit 48 #fff']})
  expect(visualMemory({...game,scripts:game.scripts.map(f=>f.id==='update'?{...f,source:f.source+';s.x=s.x+1;'}:f)})).toEqual(first)
  expect(visualMemory(project(draw.replace('#fff','#afa')))?.subjects).toEqual(['sprite rabbit 48 #afa'])
})

it('bounds varied custom art and never blocks repair of an unrenderable older project',()=>{
  const memory=recapProject(project("for(let j=0;j<50;j++)sprite('hero',30,20,j+1,'#fff');circle(20,20,10,'#fc0');"))
  expect(memory.visual?.subjects).toHaveLength(12)
  expect(isDesignMemory(memory)).toBe(true)
  const legacy=recapProject(project('invalid('))
  expect(legacy.visual).toBeUndefined()
  expect(isDesignMemory(legacy)).toBe(true)
})
