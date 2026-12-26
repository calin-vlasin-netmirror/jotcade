import { expect, test } from 'vitest'
import { expandPlatformer } from '../../server/platformer'
import { compatibilitySource } from '../catalog'
import { createWorld, frame, tickWorld, validateWorld, type World, type WorldSpec } from './rules'
import { campaignStages, stageWorld, validStages, type StageSpec } from './stages'
import { verifyWorld, WORLD_INPUTS } from './resume'
import { stageMoves } from './stage-playtest'
import { worldCues } from './world-audio'

const classic=expandPlatformer({kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',
  theme:'garden',route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',
  lives:3,seconds:60,key:'none',goal:'rescue'})
const kit={powerups:'both',weapon:'blaster',doubleJump:true,dash:true} as const
const stages:StageSpec[]=campaignStages('garden',15).map((s,i)=>({...s,...kit,
  enemies:true,moving:true,...((i+1)%5?{}:{boss:true as const})}))
const game:WorldSpec={...classic,stages}
const scene=(extra:Partial<StageSpec>={},i=14)=>stageWorld({...game,
  stages:stages.map(s=>({...s,...extra}))},i)
const get=(world:World,id:string)=>world.objects.find(o=>o.id===id)!
const advance=(world:World,n:number,move=0)=>{for(let i=0;i<n;i++)tickWorld(world,move)}
const cues=worldCues(game)

test('jump again on a fresh press, only once until landing, without changing the first jump',()=>{
  const w=createWorld(game),hero=get(w,'hero')
  advance(w,4,16)
  expect(hero.vy).toBe(-11)
  expect(w.variables.air).toBe(1)
  tickWorld(w,0)
  const before=frame(w)
  tickWorld(w,4)
  expect(w.variables.air).toBe(0)
  expect(hero.vy).toBe(-13)
  expect(cues(before,frame(w))).toContain('leap')
  tickWorld(w,0)
  tickWorld(w,16)
  expect(hero.vy).toBe(-11)
  advance(w,40)
  expect(w.variables.air).toBe(1)
  expect(w.variables.lives).toBe(3)
})

test('dash travels exactly five steps, holds direction, recharges and cannot be held to repeat',()=>{
  const w=createWorld(game),h=get(w,'hero'),x=h.x
  tickWorld(w,16)
  const before=frame(w)
  tickWorld(w,34)
  expect(cues(before,frame(w))).toContain('dash')
  advance(w,4,1)
  expect(h.x).toBe(x+80)
  tickWorld(w,33)
  expect(w.variables.burst).toBe(0)
  advance(w,25,32)
  expect(w.variables.dashWait).toBe(0)
  expect(w.variables.burst).toBe(0)
  tickWorld(w,0)
  tickWorld(w,33)
  expect(w.variables.facing).toBe(-1)
  expect(w.variables.burst).toBe(5)
})

test('pickup shield absorbs one collision with a spike and cannot be farmed',()=>{
  const w=createWorld(scene()),hero=get(w,'hero'),ward=get(w,'ward')
  Object.assign(hero,{x:ward.x,y:ward.y,vy:0})
  const before=frame(w)
  tickWorld(w,0)
  expect(w.variables.ward).toBe(1)
  expect(cues(before,frame(w))).toContain('power')
  expect(ward.alive).toBe(false)
  const spike=w.objects.find(o=>o.id.startsWith('thorn'))!
  const touch=()=>{Object.assign(hero,{x:spike.x,y:spike.y,vy:0});tickWorld(w,0)}
  const charged=frame(w)
  touch()
  expect(cues(charged,frame(w))).toContain('block')
  expect(w.variables).toMatchObject({lives:3,ward:0,shield:36})
  touch()
  expect(w.variables.lives).toBe(3)
  Object.assign(hero,{x:stages[14].platforms[0][0],y:stages[14].platforms[0][1]-30,vy:1})
  advance(w,36)
  touch()
  expect(w.variables.lives).toBe(2)
})

test('shield protects against patrolling enemies and bosses without defeating them',()=>{
  for(const kind of ['foe','boss']){
    const w=createWorld(scene()),hero=get(w,'hero')
    const target=w.objects.find(o=>o.id.startsWith(kind))!
    w.variables.ward=1
    Object.assign(hero,{x:target.x,y:target.y,vy:0})
    tickWorld(w,0)
    expect(target.alive).toBe(true)
    expect(w.variables).toMatchObject({ward:0,lives:3,bossHp:5})
  }
})

test('magnet pulls nearby coins once, expires at eight seconds and never collects distant coins',()=>{
  const config=scene(),start=config.objects.find(o=>o.id==='hero')!
  Object.assign(config.objects.find(o=>o.id==='prize1')!,{x:start.x+100,y:start.y})
  const w=createWorld(config),h=get(w,'hero'),magnet=get(w,'magnet')
  Object.assign(magnet,{x:h.x,y:h.y})
  const coin=get(w,'prize1')
  tickWorld(w,0)
  expect(w.variables).toMatchObject({magnet:240,collected:1})
  expect(w.score).toBe(10)
  expect(coin.alive).toBe(false)
  advance(w,239)
  expect(w.variables.magnet).toBe(1)
  const other=get(w,'prize2')
  Object.assign(h,{x:other.x-100,y:other.y})
  tickWorld(w,0)
  expect(w.variables).toMatchObject({magnet:0,collected:1})
  expect(w.score).toBe(10)
})

test.each(['blaster','boomerang'] as const)('%s collects coins and defeats a patrol at range',weapon=>{
  const config=scene({weapon}),start=config.objects.find(o=>o.id==='hero')!
  Object.assign(config.objects.find(o=>o.id==='prize1')!,{x:start.x+70,y:start.y})
  const w=createWorld(config),h=get(w,'hero')
  const foe=w.objects.find(o=>o.id.startsWith('foe'))!
  const before=frame(w)
  tickWorld(w,8)
  expect(cues(before,frame(w))).toContain('fire')
  expect(w.variables.firing).toBe(weapon==='blaster'?14:24)
  const shots=w.objects.filter(o=>o.id==='shot'||o.id==='boomerang')
  expect(shots).toHaveLength(1)
  advance(w,9)
  expect(w.variables.collected).toBe(1)
  advance(w,42)
  expect(shots[0].x).toBe(-200)
  Object.assign(h,{x:foe.x-95,y:foe.y,vy:-3})
  advance(w,8,8)
  expect(foe.alive).toBe(false)
  expect(w.score).toBeGreaterThanOrEqual(35)
})

test.each(['blaster','boomerang'] as const)('%s can beat the boss but a single shot only counts once',weapon=>{
  const w=createWorld(scene({weapon})),h=get(w,'hero'),boss=get(w,'boss')
  Object.assign(h,{x:boss.x-150,y:boss.y+10,vy:1})
  const x=h.x
  tickWorld(w,8)
  advance(w,40)
  expect(w.variables.bossHp).toBe(4)
  expect(h.x).toBe(x)
  advance(w,250,8)
  expect(w.variables.bossHp).toBe(0)
  expect(boss.alive).toBe(false)
  expect(w.status).toBe('running')
})

test('a real input tape restores cooldown, midair jump, pickup and returning projectile exactly',()=>{
  const spec={...game,stages:stages.map(s=>({...s,weapon:'boomerang' as const}))}
  const w=createWorld(spec),replayed=createWorld(spec)
  let tape=''
  for(const m of [...stageMoves(stages[0]).slice(0,43),18,10,2,34,2,18]){
    tickWorld(w,m)
    tape+=WORLD_INPUTS[m]
  }
  expect(w.variables).toMatchObject({air:0,ward:1,burst:3,leap:9})
  expect(get(w,'boomerang').x).toBeGreaterThan(0)
  for(const symbol of tape)tickWorld(replayed,WORLD_INPUTS.indexOf(symbol))
  expect(frame(replayed)).toEqual(frame(w))
  advance(w,45)
  advance(replayed,45)
  expect(frame(replayed)).toEqual(frame(w))
})

test('all stages run together with the new kit, the server verifies victory and each stage resets its pickups',()=>{
  const w=createWorld(game)
  let tape=''
  for(const [i,stage] of stages.entries()){
    expect(w.stage).toBe(i+1)
    expect(w.variables).toMatchObject({magnet:0,ward:0,air:1,dashWait:0,firing:0})
    for(const move of stageMoves(stage)){
      tickWorld(w,move)
      tape+=WORLD_INPUTS[move]
      if(w.stage!==i+1 || w.status!=='running')break
    }
  }
  expect(w.status).toBe('won')
  expect(verifyWorld(game,{schema:2,tick:tape.length,tape,config:'test'},'test')?.result)
    .toMatchObject({score:w.score,status:'won',stage:15})
})

test('all allowed combinations are bounded and invalid ones cannot alter an older save',()=>{
  expect(validateWorld(game)).toBeNull()
  for(const key of Object.keys(kit) as (keyof typeof kit)[]){
    const altered=structuredClone(game)
    delete altered.stages![4][key]
    expect(compatibilitySource(altered)).not.toEqual(compatibilitySource(game))
  }
  for(const invalid of [{powerups:true},{powerups:'script'},{weapon:'pistol'},{weapon:['blaster']},{doubleJump:2},{dash:false}]){
    expect(validStages([...stages.slice(0,14),{...stages[14],...invalid}])).toBe(false)
  }
  expect(validStages(campaignStages('garden',5).map(s=>({...s,...kit})))).toBe(false)
  const idle=createWorld(scene({seconds:90}))
  advance(idle,2700,8)
  expect(idle.tick).toBe(2700)
  expect(idle.status).toBe('lost')
})
