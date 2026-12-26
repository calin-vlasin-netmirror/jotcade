import {afterEach,beforeEach,expect,test,vi} from 'vitest'
import {captureHighlight} from './captureHighlight'
import {packFree} from './free/game'
import type {FreeFrame} from './free/api'
import type {CreativeProject} from './types'
import {encode} from './tape'

const {draw,dispose}=vi.hoisted(()=>({draw:vi.fn<(frame:FreeFrame)=>void>(),dispose:vi.fn()}))
vi.mock('./free/render',()=>({freeRenderer:()=>({draw,dispose})}))
const project:CreativeProject={
  title:'One second',memory:'',version:1,format:'2d',objective:'Hold right',scenes:[],
  scripts:[{id:'init',source:'s.x=0'},{id:'update',source:'s.x+=i.right;if(s.x==30){score(9);win()}'},
    {id:'draw',source:'circle(s.x,100,20,"red")'}],
}
const clip={tape:encode(packFree(2)).repeat(30),score:9,status:'won' as const}
const track={requestFrame:vi.fn(),stop:vi.fn()}
const stream={getTracks:()=>[track],getVideoTracks:()=>[track]}
const canvas={width:0,height:0,captureStream:vi.fn(()=>stream),getContext:()=>({getImageData:()=>{}})}
let frame:FrameRequestCallback|undefined
let now=100
class Recorder extends EventTarget{
  mimeType='video/webm'
  state='inactive'
  onstop?:()=>void
  ondataavailable?:(e:{data:Blob})=>void
  start(){this.state='recording'}
  pause(){this.state='paused'}
  stop(){
    this.state='inactive'
    this.ondataavailable?.({data:new Blob(['video'])})
    this.onstop?.()
  }
}
let active:Recorder
beforeEach(()=>{
  vi.clearAllMocks()
  now=100
  vi.stubGlobal('window',globalThis)
  vi.stubGlobal('document',Object.assign(new EventTarget(),{hidden:false,createElement:()=>canvas}))
  vi.stubGlobal('requestAnimationFrame',(fn:FrameRequestCallback)=>{frame=fn;return 1})
  vi.stubGlobal('cancelAnimationFrame',()=>{frame=undefined})
  vi.stubGlobal('MediaRecorder',class extends Recorder{
    constructor(){super();active=this}
  })
  vi.spyOn(performance,'now').mockImplementation(()=>now)
})
afterEach(()=>{
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
function advance(delay:number){now+=delay;frame?.(now)}

test('bounds encoder startup, replays whole input and receives the last frame before closing',async()=>{
  const progress=vi.fn()
  const result=captureHighlight(project,{},clip,'video/webm',new AbortController().signal,progress)
  advance(50)
  expect(draw.mock.lastCall?.[0].tick).toBe(0)
  advance(500)
  expect(draw.mock.lastCall?.[0].tick).toBe(15)
  expect(progress).toHaveBeenLastCalledWith(50)
  advance(500)
  expect(draw.mock.lastCall?.[0]).toMatchObject({tick:30,score:9,status:'won'})
  expect(active.state).toBe('recording')
  advance(100)
  expect(active.state).toBe('paused')
  advance(650)
  expect((await result).type).toBe('video/webm')
  expect(frame).toBeUndefined()
  expect(dispose).toHaveBeenCalledOnce()
  expect(track.stop).toHaveBeenCalledOnce()
})

test.each(['cancel','hidden','overflow','premature stop'])('cleans up a recording interrupted by %s',async reason=>{
  const controller=new AbortController()
  const result=captureHighlight(project,{},clip,'video/webm',controller.signal,vi.fn())
  if(reason==='cancel')controller.abort()
  else if(reason==='hidden')document.dispatchEvent(new Event('visibilitychange'))
  else if(reason==='overflow')active.ondataavailable?.({data:{size:17*1024*1024} as Blob})
  else active.stop()
  await expect(result).rejects.toThrow()
  expect(frame).toBeUndefined()
  expect(dispose).toHaveBeenCalledOnce()
  expect(track.stop).toHaveBeenCalledOnce()
  expect(active.state).toBe('inactive')
})
