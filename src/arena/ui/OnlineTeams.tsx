import {memo} from 'react'
import {EyeOff} from 'lucide-react'
import {getHero} from '../catalog'
import {teamNames} from '../world'
import type {ArenaSpec,ArenaState,Hero} from '../types'
import type {Person} from '../net/protocol'
import {Portrait} from '../frostveil/bits'
import {teams} from './art'

// Network snapshots may replace every Unit on every tick. Pass only visible
// HUD values so that movement and cooldown ticks don't repaint ten portraits.
const Member=memo(function Member({hero,local,hp,maxHp,side,expanded,role,level,kda}:{
  hero?:Hero;local:boolean;hp?:number;maxHp?:number;side:0|1;expanded:boolean;role?:string;level?:number;kda?:string
}){
  const name=hero?.name??'Out of sight'
  return <span className="rf-member" data-local={local} title={name}>
    <span className="rf-headshot" data-dead={hp===0}>
      {hero?<Portrait hero={hero}/>:<EyeOff size={15}/>}
      {hp!==undefined&&maxHp!==undefined&&<i style={{width:Math.max(0,Math.min(100,hp*100/maxHp))+'%',background:teams[side]}}/>}
    </span>
    {expanded&&<>
      <b>{name}{local?' · You':''}</b>
      <span>{role}</span>
      <span>{level===undefined?'':'Lv '+level}</span>
      <span>{kda??'Hidden'}</span>
    </>}
  </span>
})

type Props={state:ArenaState;spec:ArenaSpec;seat:number|null;side:0|1;people:Person[];expanded:boolean}
export default function OnlineTeams({spec,seat,state,side,people,expanded}:Props){
  // Only the lobby picks and this side's visible snapshot may contribute.
  const icons=Array.from({length:spec.teamSize},(_,index)=>{
    const id=side*spec.teamSize+index
    const actor=state.units.find(u=>u.id===id&&u.kind==='hero')
    const person=people.find(p=>p.seat===id)
    const key=actor?.hero??person?.hero
    const hero=key?getHero(spec,key):undefined
    return <Member key={id} hero={hero} local={id===seat} hp={actor?.hp} maxHp={actor?.maxHp}
      side={side} expanded={expanded} role={expanded?(actor?.bot?'Bot':person?'Player':''):undefined}
      level={expanded?actor?.level:undefined}
      kda={expanded&&actor?actor.kills+' / '+actor.deaths+' / '+actor.assists:undefined}/>
  })
  return expanded?<div className="rf-breakdown">
    <div className="rf-line"><strong style={{color:teams[side]}}>{teamNames(spec)[side]} · {state.kills[side]}</strong> K / D / A</div>
    {icons}
  </div>:<span aria-hidden className="rf-members">{icons}</span>
}
