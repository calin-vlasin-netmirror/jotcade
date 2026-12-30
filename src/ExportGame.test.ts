import {expect,test} from 'vitest'
import {sameRelease} from './ExportGame'

const live={path:'/play/morning-bridge',number:2,compatibility:'a'}
const game={slug:'morning-bridge',release:{gameId:'the-public-id',number:2,compatibility:'a',engine:1,schema:1}}
test('a public game can be exported although its page has another id than the project',()=>{
  expect(sameRelease(game,live)).toBe(true)
})
test('a release that changed meanwhile is not exported',()=>{
  expect(sameRelease(game,{...live,number:3})).toBe(false)
  expect(sameRelease(game,{...live,compatibility:'b'})).toBe(false)
  expect(sameRelease(game,{...live,path:'/play/another'})).toBe(false)
  expect(sameRelease({slug:'morning-bridge'},live)).toBe(false)
})
