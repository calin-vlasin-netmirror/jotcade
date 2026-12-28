import {afterEach,expect,it,vi} from 'vitest'
import type {CreativeProject} from './creative/types'
import type {FreeFrame} from './creative/free/api'
import {freeRenderer} from './creative/free/render'
import {inspectArt} from './qaAnimationArt'

vi.mock('./creative/free/render',()=>({freeRenderer:vi.fn()}))

function scene(format:'2d'|'3d'):CreativeProject{
  const place=(name:string)=>format==='3d'?"model('"+name+"',1,2,3,1,'#ffaa44');":"sprite('"+name+"',100,150,30,'#ffaa44');"
  return {format,title:'Visible',objective:'Move',memory:'',version:1,scenes:[],scripts:[
    {id:'init',source:'s.x=0;'},
    {id:'update',source:'s.x+=1;if(i.a)score(1);'},
    {id:'draw',source:place('wolf')+place('rock')+'if(s.x>=40)'+place('coin')},
  ]}
}

function renderer(){
  let frame:FreeFrame
  const dispose=vi.fn()
  let render=0
  const getImageData=vi.fn(()=>{
    const data=new Uint8ClampedArray(400)
    // Wind effects vary with every redraw. The fully occluded enemy does not contribute.
    data.fill(render++*6,0,80)
    if(frame.commands.some(c=>c.args[0]==='rock'))data.fill(240,80,160)
    if(frame.commands.some(c=>c.args[0]==='coin'))data.fill(160,160,200)
    return {data}
  })
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>({getImageData})})})
  vi.mocked(freeRenderer).mockReturnValue({resize(){},draw(value){frame=value;return ''},dispose})
  return {dispose,getImageData}
}
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks()})

it.each(['2d','3d'] as const)('measures visible subjects over time independently of redraw noise in %s',format=>{
  const {dispose,getImageData}=renderer()
  const result=inspectArt(scene(format))
  expect(result).toEqual({ticks:[1,12,40,84],contrast:240,subjects:[
    {role:'enemy',drawn:4,visible:0,peakPixels:0,seenAt:[]},
    {role:'obstacle',drawn:4,visible:4,peakPixels:20,seenAt:[1,12,40,84]},
    {role:'item',drawn:2,visible:2,peakPixels:10,seenAt:[40,84]},
  ]})
  expect(dispose).toHaveBeenCalledOnce()
  expect(getImageData).toHaveBeenCalledWith(0,24,480,222)
})

it('does not assume an early end is missing evidence for later ticks',()=>{
  const {dispose}=renderer()
  const game=scene('2d')
  game.scripts[1].source+='if(s.x>=30)lose();'
  expect(inspectArt(game)?.ticks).toEqual([1,12])
  expect(dispose).toHaveBeenCalledOnce()
})

it('disposes a failed capture without returning partial misleading evidence',()=>{
  const {dispose,getImageData}=renderer()
  getImageData.mockImplementationOnce(()=>{throw Error('readback unavailable')})
  expect(()=>inspectArt(scene('3d'))).toThrow('readback unavailable')
  expect(dispose).toHaveBeenCalledOnce()
})
