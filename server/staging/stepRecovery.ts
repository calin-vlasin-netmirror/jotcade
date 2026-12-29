import {MAX_BUILD_STEPS, type DesignStep, type GameDesign} from '../../src/director/types'
import type {BuildRecord} from '../../src/director/jobs'
import {coinMicros,gameCeiling} from '../../src/coins'
import {nextTier} from '../../src/modelTiers'
import {reviewOpinion} from '../creativeSignals'

// Only the Durable Object sees this state. Never copy diagnostics into a design,
// revision, history, public error, or a new owner's remix.
export type RecoveryState={
  diagnostic?:string
  failures?:string[]
  /** Settled cost of the original step and automatic spend at its last checkpoint. */
  recoveryCost?:{basis:number;start:number}
  intermediateVersion?:number
  /** A subtask is not a replacement for its parent. */
  fragment?:DesignStep
}
type State=BuildRecord & RecoveryState & {
  spare?:unknown
  editing?:boolean
  pendingMechanics?:string; draft?:unknown; retryFeedback?:string; runtimeRepair?:boolean; resampled?:boolean; fault?:string; inferredPlan?:boolean
}
type Progress=NonNullable<BuildRecord['progress']>

function firstPart(job:State):DesignStep|undefined {
  const design=job.design
  const step=design?.steps[job.index]
  if(!step||!design||job.engine||job.pendingMechanics||job.playableVersion||job.intermediateVersion||
    design.assembly||job.index+1>=MAX_BUILD_STEPS)return
  // Split on an independently testable behavior, never on individual frames,
  // timer values, controls vs drawing, or a hazard vs its consequence.
  const proofs=step.proofs??[]
  const playable=proofs.filter(p=>p.effect!=='manual')
  const first=playable.find(p=>p.effect==='change')??playable.find(p=>p.effect==='score')??
    playable.find(p=>p.effect==='survive')
  if(!first||playable.length<2&&step.check!=='win')return
  const acceptance=first.label
  const label=first.control==='any'?'player action':first.control
  return {
    title:acceptance.slice(0,90),roles:step.roles,check:'controls',proofs:[first],acceptance,
    prompt:'Intermediate playable change. Implement only this behavior with its controls, visible result and feedback: '+acceptance+
      '. Prove '+first.effect+(first.minimum?' (at least '+first.minimum+')':'')+' using '+label+
      ' from spawn. Keep existing gameplay intact. For a hazard, implement its collision and consequence together. Defer the rest to integration.',
  }
}

export function workingDesign(job:State) {
  const {design,fragment,index}=job
  if(!design)return
  if(!fragment&&!job.milestones.some(m=>m.unverified))return design
  // No check could prove a step that the creator kept as it is. Asking for the
  // same proof again would also stop every later step.
  const steps=design.steps.map((step,i)=>i<index&&job.milestones[i]?.unverified?
    {...step,check:'play' as const,proofs:[{control:'any' as const,effect:'manual' as const,label:step.title}]}:step)
  if(!fragment)return {...design,steps}
  // Displace the original for exactly one transaction at a time. All previous
  // proof indices stay fixed. The next build receives the original, verbatim.
  return {...design,steps:[...steps.slice(0,index),fragment,...steps.slice(index)].slice(0,MAX_BUILD_STEPS)}
}

/** The second step of a large game on a tested base: one file with the systems that only this game has. */
export const ownSystemsStep=({design,index,rich}:Pick<BuildRecord,'design'|'index'|'rich'>)=>
  !!rich&&index===1&&!!design?.assembly&&design.assembly!=='lanePursuit'&&design.steps.length===2

const labels={
  targeted:'Fixing the failed check',
  split:'Testing a smaller change',
  alternative:'Trying a different implementation',
}
// Only compare settled extra work with the actual cost of this step. Once it
// has cost more than two full attempts, leave further retries to the creator.
// A verified fragment earns a fresh window to integrate the parent step.
// The extra work on a whole game also never passes the full price of a game of
// that size. Accounts without coins have no other limit, so look ahead: assume
// that the next attempt costs as much as the first one did.
export function expensiveRecovery(job:State&{models?:string[]}):string|undefined{
  const spent=job.automaticCostMicros??0,limit=job.tier&&gameCeiling(job.tier)*coinMicros
  if(limit&&spent>0&&spent+(job.recoveryCost?.basis??0)>limit)
    return 'Another automatic repair could pass the limit of $'+(limit/1_000_000).toFixed(2)+' for extra work on this game. Review the draft before retrying.'
  if(costlyStep(job))return 'Automatic repairs cost more than twice the initial build for this step. Review the results before retrying.'
}
function costlyStep(job:State&{models?:string[]}){
  const cost=job.recoveryCost
  // A step by the smallest model costs less than one review. Measured against
  // that, a single retry on a larger model would already look too expensive.
  const basis=cost&&(job.models?.length?Math.max(cost.basis,smallestStep):cost.basis)
  return !!basis&&(job.automaticCostMicros??0)-cost.start>2*basis
}
const smallestStep=60_000

function failureKey(message:string){
  // Timing and source positions change between builds. Proof IDs and target
  // values distinguish different requirements even in otherwise identical text.
  return message.toLowerCase().replace(/\s+/g,' ').trim()
    .replace(/\b(tick|line|column) \d+/g,'$1 #').slice(0,220)
}
// A different failing patch or a different quoted line does not make a
// repeated no-op progress. This reason is produced by our validation gate.
export function noPlayableChange(reason:string){
  return /^(?:Step \d+\. )?No playable change was found\./i.test(reason)
}

// Rebuilding after a failed repair clears its prompt. Remember the original
// browser finding until a checkpoint passes, even across that rebuild.
export function repeatedReview(job:State,runtime:boolean,feedback:string){
  const key=(runtime?'runtime-review:':'art-review:')+failureKey(feedback)
  const failures=job.failures??[]
  if(failures.includes(key))return true
  job.failures=[...failures,key]
  return false
}

export function scheduleRecovery(job:State,reason:string,diagnostic?:string,outputLimit=false){
  const step=job.design?.steps[job.index]
  if(!step||job.mode!=='autonomous'||job.pauseRequested||job.unknown)return false
  const attempt=(job.recovery?.attempt??0)+1
  const noChange=!!job.editing&&noPlayableChange(reason)
  const fragment=noChange?undefined:firstPart(job)
  // Old workers may only have a generic error. One retry is sufficient when
  // neither a more precise diagnosis nor an independent test is available.
  // When every measured test passed and only the reviewer objects, a second
  // rewrite mostly trades one objection for another. The draft is playable.
  // The systems of a base game get one more try, with a single small system.
  const own=ownSystemsStep(job)
  const limit=job.recovery?.limit??(own?1:fragment?(outputLimit?2:3):diagnostic&&!(job.playableVersion&&reviewOpinion(diagnostic))?2:1)
  if(attempt>limit||attempt>3)return false
  const failures=job.failures??[]
  const key=noChange?'no-playable-change':outputLimit?'output-limit':failureKey(diagnostic||reason)
  // On an existing project, allow a single focused correction for a no-op.
  // Never split it into invented work, or reroll the same failed edit.
  if(noChange&&attempt>1)return false
  // A second full-size request cannot fix truncation. Narrow the scope up
  // front when possible, and never pay to run the same split twice.
  // Nothing is playable yet. Spend the first recovery on an executable
  // slice before another full implementation can consume the repair budget.
  // Retain targeted recovery when an editable or verified base already exists.
  const firstDraft=job.inferredPlan&&!job.projectId&&job.index===0&&attempt===1
  const split=!!fragment&&!job.fragment&&(outputLimit||firstDraft||attempt===2)
  const changeEngine=job.design?.assembly&&!job.projectId&&job.progress?.strategy==='targeted'&&!!job.diagnostic
  if(job.progress?.strategy==='alternative'||outputLimit&&job.fragment)return false
  if(failures.includes(key)&&!split&&!changeEngine)return false
  // A step that cannot be split goes to the larger model, which has room for a longer answer.
  const larger=outputLimit&&!!job.tier&&nextTier(job.tier)!==job.tier
  const strategy:Progress['strategy']=split?'split':attempt===1&&!larger?'targeted':'alternative'
  job.failures=[...failures,key]
  job.diagnostic=diagnostic
  job.recovery={attempt,limit,reason}
  if(strategy==='split')job.fragment=fragment
  else delete job.fragment
  job.progress={strategy,label:own?'Adding one smaller system':labels[strategy],part:1,parts:strategy==='split'?2:1}
  // Rebuild from the last saved revision. A rejected response is not a new base.
  job.phase='build'
  delete job.draft
  delete job.retryFeedback
  delete job.runtimeRepair
  delete job.resampled
  delete job.review
  delete job.fault
  return true
}

export function finishFragment(job:State){
  if(job.recoveryCost)job.recoveryCost.start=job.automaticCostMicros??0
  job.intermediateVersion=job.version
  job.progress={strategy:'split',part:2,parts:2,label:'Integrating the remaining mechanics'}
  delete job.fragment
  delete job.diagnostic
  delete job.failures
  delete job.spare
}
export function clearRecovery(job:State){
  delete job.recoveryCost
  delete job.intermediateVersion
  delete job.progress
  delete job.diagnostic
  delete job.failures
  delete job.fragment
  delete job.recovery
  delete job.spare
}

export function rebuildNote(job:State & {guidance?:string}){
  if(!job.recovery&&!job.guidance)return
  const step=job.fragment??job.design?.steps[job.index]
  const strategy=job.progress?.strategy
  const direction=job.failures?.at(-1)==='no-playable-change'?
    'Trace the requested input through the saved code. Patch only its missing effect. Preserve all unrelated files and rules. Never introduce a cosmetic difference to pass the change check.':
    strategy==='split'?(job.fragment?
    'Build only the current smaller playable part. The original step remains scheduled. Keep prior checks.':
    'Integrate the remaining requirements with the verified smaller change. Preserve its controls and test the full original step.'):
    strategy==='alternative'?
      'Do not repeat the failed patch. Replace the failing subsystem with a simpler independent implementation. Use one authoritative state shared by visuals and collision checks. Trace a fresh route. Keep all requirements.':
      'Patch only the faulty behavior and its immediate dependencies. Trace the failing control from spawn. Keep working files, goals and tests.'
  return [
    direction,
    job.failures?.at(-1)==='output-limit'?
      'The last response was truncated. Use compact data and loops. Reuse existing files and assets. Omit unchanged bodies and comments. Fit every required rule and proof in one complete response.':'',
    job.diagnostic?'Measured failure: '+job.diagnostic:'',
    job.recovery&&!job.fragment&&!job.diagnostic&&job.progress?.part!==2?'Previous attempt failed validation: '+job.recovery.reason:'',
    job.guidance?'Creator guidance: '+job.guidance:'',
    step&&!job.inferredPlan?'Required result: '+step.acceptance:'',
  ].filter(Boolean).join('\n').slice(0,1400)
}
