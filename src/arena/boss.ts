import {HZ,rule,stepTicks,type ArenaSpec,type ArenaState,type Point,type Unit,type Windup} from './types'
import {lineClear,point,sq} from './world'
import {gainXP,goldEarned,unit} from './units'

export const bossName=(spec:ArenaSpec)=>spec.names?.boss??'Crownmaw'
export const bossRadius=38
const center={x:500,y:500}

// Respect authored camps, otherwise find a clear glade near the river.
// No random draws: replay, bot tests and live matches share the same lair.
function lair(s:ArenaState){
  let best=center,score=-Infinity
  for(let x=226;x<=774;x+=22)for(let y=226;y<=774;y+=22){
    const p={x,y}
    let nearest=Infinity
    for(const t of s.terrain)nearest=Math.min(nearest,sq(t,p))
    for(const path of s.paths)for(let i=1;i<path.length;i++){
      const a=path[i-1],b=path[i],dx=b.x-a.x,dy=b.y-a.y
      const u=Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(sq(a,b)||1)))
      nearest=Math.min(nearest,sq(p,{x:a.x+dx*u,y:a.y+dy*u}))
    }
    const value=Math.min(100**2,nearest)-sq(p,center)*.015
    if(value>score){best=p;score=value}
  }
  return best
}
export function initBoss(s:ArenaState){
  if(!s.advanced||!s.spec.art?.boss||s.advanced.boss)return
  const mob=s.units.filter(u=>u.kind==='neutral').sort((a,b)=>sq(a,center)-sq(b,center))[0]
    ??unit(s,'neutral',2,lair(s),1,1,1,0,26)
  const difficulty=rule(s.spec,'neutralPower')/100
  mob.boss=true
  mob.maxHp=Math.round((720+215*s.spec.teamSize)*difficulty*(rule(s.spec,'bossHp')/100))
  mob.hp=0;mob.respawn=rule(s.spec,'bossSpawn')*HZ
  mob.damage=Math.round(83*difficulty*(rule(s.spec,'bossDamage')/100))
  mob.armor=20;mob.radius=26;mob.range=155;mob.speed=0
  s.advanced.boss={...point(mob),unitId:mob.id,spawnAt:s.tick+mob.respawn-stepTicks(s)}
}

// The sleeping guardian never ambushes a passing hero. Its telegraphed
// attacks land on a fixed spot and can be dodged or interrupted.
export function bossAction(s:ArenaState,u:Unit){
  if(u.attackCd||u.windup||s.tick-u.lastHit>6*HZ)return
  let target:Unit|undefined,priority=Infinity
  for(let i=0;i<s.spec.teamSize*2;i++){
    const t=s.units[i],d=sq(t,u)
    if(!t.hp||d>(u.range+u.radius)**2||!lineClear(s,u,t))continue
    if(t.id===u.lastBy){target=t;break}
    if(d<priority){priority=d;target=t}
  }
  if(!target)return
  const furious=u.hp<u.maxHp*.4
  u.attackCd=furious?17:24
  u.windup={kind:'nova',start:s.tick,until:s.tick+(furious?7:10),target:target.id,aim:point(target),
    power:Math.round(u.damage*(furious?1.35:1))}
}
export function resolveBossBlast(s:ArenaState,u:Unit,w:Windup,hurt:(s:ArenaState,v:Unit,killer:Unit,power:number)=>number){
  s.effects.push({...w.aim,kind:'nova',team:2,radius:bossRadius,from:point(u),ttl:6})
  for(let i=0;i<s.spec.teamSize*2;i++){
    const h=s.units[i]
    if(h.hp&&sq(w.aim,h)<=bossRadius**2&&lineClear(s,u,h))hurt(s,h,u,w.power)
  }
}

export function defeatBoss(s:ArenaState,u:Unit,killer:Unit){
  u.respawn=rule(s.spec,'bossRespawn')*HZ
  const gold=rule(s.spec,'bossGold'),shield=rule(s.spec,'bossShield')
  u.attackCd=0
  if(s.advanced?.boss)s.advanced.boss.spawnAt=s.tick+u.respawn
  for(let i=0;i<s.spec.teamSize*2;i++){
    const hero=s.units[i]
    if(hero.team!==killer.team)continue
    hero.gold+=goldEarned(s,hero.id===killer.id?gold:Math.round(gold*15/32))
    gainXP(s,hero,95)
    if(hero.hp&&shield){
      hero.shield=Math.max(hero.shield,shield)
      hero.ward=Math.max(hero.ward,18*HZ)
    }
  }
}
