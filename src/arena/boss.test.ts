import {describe,expect,it} from 'vitest'
import {defaultArena} from './spec'
import {createArena} from './units'
import {type ArenaSpec,HZ} from './types'
import {stepArena} from './simulation'
import {poisonTick,releaseWindup} from './combat'
import {bossAction,initBoss} from './boss'
import {viewArena} from './world'
import {makeUnitVisual} from './frostveil/models'

const config:ArenaSpec={...defaultArena(),art:{boss:true,style:'dark',palette:'#ac47ff',intensity:70,
  landscape:'highlands',settlement:'outpost',wildlife:true}}
function battle(){
  const s=createArena(config,891)
  s.advanced={}
  for(let tick=0;tick<300;tick++)stepArena(s)
  const boss=s.units.find(u=>u.boss)!
  return {s,boss}
}
describe('Crownmaw',()=>{
  it('is exclusive to advanced mode and recovers a safe lair on a map with no camps',()=>{
    const s=createArena(config,1)
    stepArena(s)
    expect(s.units.some(u=>u.boss)).toBe(false)
    s.units=s.units.filter(u=>u.kind!=='neutral')
    s.advanced={}
    initBoss(s);initBoss(s)
    expect(s.units.filter(u=>u.boss)).toHaveLength(1)
    const boss=s.units.find(u=>u.boss)!
    expect(boss.hp).toBe(0)
    expect(s.advanced.boss?.spawnAt).toBe(300)
    expect(viewArena(s,0).advanced?.boss).toEqual(s.advanced.boss)
  })
  it('can be dodged, deals area damage after windup and enrages below 40% HP',()=>{
    const {s,boss}=battle()
    expect(s.advanced?.boss?.spawnAt).toBe(s.tick)
    expect(boss.hp).toBe(boss.maxHp)
    const [hero,friend]=s.units
    for(const u of [hero,friend]){
      u.x=boss.x+20;u.y=boss.y;u.shield=0;u.hp=u.maxHp
    }
    boss.lastHit=s.tick;boss.lastBy=hero.id;boss.hp=Math.floor(boss.maxHp*.3)
    bossAction(s,boss)
    expect(boss.windup?.until).toBe(s.tick+7)
    const model=makeUnitVisual(boss,config)
    model.pose(3,false,0,{unit:boss,tick:s.tick+1})
    expect(model.root.getObjectByName('Crownmaw')).toBeTruthy()
    model.dispose()
    hero.x+=60;s.tick+=7
    releaseWindup(s,boss,new Map())
    expect(hero.hp).toBe(hero.maxHp)
    expect(friend.hp).toBeLessThan(friend.maxHp)
    expect(s.effects.at(-1)?.kind).toBe('nova')
  })
  it('grants team rewards once and respawns at the scheduled time',()=>{
    const {s,boss}=battle()
    const [hero,friend]=s.units,other=s.units[config.teamSize]
    const gold=[hero.gold,friend.gold,other.gold]
    boss.hp=1;boss.poisonBy=hero.id
    poisonTick(s,boss);poisonTick(s,boss)
    expect([hero.gold,friend.gold,other.gold]).toEqual([gold[0]+320,gold[1]+150,gold[2]])
    expect(hero.ward).toBe(18*HZ)
    expect(boss.respawn).toBe(90*HZ)
    s.tick=s.advanced!.boss!.spawnAt-2
    stepArena(s);expect(boss.hp).toBe(0)
    stepArena(s);expect(boss.hp).toBe(boss.maxHp)
  })
})
