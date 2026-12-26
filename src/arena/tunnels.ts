import {arenaMap,point,sq} from './world'
import type {ArenaSpec,ArenaState,Point,Unit} from './types'
import {relocated} from './spatial'

const cache=new WeakMap<ArenaSpec,readonly Point[]>()
const none:readonly Point[]=[]

// Anchor the two entrances in clear, symmetric alcoves. Always use the authored
// layout so falling trees never move a destination in the middle of a match.
// If a custom map obstructs every alcove, omit the tunnel rather than trap a hero.
export function tunnelGates(spec:ArenaSpec):readonly Point[]{
  if(spec.art?.landscape!=='valley'&&spec.art?.settlement!=='ruins')return none
  const known=cache.get(spec)
  if(known)return known
  const {terrain}=arenaMap(spec)
  for(const y of [670,620,720,770,570,330,380,280,230,430]){
    const pair=[{x:26,y},{x:974,y:1000-y}]
    if(pair.some(p=>terrain.some(t=>sq(p,t)<58**2)))continue
    cache.set(spec,pair)
    return pair
  }
  cache.set(spec,none)
  return none
}

export function gateAt(state:ArenaState,p:Point){
  if(!state.advanced||p.x>48&&p.x<952)return
  return tunnelGates(state.spec).find(v=>sq(p,v)<22**2)
}

// Only an explicit click on the gate sets the snapped destination. Walking
// through the portal on the way to another point, chasing, casts or a stop
// order never activate it. No invisible blocker or persistent pending command.
export function tryTunnel(state:ArenaState,u:Unit){
  if(!state.advanced||u.bot||!u.goal||u.goal.x!==26&&u.goal.x!==974)return false
  const pair=tunnelGates(state.spec)
  const i=pair.findIndex(p=>sq(u.goal!,p)<.01)
  if(i<0||sq(u,pair[i])>9**2)return false
  const exit=pair[1-i]
  const target={x:exit.x+(i?22:-22),y:exit.y}
  if(state.terrain.some(t=>(t.kind==='rock'||t.kind==='tree')&&sq(t,target)<26**2))return false
  for(const at of [pair[i],exit]){
    state.effects.push({...at,from:point(at),kind:'blink',radius:17,ttl:5,team:u.team})
  }
  u.x=target.x;u.y=target.y
  u.goal=null;u.route=undefined;u.destination=undefined;u.target=-1
  relocated(state)
  return true
}
