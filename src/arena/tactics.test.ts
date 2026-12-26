import {describe,expect,it} from 'vitest'
import {bot} from './ai'
import {getHero,getItem} from './catalog'
import {draftFrost} from './frostveil/spec'
import {stepArena} from './simulation'
import {coordinate,teamCall} from './tactics'
import type {ArenaState,Hero,Unit} from './types'
import {lineClear,point,sq,viewArena} from './world'

function setup(){
  const state=draftFrost('vaeli',2,1)
  state.tick=1
  const find=(role:Hero['role'])=>state.units.find(h=>h.team===0&&h.kind==='hero'&&getHero(state.spec,h.hero)!.role===role)!
  return {state,player:state.units[0],enemy:state.units[5],rogue:find('assassin'),support:find('support')}
}
const act=(s:ArenaState,h:Unit)=>bot(s,h,new Map(s.units.map(u=>[u.id,u])))

describe('Frostveil tactical squads',()=>{
  it('shares an exposed target, cuts off retreat and sets up at cover using the last sighting only',()=>{
    const {state,player,rogue,enemy}=setup()
    state.terrain=[{x:550,y:460,kind:'tree'}]
    Object.assign(player,{x:443,y:550})
    Object.assign(rogue,{x:326,y:580})
    Object.assign(enemy,{x:470,y:520,hp:234})
    const first=coordinate(state,0)
    expect(first.call.kind).toBe('gank')
    expect(first.orders[player.id]).toBeUndefined()
    expect(first.orders[rogue.id]).toMatchObject({kind:'gank',target:enemy.id})
    expect(first.orders[rogue.id].at.x).toBeGreaterThan(enemy.x)
    expect(teamCall(state)).toBe('Gank mid')
    const last=point(enemy)
    Object.assign(enemy,{x:740,y:210})
    state.tick+=18
    const next=coordinate(state,0)
    expect(next.orders[rogue.id].kind).toBe('ambush')
    expect(point(next.known[enemy.id])).toEqual(last)
    expect(lineClear(state,next.orders[rogue.id].at,last)).toBe(false)
    coordinate(state,1)
    expect(viewArena(state,0).advanced?.tactics?.[1]).toBeUndefined()
    state.tick+=301
    expect(coordinate(state,0).known[enemy.id]).toBeUndefined()
  })
  it('calls for help and has a nearby support heal the player before attacking',()=>{
    const {state,player,enemy,support}=setup()
    Object.assign(player,{x:465,y:542,hp:105,lastHit:1,lastBy:enemy.id})
    Object.assign(support,{x:428,y:544})
    Object.assign(enemy,{x:515,y:484})
    act(state,support)
    expect(teamCall(viewArena(state,0))).toBe('Protect Vaeli')
    expect(player.hp).toBeGreaterThan(105)
    expect(support.mana).toBeLessThan(support.maxMana)
    expect(enemy.hp).toBe(enemy.maxHp)
  })
  it('farms a visible neutral in a quiet lane, then rotates to cover a breached core',()=>{
    const {state,rogue,enemy}=setup()
    const neutral=state.units.find(u=>u.kind==='neutral')!
    Object.assign(rogue,{x:neutral.x+26,y:neutral.y})
    expect(coordinate(state,0).orders[rogue.id]).toMatchObject({kind:'farm',target:neutral.id})
    act(state,rogue)
    expect(rogue.target).toBe(neutral.id)
    state.units.find(t=>t.team===0&&t.kind==='tower')!.hp=0
    Object.assign(enemy,{x:115,y:915})
    state.tick+=10
    expect(coordinate(state,0).orders[rogue.id].kind).toBe('defend')
    expect(teamCall(state)).toBe('Defend the core')
  })
  it('buys a mobility counter against a known ranged carry and ignores hidden rivals',()=>{
    function purchase(visible:boolean){
      const {state,rogue,enemy}=setup()
      enemy.range=120;enemy.kills=5
      if(visible)Object.assign(enemy,{x:140,y:875})
      act(state,rogue)
      expect(rogue.gold).toBe(10)
      return getItem(state.spec,rogue.items[0])!.stat
    }
    expect(purchase(false)).toBe('damage')
    expect(purchase(true)).toBe('speed')
  })
  it('sidesteps an approaching spell on hard difficulty',()=>{
    const {state,rogue,enemy}=setup()
    state.spec={...state.spec,difficulty:'hard'}
    Object.assign(rogue,{x:500,y:500})
    state.projectiles.push({from:enemy.id,x:410,y:500,aim:point(rogue),speed:340,damage:100,team:1,target:rogue.id,kind:'bolt'})
    const before=point(rogue)
    act(state,rogue)
    expect(rogue.x).toBe(before.x)
    expect(sq(before,rogue)).toBeGreaterThan(1)
  })
  it('resumes a live team plan from a JSON checkpoint with identical outcomes',()=>{
    const state=draftFrost('meiri',1,33)
    for(let i=0;i<293;i++)stepArena(state)
    const other:ArenaState=JSON.parse(JSON.stringify(state))
    expect(other.advanced?.tactics?.[1]).toBeDefined()
    for(let i=0;i<220;i++){stepArena(state);stepArena(other)}
    expect(JSON.parse(JSON.stringify(state))).toStrictEqual(JSON.parse(JSON.stringify(other)))
  })
})
