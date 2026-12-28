import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {installController} from './playController'

// A page with only the parts the bridge reads. Events bubble from an attached
// element to window, and keep that element as their target.
let log:string[],frame:()=>void,active:Player|null
class Player extends EventTarget{
  isConnected=true;dataset={maze:'false'};classList={contains:(name:string)=>name==='world-player'}
  constructor(public name:string){super()}
  dispatchEvent(e:Event){
    log.push(this.name+' '+e.type+' '+(e as KeyboardEvent).code)
    Object.defineProperty(e,'target',{value:this})
    return this.isConnected&&e.bubbles?window.dispatchEvent(e):!e.defaultPrevented
  }
}
const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:[{pressed:false}]}
beforeEach(()=>{
  log=[];active=null
  pad.buttons[0].pressed=false
  const page=new EventTarget()
  for(const type of ['keydown','keyup'])page.addEventListener(type,e=>{
    if(e.target===page)log.push('window '+type+' '+(e as KeyboardEvent).code)
    else log.push('bubbled')
  })
  vi.stubGlobal('window',page)
  vi.stubGlobal('document',{hidden:false,hasFocus:()=>true,querySelector:(q:string)=>q==='.player.active'?active:null})
  vi.stubGlobal('navigator',{getGamepads:()=>[pad]})
  vi.stubGlobal('KeyboardEvent',class extends Event{
    code:string
    constructor(type:string,init:KeyboardEventInit){super(type,init);this.code=init.code!}
  })
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{frame=f;return 1})
  vi.stubGlobal('cancelAnimationFrame',()=>{})
})
afterEach(()=>vi.unstubAllGlobals())

test('pad keys come from the player, so an embedded player accepts them, and reach window',()=>{
  active=new Player('first')
  const stop=installController()
  pad.buttons[0].pressed=true;frame()
  frame()
  expect(log).toEqual(['first keydown Space','bubbled'])
  stop()
  expect(log.slice(2)).toEqual(['first keyup Space','bubbled'])
})
test('a held button is released on the player that received it',()=>{
  active=new Player('first')
  const stop=installController()
  pad.buttons[0].pressed=true;frame()
  active=new Player('second');frame()
  expect(log.filter(line=>line!=='bubbled')).toEqual(['first keydown Space','first keyup Space','second keydown Space'])
  // An element that left the page cannot bubble its release any more.
  active.isConnected=false;active=null;frame()
  expect(log.at(-1)).toBe('window keyup Space')
  stop()
})
