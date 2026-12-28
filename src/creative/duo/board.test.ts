import {afterEach,beforeEach,expect,test,vi} from 'vitest'
vi.mock('../free/render',()=>({freeRenderer:()=>({resize(){},draw(){},dispose(){}})}))
vi.mock('../sound',()=>({creativeSound:()=>({unlock(){},suspend(){},close(){}})}))
import {orbit} from '../free/examples'
import {duoBoard} from './board'

class Element extends EventTarget{}
class Input extends Element{}
function press(type:'keydown'|'keyup',code:string,more:object={}){
  const e=Object.assign(new Event(type,{cancelable:true}),{code,key:code,repeat:false,ctrlKey:false,altKey:false,metaKey:false},more)
  window.dispatchEvent(e)
  return e.defaultPrevented
}
let board:ReturnType<typeof duoBoard>,sent:string[]
beforeEach(()=>{
  vi.useFakeTimers()
  vi.stubGlobal('window',new EventTarget())
  vi.stubGlobal('HTMLInputElement',Input)
  vi.stubGlobal('ResizeObserver',class{observe(){}disconnect(){}})
  sent=[]
  board=duoBoard(new Element() as unknown as HTMLCanvasElement,orbit,{},data=>sent.push(data))
  board.active(true)
})
afterEach(()=>{board.dispose();vi.useRealTimers();vi.unstubAllGlobals()})
// The four movement bits of the last command sent to the room.
function moving(){vi.advanceTimersByTime(200);return Number(sent.at(-1))&15}

test('holding a game key cancels every repeat but pauses once',()=>{
  for(const code of ['Space','ArrowDown']){
    expect([press('keydown',code),press('keydown',code,{repeat:true})]).toEqual([true,true])
  }
  expect(press('keyup','Space')).toBe(true)
  press('keydown','KeyP');press('keydown','KeyP',{repeat:true})
  expect(sent.filter(v=>v==='pause')).toHaveLength(1)
})
test.each([{},{ctrlKey:true},{altKey:true},{metaKey:true}])('a key released with %o stops moving',more=>{
  press('keydown','KeyD')
  expect(moving()).toBe(2)
  press('keyup','KeyD',more)
  expect(moving()).toBe(0)
})
test('releasing Cmd lets go of keys whose own release macOS never sends',()=>{
  press('keydown','KeyD')
  press('keydown','MetaLeft',{key:'Meta',metaKey:true})
  expect(moving()).toBe(2)
  press('keyup','MetaLeft',{key:'Meta'})
  expect(moving()).toBe(0)
})
