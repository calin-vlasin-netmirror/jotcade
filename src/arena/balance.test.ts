import {describe,expect,it} from 'vitest'
import {createPairedArena,createArena,defaultArena,stepArena,type Team} from './index'
import {initiative} from './simulation'
import {attack} from './combat'
import {spawnWave} from './units'
import {sq,bases} from './world'
import {minion} from './ai'

describe('Paired arena evaluation',()=>{
  it('swaps every hero position between sides and retains the same RNG and published map',()=>{
    for(const teamSize of [1,2,3,4,5] as const){
      const spec={...defaultArena(),teamSize}
      spec.terrain.push({x:260,y:200,kind:'camp'})
      const a=createPairedArena(spec,304,false),b=createPairedArena(spec,304,true)
      expect(a).toEqual(createArena(spec,304))
      expect(a.seed).toBe(b.seed)
      expect(a.terrain).toEqual(b.terrain)
      for(let j=0;j<teamSize*2;j++){
        const u=a.units[j],v=b.units[(j+teamSize)%(teamSize*2)]
        expect(u.hero).toBe(v.hero)
        expect(u.team).not.toBe(v.team)
        expect(u.lane).toBe(v.lane)
        expect(u.bot&&v.bot).toBe(true)
        expect(u.x+v.x).toBeCloseTo(1000)
        expect(u.y+v.y).toBeCloseTo(1000)
      }
      stepArena(a)
      expect(b.tick).toBe(0)
    }
  })
  it('varies initiative with seed and shares openings while the RNG state is stable',()=>{
    expect(initiative(1,1<<16)).toBe(-initiative(1,0))
    for(let tick=1;tick<=6000;tick+=2){
      if(initiative(tick)===initiative(tick+1))throw Error('Repeated direction')
    }
    for(const period of [1,2,3,5,10,19,40]){
      for(let offset=1;offset<=period;offset++){
        let lead=0,n=0
        for(let tick=offset;tick<=6000;tick+=period){
          if(initiative(tick)>0)lead++
          n++
        }
        expect(lead/n).toBeGreaterThan(.45)
        expect(lead/n).toBeLessThan(.55)
      }
    }
  })
})
describe('Combat and economy',()=>{
  const duel=()=>createArena({...defaultArena(),teamSize:1,lanes:1},1,{0:'razorfin',1:'razorfin'})
  function bounty(side:Team,killerLevel:number,targetLevel:number){
    const s=duel(),killer=s.units[side],target=s.units[1-side]
    killer.level=killerLevel;target.level=targetLevel
    target.hp=1
    attack(s,killer,target)
    return killer.gold-s.spec.startingGold
  }
  it('scales and caps individual kill bounties independently of team',()=>{
    for(const side of [0,1] as const){
      expect(bounty(side,20,1)).toBe(144)
      expect(bounty(side,1,1)).toBe(240)
      expect(bounty(side,1,2)).toBe(240)
      expect(bounty(side,1,20)).toBe(336)
    }
  })
  it('ramps late creep siege damage on both sides without bypassing core protection',()=>{
    for(const side of [0,1] as const){
      const s=duel()
      spawnWave(s)
      const minion=s.units.find(u=>u.team===side&&u.kind==='creep')!
      const tower=s.units.find(u=>u.kind==='tower'&&u.team!==side)!
      const core=s.units.find(u=>u.kind==='core'&&u.team!==side)!
      attack(s,minion,tower)
      const early=tower.maxHp-tower.hp
      s.tick=6000
      minion.attackCd=0
      attack(s,minion,tower)
      expect(tower.maxHp-tower.hp-early).toBeGreaterThan(early)
      minion.attackCd=0
      attack(s,minion,core)
      expect(core.hp).toBe(core.maxHp)
    }
  })
  it('keeps exact authored wave sizes and symmetric reinforcement on every lane',()=>{
    const s=createArena({...defaultArena(),rules:{creeps:7}},8)
    s.tick=5400
    spawnWave(s)
    for(const lane of [0,1,2]){
      const units=s.units.filter(u=>u.kind==='creep'&&u.lane===lane)
      expect(units).toHaveLength(14)
      const blue=units.filter(u=>u.team===0).map(u=>u.hp)
      const red=units.filter(u=>u.team===1).map(u=>u.hp)
      expect(blue).toEqual(red)
      expect(blue[0]).toBeGreaterThan(blue[1])
      expect(blue.slice(1).every(hp=>hp<blue[0])).toBe(true)
    }
  })
  it('allows the late wave to engage a nearby tower despite distractions',()=>{
    const s=duel()
    s.tick=5400;spawnWave(s)
    const vanguard=s.units.find(u=>u.team===0&&u.kind==='creep')!
    const tower=s.units.find(u=>u.team===1&&u.kind==='tower')!
    Object.assign(vanguard,{x:tower.x+30,y:tower.y})
    Object.assign(s.units[1],{x:tower.x+33,y:tower.y})
    minion(s,vanguard,new Map(s.units.map(u=>[u.id,u])))
    expect(tower.hp).toBeLessThan(tower.maxHp)
    expect(s.units[1].hp).toBe(s.units[1].maxHp)
  })
  it('reserves a dash near enemy defenses and uses it to escape at low health',()=>{
    const s=duel(),[u,t]=s.units
    Object.assign(u,{bot:true,x:500,y:500})
    Object.assign(t,{x:586,y:500})
    Object.assign(s.units.find(v=>v.kind==='tower'&&v.team===1)!,{x:650,y:500})
    stepArena(s)
    expect(u.cooldowns[0]).toBe(0)
    u.hp=45
    const before=sq(u,bases[0])
    for(let i=0;i<4;i++)stepArena(s)
    expect(u.cooldowns[0]).toBeGreaterThan(0)
    expect(sq(u,bases[0])).toBeLessThan(before)
  })
})
