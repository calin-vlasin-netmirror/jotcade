import {sq} from '../world'
import {supportsFrost} from './compatible'
import type {Round} from './round'
import type {Ability,ArenaState,Point,Unit} from '../types'
export type SoundScene=Pick<Round,'view'|'state'|'me'|'hero'|'center'|'source'|'speed'>

export type Call='welcome'|'first'|'tower'|'danger'|'victory'|'defeat'
export type Cue='select'|'strike'|'frost'|'arrow'|'gold'|'collapse'|'ember'|'rift'|'mend'|'bark'|Call
export type PlayCue=(cue:Cue,level?:number,pan?:number,rate?:number,depth?:number)=>void
// Each spell family has a distinctive attack and pitch, with a second
// transient for heavier impacts. Replay uses the same mix without RNG.
const signature:Record<Ability['kind'],[Cue,number,Cue?]>={
  bolt:['frost',1.36,'strike'],frost:['frost',1],stun:['strike',.74,'frost'],
  shield:['mend',.72,'frost'],mend:['mend',1],haste:['rift',1.32,'mend'],
  blink:['rift',1],dash:['rift',.8,'strike'],drain:['rift',.61,'ember'],
  nova:['ember',1],meteor:['ember',.72,'strike'],poison:['ember',1.45,'rift'],
}

// Snapshot references before stepArena mutates its projectiles and effects.
// Only derive audio from the player's visible view, even when scouting.
export function snapshot(view:ArenaState,me:Unit){
  return {shots:new Set(view.projectiles),effects:new Set(view.effects),gold:me.gold,kills:view.kills[0]+view.kills[1],
    core:view.units.find(u=>u.team===me.team&&u.kind==='core')?.hp??0,
    alive:me.hp>0,level:me.level,buildings:view.units.filter(u=>u.hp>0&&(u.kind==='tower'||u.kind==='core')).map(u=>u.id)}
}
export function battleCues(before:ReturnType<typeof snapshot>,game:SoundScene,play:PlayCue,spectating=false){
  const {me,view,center}=game
  const core=view.units.find(u=>u.team===me.team&&u.kind==='core')
  if(view.winner!==null)play(spectating?'rift':view.winner===me.team?'victory':view.spec.theme==='ice'?'defeat':'rift',1,0)
  else if(view.tick===1)play(supportsFrost(view.spec)?'welcome':'rift',1,0)
  else if(!spectating&&core&&core.hp<before.core)play('danger',1,0)
  else if(!before.kills&&view.kills[0]+view.kills[1])play('first',1,0)
  else if(!spectating&&view.units.some(u=>u.team!==me.team&&u.kind==='tower'&&!u.hp&&before.buildings.includes(u.id)))play('tower',1,0)
  const sounds=new Map<Cue,{gain:number;pan:number;rate:number;depth:number}>()
  function cue(kind:Cue,p:Point,gain:number,local=false,rate=1){
    const weight=local?1:Math.max(0,1-Math.sqrt(sq(p,center))/280)
    const pan=local?0:Math.max(-.8,Math.min(.8,(p.x-center.x)/240))
    if(gain*weight>(sounds.get(kind)?.gain??0))sounds.set(kind,{gain:gain*weight,pan,rate,depth:local?0:(p.y-center.y)/240})
  }
  if(!spectating){
    if(view.winner!==null||before.alive&&me.hp<=0)cue('collapse',me,1,true)
    else if(me.level>before.level||me.gold>before.gold+5)cue('gold',me,.8,true)
  }
  for(const u of view.units)if(!u.hp&&before.buildings.includes(u.id))cue('collapse',u,.85)
  for(const shot of view.projectiles)if(!before.shots.has(shot)){
    const own=!spectating&&shot.from===me.id
    cue('arrow',shot,own?1:.28,own)
  }
  for(const e of view.effects)if(!before.effects.has(e)){
    if(e.chop)cue('bark',e,1)
    else if(e.kind==='attack')cue('strike',e,(sq(e,me)<22**2||sq(e.from,me)<12**2) ? .86 : .36)
    else if(e.kind!=='death'&&e.kind!=='level'){
      const [sound,rate,accent]=signature[e.kind]
      const level=sq(e.from,me)<12**2?1:.48
      cue(sound,e,level,false,rate)
      if(accent)cue(accent,e,level*.56,false,rate)
    }
  }
  for(const [id,{gain,pan,rate,depth}] of sounds)play(id,gain,pan,rate,depth)
}

export function inCombat(game:SoundScene){
  const {me,view}=game
  return me.hp>0&&view.units.some(u=>u.team!==me.team&&u.team!==2&&u.hp>0&&sq(u,me)<165**2&&(u.kind==='hero'||u.windup||u.attackCd||me.attackCd))
}
