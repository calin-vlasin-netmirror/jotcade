import { expect, test } from 'vitest'
import { expandPlatformer } from '../../server/platformer'
import { createWorld, frame, tickWorld, validateWorld, type World, type WorldSpec } from '../game2d/rules'
import { campaignStages, stageWorld, validStages } from '../game2d/stages'
import { stageMoves } from '../game2d/stage-playtest'
import { decodeWorldInput, encodeWorldInput, verifyWorld } from '../game2d/resume'
import { ACCEPT, CLAIM, acceptCommand } from '../game2d/quests'
import { BUY } from '../game2d/shop'
import { defaultScene3D } from './spec'
import { pack3DInput } from './physics'

const base=expandPlatformer({kind:'platformer',title:'Giovanni in Rescue',heroName:'Giovanni',theme:'garden',
  route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',key:'none',goal:'rescue',seconds:60,lives:3})
const spec:WorldSpec={...base,scene3d:defaultScene3D,stages:campaignStages('garden',1,true)}
const story:WorldSpec={...spec,quests:true,npcChat:true,shop:true,stages:campaignStages('garden',15).map((s,i)=>({
  ...s,enemies:true,moving:true,...((i+1)%5===0?{boss:true}:{}),
  powerups:'both',weapon:s.world===2?'boomerang':'blaster',doubleJump:true,dash:true,
}))}
const actor=(w:World,id:string)=>w.groups.get(id)!.actors[0]
const tick=(w:World,input:number)=>tickWorld(w,pack3DInput(input))
const checkpoint=(tape:string)=>({schema:2 as const,config:'3D',tick:tape.length,tape})

test('a single 3D course is valid only with a closed scene descriptor and scrolling layout',()=>{
  expect(validateWorld(spec)).toBeNull()
  expect(validStages(spec.stages)).toBe(true)
  const flat={...base,stages:spec.stages}
  expect(validateWorld(flat)).toBeNull()
  expect(frame(createWorld(flat)).objects.every(o=>o.z===undefined)).toBe(true)
  expect(validateWorld({...base,scene3d:defaultScene3D})).toBeTruthy()
  expect(validateWorld({...spec,stages:campaignStages('garden',5)})).toBeTruthy()
  for(const invalid of [{route:'maze'},{seed:0},{script:'unsafe'},{camera:2},{heroColor:'red'}])
    expect(validateWorld({...spec,scene3d:{...defaultScene3D,...invalid}})).toBeTruthy()
  const w=createWorld(spec)
  expect(frame(w).objects.every(o=>Number.isInteger(o.z) && Number.isInteger(o.vz) && o.d!>0)).toBe(true)
  expect(actor(w,'hero').z).toBe(0)
  expect(actor(w,'path3').z).not.toBe(0)
  expect(createWorld(stageWorld(spec,0)).objects.map(o=>o.z)).toEqual(w.objects.map(o=>o.z))
})

test('walking sideways leaves the deck, falling returns to the actual checkpoint depth and jumping is separate',()=>{
  const w=createWorld(spec), hero=actor(w,'hero')
  tick(w,8)
  expect(hero).toMatchObject({z:5,vz:5,a:1})
  tick(w,4)
  expect(hero.z).toBe(0)
  tick(w,16)
  expect(hero.vy).toBeLessThan(0)
  tick(w,2|8)
  expect(hero).toMatchObject({x:96,z:5})
  const stage=spec.stages![0],play=createWorld(spec)
  for(const input of stageMoves(stage,defaultScene3D)){
    tickWorld(play,input)
    if(play.variables.checkpoint===1)break
  }
  expect(play.variables.checkpoint).toBe(1)
  const flag=actor(play,'flag1'),collected=play.variables.collected
  for(let i=0;i<100 && play.variables.lives===3;i++)tick(play,8)
  expect(play.variables).toMatchObject({lives:2,checkpoint:1,collected})
  expect(actor(play,'hero')).toMatchObject({z:flag.z,vz:0})
})

test('pickups, patrol hits, weapons and magnet range account for separation in depth',()=>{
  const w=createWorld(story),h=actor(w,'hero'),coin=actor(w,'prize1'),ward=actor(w,'ward')
  Object.assign(h,{x:coin.x,y:coin.y,z:coin.z!+210,vy:0})
  w.variables.magnet=240
  tick(w,0)
  expect(coin.alive).toBe(true)
  expect(ward.alive).toBe(true)
  w.variables.magnet=0
  h.z=coin.z
  tick(w,0)
  expect(coin.alive).toBe(false)
  expect(ward.alive).toBe(false)
  expect(w.variables).toMatchObject({collected:1,wallet:1})
  const fight=createWorld(story),hero=actor(fight,'hero'),foe=fight.objects.find(o=>o.id.startsWith('foe'))!
  Object.assign(hero,{x:foe.x-18,y:foe.y,z:foe.z!+80,vy:0})
  tick(fight,64)
  expect(foe.alive).toBe(true)
  expect(actor(fight,'shot').z).toBe(hero.z)
  expect(fight.variables.lives).toBe(3)
  const hit=createWorld(story),mob=hit.objects.find(o=>o.id.startsWith('foe'))!
  Object.assign(actor(hit,'hero'),{x:mob.x-18,y:mob.y,z:mob.z,vy:0})
  tick(hit,64)
  expect(mob.alive).toBe(false)
  expect(hit.variables.patrols).toBe(1)
})

test('packed controls never become purchases and replay the same air jump, dash, firing and lateral motion',()=>{
  for(let raw=0;raw<128;raw++){
    const mask=pack3DInput(raw),symbol=encodeWorldInput(mask)
    expect(mask).toBeLessThan(BUY)
    expect(symbol).toHaveLength(1)
    expect(decodeWorldInput(symbol,0)).toBe(mask)
  }
  const w=createWorld(story),copy=createWorld(story)
  let tape=''
  for(const control of [0,2|16,2|8,2|8|64,0,4|32,4|16,0,0,0]){
    const mask=pack3DInput(control)
    tickWorld(w,mask)
    tape+=encodeWorldInput(mask)
  }
  expect(w.variables).toMatchObject({air:0,firing:8,dashWait:26})
  expect(actor(w,'hero').z).toBeLessThan(0)
  for(let i=0;i<tape.length;i++)tickWorld(copy,decodeWorldInput(tape,i))
  expect(frame(copy)).toEqual(frame(w))
  expect(verifyWorld(story,checkpoint(tape),'3D')?.result).toMatchObject({tick:w.tick,score:w.score,status:'running'})
})

test.each(['straight','winding','zigzag'] as const)('a full %s course and its mirror are winnable by controller alone',route=>{
  const scene3d={...defaultScene3D,route}
  for(const mirror of [false,true]){
    const game={...spec,scene3d,stages:spec.stages!.map(s=>({...s,platforms:s.platforms.map(([x,y])=>
      [mirror?s.mapWidth!-x:x,y] as [number,number])}))}
    const w=createWorld(game)
    let tape=''
    for(const input of stageMoves(game.stages[0],scene3d)){
      tickWorld(w,input)
      tape+=encodeWorldInput(input)
      if(w.status!=='running')break
    }
    expect(w.status).toBe('won')
    expect(w.variables).toMatchObject({lives:3,checkpoint:2,collected:16})
    expect(verifyWorld(game,checkpoint(tape),'3D')?.result).toMatchObject({score:260,status:'won'})
  }
})

test('all 15 stages, three bosses, quests, purchases, verified gate replay and final victory share one tape',()=>{
  const w=createWorld(story)
  let tape='',saved=''
  const step=(input:number)=>{tickWorld(w,input);tape+=encodeWorldInput(input)}
  const first=stageWorld(story,0)
  step(acceptCommand(first,1,[{kind:'coins',goal:1},{kind:'coins',goal:3}])!)
  let bought=false
  for(const [i,s] of story.stages!.entries()){
    expect(w.stage).toBe(i+1)
    if(i)step(ACCEPT)
    for(const input of stageMoves(s,story.scene3d)){
      step(input)
      if(w.stage!==i+1 || w.status!=='running')break
      if(!bought && w.variables.wallet>=8){step(BUY+1);bought=true}
      if(w.variables.quest===1 && w.variables.questDone)step(CLAIM)
      if(i===14 && w.variables.bossHp===3 && !saved)saved=tape
    }
    expect(w.variables.lives,'stage '+(i+1)).toBe(4)
  }
  expect(w.status).toBe('won')
  expect(w.tick).toBe(tape.length)
  expect(w.variables.journal).toBe(32767)
  expect(w.score).toBe(6115+15*75+50)
  const halfway=verifyWorld(story,checkpoint(saved),'3D')!
  expect(halfway.result).toMatchObject({stage:15,status:'running'})
  const resumed=verifyWorld(story,checkpoint(tape),'3D',{checkpoint:checkpoint(saved),boundary:halfway.boundary})!
  expect(resumed.result).toMatchObject({status:'won',stage:15,score:w.score})
  expect(resumed.replayedTicks).toBeLessThan(1200)
  expect(verifyWorld(story,checkpoint(tape+'A'),'3D')).toBeNull()
})
