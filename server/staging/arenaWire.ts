import type {ArenaState,Point,Unit} from '../../src/arena'
import type {Team} from '../../src/arena/types'
import {canSee,point} from '../../src/arena/world'

// On the 1000-unit board 0.01 is well below a screen pixel. Keep the server
// and replay at full precision. This only touches outgoing snapshots.
const coord=(n:number)=>Math.round(n*100)/100
const position=<T extends Point>(p:T)=>({...p,x:coord(p.x),y:coord(p.y)})

// Called after viewArena filters fog-of-war. A stored delta baseline only
// needs independent copies of mutable fields. Share the immutable map and
// rules. Pathfinding and damage attribution are never needed for rendering.
export function networkView(view:ArenaState,team:Team):ArenaState{
  const visible=new Set<number>()
  for(const u of view.units)visible.add(u.id)
  const visibleId=(id:number)=>visible.has(id)?id:-1
  const seen=(at:Point)=>canSee(view,team,at)
  const units:Unit[]=view.units.map(u=>{
    const {windup,chop}=u
    // A fixed public shape skips copying/deleting private server fields for
    // every actor, and new engine-only fields stay private by default.
    const shown:Unit={
      id:u.id,kind:u.kind,team:u.team,x:coord(u.x),y:coord(u.y),radius:u.radius,
      hp:u.hp,maxHp:u.maxHp,mana:u.mana,maxMana:u.maxMana,armor:u.armor,
      damage:u.damage,speed:u.speed,attackSpeed:u.attackSpeed,range:u.range,
      hero:u.hero,bot:u.bot,gold:u.gold,xp:u.xp,nextXp:u.nextXp,level:u.level,
      items:u.items.slice(),kills:u.kills,deaths:u.deaths,assists:u.assists,lane:u.lane,
      target:visibleId(u.target),goal:u.goal?point(u.goal):null,respawn:u.respawn,
      cooldowns:u.cooldowns.slice(),itemCd:u.itemCd,attackCd:u.attackCd,stun:u.stun,
      slow:u.slow,poison:u.poison,haste:u.haste,shield:u.shield,ward:u.ward,
      poisonBy:visibleId(u.poisonBy),lastHit:u.lastHit,lastBy:visibleId(u.lastBy),
      home:point(u.home),waypoint:u.waypoint,
    }
    if(u.boss!==undefined)shown.boss=u.boss
    if(chop&&u.team===team)shown.chop=point(chop)
    // Towers are public even in fog. Their current attacks, and the aim of a
    // visible attacker facing into fog, must not reveal an unseen target.
    if(windup&&(u.team===team&&windup.target<0||seen(u)&&seen(windup.aim))){
      shown.windup={...windup,target:visibleId(windup.target),aim:point(windup.aim)}
    }
    return shown
  })
  // Projectiles can cross the edge of vision after launch. Their point of
  // origin is for server physics only. Hide destinations outside vision.
  const projectiles=view.projectiles.map(({origin,aim,...shot})=>({
    ...position(shot),target:visibleId(shot.target),from:visibleId(shot.from),
    ...(aim&&seen(aim)?{aim:point(aim)}:{}),
  }))
  const out:ArenaState={...view,units,kills:[...view.kills],projectiles,
    effects:view.effects.map(e=>({...position(e),from:position(e.from)}))}
  if(view.advanced){
    const {boss,spans,bursts,tactics}=view.advanced
    const orders=tactics?.[team]
    // Only the team's current call is UI data. Keep sighting history, AI
    // destinations and hidden contacts on the authoritative host.
    out.advanced={
      ...(boss?{boss:{...boss}}:{}),
      ...(spans?{spans:[...spans]}:{}),
      ...(bursts?.length?{bursts:bursts.map(b=>({...b,from:visibleId(b.from)}))}:{}),
      ...(orders?{tactics:{[team]:{tick:orders.tick,known:{},orders:{},
        call:{...orders.call,target:visibleId(orders.call.target),at:seen(orders.call.at)?point(orders.call.at):{x:0,y:0}}}}}:{}),
    }
  }
  return out
}
