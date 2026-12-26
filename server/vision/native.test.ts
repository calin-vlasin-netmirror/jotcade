import {test,expect} from 'vitest'
import {nativeReplay} from './native'
import {nativeSuggestion} from '../../src/director/engines'
import {arenaWorld} from '../../src/arena/project'
import {baseConfig} from '../../src/game/engine'
import {mazeAdventure} from '../../src/game3d/adventure'

test('Auto suggests dedicated engines for Romanian and English prompts without interpreting frame rates or negations',()=>{
  expect(nativeSuggestion('Bătălie MOBA cu trei culoare')).toBe('arena')
  expect(nativeSuggestion('Construiește un FPS într-un labirint')).toBe('fps')
  expect(nativeSuggestion('Fă un Runner cu o vulpe pe acoperișuri')).toBe('runner')
  expect(nativeSuggestion('2D puzzle on a maze running at 60 fps')).toBeUndefined()
  expect(nativeSuggestion('not a runner, no MOBA')).toBeUndefined()
  expect(nativeSuggestion('3D endless runner')).toBeUndefined()
})
test.each(['runner','arena','fps'] as const)('%s layout uses three distinct native ticks and excludes creator text',engine=>{
  const config={arena:{...arenaWorld(),title:'SENSITIVE'},fps:{...mazeAdventure(),title:'SENSITIVE'},runner:baseConfig}[engine]
  const result=nativeReplay({engine,config})
  expect(result.json).not.toContain('SENSITIVE')
  expect(new Set(result.frames.map(f=>f.tick)).size).toBe(3)
  expect(result.frames.every(f=>Number.isFinite(f.score))).toBe(true)
  expect(JSON.parse(result.json).frames.every((f:{commands:unknown[]})=>f.commands.length>8)).toBe(true)
  expect(nativeReplay({engine,config,alternate:true}).frames).not.toEqual(result.frames)
  expect(nativeReplay({engine,config})).toEqual(result)
})
test('rejects visual checks for another engine',()=>{
  expect(()=>nativeReplay({engine:'fps',config:baseConfig})).toThrow()
})
