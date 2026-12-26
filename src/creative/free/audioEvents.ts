import type {createFree} from './game'
import type {StageEvents} from '../stageAudio'

// The worker consumes up to four inputs per render. Multiplayer also coalesces
// ticks, then renders two views. Retain a single bounded event of each kind
// until every viewer has received the frame, separately from save snapshots.
export function audioEvents(game:ReturnType<typeof createFree>){
  let cue='',source:number[]|undefined,spoken:string|undefined,rendered=false
  function capture(){
    if(rendered){rendered=false;cue='';source=undefined;spoken=undefined}
    const next=game.takeCue()
    if(next){cue=next;source=game.takeSource()}
    const line=game.eventValue('npcVoice')
    if(typeof line==='string'&&line.trim())spoken=line
  }
  function render():StageEvents{
    rendered=true
    return {stage:game.currentStage(),cue,source,spoken}
  }
  return {capture,render}
}
