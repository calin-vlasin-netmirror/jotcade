import {test,expect} from 'vitest'
import {pearlbound} from './free/pearlbound'
import {packFree} from './free/game'
import {encode} from './tape'
import {recordedCheck} from './recording'
import {friendlyField,moveList,runLab} from './lab'

test('marks the actual press on the normalized board and clears the release',()=>{
  const game={project:pearlbound,custom:{actions:'tap 160 155;wait 60',field:'score',op:'eq' as const,value:50}}
  const row=runLab(game).rows[0]
  expect(row.passed).toBe(true)
  expect(row.ticks).toBe(62)
  expect(row.frames.filter(f=>f.point).map(f=>f.keys)).toEqual([128])
  const p=row.frames[1].point!
  expect(Math.abs(p.x-160)).toBeLessThan(3)
  expect(Math.abs(p.y-155)).toBeLessThan(3)
  expect(row.frames[2].point).toBeUndefined()
  expect(runLab({...game,summary:true}).rows[0].frames).toEqual([])
})

test('a recorded pointer at an edge keeps its position when replayed',()=>{
  const tape=encode(packFree(128,0,539))+encode(packFree(0,0,539))
  const row=runLab({project:pearlbound,custom:recordedCheck({status:'running',score:0,tape})}).rows[0]
  expect(row.passed).toBe(true)
  expect(row.frames.map(t=>t.point)).toEqual([undefined,{x:0,y:540},undefined])
})

test('turns internal names into readable controls without rewriting test inputs',()=>{
  expect(moveList('left+right+a 15;b;tap 100 200;wait 30')).toBe('← + → + Space 0.50s · E · Tap (100, 200) · Wait 1.00s')
  expect(moveList('Recorded run (26 ticks)')).toBe('Recorded run (26 ticks)')
  expect(friendlyField('s.levers[1].lightLevel')).toBe('Levers #2 · light level')
})
