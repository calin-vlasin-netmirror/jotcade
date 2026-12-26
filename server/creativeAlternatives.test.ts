import {expect,test} from 'vitest'
import {readFileSync} from 'node:fs'
import {importProject} from '../src/creative/source'
import {runInteractions,type Interaction} from './creativeInteractions'
import {proposedRoute} from './creativeAlternatives'
import {inputNotes} from './creativeControls'

const game=importProject(readFileSync('docs/examples/arhiva-zorilor.json','utf8'))
// This puzzle locks permanently if E is used before collecting two items.
game.scripts[1].source="if(i.pressB&&tick<4){lose();return;}\n"+game.scripts[1].source
const goal:Interaction={field:'score',op:'eq',value:100,actions:'b;a;a;b;c'}
test('keeps a new positive witness separate from a disputed trial',()=>{
  const p=structuredClone(game)
  const checks=runInteractions(p,[goal])
  expect(checks[0].passed).toBe(false)
  const before=structuredClone(checks)
  const answer=proposedRoute(p,[goal],checks)
  expect(answer?.test).toEqual({...goal,actions:'a;a;b;c'})
  expect(answer?.ticks).toBe(5)
  expect(checks).toEqual(before)
  expect(p).toEqual(game)
})
test('cannot invent new gestures, lower a target or adjust negative or timed checks',()=>{
  for(const t of [{...goal,value:500},{...goal,actions:'b;a;b;c'},{...goal,actions:'b 2;a;a;b;c'},
    {...goal,actions:'b;wait;a;a;b;c'},{...goal,actions:'a;a;b;c'}, {...goal,value:0},{...goal,field:'s.health'}]){
    expect(proposedRoute(game,[t],runInteractions(game,[t]))).toBeUndefined()
  }
})
test('a missing repeated press can suggest a witness but cannot authorize it',()=>{
  const p=structuredClone(game)
  p.scripts[0].source='s.count=0'
  p.scripts[1].source='if(i.pressA)s.count++;if(s.count===3&&i.pressB){score(100);win()}'
  const t={...goal,actions:'a;a;b'}
  const original=runInteractions(p,[t])
  expect(proposedRoute(p,[t],original)?.test).toEqual({...goal,actions:'a;a;a;b'})
  expect(original[0].passed).toBe(false)
  expect(t.actions).toBe('a;a;b')
})
test('touch input advice distinguishes positive gestures from a blocked attempt in multiple languages',()=>{
  for(const prompt of ['Atinge pe rând grila','drag with a mouse','tap two runes','apas pe ecran']){
    expect(inputNotes(prompt).guidance).toMatch(/i\.tap.*advancePattern.*SEPARATELY/)
  }
  expect(inputNotes('Move with the arrows').guidance).toBe('')
})
