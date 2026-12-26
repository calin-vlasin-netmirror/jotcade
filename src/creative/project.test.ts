import {expect,test} from 'vitest'
import {blackout} from './blackout'
import {checkProject,creativeWorld,projectFiles} from './project'
import {compatibilitySource} from '../catalog'
import {createCreative} from './physics'
import {verifyWorld} from '../game2d/resume'
import {isWorldSpec} from '../game2d/rules'

test('Blackout can be won with real controls, in two scenes. Cloud verification never trusts client state.',()=>{
  const config=creativeWorld(blackout)
  expect(checkProject(blackout)).toEqual([])
  expect(isWorldSpec(config)).toBe(true)
  const run=createCreative(blackout)
  const input=(ticks:number,options:Parameters<typeof run.step>[0])=>{
    for(let i=0;i<ticks;i++)run.step(options)
  }
  const checkpoint=()=>({schema:2 as const,config:'v1',tick:run.state.tick,tape:run.save()})
  input(37,{forward:1})
  expect(run.state.variables.cell).toBe(1)
  expect(run.state.focus).toBe('generator')
  run.step({use:true})
  expect(run.state.variables.powered).toBe(1)
  input(46,{forward:1})
  expect(run.state.scene).toBe('lab')
  const partial=checkpoint()
  const first=verifyWorld(config,partial,'v1')!
  expect(first.creative?.state.scene).toBe('lab')
  input(29,{fire:true,forward:1})
  expect(run.state.focus).toBe('engineer')
  run.step({use:true})
  expect(run.state.variables.rescued).toBe(1)
  input(60,{forward:1,fire:true})
  expect(run.state.kills).toBeGreaterThan(0)
  expect(run.state.status).toBe('won')
  const before={checkpoint:partial,creative:JSON.parse(JSON.stringify(first.creative))}
  const end=verifyWorld(config,checkpoint(),'v1',before)!
  expect(end.replayedTicks).toBe(run.state.tick-partial.tick)
  expect(end.result).toEqual(verifyWorld(config,checkpoint(),'v1')?.result)
  const branched=verifyWorld(config,{...partial,tape:'AAAA'+partial.tape.slice(4)},'v1',before)
  expect(branched?.replayedTicks).toBe(partial.tick)
  expect(verifyWorld(config,{...partial,creative:first.creative},'v1')).toBeNull()
})

test('Jot script actions are closed, typed, bounded and cannot access browser APIs or object prototypes',()=>{
  for(const rule of ['on jump -> fetch https://example.com','on use unknown -> win',
    'on second -> set constructor 1','on jump -> set __proto__ 1','on see -> goto missing',
    'on start -> open engineer','on second -> set seconds 20','on start -> damage player 1\non hurt -> damage player 1',
    'on jump -> '+Array(20).fill('set danger 1').join('; ')]){
    const p=structuredClone(blackout)
    p.scripts.push({id:'invalid',source:rule})
    expect(checkProject(p),rule).not.toEqual([])
  }
})
test('art-only files and design notes do not invalidate a saved game',()=>{
  const p=structuredClone(blackout)
  const base=compatibilitySource(creativeWorld(p))
  p.scripts.pop()
  p.memory='Temporary designer notes'
  expect(compatibilitySource(creativeWorld(p))).toBe(base)
  expect(projectFiles(p).map(f=>f.path)).toContain('scripts/rescue.jot')
  p.scripts[1].source+='\non jump -> heal 1'
  expect(compatibilitySource(creativeWorld(p))).not.toBe(base)
})
