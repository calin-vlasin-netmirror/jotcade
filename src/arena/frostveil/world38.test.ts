import {describe,expect,it} from 'vitest'
import {createArena} from '../units'
import {defaultArena} from '../spec'
import {arenaMap,viewArena,walk,weatherSpeed} from '../world'
import {resolveBursts} from '../combat'
import {breakBridges,bridgeTicks,crossings,riverSpeed} from '../bridges'
import {landscapes,type ArtDirection} from '../types'
import {imprint} from './terrainLife'
import {Sculpture} from './modelGeometry'
import {bastion} from './modelFort'
import {Group,InstancedMesh,Matrix4} from 'three'
import {villagers} from './terrainVillagers'
import {tunnelGates,gateAt} from '../tunnels'
import {Round} from './round'
import {stepArena} from '../simulation'

const art:ArtDirection={landscape:'crossing',settlement:'citadel',style:'cinematic',wildlife:true,
  intensity:70,palette:'#67deff',bridges:true,weatherEffects:true}
function world(){
  const s=createArena({...defaultArena(),heroes:['vega'],art},28)
  s.advanced={}
  return s
}
describe('Arena relief and living environments',()=>{
  it('builds twelve different networks with equal approaches, traversable crossings, shops and camps',()=>{
    const plans=new Set<string>()
    for(const landscape of landscapes)for(const lanes of [1,2,3] as const){
      const {paths,terrain}=arenaMap({...defaultArena(),lanes,art:{...art,landscape}})
      plans.add(JSON.stringify(paths))
      const spans=crossings(paths)
      expect(spans.filter(t=>t>0)).toHaveLength(lanes)
      expect(terrain.filter(t=>t.kind==='camp'),landscape).toHaveLength(4)
      expect(terrain.filter(t=>t.kind==='shop'),landscape).toHaveLength(2)
      for(const [lane,path] of paths.entries()){
        const lengths=path.slice(1).map((p,k)=>Math.hypot(p.x-path[k].x,p.y-path[k].y))
        expect(lengths).toEqual([...lengths].reverse())
        expect(spans[lane]+spans[paths.length-1-lane]).toBeCloseTo(1000)
        expect(terrain.every(p=>Math.hypot(p.x-spans[lane],p.y-spans[lane])>=31)).toBe(true)
      }
    }
    expect(plans.size).toBe(12)
  })
  it('meteor landing opens a slow ford, preserves dry shoulders and restores the deck on a fixed tick',()=>{
    const s=world()
    const x=500,y=500
    s.advanced!.bursts=[{x,y,start:0,until:5,from:0,team:0,kind:'meteor',slot:0,radius:78,power:70}]
    const units=new Map(s.units.map(u=>[u.id,u]))
    resolveBursts(s,units)
    expect(riverSpeed(s,{x,y})).toBe(1)
    s.tick=5
    resolveBursts(s,units)
    expect(riverSpeed(s,{x,y})).toBe(.47)
    expect(riverSpeed(s,{x:x-14,y:y-14})).toBe(1)
    expect(viewArena(s,0).advanced?.spans).toEqual([0,5+bridgeTicks,0])
    const checkpoint=JSON.parse(JSON.stringify(s))
    checkpoint.tick+=bridgeTicks
    expect(riverSpeed(checkpoint,{x,y})).toBe(1)
    s.advanced=undefined
    expect(riverSpeed(s,{x,y})).toBe(.88)
  })
  it('marches through the side route in both directions without stalling',()=>{
    for(const side of [-1,1]){
      const s=world()
      const u=s.units[side===1?0:5]
      u.lane=1;u.x=500-45*side;u.y=500+45*side
      breakBridges(s,{x:500,y:500},30)
      let diverted=false
      for(let i=0;i<50;i++){
        s.tick++
        walk(s,u,{x:500+51*side,y:500-51*side})
        if(Math.abs(u.x-u.y)<10&&Math.abs(u.x+u.y-1000)>20)diverted=true
      }
      expect(diverted).toBe(true)
      expect(side*(u.x-u.y)).toBeGreaterThan(80)
    }
  })
  it('keeps legacy rules unchanged and applies bad weather only away from roads',()=>{
    const s=world(),p={x:320,y:320}
    s.spec.weather='rain'
    expect(weatherSpeed(s,p)).toBeLessThan(1)
    expect(weatherSpeed(s,{x:425,y:575})).toBe(1)
    s.spec.weather='clear'
    expect(weatherSpeed(s,p)).toBe(1)
    s.spec.art=undefined
    breakBridges(s,{x:500,y:500},78)
    expect(s.advanced?.spans).toBeUndefined()
  })
  it('leaves alternating tracks without drawing a trail across teleports',()=>{
    const start=imprint(undefined,{x:1,y:1},0)!
    const left=imprint(start,{x:1,y:10},1)!
    expect(left.side).toBe(-start.side)
    expect(left.dz).toBe(1)
    expect(imprint(left,{x:2,y:10},2)).toBe(left)
    expect(imprint(left,{x:2,y:500},3)).toMatchObject({dx:0,dz:0})
  })
  it('batches faction-specific fortress details into finite indexed geometry',()=>{
    const shape=(team:number)=>{
      const sculpture=new Sculpture()
      bastion(sculpture,0x33ccff,true,team,world().spec)
      const model=sculpture.finish()
      expect(model.attributes.position.array.every(Number.isFinite)).toBe(true)
      expect(model.index!.count/3).toBeLessThan(5000)
      const buffer=model.attributes.position.array
      model.dispose()
      return buffer
    }
    expect(shape(0)).not.toEqual(shape(1))
  })
  it('changes the watch patrol and the forge shift at dusk without adding combatants',()=>{
    const state=world(),group=new Group(),before=structuredClone(state.units)
    const crew=villagers(group,state)
    expect(group.children).toHaveLength(2)
    const smith=group.getObjectByName('Forge crew') as InstancedMesh
    const watch=group.getObjectByName('Keep watch') as InstancedMesh
    expect(smith.count).toBe(2)
    expect(watch.count).toBe(4)
    const day=new Matrix4(),night=new Matrix4(),patrol=new Matrix4()
    crew.animate(0,1)
    smith.getMatrixAt(0,day)
    watch.getMatrixAt(1,patrol)
    state.tick++
    crew.animate(.1,0)
    smith.getMatrixAt(0,night)
    expect(night.elements[14]).toBeLessThan(day.elements[14]-17)
    watch.getMatrixAt(1,night)
    expect(night.equals(patrol)).toBe(false)
    expect(state.units).toEqual(before)
    crew.dispose()
  })
  it('travels to the opposite gate by click, clears the order and replays the same route',()=>{
    const spec={...defaultArena(),art:{...art,landscape:'valley' as const}}
    const game=new Round(spec.heroes[0],1,981,spec)
    const [a,b]=tunnelGates(spec)
    expect(a.x+b.x).toBe(1000)
    expect(a.y+b.y).toBe(1000)
    game.order({x:a.x-10,y:a.y+4})
    for(let i=0;i<250&&game.me.x<900;i++)game.advance()
    expect(game.me).toMatchObject({x:b.x-22,y:b.y,goal:null})
    game.advance()
    expect(game.me.x).toBeGreaterThan(900)
    game.order(b)
    for(let i=0;i<20&&game.me.x>100;i++)game.advance()
    expect(game.me).toMatchObject({x:a.x+22,y:a.y,goal:null})
    const replay=game.replay()
    for(let i=0;i<game.state.tick;i++)replay.advance()
    expect(replay.state).toEqual(game.state)
  })
  it('keeps classic games untouched and respects custom scenery at potential gates',()=>{
    const spec={...defaultArena(),art:{...art,settlement:'ruins' as const}}
    const gates=tunnelGates(spec)
    expect(gates).toHaveLength(2)
    const custom={...spec,terrain:[{...gates[0],kind:'rock' as const}]}
    expect(tunnelGates(custom)[0].y).not.toBe(gates[0].y)
    const classic=createArena(spec,1,{0:spec.heroes[0]})
    expect(gateAt(classic,gates[0])).toBeUndefined()
    Object.assign(classic.units[0],gates[0])
    stepArena(classic,{0:{move:gates[0]}})
    expect(classic.units[0].x).toBe(gates[0].x)
    expect(tunnelGates(defaultArena())).toHaveLength(0)
  })
})
