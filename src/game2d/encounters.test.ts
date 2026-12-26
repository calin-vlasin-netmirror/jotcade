import { expect, test } from 'vitest'
import { expandPlatformer } from '../../server/platformer'
import { compatibilitySource } from '../catalog'
import { createWorld, frame, tickWorld, validateWorld, type WorldSpec } from './rules'
import { bossInfo, campaignStages, stageLayout, stageWorld, validStages } from './stages'
import { stageMoves } from './stage-playtest'
import { verifyWorld, WORLD_INPUTS } from './resume'
import { worldCues } from './world-audio'

const base:WorldSpec={...expandPlatformer({kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',
  theme:'garden',route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',
  lives:3,seconds:60,key:'none',goal:'rescue'}),style:'smooth',audio:'both',stages:campaignStages('garden',15)}
const stages=base.stages!.map((s,i)=>({...s,enemies:true as const,moving:true as const,...((i+1)%5?{}:{boss:true as const})}))
const game:WorldSpec={...base,stages}
const start=(i=14)=>createWorld(stageWorld(game,i))
const named=(w:ReturnType<typeof start>,name:string)=>w.objects.find(o=>o.id===name)!
const player=(w:ReturnType<typeof start>)=>named(w,'hero')

test('a full playthrough clears every patrol and boss, retaining exact progress during the last battle',()=>{
  const w=createWorld(game)
  let tape='',hits=0,saved=0
  const checkpoint=(tick:number)=>({schema:2 as const,config:'game',tick,tape:tape.slice(0,tick)})
  for(const [i,stage] of stages.entries()){
    expect(w.stage).toBe(i+1)
    const region=stage.world!
    expect(w.objects.filter(o=>o.id.startsWith('foe'))).toHaveLength(region+1)
    expect(w.objects.filter(o=>o.id.startsWith('lift'))).toHaveLength(region+1)
    const guardian=named(w,'boss')
    expect(!!guardian).toBe((i+1)%5===0)
    if(guardian)expect(w.variables.bossHp).toBe(bossInfo(region).hp)
    for(const m of stageMoves(stage)){
      const before=w.variables.bossHp
      tickWorld(w,m)
      tape+=WORLD_INPUTS[m]
      if(w.variables.bossHp<before){
        expect(before-w.variables.bossHp).toBe(1)
        hits++
        if(i===14 && w.variables.bossHp===3)saved=w.tick
      }
      if(w.stage!==i+1 || w.status!=='running')break
    }
    expect(w.variables.lives).toBe(3)
    if(guardian)expect(guardian.alive).toBe(false)
  }
  expect(hits).toBe(12)
  expect(w.status).toBe('won')
  expect(w.score).toBe(4390+45*25+12*50)
  const mid=verifyWorld(game,checkpoint(saved),'game')!
  expect(mid.result).toMatchObject({stage:15,status:'running'})
  const victory=verifyWorld(game,checkpoint(w.tick),'game',{checkpoint:checkpoint(saved),boundary:mid.boundary})!
  expect(victory.result).toMatchObject({score:w.score,status:'won',stage:15})
  expect(victory.replayedTicks).toBeLessThan(1100)
})

test('a horizontal shuttle carries a stationary rider both ways and releases on jump',()=>{
  const w=start(),h=player(w),lift=w.objects.find(o=>o.id.startsWith('lift'))!
  Object.assign(h,{x:lift.x,y:lift.y-30,vy:1})
  const xs=new Set<number>()
  let drift=0
  for(let i=0;i<100;i++){
    tickWorld(w,0)
    xs.add(lift.x)
    drift+=Math.abs(h.x-lift.x)
  }
  expect(xs.size).toBeGreaterThan(10)
  expect(drift).toBe(0)
  tickWorld(w,16)
  const takeoff=h.x
  for(let i=0;i<5;i++)tickWorld(w,0)
  expect(h.x).toBe(takeoff)
  expect(h.y).toBeLessThan(lift.y-30)
})

test('a side collision costs one life and returns to the flag, a stomp removes the patrol',()=>{
  const w=start(),h=player(w),enemy=w.objects.find(o=>o.id.startsWith('foe'))!
  const home=enemy.x
  for(let i=0;i<10;i++)tickWorld(w,0)
  expect(enemy.x).not.toBe(home)
  w.variables.checkpoint=1
  Object.assign(h,{x:enemy.x,y:enemy.y-8,vy:1})
  tickWorld(w,0)
  expect(w.variables.lives).toBe(2)
  expect(h.x).toBe(stages[14].platforms[stageLayout(stages[14]).checkpoints[0]][0])
  expect(enemy.alive).toBe(true)
  Object.assign(h,{x:enemy.x,y:enemy.y-34,vy:6})
  const before=frame(w)
  tickWorld(w,0)
  expect(enemy.alive).toBe(false)
  expect(w.variables.lives).toBe(2)
  expect(worldCues(game)(before,frame(w))).toContain('stomp')
})

test.each([4,9,14])('boss on stage index %i locks the exit, telegraphs a wave, damages and allows recovery',i=>{
  const w=start(i),h=player(w),goal=named(w,'goal'),boss=named(w,'boss'),wave=named(w,'wave')
  const max=w.variables.bossHp
  w.variables.collected=stages[i].required
  Object.assign(h,{x:goal.x,y:goal.y+8,vy:1})
  tickWorld(w,0)
  expect(w.status).toBe('running')
  expect(w.variables.battle).toBe(1)
  let warned=false,launched=false
  for(let tick=0;tick<160 && w.variables.lives===3;tick++){
    tickWorld(w,0)
    if(w.variables.warning)warned=true
    if(wave.vx)launched=true
  }
  expect(warned && launched).toBe(true)
  expect(w.variables.lives).toBe(2)
  expect(w.variables.shield).toBe(45)
  expect(h.x).toBe(w.variables.arena)
  expect(w.variables.bossHp).toBe(max)
  Object.assign(h,{x:boss.x,y:boss.y-53,vy:6})
  const before=frame(w)
  tickWorld(w,0)
  expect(w.variables.bossHp).toBe(max-1)
  expect(worldCues(game)(before,frame(w))).toContain('bossHit')
  Object.assign(h,{x:boss.x,y:boss.y})
  tickWorld(w,0)
  expect(w.variables.lives).toBe(2)
  expect(w.variables.bossHp).toBe(max-1)
  // Wait out the shield on the safe side of the arena, away from any
  // further bounce contacts, before the next deliberate side collision.
  Object.assign(h,{x:w.variables.arena,y:boss.y+10,vy:1})
  for(let t=0;t<46;t++)tickWorld(w,0)
  Object.assign(h,{x:boss.x,y:boss.y,vy:1})
  tickWorld(w,0)
  expect(w.variables.lives).toBe(1)
  expect(w.variables.bossHp).toBe(max-1)
})

test('each optional mechanic can run independently in a scrolling stage',()=>{
  for(const key of ['moving','enemies','boss'] as const){
    const solo={...base,stages:base.stages!.map((s,i)=>i===14?{...s,[key]:true}:s)}
    const w=createWorld(stageWorld(solo,14))
    expect(w.objects.some(o=>o.id.startsWith('lift'))).toBe(key==='moving')
    expect(w.objects.some(o=>o.id.startsWith('foe'))).toBe(key==='enemies')
    expect(!!named(w,'boss')).toBe(key==='boss')
    for(const mask of stageMoves(solo.stages[14]))tickWorld(w,mask)
    expect(w.status).toBe('won')
  }
})

test('legacy saves are unchanged, new gameplay gets a separate slot and bad flags are rejected',()=>{
  expect(compatibilitySource(base)).not.toBe(compatibilitySource(game))
  for(const key of ['moving','enemies','boss'] as const){
    const altered=structuredClone(game)
    delete altered.stages![14][key]
    expect(compatibilitySource(altered)).not.toBe(compatibilitySource(game))
  }
  for(const change of [{enemies:1},{moving:false},{boss:true},{boss:'nova'},{enemies:{code:'x'}}]){
    expect(validStages([{...stages[0],...change},...stages.slice(1)])).toBe(false)
  }
  expect(validStages(campaignStages('garden',5).map(s=>({...s,moving:true})))).toBe(false)
  expect(validateWorld({...base,rules:['hero => encounter',...base.rules]})).toBeTruthy()
  for(const s of stages)for(const id of stageLayout(s).checkpoints){
    expect(stageLayout(s).ledges[id]).toMatchObject({id:'path'+id,foe:false})
  }
})

test('mirrored arenas play in reverse, and all 90-second idle levels time out within the work budget',()=>{
  for(const [i,s] of stages.entries()){
    const mirrored:WorldSpec={...game,stages:stages.map(item=>({...item,seconds:90,
      platforms:item.platforms.map(([x,y])=>[item.mapWidth!-x,y] as [number,number])}))}
    const scene=stageWorld(mirrored,i),idle=createWorld(scene)
    for(let t=0;t<2700;t++)tickWorld(idle,0)
    expect(idle.status).toBe('lost')
    expect(idle.tick).toBe(2700)
    if(!s.boss)continue
    const active=createWorld(scene)
    for(const m of stageMoves(mirrored.stages![i]))tickWorld(active,m)
    expect(active.status).toBe('won')
    expect(active.variables.lives).toBe(3)
  }
})
