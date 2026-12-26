import {expect,test} from 'vitest'
import lab from '../../docs/examples/aurora-relay.json'
import bonus from '../../docs/examples/iron-bunker-bonus.json'
import {mazeAdventure} from '../game3d/adventure'
import {checkProject,fromBunker} from './project'
import {createCreative} from './physics'
import type {CreativeProject} from './types'

// These are exports from two private disposable projects created with OpenAI
// on staging. Replaying inputs here is offline, including during CI.
test('Aurora Relay gives a hint, requires the battery, changes the status light and lets the player leave',()=>{
  expect(checkProject(lab)).toEqual([])
  const game=createCreative(lab as CreativeProject)
  const obj=(id:string)=>game.state.entities.find(e=>e.id===id)!
  game.step({use:true})
  expect(game.state.message).toContain('bateria')
  expect(obj('doorA').open).toBe(false)
  expect(obj('lampRed').color).toBe('#FF3344')
  for(let i=0;i<39;i++)game.step({forward:1,right:-1})
  expect(obj('battery').visible).toBe(false)
  for(let i=0;i<26;i++)game.step({forward:-1,right:1})
  game.step({use:true})
  expect(obj('doorA').open).toBe(true)
  expect(obj('lampRed').color).toBe('#55FF66')
  for(let i=0;i<96;i++)game.step({forward:1})
  expect(game.state.status).toBe('won')
  expect(createCreative(lab as CreativeProject,game.save()).state).toEqual(game.state)
})
test('The generated jump bonus is awarded once and preserves the original bunker mission',()=>{
  const original=fromBunker(mazeAdventure())
  expect(checkProject(bonus)).toEqual([])
  expect(bonus.scenes).toEqual(original.scenes)
  expect(bonus.scripts[0]).toEqual(original.scripts[0])
  const game=createCreative(bonus as CreativeProject)
  const start=game.state.reserve
  for(let jumps=0;jumps<3;jumps++){
    game.step({jump:true})
    expect(game.state.reserve).toBe(start+7)
    for(let i=0;i<30;i++)game.step()
  }
})
