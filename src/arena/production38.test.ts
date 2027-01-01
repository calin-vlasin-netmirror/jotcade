import {describe,it,expect} from 'vitest'
import {defaultArena,validArena} from './spec'
import {artStyles,landscapes,settlements,armorStyles,weapons, type ArenaSpec} from './types'
import {outfit,direction,pruneSlots,paletteFromPixels} from './direction'
import {modulesFor,parseModules} from './studio/modules'
import {frostSpec} from './frostveil/spec'
import {Round} from './frostveil/round'
import {exposure} from './visualCheck'
import {footing,lineFor} from './frostveil/soundstage'
import {breakBridges,crossings} from './bridges'
import {arenaRequest,buildArena} from '../../server/arenaDirector'

const h=frostSpec.customHeroes![0]
const full:ArenaSpec={...frostSpec,modelSlots:{modelHero:h.id},customHeroes:[{...h,design:outfit(h)},...frostSpec.customHeroes!.slice(1)]}

describe('Art direction and validated arena production',()=>{
  it('keeps legacy imports, hero bindings, world rules and all nine styles through export',()=>{
    expect(parseModules(modulesFor(defaultArena()))).toEqual(defaultArena())
    expect(artStyles).toHaveLength(9)
    for(const style of artStyles){
      const spec={...full,art:{...direction(full),style}}
      expect(parseModules(JSON.parse(JSON.stringify(modulesFor(spec))))).toEqual(spec)
    }
    // Titles and stories travel with the heroes.
    const told={...full,cast:{[h.id]:{title:'The Rime Archer',story:'She waits for the clear shot.',face:[33,30]}}} as ArenaSpec
    expect(modulesFor(told)['heroes.json'].cast).toEqual(told.cast)
    expect(modulesFor(told)['match.json']).not.toHaveProperty('cast')
    expect(parseModules(JSON.parse(JSON.stringify(modulesFor(told))))).toEqual(told)
  })
  it('accepts all visual combinations and refuses arbitrary fields and model URLs',()=>{
    for(const weapon of weapons)for(const armor of armorStyles){
      const hero={...h,design:{...outfit(h),weapon,armor}}
      expect(validArena({...full,heroes:[h.id],customHeroes:[hero]})).toBe(true)
    }
    for(const patch of [{scale:NaN},{accent:'url(x)'},{weapon:'script'},{armor:1},{scale:1.201},{cape:'yes'}]){
      const hero={...h,design:{...outfit(h),...patch}}
      expect(validArena({...full,heroes:[h.id],customHeroes:[hero]})).toBe(false)
    }
    for(const modelSlots of [{modelHero:h.id,modelProp:h.id},{modelHero:'unknown'},{src:'https://example.org'}])
      expect(validArena({...full,modelSlots})).toBe(false)
    expect(pruneSlots({...full,heroes:full.heroes.slice(1)}).modelSlots).toBeUndefined()
    for(const patch of [{boss:42},{landscape:'unknown'},{wildlife:1},{palette:'<x>'},{intensity:-1},{texture:'file:'}]){
      expect(validArena({...full,art:{...full.art,...patch}})).toBe(false)
    }
  })
  it('merges partial AI edits with the saved costume and repairs obstructed placements',()=>{
    const request=arenaRequest('Un MOBA cinematic în munți',undefined,[])
    const schema=JSON.parse(request.body).text.format.schema.properties
    expect(schema.art.anyOf[0].properties.style.anyOf[0].enum).toEqual(artStyles)
    const common={supported:true,heroes:[],items:[],terrain:[]}
    const {config,playtest}=buildArena(request,{...common,teamSize:1,lanes:1,
      heroes:[{id:'sol',name:'Sol',role:'mage',color:'#b284ad',appearance:'knight',abilities:['blink','frost','bolt','meteor'],
        design:{armor:'plate',weapon:'sword',accent:'#ae3456',scale:1.05,cape:true}}],
      art:{landscape:'highlands',style:'cinematic',settlement:'village',wildlife:true,boss:true,bridges:true},
      terrain:[{x:85,y:915,kind:'tree'}]})
    expect(playtest.repaired).toBe(true)
    for(const landscape of landscapes)for(const settlement of settlements){
      const next=buildArena(arenaRequest('Mantie nouă',config,[]),{...common,art:{landscape,settlement},
        heroes:[{id:'sol',design:{accent:'#bf47a2',weapon:null},abilities:null}]})
      expect(next.config.arena.customHeroes![0].design).toEqual({...config.arena.customHeroes![0].design,accent:'#bf47a2'})
      expect(next.config.arena.art).toEqual({...config.arena.art,landscape,settlement})
      expect(parseModules(modulesFor(next.config.arena))).toBeDefined()
    }
  })
  it('measures low-contrast frames and avoids boosting a blank webgl target',()=>{
    expect(exposure(new Uint8ClampedArray(200)).blank).toBe(true)
    const data=(v:number)=>new Uint8ClampedArray(Array.from({length:200},(_,i)=>[v+i%17,v+i%17,v+i%17,255]).flat())
    expect(exposure(data(1)).correction).toBeGreaterThan(1)
    expect(exposure(data(220)).correction).toBeLessThan(1)
    expect(exposure(data(90)).correction).toBe(1)
    expect(paletteFromPixels(new Uint8ClampedArray([0,0,0,0,255,34,68,255]))).toBe('#ff2244')
    expect(()=>paletteFromPixels(new Uint8ClampedArray(4))).toThrow()
  })
  it('picks the material underfoot, including a collapsed span, and triggers only relevant hero lines',()=>{
    const g=new Round('vaeli',1,9,frostSpec)
    const t=crossings(g.state.paths)[1],deck={x:t,y:t}
    expect(footing(g.state,deck)).toBe('stone')
    breakBridges(g.state,deck,66)
    expect(footing(g.state,deck)).toBe('ice')
    expect(lineFor(g,{alive:false,level:1,kills:0})).toContain('fight')
    expect(lineFor(g.replay(),{alive:false,level:1,kills:0})).toBe('')
  })
})
