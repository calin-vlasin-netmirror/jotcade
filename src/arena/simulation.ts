import {HZ,stepTicks,type ArenaState,type Unit,type ArenaSpec,type Team,type ArenaInput} from './types'
import {spawnWave,createArena,sellItem,buyItem,useItem,second} from './units'
import {moveProjectiles,cast,foe,poisonTick,resolveBursts,releaseWindup,chopTree} from './combat'
import {bot,closest,engage,minion} from './ai'
import {walk,point,sq} from './world'
import {validArenaInput} from './spec'
import {relocated} from './spatial'
import {bossAction,initBoss} from './boss'
import {tryTunnel} from './tunnels'

function control(s:ArenaState,u:Unit,input:ArenaInput|undefined,byId:Map<number,Unit>){
  if(input&&validArenaInput(input)){
    if(input.sell!==undefined)sellItem(s,u,input.sell)
    if(input.buy!==undefined)buyItem(s,u,input.buy)
    if(input.use!==undefined)useItem(s,u,input.use)
    if(s.advanced&&(input.move||input.chop||input.target!==undefined)){
      if(u.windup?.kind==='attack'&&u.windup.target!==input.target)u.windup=undefined
      u.chop=undefined
      if(input.chop){
        u.chop=point(input.chop);u.route=undefined;u.goal=null;u.target=-1
      }
    }
    if(input.move){
      if(!u.goal||sq(input.move,u.goal)>20**2)u.route=undefined
      u.goal=point(input.move);u.target=-1
    }
    if(input.target!==undefined){
      const t=byId.get(input.target)
      if(foe(s,u,t)){u.target=t.id;u.goal=null}
    }
    if(input.cast!==undefined){
      const enemy=byId.get(u.target)
      const assigned=(!input.aim||input.target!==undefined)&&foe(s,u,enemy)?enemy:undefined
      cast(s,u,input.cast,input.aim,assigned)
    }
  }
  if(u.windup)return
  if(u.chop){chopTree(s,u,u.chop);return}
  const t=byId.get(u.target)
  if(foe(s,u,t)){engage(s,u,t);return}
  u.target=-1
  if(u.goal){
    walk(s,u,u.goal)
    if(tryTunnel(s,u))return
    if(sq(u.goal,u)<1||u.route?.length===0&&sq(u.goal,u)<32**2)u.goal=null
    return
  }
  if(!u.attackCd){
    const enemy=closest(s,u,u.range)
    if(enemy)engage(s,u,enemy,false)
  }
}
function respawn(u:Unit){
  u.hp=u.maxHp;u.mana=u.maxMana;u.x=u.home.x;u.y=u.home.y;u.waypoint=1
  u.slow=u.stun=u.haste=u.ward=u.shield=u.poison=0
  u.lastHit=-1000;u.lastBy=-1
}
function tickTimers(u:Unit,dt:number){
  if(u.attackCd)u.attackCd=Math.max(0,u.attackCd-dt)
  if(u.itemCd)u.itemCd=Math.max(0,u.itemCd-dt)
  for(let i=0;i<u.cooldowns.length;i++)if(u.cooldowns[i])u.cooldowns[i]=Math.max(0,u.cooldowns[i]-dt)
  if(u.haste)u.haste=Math.max(0,u.haste-dt)
  if(u.ward){
    u.ward=Math.max(0,u.ward-dt)
    if(!u.ward)u.shield=0
  }
  if(u.slow)u.slow=Math.max(0,u.slow-dt)
  if(u.stun)u.stun=Math.max(0,u.stun-dt)
}
function suddenDeath(s:ArenaState):Team{
  const score=[0,0]
  for(const u of s.units)if(u.team!==2){
    if(u.kind==='core')score[u.team]+=u.hp/u.maxHp*1e6
    if(u.kind==='tower')score[u.team]+=u.hp/u.maxHp*1e4
    if(u.kind==='hero')score[u.team]+=u.level+u.hp/u.maxHp
  }
  score[0]+=s.kills[0]*100;score[1]+=s.kills[1]*100
  if(score[0]===score[1])return s.seed%2 as Team
  return score[0]>score[1]?0:1
}
// Alternate the opening direction in pairs while the RNG state is stable.
// Mix the pair index to avoid synchronizing with periodic attack cooldowns.
// Combat rolls change the phase. No score or team strength is consulted.
export function initiative(tick:number,seed=0){
  const block=(tick-1)>>>1
  const mixed=Math.imul(block^(block>>>16),0x9e3779b1)
  const first=(mixed^(mixed>>>15)^(seed>>>16))&1
  return (first^(tick&1))===0?1:-1
}
// One authoritative, fixed timestep. State contains only JSON data, so that
// a room can checkpoint, replay and resume without retaining a VM instance.
export function stepArena(s:ArenaState,inputs:Record<number,ArenaInput>={}){
  if(s.winner!==null)return
  const dt=stepTicks(s)
  s.tick+=dt
  if(s.tick===dt&&s.advanced&&s.spec.art?.boss)initBoss(s)
  s.effects=s.effects.filter(e=>(e.ttl-=dt)>0)
  if((s.tick-dt)%(HZ*s.spec.waveSeconds)===0)spawnWave(s)
  const byId=new Map<number,Unit>()
  for(const u of s.units)byId.set(u.id,u)
  moveProjectiles(s,byId)
  if(s.advanced)resolveBursts(s,byId)
  // Rotation alone favored lower IDs whenever the pivot fell outside
  // the hero block. Vary direction as well as pivot for all actors.
  const n=s.units.length
  // Index and initiative rotate on every simulation step. The game clock
  // and all other schedules continue to use elapsed tenths of a second.
  const frame=s.tick/dt
  const direction=initiative(frame,s.seed)
  for(let j=0;j<n&&s.winner===null;j++){
    const u=s.units[(frame+n+direction*j)%n]
    if(u.windup)releaseWindup(s,u,byId)
    tickTimers(u,dt)
    if(u.hp<=0){
      if(u.boss&&s.advanced?.boss)u.respawn=Math.max(dt,s.advanced.boss.spawnAt-s.tick+dt)
      if(!u.respawn)continue
      u.respawn=Math.max(0,u.respawn-dt)
      if(u.respawn)continue
      respawn(u);relocated(s)
    }
    if(u.poison){
      u.poison=Math.max(0,u.poison-dt)
      if(u.poison%HZ===0)poisonTick(s,u)
    }
    if(u.hp<=0)continue
    if(s.tick%HZ===0)second(s,u)
    if(u.stun||u.windup&&u.bot)continue
    if(u.boss)bossAction(s,u)
    else if(u.kind!=='hero')minion(s,u,byId)
    else if(u.bot)bot(s,u,byId)
    else control(s,u,inputs[u.id],byId)
  }
  s.units=s.units.filter(u=>u.kind!=='creep'||u.hp>0)
  if(s.winner===null&&s.tick>=s.spec.minutes*60*HZ)s.winner=suddenDeath(s)
}
export function simulateArena(spec:ArenaSpec,seed:number){
  const s=createArena(spec,seed)
  while(s.winner===null)stepArena(s)
  return {winner:s.winner,ticks:s.tick,kills:s.kills}
}
