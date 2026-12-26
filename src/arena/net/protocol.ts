import type {ArenaState,ArenaInput,Unit,ArenaSpec,Effect,Projectile} from '../types'
import {createArena} from '../units'

export type Person={seat:number;hero:string;connected:boolean}
export type Ranking={name:string;wins:number;losses:number;rating:number}
export type Matchmaking={rating:number;range:number;eligible:boolean;ranked:boolean;opponents:number;seconds:number;delta?:number}
// Increment on simulation changes that would alter a recorded match.
export const ARENA_ENGINE=4
// Existing v2 saves used classic combat. Never reconstruct a v2 replay with
// windups or boss spawns, even if its map was authored with the new editor.
export const acceptsArenaEngine=(version:number)=>version===2||version===3||version===ARENA_ENGINE
export function initializeRoom(spec:ArenaSpec,seed:number,seats:Record<number,string>,engine:number){
  if(!acceptsArenaEngine(engine))throw Error('Unsupported arena engine')
  const state=createArena(spec,seed,seats)
  if(engine>=3)state.advanced={}
  // Match clocks remain in tenths of a second. V4 advances a half-unit at
  // every 50 ms step, so HUD timers and the old replay timeline keep their units.
  if(engine===ARENA_ENGINE)state.hz=20
  return state
}
// Public environment variation must stay stable for spectators, returning
// seats and replays. The authoritative combat RNG is masked during play.
export const roomVisualSeed=(code:string)=>parseInt(code.slice(-8),16)>>>0
export type ConnectMode='private'|'quick'|'join'|'watch'|'replay'
export type Lobby={type:'lobby';code:string;host:boolean;seat:number|null;people:Person[];starts:number;quick:boolean;matchmaking?:Matchmaking}
export type Frame={type:'frame';state:ArenaState;ack?:number}
type Change={id:number;clear?:('windup'|'chop')[]}&Partial<Unit>
export type Delta={type:'delta';tick:number;winner:ArenaState['winner'];kills:ArenaState['kills'];nextId:number
  advanced?:ArenaState['advanced'];terrain?:ArenaState['terrain']
  units:Change[];remove:number[];projectiles:ArenaState['projectiles'];effects:ArenaState['effects']}
export type Notice={type:'error';error:string}
export type HistoryRow=[tick:number,mask:number,inputs?:Record<number,ArenaInput>]
export type Replay={engine:number;spec:ArenaSpec;seed:number;seats:Record<number,string>;ticks:number;history:HistoryRow[]}
export type Message=Lobby|Frame|Delta|Notice|{type:'transfer';code:string}

// Wire 1 is an optional transport, independent of the simulation version.
// Keep the column numbers stable. A new field can be appended, never reordered.
// Only encode a delta *after* visibility filtering and action redaction.
const columns = [
  'x','y','hp','mana','goal','target','attackCd','cooldowns','gold','windup',
  'lastHit','lastBy','waypoint','xp','items','clear','respawn','itemCd','stun',
  'slow','poison','haste','shield','ward','poisonBy','chop','boss','kind','team',
  'radius','maxHp','maxMana','armor','damage','speed','attackSpeed','range',
  'hero','bot','nextXp','level','kills','deaths','assists','lane','home',
] as const satisfies readonly (keyof Change)[]
const column=Object.fromEntries(columns.map((name,i)=>[name,i]))
type Row=[id:number,...unknown[]]
type Shot=[number,number,number,number,number,number,Projectile['team'],Projectile['aim']?,number?,Projectile['kind']?,number?]
type Flash=[number,number,number,number,Effect['kind'],Effect['team'],number,number,Effect['combo']?,boolean?]
export type PackedDelta=Omit<Delta,'type'|'units'|'effects'|'projectiles'>&{
  // Wire 2 acknowledges only orders processed for this particular socket.
  type:'packed';ack?:number;units:Row[];effects:Flash[];projectiles:Shot[]
}
// Non-negative rows are [id, column, value, ...]. For the common case of
// both coordinates changing, complement the id and omit their two indices.
function packUnit(u:Change):Row{
  const moving=u.x!==undefined&&u.y!==undefined
  const row:Row=moving?[~u.id,u.x,u.y]:[u.id]
  for(const key in u){
    if(key==='id'||moving&&(key==='x'||key==='y'))continue
    const value=u[key as keyof Change]
    if(value===undefined)continue
    const i=column[key]
    if(i===undefined)throw Error('Unknown public unit field')
    row.push(i,value)
  }
  return row
}
function unpackUnit(row:Row):Change{
  const moving=row[0]<0
  const u:Change=moving?{id:~row[0],x:row[1] as number,y:row[2] as number}:{id:row[0]}
  for(let i=moving?3:1;i<row.length;i+=2){
    const name=columns[row[i] as number]
    if(name!==undefined)(u as Record<string,unknown>)[name]=row[i+1]
  }
  return u
}
function shot(p:Projectile):Shot{
  const row:Shot=[p.x,p.y,p.from,p.target,p.damage,p.speed,p.team]
  if(p.aim)row[7]=p.aim
  if(p.height!==undefined)row[8]=p.height
  if(p.kind)row[9]=p.kind
  if(p.slot!==undefined)row[10]=p.slot
  return row
}
function flash(e:Effect):Flash{
  const row:Flash=[e.x,e.y,e.from.x,e.from.y,e.kind,e.team,e.radius,e.ttl]
  if(e.combo)row[8]=e.combo
  if(e.chop!==undefined)row[9]=e.chop
  return row
}
export function pack(frame:Delta):PackedDelta{
  return {...frame,type:'packed',units:frame.units.map(packUnit),
    projectiles:frame.projectiles.map(shot),effects:frame.effects.map(flash)}
}
export function unpack(frame:PackedDelta):Delta{
  return {...frame,type:'delta',units:frame.units.map(unpackUnit),
    projectiles:frame.projectiles.map(([x,y,from,target,damage,speed,team,aim,height,kind,slot])=>({
      x,y,from,target,damage,speed,team,...(aim?{aim}:{}),...(height!=null?{height}:{}),
      ...(kind?{kind}:{}),...(slot!=null?{slot}:{}),
    })),
    effects:frame.effects.map(([x,y,fx,fy,kind,team,radius,ttl,combo,chop])=>({
      x,y,from:{x:fx,y:fy},kind,team,radius,ttl,...(combo?{combo}:{}),...(chop!=null?{chop}:{}),
    }))}
}

// Apply the exact same fractional path targets, ability IDs and bot handoffs
// on the authoritative host and when playing back the room's intent log.
export function applyConnections(s:ArenaState,mask:number){
  for(let i=0;i<s.spec.teamSize*2;i++)s.units[i].bot=!(mask&(1<<i))
}

// Compute the delta *after* fog filtering. Never send a hidden opponent's
// location, even if it changed since the previous visible frame.
export function delta(before:ArenaState,next:ArenaState):Delta{
  // Units are appended with increasing ids. Fog and despawns only filter
  // that order, so both the sender and receiver can merge in one pass.
  const units:Change[]=[],remove:number[]=[]
  let cursor=0
  for(const u of next.units){
    while(cursor<before.units.length&&before.units[cursor].id<u.id)remove.push(before.units[cursor++].id)
    const old=before.units[cursor]
    if(old?.id!==u.id){units.push(u);continue}
    cursor++
    let changed:Change|undefined
    for(const key in u){
      const name=key as keyof Unit
      const a=old[name],b=u[name]
      if(a===b||b===undefined)continue
      if(a&&b&&typeof a==='object'&&typeof b==='object'){
        if('x' in a&&'x' in b){
          if(a.x===b.x&&a.y===b.y)continue
        }else if((name==='items'||name==='cooldowns')&&Array.isArray(a)&&Array.isArray(b)){
          if(a.length===b.length&&a.every((v,i)=>v===b[i]))continue
        }else if(JSON.stringify(a)===JSON.stringify(b))continue
      }
      ;((changed??={id:u.id}) as Record<string,unknown>)[name]=b
    }
    // JSON omits undefined. Explicitly clear completed or interrupted actions
    // so a renderer never remains stuck in the last attack or chopping pose.
    for(const key of ['windup','chop'] as const)if(old[key]&&!u[key]){
      changed??={id:u.id}
      ;(changed.clear??=[]).push(key)
    }
    if(changed)units.push(changed)
  }
  while(cursor<before.units.length)remove.push(before.units[cursor++].id)
  const {tick,winner,kills,nextId,projectiles,effects}=next
  const frame:Delta={type:'delta',tick,winner,kills,nextId,projectiles,effects,units,remove}
  // Tree removal replaces the immutable terrain array. Frame metadata is
  // already filtered for this side and changes only on world events.
  if(next.terrain!==before.terrain)frame.terrain=next.terrain
  if(next.advanced&&JSON.stringify(next.advanced)!==JSON.stringify(before.advanced))frame.advanced=next.advanced
  return frame
}

export function update(before:ArenaState,frame:Delta):ArenaState{
  const units:Unit[]=[]
  let change=0,removed=0
  for(const old of before.units){
    if(old.id===frame.remove[removed]){removed++;continue}
    while(change<frame.units.length&&frame.units[change].id<old.id)units.push(frame.units[change++] as Unit)
    const patch=frame.units[change]
    if(patch?.id!==old.id){units.push(old);continue}
    change++
    const unit={...old,...patch}
    if(patch.clear){
      delete unit.clear
      for(const key of patch.clear)delete unit[key]
    }
    units.push(unit)
  }
  while(change<frame.units.length)units.push(frame.units[change++] as Unit)
  const {tick,winner,kills,nextId,projectiles,effects}=frame
  return {...before,tick,winner,kills,nextId,projectiles,effects,units,
    ...(frame.terrain?{terrain:frame.terrain}:{}),...(frame.advanced?{advanced:frame.advanced}:{})}
}
