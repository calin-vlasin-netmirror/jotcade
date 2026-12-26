import type {ArenaSpec,ArenaState,Item,Point,Team,Unit} from './types'
import {HZ,defaultRules} from './types'
import {arenaMap,homeBase,towerPosition,inShop,point,towards,sq} from './world'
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
  for(const id of u.items){const item=getItem(s.spec,id); if(item?.stat===stat)n+=item.amount}
  return n
}
export function recalculate(s:ArenaState,u:Unit){
  const h=getHero(s.spec,u.hero)!
  const level=u.level-1
  const hp=h.hp+75*level+bonus(s,u,'hp'),mana=h.mana+19*level+bonus(s,u,'mana')
  u.hp=Math.max(1,Math.min(hp,u.hp+hp-u.maxHp)); u.maxHp=hp
  u.mana=Math.max(0,Math.min(mana,u.mana+mana-u.maxMana)); u.maxMana=mana
  u.speed=Math.min(115,h.speed+bonus(s,u,'speed'))
  u.damage=h.damage+6*level+bonus(s,u,'damage')
  u.armor=h.armor+2*level+bonus(s,u,'armor')
  u.attackSpeed=Math.min(4,h.attackSpeed*(1+0.03*level+bonus(s,u,'attackSpeed')/100))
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
    const core=unit(s,'core',team,homeBase(s,team),rules.coreHp,86,124,0,26)
    core.armor=20
    for(const [i,path] of s.paths.entries()){
      const p=towerPosition(spec,path,team,i)
      const tower=unit(s,'tower',team,p,rules.towerHp,Math.round(spec.towerPower*0.85),136,0,18)
      tower.lane=i;tower.armor=12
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
  const count=s.spec.rules?.creeps??defaultRules.creeps
  const siege=Math.max(0,Math.min(1,(s.tick/(s.spec.minutes*60*HZ)-.55)/.35))
  const cap=Math.floor(Math.max(90,count*20)/(s.spec.lanes*2))
  for(const [lane,path] of s.paths.entries())for(const team of [0,1] as const){
    let slots=cap
    for(const u of s.units)if(u.kind==='creep'&&u.team===team&&u.lane===lane)slots--
    for(let n=0;n<Math.min(slots,count);n++){
      const ranged=n%4===3
      const step=team?-1:1,idx=team?path.length-1:0
      const p=towards(path[idx],path[idx+step],82-(n%4)*18)
      if(n>=4){
        const dx=p.x-path[idx].x,dy=p.y-path[idx].y
        const offset=(n>=8?16:-16)/Math.sqrt(dx*dx+dy*dy)
        p.x-=dy*offset;p.y+=dx*offset
      }
      const u=unit(s,'creep',team,p,(ranged?128:203)+power*32,(ranged?22:16)+4*power,ranged?89:22,39,8)
      // Strengthen the first existing melee unit of each late wave, not
      // the entire wave. Keep authored wave sizes and defender rewards.
      if(n===0&&siege>0){
        u.hp=u.maxHp=Math.round(u.hp*(1+3.5*siege))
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
  u.gold+=Math.floor(item.cost*0.6)
  u.items.splice(slot,1)
  recalculate(s,u)
  return true
}
export function useItem(s:ArenaState,u:Unit,slot:number){
  if(u.itemCd||!u.items[slot])return
  const item=getItem(s.spec,u.items[slot])!
  if(!item.active)return
  u.itemCd=18*HZ
  if(item.active==='heal')u.hp=Math.min(u.maxHp,u.hp+Math.round(u.maxHp*0.22))
  if(item.active==='haste')u.haste=6*HZ
  if(item.active==='shield'){u.shield=230;u.ward=6*HZ}
  s.effects.push({...point(u),from:point(u),kind:item.active==='heal'?'mend':item.active,team:u.team,radius:32,ttl:6})
}
export function goldEarned(s:ArenaState,amount:number){
  return Math.round(amount*(s.spec.rules?.goldRate??defaultRules.goldRate)/100)
}
export function gainXP(s:ArenaState,u:Unit,amount:number){
  if(u.level>=20)return
  u.xp+=Math.round(amount*(s.spec.rules?.xpRate??defaultRules.xpRate))/100
  while(u.xp>=u.nextXp&&u.level<20){
    u.level++;u.xp-=u.nextXp;u.nextXp=85+15*u.level
    recalculate(s,u)
    s.effects.push({...point(u),from:point(u),kind:'level',team:u.team,radius:34,ttl:7})
  }
}
export function second(s:ArenaState,u:Unit){
  if(u.kind==='hero'){
    u.gold+=goldEarned(s,3)
    const atBase=sq(u,homeBase(s,u.team))<=SHOP_RANGE_SQ
    u.hp=Math.min(u.maxHp,u.hp+3+bonus(s,u,'regen')+(atBase?Math.ceil(u.maxHp*0.14):0))
    u.mana=Math.min(u.maxMana,u.mana+7+(atBase?44:0))
    gainXP(s,u,1)
  }else if(u.kind==='neutral'&&sq(u,u.home)<25&&s.tick-u.lastHit>6*HZ)u.hp=u.maxHp
}
const SHOP_RANGE_SQ=85**2
