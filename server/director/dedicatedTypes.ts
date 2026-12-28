import type { GameConfig } from '../../src/catalog'
import type { GameDesign, DesignMemory } from '../../src/director/types'
import type { PlaytestReport } from '../../src/creative/playtest'

export type DedicatedInput = {
  priorRequests?:string[]
  prompt:string; design:GameDesign; index:number; base?:GameConfig; art?:number|null
  memory?:DesignMemory; repair?:string; recovery?:string; directorBrief?:string; inferredPlan?:boolean
}
export type DedicatedResult = {balance?:import('../../src/director/balance').BalanceReport;config:GameConfig;art?:number|null;playtest:PlaytestReport;mechanics:string[]}
