import type { DesignMemory, GameDesign } from './types'
import type { Tier } from '../modelTiers'
export type BuildPhase = 'design'|'build'|'contract'|'verify'|'review'|'repair'
export type BuildMode = 'professional'|'autonomous'
export type BuildStatus = 'running'|'ready'|'stopped'|'complete'|'cancelled'
/** Origin of a stop, determined by the verifier and queue, never by model prose. */
export type BuildDiagnosis='gameplay'|'implementation'|'presentation'|'evaluator'|'unverified'|'budget'|'service'|'clarification'
export type ResponseProbe={actions:string;tick:number}
export type ArtRole='player'|'enemy'|'obstacle'|'item'|'goal'
export type ArtEvidence={
  ticks:number[];contrast:number
  subjects:{role:ArtRole;drawn:number;visible:number;peakPixels:number;seenAt:number[]}[]
}
export type BrowserEvidence={response?:{tick:number;pixels:number};renderer:string;input:string;ticks:number[];width:number;height:number
  direction?:import('../qaDirections').DirectionEvidence
  art?:ArtEvidence
  animation?:{ticks:number[];actions:string;observation:string}}
export type Milestone = {
  /** A regression check confirmed the existing revision, without changing files. */
  verificationOnly?:boolean
  browser?:BrowserEvidence;balance?:import('./balance').BalanceReport
  /** No check confirmed this step. The creator tried the draft and kept it. */
  unverified?:boolean
  /** This part of a large game did not work out. The game was finished without it, and it used no coins. */
  left?:boolean
  title:string; version:number; repaired:boolean; frames:number; summary:string
  ticks:number; runs:number; won:boolean; elapsedMs:number; issues:string[];issueCount?:number;rebuilds?:number
  /** Wishes that a change to an arena left out, each with the reason. */
  undone?:{want:string;why:string}[]
  intermediateVersion?:number
  browserMs?:number; evidence?:{role:string;passed:boolean;note:string}[]
}
export type BuildRecord = {
  diagnosis?:BuildDiagnosis
  /** A local change is provisional until the same inputs pass in the real player. */
  directionFix?:{baseVersion:number;file:string;revisedTests:number}
  diagnostics?:{phase:BuildPhase;step:number;version:number;diagnosis:BuildDiagnosis;detail:string;attempt:number}[]
  verificationOnly?:boolean
  engine?:import('./engines').DedicatedEngine
  id:string; seq:number; mode:BuildMode; status:BuildStatus; phase:BuildPhase
  prompt:string; format:'auto'|'2d'|'3d'; design?:GameDesign; memory?:DesignMemory
  projectId?:string; version:number; index:number; milestones:Milestone[]
  created:number; updated:number; error?:string; review?:string
  costMicros:number; calls:number; unknown:number; repairs:number
  /** First private version and its measured latency, retained after promotion. */
  firstPlayable?:{version:number;elapsedMs:number;repairs:number;costMicros:number;early:boolean}
  verificationCalls?:number
  /** Private simulation checkpoint. Only browser-approved steps advance index and verifiedVersion. */
  /** The build stopped on a step that runs but that no check confirmed. It used no coins.
   * The creator keeps this version or goes back to `base`, which is 0 for a new game. */
  unproven?:{version:number;base:number;step:number;reason:string}
  /** The version with the files from before a step that the creator did not keep. */
  restored?:number
  playableVersion?:number; verifiedVersion?:number; currentVersion?:number; pauseRequested?:boolean
  recovery?:{attempt:number;limit:number;reason:string}
  progress?:{strategy:'targeted'|'split'|'alternative';part:number;parts:number;label:string}
  /** Size of the request, which decides the model. */
  tier?:Tier
  /** The creator chose a complex game by hand. */
  rich?:boolean
  /** The size the request needed, when the balance only covered a smaller model. */
  wantedTier?:Tier
  /** Models that did the work so far. */
  models?:string[]
  /** Coins charged so far, and the most this build can charge. Only on accounts with coins. */
  coins?:number; coinCap?:number
  /** Subset of costMicros from separate recovery calls, not a second charge. */
  automaticCostMicros?:number
}
export type RecentBuild = Pick<BuildRecord,'id'|'mode'|'status'|'phase'|'updated'|'projectId'> & {title:string}
export type QualityStats={
  completed:number;stopped:number;cancelled:number;checkpoints:number;wins:number;issues:number
  frames:number;simulations:number;repaired:number;stepP95Ms:number;costMicros:number;unknown:number
}
export type BuildHistory = {recent:RecentBuild[];memory?:DesignMemory;quality?:QualityStats;verifiedVersion?:number}

export function buildQuality(jobs:BuildRecord[]):QualityStats{
  const saved=jobs.flatMap(job=>job.milestones)
  const times=saved.map(step=>step.elapsedMs).sort((a,b)=>a-b)
  return {
    completed:jobs.filter(job=>job.status==='complete').length,
    stopped:jobs.filter(job=>job.status==='stopped').length,
    cancelled:jobs.filter(job=>job.status==='cancelled').length,
    checkpoints:saved.filter(step=>!step.unverified).length,
    wins:saved.filter(step=>step.won).length,
    issues:saved.filter(step=>step.issues.length>0).length,
    frames:saved.reduce((n,step)=>n+step.frames,0),
    simulations:saved.reduce((n,step)=>n+step.runs,0),
    repaired:saved.filter(step=>step.repaired).length,
    stepP95Ms:times[Math.ceil(times.length*.95)-1]??0,
    costMicros:jobs.reduce((n,job)=>n+job.costMicros,0),
    unknown:jobs.reduce((n,job)=>n+job.unknown,0),
  }
}
