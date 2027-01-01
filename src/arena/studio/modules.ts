import type {ArenaSpec} from '../types'
import {validArena} from '../spec'
import {arenaMap} from '../world'
export function modulesFor(spec:ArenaSpec){
  const {heroes,customHeroes=[],cast,customItems=[],terrain,removed=[],mapEdits,roads,theme,lanes,...settings}=spec
  return {'match.json':settings,'map.json':{theme,lanes,terrain,removed,...(mapEdits?{mapEdits}:{}),...(roads?{roads}:{})},'heroes.json':{heroes,customHeroes,...(cast?{cast}:{})},'shop.json':{customItems}}
}
export type ModuleName=keyof ReturnType<typeof modulesFor>
export function parseModules(files:unknown){
  if(!files||typeof files!=='object'||Array.isArray(files))return
  const keys=['match.json','map.json','heroes.json','shop.json'] as const
  if(Object.keys(files).length!==keys.length)return
  const spec:Record<string,unknown>=Object.create(null)
  for(const k of keys){
    if(!Object.hasOwn(files,k))return
    const m=(files as Record<string,unknown>)[k]
    if(!m||typeof m!=='object'||Array.isArray(m))return
    for(const [field,val] of Object.entries(m)){
      if(Object.hasOwn(spec,field))return
      spec[field]=val
    }
  }
  if(!validArena(spec))return
  const expected=modulesFor(spec)
  if(!keys.every(k=>Object.keys((files as Record<string,object>)[k]).every(f=>Object.hasOwn(expected[k],f))))return
  const placed=arenaMap(spec).terrain
  if(!spec.terrain.every(t=>placed.includes(t)))return
  if(!spec.customHeroes?.length)delete spec.customHeroes
  if(!spec.customItems?.length)delete spec.customItems
  if(!spec.removed?.length)delete spec.removed
  return spec
}
