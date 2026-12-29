import {HZ,type ArenaState,type Unit} from './types'
import {getHero,getItem} from './catalog'
import {guardedTower,sq,walk,homeBase,inShop,lineClear} from './world'
import {buyItem,useItem} from './units'
import {attack,cast,structure} from './combat'
import {near} from './spatial'
import {tacticalBot} from './tacticalBot'

export function closest(s:ArenaState,u:Unit,range:number,includeNeutral=false){
  let best:Unit|undefined,score=Infinity
  for(const t of near(s,u)){
    if(t.team===u.team||t.hp<=0||(t.team===2&&!includeNeutral))continue
    const d=sq(u,t)
    if(d>(range+t.radius)**2||s.advanced&&!lineClear(s,u,t)||guardedTower(s,t))continue
    let priority=d
    // Towers focus waves unless a hero attacks an ally near the tower.
    if(structure(u)&&t.kind==='hero'){
      const provoked=s.units.some(h=>h.kind==='hero'&&h.team===u.team&&h.lastBy===t.id&&h.hp>0
        &&s.tick-h.lastHit<25&&sq(u,h)<165**2)
      priority+=provoked?-40000:40000
    }else if(u.kind==='hero'&&t.kind==='hero')priority*=0.63
    if(priority<score||priority===score&&best&&t.id<best.id){score=priority;best=t}
  }
  return best
}
export function engage(s:ArenaState,u:Unit,t:Unit,chase=true){
  if(sq(t,u)<=(u.range+t.radius)**2&&(!s.advanced||lineClear(s,u,t)))attack(s,u,t)
  else if(chase&&u.speed)walk(s,u,t)
}
function lanePoint(s:ArenaState,u:Unit){
  const path=s.paths[u.lane]
  return path[u.team?path.length-1-u.waypoint:u.waypoint]
}
function advance(s:ArenaState,u:Unit){
  const path=s.paths[u.lane]
  if(u.waypoint<path.length-1&&sq(u,lanePoint(s,u))<28**2)u.waypoint++
  const dest=lanePoint(s,u)
  // Stagger the march across each lane. A whole wave following the same
  // exact centerline would collapse into one sprite after its first fight.
  const prev=path[u.team?path.length-u.waypoint:u.waypoint-1]
  if(!prev)return walk(s,u,dest)
  // Match offsets by formation slot. An absolute ID depends on how many
  // units the other side spawned, which skewed otherwise mirrored waves.
  const slot=u.kind==='hero'?u.id%s.spec.teamSize:Math.floor(Math.sqrt(sq(u.home,homeBase(s,u.team)))/18)
  const offset=((slot%3)-1)*9/Math.sqrt(sq(prev,dest))
  walk(s,u,{x:dest.x-offset*(dest.y-prev.y),y:dest.y+offset*(dest.x-prev.x)})
}
export function minion(s:ArenaState,u:Unit,byId:Map<number,Unit>){
  if(u.kind==='neutral'){
    const attacker=byId.get(u.lastBy)
    if(attacker?.hp&&sq(u.home,attacker)<148**2&&s.tick-u.lastHit<8*HZ){
      engage(s,u,attacker)
    }else if(sq(u.home,u)>1)walk(s,u,u.home)
    return
  }
  if(structure(u)){
    if(!u.attackCd){
      const target=closest(s,u,u.range)
      if(target)attack(s,u,target)
    }
    return
  }
  const siege=u.radius>8&&s.units.find(t=>t.team!==u.team&&t.hp>0&&structure(t)&&sq(t,u)<150**2)
  const t=siege||closest(s,u,Math.max(72,u.range))
  if(t)engage(s,u,t)
  else advance(s,u)
}
function stock(s:ArenaState,u:Unit){
  if(u.gold<150||!inShop(s,u))return
  const role=getHero(s.spec,u.hero)!.role
  const stats=role==='mage'||role==='support'?['spell','hp','mana']:role==='warden'?['armor','damage','hp']:['damage','attackSpeed','lifesteal']
  for(let i=0;i<4;i++){
    let bought=false
    for(const stat of stats){
      const tier=u.items.find(k=>k.startsWith(stat+'-'))
      const level=tier?Number(tier.split('-')[1]):0
      if(level<10&&buyItem(s,u,stat+'-'+(level+1))){bought=true;break}
    }
    if(!bought)break
  }
}
function plan(s:ArenaState,u:Unit){
  const base=homeBase(s,u.team),safe=sq(base,u)<90**2
  stock(s,u)
  if(u.hp<u.maxHp*.5&&!u.itemCd){
    const i=u.items.findIndex(k=>getItem(s.spec,k)?.active)
    if(i!==-1)useItem(s,u,i)
  }
  const difficult=s.spec.difficulty
  const retreat=(u.goal&&sq(u.goal,base)===0&&u.hp<u.maxHp*.86)||u.hp<u.maxHp*(difficult==='hard'?.32:.21)
  if(retreat){
    u.target=-1;u.goal=base;u.waypoint=1
    for(const [idx,a] of getHero(s.spec,u.hero)!.abilities.entries()){
      if(safe||!['mend','haste','blink','dash','shield'].includes(a.kind))continue
      if(cast(s,u,idx,base))break
    }
    return
  }
  u.goal=null
  const late=s.tick>s.spec.minutes*60*HZ*.6
  // Commit to a vulnerable objective while a nearby wave takes tower fire.
  const objective=late&&s.units.find(t=>t.team!==u.team&&structure(t)&&t.hp>0&&sq(u,t)<150**2&&
    s.units.some(w=>w.kind==='creep'&&w.team===u.team&&w.hp>0&&sq(w,t)<140**2))
  let target=objective||closest(s,u,difficult==='hard'?144:116)
  if(!target&&difficult==='hard'&&u.hp>u.maxHp*.7){
    target=s.units.find(t=>t.hp>0&&t.kind==='neutral'&&sq(u,t)<=70**2)
  }
  if(!target){
    const invader=s.units.find(t=>t.team!==u.team&&t.team!==2&&t.hp>0&&sq(base,t)<135**2)
    if(invader&&sq(u,base)<330**2)target=invader
  }
  u.target=target?.id??-1
  if(!target||structure(target))return
  const abilities=getHero(s.spec,u.hero)!.abilities
  for(const i of [3,0,1,2]){
    const a=abilities[i]
    if(a.kind==='mend'&&u.hp>u.maxHp*.75&&!s.units.some(t=>t.team===u.team&&t.kind==='hero'&&t.hp<t.maxHp*.6&&sq(t,u)<=a.radius**2))continue
    if(a.kind==='blink')continue
    if(a.kind==='dash'){
      // Save the escape for a real engagement. Don't dive through the
      // frontline into an enemy tower just to take a last hit on a creep.
      if(target.kind!=='hero'||sq(u,target)<u.range**2||u.hp<u.maxHp*.52)continue
      if(s.units.some(t=>t.team!==u.team&&structure(t)&&t.hp>0&&sq(t,target)<(t.range+12)**2))continue
    }
    if(a.kind==='nova'&&sq(u,target)>a.radius**2)continue
    if(i===3&&(target.kind!=='hero'||difficult==='easy'))continue
    if(cast(s,u,i,target,target))break
  }
}
function formation(s:ArenaState,u:Unit,target:Unit|undefined){
  // Wait for the nearest friendly wave before tanking a tower.
  const tower=s.units.find(t=>structure(t)&&t.team!==u.team&&t.hp>0&&sq(u,t)<180**2)
  if(!tower||s.units.some(t=>t.team===u.team&&t.kind==='creep'&&t.hp&&sq(t,tower)<140**2))return false
  if(target&&target.kind==='hero'&&sq(u,target)<u.range**2)return false
  if(sq(u,tower)<154**2)walk(s,u,homeBase(s,u.team))
  return true
}
export function bot(s:ArenaState,u:Unit,byId:Map<number,Unit>){
  if(s.advanced)return tacticalBot(s,u,byId,advance)
  const interval=s.spec.difficulty==='hard'?3:s.spec.difficulty==='normal'?5:10
  if(s.tick===1||(s.tick+u.id)%interval===0)plan(s,u)
  if(u.goal){walk(s,u,u.goal);return}
  const t=byId.get(u.target)
  if(formation(s,u,t))return
  if(t&&t.hp>0&&sq(t,u)<155**2)engage(s,u,t)
  else advance(s,u)
}
