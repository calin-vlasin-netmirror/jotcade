import {expect,test} from 'vitest'
import {orbit,rally} from '../creative/free/examples'
import {createFree,packFree} from '../creative/free/game'
import {keyboardBindings,keyboardHint} from '../creative/free/keyboard'
import {controlGuide} from '../creative/free/controlGuide'
import {checkProject,creativeWorld,projectFiles} from '../creative/project'
import {changeFile,importProject} from '../creative/source'
import {compatibilitySource} from '../catalog'
import {editGuidance,editViolation,remapControls} from './editScope'

const request='Schimbă doar tastele de mișcare laterală din A și D în săgețile stânga și dreapta.'

test.each([orbit,rally])('remapping $format preserves the game and all logical input tapes',project=>{
  const next=remapControls(request,project)!
  expect(next).toEqual({...project,keyboard:{horizontal:'arrows'}})
  expect(next.scripts).toBe(project.scripts)
  expect(checkProject(next)).toEqual([])
  expect(importProject(JSON.stringify(next))).toEqual(next)
  expect(controlGuide(next).keyboard).toEqual(next.keyboard)
  expect(creativeWorld(next).instructions).toContain('← → for left/right')
  expect(compatibilitySource(creativeWorld(next))).toBe(compatibilitySource(creativeWorld(project)))
  const old=keyboardBindings(project.keyboard),keys=keyboardBindings(next.keyboard)
  expect(keys.has('KeyA')).toBe(false)
  expect(keys.has('KeyD')).toBe(false)
  expect([...keys]).toEqual([...old].filter(([code])=>code!=='KeyA'&&code!=='KeyD'))
  const before=createFree(project),after=createFree(next)
  for(const [a,b] of [['KeyD','ArrowRight'],['KeyA','ArrowLeft'],['KeyW','KeyW'],['Space','Space']]){
    before.step(packFree(old.get(a)!))
    after.step(packFree(keys.get(b)!))
    expect(after.snapshot()).toEqual(before.snapshot())
    expect(after.frame()).toEqual(before.frame())
  }
  expect(remapControls(request,next)).toBe(next)
  const changed=remapControls('Replace the arrow keys with A/D for lateral movement.',next)!
  expect(changed.keyboard).toEqual({horizontal:'letters'})
  expect(keyboardBindings(changed.keyboard).has('ArrowRight')).toBe(false)
})

test.each([
  ['Mișcare pe săgeți stânga/dreapta',{horizontal:'arrows'}],
  ['Schimbă pe săgeți. Nu modifica nimic altceva.',{horizontal:'arrows',vertical:'arrows'}],
  ['Use WASD instead of arrow keys',{horizontal:'letters',vertical:'letters'}],
  ['Change the controls from WASD to arrow keys',{horizontal:'arrows',vertical:'arrows'}],
  ['Folosește A și D în locul săgeților',{horizontal:'letters'}],
  ['Pune mișcarea pe W/S',{vertical:'letters'}],
  ['Change only the controls to arrow keys.',{horizontal:'arrows',vertical:'arrows'}],
] as const)('recognizes physical key edit %s',(prompt,expected)=>{
  expect(remapControls(prompt,orbit)?.keyboard).toEqual(expected)
})

test.each([
  'Create a new game controlled with arrows.', 'Nu schimba tastele, schimbă doar fundalul.',
  'Folosește săgețile și adaugă inamici', 'Change the speed and use WASD.',
  'How do I use arrow keys?', 'Assign arrow keys to jump.', 'Schimbă săgețile sus jos în săgețile stânga și dreapta.',
  'Use arrows and WASD', 'Folosește și săgețile', 'Can you change the arrows?',
  'Use the left arrow for right movement.', 'Use the right arrow.',
])('leaves mixed, ambiguous, negated and non-key edits to Studio: %s',prompt=>{
  expect(remapControls(prompt,orbit)).toBeUndefined()
})

test('does not claim success when the requested directions need new logic',()=>{
  const noMovement={...orbit,scripts:[{id:'update',source:'// i.left\ns.text="i.right";if(i.a)s.jump=1;'}]}
  expect(remapControls(request,noMovement)).toBeUndefined()
  expect(remapControls(request,{...orbit,format:undefined})).toBeUndefined()
  const held={...orbit,scripts:[{id:'update',source:'if(i.pressLeft)s.lane--;if(i.pressRight)s.lane++;'}]}
  expect(remapControls(request,held)?.keyboard).toEqual({horizontal:'arrows'})
})

test('keyboard metadata is strictly validated and survives a manifest edit',()=>{
  for(const keyboard of [{},{extra:'letters'},{vertical:'any'},{horizontal:'arrows',other:1},null,[]]){
    expect(checkProject({...orbit,keyboard})).toContain('Check keyboard controls')
  }
  const next=remapControls(request,orbit)!
  const file=projectFiles(next)[0]
  expect(changeFile(next,file.path,file.content.replace(next.title,'Ice Road')).keyboard).toEqual(next.keyboard)
  expect(()=>changeFile(next,file.path,file.content.replace('"arrows"','"letters"'))).toThrow(/Only the project title/)
  expect(keyboardHint('A/D or A și D · Space',next.keyboard!)).toBe('←/→ or ←/→ · Space')
  expect(keyboardHint('Ține apăsat A sau D.',next.keyboard!)).toBe('Ține apăsat ←/→.')
  expect(keyboardHint('A/D Jump. W/S deck.',{vertical:'arrows'})).toBe('A/D Jump. ↑/↓ deck.')
})

test('control-only requests cannot silently turn a complete game into a movement demo',()=>{
  const change=(id:string,source:string)=>({...orbit,scripts:orbit.scripts.map(f=>f.id===id?{id,source}:f)})
  const before=orbit.scripts[1].source
  expect(editViolation(request,orbit,change('update',before.replace('i.left','i.pressLeft')))).toBeUndefined()
  expect(editViolation(request,orbit,change('draw',orbit.scripts[2].source.replace('USE  ARROWS','USE  A/D')))).toBeUndefined()
  for(const game of [change('init','s.x=5;'),change('update',before.replace('lose()','win()')),
      change('update',before.replace('lose()','/*lose()*/s.go=1')),change('draw',orbit.scripts[2].source.replace("'ship'","'coin'")),
      change('draw','circle(0,1,4,"red");'),{...orbit,objective:'Just move.'}]){
    expect(editViolation(request,orbit,game)).toBe(editGuidance(request))
  }
  expect(editGuidance(request)).toMatch(/control handling/)
  expect(editViolation('Schimbă doar grafica',orbit,change('update','s.x++;'))).toMatch(/draw/)
  expect(editViolation('Schimbă doar grafica',orbit,change('draw','circle(1,2,3,"#ffffff");'))).toBeUndefined()
  expect(editViolation('Change the controls and add a new game mode',orbit,rally)).toBeUndefined()
})
