import {builtins, worldGame} from './catalog'
import type {ReleaseIdentity} from './projects'
import type {Checkpoint} from './game/checkpoint'
import {START_X, type Run} from './game/engine'
import type { WorldResult } from './game2d/resume'

// A room can pin this same identity independently of the URL and each player's private slot.
export function builtin(slug:string) {
  const game = builtins.find(g=>g.slug===slug)
  if(!game) return null
  const config=game.config
  if(worldGame(config)){
    // Built-in games have an immutable, manually versioned course like the demo.
    const release:ReleaseIdentity={gameId:'builtin-'+slug,number:1,engine:2,schema:1,
      compatibility:'world-1-save-2-'+slug+'-v1'}
    return {release,config}
  }
  const release:ReleaseIdentity={
    gameId:'builtin-'+slug, number:1, engine:1, schema:1,
    compatibility:'runner-1-save-1-'+[config.seed,config.durationSeconds,config.obstacles,config.speed,
      config.jumpCount,config.pointsPerItem,config.player,config.scene,config.lighting,config.collectible].join('-')
  }
  return {release,config}
}
export type PlayerIdentity = {username:string; id:string; creator:boolean; avatar?:number}
export type PlaySave = {
  round:string
  checkpoint:Checkpoint
  status:'paused'|'lost'|'won'
  score:number
  percent:number
  best:number
  updated:number
  number:number
  revision:number
}
export type PreviousRun={number:number;revision:number;compatibility:string}
export type Cloud = {player:PlayerIdentity|null; save:PlaySave|null; incompatible:boolean; favorite?:boolean; previousRun?:PreviousRun}
export function describe(run:Run|WorldResult, round:string, checkpoint:Checkpoint, number:number, best:number, revision:number, updated:number):PlaySave {
  if(run.status==='error') throw Error('Cannot save an invalid round.')
  return {
    round, checkpoint, number, revision, updated, best:Math.max(best,run.score),
    status:run.status==='running'?'paused':run.status, score:run.score,
    percent:'finishX' in run ? Math.min(run.status==='won'?100:99, Math.max(0,Math.floor(100*(run.x-START_X)/(run.finishX-START_X)))) :
      run.status==='won'?100:run.stage && run.stageCount ? Math.floor(100*(run.stage-1)/run.stageCount) : 0
  }
}
export const validRound = (v:unknown):v is string=>typeof v==='string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-)4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(v)
