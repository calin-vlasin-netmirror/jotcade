import {readFileSync} from 'node:fs'
import {expect,test} from 'vitest'
import {actions,allControls,controlGuide,pointer} from './controlGuide'
import type {CreativeProject} from '../types'

const read=(name='arhiva-zorilor'):CreativeProject=>JSON.parse(readFileSync('docs/examples/'+name+'.json','utf8'))
test('guest controls reflect the current 2D and 3D rules, independently of labels and comments',()=>{
  const project=read()
  const guide=controlGuide(project)
  expect(guide.mask).toBe(actions)
  expect(guide.names.get(16)).toBe('Prinde o scânteie')
  expect(guide.names.get(64)).toBe('Folosește liftul activat')
  const cloud=controlGuide(read('cloud-circuit'))
  expect(cloud.mask).toBe(16|32|4)
  expect(cloud.names.get(4)).toBe('Hold Up on frozen ice to cross')
  project.scripts[1].source+=' \n// i.left\ns.msg="i.right";\ns.i.pressDown=1;'
  expect(controlGuide(project).mask).toBe(actions)
  project.scripts[3].source=project.scripts[3].source.replace('i.pressA','i.a && i.pressB')
  expect(controlGuide(project).names.has(16)).toBe(false)
  expect(controlGuide(project).names.has(32)).toBe(false)
})
test.each(['if(i[key]){}','go(i)','if(i.partner.a){}','if(i.forward){}','"broken',''])('ambiguous inputs retain every control (%s)',source=>{
  const project=read()
  project.scripts=[{id:'update',source}]
  expect(controlGuide(project).mask).toBe(allControls)
})
test('the complete pad remains available for high-complexity or mixed programs',()=>{
  const p=read()
  p.scripts=[{id:'update',source:'if(i.up||i.left||i.down||i.right||i.pressA||i.b||i.c||i.click){}'}]
  expect(controlGuide(p)).toEqual({mask:allControls,names:new Map()})
  p.scripts[0].source='if(i.a){}//'+'x'.repeat(96000)
  expect(controlGuide(p)).toEqual({mask:allControls,names:new Map()})
})
test('pointing inputs work and untrusted labels stay out of the guide',()=>{
  const project=read()
  project.scripts[1].source=project.scripts[1].source.replace('Prinde o scânteie','<a>')
  expect(controlGuide(project).names.size).toBe(0)
  project.scripts=[{id:'update',source:'if(i.tap){s.x=i.x;s.y=i.y;}' }]
  expect(controlGuide(project).mask).toBe(pointer)
})
