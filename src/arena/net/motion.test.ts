import {expect,it,describe} from 'vitest'
import {LocalMotion} from './motion'
import {initializeRoom,ARENA_ENGINE} from './protocol'
import {stepArena} from '../simulation'
import {frostSpec} from '../frostveil/spec'
import {point,sq,walk} from '../world'

function start(){
  const state=initializeRoom(frostSpec,101,{0:'vaeli'},ARENA_ENGINE)
  state.terrain=[]
  const actor=state.units[0]
  Object.assign(actor,{bot:false,x:120,y:820,target:-1,goal:null})
  const motion=new LocalMotion()
  motion.receive(state,0,undefined,0)
  return {actor,motion,state}
}
const east={move:{x:320,y:820}}
describe('online movement prediction',()=>{
  it('moves before the first ACK, then converges to an idle correction without changing server state',()=>{
    const {motion,state,actor}=start()
    const before=structuredClone(state)
    expect(motion.submit(east,10)).toBe(1)
    expect(motion.sample(26)!.x).toBeGreaterThan(actor.x)
    expect(motion.sample(26)!.y).toBe(actor.y)
    const prior=motion.sample(60)
    const stopped={...state,tick:.5}
    motion.receive(stopped,0,1,60)
    expect(motion.pending).toBe(0)
    expect(motion.ack).toBe(1)
    expect(motion.sample(60)).toEqual(prior)
    expect(motion.sample(151)).toEqual(point(actor))
    expect(state).toEqual(before)
  })
  it('uses server movement rules at 50 ms and stops extrapolating when the socket stalls',()=>{
    const {motion,state,actor}=start()
    const next=structuredClone(state)
    motion.submit(east,0)
    stepArena(next,{0:east})
    expect(motion.sample(50)).toEqual(point(next.units[0]))
    expect(motion.sample(150)).toEqual(motion.sample(250))
    expect(motion.sample(320)).toEqual(point(actor))
    motion.receive(next,0,1,350)
    expect(motion.sample(350)).toEqual(point(next.units[0]))
  })
  it('replays only newer orders on correction and retires coalesced orders cumulatively',()=>{
    const {motion,state}=start()
    motion.submit(east,0)
    motion.submit({move:{x:120,y:640}},40)
    motion.submit({move:{x:120,y:990}},46)
    const next=structuredClone(state)
    stepArena(next,{0:east})
    motion.receive(next,0,1,52)
    expect(motion.pending).toBe(2)
    expect(motion.pendingMove).toBe(3)
    expect(motion.sample(89)!.y).toBeGreaterThan(820)
    motion.receive(state,0,3,99)
    expect(motion.ack).toBe(1)
    motion.receive({...next,tick:1},0,3,105)
    expect(motion.pending).toBe(0)
    expect(motion.ack).toBe(3)
    motion.receive({...next,tick:1.5},0,1,155)
    expect(motion.ack).toBe(3)
    motion.reset()
    expect(motion.ack).toBe(0)
    expect(motion.sample(200)).toBeUndefined()
    motion.receive(next,0,undefined,250)
    expect(motion.submit(east,251)).toBe(1)
  })
  it('honors pathfinding, slow and weather without mutating a retained route',()=>{
    const {motion,state,actor}=start()
    state.terrain=[{kind:'rock',x:145,y:820}]
    actor.slow=20
    actor.route=[{x:120,y:730}]
    actor.goal=east.move
    const snapshot=structuredClone(state)
    const clone=structuredClone(state)
    clone.tick+=.5
    walk(clone,clone.units[0],east.move)
    expect(motion.sample(50)).toEqual(point(clone.units[0]))
    for(let now=50;now<200;now++)motion.sample(now)
    expect(state).toEqual(snapshot)
  })
  it('never predicts combat, other seats, spectators or old matches',()=>{
    const {motion,state,actor}=start()
    const before=structuredClone(state)
    motion.submit({cast:1,aim:east.move},0)
    expect(motion.sample(20)).toEqual(point(actor))
    motion.submit({target:5},25)
    expect(motion.sample(50)).toEqual(point(actor))
    motion.receive(state,null,undefined,100)
    expect(motion.sample(150)).toBeUndefined()
    expect(motion.submit(east,110)).toBeUndefined()
    motion.receive({...state,hz:undefined},0,undefined,200)
    expect(motion.sample(210)).toBeUndefined()
    expect(state).toEqual(before)
  })
  it('limits outstanding input and snaps on stun, death and teleportation',()=>{
    for(const change of [{hp:0},{stun:10},{x:860,y:40}]){
      const {motion,state,actor}=start()
      for(let i=0;i<20;i++)motion.submit(east,i)
      expect(motion.pending).toBeLessThanOrEqual(8)
      expect(sq(motion.sample(48)!,actor)).toBeGreaterThan(0)
      const packet=structuredClone(state)
      Object.assign(packet.units[0],change)
      packet.tick=.5
      motion.receive(packet,0,undefined,50)
      expect(motion.pending).toBe(0)
      expect(motion.sample(51)).toEqual(point(packet.units[0]))
      motion.receive({...packet,winner:0,tick:1},0,undefined,100)
      expect(motion.sample(101)).toBeUndefined()
    }
  })
})
