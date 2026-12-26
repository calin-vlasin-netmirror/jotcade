import {expect,test} from 'vitest'
import type {CreativeProject} from '../types'
import {createFree} from './game'

function frame(draw:string,format:'2d'|'3d'='3d'){
  const p:CreativeProject={version:1,format,title:'Lines',objective:'Cross',memory:'',scenes:[],
    scripts:[{id:'init',source:'s.x=1;'}, {id:'update',source:'if(i.up)win();'}, {id:'draw',source:draw}]}
  return createFree(p).frame().commands
}
test('world segments align their endpoints and leave overlay strokes in screen space',()=>{
  const [world,overlay]=frame("line(1,2,-4,4,-1,6,'#46f',0.08);line(0,12,34,200,'#ffa');")
  expect(overlay.op).toBe('line')
  expect(world.op).toBe('box')
  expect(world.args.slice(0,5)).toEqual([2.5,0.5,1,0.08,0.08])
  const [d,,yaw,pitch]=world.args.slice(5).map(Number)
  expect(Math.sin(yaw)*Math.cos(pitch)*d).toBeCloseTo(3)
  expect(-Math.sin(pitch)*d).toBeCloseTo(-3)
  expect(Math.cos(yaw)*Math.cos(pitch)*d).toBeCloseTo(10)
  expect(frame("line(0,3,0,0,-2,0,'#ffa');")[0].args.slice(3,7)).toEqual([0.035,0.035,5,'#ffa'])
  expect(frame("line(0,3,0,0,-2,0,0.2,'#ffa');")[0].args[3]).toBe(.2)
  expect(()=>frame("line(1,2,-4,4,-1,6,'#46f',0.08);",'2d')).toThrow(/line/)
  expect(()=>frame("line(1,2,-4,4,-1,6,'#46f',-2);")).toThrow(/line/)
})
