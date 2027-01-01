import type { Ability, ArenaSpec, Hero, Item } from './types'

type Skill=Ability['kind']
function skill(name:string,kind:Skill,target:Ability['target'],range:number,radius:number,power:number,mana:number,cooldown:number,description:string):Ability {
  return {name,kind,target,range,radius,power,mana,cooldown,description}
}
const spells={
  bolt:skill('Arc lance','bolt','enemy',164,0,108,22,3,'Strike a single target from afar.'),
  dash:skill('Phase cut','dash','point',104,55,88,28,6,'Rush to a point and cleave on arrival.'),
  nova:skill('Echo ring','nova','self',0,92,125,36,6,'Blast all nearby foes.'),
  mend:skill('Bloom','mend','self',0,116,110,42,9,'Restore health to allies nearby.'),
  frost:skill('Ice field','frost','point',128,64,72,30,6,'Chill an area, slowing enemies for 3s.'),
  stun:skill('Shock lock','stun','enemy',112,0,76,35,8,'Silence and root a foe for 1.5s.'),
  haste:skill('Tailwind','haste','self',0,95,40,22,10,'Accelerate allies for 5s.'),
  poison:skill('Briar sting','poison','enemy',145,0,54,24,5,'Wound and poison an enemy for 5s.'),
  meteor:skill('Starfall','meteor','point',175,78,160,54,11,'Crush a wide area with an astral impact.'),
  drain:skill('Siphon','drain','enemy',112,0,91,32,6,'Steal health from a nearby enemy.'),
  shield:skill('Sun wall','shield','self',0,85,145,34,11,'Protect nearby allies with a barrier for 6s.'),
  blink:skill('Slipstream','blink','point',154,0,0,22,8,'Blink to a point, crossing terrain.')
}
type Stats=[number,number,number,number,number,number,number]
const stats:Record<Hero['role'],Stats>={
  // health, mana, damage, range, speed, armor, attacks per second
  warden:[1080,225,51,32,51,32,0.95],
  ranger:[660,270,48,118,55,8,1.18],
  mage:[640,455,42,103,53,9,0.93],
  assassin:[775,280,55,35,63,12,1.34],
  support:[780,395,40,92,54,16,1.03],
}
function hero(id:string,name:string,color:string,role:Hero['role'],a:Skill,b:Skill,c:Skill,ult:Skill,ultimate:string):Hero {
  const [hp,mana,damage,range,speed,armor,attackSpeed]=stats[role]
  // Two melee divers lack the reliable blink escapes of the other assassins.
  const durability=id==='razorfin'?165:id==='cinder'?50:0
  return {id,name,color,role,hp:hp+durability,mana,damage:id==='sable'?damage-4:damage,range,speed,armor,attackSpeed,
    abilities:[spells[a],id==='razorfin'?{...spells[b],power:115,cooldown:5}:spells[b],spells[c],{...spells[ult],name:ultimate,
      power:Math.round(spells[ult].power*(id==='sable'?1.8:2.1)),cooldown:22,mana:75}]}
}
export const heroes:Hero[]=[
  hero('flint','Flint','#ff974f','warden','dash','shield','stun','nova','Forge eruption'),
  hero('sable','Sable','#71efe1','ranger','bolt','blink','poison','meteor','Rain of glass'),
  hero('lumen','Lumen','#d395ff','mage','frost','bolt','blink','meteor','Shattered sky'),
  hero('vireo','Vireo','#95e88a','support','mend','frost','haste','shield','Canopy'),
  hero('razorfin','Razorfin','#49b2ff','assassin','dash','drain','haste','bolt','Depth charge'),
  hero('silica','Silica','#ede090','warden','shield','dash','frost','stun','Crystallize'),
  hero('pip','Pip','#f689a7','ranger','poison','haste','stun','bolt','Bullseye'),
  hero('rime','Rime','#91eaff','mage','stun','bolt','shield','frost','Winter grasp'),
  hero('dawn','Dawn','#fcce50','support','mend','stun','shield','nova','Sunrise'),
  hero('umbra','Umbra','#ac92ff','assassin','blink','stun','poison','drain','Night harvest'),
  hero('briar','Briar','#83cc54','warden','dash','drain','shield','mend','Old roots'),
  hero('kestrel','Kestrel','#ffc379','ranger','bolt','frost','haste','dash','Talon dive'),
  hero('vega','Vega','#e7a1e5','mage','meteor','blink','frost','nova','Gravity well'),
  hero('fen','Fen','#64e3b6','support','haste','poison','mend','meteor','Spore cloud'),
  hero('cinder','Cinder','#ff785b','assassin','dash','nova','stun','meteor','Pyre'),
  hero('tide','Tide','#5ec4de','warden','frost','stun','mend','dash','Breaker'),
  hero('reed','Reed','#b6ee77','ranger','blink','bolt','drain','poison','Serpent bite'),
  hero('quartz','Quartz','#dcf4ff','mage','bolt','stun','drain','shield','Prism ward'),
  hero('wisp','Wisp','#ffd4a1','support','blink','shield','bolt','mend','Guiding star'),
  hero('silk','Silk','#d47db2','assassin','poison','blink','dash','stun','Silk trap')
]
// Ten enhancement paths. Each tier can be forged from the preceding component
// or bought directly. Higher tiers unlock a shared active cooldown.
const families:[Item['stat'],string,string,number,string][]=[
  ['hp','Heart','#f37281',75,'health'],['mana','Lens','#76bff5',38,'mana'],
  ['damage','Blade','#ffc578',7,'attack'],['armor','Plate','#acbed7',9,'armor'],
  ['speed','Boots','#75edd4',4,'speed'],['attackSpeed','Bow','#e9da83',8,'% attack speed'],
  ['regen','Bud','#8ae684',2,'HP/sec'],['spell','Focus','#be89ff',8,'% spell power'],
  ['lifesteal','Fang','#ed83ab',3,'% lifesteal'],['crit','Edge','#efab79',4,'% critical chance']
]
const tiers=['River','Jade','Moon','Ember','Dusk','Storm','Solar','Dawn','Astral','Eternal']
export const items:Item[]=tiers.flatMap((tier,i)=>families.map(([stat,name,color,step,label],j):Item=>{
  const active=i<2?undefined:(['heal','shield','haste'] as const)[j%3]
  const amount=step*(i+1)
  return {id:stat+'-'+(i+1),name:tier+' '+name,stat,color,amount,cost:150+170*i+30*i*i,
    recipe:i?[stat+'-'+i]:[],description:'+'+amount+' '+label+(active?' · Activate '+active:''),
    ...(active?{active}:{})}
}))
export const heroById=new Map(heroes.map(h=>[h.id,h]))
export const itemById=new Map(items.map(i=>[i.id,i]))
export function getHero(spec:ArenaSpec,id:string){return spec.customHeroes?.find(h=>h.id===id)??heroById.get(id)}
export function getItem(spec:ArenaSpec,id:string){return spec.customItems?.find(i=>i.id===id)??itemById.get(id)}
export function arenaHeroes(spec:ArenaSpec){return spec.heroes.map(id=>getHero(spec,id)!)}
/** The names of the roster by id. Empty for every other kind of game. */
export const rosterNames=(spec?:ArenaSpec):Record<string,string>=>Object.fromEntries(spec?arenaHeroes(spec).map(h=>[h.id,h.name]):[])
export function arenaItems(spec:ArenaSpec){
  const all=new Map(itemById)
  for(const item of spec.customItems??[])all.set(item.id,item)
  return [...all.values()]
}
