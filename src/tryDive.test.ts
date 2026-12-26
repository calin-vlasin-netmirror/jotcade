import {describe,expect,it} from 'vitest'
import {readComposition} from '../server/creativeComposition'
import {runInteractions} from './creative/interactions'
import {readDials} from './creative/free/tuning'
import {pearlbound} from './creative/free/pearlbound'
import {boosts,diveStamp,parseDive,rewards,standardDive,tides,type Dive} from './tryDive'
import {diveProject,firstFrame} from './tryReef'
import {applyDials} from './creative/free/tuning'
import {createFree} from './creative/free/game'

describe('Guest Pearlbound editions',()=>{
  it('makes /try#pearl the original and strictly parses shared identifiers',()=>{
    expect(diveProject(standardDive)).toBe(pearlbound)
    expect(diveStamp(standardDive)).toBe('pearl')
    expect(parseDive('pearl')).toEqual(standardDive)
    for(const text of ['', 'pearl.extra','pearl.Calm.036.50','pearl.Strong.36.501',
      'pearl.Calm.36.50.1','pearl.Rolling.72.50%20','pearl.Rolling.36.5e1',
      'pearl.__proto__.36.20','pearl.constructor.36.20','pearl.'+'a'.repeat(2000),
      'reef.Pearl.45.6','pearl.'+encodeURIComponent('s.x=0;win()')+'.36.50']){
      expect(parseDive(text)).toBeUndefined()
    }
    for(const bad of [{tide:'constructor'},{boost:'36'},{points:'50;win()'},{points:0}])
      expect(()=>diveProject({...standardDive,...bad} as Dive)).toThrow()
  })
  const versions=(Object.keys(tides) as Dive['tide'][]).flatMap(tide=>
    boosts.flatMap(boost=>rewards.map(points=>({tide,boost,points}))))
  it.each(versions)('replays $tide / $boost / $points with the original winning route',settings=>{
    const checks=readComposition(pearlbound)!.tests
    expect(parseDive(diveStamp(settings))).toEqual(settings)
    const project=diveProject(settings)
    expect(project).toEqual(diveStamp(settings)==='pearl'?pearlbound:applyDials(pearlbound,new Map([
      ['currentSpeed',tides[settings.tide]],['boostRechargeTicks',settings.boost],['pearlPoints',settings.points],
    ])))
    expect(firstFrame).toEqual(createFree(project).frame().commands)
    expect(project.scripts.slice(1)).toEqual(pearlbound.scripts.slice(1))
    const controls=Object.fromEntries(readDials(project).map(d=>[d.key,d.value]))
    expect(controls).toMatchObject({currentSpeed:tides[settings.tide],boostRechargeTicks:settings.boost,pearlPoints:settings.points})
    expect(runInteractions(project,checks).filter(row=>!row.passed)).toEqual([])
  })
})
