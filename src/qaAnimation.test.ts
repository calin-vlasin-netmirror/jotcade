import {afterEach,expect,test,vi} from 'vitest'
import type {CreativeProject} from './creative/types'
import type {FreeFrame} from './creative/free/api'
import * as engine from './creative/free/game'
import {freeRenderer} from './creative/free/render'
import {animationFrames} from './qaAnimation'

vi.mock('./creative/free/render',()=>({freeRenderer:vi.fn()}))

const flat:CreativeProject={version:1,title:'Orbit',objective:'Move',memory:'',format:'2d',scenes:[],scripts:[
  {id:'init',source:'s.x=150;'},
  {id:'update',source:'if(i.right)s.x+=15;score(s.x);'},
  {id:'draw',source:"circle(s.x,200,40,'#ffaa00');text('Score',40,20,14,'#ffffff');"},
]}
const probe={actions:'wait 2;right 4',ticks:[1,4,6]}
const jpeg='data:image/jpeg;base64,'
function renderer(){
  const frames:FreeFrame[]=[]
  const dispose=vi.fn(),clearRect=vi.fn()
  const canvas={getContext:()=>({clearRect}),toDataURL:vi.fn(()=>jpeg+frames.length)}
  vi.stubGlobal('document',{createElement:()=>canvas})
  vi.mocked(freeRenderer).mockReturnValue({resize(){},draw:frame=>{frames.push(frame);return ''},dispose})
  return {frames,dispose,clearRect,canvas}
}
afterEach(()=>{
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

test('samples live input and idle from the same starting state at each requested tick',()=>{
  const {frames,canvas,dispose,clearRect}=renderer()
  const result=animationFrames(flat,probe)
  expect(result).toEqual(probe.ticks.map((tick,i)=>({tick,active:jpeg+(i*2+1),idle:jpeg+(i*2+2)})))
  expect(frames.map(f=>f.tick)).toEqual([1,1,4,4,6,6])
  expect(frames.map(f=>f.commands[0].args[0])).toEqual([150,150,180,150,210,150])
  expect(frames.every(f=>f.score===0&&f.commands.length===1)).toBe(true)
  expect(canvas).toMatchObject({width:480,height:270})
  expect(clearRect).toHaveBeenCalledTimes(12)
  expect(dispose).toHaveBeenCalledOnce()
})

test('the 3D scene retains only world objects, without text, world labels or screen overlays',()=>{
  const {frames,clearRect}=renderer()
  const spatial:CreativeProject={...flat,format:'3d',scripts:[...flat.scripts.slice(0,2),{id:'draw',source:[
    "sphere(s.x,1,3,1,'#ffee11');","worldLabel('Player',0,1,3,1,'#ffffff');",
    "text('Speed',42,10,16,'#ffffff');","rect(1,2,300,80,'#ff0011');",
  ].join('\n')}]}
  animationFrames(spatial,probe)
  expect(frames.every(f=>f.commands.length===1&&f.commands[0].op==='sphere')).toBe(true)
  expect(clearRect).not.toHaveBeenCalled()
})

test('rejects sparse, unordered, out-of-range or excessive samples before rendering',()=>{
  const {canvas}=renderer()
  for(const ticks of [[],[0],[2.5],[3,3],[3,2],[601],[1,2,3,4,5,6,7],new Array<number>(2)])
    expect(()=>animationFrames(flat,{actions:'right 600',ticks})).toThrow()
  for(const actions of ['wait 20','wait 6;a','right 2','right 601','a'.repeat(201),'move','right;'.repeat(32)+'a'])
    expect(()=>animationFrames(flat,{actions,ticks:[6]})).toThrow()
  expect(freeRenderer).not.toHaveBeenCalled()
  expect(canvas.toDataURL).not.toHaveBeenCalled()
})

test('rejects early endings and over-budget simulations without leaking partial evidence',()=>{
  const {dispose,canvas}=renderer()
  const terminal={...flat,scripts:flat.scripts.map(s=>s.id==='update'?{...s,source:'if(i.right)lose();'}:s)}
  expect(()=>animationFrames(terminal,probe)).toThrow(/ended/)
  expect(canvas.toDataURL).toHaveBeenCalledTimes(2)
  const create=engine.createFree
  vi.spyOn(engine,'createFree').mockImplementation(game=>{
    const sim=create(game)
    return {...sim,step(bits){sim.step(bits);return 1_500_001}}
  })
  expect(()=>animationFrames(flat,probe)).toThrow(/budget/)
  expect(canvas.toDataURL).toHaveBeenCalledTimes(2)
  expect(dispose).toHaveBeenCalledTimes(2)
})

test('refuses non-JPEG and excessive capture data and releases the renderer',()=>{
  const {dispose,canvas}=renderer()
  for(const data of ['data:,',jpeg+'a'.repeat(192*1024)]){
    canvas.toDataURL.mockReturnValueOnce(data)
    expect(()=>animationFrames(flat,probe)).toThrow(/unavailable/)
  }
  expect(dispose).toHaveBeenCalledTimes(2)
})
