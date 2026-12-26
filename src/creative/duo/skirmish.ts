import {HZ} from '../tape'

export const squads=[
  {name:'Scout',cost:16,hp:42,speed:93,range:39,damage:10,delay:17},
  {name:'Ranger',cost:28,hp:50,speed:54,range:139,damage:14,delay:27},
  {name:'Heavy',cost:42,hp:140,speed:37,range:54,damage:22,delay:31},
] as const
export type Position={x:number;y:number}
export type Troop=Position&{type:number;side:number;hp:number;cooldown:number;id:number}
export type Army={hp:number;energy:number;ready:number;points:number;targets:Position[]}
export type Battle={tick:number;armies:Army[];units:Troop[];pylons:number[];shots:{from:Position;to:Position;until:number;side:number}[];next:number}
export const MAX_ARMY=14,BASE_HP=500,LAST_TICK=HZ*180
export const towers=[{x:480,y:140},{x:480,y:400}]
export const homes=[{x:69,y:270},{x:891,y:270}]
export const teamTint=['#65ebff','#ff957f']
// 1..3 train a unit. A move encodes a group and a board position. No
// identity, cost, timers or attack outcomes arrive over the socket.
export const moveGroup=(group:number,x:number,y:number)=>((group+1)<<20)|(Math.round(y)<<10)|Math.round(x)
export function validOrder(n:number){
  if(!Number.isInteger(n)||n<0||n>=5<<20)return false
  if(n<=3)return true
  return n>>20>=1&&(n&1023)<=960&&((n>>10)&1023)<=540
}
