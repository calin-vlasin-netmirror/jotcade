import type { DesignMemory, GameDesign, Witness } from '../../src/director/types'
import type { BuildPhase,ResponseProbe,BuildDiagnosis } from '../../src/director/jobs'
import type { GameConfig } from '../../src/catalog'
import type { DedicatedEngine } from '../../src/director/engines'
import type { PlaytestReport } from '../../src/creative/playtest'
import type { VisualReview } from '../vision'
export type CloudTask = {
  /** Chosen by the ledger from the request and the plan. Never accepted from the client. */
  tier?:import('../../src/modelTiers').Tier
  /** The creator paid for a complex game. Plan more, and write more code for it. */
  rich?:boolean
  /** Server-loaded immutable prior revision. Never accepted from the client. */
  directionPrior?:import('../../src/creative/types').CreativeProject
  editBase?:import('../../src/game2d/rules').WorldSpec
  previewEdit?:boolean
  verificationOnly?:boolean
  /** Look at the game in a browser only. No AI is asked, so it costs nothing. */
  browserOnly?:boolean
  /** Permit one full replay of the already verified base if a final patch is empty. */
  allowFinalReplay?:boolean
  preview?:boolean; deferMechanics?:boolean; editing?:boolean
  responseProbe?:ResponseProbe
  appearance?:Pick<import('../../src/projects').Draft,'artwork'|'kit'>
  files?:Record<string,string>
  autoRoute?:boolean; inferredPlan?:boolean; kind:BuildPhase; prompt:string; format:'2d'|'3d'|'auto'
  design?:GameDesign; memory?:DesignMemory; revision?:string
  directorBrief?:string; priorRequests?:string[]; witnesses?:Witness[]
  /** Notes that the review of the previous step left on the game. */
  openItems?:string[]
  retryAssembly?:boolean; runtimeRepair?:boolean; sampleAgain?:boolean; index:number; base?:GameConfig; engine?:DedicatedEngine; art?:number|null; repair?:string; recovery?:string
}
export type Candidate={autoplay?:Pick<import('../freePlayer').FreePlay,'verdict'>;replayedBase?:boolean;provisional?:boolean;responseProbe?:ResponseProbe;needsChallengeRepair?:boolean;balance?:import('../../src/director/balance').BalanceReport;witnesses?:Witness[];config:GameConfig;art?:number|null;playtest:PlaytestReport;memory:DesignMemory;repaired:boolean}
export type TaskOutput = {pendingMechanics?:import('../director/design').PendingMechanics;design?:GameDesign;candidate?:Candidate;visual?:VisualReview;error?:string;rebuild?:boolean;outputLimit?:boolean;diagnostic?:string;diagnosis?:BuildDiagnosis;checkDetail?:string}
