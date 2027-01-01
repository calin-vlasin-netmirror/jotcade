import {expect,it} from 'vitest'
import {conceptOnly,copyPack,directedPrompt,lookBrief,lookExamples,supportedActions,validPack} from './artPack'
import {imagePlacement} from './importImage'
import {mazeAdventure,moonlitAdventure} from './game3d/adventure'
import {motionStates} from './modelSpec'
import {parseArtRequest} from '../server/staging/artGeneration'

it('saves one bounded project look and combines only compatible slots',()=>{
  const project=crypto.randomUUID(),hero=crypto.randomUUID(),background=crypto.randomUUID(),texture=crypto.randomUUID()
  const pack={project,name:'Foundry',artwork:{hero,texture},direction:'Warm light',revision:0}
  expect(validPack(pack)).toBe(true)
  expect(validPack({...pack,artwork:{'splash-flint':hero,'skills-flint':texture,'portrait-flint':background}})).toBe(true)
  for(const patch of [{direction:'\u202ebad'},{direction:'x'.repeat(241)},{name:' '},{project:'-'.repeat(36)},
    {revision:-1},{revision:.5},{extra:1},{artwork:{hero:'https://example.invalid'}},{artwork:{track:hero}}])
    expect(validPack({...pack,...patch})).toBe(false)
  const chosen={background,hero:crypto.randomUUID()}
  expect(copyPack(chosen,pack.artwork,['hero','background'])).toEqual({hero,background})
  expect(chosen.hero).not.toEqual(hero)
})

it('carries one editable visual brief into valid image and model requests',()=>{
  for(const look of lookExamples){
    const direction=lookBrief(look),prompt=directedPrompt('Copper fox',direction)
    expect(conceptOnly(prompt)).toBe('Copper fox')
    expect(directedPrompt(conceptOnly(prompt),direction)).toBe(prompt)
    for(const slot of ['hero','modelHero'])expect(parseArtRequest({slot,prompt,style:'Low poly'})).toBeTruthy()
  }
  expect(directedPrompt('  Courier  ','  ')).toBe('Courier')
})

it('offers actions for the actors each renderer controls',()=>{
  expect(supportedActions(moonlitAdventure(),'modelHero')).toEqual(motionStates)
  expect(supportedActions(moonlitAdventure(),'modelEnemy')).toEqual(['idle','run'])
  expect(supportedActions(mazeAdventure(),'modelEnemy')).toEqual(['idle','run','attack'])
  expect(supportedActions(mazeAdventure(),'modelProp')).toEqual([])
})

it('fits transparent cutouts and center-crops landscapes and mirrored tiles',()=>{
  expect(imagePlacement('enemy',200,100)).toMatchObject({x:0,y:256,w:1024,h:512})
  expect(imagePlacement('background',100,100)).toMatchObject({x:0,y:-256,w:1536,h:1536})
  expect(imagePlacement('portrait',200,100)).toMatchObject({x:-512,y:0,w:2048,h:1024})
  expect(imagePlacement('texture',200,100,true)).toEqual({x:-256,y:0,w:1024,h:512,tiled:true})
})
