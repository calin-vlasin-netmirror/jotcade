import {describe,it,expect} from 'vitest'
import {defaultArena} from '../src/arena/spec'
import {mapObjects} from '../src/arena/mapEdit'
import {applyLayout,mapLayout,placeNear,readMoves} from '../src/studio3d/battlefield'
import {checkMapPatch,mapContext,mapRequest,prepareMap} from './battlefieldEdit'

describe('Battlefield edits through the scene assistant',()=>{
  const spec={...defaultArena(),startingGold:500}
  const req={layout:mapLayout(spec),selected:'tower-0-1'}
  const move={op:'move',id:req.selected,kind:'rock',x:380,y:620}
  it('sends just the selected map and available IDs for a Romanian request',()=>{
    const ctx=mapContext(spec,req)
    expect(ctx.arena.startingGold).not.toBe(spec.startingGold)
    const payload=JSON.stringify(prepareMap(ctx,'Mută turnul la 380, 620').body)
    expect(payload).toContain('Mută turnul')
    expect(payload).toContain('tower-0-1')
    expect(payload).not.toMatch(/heroes|startingGold|modelSlots/)
    const patch=checkMapPatch(ctx.arena,{changes:[move]})
    const {arena,focus}=applyLayout(spec,readMoves(patch,mapObjects(spec)))
    expect(focus).toBe(req.selected)
    expect(arena.startingGold).toBe(500)
    expect(arena.mapEdits?.[focus]).toEqual({x:380,y:620})
    expect(mapContext(spec,{...req,layout:mapLayout(arena)}).arena.mapEdits).toEqual(arena.mapEdits)
    expect(mapObjects(spec).find(o=>o.id===focus)?.x).not.toBe(380)
  })
  it('rejects nonexistent targets, scripts, coordinate errors, wrong team and rule changes',()=>{
    for(const bad of [{op:'code'},{x:1001},{x:null},{x:902,y:140},{id:'missing'},{op:'remove'}])
      expect(()=>checkMapPatch(spec,{changes:[{...move,...bad}]})).toThrow()
    expect(mapRequest({...req,layout:{terrain:[],heroes:[]}})).toBe(false)
    expect(()=>mapContext(spec,{...req,selected:'fake'})).toThrow()
    expect(()=>checkMapPatch(spec,{changes:[move,move]})).toThrow()
  })
  it('adds a usable feature near the selection and preserves selection as it moves',()=>{
    for(const kind of ['rock','camp','tree','shop'] as const){
      const {arena,focus}=applyLayout(spec,[placeNear(spec,kind)])
      const selected=mapObjects(arena).find(o=>o.id===focus)!
      expect(selected.kind).toBe(kind)
      expect(applyLayout(arena,[{op:'remove',id:focus}]).arena.terrain).toEqual([])
    }
  })
})
