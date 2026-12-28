import type {TokenUsage} from '../../src/admin-types'
import {dedicatedEngine,nativePlan,type DedicatedEngine} from '../../src/director/engines'
import {isDesignMemory} from '../../src/director/types'
import type {Candidate} from '../staging/cloudTasks'
import {PreviewError} from '../openai'
import {buildArenaStep} from './arenaBuild'
import {buildFpsStep} from './fpsBuild'
import {buildRunnerStep} from './runnerBuild'
import {dedicatedVisualMemory} from './visualMemory'
import type {DedicatedInput} from './dedicatedTypes'

const steps={arena:buildArenaStep,fps:buildFpsStep,runner:buildRunnerStep}
const clean=(s:string,limit:number)=>s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ').trim().slice(0,limit)

export async function buildDedicated(engine:DedicatedEngine,input:DedicatedInput,key:string,send:typeof fetch,
  onUsage:(usage:TokenUsage)=>void):Promise<Candidate>{
  const {base,memory,design,index}=input
  const step=design.steps[index]
  if(!step||!nativePlan(engine,design)||design.architecture?.conflicts.length||
    (base?dedicatedEngine(base)!==engine:index>0||!!input.repair)||
    memory&&(!isDesignMemory(memory)||memory.format!==design.format))
    throw new PreviewError(400,'Reopen this project and review its engine and plan.')
  // The native patch generators consume the current step directly, including
  // its settings for local target verification and balancing. For unattended
  // single steps use the original brief throughout, leaving the plan intact.
  const inferred=input.inferredPlan&&design.steps.length===1
  const task=inferred?{...input,design:{
    ...design,concept:design.title,art:'Follow the creator brief.',
    constraints:design.constraints.filter(text=>input.prompt.includes(text)),
    steps:[{...step,title:design.title,prompt:input.prompt,acceptance:'Verify the requested settings in the native simulation.'}],
  }}:input
  const {config,playtest,mechanics,art,balance}=await steps[engine](task,key,send,onUsage)
  if(dedicatedEngine(config)!==engine||!playtest.runs||!playtest.ticks||step.check==='win'&&!playtest.won)
    throw new PreviewError(422,'The required native game simulation did not pass.','playtest')
  const verified=playtest.checks.filter(c=>c.status==='matched').map(c=>clean(c.evidence,240)).filter(Boolean)
  return {config,art,balance,playtest,repaired:!!input.repair||playtest.repaired,
    memory:{format:design.format,title:design.title,objective:design.goal,architecture:inferred?memory?.architecture:design.architecture,
      visual:dedicatedVisualMemory(config,art),
      decisions:[...(inferred?task.design.constraints:[clean(step.title+' · '+step.prompt,360)]),...memory?.decisions??[]].slice(0,16),
      mechanics:mechanics.map(m=>clean(m,120)).filter(Boolean).slice(0,24),
      // Only observations from this exact build can appear under Verified.
      verified:verified.slice(0,12)}}
}
