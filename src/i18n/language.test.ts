import {afterEach,expect,it,vi} from 'vitest'
afterEach(()=>{vi.unstubAllGlobals();vi.resetModules()})
const open=async(saved:string|null,browser:string)=>{
  vi.stubGlobal('localStorage',{getItem:()=>saved});vi.stubGlobal('navigator',{language:browser})
  return (await import('./language')).language
}
it('starts in English for everyone and keeps the visitor\'s own choice',async()=>{
  expect(await open(null,'ro-RO')).toBe('en');vi.resetModules()
  expect(await open('ro','en-US')).toBe('ro');vi.resetModules()
  expect(await open('en','ro-RO')).toBe('en')
})
