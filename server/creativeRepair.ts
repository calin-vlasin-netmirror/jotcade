import {interactionFailure} from './interactionFailure'
import {repairAdvice} from './creativeBindings'
import {reviewTag} from './creativeSignals'
import type {PreviewError} from './openai'

type Patch=Record<string,unknown>
const record=(v:unknown):v is Patch=>!!v&&typeof v==='object'&&!Array.isArray(v)

// Never serialize provider output, candidate files or arbitrary identifiers to
// a job, error response or log. Only generated categories, bounded coordinates,
// engine signatures and validated control playback are allowed to cross calls.
// The one exception is the cleaned name of a requirement that the review did not
// find. Without it a rebuild is paid to fix something that nobody has told it.
const diagnostics=new WeakMap<Error,string>()
const requirements=new WeakMap<Error,string[]>()
export const missingItems=(error:unknown)=>error instanceof Error?requirements.get(error)??[]:[]
export function rememberReview(error:PreviewError,topic:string,items:string[]){
  requirements.set(error,items)
  if(items.length)diagnostics.set(error,(reviewTag+topic.replace(/ /g,'-')+'] An independent review did not find: '+items.slice(0,3).join('; ')+
    '. Make exactly this work in play and visible on screen. Keep all proven effects.').slice(0,480))
  return error
}
export function repairDiagnostic(error:unknown){
  return error instanceof Error?diagnostics.get(error):undefined
}
const ownTag='[own] '
/** Studio wrote this sentence about the open file of a tested base. It names only what is in that file, so the next attempt may read it. */
export function rememberOwn(error:PreviewError){
  diagnostics.set(error,(ownTag+error.message.replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim()).slice(0,480))
  return error
}
export const ownFailure=(error:unknown)=>{
  const text=repairDiagnostic(error)
  return text?.startsWith(ownTag)?text.slice(ownTag.length):undefined
}
export function rememberFailure(error:PreviewError,source:PreviewError,format:unknown){
  diagnostics.set(error,repairDiagnostic(source)??(source.issue==='no_change'?
    '[unchanged] The proposed edit only repeated the existing program. Change the required playable behavior.':
    diagnose(source.message,format)))
  return error
}
export function rememberRuntime(error:PreviewError,finding:string,format:unknown){
  const frame=/^(start|mixed|interact|idle|tap|up|advance \+ fire) (frame|update) at tick (\d{1,5}): /.exec(finding)
  const tick=/Simulation or drawing error near tick (\d{1,5})\./.exec(finding)?.[1]
  if(frame){
    const advice=diagnose(finding.slice(frame[0].length),format)
    diagnostics.set(error,('[runtime] '+frame[1]+' '+frame[2]+' at tick '+frame[3]+'. '+advice).slice(0,480))
  }else if(tick)diagnostics.set(error,'[runtime] Simulation or drawing failed near tick '+tick+'. Trace updates and draw calls at that moment.')
  return error
}

const compositionErrors=[
  [/^Check syntax of the hold/, 'hold', 'Use continuous input for multi-tick holds. Keep edge-triggered rules at one tick.'],
  [/^Check syntax of the trigger/, 'trigger', 'Use one condition expression, one supported trigger and a nonempty list of valid statements.'],
  [/^(?:Check syntax inside|Supply the complete nonempty body)/, 'system-syntax', 'Repair the system body. Balance braces, close parentheses and omit the wrapper function.'],
  [/^(?:Missing dependency|Check dependency list)/, 'dependency', 'Use an existing producer ID once for each dependency. Run producers before consumers.'],
  [/^Break the same-tick/, 'cycle', 'Break the dependency cycle by reading prior-tick state for feedback.'],
  [/^(?:Duplicate|Use a distinct|Use systems instead)/, 'identity', 'Keep existing system IDs and provide unique lowercase IDs for new modules.'],
  [/^Inconsistent/, 'test', 'Mutually exclusive outcomes used identical inputs. Use distinct winning and losing routes from spawn. Preserve both targets and all creator checks.'],
  [/^(?:Invalid inputs|Engine stage|Use 1-4|Add a short)/, 'test', 'Recompute each generated route independently at 30 Hz, at most 16 commands and 600 ticks. Stage starts at 1. Use only reachable outcomes. Keep creator assertions.'],
  [/^(?:Do not repeat|Use dependencies)/, 'dispatch', 'Remove generated dispatch and step calls. Specify execution order with dependencies.'],
] as const
export function diagnose(reason:string,format:unknown){
  const problem=reason.split('\n',1)[0]
  const replay=interactionFailure(problem,'Replay from spawn. Correct the responsible rule, keep the original target.')
  if(replay)return ('[interaction] '+replay.error).slice(0,480)
  if(problem.startsWith('Composition: ')){
    const message=problem.slice(13)
    const kind=compositionErrors.find(([pattern])=>pattern.test(message))
    return kind?'['+kind[1]+'] '+kind[2]:'[composition] Supply valid systems, dependencies, triggers and replay checks. Preserve the existing graph.'
  }
  if(problem.startsWith('Playtest requirement mismatch. Visual response'))
    return '[response] Bind visible playfield geometry to actual live state. Compare with idle play at the same ticks. Labels and scores do not count.'
  const mechanic=/^Playtest requirement mismatch\. Mechanic ([1-9]|1[0-2]) · (lost|won|blocked|cycle|increase|decrease|change) · /.exec(problem)
  if(mechanic)return '[mechanic '+mechanic[1]+' '+mechanic[2]+'] Replay the requested trigger and its nearest counterexample. '+
    (mechanic[2]==='lost'?'Make this specific defeat reachable, including on the last action. Verify the legal path survives.':
      'Use the actual game state before and after the trigger. Preserve every other rule.')
  if(problem.startsWith('Playtest requirement mismatch. Victory check.'))
    return '[victory] Trace a complete solution from spawn. Fix unreachable targets and shortcuts. Idle play must fail to win. Supply a winning replay and preserve all requirements.'
  const proof=/^Playtest requirement mismatch\. Requirement (\d{1,2})\.(\d{1,2})\b/.exec(problem)
  if(proof)return '[requirement '+proof[1]+'.'+proof[2]+'] Compare play from spawn with and without the required control. Verify both routes before submitting.'
  const topic=/^Playtest prompt mismatch\. (sound|feedback|geometry|trigger|points|appearance|input|ending|partition)$/.exec(problem)
  if(topic)return '[brief-'+topic[1]+'] Restore the missing requirement in gameplay and its visible feedback. Keep all proven effects.'
  const source=/^(init\.js|update\.js|draw\.js|Modules): /.exec(problem)?.[1]
  const position=source?/\((\d{1,5}):(\d{1,5})\)$/.exec(problem):undefined
  const where=source?'['+source+(position?' line '+position[1]+' column '+position[2]:'')+'] ':''
  const advice=repairAdvice(problem,format)
  if(advice)return ((where||'[validation] ')+advice).slice(0,480)
  if(source)return where+'Check syntax, names and helper scope in this file. Validate initialization and the first frame before editing other logic.'
  if(problem.startsWith('Playtest runtime failure'))return '[runtime] Trace the first failing frame, initial values and draw calls on every branch.'
  if(problem.startsWith('Playtest behavior mismatch'))return '[behavior] Trace movement, deadlines and triggers tick by tick. Keep all explicit routes.'
  if(problem.startsWith('Playtest requirement mismatch'))return '[milestone] Prove the approved outcome with real inputs and preserve prior routes.'
  if(problem.startsWith('Check title'))return '[metadata] Keep title within 60 characters, objective 180 and notes 2000. Use plain text.'
  if(/^(?:Project|Program) exceeds /.test(problem))return '[size] Reuse existing systems. Use compact data and loops instead of repeated code.'
  if(/^Game ends (?:at spawn|before)/.test(problem))return '[spawn] Allow a safe opening. Move hazards and completion triggers away from spawn.'
  if(/^The player starts inside/.test(problem))return '[layout] Leave the starting floor cell clear of solids and reserve enough clearance.'
  if(/^(?:Supply (?:the complete |up to |init|draw|update)|Each module|Provide init|Use unique script)/.test(problem))
    return '[files] Provide all required core files and unique lowercase modules. Only replace the files involved in this change.'
  return '[rules] Reassemble a compact valid program. Verify each dependency, initialize every field and validate the opening frame.'
}

// A correction is against the rejected candidate only inside this metered
// operation. Save, replay and review always use the fully reassembled patch
// against the original checkpoint. Ignore unrelated regenerated files.
export type Focus={
  scope:string
  target:{part:'file'|'rules'|'view'|'metadata';fields:string[];system?:string}
  merge:(fix:Patch)=>Patch|undefined
}
export function isolateRepair(candidate:Patch,reason:string,components=false):Focus|undefined{
  if(candidate.result!=='project'||!['2d','3d'].includes(String(candidate.format)))return
  const composition=candidate.composition
  const id=/^Composition: (?:Check syntax (?:inside|of the (?:trigger condition and effects|trigger rule|hold) for)|Supply the complete nonempty body for) ([a-z][a-z0-9_]{0,23})\b/.exec(reason)?.[1]
  if(id&&record(composition)&&Array.isArray(composition.systems)){
    const systems:unknown[]=composition.systems
    const target=(v:unknown):v is Patch=>record(v)&&v.id===id
    if(systems.filter(target).length!==1)return
    return {
      target:{part:'rules',fields:[],system:id},
      scope:'Repair only the update of system '+id+' from rejectedPatch. Keep its id and dependencies. Return [] for unrelated files.',
      merge:(fix:Patch)=>{
        if(fix.result!=='project'||fix.format!==candidate.format)return
        const changes=record(fix.composition)?fix.composition.systems:undefined
        if(!Array.isArray(changes))return
        const matches=changes.filter(target)
        if(matches.length!==1)return
        const update=matches[0].update
        return {...candidate,composition:{...composition,systems:systems.map(s=>target(s)?{...s,update}:s)}}
      },
    }
  }
  const filename=/^(init|draw|update)\.js: (?:Unexpected token|Unterminated|Invalid number|Identifier .* has already been declared)/.exec(reason)?.[1]
  const file=filename??(/^(?:An opaque rectangle|Draw a visible|Draw one backdrop)/.test(reason)?'draw':undefined)
  if(!file&&components){
    const part=/^Playtest prompt mismatch\. (?:appearance|equipment motion)$|^draw\.js: |^Supply the complete draw file/.test(reason)?'view':
      /^Check title/.test(reason)?'metadata':
      /^(?:Playtest (?:behavior|requirement) mismatch\.|Playtest prompt mismatch\. (?:trigger|points|input|ending|sound)$|Composition: |(?:init|update)\.js: |Game ends )/.test(reason)?'rules':undefined
    if(!part)return
    const fields=part==='view'?['draw']:part==='metadata'?['title','objective','memory']:
      ['init','composition','update','modules']
    if(fields.some(f=>!Object.hasOwn(candidate,f)))return
    return {
      target:{part,fields},
      scope:part==='view'?'Repair rendering only. Keep gameplay, state and tests locked.':
        part==='metadata'?'Correct only title, objective and memory. Keep the approved name and actual controls.':
        'Correct the responsible gameplay rules. Preserve all working systems, test targets and the state interface used by draw. Do not regenerate visual files.',
      merge:fix=>{
        if(fix.result!=='project'||fix.format!==candidate.format||fields.some(f=>!Object.hasOwn(fix,f)))return
        return {...candidate,...Object.fromEntries(fields.map(f=>[f,fix[f]]))}
      },
    }
  }
  if(!file||!Array.isArray(candidate[file])||!candidate[file].length)return
  return {
    target:{part:'file',fields:[file]},
    scope:'Return the complete corrected '+file+' from rejectedPatch. Keep the other files unchanged and return [] for them.',
    merge:(fix:Patch)=>{
      if(fix.result!=='project'||fix.format!==candidate.format||!Array.isArray(fix[file])||!fix[file].length)return
      return {...candidate,[file]:fix[file]}
    },
  }
}
