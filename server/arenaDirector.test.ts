import {describe,expect,it} from 'vitest'
import {arenaChat,arenaRequest,buildArena} from './arenaDirector'
import {arenaPrompt,arenaSummary,arenaWorld,simulationCount} from '../src/arena/project'
import {compatibilitySource} from '../src/catalog'
import {checkWorld,isWorldSpec} from '../src/game2d/rules'
import {modulesFor,parseModules} from '../src/arena/studio/modules'
import {suggestStudioEngine,turnBody} from '../src/studioChat'
import {getHero} from '../src/arena/catalog'
import {arenaMap} from '../src/arena/world'
import {appearances} from '../src/arena/types'

const fresh=arenaRequest('Un MOBA original',undefined,[])
const result={supported:true,heroes:[],items:[],terrain:[],title:'Underfall',teamSize:2,minutes:8,theme:'neon',rules:{creeps:5,goldRate:120}}
const hero={id:'cove',name:'Cove',color:'#4888DD',role:'mage',hp:710,damage:50,mana:300,
  abilities:['stun','blink','shield','meteor'].map((kind,i)=>({kind,name:'Reef '+i,power:75,cooldown:5}))}
const item={id:'shell',name:'Abalone',color:'#EEFFFF',cost:720,recipe:['armor-1'],stat:'armor',amount:22,active:'shield'}
describe('Arena director',()=>{
  it('only launches explicitly sized balance experiments when no edits were requested',()=>{
    expect(simulationCount('Simulează 100 de meciuri și verifică echilibrul')).toBe(100)
    expect(simulationCount('Run 10 bot matches')).toBe(10)
    expect(simulationCount('Run 1000 games')).toBe(0)
    expect(simulationCount('Run 10 games and change my hero')).toBe(0)
  })
  it('routes new auto and existing games, preserving explicit non-MOBA formats',()=>{
    expect(turnBody('id',0,'build','Un MOBA 5v5')).toMatchObject({format:'arena',dimension:'creative'})
    expect(turnBody('id',0,'build','MOBA',undefined,'creative','fps')).toMatchObject({format:'fps'})
    expect(turnBody('id',0,'build','Build a garden puzzle').dimension).toBeUndefined()
  })
  it('recognizes a long 3D arena brief from Auto and 3D, even when ordinary route hints compete',()=>{
    const text='Vreau ceva ca Frostveil, dar în deșert, cu reguli personalizate. '+'Eroi cu puteri diferite. '.repeat(24)
    for(const dimension of ['auto','creative','3d'] as const){
      expect(suggestStudioEngine(text,dimension,'auto')?.format).toBe('arena')
      for(const action of ['build','discuss','plan'] as const)
        expect(turnBody('id',0,action,text,undefined,dimension)).toMatchObject({dimension:'creative',format:'arena'})
    }
    expect(turnBody('id',0,'build',text,undefined,'2d').dimension).toBe('2d')
    expect(turnBody('id',0,'build',text,undefined,'creative','3d').format).toBe('3d')
    expect(arenaPrompt('4 contra 4, două culoare cu turnuri și eroi')).toBe(true)
    expect(arenaPrompt('3 vs 3 heroes attacking the enemy core')).toBe(true)
    expect(arenaPrompt('Nu vreau un MOBA, fă un joc de curse')).toBe(false)
    expect(arenaPrompt('4v4 arena FPS on a moon base')).toBe(false)
  })
  it('gives OpenAI a schema with no private notes, and produces a brief',()=>{
    const data=JSON.parse(fresh.body)
    expect(data.text.format).toMatchObject({strict:true,name:'jotcade_arena_v1'})
    expect(JSON.parse(data.input).current.teamSize).toBe(5)
    const schema=data.text.format.schema.properties
    expect(schema.heroes.maxItems).toBe(10)
    expect(schema.heroes.items.properties.appearance.anyOf[0].enum).toEqual(appearances)
    expect(schema.weather.anyOf[0].enum).toContain('ash')
    expect(schema.timeOfDay.anyOf[0].enum).toContain('dynamic')
    expect(data.instructions).toContain('Shatter')
    const brief=JSON.parse(arenaChat('Plan',arenaWorld(),[],true))
    expect(brief.text.format.name).toBe('jotcade_plan_v1')
  })
  it('deploys a complete custom team draft, preserves a large design in context and patches one spell',()=>{
    const lineup=appearances.slice(0,10).map((appearance,i)=>({
      id:'unit'+i,name:'Vanguard '+i,role:['warden','ranger','support','mage','assassin'][i%5],appearance,
      color:'#4071ad',hp:null,mana:null,damage:null,range:null,armor:null,attackSpeed:null,speed:null,
      abilities:['poison','dash','frost','meteor']
    }))
    const {config}=buildArena(fresh,{...result,heroes:lineup,items:[item],teamSize:5,lanes:3,weather:'sparks',timeOfDay:'night'})
    expect(checkWorld(config).ok).toBe(true)
    expect(config.arena.heroes).toEqual(lineup.map(h=>h.id))
    expect(config.arena.customHeroes?.map(h=>h.appearance)).toEqual(appearances.slice(0,10))
    expect(getHero(config.arena,'unit0')?.abilities[3]).toMatchObject({kind:'meteor',target:'point',power:320,cooldown:22})
    expect(parseModules(JSON.parse(JSON.stringify(modulesFor(config.arena))))).toEqual(config.arena)
    const edit='Modifică doar vraja de ploaie de foc a primului erou'
    const history=Array.from({length:6},()=>({role:'user' as const,text:'zăpadă '.repeat(310)}))
    const chat=JSON.parse(arenaChat(edit,config,history,false))
    expect(JSON.parse(chat.input).current.customHeroes).toHaveLength(10)
    const req=arenaRequest(edit,config,history)
    const {config:next}=buildArena(req,{supported:true,items:[],terrain:[],weather:null,timeOfDay:null,
      heroes:[{id:'unit0',role:null,appearance:null,abilities:['poison','dash','frost',
        {name:'Rain of fire',kind:'meteor',range:189,radius:98,mana:85,cooldown:19.5,power:null}]}]})
    const expected=structuredClone(config.arena)
    Object.assign(expected.customHeroes![0].abilities[3],{name:'Rain of fire',range:189,radius:98,mana:85,cooldown:19.5})
    expect(next.arena).toEqual(expected)
  })
  it('supports two lanes, 4v4 and a cosmetic-only change to a single hero',()=>{
    const {config}=buildArena(fresh,{...result,teamSize:4,lanes:2,weather:'rain',timeOfDay:'dusk',
      difficulty:'hard',heroes:[{...hero,appearance:'dragon',attackSpeed:1.25,speed:61,armor:35,range:50}]})
    expect(config.arena).toMatchObject({teamSize:4,lanes:2,weather:'rain',timeOfDay:'dusk',difficulty:'hard'})
    expect(config.arena.heroes[0]).toBe('cove')
    const req=arenaRequest('Schimbă armura dragonului',config,[])
    const {config:next}=buildArena(req,{supported:true,heroes:[{id:'cove',appearance:'knight',abilities:null}],items:[],terrain:[]})
    expect(getHero(next.arena,'cove')).toEqual({...getHero(config.arena,'cove'),appearance:'knight'})
    expect(arenaSummary(next.title,next.arena,config.arena)).toMatch(/4v4 · 2 lanes.*rain · dusk.*Updated heroes · Cove/)
  })
  it('compiles heroes, roles, skills, gear and rule overrides into a playable project',()=>{
    const {config,playtest}=buildArena(fresh,{...result,heroes:[hero],items:[item]})
    expect(isWorldSpec(config)).toBe(true)
    expect(checkWorld(config).ok).toBe(true)
    expect(config.arena.heroes).toContain('cove')
    expect(getHero(config.arena,'cove')?.abilities[3]).toMatchObject({target:'point',kind:'meteor'})
    expect(config.arena.customItems?.[0]).toMatchObject(item)
    expect(config.arena.rules).toEqual(result.rules)
    expect(playtest.ticks).toBeGreaterThan(0)
    expect(playtest.won).toBe(false)
    expect(parseModules(JSON.parse(JSON.stringify(modulesFor(config.arena))))).toEqual(config.arena)
  })
  it('keeps unrelated data on edits and separates appearance from game rules',()=>{
    const {config}=buildArena(fresh,result)
    const req=arenaRequest('forest',config,[])
    const next=buildArena(req,{...result,theme:'forest',minutes:null,teamSize:null,rules:null})
    expect(next.config.arena).toEqual({...config.arena,theme:'forest'})
    expect(compatibilitySource(config)).toEqual(compatibilitySource(next.config))
    expect(compatibilitySource(config)).not.toEqual(compatibilitySource(arenaWorld()))
    expect(()=>buildArena(req,result)).toThrow(/No change/)
  })
  it('relocates a blocked feature to a walkable map without moving an existing one',()=>{
    const {config,playtest}=buildArena(fresh,{...result,terrain:[{kind:'tree',x:500,y:500}]})
    expect(playtest.repaired).toBe(true)
    expect(arenaMap(config.arena).terrain).toContain(config.arena.terrain[0])
  })
  it('constrains model colors and ids and reports which arena module failed without exposing its contents',()=>{
    const data=JSON.parse(fresh.body)
    const properties=data.text.format.schema.properties.heroes.items.properties
    expect(new RegExp(properties.id.pattern).test('Azūr!')).toBe(false)
    expect(new RegExp(properties.design.anyOf[0].properties.accent.anyOf[0].pattern).test('#11AABB')).toBe(true)
    expect(data.instructions).toContain('art.boss')
    for(const [issue,extra] of Object.entries({
      arena_request:{supported:false},arena_roster:{heroes:[hero,hero]},arena_hero:{heroes:[{...hero,design:{accent:'#abc'}}]},
      arena_item:{items:[{...item,cost:25}]},arena_map:{weather:'tornado'}
    }))expect(()=>buildArena(fresh,{...result,...extra})).toThrow(expect.objectContaining({issue}))
  })
  it('rejects cross-engine documents, unsupported patches and unsafe module imports',()=>{
    expect(isWorldSpec({...arenaWorld(),creative:{}})).toBe(false)
    expect(isWorldSpec({...arenaWorld(),audio:{}})).toBe(false)
    for(const extra of [{supported:false},{teamSize:6},{lanes:4},{weather:'tornado'},{timeOfDay:'midnight'},
      {heroes:[hero,hero]},{heroes:[{...hero,appearance:'tank'}]},{heroes:[{...hero,abilities:['bolt','drain','stun','teleport']}]},
      {items:[{...item,cost:25}]},{rules:{creeps:500}},{terrain:[{kind:'tree',x:2000,y:44}]}])
      expect(()=>buildArena(fresh,{...result,...extra})).toThrow()
    const files=modulesFor(arenaWorld().arena)
    expect(parseModules({...files,code:'unsafe'})).toBeUndefined()
    expect(parseModules({...files,'map.json':{...files['map.json'],heroes:['cove']}})).toBeUndefined()
  })
})
