import {isDedicated,nativePlan,type DedicatedEngine} from './engines'
import {isMechanics,proofControls,type Mechanic} from './mechanics'
export {proofControls}

/** Shared wire format. Only the owner can read the director's design and memory. */
export const MAX_BUILD_STEPS = 8
export const MAX_CLOUD_BRIEF = 6000
export const proofEffects = ['change','score','stage','won','lost','survive','manual'] as const
export const MAX_PROOF_STAGES = 256
export const MAX_PROOF_SCORE = 999999999
/** A requirement chosen before implementation. No speculative field names, frame counts or code. */
export type Proof = {label:string;minimum?:number;control:typeof proofControls[number];effect:typeof proofEffects[number]}
export type Witness = {step:number;proof:number;actions:string}
export const directorRoles = ['director','design','level','gameplay','ai','art','audio','qa','performance'] as const
export type DirectorRole = typeof directorRoles[number]
export const stageChecks = ['play','controls','win'] as const
export type StageCheck = typeof stageChecks[number]
export type DesignStep = {
  title: string
  prompt: string
  acceptance: string
  /** Machine gate, distinct from the human acceptance brief. */
  check?: StageCheck
  proofs?: Proof[]
  roles: DirectorRole[]
}
export type Architecture={
  actors:string; layout:string; progression:string; economy:string
  systems:{name:string;input:string;output:string}[]
  conflicts:{problem:string;resolution:string}[]
}
/** Tested foundations that a design can use. The result is still an editable Creative program. */
export const testedBases=['waveAction','puzzleBoard','buildDefend','raceTrack','platformWorld','aimShot','storyWorld'] as const
export type TestedBase=typeof testedBases[number]
export type Assembly='lanePursuit'|TestedBase
/** Foundations that only draw in 2D. */
export const flatOnly:readonly Assembly[]=['lanePursuit','puzzleBoard']
export type GameDesign = {
  /** Optional result of an automatic first-build route. Fixed engines live on the job. */
  engine?:DedicatedEngine
  /** What the request needs and the ready engine cannot do. Set only when a complex order is written from scratch instead. */
  engineGaps?:string[]
  /** An optional authoring strategy. The result is still an editable Creative program. */
  assembly?:Assembly
  /** Automatic Creative plans only. Existing designs retain their original checks. */
  mechanics?:Mechanic[]
  architecture?:Architecture
  title: string
  format: '2d' | '3d'
  concept: string
  controls: string
  goal: string
  art: string
  audio: string
  constraints: string[]
  roles: {role:DirectorRole;brief:string}[]
  steps: DesignStep[]
}
/** Render data only. This is a reference for future edits, never proof of visibility. */
export type VisualMemory = {
  palette: string[]
  subjects: string[]
  scenery: string[]
  camera?: number[]
}
export type DesignMemory = {
  visual?: VisualMemory
  /** Approved design intent. Older checkpoints contain only the recap fields. */
  architecture?: Architecture
  title: string
  format: '2d' | '3d'
  objective: string
  decisions: string[]
  mechanics: string[]
  verified: string[]
}

function object(value:unknown,fields:string[]):value is Record<string,unknown>{
  return !!value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).every(key=>fields.includes(key))
}
function line(value:unknown,max:number){
  return typeof value==='string' && !!value.trim() && value.length<=max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)
}
function list(value:unknown,max:number,chars:number){
  return Array.isArray(value)&&value.length<=max&&value.every(item=>line(item,chars))
}
function assignment(value:unknown):value is GameDesign['roles'][number]{
  return object(value,['role','brief']) && directorRoles.some(role=>value.role===role) && line(value.brief,300)
}
function dimension(value:unknown){
  return value==='2d'||value==='3d'
}
function validProof(value:unknown):value is Proof{
  return object(value,['label','control','effect','minimum']) && line(value.label,120) &&
    (value.minimum===undefined||Number.isSafeInteger(value.minimum)&&Number(value.minimum)>=0&&
      Number(value.minimum)<=(value.effect==='stage'?MAX_PROOF_STAGES:MAX_PROOF_SCORE)) &&
    proofControls.some(key=>key===value.control) && proofEffects.some(effect=>effect===value.effect)
}
export function isArchitecture(value:unknown):value is Architecture{
  return object(value,['actors','layout','progression','economy','systems','conflicts'])&&
    ['actors','layout','progression','economy'].every(k=>line(value[k],220))&&
    Array.isArray(value.systems)&&value.systems.length>=1&&value.systems.length<=8&&
    value.systems.every(item=>object(item,['name','input','output'])&&line(item.name,70)&&line(item.input,140)&&line(item.output,140))&&
    Array.isArray(value.conflicts)&&value.conflicts.length<=3&&
    value.conflicts.every(item=>object(item,['problem','resolution'])&&line(item.problem,160)&&line(item.resolution,160))
}
export function isGameDesign(value:unknown):value is GameDesign{
  if(!object(value,['title','format','concept','controls','goal','art','audio','constraints','roles','steps','architecture','assembly','engine','engineGaps','mechanics']) ||
    (value.engineGaps!==undefined&&(value.engine!==undefined||!list(value.engineGaps,4,120)))||
    (value.mechanics!==undefined&&(value.engine!==undefined||value.assembly!==undefined||!isMechanics(value.mechanics)))||
    (value.assembly!==undefined&&(!['lanePursuit',...testedBases].some(name=>name===value.assembly)||flatOnly.some(name=>name===value.assembly)&&value.format!=='2d'||!Array.isArray(value.steps)||value.steps.length>(value.assembly==='lanePursuit'?1:2)))||
    (value.architecture!==undefined&&!isArchitecture(value.architecture))||
    !line(value.title,60)||!dimension(value.format)||!line(value.concept,420)||
    !line(value.controls,340)||!line(value.goal,340)||!line(value.art,340)||!line(value.audio,340)||
    !list(value.constraints,12,240)||!Array.isArray(value.roles)||!value.roles.length||
    value.roles.length>directorRoles.length||!value.roles.every(assignment)||
    !Array.isArray(value.steps)||!value.steps.length||value.steps.length>MAX_BUILD_STEPS)return false
  const roles=new Set(value.roles.map(item=>item.role))
  return roles.size===value.roles.length && value.steps.every(step=>
    object(step,['title','prompt','acceptance','roles','check','proofs'])&&
    (step.proofs===undefined||Array.isArray(step.proofs)&&step.proofs.length<=3&&step.proofs.every(validProof))&&
    line(step.title,90)&&line(step.prompt,900)&&line(step.acceptance,300)&&
    (step.check===undefined||stageChecks.some(check=>step.check===check))&&
    Array.isArray(step.roles)&&step.roles.length>0&&step.roles.length<=roles.size&&
    new Set(step.roles).size===step.roles.length&&step.roles.every(role=>roles.has(role)))&&
    (value.engine===undefined||isDedicated(value.engine)&&value.assembly===undefined&&nativePlan(value.engine,value as GameDesign))
}
function validVisual(value:unknown):value is VisualMemory{
  return object(value,['palette','subjects','scenery','camera'])&&
    list(value.palette,8,80)&&list(value.subjects,12,120)&&list(value.scenery,8,120)&&
    (value.camera===undefined||Array.isArray(value.camera)&&[6,7].includes(value.camera.length)&&
      value.camera.every(n=>Number.isFinite(n)&&Math.abs(n)<=1000000))
}
export function isDesignMemory(value:unknown):value is DesignMemory{
  return object(value,['title','format','objective','decisions','mechanics','verified','architecture','visual'])&&
    (value.visual===undefined||validVisual(value.visual))&&
    (value.architecture===undefined||(isArchitecture(value.architecture)&&!value.architecture.conflicts.length))&&
    line(value.title,60)&&dimension(value.format)&&line(value.objective,340)&&
    list(value.decisions,16,360)&&list(value.mechanics,24,120)&&list(value.verified,12,240)
}
