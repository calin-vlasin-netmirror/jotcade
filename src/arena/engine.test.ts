import {describe, expect, it} from 'vitest'
import {
  HZ, arenaHeroes, arenaItems, arenaMap, bases, canSee, createArena, defaultArena, heroes,
  itemPrice, items, stepArena, validArena, validArenaInput, validHero, validItem, viewArena,
  type ArenaSpec,
} from './index'
import {gainXP,buyItem,useItem,spawnWave,sellItem} from './units'
import {walk,sq} from './world'
import {cast,attack} from './combat'
import {minion} from './ai'

function duel(patch:Partial<ArenaSpec>={}){
  return createArena({...defaultArena(),teamSize:1,lanes:1,...patch},45,{0:'flint',1:'sable'})
}
describe('Arena modules and data',()=>{
  it('validates every roster and inventory record and rejects unsafe extensions',()=>{
    const spec=defaultArena()
    expect(validArena(spec)).toBe(true)
    expect(heroes.length).toBeGreaterThanOrEqual(20)
    expect(items.length).toBeGreaterThanOrEqual(100)
    expect(items.every(i=>validItem(i)&&validArenaInput({buy:i.id}))).toBe(true)
    expect(heroes.every(validHero)).toBe(true)
    expect(new Set(heroes.map(h=>h.id)).size).toBe(heroes.length)
    expect(new Set(items.map(i=>i.id)).size).toBe(items.length)
    for(const bad of [{teamSize:4.5},{teamSize:7},{minutes:60},{lanes:0},{theme:'https://example.org/'},
      {terrain:[{x:50,y:NaN,kind:'shop'}]},{terrain:Array(65).fill({x:40,y:100,kind:'rock'})},
      {heroes:['unknown']},{customHeroes:[{...heroes[0],extra:'unsafe'}]},
      {customItems:[{...items[0],recipe:[items[0].id]}]},
      {customItems:[{...items[0],cost:7000}]},{heroes:[]},{seed:248}])
      expect(validArena({...spec,...bad})).toBe(false)
    for(const bad of [null,{gold:7},{move:{x:1,y:10,z:11}},{aim:{x:Infinity,y:1}},
      {target:-1},{cast:4},{cast:1.1},{buy:'bad <item>'},{use:6},{sell:-1}]){
      expect(validArenaInput(bad)).toBe(false)
    }
  })
  it('selects custom heroes, slot-specific spells and crafted item definitions without changing defaults',()=>{
    const spec=defaultArena()
    spec.heroes=['zen']
    spec.customHeroes=[{...heroes[0],id:'zen',hp:1700}]
    spec.customItems=[{...items[0],id:'sigil',cost:800,recipe:['hp-1','armor-1'],amount:310}]
    expect(validArena(spec)).toBeTruthy()
    expect(arenaHeroes(spec)[0].id).toBe('zen')
    expect(arenaItems(spec).length).toBe(items.length+1)
    const s=createArena(spec,72,{0:'zen'}),u=s.units[0]
    expect(u.hp).toBe(1700)
    u.gold=800
    expect(buyItem(s,u,'hp-1')).toBe(true)
    expect(buyItem(s,u,'armor-1')).toBe(true)
    expect(itemPrice(u,spec.customItems[0],spec)).toBe(500)
    expect(buyItem(s,u,'sigil')).toBe(true)
    expect(u.gold).toBe(0)
    expect(u.items).toEqual(['sigil'])
    expect(u.maxHp).toBe(2010)
    expect(heroes.some(h=>h.id==='zen')).toBe(false)
  })
  it('handles all six inventory slots, every recipe, shared actives, sales and distance checks',()=>{
    for(const item of items){
      const s=duel(),u=s.units[0]
      u.gold=item.cost
      for(const part of item.recipe)expect(buyItem(s,u,part)).toBe(true)
      expect(itemPrice(u,item,s.spec)).toBe(u.gold)
      expect(buyItem(s,u,item.id)).toBe(true)
      expect(u.items).toEqual([item.id])
      expect(u.gold).toBe(0)
      if(item.active){
        u.hp=20
        useItem(s,u,0)
        expect(u.itemCd).toBe(18*HZ)
        expect(item.active==='heal'?u.hp>20:item.active==='haste'?u.haste>0:u.shield>0).toBe(true)
        u.hp=1
        useItem(s,u,0)
        expect(u.hp).toBe(1)
      }
      expect(sellItem(s,u,0)).toBe(true)
      expect(u.gold).toBe(Math.floor(item.cost*.6))
      expect(u.items).toEqual([])
    }
    const s=duel(),u=s.units[0]
    u.gold=2400
    for(let i=0;i<6;i++)expect(buyItem(s,u,'armor-1')).toBeTruthy()
    expect(buyItem(s,u,'armor-1')).toBe(false)
    expect(buyItem(s,u,'armor-2')).toBe(true)
    u.x=500;u.y=500
    expect(sellItem(s,u,0)).toBe(false)
    expect(buyItem(s,u,'armor-3')).toBe(false)
    expect(u.items.length).toBe(6)
  })
  it('unlocks every hero ultimate at level 3 and executes all 80 ability slots with real costs and cooldowns',()=>{
    for(const h of heroes)for(let i=0;i<4;i++){
      const s=createArena({...defaultArena(),lanes:1,teamSize:1},12,{0:h.id,1:'vireo'})
      const [u,t]=s.units
      Object.assign(t,{x:u.x+17,y:u.y-7})
      expect(cast(s,u,3,t,t)).toBe(false)
      gainXP(s,u,250)
      expect(u.level).toBe(3)
      expect(u.maxHp).toBeGreaterThan(h.hp)
      expect(u.damage).toBeGreaterThan(h.damage)
      const before=u.mana
      u.hp=200
      const start=u.x
      expect(cast(s,u,i,t,t)).toBe(true)
      const a=h.abilities[i]
      expect(u.mana).toBe(before-a.mana)
      expect(u.cooldowns[i]).toBe(a.cooldown*HZ)
      if(a.kind==='mend')expect(u.hp).toBeGreaterThan(200)
      else if(a.kind==='shield')expect(u.shield).toBeGreaterThan(0)
      else if(a.kind==='haste')expect(u.haste).toBeGreaterThan(0)
      else if(a.kind==='blink')expect(u.x).not.toBe(start)
      else expect(t.hp).toBeLessThan(t.maxHp)
      expect(cast(s,u,i,t,t)).toBe(false)
    }
  })
})
describe('World, units and fog',()=>{
  it('applies map deletions, room rules and authored replacements to every spawned component',()=>{
    const original=arenaMap(defaultArena()).terrain.find(t=>t.kind==='tree')!
    const removed=[{x:original.x,y:original.y}]
    const rules={towerHp:1840,coreHp:6000,creeps:10,neutralPower:200,xpRate:150,goldRate:200,respawnSeconds:4}
    const spec={...defaultArena(),rules,removed}
    expect(validArena(spec)).toBe(true)
    expect(validArena({...spec,rules:{creeps:13}})).toBe(false)
    expect(validArena({...spec,rules:{boost:1}})).toBe(false)
    expect(validArena({...spec,removed:[{x:-1,y:12}]})).toBe(false)
    const s=createArena(spec,1)
    expect(s.terrain.some(t=>sq(t,original)===0)).toBe(false)
    const rock={...original,kind:'rock' as const}
    expect(arenaMap({...spec,terrain:[rock]}).terrain).toContainEqual(rock)
    expect(s.units.find(u=>u.kind==='tower')?.hp).toBe(1840)
    expect(s.units.find(u=>u.kind==='core')?.hp).toBe(6000)
    expect(s.units.find(u=>u.kind==='neutral')?.hp).toBe(910)
    spawnWave(s)
    expect(s.units.filter(u=>u.kind==='creep').length).toBe(60)
    const h=s.units[0]
    gainXP(s,h,60)
    expect(h.xp).toBe(90)
    s.units[5].hp=1
    h.range=22
    attack(s,h,s.units[5])
    expect(s.units[5].respawn).toBe(4*HZ)
    expect(h.gold).toBe(spec.startingGold+480)
  })
  it('keeps paths reachable through dense authored terrain and navigates around a blocking rock',()=>{
    const terrain=Array.from({length:64},(_,i)=>({x:60+i%8*125,y:60+Math.floor(i/8)*125,kind:'rock' as const}))
    const spec={...defaultArena(),terrain}
    for(const lanes of [1,3] as const){
      const map=arenaMap({...spec,lanes})
      expect(map.paths).toHaveLength(lanes)
      for(const path of map.paths){
        expect(path[0]).toEqual(bases[0]);expect(path.at(-1)).toEqual(bases[1])
        for(let i=1;i<path.length;i++){
          const a=path[i-1],b=path[i]
          for(let k=0;k<=120;k++){
            const p={x:a.x+(b.x-a.x)*k/120,y:a.y+(b.y-a.y)*k/120}
            if(map.terrain.some(t=>sq(t,p)<31**2))throw Error('Blocked lane')
          }
        }
      }
    }
    const rock={x:330,y:300,kind:'rock' as const}
    const s=duel({terrain:[rock]}),u=s.units[0]
    expect(s.terrain).toContainEqual(rock)
    u.x=270;u.y=300
    const dest={x:394,y:300}
    for(let k=0;k<100;k++){
      walk(s,u,dest)
      expect(sq(u,rock)).toBeGreaterThanOrEqual(16**2)
    }
    expect(sq(u,dest)).toBeLessThan(1)
  })
  it('hides targets, orders and hidden missiles from opponents',()=>{
    const s=duel(),[u,t]=s.units
    t.goal={x:7,y:6}
    s.projectiles.push({x:t.x,y:t.y,damage:10,from:1,target:0,speed:50,team:1})
    expect(viewArena(s,0).units.some(v=>v.id===1)).toBe(false)
    expect(viewArena(s,0).projectiles).toHaveLength(0)
    expect(viewArena(s).units).toHaveLength(s.units.length)
    stepArena(s,{0:{target:t.id}})
    expect(u.target).toBe(-1)
    t.x=u.x+35;t.y=u.y
    expect(canSee(s,0,t)).toBe(true)
    expect(viewArena(s,0).units.find(v=>v.id===1)?.goal).toBeNull()
    expect(t.goal).not.toBeNull()
    stepArena(s,{0:{target:t.id}})
    expect(u.target).toBe(1)
  })
  it('engages a neutral camp, awards gold, levels up and respawns the camp',()=>{
    const s=duel(),u=s.units[0],mob=s.units.find(t=>t.kind==='neutral')!
    u.x=mob.x+11;u.y=mob.y
    attack(s,u,mob)
    minion(s,mob,new Map(s.units.map(v=>[v.id,v])))
    expect(u.hp).toBeLessThan(u.maxHp)
    mob.hp=1;u.attackCd=0;u.xp=80
    const initial=u.gold
    attack(s,u,mob)
    expect(mob.respawn).toBe(45*HZ)
    expect(u.level).toBe(2)
    expect(u.gold).toBeGreaterThan(initial)
    Object.assign(u,bases[0])
    for(let k=0;k<45*HZ;k++)stepArena(s)
    expect(mob.hp).toBe(mob.maxHp)
  })
  it('targets buildings, protects cores and ends matches on core destruction',()=>{
    const s=duel(),hero=s.units[0],core=s.units.find(v=>v.kind==='core'&&v.team===1)!
    hero.damage=15000
    attack(s,hero,core)
    expect(core.hp).toBe(core.maxHp)
    const tower=s.units.find(v=>v.kind==='tower'&&v.team===1)!
    hero.attackCd=0;attack(s,hero,tower)
    expect(tower.hp).toBe(0)
    hero.attackCd=0;attack(s,hero,core)
    expect(s.winner).toBe(0)
    stepArena(s)
    expect(s.tick).toBe(0)
  })
})
describe('Fixed-step authority',()=>{
  it('preserves identical high-density physics when rehydrating a JSON checkpoint',()=>{
    const s=createArena({...defaultArena(),rules:{creeps:12}},4)
    for(let n=0;n<4;n++)spawnWave(s)
    expect(s.units.length).toBeGreaterThan(250)
    const copy=JSON.parse(JSON.stringify(s))
    for(let tick=0;tick<48;tick++){stepArena(s);stepArena(copy)}
    expect(JSON.stringify(copy)).toEqual(JSON.stringify(s))
  })
  it('replays a disconnect, movement, purchase, targeted cast and JSON checkpoint identically',()=>{
    const s=duel(),copy=structuredClone(s)
    const actions:Record<number,import('./types').ArenaInput>={1:{buy:'hp-1'},4:{move:{x:500,y:500}},25:{cast:0,aim:{x:330,y:720}}}
    let replay=copy
    for(let tick=1;tick<=560;tick++){
      if(tick===116)replay=JSON.parse(JSON.stringify(replay))
      for(const state of [s,replay]){
        state.units[1].bot=tick>50&&tick<510
        stepArena(state,{0:actions[tick]})
      }
    }
    expect(JSON.stringify(s)).toBe(JSON.stringify(replay))
    expect(s.units[0].items).toContain('hp-1')
  })
  it('keeps a long match bounded and stops at its configured time',()=>{
    const s=duel({minutes:45,waveSeconds:12})
    for(let i=0;i<500;i++)spawnWave(s)
    expect(s.units.filter(u=>u.kind==='creep').length).toBeLessThanOrEqual(90)
    s.tick=45*60*HZ-1
    stepArena(s)
    expect(s.winner).not.toBeNull()
  })
  it('simulates a full 5 vs 5 match with kills, buying, respawns and objectives',()=>{
    const s=createArena(defaultArena(),39)
    let peak=0,respawned=false
    while(s.winner===null){
      stepArena(s)
      peak=Math.max(peak,s.units.length)
      if(s.units.some(u=>u.kind==='hero'&&u.hp&&u.deaths))respawned=true
    }
    expect(s.tick).toBeLessThanOrEqual(600*HZ)
    expect(s.kills[0]+s.kills[1]).toBeGreaterThan(0)
    expect(respawned).toBe(true)
    expect(peak).toBeLessThan(140)
    expect(s.units.filter(u=>u.kind==='hero'&&u.items.length).length).toBe(10)
    expect(s.units.some(u=>u.kind==='tower'&&u.hp===0)).toBe(true)
  },20000)
})
