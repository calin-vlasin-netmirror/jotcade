import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {builtins} from '../catalog'
import {installController} from '../playController'
import {encodeWorldInput} from './resume'
import {createWorld,frame,tickWorld,type World,type WorldSpec} from './rules'
import {startSession} from './session'

// Elements bubble to window and keep their own target, like the browser does.
class Node extends EventTarget{
  isConnected=true;isContentEditable=false;dataset={maze:'false'};classList={contains:(name:string)=>name==='world-player'}
  constructor(private parent?:Node){super()}
  contains(node?:Node):boolean{return !!node&&(node===this||this.contains(node.parent))}
  closest(){return null}
  focus(){}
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
const spec=builtins.find(g=>g.slug==='pulse-patrol')!.config as WorldSpec
const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:[]}
let frames:((time:number)=>void)[],now:number,moves:number[],embed:Node,player:Node
beforeEach(()=>{
  frames=[];moves=[];now=performance.now();pad.axes[0]=0
  embed=new Node();player=new Node(embed)
  vi.stubGlobal('window',new EventTarget())
  vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false,activeElement:embed,hasFocus:()=>true,
    querySelector:(q:string)=>q==='.player.active'?player:null}))
  for(const name of ['Node','HTMLElement'])vi.stubGlobal(name,Node)
  vi.stubGlobal('HTMLButtonElement',class extends Node{})
  vi.stubGlobal('KeyboardEvent',Key)
  vi.stubGlobal('navigator',{getGamepads:()=>[pad]})
  vi.stubGlobal('matchMedia',()=>new EventTarget())
  vi.stubGlobal('requestAnimationFrame',(f:(time:number)=>void)=>frames.push(f))
  vi.stubGlobal('cancelAnimationFrame',()=>{})
  // The real rules, without the thread around them.
  vi.stubGlobal('Worker',class{
    onmessage?:(e:object)=>void
    world?:World
    terminate(){}
    postMessage(data:number[]){
      let inputs=''
      if(!this.world)this.world=createWorld(spec)
      else for(const move of data){
        moves.push(move)
        inputs+=encodeWorldInput(move)
        tickWorld(this.world,move)
      }
      this.onmessage!({data:{frame:frame(this.world),inputs}})
    }
  })
})
afterEach(()=>vi.unstubAllGlobals())
function start(scope?:Node){
  const pause=vi.fn()
  const session=startSession(spec,new Node(player) as unknown as HTMLCanvasElement,'',{
    draw2D:Object.assign(()=>{},{dispose(){}}),ready(){},change(){},save(){},pause,
    fail(message){throw Error(message)},
  },scope as unknown as HTMLElement)
  return {session,pause}
}
// The input of the latest simulated tick, 100 ms later.
function held(){
  now+=100
  for(const f of frames.splice(0))f(now)
  return moves.at(-1)
}
const press=(type:'keydown'|'keyup',code:string,more:KeyboardEventInit={})=>
  player.dispatchEvent(new Key(type,{code,bubbles:true,cancelable:true,...more}))

test.each([{},{ctrlKey:true},{altKey:true},{metaKey:true}])('a key released with %o stops moving',more=>{
  const {session}=start()
  press('keydown','ArrowRight')
  expect(held()).toBe(2)
  press('keyup','ArrowRight',more)
  expect([held(),held()]).toEqual([0,0])
  session.cleanup()
})
test('releasing Cmd lets go of keys whose own release macOS never sends',()=>{
  const {session}=start()
  press('keydown','ArrowRight')
  press('keydown','MetaLeft',{key:'Meta',metaKey:true})
  expect(held()).toBe(2)
  press('keyup','MetaLeft',{key:'Meta'})
  expect(held()).toBe(0)
  session.cleanup()
})
test('an embedded game keeps a released key released after focus left it',()=>{
  const {session}=start(embed)
  press('keydown','ArrowRight')
  expect(held()).toBe(2)
  new Node().dispatchEvent(new Key('keyup',{code:'ArrowRight',bubbles:true}))
  expect(held()).toBe(0)
  // Keys pressed elsewhere on the page still never reach the game.
  new Node().dispatchEvent(new Key('keydown',{code:'ArrowRight',bubbles:true}))
  expect(held()).toBe(0)
  session.cleanup()
})
test.each([['on its own page',false],['embedded',true]])('a gamepad moves the hero %s',(_,embedded)=>{
  const {session,pause}=start(embedded?embed:undefined)
  const stop=installController()
  pad.axes[0]=1
  held()
  expect(held()).toBe(2)
  pad.axes[0]=0
  held()
  expect(held()).toBe(0)
  expect(pause).not.toHaveBeenCalled()
  stop();session.cleanup()
})
