import {expect,test} from 'vitest'
import relay from '../docs/examples/aurora-relay.json'
import type {CreativeProject} from '../src/creative/types'
import {layoutFailure} from './creativeLayout'

const original=relay as CreativeProject
const prompt='Creează un joc original FPS numit Aurora Relay. Un laborator de gheață cu două camere, despărțite de o ușă. Fără inamici.'
function freestanding(){
  const p=structuredClone(original)
  const scene=p.scenes[0]
  scene.map=scene.map.map(row=>row.includes('.')?'#.............#':row)
  return p
}

test.each([prompt,'An ice lab with two rooms separated by a locked door.',
  'FPS cu doua incaperi separate printr-o usa metalica.', 'A gate between two chambers.'])('requires genuine separation for %s',intent=>{
  expect(layoutFailure(freestanding(),intent)).toMatch(/closed door.*continuous # divider/)
  expect(layoutFailure(original,intent)).toBeUndefined()
})
test('the actual collision dimensions matter even if room art appears divided',()=>{
  const p=freestanding()
  p.scenes[0].entities.find(e=>e.kind==='door')!.depth=7
  expect(layoutFailure(p,prompt)).toBeUndefined()
  // Half a metre of clearance is already enough for the 0.38 m player.
  p.scenes[0].entities.find(e=>e.kind==='door')!.depth=6
  expect(layoutFailure(p,prompt)).toContain('closed door')
})
test('missing door is reported and complicated scenes are left to the reviewer',()=>{
  const p=freestanding()
  p.scenes[0].entities=p.scenes[0].entities.filter(e=>e.kind!=='door')
  expect(layoutFailure(p,prompt)).toContain('no door')
  expect(layoutFailure({...p,scenes:[...p.scenes,...original.scenes]},prompt)).toBeUndefined()
  expect(layoutFailure({...p,format:'3d'},prompt)).toBeUndefined()
})
test.each(['Add a blue door to the laboratory.', 'Two rooms and a door in the lobby.',
  'Do not separate two rooms by a door.', 'Nu vreau două camere despărțite de o ușă.',
  'A door between two rooms and a hidden bypass.'])('leaves ambiguous or negative requests untouched: %s',intent=>{
  expect(layoutFailure(freestanding(),intent)).toBeUndefined()
})
