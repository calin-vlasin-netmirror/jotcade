import {describe,expect,it} from 'vitest'
import {arenaMap} from '../world'
import {defaultArena} from '../spec'
import {climate} from './climate'
import {biomes,crossings} from './biomes'
import {treeModel} from './terrainTrees'

describe('Arena biomes and lane-aware crossings',()=>{
  it.each([1,2,3] as const)('puts stream breaks under exactly %i lanes',lanes=>{
    const {paths}=arenaMap({...defaultArena(),lanes})
    const spans=crossings(paths).filter(x=>x>=0)
    expect(spans).toHaveLength(lanes)
    expect(spans.includes(500)).toBe(lanes!==2)
    expect(spans[0]+spans.at(-1)!).toBeCloseTo(1000)
  })
  it('preserves legacy dynamic ice and honors explicit time and precipitation overrides',()=>{
    expect(climate(70,1)).toEqual(climate(70,1,{theme:'ice',timeOfDay:'dynamic',weather:'dynamic'}))
    for(const [theme,weather] of [
      ['ice','snow'],['forest','rain'],['volcanic','ash'],['desert','sand'],['neon','sparks']
    ] as const){
      expect(climate(123,7,{theme}).weather).toBe(weather)
      const clear=climate(123,7,{theme,weather:'clear'})
      expect(clear.storm).toBe(0)
      expect(clear.weather).toBe('clear')
      const rainy=climate(123,7,{theme,weather:'rain'})
      expect(rainy.weather).toBe('rain')
      expect(rainy.storm).toBeGreaterThan(.5)
      const phases=new Set<number>()
      for(const timeOfDay of ['dawn','day','dusk','night'] as const){
        const {phase,day}=climate(0,7,{theme,timeOfDay})
        expect(climate(837,123,{theme,timeOfDay}).phase).toBe(phase)
        expect(day).toBeCloseTo(timeOfDay==='day'?1:timeOfDay==='night'?0:.5)
        phases.add(phase)
      }
      expect(phases.size).toBe(4)
    }
  })
  it('uses distinct soil and sky colors plus finite, instanced, low-detail distant silhouettes',()=>{
    const all=Object.values(biomes)
    for(const key of ['soil','water','sky','road'] as const)expect(new Set(all.map(b=>b[key].join()))).toHaveLength(all.length)
    const models=new Set<string>()
    for(const t of ['volcanic','desert','forest','neon'] as const){
      const near=treeModel(t,false),edge=treeModel(t,true)
      expect(near.attributes.position.count).toBeGreaterThan(edge.attributes.position.count)
      expect(edge.attributes.position.count).toBeLessThanOrEqual(480)
      expect(near.attributes.position.count).toBe(near.attributes.color.count)
      expect(near.attributes.normal.array.every(Number.isFinite)).toBe(true)
      near.computeBoundingBox()
      expect(near.boundingBox!.min.y).toBeLessThanOrEqual(0)
      expect(near.boundingBox!.max.y).toBeGreaterThan(.9)
      models.add(near.attributes.position.array.join(','))
      near.dispose()
      edge.dispose()
    }
    expect(models.size).toBe(4)
  })
})
