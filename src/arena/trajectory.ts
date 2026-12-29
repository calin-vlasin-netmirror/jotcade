import {HZ,type ArenaState,type Point,type Projectile,type Unit,type Windup} from './types'
import {getHero} from './catalog'
import {coverHit,hitFraction,point,sq,towards} from './world'
import {near} from './spatial'

export function releaseShot(s:ArenaState,u:Unit,w:Windup){
  const kind=w.kind==='attack'?undefined:w.kind
  s.projectiles.push({
    ...point(u),origin:point(u),aim:w.aim,height:0,from:u.id,target:w.target,team:u.team,
    damage:w.power,speed:kind?340:u.kind==='hero'?getHero(s.spec,u.hero)?.attack?.shotSpeed??420:420,kind,slot:w.slot,
  })
}

// The shot follows a fixed bearing once committed. Body blocking, lateral
// dodges and taking cover all work even if the original target is gone.
export function sweepShot(s:ArenaState,p:Projectile,aim:Point):Unit|'flying'|'miss'{
  const next=towards(p,aim,p.speed/(s.hz??HZ))
  const radius=p.kind?4:2
  let first=coverHit(s,p,next,radius),victim:Unit|undefined
  for(const t of near(s,p)){
    if(t.team===p.team||t.hp<=0)continue
    const hit=hitFraction(p,next,t,t.radius+radius)
    if(hit<first||hit===first&&victim&&t.id<victim.id){first=hit;victim=t}
  }
  if(victim)return victim
  if(first!==Infinity||sq(next,aim)<.01)return 'miss'
  p.x=next.x;p.y=next.y
  if(p.origin){
    const length=Math.sqrt(sq(p.origin,aim))
    const fraction=Math.sqrt(sq(p.origin,next))/length
    p.height=4*fraction*(1-fraction)*Math.min(22,length*.13)
  }
  return 'flying'
}
