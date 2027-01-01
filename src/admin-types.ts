import type { GameIssueReport, ReviewEntry } from './reviewTypes'

/** `lost`: the part of the cost, in micros, behind an extra answer that never arrived. The creator does not pay for it. */
export type TokenUsage = { inputTokens:number; cachedTokens:number; outputTokens:number; lost?:number }
/** Tokens billed by one model. Input includes cached and newly cached tokens. */
export type ModelUsage = TokenUsage & { model:string; cacheWriteTokens:number }
/** `imageTokens`: the part of the input that is pictures. */
export type StudioUsage = TokenUsage & { webSearchCalls?:number; imageTokens?:number; models?:ModelUsage[] }
export type Policy = { paused:boolean; dailyMicros:number; monthlyMicros:number; defaultAllowance:number }
export type UsagePeriod = TokenUsage & {
  attempts:number; successes:number; failures:number; costMicros:number; heldMicros:number
}
export type CoinReport = {
  /** Coins that creators can still spend. */
  free:number; paid:number
  /** This month: coins used and the real AI cost behind them, failed and free work included. */
  used:number; usedPaid:number; costMicros:number
  models:{model:string; requests:number; coins:number; costMicros:number}[]
}
export type UsageSummary = {
  today:UsagePeriod; month:UsagePeriod; pending:number
  /** Only requests paid with coins. This is what the shared budget limits. */
  wallets?:{today:UsagePeriod; month:UsagePeriod}
  coins?:CoinReport
  recent: {id:string; username:string; operation:'Edit'|'Create'|'Create 2D'|'Edit 2D'|'Discuss'|'Web research'|'NPC chat'|'Creative build'|'Creative recovery'|'Creative chat'|'AI art'|'Hero painting'|'Hero texts'|'3D model'|'Environment'; time:number; status:string; costMicros:number; heldMicros:number}[]
  review: {id:string; username:string; time:number; heldMicros:number}[]
}
export type AdminUser = {username:string; creator:boolean; owner:boolean; suspended:boolean; allowance:number|null; used:number; games:number}
export type AdminGame = {id:string; title:string; creator:string; path:string; visibility:'public'|'unlisted'; blocked:boolean; plays:number; version:number}
export type AdminReview = ReviewEntry & { gameId:string; title:string; hidden:boolean; reports:number; reasons:string[] }
export type TradeHold = {id:string;owner:string;title:string;held:number;release:number;removed:boolean}
export type ReviewDecision = 'hide' | 'restore' | 'dismiss'
export type Entry = {time:number; actor:string; action:string; target:string; reason:string; before:string; after:string}
export type AdminData = {
  alerts?:{email:string|null;incidents:{place:string;error:string;hits:number;last:number}[]}
  releases?:{active:boolean;approval:'all'|'flagged';waiting:import('./releaseReview').ReviewRequest[]}
  invites?:{id:string;note:string;created:number;expires:number;username:string|null;used:number|null}[]
  /** Shown once, right after it was created. */
  inviteCode?:string
  contestFlags?:{id:string;slug:string;owner:string;name:string;reports:number;created:number;reason:string}[]
  commentFlags?:{id:string;author:string;body:string;created:number;release:number;reports:number}[]
  signals?:{cost:number;published:number;stale:number;requests:number;failures:number;safety:number;patterns:number}
  backup?:{at:number;exact:boolean;rows:number;bytes:number;images:number;waiting:number;failed?:{at:number;problem:string}
    drill?:{at:number;ok:boolean;rows:number;games:number;images:number;ms:number;problem?:string}}|null
  health?:{at:number;assets:boolean;service:boolean;checkpoint:boolean;latencyMs:number}|null
  username:string; policy:Policy; usage:UsageSummary; users:AdminUser[]; games:AdminGame[]; audit:Entry[]
  reviews:AdminReview[]; issues:GameIssueReport[]
  tradeHolds:TradeHold[]
  provider:{enabled:boolean;remaining:number;available:boolean;unlimited?:boolean;publicAccess?:boolean;claude?:boolean;painter?:boolean}; updated:number
}
export type AdminAction = {reason:string} & (
  {action:'invite'; note:string} |
  {action:'cancelInvite'; id:string} |
  {action:'alertAddress'; email:string} |
  {action:'approval'; approval:'all'|'flagged'} |
  {action:'releaseDecision'; id:string; version:number; approve:boolean} |
  {action:'commentDecision'; id:string; hide:boolean} |
  {action:'contestDecision'; id:string; hide:boolean} |
  {action:'pause'; paused:boolean} |
  {action:'budget'; dailyMicros:number; monthlyMicros:number; defaultAllowance:number} |
  {action:'suspend'; username:string; suspended:boolean} |
  {action:'allowance'; username:string; allowance:number|null} |
  {action:'block'; id:string; blocked:boolean} |
  {action:'moderateReview'; id:string; revision:number; decision:ReviewDecision} |
  {action:'resolveIssue'; id:string} |
  {action:'issueDecision'; id:string; decision:'block'|'pauseSales'} |
  {action:'resumeSales'; id:string} |
  {action:'reconcile'; id:string; actualMicros:number}
)
