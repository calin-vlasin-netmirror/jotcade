import {test,expect} from 'vitest'
import {beaconRush} from '../creative/duo/beaconRush'
import {testCustomDuo} from '../creative/duo/custom'
import {orbit} from '../creative/free/examples'
import {checkAll,parseTest} from './check'

test('Studio can script simultaneous custom controllers and check individual outcomes',()=>{
  const tests=['duo right/idle 35, idle/idle 15: p1 >= 1','duo idle/left 35, idle/idle 15: p2 = 1',
    'duo right/left 35, idle/idle 15: p1 == 0','duo right/left 35: running','duo idle/idle 1: draw']
  expect(checkAll(beaconRush,tests).map(t=>t.ok)).toEqual(tests.map(()=>true))
  expect(checkAll(orbit,[tests[0]])[0].ok).toBe(false)
  for(const bad of ['duo a 1: win','left/right 1: running','duo a/b 301: draw','duo a/b 1: score >= 1'])expect(()=>parseTest(bad)).toThrow()
  const p=structuredClone(beaconRush)
  p.scripts[1].source+="\nif(i.customDuo&&i.partner.a)emitEvent('duoWinner',i.a?0:2);"
  const results=checkAll(p,['duo b/a 1: winner2','duo a/a 1: tie','duo b/a 1: winner1'])
  expect(results.map(t=>t.ok)).toEqual([true,true,false])
})

test('multiplayer smoke test finds errors visible only from the second seat',()=>{
  testCustomDuo(orbit)
  testCustomDuo(beaconRush)
  const p=structuredClone(beaconRush)
  p.scripts[2].source+="\nif(i.viewer===2)circle(5,5,10,'!!!');"
  expect(()=>testCustomDuo(p)).toThrow(/Custom multiplayer/)
})
