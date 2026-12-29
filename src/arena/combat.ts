import {HZ,rule,type ArenaState,type Point,type Unit,type Ability,type Effect,type Terrain} from './types'
import {getHero} from './catalog'
import {bonus, gainXP, goldEarned, roll, ultimateLevel} from './units'
import {sq,point,towards,leap,canSee,coreOpen,guardedTower,homeBase,lineClear,fellTree,walk} from './world'
import {breakBridges} from './bridges'
import {defeatBoss,resolveBossBlast} from './boss'
import {near} from './spatial'
import {releaseShot,sweepShot} from './trajectory'

export function distance(a:Point,b:Point){return Math.sqrt(sq(a,b))}
export function structure(u:Unit){return u.kind==='tower'||u.kind==='core'}
export function foe(s:ArenaState,u:Unit,t:Unit|undefined):t is Unit {
  return !!t&&u.team!==t.team&&t.hp>0&&(u.team===2||structure(t)||canSee(s,u.team,t))
}
function effect(s:ArenaState,u:Unit,p:Point,kind:Effect['kind'],radius:number,ttl=5){
  const e:Effect={...point(p),from:point(u),kind,team:u.team,radius,ttl}
  s.effects.push(e)
  return e
}
function down(s:ArenaState,v:Unit,killer:Unit){
  effect(s,v,v,'death',v.radius*2.4)
  v.deaths++
  if(s.advanced){v.windup=undefined;v.chop=undefined}
  v.goal=null;v.route=undefined;v.target=-1
  if(v.kind==='core'){s.winner=v.team===1?0:1;return}
  if(v.boss){defeatBoss(s,v,killer);return}
  if(v.kind==='neutral')v.respawn=rule(s.spec,'neutralRespawn')*HZ
  if(v.kind==='hero'){
    v.respawn=HZ*(rule(s.spec,'respawnSeconds')+(v.level-1)*rule(s.spec,'respawnPerLevel'))
    v.gold=Math.max(0,v.gold-rule(s.spec,'deathGold'))
    if(killer.team!==2)s.kills[killer.team]++
    if(killer.kind==='hero')killer.kills++
  }
  // The last hit earns the full bounty. Helpers and bystanders keep the ordinary share of it.
  const kind=v.kind==='hero'?'killGold':v.kind==='tower'?'towerGold':v.kind==='neutral'?'campGold':'creepGold'
  const bounty=rule(s.spec,kind),share=v.kind==='hero'?.375:v.kind==='tower'?1:v.kind==='neutral'?52/135:13/44
  for(let i=0;i<s.spec.teamSize*2;i++){
    const h=s.units[i]
    if(h.team!==killer.team||h.hp<=0)continue
    const last=h===killer
    const assist=v.kind==='hero'&&v.recent?.some(x=>x.id===i&&s.tick-x.tick<80)
    if(!last&&!assist&&v.kind!=='tower'&&sq(h,v)>182**2)continue
    if(!last&&assist)h.assists++
    const gold=last?bounty:Math.round(bounty*share)
    // Cap the value of farming the same underleveled hero. Victims one
    // level above or below the recipient retain the ordinary bounty.
    const gap=v.level-h.level
    const steps=v.kind==='hero'?Math.sign(gap)*Math.min(4,Math.max(0,Math.abs(gap)-1)):0
    h.gold+=goldEarned(s,Math.round(gold*(1+.1*steps)))
    gainXP(s,h,v.kind==='hero'?110+12*steps:v.kind==='tower'?78:v.kind==='neutral'?76:35)
  }
  v.recent=undefined
}
function hurt(s:ArenaState,v:Unit,killer:Unit,raw:number,pierce=0){
  if(s.winner!==null||v.hp<=0)return 0
  // A core takes full damage once any lane has fallen. Towers resist backdoor attacks.
  if(v.kind==='core'?!coreOpen(s,v.team):guardedTower(s,v))return 0
  if(structure(v)&&killer.kind==='hero'&&!s.units.some(c=>c.kind==='creep'&&c.team===killer.team&&c.hp>0&&sq(c,v)<160**2))raw*=rule(s.spec,'backdoor')/100
  // Both sides earn identical late siege pressure. Scale only damage from
  // waves that actually reached a structure and preserve protected cores.
  if(structure(v)&&killer.kind==='creep'){
    const fraction=s.tick/(s.spec.minutes*60*HZ)
    raw*=1+Math.max(0,fraction-.5)*2
  }
  let dmg=Math.max(1,Math.round(raw*100/(100+(pierce?v.armor*(1-pierce/100):v.armor))))
  if(v.shield){const absorbed=Math.min(v.shield,dmg);v.shield-=absorbed;dmg-=absorbed}
  const dealt=Math.min(v.hp,dmg)
  v.hp-=dealt;v.lastHit=s.tick;v.lastBy=killer.id
  if(v.kind==='hero'&&killer.kind==='hero'){
    v.recent??=[]
    const old=v.recent.find(x=>x.id===killer.id)
    if(old)old.tick=s.tick
    else v.recent.push({id:killer.id,tick:s.tick})
  }
  if(!v.hp)down(s,v,killer)
  return dealt
}
export function poisonTick(s:ArenaState,v:Unit){
  const source=s.units[v.poisonBy]
  if(source?.kind==='hero')hurt(s,v,source,v.poisonPower??18+source.level*2,rule(s.spec,'spellPierce'))
}
const weapon=(s:ArenaState,u:Unit)=>u.kind==='hero'?getHero(s.spec,u.hero)?.attack:undefined
function impact(s:ArenaState,u:Unit,t:Unit,amount:number){
  const w=weapon(s,u)
  const dmg=hurt(s,t,u,amount,w?.pierce)
  if(u.kind==='hero'&&u.hp>0&&!structure(t))
    u.hp=Math.min(u.maxHp,u.hp+Math.round(dmg*Math.min(70,bonus(s,u,'lifesteal')+(w?.lifesteal??0))/100))
  if(!w)return
  if(w.effect&&!structure(t)&&t.hp>0&&roll(s)*100<(w.chance??20))afflict(s,u,t,w.effect,w.seconds??(w.effect==='stun'?.5:2),u)
  if(w.splash){
    effect(s,u,t,'nova',w.splash,4)
    for(const v of near(s,t))if(v!==t&&v.team!==u.team&&v.hp>0&&!structure(v)&&sq(v,t)<=(w.splash+v.radius)**2)
      hurt(s,v,u,amount*.5,w.pierce)
  }
}
export function attack(s:ArenaState,u:Unit,t:Unit){
  if(u.attackCd||u.windup)return
  if(s.advanced&&(u.stun||!u.hp||!t.hp||u.team===t.team||sq(u,t)>(u.range+t.radius)**2||!lineClear(s,u,t)))return
  u.attackCd=Math.max(2,Math.round(HZ/(u.attackSpeed*(u.haste?u.hasteBy===undefined?1.35:1+(u.hasteBy-1)*.875:1))))
  let damage=u.damage
  if(u.kind==='hero'&&roll(s)*100<Math.min(80,bonus(s,u,'crit')+(weapon(s,u)?.crit??0)))damage*=rule(s.spec,'critPower')/100
  if(s.advanced){
    const ticks=u.kind==='hero'?Math.min(u.attackCd-1,u.range>=70?2:3):1
    u.windup={kind:'attack',start:s.tick,until:s.tick+ticks,aim:point(t),target:t.id,power:damage}
  }else if(u.range>=70){
    s.projectiles.push({...point(u),from:u.id,target:t.id,damage,speed:weapon(s,u)?.shotSpeed??360,team:u.team})
  }else{
    effect(s,u,t,'attack',10,3)
    impact(s,u,t,damage)
  }
}
export function moveProjectiles(s:ArenaState,units:Map<number,Unit>){
  let n=0
  for(const p of s.projectiles){
    const u=units.get(p.from),t=units.get(p.target)
    if(p.aim&&u){
      const hit=sweepShot(s,p,p.aim)
      if(hit==='flying')s.projectiles[n++]=p
      else if(hit!=='miss'){
        const spell=p.slot===undefined?undefined:getHero(s.spec,u.hero)?.abilities[p.slot]
        effect(s,u,hit,p.kind??'attack',spell?.radius||12,spell?6:3)
        if(spell)apply(s,u,hit,spell,p.damage)
        else impact(s,u,hit,p.damage)
      }
      continue
    }
    if(!t||t.hp<=0||!u)continue
    const travel=p.speed/(s.hz??HZ)
    if(sq(p,t)<=(travel+t.radius)**2){
      effect(s,t,t,'attack',12,3)
      impact(s,u,t,p.damage)
    }else{
      const q=towards(p,t,travel)
      p.x=q.x;p.y=q.y
      s.projectiles[n++]=p
    }
  }
  s.projectiles.length=n
}
function interrupt(t:Unit,ticks:number){
  t.stun=Math.max(t.stun,ticks)
  t.windup=undefined
  t.chop=undefined
}
// Poison ignites in a wave. A unit can only be splashed once by this
// chain, even when two adjacent sources overlap and ignite each other.
function ignite(s:ArenaState,u:Unit,t:Unit,power:number){
  const front=[t],caught=new Set([t]),radius=58
  for(const source of front){
    source.poison=0
    effect(s,u,source,'nova',radius,6).combo='Wildfire'
    for(const v of near(s,source)){
      if(v.team===u.team||v.hp<=0||structure(v)||caught.has(v)||sq(v,source)>radius**2||!lineClear(s,source,v))continue
      caught.add(v)
      if(v.poison)front.push(v)
      hurt(s,v,u,power*.38,rule(s.spec,'spellPierce'))
    }
  }
}
function react(s:ArenaState,u:Unit,t:Unit,kind:Ability['kind'],power:number){
  if(t.poison&&(kind==='nova'||kind==='meteor')){
    ignite(s,u,t,power)
    return power*1.35
  }
  if(t.slow&&(kind==='bolt'||kind==='meteor'||kind==='stun')){
    t.slow=0
    interrupt(t,6)
    effect(s,u,t,'frost',35,6).combo='Shatter'
    return power*1.35
  }
  if(t.stun&&(kind==='dash'||kind==='drain')){
    effect(s,u,t,'drain',25,6).combo='Rupture'
    return power*1.45
  }
  return power
}
const friendly=(kind:Ability['kind'])=>kind==='mend'||kind==='haste'||kind==='shield'
const helpful=(kind:string)=>kind==='heal'||kind==='shield'||kind==='haste'
const ticks=(seconds:number)=>Math.round(seconds*HZ)
// A second effect grows with the caster's level, like the ability it belongs to.
const mastery=(u:Unit)=>1+(u.level-1)*.055
function aid(s:ArenaState,u:Unit,t:Unit,kind:string,amount:number){
  if(t.hp<=0)return
  if(kind==='heal')t.hp=Math.min(t.maxHp,t.hp+Math.round(amount*mastery(u)))
  else if(kind==='shield'){t.shield=Math.max(t.shield,Math.round(amount*mastery(u)));t.ward=Math.max(t.ward,6*HZ)}
  else{t.haste=Math.max(t.haste,ticks(amount));delete t.hasteBy}
}
function afflict(s:ArenaState,u:Unit,t:Unit,kind:string,amount:number,from:Point){
  if(t.hp<=0||structure(t))return
  if(kind==='stun'){
    if(s.advanced)interrupt(t,ticks(amount))
    else t.stun=Math.max(t.stun,ticks(amount))
  }else if(kind==='slow'){t.slow=Math.max(t.slow,ticks(amount));delete t.slowBy}
  else if(kind==='poison'){t.poison=Math.max(t.poison,ticks(amount));t.poisonBy=u.id;delete t.poisonPower}
  else if((kind==='push'||kind==='pull')&&!t.boss){
    let gap=distance(from,t),away:Point={x:t.x-from.x,y:t.y-from.y}
    // Standing exactly on the centre: push back towards the target's own side.
    if(gap<.01){const home=t.team===2?u:homeBase(s,t.team);away={x:home.x-t.x,y:home.y-t.y};gap=distance(home,t)||1}
    const step=kind==='push'?amount:-Math.min(amount,Math.max(0,gap-18))
    if(!step)return
    const clamp=(v:number)=>Math.max(12,Math.min(988,v))
    leap(s,t,{x:clamp(t.x+away.x/gap*step),y:clamp(t.y+away.y/gap*step)},Math.abs(step))
  }
}
function apply(s:ArenaState,u:Unit,t:Unit,a:Ability,power:number,from:Point=u){
  if(t.hp<=0||structure(t))return
  if(a.kind==='mend')t.hp=Math.min(t.maxHp,t.hp+power)
  else if(a.kind==='haste'){
    t.haste=ticks(a.seconds??5)
    if(a.strength)t.hasteBy=1+a.strength/100
    else delete t.hasteBy
  }
  else if(a.kind==='shield'){t.shield=Math.max(t.shield,power);t.ward=ticks(a.seconds??6)}
  else{
    const amount=hurt(s,t,u,s.advanced?react(s,u,t,a.kind,power):power,rule(s.spec,'spellPierce'))
    if(a.kind==='drain'&&u.hp>0)u.hp=Math.min(u.maxHp,u.hp+amount)
    if(a.kind==='poison'){
      t.poison=ticks(a.seconds??5);t.poisonBy=u.id
      if(a.strength)t.poisonPower=Math.round(a.strength*mastery(u))
      else delete t.poisonPower
    }
    if(a.kind==='stun'){
      if(s.advanced)interrupt(t,ticks(a.seconds??1.5))
      else t.stun=ticks(a.seconds??1.5)
    }
    if(a.kind==='frost'){
      t.slow=ticks(a.seconds??3)
      if(a.strength)t.slowBy=1-a.strength/100
      else delete t.slowBy
    }
  }
  if(!a.also)return
  if(friendly(a.kind))aid(s,u,t,a.also.kind,a.also.amount)
  else if(!helpful(a.also.kind))afflict(s,u,t,a.also.kind,a.also.amount,from)
}
export function cast(s:ArenaState,u:Unit,slot:number,aim?:Point,target?:Unit){
  const a=getHero(s.spec,u.hero)?.abilities[slot]
  if(!a||u.cooldowns[slot]||u.mana<a.mana||u.stun||u.hp<=0||(slot===3&&u.level<ultimateLevel(s.spec)))return false
  if(u.windup&&u.windup.kind!=='attack')return false
  const at=aim??target??u
  if(a.target==='enemy'&&target&&(!foe(s,u,target)||structure(target)||sq(u,target)>(a.range+target.radius)**2))return false
  if(a.target==='enemy'&&!target){
    let best=Infinity
    target=undefined
    for(const t of s.units){
      if(t.team===u.team||structure(t)||t.hp<=0||sq(u,t)>(a.range+t.radius)**2)continue
      const d=sq(at,t)
      if(d<best&&(!aim||d<=(t.radius+31)**2)&&foe(s,u,t)&&(!s.advanced||lineClear(s,u,t))){best=d;target=t}
    }
    if(!target)return false
  }
  if(s.advanced&&a.target==='enemy'&&!lineClear(s,u,target!))return false
  u.cooldowns[slot]=Math.round(a.cooldown*HZ)
  u.mana-=a.mana
  const p=a.target==='self'?point(u):a.target==='enemy'?point(target!):towards(u,at,a.range)
  const power=Math.round(a.power*(1+(u.level-1)*0.055+bonus(s,u,'spell')/100))
  // Healing, a shield or haste on an attack or an escape belongs to its caster.
  if(a.also&&!friendly(a.kind)&&helpful(a.also.kind))aid(s,u,u,a.also.kind,a.also.amount)
  if(s.advanced){
    u.windup=undefined;u.chop=undefined
    if(a.target==='enemy'||a.kind==='meteor'||a.kind==='frost'||a.kind==='nova'){
      const until=s.tick+(a.kind==='meteor'?3:2)
      u.windup={start:s.tick,until,kind:a.kind,aim:p,target:target?.id??-1,power,slot}
      return true
    }
  }
  resolveSpell(s,u,p,a,power,target)
  return true
}
function resolveSpell(s:ArenaState,u:Unit,p:Point,a:Ability,power:number,target?:Unit){
  effect(s,u,p,a.kind,a.radius||17,6)
  if(a.kind==='blink'||a.kind==='dash'){
    leap(s,u,p,a.range)
    if(a.kind==='blink'){
      if(a.also&&!helpful(a.also.kind))for(const t of near(s,u))
        if(t.team!==u.team&&sq(t,u)<=(Math.max(45,a.radius)+t.radius)**2)afflict(s,u,t,a.also.kind,a.also.amount,u)
      return
    }
    if(s.advanced)p=point(u)
  }
  if(s.advanced&&a.kind==='meteor'){
    breakBridges(s,p,a.radius)
    for(const tree of s.terrain)if(tree.kind==='tree'&&sq(tree,p)<=a.radius**2)cut(s,u,tree)
  }
  if(a.target==='enemy')apply(s,u,target!,a,power)
  else{
    const allied=friendly(a.kind)
    for(const t of near(s,p)){
      if((t.team===u.team)!==allied||sq(t,p)>(a.radius+t.radius)**2)continue
      apply(s,u,t,a,power,p)
    }
  }
}

function cut(s:ArenaState,u:Unit,tree:Terrain){
  fellTree(s,tree)
  effect(s,u,tree,'attack',22,4).chop=true
}

export function chopTree(s:ArenaState,u:Unit,at:Point){
  const tree=s.terrain.find(t=>t.kind==='tree'&&sq(t,at)<=12**2)
  if(!tree){u.chop=undefined;return}
  if(sq(tree,u)>36**2){walk(s,u,tree);return}
  u.route=undefined
  if(u.attackCd)return
  u.attackCd=7
  u.windup={start:s.tick,until:s.tick+4,kind:'attack',aim:point(tree),target:-1,power:0,chop:true}
}

// The simulation owns both anticipation and release. A stun, death or
// cancelled attack erases the windup, never a projectile already in flight.
export function releaseWindup(s:ArenaState,u:Unit,units:Map<number,Unit>){
  const w=u.windup
  if(!w||!s.advanced)return
  if(!u.hp||u.stun){u.windup=undefined;u.chop=undefined;return}
  if(s.tick<w.until)return
  u.windup=undefined
  if(u.boss){resolveBossBlast(s,u,w,hurt);return}
  if(w.chop){
    const tree=s.terrain.find(t=>t.kind==='tree'&&sq(t,w.aim)===0)
    if(tree&&sq(tree,u)<=36**2)cut(s,u,tree)
    u.chop=undefined
  }else if(w.slot!==undefined){
    const spell=getHero(s.spec,u.hero)!.abilities[w.slot]
    if(spell.target==='enemy')releaseShot(s,u,w)
    else if(spell.target==='self')resolveSpell(s,u,point(u),spell,w.power)
    else{
      const bursts=s.advanced.bursts??=[]
      bursts.push({...w.aim,from:u.id,team:u.team,kind:spell.kind,radius:spell.radius,power:w.power,slot:w.slot,
        start:s.tick,until:s.tick+(spell.kind==='meteor'?5:2)})
    }
  }else if(u.range>=70)releaseShot(s,u,w)
  else{
    const t=units.get(w.target)
    if(!t||!t.hp||sq(u,t)>(u.range+t.radius)**2||sq(w.aim,t)>(t.radius+10)**2||!lineClear(s,u,t))return
    effect(s,u,t,'attack',10,3)
    impact(s,u,t,w.power)
  }
}

export function resolveBursts(s:ArenaState,units:Map<number,Unit>){
  const bursts=s.advanced?.bursts
  if(!bursts?.length)return
  let remaining=0
  for(const b of bursts){
    if(s.tick<b.until){bursts[remaining++]=b;continue}
    const u=units.get(b.from)
    if(u)resolveSpell(s,u,b,getHero(s.spec,u.hero)!.abilities[b.slot],b.power)
  }
  bursts.length=remaining
}
