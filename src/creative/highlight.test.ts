import {test,expect} from 'vitest'
import {captureLimit,type Recording} from './recording'
import {encode} from './tape'
import {packFree} from './free/game'
import {highlightReplay,highlightFormat} from './highlight'
import type {CreativeProject} from './types'

const game:CreativeProject={
  version:1,format:'2d',title:'Light',objective:'Tap the light',memory:'',scenes:[],
  scripts:[
    {id:'init',source:'s.x=1'},
    {id:'update',source:'s.x+=i.right;if(i.pressA)s.x+=4;if(i.tap&&i.x>500&&i.y>300){score(s.x);win();}'},
    {id:'draw',source:'circle(s.x,200,20,"red")'},
  ],
}
const action=encode(packFree(2|16)),wait=encode(packFree(0)),tap=encode(packFree(128,530,420))
const clip:Recording={tape:action+action+wait+action+tap,status:'won',score:12}

test('video replay applies every release and pointer event even between rendered frames',()=>{
  const full=highlightReplay(game,clip),slow=highlightReplay(game,clip)
  expect(full.length).toBe(5)
  expect(full.frame(0)).toEqual(slow.frame(0))
  expect(full.frame(1).commands[0].args[0]).toBe(6)
  expect(full.frame(2).commands[0].args[0]).toBe(7)
  expect(full.frame(3).commands[0].args[0]).toBe(7)
  expect(full.frame(4).commands[0].args[0]).toBe(12)
  expect(full.frame(5)).toEqual(slow.frame(5))
  expect(full.frame(5)).toMatchObject({score:12,status:'won',tick:5})
})
test('exports reject stale outcomes, attempts to continue after winning and invalid tape positions',()=>{
  expect(()=>highlightReplay(game,{...clip,status:'running'}).frame(5)).toThrow()
  expect(()=>highlightReplay(game,{...clip,score:0}).frame(5)).toThrow()
  expect(()=>highlightReplay(game,{...clip,tape:clip.tape+wait}).frame(6)).toThrow()
  for(const tape of ['',wait.repeat(captureLimit+1),'!!!!'])expect(()=>highlightReplay(game,{...clip,tape})).toThrow()
  const replay=highlightReplay(game,{tape:wait.repeat(captureLimit),status:'running',score:0})
  expect(replay.frame(captureLimit).tick).toBe(captureLimit)
  for(const tick of [1,NaN,Infinity,captureLimit+1])expect(()=>replay.frame(tick)).toThrow()
})
test('prefers a browser-supported silent stream with graceful fallback',()=>{
  expect(highlightFormat(()=>true)).toBe('video/webm;codecs=vp8')
  expect(highlightFormat(t=>t==='video/webm')).toBe('video/webm')
  expect(highlightFormat(t=>t==='video/mp4')).toBe('video/mp4')
  expect(highlightFormat(()=>false)).toBeUndefined()
})
