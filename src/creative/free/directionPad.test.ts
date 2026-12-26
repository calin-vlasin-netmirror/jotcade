import {describe,expect,it} from 'vitest'
import {gamepadState} from '../gamepad'
import {movement} from './controlGuide'
import {steer} from './directionPad'

describe('Creative direction pad',()=>{
  it('lets one thumb select all eight directions and rest at the centre',()=>{
    for(const x of [-1,0,1])for(const y of [-1,0,1]){
      const bits=(x<0?1:x>0?2:0)|(y<0?4:y>0?8:0)
      expect(steer(movement,x,y)).toBe(bits)
    }
    expect(steer(movement,.08,-.11)).toBe(0)
    expect(steer(movement,.18,-.8)).toBe(4)
    expect(steer(movement,1.2,.7)).toBe(10)
  })

  it('matches reduced movement sets, including two horizontal buttons',()=>{
    expect(steer(0,-1,0)).toBe(0)
    expect(steer(4,-1,1)).toBe(4)
    expect(steer(1|2,-.5,.9)).toBe(1)
    expect(steer(1|2,.5,-.9)).toBe(2)
    expect(steer(4|8,-.5,.9)).toBe(4)
    expect(steer(4|8,.5,-.9)).toBe(8)
    expect(steer(1|2|4,1,-1)).toBe(6)
    expect(steer(1|2|4,1,1)).toBe(2)
    for(let mask=0;mask<=movement;mask++){
      for(let x=-5;x<=5;x++)for(let y=-5;y<=5;y++){
        const bits=steer(mask,x/4,y/4)
        expect(bits&~mask).toBe(0)
      }
    }
  })

  it('maps the standard gamepad buttons, reserving Start for the player shell',()=>{
    const sample=(...buttons:number[])=>gamepadState({axes:[],buttons:Array.from({length:16},
      (_,n)=>({pressed:buttons.includes(n),touched:false,value:0}))})
    expect(sample(9)).toMatchObject({bits:0,start:true})
    expect(sample(0,13,14)).toMatchObject({bits:25,start:false})
    for(const n of [0,5,7])expect(sample(n).bits).toBe(16)
    for(const n of [1,2])expect(sample(n).bits).toBe(32)
    for(const n of [3,4])expect(sample(n).bits).toBe(64)
  })
})
