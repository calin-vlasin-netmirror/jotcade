import {describe,it,expect} from 'vitest'
import {editMap,mapObjects,mapIssue,settleMap,withRoads} from './mapEdit'
import {defaultArena,validArena} from './spec'
import {arenaMap,arenaBases,homeBase,inShop,sq,lineClear,viewArena} from './world'
import {networkView} from '../../server/staging/arenaWire'
import {createArena,spawnWave} from './units'
import {stepArena} from './simulation'
import {frostSpec,draftFrost} from './frostveil/spec'
import {ARENA_ENGINE,initializeRoom,update,delta,pack,unpack} from './net/protocol'
import {modulesFor,parseModules} from './studio/modules'
import {landscapes,type ArenaSpec} from './types'
import {crossings} from './bridges'

const move=(spec:ArenaSpec,id:string,x:number,y:number)=>editMap(spec,{op:'move',id,x,y})
const wire=<T>(data:T):T=>JSON.parse(JSON.stringify(data))
describe('Native Frostveil map edits',()=>{
  it('matches every structure and terrain feature from all presets without changing legacy layouts',()=>{
    for(const landscape of landscapes)for(const lanes of [1,2,3] as const){
      const spec={...defaultArena(),lanes,art:{...frostSpec.art!,landscape}}
      expect(mapIssue({...spec,mapEdits:{}}),landscape+' '+lanes).toBeUndefined()
      const objects=mapObjects(spec),state=createArena(spec,947)
      expect(new Set(objects.map(o=>o.id)).size).toBe(objects.length)
      expect(objects).toHaveLength(2+2*lanes+state.terrain.length+state.paths.reduce((n,p)=>n+p.length-2,0))
      for(const u of state.units.filter(u=>u.kind==='core'||u.kind==='tower')){
        expect(objects.some(o=>o.kind===u.kind&&sq(o,u)===0)).toBe(true)
      }
      expect(createArena({...spec,mapEdits:{}},947)).toEqual({...state,spec:{...spec,mapEdits:{}}})
    }
  })
  it('moves an actual Frostveil tower and lane through private save, module export and network frames',()=>{
    const tower=move(frostSpec,'tower-0-1',380,620)
    const spec=move(tower,'waypoint-1-1',510,510)
    expect(validArena(wire(spec))).toBe(true)
    expect(parseModules(wire(modulesFor(spec)))).toEqual(spec)
    expect(modulesFor(spec)['map.json'].mapEdits).toEqual(spec.mapEdits)
    expect(frostSpec.mapEdits).toBeUndefined()
    expect(tower.mapEdits?.['waypoint-1-1']).toBeUndefined()
    const solo=draftFrost('vaeli',1,42,spec)
    expect(solo.units.find(u=>u.kind==='tower'&&u.lane===1&&u.team===0)).toMatchObject({x:380,y:620})
    expect(crossings(solo.paths)[1]).toBe(510)
    const room=initializeRoom(wire(spec),42,{0:'vaeli'},ARENA_ENGINE)
    const snapshot=()=>networkView(viewArena(room,0),0)
    const first=wire(snapshot())
    for(let step=0;step<60;step++)stepArena(room)
    const client=update(first,unpack(wire(pack(delta(first,snapshot())))))
    expect(client.paths).toEqual(solo.paths)
    expect(client.spec.mapEdits).toEqual(spec.mapEdits)
    expect(client.units.find(u=>u.kind==='tower'&&u.lane===1&&u.team===0)).toMatchObject({x:380,y:620})
    expect(room.units.every(u=>Number.isFinite(u.x+u.y))).toBe(true)
  })
  it('keeps chosen routes, names and rules in the exported files',()=>{
    const spec=withRoads({...frostSpec,names:{blue:'Rangers',boss:'Old Tusk'},rules:{...frostSpec.rules,towersPerLane:2}},['bottom','top',[{x:500,y:500}]])
    expect(spec.roads).toEqual(['top',[{x:500,y:500}],'bottom'])
    const files=modulesFor(spec)
    expect(files['map.json'].roads).toEqual(spec.roads)
    expect(files['match.json'].names).toEqual(spec.names)
    expect(parseModules(wire(files))).toEqual(spec)
  })
  it('updates every spawn, lane endpoint, shop, respawn and wave origin with a moved core',()=>{
    const spec=move(frostSpec,'core-0',95,905)
    const state=initializeRoom(spec,10,{0:'vaeli'},ARENA_ENGINE),hero=state.units[0]
    const home={x:95,y:905}
    expect(arenaBases(spec)[0]).toEqual(home)
    expect(homeBase(state,0)).toEqual(home)
    for(const p of state.paths)expect(p[0]).toEqual(home)
    expect(state.units.find(u=>u.team===0&&u.kind==='core')).toMatchObject(home)
    expect(sq(hero,home)).toBeCloseTo(38**2)
    Object.assign(hero,{x:195,y:905})
    expect(inShop(state,hero)).toBe(true)
    Object.assign(hero,{x:500,y:500,hp:0,respawn:.5})
    stepArena(state)
    expect(sq(hero,home)).toBeCloseTo(38**2)
    spawnWave(state)
    const wave=state.units.filter(u=>u.kind==='creep'&&u.team===0)
    expect(wave.length).toBeGreaterThan(0)
    expect(wave.every(u=>sq(home,u.home)<85**2)).toBe(true)
  })
  it('removes defaults and authored overlaps, adds active shops, occluders, and moves actual camp spawns',()=>{
    const camp=mapObjects(frostSpec).find(t=>t.id==='camp-265-435')!
    const moved=move(frostSpec,camp.id,46,588)
    expect(createArena(moved,0).units.some(u=>u.kind==='neutral'&&u.x===46&&u.y===588)).toBe(true)
    expect(arenaMap(moved).terrain.some(t=>sq(t,camp)===0)).toBe(false)
    const gone=editMap(moved,{op:'remove',id:'camp-46-588'})
    const withShop=editMap(gone,{op:'add',kind:'shop',x:46,y:588})
    const state=createArena(withShop,0)
    Object.assign(state.units[0],{x:46,y:588})
    expect(inShop(state,state.units[0])).toBe(true)
    const stock=defaultArena(),tree=mapObjects(stock).find(o=>o.kind==='tree')!
    const cleared=editMap(stock,{op:'remove',id:tree.id})
    expect(mapObjects(cleared).some(t=>t.id===tree.id)).toBe(false)
    const rock=editMap(cleared,{op:'add',kind:'rock',x:tree.x,y:tree.y})
    expect(lineClear(createArena(rock,0),{x:tree.x-20,y:tree.y},{x:tree.x+20,y:tree.y})).toBe(false)
  })
  it('gives up only those positions made by hand that no longer fit after a change',()=>{
    const moved=(mapEdits:ArenaSpec['mapEdits'])=>{
      const spec:ArenaSpec={...defaultArena(),lanes:2,terrain:[],mapEdits}
      expect(validArena(spec)).toBe(true)
      return spec
    }
    const three=settleMap({...moved({'tower-0-1':{x:610,y:896},'waypoint-0-1':{x:109,y:335}}),lanes:3})
    expect(three.mapEdits).toEqual({'waypoint-0-1':{x:109,y:335}})
    const one=settleMap({...moved({'tower-0-0':{x:134,y:420},'waypoint-0-2':{x:133,y:220}}),lanes:1})
    expect(one.mapEdits).toBeUndefined()
    for(const spec of [three,one])expect(validArena(spec)).toBe(true)
    const same=moved({'tower-0-0':{x:104,y:386}})
    expect(settleMap(same)).toEqual(same)
    // Scenery in the way moves on its own, so a tower never makes room for it.
    const blocked:ArenaSpec={...same,terrain:[{kind:'rock',x:104,y:386}]}
    expect(mapIssue(blocked)).toBeDefined()
    expect(settleMap(blocked)).toEqual(blocked)
  })
  it('rejects untrusted, blocked or stale layout overrides before the game runs',()=>{
    const before=wire(frostSpec)
    for(const mapEdits of [null,[],42,{'tower-0-4':{x:140,y:120}},{'core-0':{x:180,y:820,path:1}},
      {'core-1':{x:900,y:NaN}},{'waypoint-1-4':{x:190,y:190}},{'tower-0-1':{x:899,y:100}},
      {'waypoint-0-1':{x:85,y:915}},{'waypoint-1-1':{x:332,y:574}}]){
      expect(validArena({...frostSpec,mapEdits})).toBe(false)
    }
    expect(()=>move(frostSpec,'core-0',900,140)).toThrow(/side/)
    expect(()=>move(frostSpec,'tower-0-1',30,30)).toThrow(/lane/)
    expect(()=>move(frostSpec,'tree-12-12',190,320)).toThrow(/available/)
    expect(()=>editMap(frostSpec,{op:'remove',id:'core-0'})).toThrow(/only be moved/)
    expect(()=>editMap(frostSpec,{op:'add',kind:'rock',x:500,y:500})).toThrow(/space/)
    expect(frostSpec).toEqual(before)
  })
})
