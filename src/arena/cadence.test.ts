import {describe,expect,it} from 'vitest'
import {stepArena} from './simulation'
import {createArena} from './units'
import {defaultArena} from './spec'
import {frostSpec} from './frostveil/spec'
import {HZ,stepTicks,type ArenaState} from './types'
import {moveProjectiles} from './combat'
import {point} from './world'

function duel(hz?:20){
  const s=createArena({...defaultArena(),teamSize:1,lanes:1},91,{0:'flint',1:'sable'})
  if(hz)s.hz=hz
  s.advanced={}
  return s
}
function run(s:ArenaState,steps:number){
  for(let i=0;i<steps;i++)stepArena(s)
}

describe('Authoritative Arena simulation clock',()=>{
  it('processes both movement orders within a tenth of a second at full real-time speed',()=>{
    const s=duel(20),u=s.units[0]
    const origin=point(u)
    stepArena(s,{0:{move:{x:u.x+100,y:u.y}}})
    expect(s.tick).toBe(.5)
    expect(u.x).toBeCloseTo(origin.x+u.speed/20)
    const creep=s.units.find(t=>t.kind==='creep')!
    const before=point(creep)
    stepArena(s,{0:{move:{x:u.x,y:u.y-100}}})
    expect(s.tick).toBe(1)
    expect(u.x).toBeCloseTo(origin.x+u.speed/20)
    expect(u.y).toBeCloseTo(origin.y-u.speed/20)
    expect(Math.hypot(creep.x-before.x,creep.y-before.y)).toBeCloseTo(creep.speed/20)
  })

  it('preserves 10 Hz elapsed time, walking distance, gold and XP at the same wall clock',()=>{
    const old=duel(),live=duel(20)
    for(const s of [old,live]){
      const u=s.units[0],gold=u.gold
      const to={x:325,y:u.y}
      stepArena(s,{0:{move:to}})
      run(s,(s.hz??HZ)-1)
      expect(s.tick).toBe(HZ)
      expect(u.x-u.home.x).toBeCloseTo(u.speed)
      expect(u.gold).toBe(gold+3)
      expect(u.xp).toBe(1)
    }
    expect(stepTicks(old)).toBe(1)
    expect(stepTicks(live)).toBe(.5)
  })

  it('expires statuses, cooldowns, shield and effects on the correct substep',()=>{
    const s=duel(20),u=s.units[0]
    Object.assign(u,{ward:1,shield:20,itemCd:1,attackCd:1,haste:1,stun:1,slow:1,cooldowns:[1,0,.5,1]})
    s.effects.push({...point(u),from:point(u),kind:'shield',radius:2,team:0,ttl:1})
    stepArena(s)
    expect(u).toMatchObject({shield:20,ward:.5,itemCd:.5,attackCd:.5,haste:.5,stun:.5,slow:.5,cooldowns:[.5,0,0,.5]})
    expect(s.effects[0].ttl).toBe(.5)
    stepArena(s)
    expect(u).toMatchObject({shield:0,ward:0,itemCd:0,attackCd:0,haste:0,stun:0,slow:0,cooldowns:[0,0,0,0]})
    expect(s.effects).toHaveLength(0)
  })

  it('ticks poison once per second and revives without rounding fractional durations down',()=>{
    const s=duel(20),[u,v]=s.units,hp=u.hp
    Object.assign(u,{x:200,y:800,armor:0,poison:2*HZ,poisonBy:v.id})
    Object.assign(v,{hp:0,respawn:1.5})
    run(s,2)
    expect(v.hp).toBe(0)
    expect(v.respawn).toBe(.5)
    run(s,17)
    expect(v.hp).toBe(v.maxHp)
    expect(u.hp).toBe(hp)
    stepArena(s)
    expect(u.hp).toBe(hp-20+3)
    run(s,20)
    expect(u.hp).toBe(hp-40+6)
    expect(u.poison).toBe(0)
  })

  it('advances homing and ballistic shots by their 50 ms flight distance',()=>{
    const s=duel(20),[u,t]=s.units
    Object.assign(u,{x:200,y:700})
    Object.assign(t,{x:320,y:700})
    const shot={...point(u),speed:360,damage:5,from:u.id,team:u.team,target:t.id}
    s.projectiles=[{...shot},{...shot,aim:point(t),origin:point(u)}]
    moveProjectiles(s,new Map(s.units.map(v=>[v.id,v])))
    expect(s.projectiles.map(p=>p.x)).toEqual([218,218])
  })

  it('releases an attack at its half-tick deadline and accepts a move between whole ticks',()=>{
    const s=duel(20),[u,v]=s.units
    Object.assign(u,{x:480,y:500})
    Object.assign(v,{x:500,y:500,attackCd:30})
    stepArena(s,{0:{target:v.id}})
    expect(u.windup).toMatchObject({start:.5,until:3.5,kind:'attack'})
    run(s,5)
    expect(v.hp).toBe(v.maxHp)
    stepArena(s)
    expect(v.hp).toBeLessThan(v.maxHp)
    expect(u.windup).toBeUndefined()
    u.attackCd=0
    stepArena(s,{0:{target:v.id}})
    expect(u.windup?.start).toBe(4)
    stepArena(s,{0:{move:{x:400,y:500}}})
    expect(s.tick).toBe(4.5)
    expect(u.windup).toBeUndefined()
    expect(u.x).toBeLessThan(480)
  })

  it('keeps the wave schedule, boss wake time, checkpoint parity and match deadline',()=>{
    const s=createArena(frostSpec,423)
    s.advanced={}
    s.hz=20
    stepArena(s)
    const firstWave=s.nextId
    expect(s.advanced.boss?.spawnAt).toBe(300)
    const checkpoint:ArenaState=JSON.parse(JSON.stringify(s))
    run(s,20*s.spec.waveSeconds-1)
    expect(s.nextId).toBe(firstWave)
    stepArena(s)
    expect(s.nextId).toBeGreaterThan(firstWave)
    run(s,599-s.tick*2)
    expect(s.units.find(t=>t.boss)?.hp).toBe(0)
    stepArena(s)
    expect(s.tick).toBe(300)
    expect(s.units.find(t=>t.boss)?.hp).toBeGreaterThan(0)
    run(checkpoint,599)
    expect(JSON.stringify(s)).toBe(JSON.stringify(checkpoint))
    s.tick=s.spec.minutes*60*HZ-1
    stepArena(s)
    expect(s.winner).toBeNull()
    stepArena(s)
    expect(s.winner).not.toBeNull()
  })
})
