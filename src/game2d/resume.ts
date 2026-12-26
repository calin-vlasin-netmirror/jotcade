import { createWorld, restoreStage, tickWorld, inputLimit, MAX_TICKS, type WorldSpec } from './rules'
import { BUY, inventory, type Inventory } from './shop'
import { CHAIN, decodeChain } from './quests'
import type { Checkpoint } from '../game/checkpoint'
import type { PlaySave } from '../progress'
import { validMazeInput } from '../game3d/maze'
import {createCreative, validCreativeTape,type CreativeSnapshot} from '../creative/physics'
import {createFree,validFreeTape,type FreeSnapshot} from '../creative/free/game'

// 64 movement masks, four shop actions, accept, claim, then five alternative accepts.
// Positions, rewards and outcomes always come from the replay.
export const WORLD_INPUTS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_!~.*@+$%&=?'
// A chain accept is one decision expressed in three ASCII characters.
// The prefix contains the high three bits. Two ordinary movement symbols
// supply the other twelve. Existing one-character inputs never change.
const prefixes=':;,^(){}'
// A maze tick combines independent movement, aim on two axes, fire and reload.
// Use three URL-safe symbols per tick, leaving all existing tapes unchanged.
export const MAZE_STRIDE=3
export function encodeMazeInput(command:number){
  if(!validMazeInput(command))return ''
  return WORLD_INPUTS[command>>>12]+WORLD_INPUTS[(command>>>6)&63]+WORLD_INPUTS[command&63]
}
export function decodeMazeInput(tape:string,tick:number){
  const i=tick*MAZE_STRIDE
  if(i+2>=tape.length)return -1
  const a=WORLD_INPUTS.indexOf(tape[i]),b=WORLD_INPUTS.indexOf(tape[i+1]),c=WORLD_INPUTS.indexOf(tape[i+2])
  if(a<0 || a>15 || b<0 || b>63 || c<0 || c>63)return -1
  const input=(a<<12)|(b<<6)|c
  return validMazeInput(input)?input:-1
}
export function encodeWorldInput(command:number){
  if(!Number.isInteger(command) || command<0)return ''
  if(command<CHAIN)return WORLD_INPUTS[command]
  const code=command-CHAIN
  if(!decodeChain(code).length)return ''
  return prefixes[code>>12]+WORLD_INPUTS[(code>>6)&63]+WORLD_INPUTS[code&63]
}

export function decodeWorldInput(tape:string,i:number){
  const normal=WORLD_INPUTS.indexOf(tape[i])
  if(normal>=0)return normal
  const prefix=prefixes.indexOf(tape[i])
  if(prefix<0 || i+2>=tape.length)return -1
  const a=WORLD_INPUTS.indexOf(tape[i+1]),b=WORLD_INPUTS.indexOf(tape[i+2])
  if(a<0 || b<0 || a>=64 || b>=64)return -1
  const code=(prefix<<12)|(a<<6)|b
  return decodeChain(code).length?CHAIN+code:-1
}

function validInputs(tape:string,config?:WorldSpec){
  if(!config?.shop && /[!~.*]/.test(tape))return false
  if(!config?.quests && /[@+]/.test(tape))return false
  if((!config?.npcChat || !config.quests) && /[$%&=?]/.test(tape))return false
  if(/^[a-zA-Z0-9_!~.*@+$%&=?-]+$/.test(tape))return true
  if(!config?.npcChat || !config.quests)return false
  let chains=0
  for(let i=0;i<tape.length;i++){
    const move=decodeWorldInput(tape,i)
    if(move<0)return false
    if(move>=CHAIN){
      if(++chains>(config.stages?.length??1))return false
      i+=2
    }
  }
  return true
}

export type WorldResult = {tick:number;score:number;status:'running'|'won'|'lost'|'error';stage?:number;stageCount?:number}
export type StageBoundary = {index:number;tick:number;score:number;lives:number;heldAtGate:number;bag?:Inventory;journal?:number;questHistory?:number;chainJournal?:number}
export type VerifiedWorld = {result:WorldResult;position?:{x:number;y:number};boundary?:StageBoundary;creative?:CreativeSnapshot;free?:FreeSnapshot;replayedTicks:number}

// Keep the full tape for guest imports, offline saves and deterministic resume.
// A delta is relative to one exact server revision, never to another local write.
export function checkpointUpdate(current:PlaySave, confirmed:PlaySave|null) {
  const {checkpoint,revision,round}=current
  if(confirmed && confirmed.status==='paused' && revision===confirmed.revision && round===confirmed.round &&
    checkpoint.config===confirmed.checkpoint.config && checkpoint.tick>confirmed.checkpoint.tick &&
    checkpoint.tape.startsWith(confirmed.checkpoint.tape)){
      return {delta:{after:confirmed.checkpoint.tick,moves:checkpoint.tape.slice(confirmed.checkpoint.tape.length)}}
  }
  return {checkpoint}
}

export function validWorldTape(value:unknown, compatibility:string, configSpec?:WorldSpec): value is Checkpoint {
  if(!value || typeof value!=='object' || Array.isArray(value)) return false
  const {schema,config,tick,tape}=value as Checkpoint
  if(Object.keys(value).length!==4 || schema!==2 || config!==compatibility ||
    !Number.isInteger(tick) || tick<=0 || tick>(configSpec?inputLimit(configSpec):MAX_TICKS) || typeof tape!=='string')return false
  if(configSpec?.creative)return tape.length===tick*4 && (configSpec.creative.format?validFreeTape(tape):validCreativeTape(tape))
  if(!configSpec?.scene3d?.maze)return tape.length===tick && validInputs(tape,configSpec)
  if(tape.length!==tick*MAZE_STRIDE)return false
  for(let i=0;i<tick;i++)if(decodeMazeInput(tape,i)<0)return false
  return true
}

export function replayWorld(config:WorldSpec, value:unknown, compatibility:string):WorldResult|null {
  return verifyWorld(config,value,compatibility)?.result??null
}

// Only the server can supply a previous, independently verified stage start.
// A branch before the boundary must replay from zero, even on the same round.
export function verifyWorld(config:WorldSpec, value:unknown, compatibility:string,
  previous?:{checkpoint:Checkpoint;boundary?:StageBoundary;creative?:CreativeSnapshot;free?:FreeSnapshot}):VerifiedWorld|null {
  if(!validWorldTape(value,compatibility,config)) return null
  try {
    if(config.creative?.format){
      const prior=previous?.free
      const resume=prior&&previous.checkpoint.config===compatibility&&prior.tick===previous.checkpoint.tick&&
        value.tape.startsWith(previous.checkpoint.tape)?prior:undefined
      const sim=createFree(config.creative,value.tape,resume)
      const {tick,score,status}=sim.state
      return tick===value.tick?{result:{tick,score,status},replayedTicks:tick-(resume?.tick??0),
        free:status==='running'?sim.snapshot():undefined}:null
    }
    if(config.creative){
      const prior=previous?.creative
      const resume=prior&&previous.checkpoint.config===compatibility&&prior.state.tick===previous.checkpoint.tick&&
        value.tape.startsWith(previous.checkpoint.tape)?prior:undefined
      const sim=createCreative(config.creative,value.tape,resume)
      const {tick,score,status}=sim.state
      return tick===value.tick?{result:{tick,score,status},replayedTicks:tick-(resume?.state.tick??0),
        creative:status==='running'?sim.snapshot():undefined}:null
    }
    const scrolling=config.stages?.[0]?.mapWidth
    let boundary=scrolling && previous?.boundary && previous.checkpoint.config===compatibility &&
      previous.boundary.tick<=previous.checkpoint.tick &&
      value.tape.startsWith(previous.checkpoint.tape.slice(0,previous.boundary.tick)) ? previous.boundary : undefined
    const state=boundary ? restoreStage(config,boundary.index,boundary.score,boundary.lives,boundary.tick,boundary.heldAtGate,boundary.bag,boundary.journal,boundary.questHistory,boundary.chainJournal)
      : createWorld(config)
    const start=state.tick
    for(let i=start;i<value.tick;i++) {
      if(state.status!=='running')return null
      const move=state.maze?decodeMazeInput(value.tape,i):decodeWorldInput(value.tape,i)
      if(move<0)return null
      if(!state.maze && move>=CHAIN)i+=2
      tickWorld(state,move)
      if(scrolling && state.stage && state.stageTick===0 && move<BUY) {
        boundary={index:state.stage-1,tick:state.tick,score:state.score,lives:state.variables.lives,heldAtGate:state.heldAtGate??0,
          ...(state.shop?{bag:inventory(state.variables)}:{}),...(state.mission?{journal:state.variables.journal}:{}),
          ...(state.npcChat?{questHistory:state.variables.questHistory,chainJournal:state.variables.chainJournal}:{})}
      }
    }
    if(state.tick!==value.tick || state.status==='error')return null
    const actor=state.objects.find(a=>a.id==='hero'||a.id==='player'||a.shape==='hero')
    const position=state.maze?{x:state.maze.x/state.maze.size,y:state.maze.z/state.maze.size}:
      actor?{x:actor.x/state.width,y:actor.y/state.height}:undefined
    return {boundary,...(position&&state.status==='lost'?{position}:{}),replayedTicks:state.tick-start,result:{tick:state.tick,status:state.status,score:state.score,
      ...(state.stage ? {stage:state.stage,stageCount:config.stages!.length}:{})}}
  } catch { return null }
}
