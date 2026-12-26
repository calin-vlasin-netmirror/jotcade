import { expect, test } from 'vitest'
import { mazeAdventure } from '../game3d/adventure'
import { fromBunker } from './project'
import { rally } from './free/examples'
import { modelTargets } from './modelTargets'

test('FPS replacements include actors and one prop kind shared across every scene',()=>{
  const project=fromBunker(mazeAdventure())
  expect(modelTargets(project)).toEqual({modelEnemy:'guard',modelProp:'item'})
  const scene=project.scenes[0],sample=scene.entities[0]
  project.scenes.push({...scene,entities:[
    {...sample,id:'guide',kind:'npc'},
    {...sample,id:'box',kind:'crate'},
  ]})
  expect(modelTargets(project)).toEqual({modelHero:'npc',modelEnemy:'guard',modelProp:'crate'})
})

test('Free 3D chooses the same model kinds from scripts as gameplay, including aliases and dynamic names',()=>{
  expect(modelTargets(rally)).toEqual({modelHero:'car',modelProp:'gem'})
  const draw=(source:string)=>({...rally,scripts:[{id:'draw',source}]})
  expect(modelTargets(draw(`
    // model('crate',...)
    const shape = "Crystal"
    model(shape,0,0,0,1,'white')
    model(a?'player':'MONSTER',0,0,1,1,'white')
  `))).toEqual({modelHero:'hero',modelEnemy:'enemy',modelProp:'gem'})
  expect(modelTargets(draw("box(0,0,0,1,1,1,'red')"))).toEqual({})
  expect(modelTargets({...rally,format:'2d'})).toEqual({})
})
