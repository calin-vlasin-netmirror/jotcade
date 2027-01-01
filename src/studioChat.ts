import {authorChecks} from './creative/authorChecks'
import {arenaPrompt} from './arena/project'
import {suggestEngine} from './development/route'
import {isDeveloperBuild} from './development/plan'
import { worldGame } from './catalog'
import { isRunnerConfig } from './game/engine'
import { checkCourse } from './game/validator'
import { checkWorld, isWorldSpec } from './game2d/rules'
import type { Draft, Project } from './projects'
import { readCombination, type PlaytestReport } from './creative/playtest'
import { readIdeas, type StudioIdeas } from './studioIdeas'

export type Action = 'discuss' | 'plan' | 'build'
export type Message = { role:'assistant'|'user'; text:string; action:Action; version?:number } & StudioIdeas
export type Balance = { enabled:boolean; remaining:number; personalRemaining:number; unlimited?:boolean
  /** Only on accounts that pay with coins. */
  coins?:number
  /** More coins, which paintings in progress hold. What they do not use comes back by itself. */
  held?:number
  /** Whether Claude builds the games. Otherwise OpenAI does. */
  claude?:boolean
  /** Whether the AI service paints heroes. An older one does not know how. */
  painter?:boolean }
export type History = {
  messages:Message[]
  projectId?:string
  buildId?:string
  cursor?:number
  recovery?:{position:number;version?:number;expires:number;config:unknown;art?:unknown;playtest?:unknown}
  resumeThread?:string
}

export function resumeOffer(history:History,thread:string,game?:Project,now=Date.now()) {
  const {messages,recovery,resumeThread}=history
  const cursor=history.cursor??messages.length
  if(!game&&!cursor&&!messages.length&&typeof resumeThread==='string'&&resumeThread!==thread&&threadPattern.test(resumeThread))
    return {thread:resumeThread} as const
  const request=messages.at(-2),answer=messages.at(-1)
  if(recovery&&Number.isSafeInteger(recovery.expires)&&recovery.expires>now&&recovery.version===game?.version&&
    Number.isSafeInteger(cursor)&&cursor>=2&&cursor%2===0&&recovery.position===cursor&&
    request?.role==='user'&&answer?.role==='assistant'&&request.action==='build'&&answer.action==='build'&&
    answer.version===game?.version&&request.version===game?.version&&!isDeveloperBuild(request.text))
    return {position:cursor,expires:recovery.expires,version:recovery.version} as const
}

export function restoredBuild(history:History,thread:string,position:number,game?:Project,now=Date.now()) {
  const offer=resumeOffer(history,thread,game,now)
  const data=history.recovery
  if(!offer||offer.position!==position||!data)throw new Error('This preview is no longer available. Check My Games for a saved draft.')
  const request=history.messages.at(-2)!.text
  const planned=request==='Build the game we just planned.'||request==='Apply the changes we just discussed.'
  const prior=planned?history.messages.slice(0,-2).filter(m=>m.role==='user'):undefined
  const draft=proposal(data,prior?.[0]?.text||request,game)
  return {draft,intent:prior?.at(-1)?.text||request,report:readPlaytest(data.playtest)}
}

const threadPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/

export function newThread() {
  const id = new URLSearchParams(location.hash.slice(1)).get('thread')
  return id && threadPattern.test(id)
    ? id : crypto.randomUUID()
}

export function initialIdea() {
  try {
    const value = sessionStorage.getItem('jotcade.studio.idea')
    sessionStorage.removeItem('jotcade.studio.idea')
    return value?.slice(0,2400) ?? ''
  } catch { return '' }
}

// A discussion can start in Creative and finish in another engine. Match
// parseDraft's limit for the returned game, keeping the entire chat intact.
export function promptForDraft(config:Draft['config'],text:string) {
  const limit=worldGame(config)&&(config.creative||config.arena)?2400:500
  return text.slice(0,limit).replace(/[\uD800-\uDBFF]$/,'')
}

export function proposal(data:{config:unknown; art?:unknown; version?:number}, prompt:string, game?:Project):Draft {
  const { config, art, version } = data
  if (game?.version !== version) throw new Error('This draft changed. Reload Studio before continuing.')
  if (!game || worldGame(game.config)) {
    if (isWorldSpec(config) && art==null && checkWorld(config).ok) {
      const base = game && worldGame(game.config) ? game.config : undefined
      return {
        title:game && game.title!==base?.title ? game.title : config.title,
        description:game && game.description!==base?.description ? game.description : config.description,
        prompt:game?.prompt ?? promptForDraft(config,prompt), config,
      }
    }
  } else if (isRunnerConfig(config) && config.seed===game.config.seed && checkCourse(config).ok &&
    (art===null || (typeof art==='number' && Number.isInteger(art) && art>=0 && art<4))) {
    const { title, description, prompt } = game
    return { title, description, prompt, config, art:art ?? undefined }
  }
  throw new Error('This preview did not pass the game checks. Your saved draft is unchanged.')
}

export type Dimension = 'auto'|'2d'|'3d'|'creative'
export type CreativeFormat = 'auto'|'2d'|'3d'|'fps'|'arena'

// Keep the Studio recommendation and the request in sync. A long hero design
// brief should still go to the arena director, even from the 3D Game tab.
export function suggestStudioEngine(prompt:string,dimension:Dimension,preference:CreativeFormat) {
  const auto=dimension==='auto'||dimension==='creative'&&preference==='auto'
  const check=authorChecks(prompt)
  if(check.format&&preference!=='fps'&&preference!=='arena')
    return {format:check.format,reason:'Run the play checks in your prompt before saving.'} as const
  const pick=suggestEngine(prompt)
  if(auto&&pick&&'combination' in pick){
    if(pick.format==='auto'&&arenaPrompt(prompt))return {...pick,format:'3d' as const}
    return pick
  }
  if((auto||dimension==='3d')&&arenaPrompt(prompt))
    return {format:'arena',reason:'Use the 3D MOBA engine for lanes, heroes and team battles.'} as const
  if(dimension==='3d' && pick && 'racing' in pick)return {...pick,format:'3d' as const}
  if(auto)return pick
}

// This report is optional and private. Invalid metadata must not block a playable draft.
export function readPlaytest(value:unknown):PlaytestReport|undefined {
  if (!value || typeof value!=='object') return
  const {status,runs,ticks,won,repaired,repairReason,checks}=value as PlaytestReport
  if ((status!=='passed'&&status!=='partial') || !Number.isSafeInteger(runs) || runs<0 ||
    !Number.isSafeInteger(ticks) || ticks<0 || typeof won!=='boolean' || typeof repaired!=='boolean' ||
    (repairReason!==undefined && !['validation','simulation','prompt'].includes(repairReason)) ||
    !Array.isArray(checks) || checks.length>64) return
  const details:PlaytestReport['checks']=[]
  for(const check of checks){
    if(!check || typeof check.requirement!=='string' || check.requirement.length>600 ||
      typeof check.evidence!=='string' || check.evidence.length>1000 ||
      (check.status!=='matched'&&check.status!=='unverified'))return
    details.push({requirement:check.requirement,status:check.status,evidence:check.evidence})
  }
  const combination=readCombination((value as PlaytestReport).combination)
  return {status,runs,ticks,won,repaired,repairReason,checks:details,...(combination?{combination}:{})}
}

// The first build navigates to /studio/:id. Bridge this one navigation only.
const reportKey='jotcade.studio.playtest'
type Revision=Pick<Project,'id'|'version'>
export function passPlaytest({id,version}:Revision,report:PlaytestReport) {
  try {sessionStorage.setItem(reportKey,JSON.stringify({id,version,report}))}
  catch { /* the assistant message still has the short summary */ }
}
export function takePlaytest({id,version}:Revision) {
  try {
    const raw=sessionStorage.getItem(reportKey)
    sessionStorage.removeItem(reportKey)
    if(!raw)return
    const data=JSON.parse(raw)
    if(data?.id===id && data.version===version)return readPlaytest(data.report)
  } catch { /* storage is optional */ }
}

export function appendSuggestion(prompt:string, idea:string, limit:number) {
  if (prompt.trimEnd().split('\n').at(-1)===idea) return prompt
  const next = prompt.trim() ? prompt + (prompt.endsWith('\n')?'':'\n') + idea : idea
  return next.length<=limit ? next : undefined
}

// Only an explicit combined action may use this recommendation to continue.
// Never extract a prompt from prose, an earlier turn or an unsourced reply.
export function researchRecommendation(result:History & {balance:Balance}, request:string, version?:number) {
  const {messages,balance,cursor}=result
  if (!balance.enabled || (!balance.unlimited &&
    (balance.remaining<1 || balance.personalRemaining<1 || (cursor??messages.length)>=200))) return
  const user=messages.at(-2), reply=messages.at(-1)
  if (user?.role!=='user' || user.action!=='discuss' || user.text!==request || user.version!==version ||
    reply?.role!=='assistant' || reply.action!=='discuss' || reply.version!==version) return
  const {citations,suggestions}=readIdeas(reply,reply.text)
  if (citations?.length) return suggestions?.[0].prompt
}

export function turnBody(thread:string, after:number, action:Action, prompt:string, game?:Project,
  dimension:Dimension='auto', preference:CreativeFormat='auto', search?:boolean) {
  const world=game && worldGame(game.config) ? game.config : undefined
  const recommendation=!game&&suggestStudioEngine(prompt,dimension,preference)
  if(recommendation){
    dimension='creative'
    preference=recommendation.format
  }
  const arena=!!world?.arena
  const creative=dimension==='creative'||!!world?.creative||arena
  // Keep edits and maze conversions on the original engine, even after a reload.
  const format = arena ? 'arena' : game ? world?.creative?.format ?? 'fps' : preference
  if (action==='plan' && !creative) throw new Error('Choose Creative to make a plan.')
  return {prompt, chat:{action,thread,after,...(action==='discuss' && search!==undefined ? {search} : {})},
    dimension:creative ? 'creative' : !game && dimension!=='auto' ? dimension : undefined,
    ...(creative && format!=='auto' ? {format} : {}),
    ...(game ? {projectId:game.id,version:game.version} : action==='build' ? {mode:'world'} : {})}
}

import {retryFromDiagnostic,type BuildRetry} from './creative/buildRetry'
export class ControlsError extends Error {
  constructor(message:string,readonly after:number,readonly format:CreativeFormat,readonly version?:number,
    readonly repair:BuildRetry='playtest_behavior',readonly original?:string,readonly thread?:string){
    super('Build stopped. '+message)
  }
}

export function planSummary(text:string){
  const first=text.replace(/^\s*(?:\*{0,2}Format\*{0,2}\s*:\s*[^\n]+\n)?\s*(?:1[.)]\s*)?/i,'').split(/\n|(?<=[.!?])\s/)[0].trim()
  return first.length>150?first.slice(0,147)+'…':first
}

export async function postTurn(thread:string, after:number, action:Action, prompt:string, game?:Project,
  dimension:Dimension='auto', preference:CreativeFormat='auto', search?:boolean, retry?:ControlsError, complex=false,
  /** The most coins that the button named for this build. */
  most?:number) {
  const body={...turnBody(thread,after,action,prompt,game,dimension,preference,search)} as ReturnType<typeof turnBody>&{size?:'complex';coins?:number}
  if(complex&&action==='build'&&body.dimension==='creative'&&body.format!=='arena')body.size='complex'
  if(most!==undefined&&action==='build'&&body.dimension==='creative')body.coins=most
  if(retry){
    // A stale retry must not silently become another paid, unassisted build.
    if(action!=='build'||body.dimension!=='creative'||after!==retry.after||game?.version!==retry.version||
      retry.original!==prompt||retry.thread!==thread||retry.format!==(body.format??'auto'))
      throw Error('The original request changed. Review the latest conversation and try again. No generation used.')
    Object.assign(body.chat,{repair:retry.repair})
  }
  // A retry could spend a second credit. Reconcile the history and balance on failure instead.
  const response = await fetch('/api/preview',{
    method:'POST', redirect:'error', signal:AbortSignal.timeout(body.dimension==='creative' ? 215000 : 80000),
    headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify(body),
  }).catch(()=>{ throw new Error('Connection lost. Check the conversation and balance before trying again.') })
  const data = await response.json().catch(()=>null)
  if (!response.ok && typeof data?.error==='string' && data.error.length<=300 && !/[<>]/.test(data.error)) {
    if(response.status===422 && body.dimension==='creative' && action==='build') {
      const recovery=retryFromDiagnostic(data.diagnostic)
      if(recovery&&body.format!=='arena')
        throw new ControlsError(data.error,after,body.format??'auto',game?.version,recovery,prompt,thread)
      throw new Error('Build stopped. '+data.error)
    }
    throw new Error(data.error)
  }
  if (!response.ok || !Array.isArray(data?.messages) || (data.cursor??data.messages.length)!==after+2 ||
    data.messages.length!==Math.min(200,after+2) ||
    !Number.isSafeInteger(data.remaining) || !Number.isSafeInteger(data.personalRemaining)) {
    throw new Error('Could not confirm the reply. Check your balance before trying again.')
  }
  const {messages,cursor,remaining,personalRemaining,unlimited,coins,held}:History & Balance = data
  const used:{coins?:number;model?:string}|undefined=data.receipt&&{coins:data.receipt.coins,model:data.receipt.model}
  const draft=action==='build' ? proposal(data,prompt,game) : undefined
  if(draft && body.dimension==='creative') {
    const actual=worldGame(draft.config) && (draft.config.arena?'arena':draft.config.creative && (draft.config.creative.format??'fps'))
    if(!actual || (body.format && actual!==body.format))
      throw new Error('Creative returned a different game type. Check the conversation before trying again.')
  }
  const playtest=draft && body.dimension==='creative' ? readPlaytest(data.playtest) : undefined
  return {messages,cursor:cursor??messages.length,used,balance:{enabled:true,remaining,personalRemaining,unlimited,coins,held},local:data.local===true,draft,playtest,recoverable:!!draft&&data.recoverable===true}
}
