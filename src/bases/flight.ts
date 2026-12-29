import {createFree,packFree,type FreeSnapshot} from '../creative/free/game'
import type {Fields} from '../creative/free/language'
import type {CreativeProject} from '../creative/types'

// Lets the test players of the bases play a whole game, alone or as the players of a room.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type State=any
/** One test player: the keys for tick t. `read` gives the state of the game, and it costs time. */
export type Mind={think:(t:number,read:()=>State)=>number;hits:number;cards?:number}
export function readState({rows}:FreeSnapshot):State{
  const refs:Fields[]=rows.map(row=>Array.isArray(row)?[]:{}) as Fields[]
  rows.forEach((row,j)=>{for(const [key,value] of Object.entries(row))refs[j][key]=Array.isArray(value)?refs[value[0]]:value})
  return refs[0]
}
/** The state as player k of a room sees it. */
export const seatState=(s:State,k:number):State=>({...s,...s.team[k].mine,p:s.team[k]})
export function fly(project:CreativeProject,mind:Mind,{limit=16_000,look=0}={}){
  const sim=createFree(project),out={update:0,draw:0,commands:0},tape:number[]=[],read=()=>readState(sim.snapshot())
  for(let t=1;t<=limit&&sim.state.status==='running';t++){
    const pack=packFree(mind.think(t,read),480,270)
    tape.push(pack)
    out.update=Math.max(out.update,sim.step(pack))
    if(look&&t%look===0){const frame=sim.frame();out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)}
  }
  return {state:sim.state,out:{...out,tape},s:read()}
}
export type CrewFlight={status:'running'|'won'|'lost';tick:number;score:number;update:number;draw:number;commands:number;tape:number[][];s:State}
/** All players of a room in one game. `project` is the version for as many players as there are minds. */
export function flyCrew(project:CreativeProject,minds:Mind[],{limit=16_000,look=0}={}):CrewFlight{
  const crew=minds.length,sim=createFree(project,'',undefined,false,false,undefined,crew),out={update:0,draw:0,commands:0},tape:number[][]=[]
  for(let t=1;t<=limit&&sim.state.status==='running';t++){
    let seen:State
    const all=minds.map((mind,k)=>packFree(mind.think(t,()=>seatState(seen??=readState(sim.snapshot()),k)),480,270))
    tape.push(all)
    out.update=Math.max(out.update,sim.step(0,undefined,all))
    if(look&&t%look===0){const frame=sim.frame(1+t/look%crew);out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)}
  }
  return {...sim.state,...out,tape,s:readState(sim.snapshot())}
}
