import type {Ability, ArenaSpec, ArenaState, Hero, Item, Terrain} from '../types'
import {createArena} from '../units'
import {arenaHeroes} from '../catalog'
import {supportsFrost} from './compatible'

export const lore:Record<string,{epithet:string;bio:string}>={
  vaeli:{epithet:'The Rime Archer',bio:'Vaeli carved her bow from the last unfrozen spring. Slow a wave, pick off a straggler and slip away before the ice breaks.'},
  orrun:{epithet:'The Hearthkeeper',bio:'Every antler on his bronze helm marks a village he defended. Stop a charge and shelter the allies at your back.'},
  selyth:{epithet:'The Broken Moon',bio:'When the moon split, Selyth caught three fragments in her sleeve. Trap a cluster in moonlight, then bring the sky down.'},
  kaiv:{epithet:'The Red Wake',bio:'His scarf is the last banner of a vanished patrol. Close the gap on an exposed foe, silence their advance and steal back health.'},
  meiri:{epithet:'The Lantern Guide',bio:'Meiri lights the trail home for lost hunters. Rush allies through the pass and patch them up before the next wave.'},
  tharro:{epithet:'The Brass Huntsman',bio:'A desert tracker in borrowed furs, Tharro follows tracks by starlight. Wear a target down and finish the hunt from afar.'},
  brynja:{epithet:'The Glass Vanguard',bio:'Her lance bears a shard of the first winter. Break into the enemy line and hold the breach under a wall of crystal.'},
  veyro:{epithet:'The Ash Oracle',bio:'Veyro reads the future in the glow beneath a glacier. Draw foes close, siphon their strength and erupt at point-blank range.'},
  nyvra:{epithet:'The Briar Witch',bio:'Nyvra harvests venom beneath the ice. Ambush from the treeline, let the poison work and chase down survivors.'},
  hallowe:{epithet:'The Bell Shepherd',bio:'The masked keeper of the winter flocks rings a bell for each returning soul. Pin a pursuer, then shield the entire caravan.'},
}

function skill(name:string,kind:Ability['kind'],range:number,radius:number,power:number,mana:number,cooldown:number,description:string):Ability{
  const target = range===0?'self':(['bolt','stun','poison','drain'].includes(kind)?'enemy':'point')
  return {name,kind,target,range,radius,power,mana,cooldown,description}
}

const roster:Hero[]=[
  {
    id:'vaeli',name:'Vaeli',role:'ranger',color:'#67e8f9',
    hp:675,mana:285,damage:48,range:120,speed:55,armor:8,attackSpeed:1.15,
    abilities:[
      skill('Ice Needle','bolt',160,0,95,22,3,'Drive a shard of ice through one enemy.'),
      skill('Winter Snare','frost',135,56,69,32,7,'Shatter the ground, damaging and slowing enemies for 3s.'),
      skill('Snowstep','blink',130,0,0,24,10,'Slip across terrain to escape or line up a shot.'),
      skill('Arrowfall','meteor',180,76,250,78,24,'Rain ice arrows on a distant group of enemies.'),
    ],
  },
  {
    id:'orrun',name:'Orrun',role:'warden',color:'#f9a34b',
    hp:1120,mana:230,damage:49,range:33,speed:50,armor:33,attackSpeed:.96,
    abilities:[
      skill('Anvil Strike','stun',98,0,81,31,8,'Hammer an enemy, stunning them for 1.5s.'),
      skill('Emberguard','shield',0,84,134,33,12,'Shield yourself and nearby allies for up to 6s.'),
      skill('Coalfire','nova',0,82,116,31,6,'Scatter burning coals around you.'),
      skill('Forgequake','nova',0,113,283,66,23,'Crack the earth and blast every enemy around you.'),
    ],
  },
  {
    id:'selyth',name:'Selyth',role:'mage',color:'#c493ff',
    hp:635,mana:475,damage:40,range:103,speed:53,armor:9,attackSpeed:.95,
    abilities:[
      skill('Lunar Shard','bolt',158,0,115,26,3,'Launch a sliver of the moon at one enemy.'),
      skill('Pale Orbit','frost',141,65,76,35,7,'Damage enemies in the ring and slow them for 3s.'),
      skill('Starfold','blink',146,0,0,27,10,'Cross terrain in a fold of starlight.'),
      skill('Falling Crescent','meteor',170,81,313,88,26,'Drop a fragment of the moon on a distant area.'),
    ],
  },
  {
    id:'kaiv',name:'Kaiv',role:'assassin',color:'#fa6588',
    hp:765,mana:270,damage:55,range:34,speed:64,armor:12,attackSpeed:1.33,
    abilities:[
      skill('Red Rush','dash',115,46,84,27,7,'Dash to a point and slash enemies on arrival.'),
      skill('Hilt Slam','stun',72,0,68,31,8,'Hit one enemy with both hilts, stunning them for 1.5s.'),
      skill('Blade Fan','nova',0,67,116,32,6,'Spin both daggers through nearby enemies.'),
      skill('Blood Debt','drain',102,0,234,72,24,'Stab one target and recover the damage dealt as health.'),
    ],
  },
  {
    id:'meiri',name:'Meiri',role:'support',color:'#6eebb1',
    hp:794,mana:410,damage:42,range:96,speed:55,armor:15,attackSpeed:1.03,
    abilities:[
      skill('Lantern Glow','mend',0,112,121,38,8,'Heal yourself and allies in the lantern light.'),
      skill('Trail Light','haste',0,106,0,25,11,'Speed up your party for 5s.'),
      skill('Wick Spark','bolt',149,0,103,23,3.5,'Fling a spark at an enemy.'),
      skill('Spring Thaw','mend',0,142,233,85,26,'Restore a burst of health to yourself and nearby allies.'),
    ],
  },
  {
    id:'tharro',name:'Tharro',role:'ranger',color:'#f4ce67',
    hp:700,mana:260,damage:53,range:130,speed:54,armor:8,attackSpeed:1.08,
    abilities:[
      skill('Barbed Quarrel','poison',150,0,47,25,6,'Lodge a barbed bolt in your target, poisoning it for 5s.'),
      skill('Tripwire','stun',121,0,62,30,9,'Snare a single enemy and stun them for 1.5s.'),
      skill('Tailwind','haste',0,82,0,25,12,'Catch a gust that speeds up nearby allies for 5s.'),
      skill('Sunpiercer','bolt',204,0,302,76,22,'Loose a single heavy bolt at exceptional range.'),
    ],
  },
  {
    id:'brynja',name:'Brynja',role:'warden',color:'#8aa6ff',
    hp:1040,mana:250,damage:51,range:40,speed:52,armor:31,attackSpeed:.97,
    abilities:[
      skill('Lance Charge','dash',112,52,89,29,7,'Lunge forward, hitting enemies where the lance lands.'),
      skill('Shiversteel','frost',88,59,78,30,7,'Blast an area with frost and slow enemies for 3s.'),
      skill('Crystal Sweep','nova',0,75,112,31,6,'Sweep the lance in a wide circle.'),
      skill('Winterwall','shield',0,116,251,73,25,'Wrap yourself and nearby allies in crystal for up to 6s.'),
    ],
  },
  {
    id:'veyro',name:'Veyro',role:'mage',color:'#ff794f',
    hp:706,mana:425,damage:42,range:85,speed:52,armor:11,attackSpeed:.91,
    abilities:[
      skill('Magma Seed','meteor',150,61,137,43,8,'Burst a seed of molten rock over an area.'),
      skill('Heat Siphon','drain',103,0,89,34,6,'Draw heat from an enemy to restore your health.'),
      skill('Basalt Shell','shield',0,64,122,36,11,'Shield yourself and close allies for up to 6s.'),
      skill('Caldera','nova',0,119,310,89,25,'Erupt in a wide ring of volcanic fire.'),
    ],
  },
  {
    id:'nyvra',name:'Nyvra',role:'assassin',color:'#b4e25c',
    hp:746,mana:290,damage:54,range:37,speed:63,armor:11,attackSpeed:1.37,
    abilities:[
      skill('Viper Thorn','poison',132,0,53,24,5,'Plant a thorn that poisons an enemy for 5s.'),
      skill('Briar Cut','dash',110,49,87,27,6,'Leap to a point, cutting enemies on landing.'),
      skill('Sap Tap','drain',80,0,85,32,7,'Slice one target to recover the damage dealt as health.'),
      skill('Thornstorm','nova',0,91,259,73,23,'Whirl both sickles through surrounding enemies.'),
    ],
  },
  {
    id:'hallowe',name:'Hallowe',role:'support',color:'#f397dc',
    hp:794,mana:386,damage:40,range:95,speed:54,armor:16,attackSpeed:1.02,
    abilities:[
      skill('Bell Toll','stun',124,0,69,34,9,'A sharp chime stuns one enemy for 1.5s.'),
      skill('Quiet Chord','shield',0,92,120,34,11,'Give nearby allies and yourself a barrier for up to 6s.'),
      skill('Homeward','mend',0,89,96,36,10,'Call allies close and heal those in reach.'),
      skill('Hush of Snow','frost',147,103,182,80,24,'Damage enemies over a wide area and slow them for 3s.'),
    ],
  },
]

// Each branch starts with a River component. The relic consumes the
// intermediate piece plus a Jade component, leaving inventory space free.
type Branch = [Item['stat'],string,string,string,number,number,string,NonNullable<Item['active']>]
const branches:Branch[]=[
  ['hp','Bison Hide','Coat of the Mammoth','#f37281',188,395,'health','heal'],
  ['mana','Clearwater Drop','Well of Stars','#76bff5',95,200,'mana','shield'],
  ['damage','Stag Horn','Antler Glaive','#ffc578',17,37,'attack','haste'],
  ['armor','Blue Shale','Glacier Bastion','#acbed7',22,47,'armor','shield'],
  ['speed','Pine Runners','Aurora Striders','#75edd4',10,21,'speed','haste'],
  ['attackSpeed','Wirestring','Hailcaster','#e9da83',20,42,'% attack speed','shield'],
  ['regen','Frost Moss','Thawing Root','#8ae684',5,11,'HP/sec','heal'],
  ['spell','Moon Glass','Crown of Dusk','#be89ff',20,42,'% spell power','heal'],
  ['lifesteal','Wolf Tooth','Maw of Midnight','#ed83ab',7,16,'% lifesteal','haste'],
  ['crit','Hawk Eye','Gaze of the North','#efab79',10,21,'% critical chance','shield'],
]
const relics=branches.flatMap(([stat,name,relic,color,base,amount,label,active]):Item[]=>{
  const id='frost-'+stat
  return [
    {id,name,stat,color,amount:base,cost:490,recipe:[stat+'-1'],description:'+'+base+' '+label},
    {id:'veil-'+stat,name:relic,stat,color,amount,cost:1480,recipe:[id,stat+'-2'],active,
      description:'+'+amount+' '+label+' · Activate '+active},
  ]
})

const grove:Terrain[]=[
  {kind:'camp',x:284,y:284},{kind:'camp',x:455,y:343},
  {kind:'camp',x:265,y:435},{kind:'camp',x:560,y:265},
  {kind:'tree',x:170,y:366},{kind:'tree',x:220,y:373},
  {kind:'tree',x:511,y:412},{kind:'rock',x:392,y:281},
  {kind:'rock',x:245,y:522},{kind:'tree',x:332,y:574},
]

export const frostSpec:ArenaSpec={
  teamSize:5,lanes:3,theme:'ice',fog:true,difficulty:'normal',minutes:10,
  art:{style:'cinematic',palette:'#6fe3ff',landscape:'crossing',settlement:'citadel',intensity:78,wildlife:true,bridges:true,weatherEffects:true,boss:true},
  towerPower:108,waveSeconds:20,startingGold:500,
  rules:{towerHp:1550,coreHp:2800,creeps:5,xpRate:110,goldRate:110,respawnSeconds:6,neutralPower:115},
  heroes:roster.map(hero=>hero.id),customHeroes:roster,customItems:relics,
  terrain:grove.flatMap(t=>[t,{kind:t.kind,x:1000-t.x,y:1000-t.y}]),
}

const formation:Hero['role'][]=['mage','assassin','ranger','support','warden']
const lanes=[1,0,2,2,0]

export function preferredLane(spec:ArenaSpec,role:Hero['role']){
  if(spec.lanes===1)return 0
  if(role==='mage'&&spec.lanes===3)return 1
  return role==='support'||role==='ranger'?spec.lanes-1:0
}

// Draft from the actual roster. Balance opposing roles when possible, avoid
// repeats until every hero has a seat and mirror small rosters fairly.
function draftArena(spec:ArenaSpec,player:Hero,lane:number,seed:number){
  const roster=arenaHeroes(spec)
  const n=spec.teamSize,heroes:Hero[]=[]
  let order=seed>>>0
  const rank=new Map(roster.map(h=>{
    order=(Math.imul(order,1664525)+1013904223)>>>0
    return [h,order]
  }))
  for(let i=0;i<n*2;i++){
    const side=heroes.slice(i<n?0:n)
    const ideal=i<n?undefined:heroes[i-n].role
    const cost=(h:Hero)=>side.filter(x=>x===h).length*100+heroes.filter(x=>x===h).length*20
      +Number(!!ideal&&h.role!==ideal)*6+side.filter(x=>x.role===h.role).length*2+rank.get(h)!/4294967296
    heroes.push(i===0?player:roster.reduce((a,b)=>cost(a)<=cost(b)?a:b))
  }
  const state=createArena(spec,seed,Object.fromEntries(heroes.map((h,i)=>[i,h.id])))
  state.advanced={}
  const counts=state.paths.map(()=>0)
  for(let i=0;i<n;i++){
    const preferred=i===0&&state.paths[lane]?lane:preferredLane(spec,heroes[i].role)
    const min=Math.min(...counts)
    const assigned=counts[preferred]===min?preferred:counts.indexOf(min)
    counts[assigned]++
    for(const seat of [i,i+n]){
      state.units[seat].bot=seat!==0
      state.units[seat].lane=assigned
    }
  }
  return state
}

/** Draft opposite pairs for a solo game. Swapping the human into seat zero
 * keeps the engine's input convention, even on a side lane. */
export function draftFrost(heroId:string,lane:number,seed:number,spec:ArenaSpec=frostSpec):ArenaState{
  const heroes=arenaHeroes(spec)
  const player=heroes.find(hero=>hero.id===heroId)??heroes[0]
  if(!supportsFrost(spec))return draftArena(spec,player,lane,seed)
  const own=formation.indexOf(player.role)
  const target=lanes[own]===lane||!lanes.includes(lane)?own:lanes.indexOf(lane)
  const positions=[...lanes]
  positions[own]=lanes[target]
  positions[target]=lanes[own]
  // Mix sequential seeds the same way as createArena before drawing pairs.
  const mixed=Math.imul(seed^(seed>>>16),0x7feb352d)
  const choices=Math.imul(mixed^(mixed>>>15),0x846ca68b)>>>27
  const seats:Record<number,string>={}
  for(const [i,role] of formation.entries()){
    const pair=heroes.filter(hero=>hero.role===role)
    if(pair.length!==2)throw new Error('Frostveil requires two heroes per role.')
    const pick=i===own?pair.indexOf(player):(choices>>i)&1
    seats[i]=pair[pick].id
    seats[i+5]=pair[1-pick].id
  }
  seats[own]=seats[0]
  seats[0]=player.id
  const middle=positions[0]
  positions[0]=positions[own]
  positions[own]=middle
  const state=createArena(spec,seed,seats)
  state.advanced={}
  for(const u of state.units){
    if(u.kind!=='hero')continue
    u.bot=u.id!==0
    if(u.team===0)u.lane=positions[u.id]
  }
  return state
}
