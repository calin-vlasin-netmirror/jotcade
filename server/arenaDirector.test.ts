import {describe,expect,it} from 'vitest'
import {arenaChat,arenaRequest,buildArena,completeAnswer,wishes} from './arenaDirector'
import {arenaPrompt,arenaSummary,arenaWorld,simulationCount} from '../src/arena/project'
import {compatibilitySource} from '../src/catalog'
import {checkWorld,isWorldSpec} from '../src/game2d/rules'
import {modulesFor,parseModules} from '../src/arena/studio/modules'
import {suggestStudioEngine,turnBody} from '../src/studioChat'
import {getHero,heroes} from '../src/arena/catalog'
import {arenaMap,towersPerLane} from '../src/arena/world'
import {withoutTower} from '../src/arena/mapEdit'
import {defaultArena,validArena} from '../src/arena/spec'
import {appearances,roadNames} from '../src/arena/types'
import type {PreviewError} from './openai'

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
    // A painted hero with an own 3D model fights like before, so records and rankings go on.
    const dressed={...config,arena:{...config.arena,modelSlots:{modelHero:'cove'},cast:{cove:{title:'Keeper of the Tide',story:'He waits for the ebb.'}}}}
    expect(compatibilitySource(dressed)).toBe(compatibilitySource(config))
    expect(compatibilitySource({...dressed,arena:{...dressed.arena,towerPower:dressed.arena.towerPower+5}})).not.toBe(compatibilitySource(config))
    expect(()=>buildArena(req,result)).toThrow(/No change/)
  })
  it('gives each lane the requested route and keeps the game playable',()=>{
    const {config}=buildArena(fresh,{...result,rules:[],lanes:3,roads:['bottom','diagonal','top'],bends:[]})
    expect(config.arena.roads).toEqual(['top','diagonal','bottom'])
    expect(checkWorld(config).ok).toBe(true)
    // An existing game with moved bends and towers, as in the Studio.
    const moved=structuredClone(config)
    moved.arena.mapEdits={'core-0':{x:110,y:890},'waypoint-0-1':{x:120,y:300}}
    expect(validArena(moved.arena)).toBe(true)
    const req=arenaRequest('un singur lane șerpuit',moved,[])
    const {config:next}=buildArena(req,{supported:true,heroes:[],items:[],terrain:[],roads:['winding'],bends:[]})
    expect(next.arena).toMatchObject({lanes:1,roads:['winding'],mapEdits:{'core-0':{x:110,y:890}}})
    expect(Object.keys(next.arena.mapEdits!)).toHaveLength(1)
    // A lane drawn by hand replaces just that lane.
    const {config:drawn}=buildArena(arenaRequest('x',config,[]),{supported:true,heroes:[],items:[],terrain:[],roads:null,
      bends:[{lane:1,points:[{x:150,y:420},{x:240,y:240},{x:420,y:150}]}]})
    expect(drawn.arena.roads).toEqual([[{x:150,y:420},{x:240,y:240},{x:420,y:150}],'diagonal','bottom'])
    // Fewer lanes without a route follow the landscape again.
    const {config:fewer}=buildArena(arenaRequest('x',config,[]),{supported:true,heroes:[],items:[],terrain:[],lanes:2,roads:null,bends:[]})
    expect(fewer.arena.roads).toBeUndefined()
    expect(fewer.arena.lanes).toBe(2)
    // Two routes through the middle of the map cannot stand together, so one moves aside.
    const roads=(list:string[])=>buildArena(fresh,{...result,rules:[],roads:list,bends:[]}).config.arena
    expect(roads(['diagonal','winding'])).toMatchObject({lanes:2,roads:['diagonal','windingBottom']})
    for(const list of [['winding','winding','winding'],['windingTop','winding','windingBottom']])
      expect(roads(list)).toMatchObject({lanes:3,roads:['windingTop','winding','windingBottom']})
  })
  it('moves scenery out of the way of a new route or an extra tower',()=>{
    const {config}=buildArena(fresh,{...result,rules:[],lanes:2,terrain:[{kind:'rock',x:480,y:560},{kind:'shop',x:330,y:640}]})
    const {config:next,playtest}=buildArena(arenaRequest('x',config,[]),{supported:true,heroes:[],items:[],terrain:[],
      roads:['top','diagonal','bottom'],rules:[{name:'towersPerLane',value:3}]})
    expect(next.arena.terrain).toHaveLength(2)
    expect(playtest.repaired).toBe(true)
    expect(towersPerLane(next.arena)).toBe(3)
    expect(validArena(next.arena)).toBe(true)
  })
  it('removes a tower from every lane of a finished game and says so',()=>{
    const {config}=buildArena(fresh,{...result,lanes:3,teamSize:5,rules:[{name:'towersPerLane',value:3},{name:'towerHp',value:1800}],heroes:[hero],items:[item]})
    const request=arenaRequest('scoate câte un turn din mijloc de pe fiecare linie',config,[])
    expect(JSON.parse(JSON.parse(request.body).input).current.rules.towersPerLane).toBe(3)
    const {config:next,playtest}=buildArena(request,{supported:true,heroes:[],items:[],terrain:[],rules:[{name:'towersPerLane',value:2}],
      wishes:[{want:'un turn mai puțin pe linie',in:'match',heroes:[]}]})
    expect(next.arena).toEqual({...config.arena,rules:{...config.arena.rules,towersPerLane:2}})
    expect(playtest.checks.filter(c=>c.status==='unverified')).toHaveLength(1)
    expect(arenaSummary(next.title,next.arena,config.arena)).toMatch(/^Changed · Towers on each lane 3 → 2\. “/)
    expect(arenaSummary(next.title,next.arena,config.arena,['“turn doar sus”: The battle engine cannot do this yet.'])).toContain('Not done · “turn doar sus”: The battle engine')
    // Towers that a creator took off the map by hand can come back.
    const byHand={...next,arena:withoutTower(config.arena,'tower-0-1-1')}
    const {config:again}=buildArena(arenaRequest('înapoi trei turnuri',byHand,[]),{supported:true,heroes:[],items:[],terrain:[],rules:[{name:'towersPerLane',value:3}]})
    expect(towersPerLane(again.arena)).toBe(3)
    // A new game has nothing to compare with.
    expect(arenaSummary(next.title,next.arena)).toMatch(/^“/)
  })
  it('points a wish for painted heroes to the button that makes them',()=>{
    const {config}=buildArena(fresh,{...result,rules:[],heroes:[hero]}),painted={want:'eroi pictați ca în Frostveil',in:'painted',heroes:[]}
    const empty={supported:true,heroes:[],items:[],terrain:[],wishes:[painted]}
    // On its own it changes nothing, and the creator reads where paintings come from.
    expect(()=>buildArena(arenaRequest('x',config,[]),empty)).toThrow(expect.objectContaining({issue:'painter',message:expect.stringContaining('Paint heroes')}))
    expect(()=>buildArena(arenaRequest('x',config,[]),{...empty,wishes:[]})).toThrow(expect.objectContaining({issue:'no_change'}))
    // Beside other wishes it does not stop them, and it is not asked for twice.
    expect(wishes(empty)).toMatchObject({missed:[],unavailable:[],painted:[painted]})
    const {config:next,playtest}=buildArena(arenaRequest('x',config,[]),{...empty,theme:'ice'})
    expect(next.arena.theme).toBe('ice')
    expect(playtest.checks.at(-1)).toEqual({requirement:painted.want,status:'unverified',evidence:'Paint heroes above the preview makes this.'})
  })
  it('tells apart what the engine lacks, what has a button of its own and what was only left out',()=>{
    const {config}=buildArena(fresh,{...result,rules:[],heroes:[hero]})
    const wish=(want:string,at:string)=>({want,in:at,heroes:[]})
    const issue=(answer:object,base:typeof config|undefined)=>{
      try{buildArena(arenaRequest('x',base,[]),{supported:true,heroes:[],items:[],terrain:[],...answer})}
      catch(error){return (error as PreviewError).issue}
    }
    const impossible=wish('talking animals','unavailable'),routes=wish('more routes','routes'),painted=wish('painted heroes','painted')
    expect(issue({wishes:[impossible]},config)).toBe('unavailable')
    // A second attempt can still bring what was only left out.
    expect(issue({wishes:[impossible,routes]},config)).toBe('no_change')
    // Some answers refuse the whole request. Their wishes say why.
    expect(issue({supported:false,wishes:[painted,routes]},config)).toBe('painter')
    expect(issue({supported:false,wishes:[impossible,routes]},config)).toBe('unavailable')
    expect(issue({supported:false,wishes:[routes]},config)).toBe('arena_request')
    // For a new game the creator reads how to begin instead. Nothing is there to paint yet.
    for(const wishes of [[painted],[impossible],[impossible,painted]])expect(issue({supported:false,wishes},undefined)).toBe('arena_request')
  })
  it('never calls a usual setting that is only written out a change',()=>{
    const {config}=buildArena(fresh,{...result,rules:[],heroes:[hero]}),none={supported:true,heroes:[],items:[],terrain:[]}
    for(const answer of [{rules:[{name:'towersPerLane',value:1}]},{rules:[{name:'towersPerLane',value:0}]},
      {weather:'dynamic',timeOfDay:'dynamic'},{art:{landscape:'crossing',boss:false}},{rules:[{name:'creeps',value:4}],weather:'dynamic'}])
      expect(()=>buildArena(arenaRequest('x',config,[]),{...none,...answer}),JSON.stringify(answer)).toThrow(expect.objectContaining({issue:'no_change'}))
    expect(buildArena(arenaRequest('x',config,[]),{...none,title:'Ember Vale'}).config.title).toBe('Ember Vale')
    // A neon arena without art of its own is drawn in the cinematic style, so its usual style is a change.
    const neon=arenaWorld({...defaultArena(),theme:'neon'},'Neon'),restyle=(art:object)=>buildArena(arenaRequest('x',neon,[]),{...none,art})
    expect(restyle({style:'cyberpunk'}).config.arena.art?.style).toBe('cyberpunk')
    expect(()=>restyle({landscape:'crossing'})).toThrow(expect.objectContaining({issue:'no_change'}))
  })
  it('counts a new name for the hero that it was asked for',()=>{
    const answer={heroes:[{id:'flint',name:'Ignis'}],items:[],terrain:[],wishes:[{want:'rename Flint to Ignis',in:'names',heroes:['flint']}]}
    expect(wishes(answer).missed).toEqual([])
    expect(wishes({...answer,heroes:[{id:'flint',armor:40}]}).missed).toHaveLength(1)
    expect(wishes({...answer,names:[{which:'boss',name:'Ignis'}]}).missed).toEqual([])
    expect(wishes({...answer,names:[{which:'boss',name:'Ignis'}],heroes:[]}).missed).toHaveLength(1)
  })
  it('replaces one of ten own heroes, and says what a full roster needs',()=>{
    const own=Array.from({length:10},(_,i)=>({...structuredClone(heroes[i%heroes.length]),id:'own'+i,name:'Own '+i}))
    const team=own.map(h=>h.id),base=arenaWorld({...defaultArena(),teamSize:5,heroes:team,customHeroes:own,cast:{own0:{title:'The First'},own4:{title:'The Fifth'}}},'Ten')
    const kite={id:'kite',name:'Kite',role:'ranger',color:'#77DDEE',abilities:['bolt','dash','nova','meteor']}
    const none={supported:true,items:[],terrain:[]}
    const {config}=buildArena(arenaRequest('x',base,[]),{...none,heroes:[kite],roster:['kite',...team.slice(1)]})
    expect(config.arena.heroes).toEqual(['kite',...team.slice(1)])
    expect(config.arena.customHeroes!.map(h=>h.id)).toEqual([...team.slice(1),'kite'])
    expect(config.arena.cast).toEqual({own4:{title:'The Fifth'}})
    // Heroes that are only switched off make room first, the oldest of them.
    const hidden=arenaWorld({...base.arena,cast:undefined,teamSize:2,heroes:team.slice(0,4)},'Ten')
    const {config:next}=buildArena(arenaRequest('x',hidden,[]),{...none,heroes:[kite]})
    expect(next.arena.customHeroes!.map(h=>h.id)).toEqual([...team.slice(0,4),...team.slice(5),'kite'])
    expect(()=>buildArena(arenaRequest('x',base,[]),{...none,heroes:[kite]})).toThrow(expect.objectContaining({issue:'roster_full'}))
    // The model knows how to replace one, and the creator reads who left.
    expect(JSON.parse(arenaRequest('x',base,[]).body).instructions).toContain('To replace or remove a hero, give roster with the id of every hero that stays')
    expect(arenaSummary('Ten',next.arena,hidden.arena)).toContain('Left the arena · Own 4.')
    expect(arenaSummary('Ten',hidden.arena,hidden.arena)).not.toContain('Left the arena')
  })
  it('follows a new landscape or number of lanes past towers that were moved by hand',()=>{
    const none={supported:true,heroes:[],items:[],terrain:[]}
    const moved=arenaWorld({...defaultArena(),lanes:2,terrain:[],mapEdits:{'tower-0-0':{x:104,y:386},'waypoint-0-2':{x:99,y:190}}},'Moved')
    expect(validArena(moved.arena)).toBe(true)
    const {config}=buildArena(arenaRequest('x',moved,[]),{...none,art:{landscape:'valley'}})
    // The tower goes back to its lane. The bend still fits, so it stays where the creator put it.
    expect(config.arena).toMatchObject({art:{landscape:'valley'},mapEdits:{'waypoint-0-2':{x:99,y:190}}})
    expect(config.arena.mapEdits).not.toHaveProperty('tower-0-0')
    expect(arenaSummary('Moved',config.arena,moved.arena)).toContain('Back in the usual place · 1 tower or bend moved by hand.')
    expect(buildArena(arenaRequest('x',moved,[]),{...none,weather:'rain'}).config.arena.mapEdits).toEqual(moved.arena.mapEdits)
    // A bend of a side lane that is gone stays gone, also when the new landscape gives the middle one as many bends.
    const {config:one}=buildArena(arenaRequest('x',moved,[]),{...none,lanes:1,art:{landscape:'valley'}})
    expect(one.arena.mapEdits).toBeUndefined()
    expect(arenaMap(one.arena).paths).toEqual(arenaMap({...defaultArena(),lanes:1,art:one.arena.art}).paths)
    expect(arenaSummary('Moved',one.arena,moved.arena)).toContain('Back in the usual place · 2 towers and bends moved by hand.')
  })
  it('compiles every match rule by name and holds it inside its limits',()=>{
    const {config}=buildArena(fresh,{...result,rules:[{name:'towerArmor',value:900},{name:'critPower',value:210},{name:'maxLevel',value:20},
      {name:'godMode',value:1},{name:'creepHp',value:Number.NaN}],names:[{which:'blue',name:' Lupii '},{which:'boss',name:'Zmeul'}]})
    expect(config.arena.rules).toEqual({towerArmor:300,critPower:210,maxLevel:20})
    expect(config.arena.names).toEqual({blue:'Lupii',boss:'Zmeul'})
    const {config:next}=buildArena(arenaRequest('x',config,[]),{supported:true,heroes:[],items:[],terrain:[],
      rules:[{name:'towerArmor',value:20}],names:[{which:'red',name:'Corbii'}]})
    expect(next.arena.rules).toEqual({towerArmor:20,critPower:210,maxLevel:20})
    expect(next.arena.names).toEqual({blue:'Lupii',red:'Corbii',boss:'Zmeul'})
  })
  it('changes weapons, growth, portraits, spell effects and gear without touching the rest',()=>{
    const portrait={framing:'bust',light:'magic',frame:'gold',backdrop:'#203050',angle:-20}
    const {config}=buildArena(fresh,{...result,rules:[],heroes:[{...hero,portrait,attackEffect:'stun',
      tuning:[{name:'crit',value:25},{name:'effectChance',value:15},{name:'growthDamage',value:9},{name:'regenMana',value:99},{name:'wings',value:2}],
      abilities:[{kind:'stun',seconds:2.4,strength:50,also:{kind:'push',amount:80}},'blink',
        {kind:'shield',seconds:9,also:{kind:'stun',amount:1}},{kind:'meteor',also:{kind:'slow',amount:99}}]}],
      items:[{...item,power:900,extra:[{stat:'hp',amount:200},{stat:'crit',amount:10}]}]})
    const cove=getHero(config.arena,'cove')!
    expect(cove).toMatchObject({portrait,attack:{crit:25,effect:'stun',chance:15},growth:{damage:9},regen:{mana:99}})
    expect(cove.abilities[0]).toMatchObject({seconds:2.4,also:{kind:'push',amount:80}})
    expect(cove.abilities[0]).not.toHaveProperty('strength')
    expect(cove.abilities[2]).not.toHaveProperty('also')
    expect(cove.abilities[3].also).toEqual({kind:'slow',amount:10})
    expect(config.arena.customItems![0]).toMatchObject({power:900,extra:[{stat:'hp',amount:200},{stat:'crit',amount:10}],
      description:'+22 armor · +200 health · +10% critical chance · Shield 900'})
    const {config:next}=buildArena(arenaRequest('fără amețire',config,[]),{supported:true,items:[],terrain:[],
      heroes:[{id:'cove',attackEffect:'none',tuning:[{name:'pierce',value:30}],abilities:[{kind:'stun',also:{kind:'none',amount:1}},'blink','shield','meteor']}]})
    const edited=getHero(next.arena,'cove')!
    expect(edited.attack).toEqual({crit:25,pierce:30})
    expect(edited).toMatchObject({portrait,growth:{damage:9},regen:{mana:99}})
    expect(edited.abilities[0]).toMatchObject({seconds:2.4})
    expect(edited.abilities[0]).not.toHaveProperty('also')
    expect(edited.abilities.slice(1)).toEqual(cove.abilities.slice(1))
  })
  it('tells the model every rule and its limits, in a schema that both providers accept',()=>{
    const data=JSON.parse(fresh.body),{properties,required}=data.text.format.schema
    expect(required).toEqual(Object.keys(properties))
    expect(properties.rules.items.properties.name.enum).toContain('towerRange')
    expect(properties.roads.anyOf[0].items.enum).toEqual([...roadNames])
    for(const text of ['roads ["top","diagonal","bottom"]','towerHp 1400 (200–20000)','portrait','splash'])expect(data.instructions).toContain(text)
  })
  it('asks once more for a wish that was listed but not carried out',async()=>{
    const wish=(want:string,at:string,heroes:string[]=[])=>({want,in:at,heroes})
    const thin={supported:true,heroes:[{id:'cove',armor:40,tuning:[]}],items:[],terrain:[],
      wishes:[wish('arme cu efect','weaponPowers'),wish('armură +15','heroNumbers'),wish('mai multe trasee','routes'),wish('animale vorbitoare','unavailable')]}
    expect(wishes(thin).missed.map(w=>w.in)).toEqual(['weaponPowers','routes'])
    const full={...thin,roads:['winding'],heroes:[{id:'cove',armor:40,attackEffect:'poison',tuning:[]}]}
    const bodies:string[]=[]
    const ask=(...answers:Record<string,unknown>[])=>(body:string)=>{bodies.push(body);const next=answers.shift();return next?Promise.resolve(next):Promise.reject(new Error('down'))}
    expect(await completeAnswer(fresh.body,ask(thin,full))).toBe(full)
    const second=JSON.parse(JSON.parse(bodies[1]).input)
    expect(second.previousAnswer).toEqual(thin)
    expect(second.missing.map((w:{in:string})=>w.in)).toEqual(['weaponPowers','routes'])
    expect(second.request).toBe(JSON.parse(JSON.parse(fresh.body).input).request)
    // The work goes on without the second answer, so its whole cost is kept when it breaks off.
    expect(bodies.map(body=>JSON.parse(body).spare)).toEqual([undefined,true])
    // Every hero that a wish names needs its change, also when the model files hero armor under the match rules.
    for(const at of ['heroNumbers','match']){
      const partly={...thin,rules:[{name:'towerArmor',value:15}],wishes:[wish('armură +15',at,['cove','reef'])]}
      expect(wishes(partly).missed).toHaveLength(1)
      expect(wishes({...partly,heroes:[...partly.heroes,{id:'reef',armor:27}]}).missed).toHaveLength(0)
    }
    // A complete answer costs one call. A failed second call keeps the first answer.
    bodies.length=0
    expect(await completeAnswer(fresh.body,ask(full))).toBe(full)
    expect(bodies).toHaveLength(1)
    expect(await completeAnswer(fresh.body,ask(thin))).toBe(thin)
    expect(await completeAnswer(fresh.body,ask(thin,{...full,supported:false}))).toBe(thin)
    // The creator reads what was left out.
    const {playtest}=buildArena(fresh,{...result,rules:[],wishes:thin.wishes})
    expect(playtest.checks.filter(c=>c.status==='unverified').map(c=>c.requirement)).toEqual(expect.arrayContaining(['animale vorbitoare','mai multe trasee']))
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
