import {describe,expect,it} from 'vitest'
import {arenaHeroes,arenaItems,getHero,getItem} from '../catalog'
import {cast,moveProjectiles,releaseWindup,resolveBursts} from '../combat'
import {stepArena} from '../simulation'
import {validArena} from '../spec'
import {HZ} from '../types'
import {buyItem,itemPrice,useItem} from '../units'
import {arenaMap} from '../world'
import {draftFrost,frostSpec as spec,lore} from './spec'

describe('Frostveil',()=>{
  it('loads through Jotcade validation with all ten heroes, forty spells and the original item catalog',()=>{
    expect(validArena(JSON.parse(JSON.stringify(spec)))).toBe(true)
    const heroes=arenaHeroes(spec)
    expect(heroes.map(h=>h.id)).toEqual(Object.keys(lore))
    expect(new Set(heroes.flatMap(h=>h.abilities.map(a=>a.name))).size).toBe(40)
    expect(new Set(heroes.flatMap(h=>h.abilities.map(a=>a.kind))).size).toBe(12)
    expect(arenaItems(spec)).toHaveLength(120)
  })

  it('places all mirrored groves, eight camps and both side shops without obstructing the three lanes',()=>{
    const {paths,terrain}=arenaMap(spec)
    expect(paths).toHaveLength(3)
    expect(terrain).toEqual(expect.arrayContaining(spec.terrain))
    expect(terrain.filter(t=>t.kind==='camp')).toHaveLength(8)
    expect(terrain.filter(t=>t.kind==='shop')).toHaveLength(2)
    for(const {x,y,kind} of terrain)expect(terrain).toContainEqual({x:1000-x,y:1000-y,kind})
  })

  it('honors every pick and lane with one human, nine bots, no mirrors and all roles per team',()=>{
    for(const [i,id] of spec.heroes.entries())for(const lane of [0,1,2]){
      const state=draftFrost(id,lane,42+i)
      const heroes=state.units.filter(u=>u.kind==='hero')
      expect(heroes.filter(h=>!h.bot)).toEqual([expect.objectContaining({id:0,hero:id,lane,team:0})])
      expect(heroes.map(h=>h.hero).sort()).toEqual([...spec.heroes].sort())
      for(const team of [0,1]){
        const side=heroes.filter(h=>h.team===team)
        expect(side.map(h=>h.lane).sort()).toEqual([0,0,1,2,2])
        expect(new Set(side.map(h=>getHero(spec,h.hero)!.role)).size).toBe(5)
      }
    }
  })

  it('varies the four allied slots across consecutive match seeds',()=>{
    const lineups=new Set<string>()
    for(let seed=1;seed<=64;seed++){
      const team=draftFrost('vaeli',2,seed).units.slice(1,5)
      lineups.add(team.map(h=>h.hero).join(','))
    }
    expect(lineups.size).toBeGreaterThanOrEqual(12)
  })

  it('executes every spell, enforces unlocks, targeting and cooldowns and applies the expected effects',()=>{
    for(const hero of arenaHeroes(spec))for(const [slot,spell] of hero.abilities.entries()){
      const state=draftFrost(hero.id,1,33)
      const player=state.units[0],enemy=state.units[5]
      Object.assign(player,{x:500,y:500,hp:300})
      Object.assign(enemy,{x:538,y:500})
      if(slot===3)expect(cast(state,player,slot,enemy,enemy)).toBe(false)
      player.level=3
      if(spell.target==='enemy')expect(cast(state,player,slot,player,player)).toBe(false)
      expect(cast(state,player,slot,enemy,enemy),spell.name).toBe(true)
      expect(cast(state,player,slot,enemy,enemy)).toBe(false)
      expect(player.mana).toBe(player.maxMana-spell.mana)
      expect(player.cooldowns[slot]).toBe(Math.round(spell.cooldown*HZ))
      // Isolate each spell from bot orders, passive attacks and timer decay.
      // Resolve the same windup, flight and area phases as the live match.
      const units=new Map(state.units.map(u=>[u.id,u]))
      if(player.windup)expect(enemy.hp).toBe(enemy.maxHp)
      for(let tick=0;tick<10;tick++){
        state.tick++
        moveProjectiles(state,units)
        resolveBursts(state,units)
        releaseWindup(state,player,units)
      }
      expect(player.windup).toBeUndefined()
      expect(state.projectiles).toHaveLength(0)
      expect(state.advanced?.bursts??[]).toHaveLength(0)
      if(spell.kind==='blink'||spell.kind==='dash')expect(player.x).toBe(enemy.x)
      if(spell.kind==='mend'||spell.kind==='drain')expect(player.hp).toBeGreaterThan(300)
      if(spell.kind==='shield')expect(player.shield).toBeGreaterThan(0)
      if(spell.kind==='haste')expect(player.haste).toBeGreaterThan(0)
      if(spell.kind==='frost')expect(enemy.slow).toBe(3*HZ)
      if(spell.kind==='poison')expect(enemy.poison).toBe(5*HZ)
      if(spell.kind==='stun')expect(enemy.stun).toBe(1.5*HZ)
      if(!['mend','shield','haste','blink'].includes(spell.kind))expect(enemy.hp).toBeLessThan(enemy.maxHp)
    }
  })

  it('credits both components on each relic path and supports the active at the end',()=>{
    for(const relic of spec.customItems!.filter(i=>i.active)){
      const state=draftFrost('vaeli',1,15)
      const player=state.units[0]
      const [base,second]=relic.recipe
      const starter=getItem(spec,base)!.recipe[0]
      expect(buyItem(state,player,starter)).toBe(true)
      expect(buyItem(state,player,base)).toBe(true)
      expect(player.items).toEqual([base])
      player.gold+=relic.cost-spec.startingGold
      expect(buyItem(state,player,second)).toBe(true)
      expect(itemPrice(player,relic,spec)).toBe(player.gold)
      expect(buyItem(state,player,relic.id)).toBe(true)
      expect(player.gold).toBe(0)
      expect(player.items).toEqual([relic.id])
      player.hp=100
      useItem(state,player,0)
      expect(player.itemCd).toBeGreaterThan(0)
      expect(player.hp>100||player.shield>0||player.haste>0).toBe(true)
    }
  })

  it('finishes seeded battles by core destruction and replays deterministically',()=>{
    function play(seed:number,legacy=false){
      const config=structuredClone(spec)
      if(legacy)delete config.art
      const state=draftFrost('vaeli',2,seed,config)
      state.units[0].bot=true
      while(state.winner===null&&state.tick<spec.minutes*60*HZ)stepArena(state)
      expect(state.winner).not.toBeNull()
      expect(state.units.some(u=>u.kind==='core'&&u.team!==state.winner&&u.hp<=0)).toBe(true)
      expect(state.kills[0]+state.kills[1]).toBeGreaterThan(0)
      return {winner:state.winner,ticks:state.tick,kills:state.kills}
    }
    const first=play(1)
    expect(play(1)).toEqual(first)
    // Different active rulesets can produce a run of same-side wins.
    // Require both teams to win over a fixed series and retain both legacy fixtures.
    const winners=new Set([first.winner,...[2,3,4].map(seed=>play(seed).winner)])
    expect(winners).toEqual(new Set([0,1]))
    expect(play(2,true).winner).not.toBe(play(1,true).winner)
  },40000)
})
