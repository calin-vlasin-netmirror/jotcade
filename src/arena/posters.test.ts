import {expect,test} from 'vitest'
import {castOf} from './frostveil/poster'
import {posterKey} from './posters'
import {defaultArena} from './spec'
import type {Artwork} from '../artwork'

const spec=defaultArena()
test('a picture is drawn again only when something visible changed',()=>{
  const key=posterKey(spec,'heroes')
  expect(posterKey({...spec,startingGold:900,minutes:12,difficulty:'hard',fog:!spec.fog},'heroes')).toBe(key)
  expect(posterKey({...spec,theme:'volcanic'},'heroes')).not.toBe(key)
  expect(posterKey({...spec,heroes:spec.heroes.slice(1)},'heroes')).not.toBe(key)
  expect(posterKey(spec,'map')).not.toBe(key)
  // The land behind the hero selection looks the same whoever plays there.
  expect(posterKey({...spec,heroes:spec.heroes.slice(1)},'world')).toBe(posterKey(spec,'world'))
  expect(posterKey({...spec,theme:'volcanic'},'world')).not.toBe(posterKey(spec,'world'))
  // An own model counts only once a hero wears it.
  const artwork={modelHero:'a'.repeat(32)} as unknown as Artwork
  expect(posterKey(spec,'heroes',artwork)).toBe(key)
  expect(posterKey({...spec,modelSlots:{modelHero:spec.heroes[0]}},'heroes',artwork)).not.toBe(posterKey({...spec,modelSlots:{modelHero:spec.heroes[0]}},'heroes'))
})
test('the cover shows five different roles, and a hero with an own model stands in front',()=>{
  for(const theme of ['forest','ice','volcanic','desert','neon'] as const){
    const cast=castOf({...spec,theme})
    expect(cast).toHaveLength(5)
    expect(new Set(cast.map(h=>h.role)).size).toBe(5)
  }
  const star=spec.heroes.at(-1)!
  expect(castOf({...spec,modelSlots:{modelProp:star}})[0].id).toBe(star)
  expect(castOf({...spec,heroes:spec.heroes.slice(0,2)}).map(h=>h.id).sort()).toEqual(spec.heroes.slice(0,2).sort())
})
