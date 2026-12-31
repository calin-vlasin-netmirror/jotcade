import {describe,expect,it} from 'vitest'
import {HZ,arenaMap,createArena,defaultArena,heroes,items,stepArena,validArena,validHero,validItem,type Ability,type ArenaSpec,type ArenaState,type Hero,type Unit} from './index'
import {defaultRules,roadNames,ruleLimits,type RuleName} from './types'
import {arrangeRoads,coreOpen,guardedTower,laneNames,roadBends,roadCrossing,roadsFit,sortRoads,sq,teamNames,towersPerLane} from './world'
import {buyItem,gainXP,recalculate,sellItem,spawnWave,ultimateLevel,useItem} from './units'
import {attack,cast,poisonTick} from './combat'
import {bossName} from './boss'
import {mapObjects,editMap,fitMap,mapIssue,withRoads,withTowers,withoutTower} from './mapEdit'
import {unitMapId} from './frostveil/models'
import {abilityFacts,itemFacts,weaponFacts} from './facts'
import {direction} from './direction'

const base=heroes.find(h=>h.id==='flint')!
const own=(patch:Partial<Hero>,id='own'):Hero=>({...structuredClone(base),id,name:'Own',...patch})
function duel(patch:Partial<ArenaSpec>={},mine?:Hero){
  const spec:ArenaSpec={...defaultArena(),teamSize:1,lanes:1,fog:false,...patch}
  if(mine){spec.customHeroes=[mine];spec.heroes=[mine.id,'sable']}
  expect(validArena(spec)).toBe(true)
  const s=createArena(spec,45,{0:mine?.id??'flint',1:'sable'})
  return {s,me:s.units[0],foe:s.units[1]}
}
const spell=(patch:Partial<Ability>):Ability=>({name:'Test',description:'A test.',kind:'stun',target:'enemy',range:200,radius:0,power:10,mana:0,cooldown:5,...patch})
const withSpell=(patch:Partial<Ability>)=>own({abilities:[spell(patch),...base.abilities.slice(1)]})
// Two heroes in the open middle, far from towers and soldiers.
function meet(d:ReturnType<typeof duel>,gap=50){
  d.me.x=480;d.me.y=520;d.foe.x=480+gap;d.foe.y=520
  d.foe.hp=d.foe.maxHp=5000;d.foe.armor=0
  return d
}
// The quickest honest way to defeat something: the last point of damage by a hero.
function fell(s:ArenaState,v:Unit,by:Unit){v.hp=1;v.poisonBy=by.id;poisonTick(s,v)}
function settle(d:ReturnType<typeof duel>,ticks=6){for(let i=0;i<ticks;i++)stepArena(d.s,{})}

describe('Match rules a creator can change',()=>{
  it('keeps the ordinary value inside the limits and refuses anything outside them',()=>{
    for(const [name,[usual,min,max]] of Object.entries(ruleLimits)){
      expect(defaultRules[name as RuleName]).toBe(usual)
      expect(usual).toBeGreaterThanOrEqual(min);expect(usual).toBeLessThanOrEqual(max)
      for(const value of [min,max])expect(validArena({...defaultArena(),rules:{[name]:value}}),name+' '+value).toBe(true)
      for(const value of [min-1,max+1,usual+.5,'5',null])expect(validArena({...defaultArena(),rules:{[name]:value}}),name+' '+value).toBe(false)
    }
    expect(validArena({...defaultArena(),rules:{unknown:4}})).toBe(false)
  })
  it('gives towers, the core and soldiers their own strength',()=>{
    const {s}=duel({rules:{towerArmor:40,towerRange:180,towerSpeed:200,coreArmor:55,coreDamage:10,creepHp:200,creepDamage:300,creepSpeed:60,creepArmor:15,rangedCreeps:4}})
    const usual=duel().s
    const tower=s.units.find(u=>u.kind==='tower')!,core=s.units.find(u=>u.kind==='core')!
    expect([tower.armor,tower.range,tower.attackSpeed]).toEqual([40,180,2])
    expect([core.armor,core.damage]).toEqual([55,10])
    spawnWave(s);spawnWave(usual)
    const wave=s.units.filter(u=>u.kind==='creep'&&u.team===0),plain=usual.units.filter(u=>u.kind==='creep'&&u.team===0)
    expect(wave.every(u=>u.speed===60&&u.armor===15&&u.range===89)).toBe(true)
    expect(wave.at(-1)!.maxHp).toBe(plain.at(-1)!.maxHp*2)
    expect(plain.filter(u=>u.range===89).length).toBe(1)
  })
  it('protects inner towers and the core until a whole lane has fallen',()=>{
    const {s,me}=duel({lanes:2,rules:{towersPerLane:3}})
    const lane=(l:number)=>s.units.filter(u=>u.kind==='tower'&&u.team===1&&u.lane===l)
    expect(s.units.filter(u=>u.kind==='tower').length).toBe(12)
    const [outer,middle,inner]=lane(0),core=s.units.find(u=>u.kind==='core'&&u.team===1)!
    expect(sq(outer,core)).toBeGreaterThan(sq(middle,core));expect(sq(middle,core)).toBeGreaterThan(sq(inner,core))
    expect([outer,middle,inner].map(t=>guardedTower(s,t))).toEqual([false,true,true])
    me.x=middle.x;me.y=middle.y-20
    const before=middle.hp
    me.target=middle.id;for(let i=0;i<30;i++){me.hp=me.maxHp;me.stun=0;attack(s,me,middle);stepArena(s,{})}
    expect(middle.hp).toBe(before)
    fell(s,outer,me);expect(guardedTower(s,middle)).toBe(false);expect(coreOpen(s,1)).toBe(false)
    fell(s,lane(1)[0],me);expect(coreOpen(s,1)).toBe(false)
    fell(s,middle,me);fell(s,inner,me);expect(coreOpen(s,1)).toBe(true)
  })
  it('pays the chosen gold for soldiers, heroes and towers',()=>{
    const {s,me,foe}=duel({rules:{killGold:600,towerGold:900,deathGold:100,creepGold:10,sellBack:100}})
    me.gold=0;foe.gold=300
    fell(s,foe,me);expect(me.gold).toBe(600);expect(foe.gold).toBe(200)
    fell(s,s.units.find(u=>u.kind==='tower'&&u.team===1)!,me);expect(me.gold).toBe(1500)
    spawnWave(s);fell(s,s.units.find(u=>u.kind==='creep'&&u.team===1)!,me);expect(me.gold).toBe(1510)
    me.items=['hp-1'];expect(sellItem(s,me,0)).toBe(true);expect(me.gold).toBe(1660)
  })
  it('stops at the last level and opens the fourth ability at the chosen one',()=>{
    const {s,me}=duel({rules:{maxLevel:6,ultimateLevel:5}})
    expect(ultimateLevel(s.spec)).toBe(5)
    gainXP(s,me,1e6);expect(me.level).toBe(6)
    const early=duel({rules:{maxLevel:2,ultimateLevel:9}})
    expect(ultimateLevel(early.s.spec)).toBe(2)
  })
  it('names both sides and the boss',()=>{
    const names={blue:'Sheriffs',red:'Outlaws',boss:'Old Rattler'},spec={...defaultArena(),names}
    expect(validArena(spec)).toBe(true)
    expect(teamNames(spec)).toEqual(['Sheriffs','Outlaws']);expect(bossName(spec)).toBe('Old Rattler')
    expect(teamNames(defaultArena())).toEqual(['Tide','Ember']);expect(bossName(defaultArena())).toBe('Crownmaw')
    for(const bad of [{blue:''},{blue:'<b>'},{red:'x'.repeat(19)},{green:'A'},null])expect(validArena({...defaultArena(),names:bad})).toBe(false)
  })
})

describe('Lane routes',()=>{
  const spec=(roads:ArenaSpec['roads'],patch:Partial<ArenaSpec>={}):ArenaSpec=>({...defaultArena(),lanes:roads!.length as 1|2|3,roads,...patch})
  it('builds one diagonal lane and one along each edge, the request that used to be refused',()=>{
    const s=spec(['top','diagonal','bottom'])
    expect(validArena(s)).toBe(true)
    expect(laneNames(s)).toEqual(['Top','Mid','Bottom'])
    const {paths,terrain}=arenaMap(s)
    expect(paths[1]).toHaveLength(3)
    for(const p of [paths[1][0],paths[1][2]])expect(p.x+p.y).toBeCloseTo(1000)
    expect(paths[0].slice(1,-1).every(p=>Math.min(p.x,p.y)<90)).toBe(true)
    expect(terrain.filter(t=>t.kind==='shop').length).toBeGreaterThanOrEqual(2)
    expect(terrain.filter(t=>t.kind==='camp').length).toBeGreaterThanOrEqual(4)
  })
  it('gives both teams the same distance on every named route',()=>{
    for(const road of roadNames){
      const [path]=arenaMap(spec([road])).paths
      path.forEach((p,i)=>{const q=path[path.length-1-i];expect(q.x).toBeCloseTo(p.y);expect(q.y).toBeCloseTo(p.x)})
    }
  })
  it('lets any fitting routes stand together, and finds a free one for the others',()=>{
    let layouts=0
    for(const landscape of ['crossing','highlands'] as const)for(const [i,a] of roadNames.entries())for(const [j,b] of roadNames.entries())for(const c of roadNames.slice(j+1)){
      if(j<=i||!roadsFit([a,b,c]))continue
      const s=withRoads({...defaultArena(),terrain:[],rules:{towersPerLane:3},art:{...direction(defaultArena()),landscape}},[a,b,c])
      expect(mapIssue(s),[a,b,c].join()).toBeUndefined()
      layouts++
    }
    expect(layouts).toBeGreaterThan(40)
    expect(arrangeRoads(['winding','winding','winding'])).toEqual(['windingTop','winding','windingBottom'])
    expect(arrangeRoads(['top','top','top'])).toEqual(['top','upper','diagonal'])
    expect(arrangeRoads(['bottom','diagonal','top'])).toEqual(['top','diagonal','bottom'])
    for(const a of roadNames)for(const b of roadNames)for(const c of roadNames)expect(roadsFit(arrangeRoads([a,b,c]))).toBe(true)
  })
  it('takes hand-drawn routes and refuses broken ones',()=>{
    expect(validArena(spec([[{x:300,y:300}]]))).toBe(true)
    expect(sortRoads(['bottom','diagonal','top'])).toEqual(['top','diagonal','bottom'])
    expect(roadCrossing([{x:300,y:300}])).toBeCloseTo(300,0)
    expect(roadBends('diagonal')).toEqual([{x:500,y:500}])
    for(const roads of [['top'],['top','top','bottom'],['bottom','diagonal','top'],['top','diagonal','winding'],['up','diagonal','bottom'],
      [[],'diagonal','bottom'],[[{x:5,y:300}],'diagonal','bottom'],[[{x:300.5,y:300}],'diagonal','bottom'],[Array(5).fill({x:300,y:300}),'diagonal','bottom'],42])
      expect(validArena({...defaultArena(),lanes:3,roads}),JSON.stringify(roads)).toBe(false)
  })
  it('lets the map editor move inner towers and bends of a chosen route',()=>{
    const start=spec(['top','diagonal','bottom'],{rules:{towersPerLane:2}})
    const inner=mapObjects(start).find(o=>o.id==='tower-0-1-1')!
    expect(inner.label).toMatch(/inner tower/)
    const next=editMap(start,{op:'move',id:'tower-0-1-1',x:Math.round(inner.x)+15,y:Math.round(inner.y)-15})
    expect(validArena(next)).toBe(true)
    expect(createArena(next,4).units.some(u=>u.kind==='tower'&&u.x===Math.round(inner.x)+15)).toBe(true)
    expect(editMap(next,{op:'move',id:'waypoint-1-1',x:470,y:470}).mapEdits?.['waypoint-1-1']).toEqual({x:470,y:470})
    expect(validArena({...start,rules:undefined,mapEdits:next.mapEdits})).toBe(false)
  })
  it('sends every wave down its own route to the enemy core',()=>{
    for(const roads of [['top','diagonal','bottom'],['upper','lower'],['winding'],['top','upper','lower'],['windingTop','winding','windingBottom']] as ArenaSpec['roads'][]){
      const s=createArena(spec(roads,{teamSize:1,fog:false,rules:{towersPerLane:2}}),7)
      expect(towersPerLane(s.spec)).toBe(2)
      for(const u of s.units)if(u.kind==='tower'||u.kind==='hero'){u.hp=0;u.respawn=9999}
      spawnWave(s)
      for(const u of s.units)if(u.kind==='creep'&&u.team===1)u.hp=0
      const core=s.units.find(u=>u.kind==='core'&&u.team===1)!,reached=new Set<number>()
      core.damage=0
      for(let i=0;i<700&&reached.size<s.paths.length;i++){
        for(const u of s.units)if(u.kind==='creep'&&u.team===1&&u.hp)u.hp=0
        stepArena(s,{})
        core.hp=core.maxHp
        for(const u of s.units)if(u.kind==='creep'&&u.team===0&&u.hp>0&&sq(u,core)<150**2)reached.add(u.lane)
      }
      expect(reached.size,JSON.stringify(roads)).toBe(s.paths.length)
    }
  })
})

describe('Heroes, weapons and items a creator can shape',()=>{
  it('grows, heals and hits the way the hero says',()=>{
    const {s,me}=duel({},own({growth:{hp:10,mana:0,damage:20,armor:0,attackSpeed:0}}))
    me.level=5;recalculate(s,me)
    expect([me.maxHp,me.maxMana,me.damage,me.armor,me.attackSpeed]).toEqual([base.hp+40,base.mana,base.damage+80,base.armor,base.attackSpeed])
    const heal=duel({},own({regen:{hp:30,mana:0}})).s,u=heal.units[0]
    u.x=480;u.y=520;u.hp=100
    for(let i=0;i<HZ;i++)stepArena(heal,{})
    expect(u.hp).toBe(130)
  })
  it('adds critical hits, lifesteal, armor break and splash to the weapon',()=>{
    const hit=(w:Hero['attack'])=>{
      const d=meet(duel({teamSize:2},own(w?{range:30,attack:w}:{range:30})),24)
      const other=d.s.units[3]
      other.x=d.s.units[2].x=d.me.x+30;other.y=d.s.units[2].y=520
      const foe=d.s.units[2];foe.hp=foe.maxHp=5000;foe.armor=100;other.hp=other.maxHp=5000;other.armor=0
      d.me.hp=100;attack(d.s,d.me,foe)
      for(let i=0;i<8&&foe.hp===5000;i++)stepArena(d.s,{})
      return {foe:5000-foe.hp,other:5000-other.hp,me:d.me.hp}
    }
    const plain=hit(undefined)
    expect(plain.foe).toBeGreaterThan(0)
    expect(hit({pierce:100}).foe).toBeGreaterThan(plain.foe*1.8)
    expect(hit({lifesteal:50}).me).toBeGreaterThan(plain.me)
    expect(hit({splash:60}).other).toBeGreaterThan(plain.other)
  })
  it('stuns, slows or poisons on a hit when the weapon has that power',()=>{
    for(const effect of ['stun','slow','poison'] as const){
      const d=meet(duel({},own({range:30,attack:{effect,chance:100,seconds:3}})),24)
      attack(d.s,d.me,d.foe)
      let seen=0
      for(let i=0;i<8;i++){stepArena(d.s,{});seen=Math.max(seen,d.foe[effect])}
      expect(seen,effect).toBeGreaterThan(15)
    }
  })
  it('uses the chosen duration and strength of an ability',()=>{
    const run=(patch:Partial<Ability>,key:'stun'|'slow'|'poison')=>{
      const d=meet(duel({},withSpell(patch)))
      expect(cast(d.s,d.me,0,{x:d.foe.x,y:d.foe.y},d.foe)).not.toBe(false)
      let seen=0
      for(let i=0;i<14;i++){stepArena(d.s,{});seen=Math.max(seen,d.foe[key])}
      return {seen,foe:d.foe}
    }
    expect(run({seconds:4},'stun').seen).toBeGreaterThan(run({},'stun').seen+15)
    const frost=run({kind:'frost',target:'point',radius:60,seconds:6,strength:80},'slow')
    expect(frost.seen).toBeGreaterThan(45);expect(frost.foe.slowBy).toBeCloseTo(.2)
    expect(run({kind:'poison',strength:90},'poison').foe.poisonPower).toBe(90)
  })
  it('pushes, pulls and adds a helpful effect for the caster',()=>{
    const gap=(also:Ability['also'])=>{
      const d=meet(duel({},withSpell(also?{kind:'bolt',also}:{kind:'bolt'})),90)
      d.me.hp=200
      cast(d.s,d.me,0,undefined,d.foe)
      settle(d,7)
      return {gap:Math.sqrt(sq(d.me,d.foe)),me:d.me}
    }
    const usual=gap(undefined).gap
    expect(gap({kind:'push',amount:70}).gap).toBeGreaterThan(usual+40)
    expect(gap({kind:'pull',amount:70}).gap).toBeLessThan(usual-40)
    expect(gap({kind:'shield',amount:120}).me.shield).toBeGreaterThan(60)
    expect(gap({kind:'heal',amount:300}).me.hp).toBeGreaterThan(450)
  })
  it('refuses effects and numbers outside the limits',()=>{
    const valid=(patch:object)=>validHero({...own({}),...patch})
    const has=(patch:object)=>valid({abilities:[spell(patch as Partial<Ability>),...base.abilities.slice(1)]})
    expect(has({also:{kind:'pull',amount:60}})).toBe(true)
    expect(has({seconds:2.5})).toBe(true)
    for(const bad of [{also:{kind:'pull',amount:500}},{also:{kind:'freeze',amount:2}},{also:{kind:'stun'}},{seconds:90},{strength:40},
      {kind:'mend',target:'self',range:0,also:{kind:'stun',amount:1}},{kind:'bolt',seconds:2},{kind:'frost',target:'point',strength:95}])
      expect(has(bad),JSON.stringify(bad)).toBe(false)
    expect(valid({mana:100,abilities:base.abilities.map(a=>({...a,mana:100}))})).toBe(true)
    expect(valid({mana:100,abilities:base.abilities.map(a=>({...a,mana:101}))})).toBe(false)
    for(const bad of [{growth:{hp:900}},{growth:{luck:3}},{regen:{hp:-1}},{attack:{crit:190}},{attack:{chance:40}},{attack:{effect:'burn'}},
      {portrait:{framing:'legs'}},{portrait:{angle:90}},{portrait:{backdrop:'red'}},{portrait:{url:'https://example.org'}}])
      expect(valid(bad),JSON.stringify(bad)).toBe(false)
    expect(valid({growth:{hp:0,armor:0},regen:{hp:0},attack:{effect:'slow',chance:30},portrait:{framing:'bust',angle:-20,light:'moon',backdrop:'#203040',frame:'gold'}})).toBe(true)
  })
  it('equips items with several stats and an own active strength',()=>{
    const sigil={...items[0],id:'sigil',cost:800,recipe:[],stat:'damage' as const,amount:20,extra:[{stat:'armor' as const,amount:30},{stat:'hp' as const,amount:200}],active:'shield' as const,power:700}
    const {s,me}=duel({customItems:[sigil],rules:{itemCooldown:5}})
    me.gold=800
    expect(buyItem(s,me,'sigil')).toBe(true)
    expect([me.damage,me.armor,me.maxHp]).toEqual([base.damage+20,base.armor+30,base.hp+200])
    useItem(s,me,0);expect(me.shield).toBe(700);expect(me.itemCd).toBe(5*HZ)
    for(const bad of [{extra:[{stat:'luck',amount:4}]},{extra:Array(4).fill({stat:'hp',amount:4})},{power:9000},{active:undefined,power:40}])
      expect(validItem({...sigil,...bad}),JSON.stringify(bad)).toBe(false)
    expect(itemFacts(sigil)).toBe('+20 attack · +30 armor · +200 health · Shield 700')
  })
  it('takes one tower off every lane and leaves the others where they stand',()=>{
    const towers=(s:ArenaSpec)=>mapObjects(s).filter(o=>o.kind==='tower'),near=(a:{x:number;y:number},b:{x:number;y:number})=>sq(a,b)<=2
    for(const landscape of ['valley','highlands','delta','crossing'] as const)for(const lanes of [1,2,3] as const)for(const each of [2,3])for(let step=0;step<each;step++){
      const start:ArenaSpec={...defaultArena(),lanes,art:{...direction(defaultArena()),landscape},rules:{towerHp:900,towersPerLane:each}}
      if(!validArena(start))continue
      const next=withoutTower(start,'tower-1-0'+(step?'-'+step:'')),before=towers(start),after=towers(next)
      expect(validArena(next),[landscape,lanes,each,step].join()).toBe(true)
      expect(after).toHaveLength(2*lanes*(each-1))
      expect(after.every(t=>before.some(o=>near(o,t)))).toBe(true)
      // The chosen step is gone on both sides of every lane.
      const id=(o:{id:string})=>Number(o.id.split('-')[3]??0)
      for(const o of before)expect(after.some(t=>near(o,t)),o.id).toBe(id(o)!==step)
      expect(createArena(next,4).units.filter(u=>u.kind==='tower')).toHaveLength(after.length)
      expect(next.rules?.towerHp).toBe(900)
    }
    expect(()=>withoutTower(defaultArena(),'tower-0-0')).toThrow(/at least one/)
  })
  it('spreads the towers again when their number is chosen',()=>{
    const start:ArenaSpec={...defaultArena(),rules:{towersPerLane:3}},erased=withoutTower(start,'tower-0-0-1')
    expect(withTowers(withTowers(start,2),3)).toEqual(start)
    expect(withTowers(start,1).rules).toBeUndefined()
    expect(towersPerLane(withTowers(erased,1))).toBe(1)
    expect(validArena(withTowers(erased,3))).toBe(true)
  })
  it('names each tower of a match like the object on the map',()=>{
    for(const towers of [1,2,3])for(const lanes of [1,2,3] as const){
      const spec:ArenaSpec={...defaultArena(),lanes,teamSize:2,rules:{towersPerLane:towers}}
      const objects=new Map(mapObjects(spec).map(o=>[o.id,o]))
      const forts=createArena(spec,4).units.filter(u=>u.kind==='tower'||u.kind==='core')
      expect(forts).toHaveLength(2+2*lanes*towers)
      for(const u of forts){
        const place=objects.get(unitMapId(u,spec)!)
        expect(sq(place!,u)).toBeLessThan(1)
      }
    }
  })
  it('changes routes and lanes without leaving stale positions behind',()=>{
    const spec:ArenaSpec={...defaultArena(),roads:['top','diagonal','bottom'],
      mapEdits:{'core-1':{x:890,y:110},'waypoint-0-1':{x:120,y:300}}}
    expect(validArena(spec)).toBe(true)
    const next=withRoads(spec,['bottom','upper'])
    expect(next).toMatchObject({lanes:2,roads:['upper','bottom'],mapEdits:{'core-1':{x:890,y:110}}})
    expect(Object.keys(next.mapEdits!)).toEqual(['core-1'])
    expect(validArena(next)).toBe(true)
    expect(withRoads(spec)).not.toHaveProperty('roads')
    const fewer=fitMap({...spec,lanes:1,mapEdits:{'waypoint-2-1':{x:700,y:880}}})
    expect(fewer).not.toHaveProperty('roads');expect(fewer).not.toHaveProperty('mapEdits')
    expect(validArena(fewer)).toBe(true)
    // Nothing to forget: the same settings come back.
    expect(fitMap(spec)).toEqual(spec)
  })
  it('describes the numbers that differ from the ordinary ability',()=>{
    expect(abilityFacts(spell({}))).toBe('')
    expect(abilityFacts(spell({seconds:3,also:{kind:'push',amount:60}}))).toBe('3s · Push 60')
    expect(weaponFacts(own({attack:{crit:20,effect:'slow',chance:35}}))).toBe('20% critical hits · 35% chance to slow')
    expect(weaponFacts(own({}))).toBe('')
  })
})
