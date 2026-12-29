import type {ArenaSpec,ArenaState,Item,Point,Team,Unit} from './types'
import {HZ,defaultGrowth,defaultRules,rule} from './types'
import {arenaMap,homeBase,towerPosition,towersPerLane,inShop,point,towards,sq} from './world'
import {getHero,getItem,itemById} from './catalog'

// All random branches use server-owned state, including hero drafting.
export function roll(s:ArenaState){
  s.seed=(Math.imul(1664525,s.seed)+1013904223)>>>0
  return s.seed/4294967296
}
export function unit(s:ArenaState,kind:Unit['kind'],team:Unit['team'],p:Point,hp:number,damage:number,range:number,speed:number,radius:number):Unit{
  const u:Unit={id:s.nextId++,kind,team,x:p.x,y:p.y,radius,hp,maxHp:hp,mana:0,maxMana:0,damage,range,speed,
    armor:0,attackSpeed:1,hero:'',bot:true,gold:0,xp:0,nextXp:100,level:1,items:[],kills:0,deaths:0,
    assists:0,lane:0,target:-1,goal:null,respawn:0,cooldowns:[],itemCd:0,attackCd:0,
    stun:0,slow:0,poison:0,haste:0,shield:0,ward:0,poisonBy:-1,lastHit:-1000,lastBy:-1,home:point(p),waypoint:0}
  s.units.push(u)
  return u
}
export function bonus(s:ArenaState,u:Unit,stat:Item['stat']){
  let n=0
  for(const id of u.items){
    const item=getItem(s.spec,id)
    if(item?.stat===stat)n+=item.amount
    if(item?.extra)for(const e of item.extra)if(e.stat===stat)n+=e.amount
  }
  return n
}
export function recalculate(s:ArenaState,u:Unit){
  const h=getHero(s.spec,u.hero)!
  const level=u.level-1,grow={...defaultGrowth,...h.growth}
  const hp=h.hp+grow.hp*level+bonus(s,u,'hp'),mana=h.mana+grow.mana*level+bonus(s,u,'mana')
  u.hp=Math.max(1,Math.min(hp,u.hp+hp-u.maxHp)); u.maxHp=hp
  u.mana=Math.max(0,Math.min(mana,u.mana+mana-u.maxMana)); u.maxMana=mana
  u.speed=Math.min(115,h.speed+bonus(s,u,'speed'))
  u.damage=h.damage+grow.damage*level+bonus(s,u,'damage')
  u.armor=h.armor+grow.armor*level+bonus(s,u,'armor')
  u.attackSpeed=Math.min(4,h.attackSpeed*(1+grow.attackSpeed/100*level+bonus(s,u,'attackSpeed')/100))
}
export function createArena(spec:ArenaSpec,seed:number,seats:Record<number,string>={}):ArenaState{
  const rules={...defaultRules,...spec.rules}
  // Spread nearby seeds across different opening picks during balance sweeps.
  let mixed=Math.imul(seed^(seed>>>16),0x7feb352d)
  mixed=Math.imul(mixed^(mixed>>>15),0x846ca68b)
  const s:ArenaState={spec,seed:(mixed^(mixed>>>16))>>>0,tick:0,winner:null,kills:[0,0],units:[],nextId:0,
    ...arenaMap(spec),projectiles:[],effects:[]}
  const pool=[...spec.heroes]
  for(let i=0;i<spec.teamSize*2;i++){
    const team:Team=i>=spec.teamSize?1:0
    if(!pool.length)pool.push(...spec.heroes)
    const supplied=spec.heroes.includes(seats[i])
    const id=supplied?seats[i]:pool[Math.floor(roll(s)*pool.length)]
    if(pool.includes(id))pool.splice(pool.indexOf(id),1)
    const h=getHero(spec,id)!
    const angle=2*Math.PI*i/spec.teamSize+(team?Math.PI:0)
    const home=homeBase(s,team)
    const p={x:home.x+Math.cos(angle)*38,y:home.y+Math.sin(angle)*38}
    const u=unit(s,'hero',team,p,h.hp,h.damage,h.range,h.speed,11)
    u.bot=!supplied;u.hero=h.id;u.gold=spec.startingGold;u.cooldowns=[0,0,0,0]
    u.lane=spec.lanes===1?0:spec.lanes===2?i%spec.teamSize%2:[1,0,2,2,0][i%spec.teamSize]
    u.waypoint=1
    recalculate(s,u)
  }
  for(const team of [0,1] as const){
    const core=unit(s,'core',team,homeBase(s,team),rules.coreHp,rules.coreDamage,124,0,26)
    core.armor=rules.coreArmor
    // Outer towers first. The order tells which one protects the next.
    for(const [i,path] of s.paths.entries())for(let step=0;step<towersPerLane(spec);step++){
      const p=towerPosition(spec,path,team,i,step)
      const tower=unit(s,'tower',team,p,rules.towerHp,Math.round(spec.towerPower*0.85),rules.towerRange,0,18)
      tower.lane=i;tower.armor=rules.towerArmor;tower.attackSpeed=rules.towerSpeed/100
    }
  }
  for(const t of s.terrain)if(t.kind==='camp'){
    const mob=unit(s,'neutral',2,t,Math.round(4.55*rules.neutralPower),Math.round(0.34*rules.neutralPower),35,32,16)
    mob.armor=15
  }
  return s
}
export function spawnWave(s:ArenaState){
  const minute=Math.floor(s.tick/(HZ*60))
  const power=Math.floor(minute*10/s.spec.minutes)
  const count=rule(s.spec,'creeps'),ranks=4-rule(s.spec,'rangedCreeps')
  const tough=rule(s.spec,'creepHp')/100,strong=rule(s.spec,'creepDamage')/100
  const growth=power*(rule(s.spec,'creepGrowth')/100),heavy=3.5*(rule(s.spec,'siegePower')/100)
  const speed=rule(s.spec,'creepSpeed'),armor=rule(s.spec,'creepArmor')
  const siege=Math.max(0,Math.min(1,(s.tick/(s.spec.minutes*60*HZ)-.55)/.35))
  const cap=Math.floor(Math.max(90,count*20)/(s.spec.lanes*2))
  for(const [lane,path] of s.paths.entries())for(const team of [0,1] as const){
    let slots=cap
    for(const u of s.units)if(u.kind==='creep'&&u.team===team&&u.lane===lane)slots--
    for(let n=0;n<Math.min(slots,count);n++){
      const ranged=n%4>=ranks
      const step=team?-1:1,idx=team?path.length-1:0
      const p=towards(path[idx],path[idx+step],82-(n%4)*18)
      if(n>=4){
        const dx=p.x-path[idx].x,dy=p.y-path[idx].y
        const offset=(n>=8?16:-16)/Math.sqrt(dx*dx+dy*dy)
        p.x-=dy*offset;p.y+=dx*offset
      }
      const u=unit(s,'creep',team,p,Math.round(((ranged?128:203)+growth*32)*tough),
        Math.round(((ranged?22:16)+4*growth)*strong),ranged?89:22,speed,8)
      u.armor=armor
      // Strengthen the first existing melee unit of each late wave, not
      // the entire wave. Keep authored wave sizes and defender rewards.
      if(n===0&&siege>0&&heavy){
        u.hp=u.maxHp=Math.round(u.hp*(1+heavy*siege))
        u.radius=11
      }
      u.lane=lane;u.waypoint=1
    }
  }
}
function price(u:Unit,item:Item,spec?:ArenaSpec){
  const inventory=[...u.items]
  let cost=item.cost
  for(const part of item.recipe){
    const k=inventory.indexOf(part)
    if(k<0)continue
    cost-=(spec?getItem(spec,part):itemById.get(part))?.cost??0
    inventory.splice(k,1)
  }
  return {inventory,cost:Math.max(1,cost)}
}
export function itemPrice(u:Unit,item:Item,spec?:ArenaSpec){return price(u,item,spec).cost}
export function buyItem(s:ArenaState,u:Unit,id:string){
  const item=getItem(s.spec,id)
  if(!item||!inShop(s,u))return false
  const {inventory,cost}=price(u,item,s.spec)
  if(u.gold<cost||inventory.length>=6)return false
  u.gold-=cost
  u.items=[...inventory,id]
  recalculate(s,u)
  return true
}
export function sellItem(s:ArenaState,u:Unit,slot:number){
  if(!u.items[slot]||!inShop(s,u))return false
  const item=getItem(s.spec,u.items[slot])!
  u.gold+=Math.floor(item.cost*(rule(s.spec,'sellBack')/100))
  u.items.splice(slot,1)
  recalculate(s,u)
  return true
}
/** Percent of health, seconds and shield points. */
export const itemPower={heal:22,haste:6,shield:230}
export function useItem(s:ArenaState,u:Unit,slot:number){
  if(u.itemCd||!u.items[slot])return
  const item=getItem(s.spec,u.items[slot])!
  if(!item.active)return
  u.itemCd=rule(s.spec,'itemCooldown')*HZ
  if(item.active==='heal')u.hp=Math.min(u.maxHp,u.hp+Math.round(u.maxHp*((item.power??itemPower.heal)/100)))
  if(item.active==='haste'){u.haste=(item.power??itemPower.haste)*HZ;delete u.hasteBy}
  if(item.active==='shield'){u.shield=item.power??itemPower.shield;u.ward=6*HZ}
  s.effects.push({...point(u),from:point(u),kind:item.active==='heal'?'mend':item.active,team:u.team,radius:32,ttl:6})
}
/** The level that unlocks the fourth ability. */
export const ultimateLevel=(spec:ArenaSpec)=>Math.min(rule(spec,'ultimateLevel'),rule(spec,'maxLevel'))
export function goldEarned(s:ArenaState,amount:number){
  return Math.round(amount*rule(s.spec,'goldRate')/100)
}
export function gainXP(s:ArenaState,u:Unit,amount:number){
  const last=rule(s.spec,'maxLevel')
  if(u.level>=last)return
  u.xp+=Math.round(amount*rule(s.spec,'xpRate'))/100
  while(u.xp>=u.nextXp&&u.level<last){
    u.level++;u.xp-=u.nextXp;u.nextXp=85+15*u.level
    recalculate(s,u)
    s.effects.push({...point(u),from:point(u),kind:'level',team:u.team,radius:34,ttl:7})
  }
}
export function second(s:ArenaState,u:Unit){
  if(u.kind==='hero'){
    u.gold+=goldEarned(s,rule(s.spec,'passiveGold'))
    const regen=getHero(s.spec,u.hero)?.regen
    const atBase=sq(u,homeBase(s,u.team))<=SHOP_RANGE_SQ
    u.hp=Math.min(u.maxHp,u.hp+(regen?.hp??3)+bonus(s,u,'regen')+(atBase?Math.ceil(u.maxHp*0.14):0))
    u.mana=Math.min(u.maxMana,u.mana+(regen?.mana??7)+(atBase?44:0))
    gainXP(s,u,1)
  }else if(u.kind==='neutral'&&sq(u,u.home)<25&&s.tick-u.lastHit>6*HZ)u.hp=u.maxHp
}
const SHOP_RANGE_SQ=85**2
