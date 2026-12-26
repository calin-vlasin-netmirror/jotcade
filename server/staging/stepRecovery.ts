import {MAX_BUILD_STEPS, type DesignStep, type GameDesign} from '../../src/director/types'
import type {BuildRecord} from '../../src/director/jobs'

// Only the Durable Object sees this state. Never copy diagnostics into a design,
// revision, history, public error, or a new owner's remix.
export type RecoveryState={
  diagnostic?:string
  failures?:string[]
  intermediateVersion?:number
  /** A subtask is not a replacement for its parent. */
  fragment?:DesignStep
}
type State=BuildRecord & RecoveryState & {
  draft?:unknown; retryFeedback?:string; runtimeRepair?:boolean; resampled?:boolean; fault?:string
}
type Progress=NonNullable<BuildRecord['progress']>

function firstPart(job:State):DesignStep|undefined {
  const design=job.design
  const step=design?.steps[job.index]
  if(!step||!design||job.engine||job.playableVersion||job.intermediateVersion||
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
  if(!design||!fragment)return design
  // Displace the original for exactly one transaction at a time. All previous
  // proof indices stay fixed. The next build receives the original, verbatim.
  return {...design,steps:[...design.steps.slice(0,index),fragment,...design.steps.slice(index)].slice(0,MAX_BUILD_STEPS)}
}

const labels={
  targeted:'Fixing the failed check',
  split:'Testing a smaller change',
  alternative:'Trying a different implementation',
}
export function scheduleRecovery(job:State,reason:string,diagnostic?:string){
  const step=job.design?.steps[job.index]
  if(!step||job.mode!=='autonomous'||job.pauseRequested||job.unknown)return false
  const attempt=(job.recovery?.attempt??0)+1
  const fragment=firstPart(job)
  // Old workers may only have a generic error. One retry is sufficient when
  // neither a more precise diagnosis nor an independent test is available.
  const limit=job.recovery?.limit??(fragment?3:diagnostic?2:1)
  if(attempt>limit||attempt>3)return false
  const failures=job.failures??[]
  const key=(diagnostic||reason).toLowerCase().replace(/\d+/g,'#').replace(/\s+/g,' ').slice(0,220)
  const repeated=failures.filter(f=>f===key).length
  if(repeated>=2||job.progress?.strategy==='alternative')return false
  const strategy:Progress['strategy']=attempt===1?'targeted':attempt===2&&fragment?'split':'alternative'
  job.failures=[...failures,key]
  job.diagnostic=diagnostic
  job.recovery={attempt,limit,reason}
  if(strategy==='split')job.fragment=fragment
  else delete job.fragment
  job.progress={strategy,label:labels[strategy],part:1,parts:strategy==='split'?2:1}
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
  job.intermediateVersion=job.version
  job.progress={strategy:'split',part:2,parts:2,label:'Integrating the remaining mechanics'}
  delete job.fragment
  delete job.diagnostic
  delete job.failures
}
export function clearRecovery(job:State){
  delete job.intermediateVersion
  delete job.progress
  delete job.diagnostic
  delete job.failures
  delete job.fragment
  delete job.recovery
}

export function rebuildNote(job:State & {guidance?:string}){
  if(!job.recovery&&!job.guidance)return
  const step=job.design?.steps[job.index]
  const strategy=job.progress?.strategy
  const direction=strategy==='split'?(job.fragment?
    'Build only the current smaller playable part. The original step remains scheduled. Keep prior checks.':
    'Integrate the remaining requirements with the verified smaller change. Preserve its controls and test the full original step.'):
    strategy==='alternative'?
      'Do not repeat the failed patch. Replace the failing subsystem with a simpler independent implementation. Use one authoritative state shared by visuals and collision checks. Trace a fresh route. Keep all requirements.':
      'Patch only the faulty behavior and its immediate dependencies. Trace the failing control from spawn. Keep working files, goals and tests.'
  return [
    direction,
    job.diagnostic?'Measured failure: '+job.diagnostic:'',
    job.recovery&&!job.fragment&&!job.diagnostic&&job.progress?.part!==2?'Previous attempt failed validation: '+job.recovery.reason:'',
    job.guidance?'Creator guidance: '+job.guidance:'',
    step?'Required result: '+step.acceptance:'',
  ].filter(Boolean).join('\n').slice(0,1400)
}
