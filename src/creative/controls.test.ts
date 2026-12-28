import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {attachControls} from './controls'

class Element extends EventTarget{isContentEditable=false;closest(){return null}}
function press(type:'keydown'|'keyup',code:string,more:object={}){
  const e=Object.assign(new Event(type,{cancelable:true}),{code,key:code,repeat:false,ctrlKey:false,altKey:false,metaKey:false},more)
  window.dispatchEvent(e)
  return e.defaultPrevented
}
beforeEach(()=>{
  vi.stubGlobal('window',new EventTarget())
  vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false,pointerLockElement:null}))
  vi.stubGlobal('HTMLElement',Element)
  vi.stubGlobal('navigator',{getGamepads:()=>[]})
})
afterEach(()=>vi.unstubAllGlobals())
function attach(){
  const pause=vi.fn(),resume=vi.fn(),unlock=vi.fn()
  let active=true
  const controls=attachControls(new Element() as unknown as HTMLCanvasElement,()=>active,pause,resume,unlock)
  return {controls,pause,resume,unlock,stop(){active=false}}
}

test('holding a game key cancels every repeat but presses once',()=>{
  const {controls,unlock}=attach()
  for(const code of ['Space','ArrowDown','ArrowUp']){
    expect([press('keydown',code),press('keydown',code,{repeat:true}),press('keydown',code,{repeat:true})]).toEqual([true,true,true])
  }
  expect(unlock).toHaveBeenCalledTimes(3)
  expect(controls.sample().jump).toBe(true)
  // Keep a focused button from also reacting to the release of Space.
  expect(press('keyup','Space')).toBe(true)
  expect(controls.sample().jump).toBe(false)
})
test('holding P pauses or resumes once',()=>{
  const {pause,resume,stop}=attach()
  press('keydown','KeyP');press('keydown','KeyP',{repeat:true})
  expect(pause).toHaveBeenCalledOnce()
  stop()
  press('keydown','KeyP',{repeat:true})
  expect(resume).not.toHaveBeenCalled()
  press('keydown','KeyP')
  expect(resume).toHaveBeenCalledOnce()
})
test.each([{},{ctrlKey:true},{altKey:true},{metaKey:true}])('a key released with %o stops moving',more=>{
  const {controls}=attach()
  press('keydown','KeyW')
  expect(controls.sample().forward).toBe(1)
  press('keyup','KeyW',more)
  expect(controls.sample().forward).toBe(0)
})
test('releasing Cmd lets go of keys whose own release macOS never sends',()=>{
  const {controls}=attach()
  press('keydown','KeyW');controls.sample()
  press('keydown','MetaLeft',{key:'Meta',metaKey:true})
  expect(controls.sample().forward).toBe(1)
  press('keyup','MetaLeft',{key:'Meta'})
  expect(controls.sample().forward).toBe(0)
})
