import {describe,expect,it} from 'vitest'
import {arenaHeroes,createArena,createPairedArena,defaultArena,heroes,validArena,type ArenaSpec} from '..'
import {rule} from '../types'
import {frostSpec} from '../frostveil/spec'
import type {Result} from './balanceReport'
import {playDraft} from './draft'
import {drafts,scaled,strengths,tune,type Matches} from './tune'

const mix=(x:number)=>{let v=Math.imul(x^(x>>>15),0x2c1b3c6d);v=Math.imul(v^(v>>>12),0x297a2d39);return ((v^(v>>>15))>>>0)/2**32}
/** Drafts of the real game, won by the team with the better heroes and a bit of luck. Lengths follow the towers. */
function pretend(of:(id:string)=>number,start:ArenaSpec):Matches&{seen:number[]}{
  const seen:number[]=[]
  const play=async(spec:ArenaSpec,seeds:number[])=>seeds.flatMap(seed=>[false,true].map((mirrored):Result=>{
    if(!mirrored)seen.push(seed)
    const units=createPairedArena(spec,seed,mirrored).units.filter(u=>u.kind==='hero')
    const power=(id:string)=>of(id)+Math.log(arenaHeroes(spec).find(h=>h.id===id)!.hp/arenaHeroes(start).find(h=>h.id===id)!.hp)
    const lead=units.reduce((sum,u)=>sum+(u.team?-1:1)*power(u.hero),0)
    const seconds=Math.round(420*(rule(spec,'towerHp')+rule(spec,'coreHp'))/3800*(.8+.4*mix(seed+7))),limit=spec.minutes*60
    return {winner:mix(seed*2+Number(mirrored))<1/(1+Math.exp(-2.4*lead))?0:1,seconds:Math.min(limit,seconds),atLimit:seconds>=limit,
      heroes:units.map(u=>({hero:u.hero,team:u.team as 0|1,kills:1,deaths:1}))}
  }))
  return Object.assign(play,{seen})
}
const ten=():ArenaSpec=>({...defaultArena(),heroes:heroes.slice(0,10).map(h=>h.id)})

describe('hero strength',()=>{
  it('finds who wins, whatever side and company',async()=>{
    const spec=ten(),games=await pretend(id=>id===spec.heroes[2]?.4:id===spec.heroes[7]?-.4:0,spec)(spec,Array.from({length:150},(_,k)=>k*77+5))
    const order=Object.entries(strengths(games,spec.heroes)).sort((a,b)=>b[1]-a[1])
    expect([order[0][0],order.at(-1)![0]]).toEqual([spec.heroes[2],spec.heroes[7]])
    expect(order.reduce((sum,[,v])=>sum+v,0)).toBeCloseTo(0)
  })
  it('is nothing without games, and for one hero alone',()=>{
    expect(strengths([],['a','b'])).toEqual({a:0,b:0})
    expect(strengths([{winner:0,seconds:1,atLimit:false,heroes:[]}],['a'])).toEqual({a:0})
  })
  it('asks for more drafts when each hero is seen less often',()=>{
    expect([drafts(ten()),drafts(defaultArena()),drafts({...defaultArena(),teamSize:1}),drafts({...ten(),heroes:['flint','sable']})]).toEqual([100,200,300,60])
  })
})
describe('scaling a hero',()=>{
  it('changes every number that wins, keeps the rest, and stays a valid hero',()=>{
    for(const h of [...heroes,...frostSpec.customHeroes!])for(const by of [.6,.93,1.6]){
      const next=scaled(h,by)
      expect(validArena({...defaultArena(),heroes:[h.id],customHeroes:[next]}),h.id+' '+by).toBe(true)
      expect({...next,hp:h.hp,damage:h.damage,growth:h.growth,abilities:h.abilities}).toEqual({...h,growth:h.growth})
      expect(Math.sign(next.hp-h.hp)).toBe(Math.sign(by-1))
      expect(next.abilities.map(({power:_,...a})=>a)).toEqual(h.abilities.map(({power:_,...a})=>a))
    }
  })
})
describe('the search',()=>{
  it('leaves a good game alone',async()=>{
    const spec=ten(),found=await tune(spec,pretend(()=>0,spec))
    expect([found.length,found.offers.filter(one=>one.way!=='heroes')]).toEqual(['fine',[]])
    expect(found.now.ends).toBeGreaterThan(.75)
  })
  it('brings heroes together and checks it with drafts the search has not used',async()=>{
    const spec=ten(),[,strong,,,,weak]=spec.heroes,play=pretend(id=>id===strong?.45:id===weak?-.45:0,spec),before=JSON.stringify(spec),found=await tune(spec,play)
    const offer=found.offers.find(one=>one.way==='heroes')!
    expect(found.uneven).toBe(true)
    expect(offer.better).toBe(true)
    const by=Object.fromEntries(offer.changes.map(c=>[c.who,c.to])),name=(id:string)=>heroes.find(h=>h.id===id)!.name
    expect(by[name(strong)]).toBeLessThan(90)
    expect(by[name(weak)]).toBeGreaterThan(110)
    expect(validArena(offer.spec)).toBe(true)
    expect(offer.heroes![0].rate-offer.heroes!.at(-1)!.rate).toBeLessThan(found.before![0].rate-found.before!.at(-1)!.rate)
    // 100 to look, 100 to look again, and the same 100 new ones for both sides of the comparison.
    expect([play.seen.length,new Set(play.seen).size,found.matches]).toEqual([400,300,800])
    expect(JSON.stringify(spec)).toBe(before)
  })
  it('never uses more than ten custom heroes',async()=>{
    const spec:ArenaSpec={...defaultArena(),teamSize:3,customHeroes:frostSpec.customHeroes!.slice(0,7)}
    spec.heroes=[...spec.heroes.slice(0,12),...spec.customHeroes!.map(h=>h.id)]
    const strong=[.7,.65,.6,.35,.35],own=spec.customHeroes!.slice(0,2).map(h=>h.id)
    const found=await tune(spec,pretend(id=>strong[spec.heroes.indexOf(id)]??(own.includes(id)?-.6:0),spec)),offer=found.offers.find(one=>one.way==='heroes')!
    expect([validArena(offer.spec),offer.spec.customHeroes!.length]).toEqual([true,10])
    expect(offer.spec.customHeroes!.map(h=>h.id)).toEqual(expect.arrayContaining(spec.customHeroes!.map(h=>h.id)))
  })
  it('offers weaker towers or more time when matches reach the limit',async()=>{
    const spec:ArenaSpec={...ten(),rules:{towerHp:4000,coreHp:6000}},found=await tune(spec,pretend(()=>0,spec))
    expect([found.length,found.offers.map(one=>one.way)]).toEqual(['long',['towers','time']])
    for(const offer of found.offers)expect(offer.length.ends).toBeGreaterThan(.85)
    expect(rule(found.offers[0].spec,'towerHp')).toBeLessThan(4000)
    expect(found.offers[1].spec.minutes).toBeGreaterThan(10)
    expect(found.offers[1].spec.rules).toEqual(spec.rules)
  })
  it('offers stronger towers when matches are over at once',async()=>{
    const spec:ArenaSpec={...ten(),rules:{towerHp:250,coreHp:500}},found=await tune(spec,pretend(()=>0,spec))
    expect([found.length,found.offers[0].way]).toEqual(['short','towers'])
    expect(rule(found.offers[0].spec,'coreHp')).toBeGreaterThan(500)
  })
})
it('plays a real draft from both sides',()=>{
  const spec:ArenaSpec={...defaultArena(),teamSize:1,lanes:1,minutes:5},one=playDraft(spec,9,false),two=playDraft(spec,9,true)
  expect(one).toEqual(playDraft(spec,9,false))
  expect(one.heroes.map(h=>h.hero)).toEqual(createArena(spec,9).units.filter(u=>u.kind==='hero').map(u=>u.hero))
  expect(two.heroes.map(h=>h.hero)).toEqual(one.heroes.map(h=>h.hero).reverse())
})
