import {HZ,type ArenaState,type Unit,type Point,type Item,type Hero} from './types'
import {getHero,getItem} from './catalog'
import {attack,cast,foe,structure} from './combat'
import {buyItem,useItem,itemPrice,ultimateLevel} from './units'
import {coreOpen,guardedTower,inShop,lineClear,towards,point,sq,homeBase,walk} from './world'
import {near} from './spatial'
import {coordinate,rejoinLane,type Order,type TeamTactics} from './tactics'

const health=(u:Unit)=>u.hp/u.maxHp
const builds:Record<Hero['role'],Item['stat'][]>={
  support:['spell','mana','hp','speed','regen'],
  warden:['armor','hp','damage','regen','speed'],
  mage:['spell','mana','hp','speed','armor'],
  assassin:['damage','speed','lifesteal','crit','hp'],
  ranger:['damage','attackSpeed','lifesteal','crit','speed'],
}

// Spend the same gold under the same recipe and shop restrictions as players.
// An observed fed rival or a string of deaths changes the next purchase.
function equip(s:ArenaState,u:Unit,role:Hero['role'],plan:TeamTactics){
  if(u.gold<150||!inShop(s,u))return
  const threats=Object.values(plan.known).sort((a,b)=>b.threat-a.threat)
  const build=new Set<Item['stat']>()
  if(u.deaths>u.kills||threats[0]?.threat>=4){
    build.add(threats[0]?.range>=85&&role==='assassin'?'speed':'armor')
    build.add('hp')
  }
  if(u.mana<u.maxMana*.18&&role==='mage')build.add('mana')
  for(const stat of builds[role])build.add(stat)
  for(const stat of build){
    const held=u.items.map(id=>getItem(s.spec,id)!).find(i=>i.stat===stat)
    const options=[...(s.spec.customItems??[]).filter(i=>i.stat===stat),...Array.from({length:10},(_,i)=>getItem(s.spec,stat+'-'+(i+1))!)]
    // Upgrade an equipped component in place. Never fill slots with duplicate
    // starters or spend gold on a stat downgrade when a project overrides gear.
    const next=options.filter(i=>i.amount>(held?.amount??0)&&(!held||i.recipe.includes(held.id))
      &&itemPrice(u,i,s.spec)<=u.gold).sort((a,b)=>b.amount-a.amount||a.cost-b.cost)[0]
    if(next)buyItem(s,u,next.id)
    if(u.gold<150)break
  }
}
function activate(s:ArenaState,u:Unit,fighting:boolean,flee:boolean){
  if(u.itemCd)return
  const active=u.items.map(id=>getItem(s.spec,id)!.active)
  for(const kind of ['heal','shield','haste'] as const){
    if(kind==='heal'?health(u)>.73:kind==='shield'?u.shield||!fighting:(!flee&&!fighting)||u.haste)continue
    const index=active.indexOf(kind)
    if(index>=0){useItem(s,u,index);return}
  }
}

function siegeReady(s:ArenaState,u:Unit,t:Unit){
  if(s.units.some(v=>v.team===u.team&&v.kind==='creep'&&v.hp>0&&sq(v,t)<150**2))return true
  // Two healthy teammates can split the risk of a late dive after their
  // escort falls. Reduced damage still applies without a wave.
  return t.kind==='core'&&s.tick>s.spec.minutes*60*HZ*.55&&health(u)>.38&&
    s.units.some(v=>v!==u&&v.team===u.team&&v.kind==='hero'&&health(v)>.38&&sq(v,t)<195**2)
}

function chooseTarget(s:ArenaState,u:Unit,role:Hero['role'],job:Order|undefined){
  let target:Unit|undefined,best=-Infinity
  for(const t of near(s,u)){
    if(t.team===u.team||t.hp<=0||t.team===2&&job?.target!==t.id)continue
    const d=sq(u,t)
    if(d>155**2||!lineClear(s,u,t))continue
    let score=1-d/155**2
    if(t.kind==='hero'){
      score+=2+(1-health(t))*(role==='assassin'?4:2)
      if(t.windup&&t.windup.kind!=='attack')score+=1
      if(t.stun||t.slow||t.poison)score+=.55
      if(t.id===job?.target)score+=1.4
      if(job?.kind==='rescue'&&sq(job.at,t)<100**2)score+=2
    }else if(structure(t)){
      if(t.kind==='core'?!coreOpen(s,t.team):guardedTower(s,t))continue
      if(!siegeReady(s,u,t)&&health(t)>.085)continue
      score+=t.kind==='core'?6:job?.kind==='push'?3:.25
    }else if(t.kind==='creep'){
      if(t.hp<=u.damage&&role!=='support')score+=1.4
      if(job?.kind==='defend')score+=1.2
    }
    if(score>best){best=score;target=t}
  }
  return target
}

function spells(s:ArenaState,u:Unit,hero:Hero,target:Unit|undefined,job:Order|undefined,flee:boolean){
  const allies=near(s,u).filter(v=>v.kind==='hero'&&v.team===u.team&&v.hp>0&&sq(v,u)<160**2)
  // Heal or protect an ally even if the attacker left vision. Don't spend
  // ultimates on lane creeps or overlap a shield or stun already in effect.
  const enemy=target&&!structure(target)?target:undefined
  const duel=enemy?.kind==='hero',home=homeBase(s,u.team)
  const choices:{slot:number;priority:number;aim:Point}[]=[]
  for(const [slot,a] of hero.abilities.entries()){
    if(u.cooldowns[slot]||u.mana<a.mana||slot===3&&(u.level<ultimateLevel(s.spec)||s.spec.difficulty==='easy'))continue
    let priority=0,aim:Point=enemy??u
    if(a.kind==='mend'||a.kind==='shield'||a.kind==='haste'){
      for(const v of allies){
        if(sq(v,u)>(a.radius+v.radius)**2)continue
        if(a.kind==='mend'&&health(v)<(slot===3?.5:.79))priority+=health(v)<.42?15:6
        if(a.kind==='shield'&&!v.shield&&(duel||s.tick-v.lastHit<2*HZ))priority+=health(v)<.55?10:4
        if(a.kind==='haste'&&!v.haste&&(flee||duel||job?.kind==='rescue'))priority+=flee?8:2
      }
    }else if(flee){
      if(a.kind==='dash'||a.kind==='blink'){aim=home;priority=12}
    }else if(enemy&&a.kind!=='blink'&&(!duel?slot!==3&&u.mana>u.maxMana*.43:true)){
      const d=sq(u,enemy)
      if(a.target==='self'&&d>(a.radius+enemy.radius)**2||a.target!=='self'&&d>(a.range+enemy.radius)**2)continue
      if(a.kind==='dash'){
        if(!duel||d<u.range**2||health(u)<.53||unsafe(s,u,enemy))continue
        priority=6
      }else if(a.kind==='stun'){
        if(!duel||enemy.stun>4)continue
        priority=enemy.windup?14:8
      }else if(a.kind==='drain'&&health(u)>.8&&enemy.hp>a.power)continue
      else if(a.kind==='frost'&&!enemy.slow&&duel)priority=7
      else if(a.kind==='nova'||a.kind==='meteor'){
        const center=a.target==='self'?u:enemy
        const hits=near(s,center).filter(v=>v.team===enemy.team&&v.hp>0&&!structure(v)&&
          sq(v,center)<a.radius**2&&foe(s,u,v)).length
        priority=slot===3||enemy.slow||enemy.poison?8:hits>=2?5:2
      }else priority=slot===3?7:4
    }
    if(priority)choices.push({slot,priority,aim})
  }
  for(const c of choices.sort((a,b)=>b.priority-a.priority)){
    if(cast(s,u,c.slot,c.aim,enemy))return true
  }
  return false
}

function unsafe(s:ArenaState,u:Unit,p:Point){
  return s.units.find(t=>structure(t)&&t.team!==u.team&&t.hp>0&&sq(t,p)<(t.range+u.radius+8)**2&&
    !siegeReady(s,u,t))
}
function destination(s:ArenaState,u:Unit,p:Point){
  u.goal=point(p);u.target=-1
  walk(s,u,u.goal)
}
function evade(s:ArenaState,u:Unit){
  if(s.spec.difficulty==='easy'||u.team===2)return false
  const team=u.team
  for(const b of s.advanced?.bursts??[]){
    if(b.team===team||sq(b,u)>b.radius**2||!lineClear(s,u,b))continue
    const dx=u.x-b.x,dy=u.y-b.y
    const dest=towards(u,dx||dy?{x:u.x+dx*50,y:u.y+dy*50}:homeBase(s,team),36)
    walk(s,u,{x:Math.max(0,Math.min(1000,dest.x)),y:Math.max(0,Math.min(1000,dest.y))})
    return true
  }
  // A hard bot can sidestep an incoming spell only after seeing the shot.
  // Use its current bearing rather than reading another unit's orders.
  if(s.spec.difficulty==='hard')for(const p of s.projectiles){
    if(!p.kind||!p.aim||p.team===team||sq(p,u)>130**2||!lineClear(s,u,p))continue
    const dx=p.aim.x-p.x,dy=p.aim.y-p.y
    const cross=(u.y-p.y)*dx-(u.x-p.x)*dy
    if((u.x-p.x)*dx+(u.y-p.y)*dy<=0||cross**2>(u.radius+5)**2*(dx**2+dy**2))continue
    const side=cross>=0?1:-1
    const dest=towards(u,{x:u.x-side*dy,y:u.y+side*dx},24)
    if(dest.x<0||dest.x>1000||dest.y<0||dest.y>1000||unsafe(s,u,dest))continue
    walk(s,u,dest)
    return true
  }
  return false
}

export function tacticalBot(s:ArenaState,u:Unit,byId:Map<number,Unit>,advance:(s:ArenaState,u:Unit)=>void){
  if(u.team===2||u.windup)return
  const home=homeBase(s,u.team),hero=getHero(s.spec,u.hero)!
  const roaming=u.goal!==null||u.target!==-1
  const plan=coordinate(s,u.team),job=plan.orders[u.id]
  const interval=s.spec.difficulty==='hard'?3:s.spec.difficulty==='normal'?5:10
  const decide=s.tick===1||(s.tick+u.id)%interval===0
  if(decide)equip(s,u,hero.role,plan)
  const returning=u.goal&&sq(u.goal,home)===0&&health(u)<.86
  const flee=returning||health(u)<(hero.role==='warden'?.21:.29)
  if(decide){
    const target=chooseTarget(s,u,hero.role,job)
    u.target=target?.id??-1
    activate(s,u,!!target||s.tick-u.lastHit<2*HZ,!!flee)
    if((!flee||sq(home,u)>90**2)&&spells(s,u,hero,target,job,!!flee))return
  }
  if(flee){u.waypoint=1;destination(s,u,home);return}
  u.goal=null
  if(evade(s,u))return
  if(job?.kind==='rescue'&&hero.role==='support'&&sq(job.at,u)>72**2){
    destination(s,u,job.at)
    return
  }
  const t=byId.get(u.target)
  if(t&&t.hp>0&&sq(u,t)<165**2&&lineClear(s,u,t)&&foe(s,u,t)){
    const d=sq(u,t)
    if(d<=(u.range+t.radius)**2){
      if(!u.attackCd)attack(s,u,t)
      else if(t.kind==='hero'&&u.range>80&&t.range<65&&d<(u.range*.68)**2)walk(s,u,home)
      return
    }
    if(!unsafe(s,u,t)||job?.kind==='defend'){walk(s,u,t);return}
  }
  u.target=-1
  if(unsafe(s,u,u)){walk(s,u,home);return}
  if(job&&job.kind!=='lanes'){
    const stop=job.kind==='rescue'?50:job.kind==='defend'?85:job.kind==='ambush'?8:20
    if(sq(job.at,u)>stop**2)destination(s,u,job.at)
    return
  }
  if(roaming)rejoinLane(s,u)
  advance(s,u)
}
