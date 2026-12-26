import { expect,test } from 'vitest'
import { expandPlatformer } from '../../server/platformer'
import { compatibilitySource } from '../catalog'
import { createWorld,frame,tickWorld,validateWorld,type World,type WorldSpec } from './rules'
import { stageWorld,campaignStages } from './stages'
import { stageMoves } from './stage-playtest'
import { BUY, inventory,offer,SHOP,type ShopId } from './shop'
import { validWorldTape,verifyWorld,WORLD_INPUTS } from './resume'

const base=expandPlatformer({kind:'platformer',title:'Giovanni',heroName:'Giovanni',theme:'garden',
  route:'terraces',heroColor:'orange',pickup:'coin',hazard:'spikes',lives:3,seconds:60,key:'none',goal:'rescue'})
const simple:WorldSpec={...base,shop:true,stages:campaignStages('garden',15)}
const game:WorldSpec={...simple,stages:simple.stages!.map((s,i)=>({...s,
  doubleJump:true,dash:true,weapon:'blaster',powerups:'both',moving:true,enemies:true,...((i+1)%5?{}:{boss:true})}))}
const buy=(id:ShopId)=>BUY+SHOP.findIndex(i=>i.id===id)
const act=(w:World,id:ShopId)=>tickWorld(w,buy(id))
const actor=(w:World,id:string)=>w.objects.find(a=>a.id===id)!
const cp=(tape:string)=>({schema:2 as const,tick:tape.length,tape,config:'shop'})

test('only scrolling games may opt in and old releases retain their exact keys',()=>{
  const {shop,...old}=game
  expect(shop).toBe(true)
  expect(validateWorld(game)).toBeNull()
  expect(validateWorld({...old,shop:false})).toBeTruthy()
  expect(validateWorld({...base,shop})).toBeTruthy()
  expect(validateWorld({...simple,stages:campaignStages('garden',5)})).toBeTruthy()
  expect(compatibilitySource(game)).not.toBe(compatibilitySource(old))
  expect(JSON.parse(compatibilitySource(old))).toHaveLength(4)
  expect(compatibilitySource({...game,title:'Another name'})).toBe(compatibilitySource(game))
  for(const item of SHOP){
    const data=cp(WORLD_INPUTS[buy(item.id)])
    expect(validWorldTape(data,'shop',old)).toBe(false)
    expect(verifyWorld(game,data,'shop')).toBeNull()
  }
  expect(verifyWorld(game,cp('A?'),'shop')).toBeNull()
  expect(verifyWorld(game,{...cp('A'),wallet:100},'shop')).toBeNull()
})

test('a coin funds a purchase once, with no effect on the timer, score, gate quota or physics',()=>{
  const w=createWorld(simple)
  for(const move of stageMoves(simple.stages![0])){
    tickWorld(w,move)
    if(w.variables.wallet===4)break
  }
  expect(w.variables.collected).toBe(4)
  expect(w.score).toBe(40)
  const before=frame(w)
  act(w,'shield')
  expect(w.variables).toMatchObject({wallet:0,collected:4,ward:1,guard:1})
  expect(frame(w)).toEqual({...before,tick:before.tick+1,variables:{...before.variables,wallet:0,ward:1,guard:1}})
  expect(offer('shield',inventory(w.variables)).reason).toBeTruthy()
  act(w,'boots')
  expect(w.status).toBe('error')
  expect(w.variables.wallet).toBe(0)
})

test('a paid shield in a map without pickups blocks one spike and then can be replaced',()=>{
  const w=createWorld(simple),hero=actor(w,'hero')
  w.variables.wallet=8
  act(w,'shield')
  const spike=w.objects.find(o=>o.id.startsWith('thorn'))!
  Object.assign(hero,{x:spike.x,y:spike.y,vy:0})
  tickWorld(w,0)
  expect(w.variables).toMatchObject({guard:0,ward:0,lives:3,wallet:4})
  act(w,'shield')
  expect(w.variables).toMatchObject({guard:1,ward:1,wallet:0})
})

test.each([simple,game])('wing boots add precisely one jump in midair and recharge on landing %#',config=>{
  const w=createWorld(config),h=actor(w,'hero')
  const baseJumps=config.stages![0].doubleJump?1:0
  w.variables.wallet=20
  act(w,'boots')
  expect(w.variables.air).toBe(baseJumps+1)
  tickWorld(w,16)
  for(let i=0;i<=baseJumps;i++){
    tickWorld(w,0)
    tickWorld(w,16)
    expect(h.vy).toBe(-13)
  }
  tickWorld(w,0)
  tickWorld(w,16)
  expect(h.vy).toBe(-11)
  for(let i=0;i<48;i++)tickWorld(w,0)
  expect(w.variables.air).toBe(baseJumps+1)
  act(w,'boots')
  expect(w.status).toBe('error')
  expect(w.variables.wallet).toBe(10)
})

test('magnet levels cost 6 and 12, expand the radius and do not double credit coins',()=>{
  const scene=stageWorld(simple,0),hero=scene.objects.find(o=>o.id==='hero')!
  for(const [i,distance] of [75,110,145].entries())
    Object.assign(scene.objects.find(o=>o.id==='prize'+(i+1))!,{x:hero.x+distance,y:hero.y})
  const w=createWorld(scene)
  w.variables.wallet=44
  act(w,'magnet')
  tickWorld(w,0)
  expect(w.variables).toMatchObject({wallet:39,pull:1,collected:1})
  act(w,'magnet')
  tickWorld(w,0)
  tickWorld(w,0)
  expect(w.variables).toMatchObject({wallet:28,pull:2,collected:2})
  expect(frame(w).stageTick).toBe(3)
  expect(w.tick).toBe(5)
  act(w,'magnet')
  expect(w.status).toBe('error')
  expect(w.variables.wallet).toBe(28)
})

test('extra life cap and the 99 life limit survive attempted overspending',()=>{
  const w=createWorld(simple)
  w.variables.wallet=99
  for(let i=0;i<4;i++)act(w,'life')
  expect(w.status).toBe('error')
  expect(w.variables).toMatchObject({wallet:75,lives:6,hearts:3})
  const full=createWorld(simple)
  Object.assign(full.variables,{wallet:8,lives:99})
  act(full,'life')
  expect(full.status).toBe('error')
  expect(full.variables.wallet).toBe(8)
})

test('a purchase at a gate, a mid-stage purchase and a server verified boundary replay exactly',()=>{
  const w=createWorld(simple)
  let tape=''
  function step(mask:number){tickWorld(w,mask);tape+=WORLD_INPUTS[mask]}
  for(let i=0;i<3;i++){
    for(const m of stageMoves(simple.stages![i])){
      step(m)
      if(w.stage!==i+1)break
    }
    expect(w.stage).toBe(i+2)
    if(i===0){
      step(buy('life'))
      step(buy('shield'))
    }
    if(i===1){
      expect(w.variables).toMatchObject({guard:1,lives:4,ward:1})
      step(buy('boots'))
    }
  }
  const checkpoint=cp(tape)
  const {boundary}=verifyWorld(simple,checkpoint,'shop')!
  expect(boundary?.bag).toMatchObject({wallet:w.variables.wallet,boots:1,hearts:1,lives:4,guard:1})
  step(buy('magnet'))
  for(const move of stageMoves(simple.stages![3]).slice(0,180))step(move)
  step(buy('magnet'))
  const cached=verifyWorld(simple,cp(tape),'shop',{checkpoint,boundary})!
  expect(cached.replayedTicks).toBe(182)
  expect(cached.result).toEqual(verifyWorld(simple,cp(tape),'shop')?.result)
  expect(verifyWorld(simple,cp(tape+WORLD_INPUTS[buy('magnet')]),'shop',{checkpoint,boundary})).toBeNull()
  const replay=createWorld(simple)
  for(const code of tape)tickWorld(replay,WORLD_INPUTS.indexOf(code))
  expect(frame(replay)).toEqual(frame(w))
  expect(inventory(createWorld(simple).variables)).toEqual({wallet:0,guard:0,hearts:0,boots:0,pull:0,lives:3,ward:0})
})

test('shop and full combat kit fit the work limit even at the 90-second deadline',()=>{
  const w=createWorld(stageWorld({...game,stages:game.stages!.map(s=>({...s,seconds:90}))},14))
  for(let i=0;i<2700;i++)tickWorld(w,8)
  expect(w.status).toBe('lost')
  expect(w.tick).toBe(2700)
})
