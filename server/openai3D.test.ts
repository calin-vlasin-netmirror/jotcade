import { describe, expect, it } from 'vitest'
import { compatibilitySource } from '../src/catalog'
import { checkWorld, isWorldSpec } from '../src/game2d/rules'
import { defaultScene3D, validScene3D } from '../src/game3d/spec'
import { moonlitAdventure } from '../src/game3d/adventure'
import { storyProgress } from '../src/game2d/story'
import { platformBounds } from '../src/game2d/MapEditor'
import { validStages } from '../src/game2d/stages'
import { applyAdventure, prepareAdventure, wantsAdventure } from './openai3D'
import { prepareDiscussion } from './openaiChat'
import { puzzleSample } from '../src/game2d/samples'

const demo=moonlitAdventure()
const plan={
  result:'adventure',title:demo.title,description:demo.description,scene:defaultScene3D,count:15,lives:8,
  audio:'both',shop:true,quests:true,npcChat:true,changes:[],
}
const change={stage:0,name:null,theme:'keep',seconds:null,required:null,width:null,mirror:false,
  enemies:true,moving:true,boss:true,doubleJump:true,dash:true,weapon:'boomerang',powerups:'both'}
const make=(patch:Record<string,unknown>={})=>applyAdventure(prepareAdventure('3D'),{...plan,...patch})

describe('3D generation and editing',()=>{
  it('detects explicit 3D requests, respects opt-outs and resolves build follow-ups',()=>{
    const history=[{role:'user' as const,text:'Vreau un joc 3D'}]
    expect(wantsAdventure('Build the game we just planned.',history)).toBe(true)
    expect(wantsAdventure('add a castle',history)).toBe(true)
    expect(wantsAdventure('change the music',history,true)).toBe(false)
    expect(wantsAdventure('fără 3D')).toBe(false)
    expect(wantsAdventure('2D, not 3D')).toBe(false)
    expect(wantsAdventure('Transformă jocul din 2D în 3D')).toBe(true)
    expect(wantsAdventure('A 3-D platformer')).toBe(true)
    expect(wantsAdventure('Jump and collect 3 diamonds')).toBe(false)
  })
  it('compiles a compact playable starter and sends bounded discussion context',()=>{
    expect(checkWorld(demo)).toEqual({ok:true})
    expect(demo.stages).toHaveLength(15)
    const chat=JSON.parse(prepareDiscussion('What is the hero?',[],demo))
    expect(JSON.parse(chat.input).current.scene3d).toEqual(defaultScene3D)
    expect(chat.store).toBe(false)
    const body=JSON.parse(prepareAdventure('Add a tower',demo).body)
    expect(body.text.format.strict).toBe(true)
    expect(JSON.parse(body.input).current.stages).toHaveLength(15)
    expect(body.input).not.toContain('hero if tick')
  })
  it('expands grouped changes onto each world finale and preserves custom edits',()=>{
    const config=make({changes:[change,{...change,stage:-4,weapon:'blaster'},{...change,stage:15,name:'The rescue'}]})
    expect(config.stages?.filter(s=>s.boss).map(s=>s.world)).toEqual([1,2,3])
    expect(config.stages?.[6].weapon).toBe('blaster')
    expect(config.stages?.[14].name).toBe('The rescue')
    expect(checkWorld(config).ok).toBe(true)
    const next=applyAdventure(prepareAdventure('Switch to first person.',config),{...plan,scene:{...defaultScene3D,camera:'first'}})
    expect(next.stages).toEqual(config.stages)
    expect(JSON.stringify(next.stages)).toBe(JSON.stringify(config.stages))
    expect(next.scene3d?.camera).toBe('first')
    expect(compatibilitySource(next)).toEqual(compatibilitySource(config))
    expect(()=>applyAdventure(prepareAdventure('again',config),plan)).toThrow(/No 3D/)
  })
  it('upgrades platformers without mutating previous releases',()=>{
    const old={...demo}
    delete old.scene3d
    const before=JSON.stringify(old)
    const converted=applyAdventure(prepareAdventure('Convert to 3D',old),plan)
    expect(converted.stages).toEqual(old.stages)
    expect(compatibilitySource(converted)).not.toBe(compatibilitySource(old))
    expect(JSON.stringify(old)).toEqual(before)
    expect(()=>prepareAdventure('Convert to 3D',puzzleSample)).toThrow(/platformer/)
  })
  it('applies a global requested ability even if the provider only enabled it for a final boss',()=>{
    const request=prepareAdventure('Creează un platformer fantasy original numit Lantern Rescue. Vreau 3 niveluri, cer cu lună, erou cavaler, castel, cameră la persoana a treia, double jump și boss la final.')
    const config=applyAdventure(request,{...plan,count:3,changes:[{...change,stage:-2}]})
    expect(config.stages?.map(s=>!!s.doubleJump)).toEqual([true,true,true])
    expect(config.stages?.map(s=>!!s.boss)).toEqual([false,false,true])
    const cosmetic=prepareAdventure('Păstrează nivelurile și gameplay-ul. Schimbă camera la persoana întâi.',config)
    const next=applyAdventure(cosmetic,{...plan,count:3,lives:1,shop:false,changes:[change],scene:{...defaultScene3D,camera:'first',seed:333}})
    expect(compatibilitySource(next)).toEqual(compatibilitySource(config))
    expect(next.scene3d?.camera).toBe('first')
  })
  it('validates the 3D descriptor, count and boss placement even for one-stage maps',()=>{
    const solo=make({count:1,changes:[change]})
    expect(isWorldSpec(solo)).toBe(true)
    expect(isWorldSpec({...solo,scene3d:undefined})).toBe(false)
    expect(solo.stages?.[0].boss).toBe(true)
    expect(()=>prepareAdventure('16 levels in 3D')).toThrow()
    expect(()=>make({changes:[{...change,stage:2}]})).toThrow()
    expect(()=>make({changes:[{...change,stage:2,width:900}]})).toThrow()
    expect(()=>make({changes:[{...change,stage:2,script:'invalid'}]})).toThrow()
  })
  it('keeps camera and style cosmetic while path and seed change progress compatibility',()=>{
    const source=compatibilitySource(demo)
    for(const key of ['route','seed'] as const){
      const scene3d={...defaultScene3D,route:'straight' as const,seed:1}
      expect(compatibilitySource({...demo,scene3d:{...defaultScene3D,[key]:scene3d[key]}})).not.toBe(source)
    }
    expect(compatibilitySource({...demo,scene3d:{...defaultScene3D,style:'cartoon',camera:'first'}})).toBe(source)
  })
  it('stores original OpenAI coin art in the version while keeping saves compatible',()=>{
    const input=prepareAdventure('Redesenează monedele ca niște cristale albastre',demo)
    const art={palette:['#000022','#2288FF','#BBFFFF'],rows:Array(12).fill('..12223321..')}
    expect(input.design).toBe(true)
    const custom=applyAdventure(input,{...plan,coinArt:art})
    expect(custom.coinArt).toEqual(art)
    expect(compatibilitySource(custom)).toEqual(compatibilitySource(demo))
    const edit=applyAdventure(prepareAdventure('first person',custom),{...plan,scene:{...defaultScene3D,camera:'first'}})
    expect(edit.coinArt).toEqual(art)
    expect(()=>applyAdventure(input,{...plan,coinArt:{...art,rows:[]}})).toThrow()
    const original=applyAdventure(prepareAdventure('Use standard coins',custom),{...plan,coinArt:null})
    expect(original.coinArt).toBeUndefined()
  })
  it('rejects invalid scenes, external assets, code, and unsupported generations',()=>{
    for(const patch of [{style:'unknown'},{heroColor:'red'},{camera:'orbit'},{seed:0},{url:'remote'},{script:'run'}]){
      const scene={...defaultScene3D,...patch}
      expect(validScene3D(scene)).toBe(false)
      expect(isWorldSpec({...demo,scene3d:scene})).toBe(false)
      expect(()=>make({scene})).toThrow()
    }
    for(const result of ['rights','unsupported','unsafe'])expect(()=>make({result})).toThrow()
  })
  it('bounds visual map editing on every ledge and mirrored map',()=>{
    for(const stage of demo.stages!)for(const flip of [false,true]){
      const platforms=stage.platforms.map(([x,y]):[number,number]=>[flip?stage.mapWidth!-x:x,y])
      for(let i=0;i<platforms.length;i++){
        const {left,right,top,bottom}=platformBounds({...stage,platforms},i)
        expect(left).toBeLessThanOrEqual(right)
        const changed=demo.stages!.map(s=>s===stage?{...s,platforms:platforms.map((p,j):[number,number]=>i===j?[flip?left:right,flip?top:bottom]:p)}:s)
        expect(validStages(changed)).toBe(true)
      }
    }
  })
  it('derives four endings and trust from completed replay decisions only',()=>{
    const story=(history:number,journal=1,chainJournal=0)=>storyProgress({journal,chainJournal,questHistory:history},3)
    expect(story(1,0).ending).toBe('solitary')
    expect(story(1).ending).toBe('rescue')
    expect(story(4).ending).toBe('explore')
    expect(story(0,1,1).ending).toBe('allies')
    expect(story(1+6*5+36*2,7)).toMatchObject({trust:3,rescue:2,explore:1,ending:'rescue'})
  })
})
