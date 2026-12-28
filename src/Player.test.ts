import {afterEach,beforeEach,expect,test,vi} from 'vitest'

// Runs one component with its real effects, without a DOM. Children stay as
// elements and are never rendered.
const ui=vi.hoisted(()=>{
  type Slot={value?:unknown;deps?:unknown[];cleanup?:void|(()=>void)}
  let slots:Slot[]=[],at=0,dirty=false,effects:(()=>void)[]=[]
  const next=()=>slots[at++]??={}
  const changed=(slot:Slot,deps?:unknown[])=>{
    const old=slot.deps
    slot.deps=deps
    return !old||!deps||deps.some((value,i)=>!Object.is(value,old[i]))
  }
  const useMemo=(create:()=>unknown,deps?:unknown[])=>{
    const slot=next()
    if(changed(slot,deps))slot.value=create()
    return slot.value
  }
  return {
    hooks:{
      useMemo,useCallback:(f:unknown,deps?:unknown[])=>useMemo(()=>f,deps),
      useRef:(current:unknown)=>useMemo(()=>({current}),[]),
      useState(initial:unknown){
        const slot=next()
        if(!('value' in slot))slot.value=typeof initial==='function'?initial():initial
        return [slot.value,(value:unknown)=>{
          slot.value=typeof value==='function'?value(slot.value):value
          dirty=true
        }]
      },
      useEffect(run:()=>void|(()=>void),deps?:unknown[]){
        const slot=next()
        if(changed(slot,deps))effects.push(()=>{slot.cleanup?.();slot.cleanup=run()})
      },
      useSyncExternalStore:(_:unknown,get:()=>unknown)=>get(),
    },
    render(component:(props:object)=>unknown,props:object){
      do{
        at=0;dirty=false
        component(props)
        for(const effect of effects.splice(0))effect()
      }while(dirty)
    },
    unmount(){for(const slot of slots)slot.cleanup?.();slots=[]},
  }
})
const scene=vi.hoisted(()=>({mount:vi.fn()}))
vi.mock('react',async original=>({...await original() as object,...ui.hooks}))
vi.mock('./game/scene',()=>scene)
import type {ReactElement,RefObject} from 'react'
import {demo} from './catalog'
import type {Input} from './game/engine'
import {Player} from './Player'
import {installController} from './playController'

class Node extends EventTarget{
  isConnected=true;dataset={};classList={contains:()=>false}
  constructor(private parent?:Node){super()}
  contains(node?:Node):boolean{return !!node&&(node===this||this.contains(node.parent))}
  closest(){return null}
  focus(){}
  querySelector(){return this}
  dispatchEvent(e:Event){
    Object.defineProperty(e,'target',{value:this})
    return e.bubbles?window.dispatchEvent(e):!e.defaultPrevented
  }
}
class Key extends Event{
  code='';key='';repeat=false;ctrlKey=false;altKey=false;metaKey=false
  constructor(type:string,init:KeyboardEventInit){
    super(type,init)
    const {code='',key=code,ctrlKey=false,altKey=false,metaKey=false}=init
    Object.assign(this,{code,key,ctrlKey,altKey,metaKey})
  }
}
const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:[{pressed:false}]}
let embed:Node,player:Node,poll:()=>void
beforeEach(()=>{
  embed=new Node();player=new Node(embed)
  pad.axes[0]=0;pad.buttons[0].pressed=false
  vi.stubGlobal('window',new EventTarget())
  vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false,activeElement:embed,hasFocus:()=>true,
    querySelector:(q:string)=>q==='.player.active'?player:null}))
  for(const name of ['Node','Element','HTMLElement'])vi.stubGlobal(name,Node)
  vi.stubGlobal('HTMLButtonElement',class extends Node{})
  vi.stubGlobal('KeyboardEvent',Key)
  vi.stubGlobal('navigator',{webdriver:false,getGamepads:()=>[pad]})
  vi.stubGlobal('matchMedia',()=>new EventTarget())
  vi.stubGlobal('requestAnimationFrame',(f:()=>void)=>{poll=f;return 1})
  vi.stubGlobal('cancelAnimationFrame',()=>{})
})
afterEach(()=>{ui.unmount();scene.mount.mockReset();vi.unstubAllGlobals()})
// Start the real Runner in an embed and return the input its scene reads.
async function start(){
  const {type,props}=Player({game:{...demo,preview:true},embedded:{current:embed} as unknown as RefObject<HTMLElement>}) as
    ReactElement<object,(props:object)=>null>
  const render=()=>ui.render(type,props)
  render()
  await vi.waitFor(()=>expect(scene.mount).toHaveBeenCalledOnce())
  const [,,,input,events]=scene.mount.mock.calls[0] as [unknown,unknown,unknown,()=>Input,{ready:()=>void}]
  events.ready()
  render()
  return input
}
const press=(type:'keydown'|'keyup',code:string,more:KeyboardEventInit={})=>
  player.dispatchEvent(new Key(type,{code,bubbles:true,cancelable:true,...more}))

test.each([{},{ctrlKey:true},{altKey:true},{metaKey:true}])('a Runner pace key released with %o lets go',async more=>{
  const input=await start()
  press('keydown','KeyD');press('keydown','ArrowLeft')
  expect(input()).toMatchObject({left:true,right:true})
  press('keyup','KeyD',more)
  expect(input()).toMatchObject({left:true,right:false})
  press('keyup','ArrowLeft',more)
  expect(input()).toMatchObject({left:false,right:false})
})
test('releasing Cmd lets go of keys whose own release macOS never sends',async()=>{
  const input=await start()
  press('keydown','KeyD')
  press('keydown','MetaLeft',{key:'Meta',metaKey:true})
  expect(input().right).toBe(true)
  press('keyup','MetaLeft',{key:'Meta'})
  expect(input().right).toBe(false)
})
test('a gamepad jumps and changes pace in an embedded Runner',async()=>{
  const input=await start()
  const stop=installController()
  pad.axes[0]=1;pad.buttons[0].pressed=true
  poll()
  expect(input()).toMatchObject({right:true,jump:true})
  pad.axes[0]=0;pad.buttons[0].pressed=false
  poll()
  expect(input().right).toBe(false)
  stop()
})
