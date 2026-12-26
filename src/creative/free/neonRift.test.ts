import {describe,expect,it} from 'vitest'
import {verifyWorld} from '../../game2d/resume'
import {checkProject,creativeWorld} from '../project'
import {encode} from '../tape'
import {maxDrawCommands} from './api'
import {createFree,packFree} from './game'
import {neonRift} from './neonRift'

type Race=ReturnType<typeof createFree>
function read(race:Race){
  return race.snapshot().rows[0] as Record<string,number>
}
function hold(race:Race,mask:number,ticks:number,x=480){
  for(let t=0;t<ticks;t++)race.step(packFree(mask,x))
}

describe('Neon Rift',()=>{
  it('validates as a Creative 3D project and waits for throttle before starting the timer',()=>{
    expect(checkProject(neonRift)).toEqual([])
    const g=createFree(neonRift)
    const camera=()=>g.frame().commands.find(c=>c.op==='camera')?.args
    const initial=camera()
    hold(g,32,6)
    expect(camera()).not.toEqual(initial)
    hold(g,0,60)
    expect(read(g)).toMatchObject({speed:0,clock:1200,d:0})
    hold(g,128,38,830)
    expect(read(g).x).toBeGreaterThan(3)
    expect(read(g).speed).toBeGreaterThan(15)
    expect(read(g).clock).toBe(1162)
    hold(g,8,25)
    expect(read(g).speed).toBe(0)
    expect(read(g).clock).toBe(1137)
  })

  it('respects boost cooldown and applies a single impact per rock, including at boost speed',()=>{
    const g=createFree(neonRift)
    hold(g,20,32)
    expect(read(g).speed).toBeGreaterThan(40)
    hold(g,4,1)
    hold(g,20,1)
    expect(read(g).cooldown).toBe(117)
    expect(read(g).boost).toBe(12)
    hold(g,4,26)
    expect(read(g)).toMatchObject({hull:3,boost:0})
    expect(read(g).speed).toBeLessThan(20)
    expect(read(g).bump).toBeGreaterThan(0)
    expect(g.takeCue()).toBe('hit')
    expect(g.frame().commands.some(c=>c.args[0]==='Impact!')).toBe(true)
    hold(g,4,60)
    expect(read(g).hull).toBe(3)
  })

  it('ends stalled runs and destroys a car that keeps hitting rocks',()=>{
    const stalled=createFree(neonRift)
    hold(stalled,4,1)
    hold(stalled,8,1199)
    expect(stalled.state.status).toBe('lost')
    expect(read(stalled)).toMatchObject({clock:0,hull:4})
    const straight=createFree(neonRift)
    hold(straight,4,1200)
    expect(straight.state.status).toBe('lost')
    expect(read(straight).hull).toBe(0)
    expect(read(straight).clock).toBeGreaterThan(0)
  })

  it('can steer through every gate and finish at speed with a replayable result',()=>{
    const g=createFree(neonRift)
    // One clear driving line, using only player inputs. Wait until the car
    // clears each obstacle row before steering across to the next lane.
    const line=[[68,1],[138,0],[203,-1],[268,0],[353,1],[417,0],[481,-1],
      [543,0],[638,1],[699,1],[761,0],[824,-1],[875,-1],[960,1],[1018,0],
      [1073,-1],[1133,1],[1200,0]]
    let tape='',maxCalls=0
    for(let tick=0;tick<1290&&g.state.status==='running';tick++){
      const {x,d,slide,cooldown}=read(g)
      const lane=line.find(([end])=>end>d)![1]
      const offset=lane*3.6-x-slide*0.12
      const input=packFree(4|(offset>0.16?2:offset< -0.16?1:0)|(cooldown===0?16:0))
      tape+=encode(input)
      g.step(input)
      if(tick%5===0)maxCalls=Math.max(maxCalls,g.frame().commands.length)
    }
    expect(maxCalls).toBeLessThan(maxDrawCommands)
    expect(g.state.status).toBe('won')
    expect(read(g)).toMatchObject({d:1200,passed:3,hull:4,clock:1290-g.state.tick})
    expect(g.frame().commands.some(c=>c.args[0]==='Finish!')).toBe(true)
    const replay=verifyWorld(creativeWorld(neonRift),{schema:2,config:'race',tick:g.state.tick,tape},'race')
    expect(replay?.result).toEqual(g.state)
  })
})
