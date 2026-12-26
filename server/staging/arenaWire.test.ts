import {expect,test,vi} from 'vitest'
import {createArena,defaultArena,stepArena,viewArena} from '../../src/arena'
import {ARENA_ENGINE,applyConnections,delta,initializeRoom,pack,roomVisualSeed,unpack,update,type Replay} from '../../src/arena/net/protocol'
import {replayArena} from '../../src/arena/net/client'
import {frostSpec} from '../../src/arena/frostveil/spec'
import {breakBridges} from '../../src/arena/bridges'
import {point} from '../../src/arena/world'
import type {ArenaState} from '../../src/arena/types'
import {networkView} from './arenaWire'

const wire=<T>(value:T):T=>JSON.parse(JSON.stringify(value))

test.each([0,1] as const)('side %i cannot see a concealed origin, contact or windup destination',team=>{
  const state=initializeRoom(frostSpec,701,{0:'vaeli',5:'orrun'},ARENA_ENGINE)
  while(state.tick<1)stepArena(state)
  const other=team===0?1:0
  const ally=state.units[5*team],enemy=state.units[5*other]
  const secret={x:team===0?899.698215:78.573631,y:team===0?75.96421:922.765499}
  Object.assign(enemy,secret)
  const tower=state.units.find(u=>u.kind==='tower'&&u.team===other)!
  tower.windup={kind:'attack',target:enemy.id,start:1,until:5,aim:secret,power:100}
  state.projectiles.push({...point(ally),team:other,origin:secret,aim:secret,from:enemy.id,target:enemy.id,speed:200,damage:30})
  state.advanced!.bursts=[{...secret,from:enemy.id,team:other,kind:'meteor',radius:30,start:1,until:5,power:50,slot:0}]
  state.advanced!.tactics![team]!.known[enemy.id]={...secret,id:enemy.id,tick:1,lane:0,threat:3,health:.7,range:105}
  const frame=networkView(viewArena(state,team),team)
  expect(frame.advanced?.tactics?.[other]).toBeUndefined()
  expect(frame.advanced?.tactics?.[team]?.known).toEqual({})
  expect(frame.projectiles[0]).toMatchObject({target:-1,from:-1})
  expect(frame.projectiles[0].origin).toBeUndefined()
  expect(frame.projectiles[0].aim).toBeUndefined()
  expect(frame.units.find(u=>u.id===tower.id)?.windup).toBeUndefined()
  expect(frame.units.some(u=>u.id===enemy.id)).toBe(false)
  expect(frame.advanced?.bursts).toBeUndefined()
  expect(JSON.stringify(frame)).not.toContain(String(secret.x))
  expect(state.projectiles[0].origin).toEqual(secret)
  expect(state.advanced!.tactics![team]!.known[enemy.id]).toBeDefined()
})

test('two wire clients see a chopped tree, new sightlines, ability release, bridge damage and boss updates without stale actions',()=>{
  const sim=initializeRoom(frostSpec,15,Object.fromEntries(frostSpec.heroes.map((h,i)=>[i,h])),ARENA_ENGINE)
  const tree={x:511,y:412}
  Object.assign(sim.units[0],{x:456,y:412})
  Object.assign(sim.units[5],{x:566,y:412,stun:80})
  const peers=([0,1] as const).map(team=>{
    const prior=networkView(viewArena(sim,team),team)
    return {team,prior,client:wire(prior),cut:false,windup:false,visible:false,burst:false}
  })
  expect(peers[0].client.units.some(u=>u.id===5)).toBe(false)
  expect(peers[1].client.units.some(u=>u.id===0)).toBe(false)
  while(sim.tick<40){
    stepArena(sim,sim.tick===0?{0:{chop:tree}}:sim.tick===20?{0:{cast:1,aim:{x:558,y:413}}}:{})
    if(sim.tick===26)breakBridges(sim,{x:500,y:500},30)
    for(const p of peers){
      const current=networkView(viewArena(sim,p.team),p.team)
      const packet=wire(delta(p.prior,current))
      expect(unpack(wire(pack(packet)))).toEqual(packet)
      if(packet.terrain){
        expect(p.cut).toBe(false)
        expect(packet.terrain).toHaveLength(p.client.terrain.length-1)
        p.cut=true
      }
      p.client=update(p.client,packet)
      p.prior=current
      p.windup||=p.client.units.some(u=>u.id===0&&u.windup?.chop)
      p.visible||=p.client.units.some(u=>u.id===5*(1-p.team))
      p.burst||=!!p.client.advanced?.bursts?.length
      expect(p.client).toEqual(wire(current))
    }
  }
  expect(peers[0].windup).toBe(true)
  expect(peers[1].windup).toBe(false)
  for(const p of peers){
    expect(p.cut&&p.visible&&p.burst).toBe(true)
    expect(p.client.advanced?.boss?.spawnAt).toBe(300)
    expect(p.client.advanced?.spans?.[1]).toBe(206)
    expect(p.client.advanced?.bursts).toBeUndefined()
    expect(p.client.units.find(u=>u.id===0)?.chop).toBeUndefined()
    expect(p.client.units.find(u=>u.id===0)?.windup?.chop).toBeFalsy()
  }
})

test.each([2,3,ARENA_ENGINE])('packed engine %i updates reconstruct moving, spawning and fighting units at both clients',engine=>{
  const sim=initializeRoom(frostSpec,7901,{},engine)
  const peers=([0,1] as const).map(team=>{
    const prior=networkView(viewArena(sim,team),team)
    return {team,prior,client:wire(prior)}
  })
  let original=0,packed=0,effects=0,shots=0,removals=0
  const encoder=new TextEncoder()
  let ticks=0
  while(sim.tick<340){
    ticks++
    stepArena(sim)
    for(const peer of peers){
      const current=networkView(viewArena(sim,peer.team),peer.team)
      const change=delta(peer.prior,current)
      const sent=JSON.stringify(pack(change))
      original+=encoder.encode(JSON.stringify(change)).length
      packed+=encoder.encode(sent).length
      effects+=change.effects.length
      shots+=change.projectiles.length
      removals+=change.remove.length
      const decoded=unpack(JSON.parse(sent))
      peer.client=update(peer.client,decoded)
      // Check every packet, including ticks when an enemy leaves or returns
      // through fog between lower/higher ids. The baseline must be lossless.
      expect(peer.client).toEqual(wire(current))
      peer.prior=current
    }
  }
  expect(Math.min(effects,shots,removals)).toBeGreaterThan(0)
  console.log(ticks*2+' Frostveil team deltas, plain/packed bytes',original,packed)
  expect(packed).toBeLessThan(original*.7)
},25000)

test('packed sparse fields preserve zero, false, clear actions and null goals',()=>{
  const change=delta(createArena(frostSpec,1),createArena(frostSpec,1))
  change.units=[{id:0,x:0,y:0,target:0,goal:null,bot:false,clear:['windup','chop']},
    {id:1,x:0},{id:2,y:0},{id:3,hp:0,items:[],cooldowns:[]}]
  change.projectiles=[{x:0,y:7,from:0,target:-1,damage:1,speed:140,team:0,height:0,slot:0}]
  change.effects=[{x:0,y:7,from:{x:1,y:2},kind:'attack',team:1,radius:3,ttl:4,chop:false}]
  expect(unpack(wire(pack(change)))).toStrictEqual(change)
})

test.each([2,3,ARENA_ENGINE])('engine %i restores the right combat rules and exactly replays a bot takeover after a checkpoint',engine=>{
  const tape:Replay={engine,spec:frostSpec,seed:18043,seats:{0:'vaeli',5:'orrun'},ticks:420,
    history:[[0,33,{0:{move:{x:500,y:500}},5:{cast:1}}],[11,1],[40,33,{5:{move:{x:500,y:500}}}]]}
  let sim=initializeRoom(frostSpec,tape.seed,tape.seats,engine)
  expect(!!sim.advanced).toBe(engine!==2)
  if(sim.hz===20)tape.history.push([40.5,33,{0:{move:{x:378,y:429}}}])
  let mask=0
  while(sim.tick<tape.ticks){
    if(sim.tick===60)sim=wire(sim)
    const row=tape.history.find(r=>r[0]===sim.tick)
    mask=row?.[1]??mask
    applyConnections(sim,mask)
    stepArena(sim,row?.[2])
  }
  vi.useFakeTimers()
  try{
    let client:ArenaState|undefined
    const stop=replayArena(tape,s=>{client=s})
    vi.advanceTimersByTime(1000)
    expect(client?.tick).toBe(20)
    vi.advanceTimersByTime(20100)
    stop()
    expect(wire(client)).toEqual(wire(sim))
    expect(!!client?.advanced?.boss).toBe(engine!==2)
  }finally{vi.useRealTimers()}
  expect(()=>initializeRoom(frostSpec,1,{},999)).toThrow()
  expect(roomVisualSeed('001ABC04ABCD')).toBe(0xbc04abcd)
})

test('network deltas keep earlier snapshots isolated, exclude private state and round display positions only',()=>{
  const sim=createArena(defaultArena(),28)
  const u=sim.units[0]
  u.x=123.45678
  u.route=[{x:999,y:3}]
  u.recent=[{id:31,tick:2}]
  const baseline=networkView(viewArena(sim,0),0)
  const visible=baseline.units[0]
  expect(visible.x).toBe(123.46)
  expect(u.x).toBe(123.45678)
  expect(visible.route).toBeUndefined()
  expect(visible.recent).toBeUndefined()
  expect(baseline.units.find(t=>t.id===5)).toBeUndefined()
  expect(baseline.seed).toBe(0)
  const before=JSON.stringify(baseline)
  u.items.push('armor-1')
  u.cooldowns[0]=4
  sim.kills[0]++
  for(let i=0;i<50;i++)stepArena(sim)
  expect(JSON.stringify(baseline)).toBe(before)
})

test('a receiving client reconstructs each filtered snapshot with less traffic during movement',()=>{
  const s=createArena(defaultArena(),51)
  let prior=structuredClone(viewArena(s,0)),baseline=networkView(prior,0)
  let client=structuredClone(baseline),total=0,original=0
  for(let i=0;i<160;i++){
    stepArena(s)
    const frame=viewArena(s,0)
    const current=networkView(frame,0)
    const packet=JSON.stringify(delta(baseline,current))
    total+=packet.length
    original+=JSON.stringify(delta(prior,frame)).length
    client=update(client,JSON.parse(packet))
    const sorted=(units:typeof frame.units)=>units.slice().sort((a,b)=>a.id-b.id)
    expect(JSON.stringify(sorted(client.units))).toEqual(JSON.stringify(sorted(current.units)))
    expect(client.tick).toEqual(s.tick)
    expect(client.effects).toEqual(current.effects)
    expect(client.projectiles).toEqual(current.projectiles)
    prior=structuredClone(frame)
    baseline=current
  }
  console.log('160 ticks of visible state, before/after bytes',original,total)
  expect(total).toBeLessThan(original*.9)
})
