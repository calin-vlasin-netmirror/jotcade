import {describe,expect,it} from 'vitest'
import {copy,earned,label,localizedFrame,rewardKey} from './rewards'
import {orbit} from './examples'
import {createFree,packFree} from './game'
import {HZ} from '../tape'
import {relay} from './relay'

describe('Browser achievements',()=>{
  it('ignores starting scores, stale frames, restarts and failed clears',()=>{
    const previous={tick:20,score:100,status:'running' as const}
    expect(earned(undefined,previous)).toBe(0)
    expect(earned(previous,{...previous,score:200})).toBe(0)
    expect(earned(previous,{...previous,tick:1,status:'won'})).toBe(0)
    expect(earned(previous,{...previous,tick:21,status:'lost'})).toBe(0)
    expect(earned(previous,{...previous,tick:21,score:101})).toBe(1)
  })
  it('uses simulation time including the pre-resume portion for quick wins',()=>{
    const previous={tick:20,score:100,status:'running' as const}
    expect(earned(previous,{tick:60*HZ,score:100,status:'won'})).toBe(6)
    expect(earned(previous,{tick:60*HZ+1,score:100,status:'won'})).toBe(2)
    expect(earned(previous,{tick:90*HZ,score:101,status:'won'})).toBe(3)
  })
  it('awards three badges from actual driver input and keeps them isolated by game logic',()=>{
    const game=createFree(relay)
    let mask=0
    for(let i=0;i<400&&game.state.status==='running';i++){
      const previous={...game.state}
      game.step(packFree(20))
      mask|=earned(previous,game.state)
    }
    expect(mask).toBe(7)
    expect(rewardKey(relay)).not.toBe(rewardKey(orbit))
    const p=structuredClone(relay)
    p.scripts[2].source+=' '
    expect(rewardKey(p)).toBe(rewardKey(relay))
    p.scripts[1].source+=' '
    expect(rewardKey(p)).not.toBe(rewardKey(relay))
  })
})
describe('English and Romanian UI',()=>{
  it('changes player labels and curated/custom tutorial text without mutating the game or snapshot',()=>{
    const game=createFree(relay)
    const frame=game.frame(),before=structuredClone(frame),state=game.snapshot()
    expect(copy.ro.pause).toBe('Pauză')
    expect(label('Go now[[ro]]Pornește','en')).toBe('Go now')
    expect(label('Go now[[ro]]Pornește','ro')).toBe('Pornește')
    expect(label('custom objective','ro')).toBe('custom objective')
    expect(label('constructor','ro')).toBe('constructor')
    expect(localizedFrame(frame,'en')).toBe(frame)
    expect(localizedFrame(frame,'ro').commands.some(c=>String(c.args[0]).includes('Ține apăsat'))).toBe(true)
    expect(frame).toEqual(before)
    expect(game.snapshot()).toEqual(state)
  })
})
