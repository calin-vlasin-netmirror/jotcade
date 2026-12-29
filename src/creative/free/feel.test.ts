import {describe,expect,it} from 'vitest'
import type {DrawCommand,FreeFrame} from './api'
import {burstTicks,shakeTicks,stageFeel} from './feel'

const at=(kind:string,x:number,y:number,size=40):DrawCommand=>({op:'sprite',args:[kind,x,y,size,'#ff4466']})
const frame=(tick:number,commands:DrawCommand[],score=0,status:FreeFrame['status']='running'):FreeFrame=>({tick,score,status,commands})

describe('life that the program did not write',()=>{
  it('lets a walking hero step and lean, and leaves its commands alone',()=>{
    const feel=stageFeel(),turns:number[]=[],hops:number[]=[]
    for(let tick=0;tick<40;tick++){
      const hero=at('hero',100+tick*6,300),copy=structuredClone(hero)
      const pose=feel.next(frame(tick,[hero,at('cloud',500,60)])).poses.get(hero)!
      turns.push(pose.turn);hops.push(pose.y)
      expect(hero).toEqual(copy)
      expect(Math.abs(pose.y)).toBeLessThan(4)
    }
    expect(Math.max(...turns.slice(20))).toBeGreaterThan(.05)
    expect(Math.min(...hops)).toBeLessThan(-1.5)
  })
  it('respects a rotation that the program chose',()=>{
    const hero:DrawCommand={op:'sprite',args:['hero',100,100,40,'#fff',1.2]}
    expect(stageFeel().next(frame(1,[hero])).poses.size).toBe(0)
  })
  it('bursts where an enemy was, shows its points and plays the missing sound once',()=>{
    const feel=stageFeel()
    const both=[at('enemy',300,200),at('enemy',500,200)]
    feel.next(frame(1,both));feel.next(frame(2,both))
    const hit=feel.next(frame(3,[at('enemy',501,200)],10))
    expect(hit.bursts).toHaveLength(1)
    expect(hit.bursts[0]).toMatchObject({x:300,y:200,points:10,prize:false,age:0})
    expect(hit.sound).toBe('spark')
    expect(feel.next(frame(4,[at('enemy',502,200)],10)).sound).toBe('')
    expect(feel.next(frame(4+burstTicks+10,[at('enemy',502,200)],10)).bursts).toEqual([])
  })
  it('stays silent next to a sound of the program and shakes after its hit',()=>{
    const feel=stageFeel()
    feel.next(frame(1,[at('coin',300,200)]))
    const own=feel.next(frame(2,[],5),'coin')
    expect(own.sound).toBe('');expect(own.shake).toBe(0)
    expect(feel.next(frame(3,[],5),'hit').shake).toBe(1)
    expect(feel.next(frame(3+shakeTicks,[],5)).shake).toBe(0)
  })
  it('marks a sound that the program placed in its world, once and without doubling a defeat',()=>{
    const feel=stageFeel()
    feel.next(frame(1,[at('hero',100,100),at('enemy',300,200)]))
    expect(feel.next(frame(2,[at('hero',100,100),at('enemy',300,200)]),'boom',[600,300])).toMatchObject({bursts:[{x:600,y:300,prize:false}]})
    const beaten=feel.next(frame(3,[at('hero',100,100)],10),'hit',[301,200])
    expect(beaten.bursts.filter(b=>Math.abs(b.x-300)<5)).toHaveLength(1)
    // A blast shakes harder and longer than a hit.
    const blast=stageFeel(),hit=stageFeel()
    blast.next(frame(1,[]));hit.next(frame(1,[]))
    expect(blast.next(frame(2,[]),'boom').shake).toBeGreaterThan(hit.next(frame(2,[]),'hit').shake)
    expect(blast.next(frame(2+shakeTicks,[])).shake).toBeGreaterThan(0)
    // A sound without a place, or with a place for another view, leaves no mark.
    expect(stageFeel().next(frame(1,[]),'hit').bursts).toEqual([])
    expect(stageFeel().next(frame(1,[]),'hit',[1,2,3]).bursts).toEqual([])
    expect(stageFeel(false).next(frame(1,[]),'hit',[10,20]).bursts).toEqual([])
  })
  it('knows the edge of the picture, a new level, a blink and a running score',()=>{
    const edge=stageFeel()
    edge.next(frame(1,[at('rock',5,200),at('rock',400,200)]))
    expect(edge.next(frame(2,[at('rock',401,200)])).bursts).toEqual([])

    const level=stageFeel(),wave=Array.from({length:8},(_,i)=>at('enemy',100+i*90,200))
    level.next(frame(1,wave))
    expect(level.next(frame(2,[at('hero',400,400)])).bursts).toEqual([])

    const blink=stageFeel(),seen=()=>[at('robot',300,200),at('hero',500,400)],gone=()=>[at('hero',500,400)]
    blink.next(frame(1,seen()));blink.next(frame(2,gone()))
    expect(blink.next(frame(3,seen())).bursts).toEqual([])
    expect(blink.next(frame(4,gone())).bursts).toEqual([])

    const distance=stageFeel(),sounds:string[]=[]
    for(let tick=1;tick<60;tick++)sounds.push(distance.next(frame(tick,[at('car',300,200)],tick)).sound)
    expect(sounds.filter(Boolean).length).toBeLessThanOrEqual(1)
  })
  it('starts again after a restart and does nothing when motion is reduced',()=>{
    const feel=stageFeel()
    feel.next(frame(50,[at('enemy',300,200)],40))
    expect(feel.next(frame(0,[at('hero',300,200)],0))).toMatchObject({bursts:[],sound:''})
    const calm=stageFeel(false)
    calm.next(frame(1,[at('coin',300,200)]))
    const next=calm.next(frame(2,[],5))
    expect(next.poses.size+next.bursts.length+next.shake+next.hurt).toBe(0)
    // Sound is not motion.
    expect(next.sound).toBe('coin')
  })
})
