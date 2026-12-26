import {describe,it,expect,vi} from 'vitest'
import {draftFrost} from './spec'
import {viewArena,point} from '../world'
import {OnlineRound} from './onlineRound'
import {battleCues,inCombat,snapshot} from './cues'
import {roomVisualSeed} from '../net/protocol'

const seed=roomVisualSeed('1253DEADBEEF')
const start=()=>draftFrost('vaeli',1,22)
describe('online 3D presentation',()=>{
  it('follows the assigned opposing seat and never simulates or changes the network snapshot',()=>{
    const send=vi.fn()
    const packet=structuredClone(viewArena(start(),1))
    const original=structuredClone(packet)
    const game=new OnlineRound(packet,7,seed,send,vi.fn())
    expect(game.me.id).toBe(7)
    expect(game.me.team).toBe(1)
    expect(game.center).toEqual(point(game.me))
    expect(game.state.seed).toBe(seed)
    game.advance()
    game.order({x:500,y:500})
    expect(send).toHaveBeenCalledWith({move:{x:500,y:500}})
    expect(game.state.tick).toBe(0)
    const newer=structuredClone(packet)
    newer.tick=33
    newer.units.find(u=>u.id===7)!.x-=33
    game.receive(newer)
    game.receive({...packet,tick:30})
    game.advance()
    expect(game.me.x).toBe(packet.units.find(u=>u.id===7)!.x-33)
    expect(game.state.tick).toBe(33)
    for(let i=0;i<50;i++)game.advance()
    expect(game.state.tick).toBe(33)
    expect(packet).toEqual(original)
  })
  it('emits only commands for visible opponents, rejects stale targets and honors a blocked HUD',()=>{
    const send=vi.fn()
    const s=start()
    const game=new OnlineRound(s,6,seed,send,vi.fn())
    game.order(s.units[7],s.units[7])
    expect(send).not.toHaveBeenCalled()
    game.order(s.units[0],s.units[0])
    expect(send).toHaveBeenCalledWith({target:0})
    game.receive({...viewArena(s,1),tick:1})
    game.advance()
    game.order(s.units[0],s.units[0])
    game.blocked=true
    game.order(s.units[8])
    expect(send).toHaveBeenCalledTimes(1)
  })
  it('lets an observer pan without sending inputs or following player zero',()=>{
    const send=vi.fn()
    const game=new OnlineRound(start(),null,seed,send,vi.fn())
    expect(game.follow).toBe(false)
    expect(game.center).toEqual({x:500,y:500})
    game.aim=2
    game.issue({cast:2})
    game.order({x:100,y:585})
    game.focus({x:860,y:215})
    expect(game.center).toEqual({x:860,y:215})
    expect(send).not.toHaveBeenCalled()
  })
  it('drops hidden heroes, tower targets and neutral creeps as soon as a filtered frame replaces the last one',()=>{
    const s=start()
    const watcher=s.units[7],enemy=s.units[0],neutral=s.units.find(u=>u.kind==='neutral')!
    const hidden=point(enemy)
    Object.assign(enemy,point(watcher))
    Object.assign(neutral,point(watcher))
    const send=vi.fn()
    const game=new OnlineRound(structuredClone(viewArena(s,1)),7,seed,send,vi.fn())
    const oldEnemy=game.view.units.find(u=>u.id===enemy.id)!
    const oldNeutral=game.view.units.find(u=>u.id===neutral.id)!
    expect(oldEnemy).toBeDefined()
    expect(oldNeutral).toBeDefined()
    Object.assign(enemy,hidden)
    Object.assign(neutral,hidden)
    for(const u of s.units)if(u.kind==='tower'&&u.team===0)u.target=watcher.id
    const next=structuredClone(viewArena(s,1))
    next.tick=1
    game.receive(next)
    game.advance()
    expect(game.view.units.some(u=>u.id===enemy.id||u.id===neutral.id)).toBe(false)
    expect(game.view.units.filter(u=>u.kind==='tower'&&u.team===0).every(u=>u.target===-1)).toBe(true)
    game.order(oldEnemy,oldEnemy)
    game.order(oldNeutral,oldNeutral)
    expect(send).not.toHaveBeenCalled()
  })
  it('keeps scenery and impact identity through serialized refreshes and removes only felled trees',()=>{
    const s=start()
    s.effects.push({x:430,y:153,kind:'frost',from:{x:445,y:170},team:1,radius:66,ttl:5})
    const game=new OnlineRound(s,2,seed,vi.fn(),vi.fn())
    const tree=s.terrain.find(t=>t.kind==='tree')!
    const first=game.state.effects[0]
    const next=structuredClone(s)
    next.tick=2
    next.effects[0].ttl=3
    game.receive(next)
    game.advance()
    expect(game.state.terrain).toBe(s.terrain)
    expect(game.state.effects[0]).toBe(first)
    expect(first.ttl).toBe(3)
    expect(s.effects[0].ttl).toBe(5)
    const felled=structuredClone(next)
    felled.tick=4
    felled.terrain.splice(s.terrain.indexOf(tree),1)
    game.receive(felled)
    game.advance()
    expect(game.state.terrain).not.toContain(tree)
    expect(game.state.terrain.every(t=>s.terrain.includes(t))).toBe(true)
    expect(game.state.effects[0]).not.toBe(first)
  })
  it('announces victory, danger and music pressure from team one, not team zero',()=>{
    const s=start()
    const game=new OnlineRound(s,7,seed,vi.fn(),vi.fn())
    const play=vi.fn()
    const initial=snapshot(game.view,game.me)
    expect(inCombat(game)).toBe(false)
    const next=structuredClone(s)
    next.tick=5
    next.units.find(u=>u.team===1&&u.kind==='core')!.hp--
    Object.assign(next.units[0],point(game.me))
    game.receive(next)
    game.advance()
    battleCues(initial,game,play)
    expect(play).toHaveBeenCalledWith('danger',1,0)
    expect(inCombat(game)).toBe(true)
    game.receive({...next,tick:6,winner:1})
    game.advance()
    battleCues(initial,game,play)
    expect(play).toHaveBeenCalledWith('victory',1,0)
  })
})
