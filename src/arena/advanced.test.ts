import {describe,it,expect} from 'vitest'
import {attack,cast,moveProjectiles,releaseWindup,resolveBursts} from './combat'
import {draftFrost} from './frostveil/spec'
import {stepArena} from './simulation'
import {validArenaInput} from './spec'
import {canSee,coverHit,hitFraction,lineClear,point,sq,viewArena,walk} from './world'

function duel(hero='vaeli',distance=90){
  const s=draftFrost(hero,1,12)
  const me=s.units[0],foe=s.units[5]
  me.x=500;me.y=500;me.level=3
  foe.x=me.x+distance;foe.y=500;foe.bot=false
  const units=new Map(s.units.map(u=>[u.id,u]))
  // Isolate collision and timing from passive attacks or new bot orders.
  function advance(ticks:number){
    for(let n=0;n<ticks;n++){
      s.tick++
      moveProjectiles(s,units)
      resolveBursts(s,units)
      for(const u of s.units)if(u.windup)releaseWindup(s,u,units)
    }
  }
  return {s,me,foe,advance}
}

describe('Cover and sight',()=>{
  it('uses swept segments, including tangents, starts in cover and endpoints',()=>{
    const a={x:0,y:0},b={x:100,y:0}
    expect(hitFraction(a,b,{x:50,y:0},10)).toBeCloseTo(.4)
    expect(hitFraction(a,b,{x:50,y:10},10)).toBeCloseTo(.5)
    expect(hitFraction(a,b,{x:50,y:11},10)).toBe(Infinity)
    expect(hitFraction(a,b,{x:110,y:0},10)).toBeCloseTo(1)
    expect(hitFraction(a,a,a,10)).toBe(0)
    expect(hitFraction(a,a,b,10)).toBe(Infinity)
  })
  it('hides enemies behind a tree while shared vision does not grant a shot through cover',()=>{
    const {s,me,foe}=duel()
    Object.assign(me,{x:456,y:412})
    Object.assign(foe,{x:566,y:412})
    expect(canSee(s,0,foe)).toBe(false)
    expect(viewArena(s,0).units.some(u=>u.id===foe.id)).toBe(false)
    Object.assign(s.units[1],{x:555,y:398})
    expect(canSee(s,0,foe)).toBe(true)
    expect(lineClear(s,me,foe)).toBe(false)
    attack(s,me,foe)
    expect(me.windup).toBeUndefined()
    expect(cast(s,me,0,foe,foe)).toBe(false)
    expect(me.mana).toBe(me.maxMana)
  })
  it('walks up to chop a tree, opens vision and navigation, and preserves the authored grove',()=>{
    const {s,me,foe}=duel(),tree={x:511,y:412}
    Object.assign(me,{x:456,y:412})
    Object.assign(foe,{x:566,y:412,stun:80})
    const before=s.terrain
    expect(canSee(s,0,foe)).toBe(false)
    expect(validArenaInput({chop:{x:NaN,y:1}})).toBe(false)
    expect(validArenaInput({chop:tree,move:point(me)})).toBe(false)
    stepArena(s,{0:{chop:tree}})
    expect(me.chop).toEqual(tree)
    for(let tick=0;tick<14&&!me.windup;tick++)stepArena(s)
    expect(me.windup?.chop).toBe(true)
    expect(s.terrain).toBe(before)
    for(let i=0;i<4;i++)stepArena(s)
    expect(s.effects.some(e=>e.chop&&sq(tree,e)===0)).toBe(true)
    expect(s.terrain).toHaveLength(before.length-1)
    expect(s.spec.terrain.some(t=>sq(t,tree)===0)).toBe(true)
    expect(canSee(s,0,foe)).toBe(true)
    expect(lineClear(s,me,foe)).toBe(true)
    stepArena(s,{0:{move:tree}})
    for(let i=0;i<12;i++)walk(s,me,tree)
    expect(sq(me,tree)).toBeLessThan(1)
  })
  it('cancels an interrupted chop and leaves rocks impassable',()=>{
    const {s,me}=duel(),tree={x:511,y:412}
    Object.assign(me,{x:486,y:412})
    stepArena(s,{0:{chop:tree}})
    expect(me.windup?.chop).toBe(true)
    stepArena(s,{0:{move:{x:440,y:412}}})
    for(let i=0;i<8;i++)stepArena(s)
    expect(s.terrain.some(t=>sq(t,tree)===0)).toBe(true)
    const rock={x:392,y:281}
    Object.assign(me,{x:360,y:281})
    stepArena(s,{0:{chop:rock}})
    expect(me.chop).toBeUndefined()
    expect(coverHit(s,me,{x:426,y:281})).toBeLessThan(1)
  })
})

describe('Windup, release and impact',()=>{
  it('delays melee damage until contact and allows escape or interruption before the swing',()=>{
    for(const action of ['stay','dodge','stun','death']){
      const {s,me,foe,advance}=duel('orrun',28)
      attack(s,me,foe)
      expect(me.windup?.kind).toBe('attack')
      advance(2)
      expect(foe.hp).toBe(foe.maxHp)
      if(action==='dodge')foe.x+=60
      if(action==='stun')me.stun=5
      if(action==='death')me.hp=0
      advance(1)
      expect(me.windup).toBeUndefined()
      expect(foe.hp<foe.maxHp).toBe(action==='stay')
    }
  })
  it('lets arrows miss, intercepts the front unit, and stops a shot on terrain',()=>{
    for(const action of ['stay','dodge','intercept','cover']){
      const {s,me,foe,advance}=duel('vaeli',116)
      const guard=s.units[6]
      expect(cast(s,me,0,foe,foe)).toBe(true)
      expect(foe.hp).toBe(foe.maxHp)
      advance(2)
      expect(s.projectiles).toHaveLength(1)
      expect(s.projectiles[0].aim).toEqual(point(foe))
      advance(1)
      expect(s.projectiles[0].height).toBeGreaterThan(0)
      if(action==='dodge')foe.y+=38
      if(action==='intercept')Object.assign(guard,{x:557,y:500})
      if(action==='cover')s.terrain=[...s.terrain,{x:557,y:500,kind:'rock'}]
      advance(4)
      expect(s.projectiles).toHaveLength(0)
      expect(foe.hp<foe.maxHp).toBe(action==='stay')
      expect(guard.hp<guard.maxHp).toBe(action==='intercept')
    }
  })
  it('telegraphs a stationary impact, permits a dodge, and fells nearby trees only after release',()=>{
    for(const mode of ['cast','stun']){
      const {s,me,foe,advance}=duel('vaeli',106)
      const tree={x:511,y:412}
      Object.assign(foe,{x:533,y:419})
      expect(cast(s,me,3,foe)).toBe(true)
      if(mode==='stun')me.stun=8
      advance(3)
      expect(s.advanced?.bursts?.length??0).toBe(mode==='cast'?1:0)
      expect(s.terrain.some(t=>sq(t,tree)===0)).toBe(true)
      expect(foe.hp).toBe(foe.maxHp)
      foe.x+=110
      advance(5)
      expect(s.terrain.some(t=>sq(t,tree)===0)).toBe(mode==='stun')
      expect(foe.hp).toBe(foe.maxHp)
    }
  })
  it('restores identical logic from JSON in the middle of a spell and area warning',()=>{
    const {s,me,foe}=duel()
    stepArena(s,{0:{cast:3,aim:point(foe)}})
    expect(me.windup?.kind).toBe('meteor')
    let copy=JSON.parse(JSON.stringify(s))
    for(let i=1;i<=25;i++){
      stepArena(s);stepArena(copy)
      if(i===4){
        expect(s.advanced?.bursts).toHaveLength(1)
        copy=JSON.parse(JSON.stringify(copy))
      }
    }
    expect(JSON.stringify(s)).toEqual(JSON.stringify(copy))
  })
})

describe('Elemental reactions',()=>{
  it('shatters a chilled target and interrupts its attack',()=>{
    const {s,me,foe,advance}=duel()
    expect(cast(s,me,1,foe)).toBe(true)
    advance(4)
    expect(foe.slow).toBeGreaterThan(0)
    expect(cast(s,me,0,foe,foe)).toBe(true)
    advance(4)
    foe.range=120
    attack(s,foe,me)
    expect(foe.windup?.kind).toBe('attack')
    advance(1)
    expect(foe.slow).toBe(0)
    expect(foe.stun).toBeGreaterThan(0)
    expect(foe.windup).toBeUndefined()
    expect(s.effects.some(e=>e.combo==='Shatter')).toBe(true)
  })
  it('chains a poisoned explosion outside the original radius without splashing allies',()=>{
    const {s,me,foe,advance}=duel('orrun',73)
    const second=s.units[6],third=s.units[7],friend=s.units[1]
    foe.poison=20
    Object.assign(second,{x:620,y:500,poison:20})
    Object.assign(third,{x:643,y:510})
    Object.assign(friend,{x:625,y:500})
    expect(cast(s,me,2)).toBe(true)
    advance(2)
    expect(foe.poison+second.poison).toBe(0)
    expect(second.hp).toBeLessThan(second.maxHp)
    expect(third.hp).toBeLessThan(third.maxHp)
    expect(friend.hp).toBe(friend.maxHp)
    expect(s.effects.filter(e=>e.combo==='Wildfire')).toHaveLength(2)
  })
  it('applies Rupture to a stunned target on dash impact',()=>{
    const {s,me,foe,advance}=duel('kaiv',48)
    expect(cast(s,me,1,foe,foe)).toBe(true)
    advance(4)
    expect(foe.stun).toBeGreaterThan(0)
    expect(cast(s,me,0,foe)).toBe(true)
    expect(s.effects.some(e=>e.combo==='Rupture')).toBe(true)
  })
})
