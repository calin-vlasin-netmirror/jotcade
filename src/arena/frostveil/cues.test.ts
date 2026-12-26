import {it,expect} from 'vitest'
import {battleCues,snapshot,inCombat} from './cues'
import {Round} from './round'
import {frostSpec} from './spec'
import {point} from '../world'

const start=()=>new Round('vaeli',1,193,frostSpec)
function listen(game:Round,change:()=>void){
  const history=snapshot(game.view,game.me)
  const heard:string[]=[]
  change()
  battleCues(history,game,(id,gain,pan)=>{
    expect(gain).toBeGreaterThan(0)
    expect(Math.abs(pan!)).toBeLessThanOrEqual(.8)
    heard.push(id)
  })
  return heard
}
it('plays the actual cast once and stays silent on rejected casts and passive income',()=>{
  const game=start()
  game.skill(3)
  expect(listen(game,()=>game.advance())).toEqual(['welcome'])
  game.skill(1)
  game.order({x:205,y:855})
  expect(listen(game,()=>game.advance())).toEqual([])
  const hits=Array.from({length:13},()=>listen(game,()=>game.advance())).flat()
  expect(hits).toEqual(['frost'])
})
it('hears nearby visible combat, deduplicates simultaneous hits and ignores remote units',()=>{
  const game=start(),v=game.view
  const p=point(game.me)
  const hit={...p,kind:'attack' as const,from:p,team:0 as const,radius:5,ttl:3}
  expect(listen(game,()=>{
    v.effects.push(hit,{...hit})
    v.projectiles.push({...p,from:game.me.id,target:5,damage:70,speed:360,team:0})
  })).toEqual(['arrow','strike'])
  expect(listen(game,()=>v.effects.push({...hit,x:930,y:85}))).toEqual([])
  expect(listen(game,()=>game.state.effects.push({...hit,kind:'meteor'}))).toEqual([])
  expect(listen(game,()=>game.me.gold+=130)).toEqual(['gold'])
})
it('plays one destruction cue on a fallen tower even though allied units mutate in place',()=>{
  const game=start()
  const tower=game.view.units.find(t=>t.team===0&&t.kind==='tower')!
  game.focus(tower)
  expect(listen(game,()=>tower.hp=0)).toEqual(['collapse'])
  expect(listen(game,()=>{})).toEqual([])
})
it('maps structures, first kill, each result and cover to separate events',()=>{
  const game=start(),v=game.view
  const core=v.units.find(u=>u.team===0&&u.kind==='core')!
  const tower=v.units.find(u=>u.team===1&&u.kind==='tower')!
  expect(listen(game,()=>v.kills[1]++)).toEqual(['first'])
  expect(listen(game,()=>v.kills[1]++)).toEqual([])
  expect(listen(game,()=>core.hp--)).toContain('danger')
  expect(listen(game,()=>tower.hp=0)).toContain('tower')
  const p=point(game.me)
  expect(listen(game,()=>v.effects.push({...p,from:p,kind:'attack',team:0,chop:true,radius:22,ttl:4}))).toEqual(['bark'])
  expect(listen(game,()=>v.winner=0)).toContain('victory')
  expect(listen(game,()=>v.winner=1)).toContain('defeat')
})
it('switches score only on visible local combat and gives each spell type a distinct mix',()=>{
  const g=start()
  expect(inCombat(g)).toBe(false)
  const foe=g.state.units[5]
  Object.assign(foe,point(g.me))
  expect(inCombat(g)).toBe(false)
  g.view.units.push(foe)
  expect(inCombat(g)).toBe(true)
  const mixes=new Set<string>()
  for(const kind of new Set(frostSpec.customHeroes!.flatMap(h=>h.abilities.map(a=>a.kind)))){
    const prior=snapshot(g.view,g.me),p=point(g.me),mix:string[]=[]
    g.view.effects.push({...p,from:p,kind,team:0,radius:36,ttl:6})
    battleCues(prior,g,(id,_gain,_pan,rate)=>mix.push(id+' '+rate))
    mixes.add(mix.join(','))
  }
  expect(mixes.size).toBe(12)
})
