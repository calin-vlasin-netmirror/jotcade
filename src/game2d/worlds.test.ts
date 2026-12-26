import { expect, test } from 'vitest'
import { expandPlatformer } from '../../server/platformer'
import { campaignStages, stageWorld, validStages, worldName } from './stages'
import { createWorld, frame, restoreStage, tickWorld, validateWorld, type WorldSpec } from './rules'
import { stageMoves } from './stage-playtest'

const game:WorldSpec={...expandPlatformer({kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',
  theme:'garden',route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',
  lives:3,seconds:60,key:'none',goal:'rescue'}),style:'smooth',audio:'both',stages:campaignStages('garden',15)}

test('three distinct worlds, increasing challenge and all fifteen gates reachable in a continuous run',()=>{
  const stages=game.stages!
  expect(validateWorld(game)).toBeNull()
  expect(new Set(stages.map(s=>JSON.stringify(s.platforms))).size).toBe(15)
  expect(new Set(stages.map(s=>s.name)).size).toBe(15)
  expect(new Set(stages.map(s=>worldName(s.world!))).size).toBe(3)
  const w=createWorld(game)
  let points=0
  for(const [i,stage] of stages.entries()){
    expect(stage.world).toBe(1+Math.floor(i/5))
    expect(stage.mapWidth).toBeGreaterThan(2400)
    expect(stage.mapHeight).toBeGreaterThan(800)
    if(i){
      expect(stage.width).toBeLessThan(stages[i-1].width)
      expect(stage.required).toBeGreaterThan(stages[i-1].required)
      expect(stage.seconds).toBeLessThan(stages[i-1].seconds)
    }
    expect(frame(w)).toMatchObject({stage:i+1,stageCount:15,stageTick:0,score:points,variables:{checkpoint:0,lives:3}})
    const resumed=restoreStage(game,i,points,3,w.tick,w.heldAtGate??0)
    expect(w.objects.filter(o=>o.id.startsWith('flag'))).toHaveLength(2)
    const touched=new Set<number>()
    for(const mask of stageMoves(stage)){
      tickWorld(w,mask)
      tickWorld(resumed,mask)
      touched.add(w.variables.checkpoint)
      if(w.stage!==i+1 || w.status!=='running')break
    }
    expect(touched).toEqual(new Set([0,1,2]))
    points+=100+10*(stage.platforms.length-2)
    expect(frame(resumed)).toEqual(frame(w))
    expect(w.score,'Stage '+(i+1)).toBe(points)
    expect(w.variables.lives).toBe(3)
  }
  expect(w.tick).toBeGreaterThan(10000)
  expect(w.status).toBe('won')
})

test('falling after a flag costs exactly one life, retains coins and never resets the clock',()=>{
  const stage=game.stages![0]
  const w=createWorld(stageWorld(game,0))
  for(const move of stageMoves(stage).slice(0,5+38*6))tickWorld(w,move)
  expect(w.variables.checkpoint).toBe(1)
  let before=frame(w)
  for(let i=0;i<120 && w.variables.lives===3;i++){
    before=frame(w)
    tickWorld(w,2)
  }
  const actor=w.objects.find(o=>o.id==='hero')!
  expect(w.variables).toMatchObject({...before.variables,lives:2})
  expect(w.score).toBe(before.score)
  expect(w.tick).toBeGreaterThan(before.tick)
  expect([actor.x,actor.y+30]).toEqual(stage.platforms[6])
})

test('all compact layouts are validated before the campaign starts, including deferred scenes',()=>{
  for(let n=6;n<=15;n++)expect(validStages(campaignStages('garden',n))).toBe(true)
  for(const change of [{world:2},{world:4},{mapWidth:4201},{mapHeight:1101},{seconds:91},{seconds:20},{url:'bad'}]){
    const stages=game.stages!.map((s,i)=>i<14?s:{...s,...change})
    expect(()=>createWorld({...game,stages})).toThrow()
  }
  expect(()=>restoreStage(game,15,0,3,10,0)).toThrow()
  expect(()=>restoreStage(game,0,0,4,10,0)).toThrow()
  for(const [i,stage] of game.stages!.entries()){
    const world=createWorld(stageWorld(game,i))
    for(let t=0;t<stage.seconds*30;t++)tickWorld(world,0)
    expect(world.status).toBe('lost')
    expect(world.tick).toBe(stage.seconds*30)
  }
})

test('spatial queries preserve ordered contacts, destruction, randomness and position-changing commands',()=>{
  const body=(id:string,start=false)=>({id,shape:'ship' as const,color:'#AABBCC',x:100,y:170,vx:0,vy:0,start,w:35,h:69})
  for(const hit of ['add score rand%11; destroy other','add score 1; add other.x 40; add y 9','add score rand%19; destroy']){
    const spec:WorldSpec={...game,stages:undefined,objects:[body('pilot',true),body('shot'),body('orb')],
      rules:['pilot if tick<=30 => spawn shot tick*7-35,tick*3,1,0; spawn orb tick*11-45,tick*4,0,0',
        'shot touch orb => '+hit,'pilot if action => win']}
    delete spec.stages
    const accelerated=createWorld(spec),reference=createWorld(spec)
    for(const rule of reference.rules)rule.spatial=false
    for(let i=0;i<52;i++){tickWorld(accelerated,0);tickWorld(reference,0)}
    expect(frame(accelerated)).toEqual(frame(reference))
    expect(accelerated.score).toBeGreaterThan(0)
    expect(accelerated.random).toBe(reference.random)
  }
})
