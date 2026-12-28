import {worldGame,type GameConfig} from '../catalog'

/** Whether a game can run as a contest: replayable, single player and self-contained. */
export function contestReady(config:GameConfig){
  if(!worldGame(config)||config.arena||config.npcChat)return false
  const project=config.creative
  return !!project&&(project.format==='2d'||project.format==='3d')&&!project.scenes.length
}
