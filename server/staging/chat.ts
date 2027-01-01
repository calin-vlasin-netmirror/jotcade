import type { SqlStorage } from '@cloudflare/workers-types'
import { artDirection, requestedChange } from '../artDirection'
import { resetEnvironment } from '../environment'
import { resetSpatial } from '../spatial'
import { featureRequest } from '../campaignFeatures'
import { campaignCommand } from '../campaign'
import { audioDirection } from '../audioDirection'
import { audioLabel, withAudio } from '../../src/game2d/audioSettings'
import { withStyle,styleLabel } from '../../src/game2d/appearance'
import { isWorldSpec, type WorldSpec } from '../../src/game2d/rules'
import { isMazePrompt } from '../maze'
import { pendingOrDuplicate } from './usage'
import { readIdeas, type StudioIdeas } from '../../src/studioIdeas'
import { forgetRecovery, readRecovery, saveRecovery } from './buildRecovery'
import { isDeveloperBuild } from '../../src/development/plan'

import {isBuildRetry,type BuildRetry} from '../../src/creative/buildRetry'

type Action = 'discuss' | 'plan' | 'build'
export type Chat = { thread:string; after:number; action:Action; search?:true; repair?:BuildRetry }
type Turn = { prompt:string; reply:string; action:Action; version:number|null; ideas:string|null }
type Message = { role:'user'|'assistant'; text:string; action:Action; version?:number } & StudioIdeas
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const fail = (status:number,error:string) => Response.json({error},{status})
const missing = () => fail(404,'Conversation not found.')
const stale = () => fail(409,'This conversation changed. Reload the latest messages before continuing.')

export function validChat(value:unknown):value is Chat {
  if (!value || typeof value!=='object' || Array.isArray(value)) return false
  const {thread,after,action,search,repair}=value as Chat
  const searching=action==='discuss' && search===true
  const fixing=action==='build' && isBuildRetry(repair)
  return Object.keys(value).length===(searching||fixing?4:3) && typeof thread==='string' && uuid.test(thread) &&
    Number.isSafeInteger(after) && after>=0 && after%2===0 && (action==='discuss'||action==='build'||action==='plan')
}

export function initChat(db:SqlStorage) {
  // A thread starts under its own UUID. Saving a new project replaces that
  // UUID in both tables in the same transaction as the first revision.
  db.exec('CREATE TABLE IF NOT EXISTS studio_chats (' +
    'id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,' +
    'request TEXT NOT NULL COLLATE NOCASE)')
  db.exec('CREATE INDEX IF NOT EXISTS chats_by_owner ON studio_chats(owner)')
  // A paid claim is recorded before a provider call. Keep the link through a
  // first save and drop it when the project or its private thread is erased.
  db.exec(`CREATE TABLE IF NOT EXISTS studio_cost_links(
    request TEXT PRIMARY KEY COLLATE NOCASE,
    thread TEXT NOT NULL REFERENCES studio_chats(id) ON UPDATE CASCADE ON DELETE CASCADE)`)
  db.exec('CREATE INDEX IF NOT EXISTS cost_links_by_thread ON studio_cost_links(thread)')
  db.exec('CREATE TABLE IF NOT EXISTS studio_turns (' +
    'thread TEXT NOT NULL REFERENCES studio_chats(id) ON UPDATE CASCADE ON DELETE CASCADE,' +
    'position INTEGER NOT NULL, action TEXT NOT NULL, version INTEGER, prompt TEXT NOT NULL, reply TEXT NOT NULL,' +
    'PRIMARY KEY (thread,position))')
  // Existing turns need no rewrite. Optional metadata follows the chat on
  // first save and is erased by the same cascade as the private transcript.
  db.exec('CREATE TABLE IF NOT EXISTS studio_turn_ideas (' +
    'thread TEXT NOT NULL, position INTEGER NOT NULL, ideas TEXT NOT NULL, PRIMARY KEY(thread,position),' +
    'FOREIGN KEY(thread,position) REFERENCES studio_turns(thread,position) ON UPDATE CASCADE ON DELETE CASCADE)')
}

function turns(db:SqlStorage, thread:string, limit:number) {
  const rows=db.exec<Turn>('SELECT prompt,reply,action,version,ideas FROM studio_turns ' +
    'LEFT JOIN studio_turn_ideas USING(thread,position) WHERE thread=? ' +
    'ORDER BY position DESC LIMIT ?', thread,limit).toArray()
  return rows.reverse().flatMap(({prompt,reply,action,version,ideas}):Message[]=>{
    const meta=version===null ? {action} : {action,version}
    const extras=ideas?readIdeas(JSON.parse(ideas),reply):{}
    return [{role:'user',text:prompt,...meta},{role:'assistant',text:reply,...meta,...extras}]
  })
}

/** What the creator wrote last, whole. The browser sizes a planned build from the same messages. */
export const savedRequests=(db:SqlStorage,thread:string)=>turns(db,thread,4).filter(m=>m.role==='user')

// Number suggestions so follow-ups like "aleg varianta 2" work across a
// reload. They remain optional assistant proposals, never user commands.
export function contextText({text,suggestions}:Message,limit:number,followup='') {
  if(!suggestions?.length)return text
  const prefix='\nOptions:\n'
  const lines=suggestions.map(({label},i)=>(i+1)+'. '+label)
  const detail=suggestions.map(({prompt},i)=>lines[i]+' — '+prompt)
  const full=prefix+detail.join('\n')
  if(text.length+full.length<=limit)return text+full
  // Keep the selected idea verbatim even if a long reply and three options
  // cannot all fit in history. Never infer an option from stage or coin counts.
  const choice=followup.normalize('NFD').replace(/\p{M}/gu,'').match(/\b(?:varianta|optiunea|ideea|propunerea|option|idea|suggestion|choice)\s*#?([1-3])\b/i)
  const selected=choice?Number(choice[1])-1:-1
  const clip=(s:string,n:number)=>s.length<=n?s:s.slice(0,n-1).replace(/[\uD800-\uDBFF]$/,'')+'…'
  const compact=prefix+lines.map((line,i)=>i===selected?detail[i]:line).join('\n')
  const options=full.length<=limit-200?full:compact
  return clip(text,limit-options.length)+options
}

function ownership(db:SqlStorage, thread:string) {
  const project=db.exec<{owner:string;version:number;trashed_at:number|null}>(`SELECT p.owner,p.version,l.trashed_at
    FROM projects p LEFT JOIN project_lifecycle l ON l.project=p.id WHERE p.id=?`,thread).toArray()[0]
  const chat=db.exec<{owner:string}>('SELECT owner FROM studio_chats WHERE id=?',thread).toArray()[0]
  return { project,chat }
}

// Use the absolute message offset even as the latest 100 pairs slide out of
// the browser window. Two editors must never share a cursor for different turns.
function cursor(db:SqlStorage, thread:string) {
  return db.exec<{n:number}>('SELECT coalesce(max(position),-2)+2 AS n FROM studio_turns WHERE thread=?',thread).one().n
}

export function readChat(db:SqlStorage, owner:string, thread:string, unlimited=false, buildId?:string) {
  if (!uuid.test(thread)) return missing()
  const {project,chat}=ownership(db,thread)
  if(project?.trashed_at!=null)return missing()
  if ((project && project.owner!==owner) || (chat && chat.owner!==owner)) return missing()
  const messages=turns(db,thread,100)
  const position=unlimited ? cursor(db,thread) : messages.length
  return Response.json({messages,cursor:unlimited ? position : undefined,
    projectId:project?thread:undefined,buildId,
    ...readRecovery(db,owner,thread,position,project?.version,Date.now())})
}

// A saved change is a single turn even if its cloud job has many checkpoints.
// Only server-generated acknowledgements are written on the assistant side.
export function recordDraftTurn(db:SqlStorage,thread:string,prompt:string,version:number){
  const position=cursor(db,thread)
  db.exec("INSERT INTO studio_turns(thread,position,action,version,prompt,reply) VALUES(?,?,'build',?,?,?)",
    thread,position,version-1||null,prompt,'Saved private draft v'+version+'.')
}

export function dismissRecovery(db:SqlStorage,owner:string,thread:string,body:Record<string,unknown>){
  if(!('dismiss' in body))return fail(405,'Method not allowed.')
  const {dismiss}=body
  if(Object.keys(body).length!==1 || typeof dismiss!=='number' || !Number.isSafeInteger(dismiss) || dismiss<2 || dismiss%2)
    return fail(400,'Choose a valid build to discard.')
  if(!uuid.test(thread))return missing()
  const {chat,project}=ownership(db,thread)
  if(chat?.owner!==owner || (project && (project.owner!==owner || project.trashed_at!==null)))return missing()
  if(cursor(db,thread)!==dismiss || !forgetRecovery(db,owner,thread,dismiss))return stale()
  return Response.json({discarded:true})
}

export function prepareChat(db:SqlStorage, owner:string, chat:Chat, projectId:unknown, unlimited=false,creative=false, prompt?:unknown) {
  const {thread,after}=chat
  const state=ownership(db,thread)
  if(state.project?.trashed_at!=null)return missing()
  if ((state.chat && state.chat.owner!==owner) || (state.project && state.project.owner!==owner)) return missing()
  if (projectId!==undefined ? projectId!==thread || !state.project : !!state.project) {
    return fail(400,'Use the conversation for this saved project.')
  }
  if (after!==cursor(db,thread)) return stale()
  if (!unlimited && after>=200) return fail(409,'This conversation has reached its limit of 100 requests.')
  // Keep complete recent pairs. Measure UTF-8 after JSON escaping and never
  // send request IDs, project IDs, account data or revision metadata.
  const recent=turns(db,thread,5)
  const history=recent.map((m,index)=>{
    const text=contextText(m,creative?2000:1000,index===recent.length-1&&typeof prompt==='string'?prompt:undefined)
    // Developer briefs can reach 6,000 characters. The quick model's user
    // history allows 2,400. Leave the saved turn and its cursor intact.
    return {role:m.role,text:creative&&m.role==='user'&&text.length>2400?
      text.slice(0,2399).replace(/[\uD800-\uDBFF]$/,'')+'…':text}
  })
  const encoder=new TextEncoder()
  while (encoder.encode(JSON.stringify(history)).length>(creative?12288:5000) ||
    (!creative && history.some(message=>message.text.length>1000))) history.splice(0,2)
  return {action:chat.action,history,...(chat.search?{search:true as const}:{}),
    ...(creative && chat.repair?{repair:chat.repair}:{})}
}

export function claimChat(db:SqlStorage, owner:string, thread:string, id:string, metered=true) {
  forgetRecovery(db,owner,thread)
  db.exec('INSERT INTO studio_chats(id,owner,request) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET request=excluded.request',
    thread,owner,id)
  if(metered)db.exec(`INSERT OR IGNORE INTO studio_cost_links(request,thread)
    SELECT id,? FROM ai_usage WHERE id=? AND username=? AND finished IS NULL`,thread,id,owner)
}

// Runs inside the same transaction as the session, owner, version and
// conversation checks. Deterministic edits never reserve a provider request.
export function localTurn(db:SqlStorage,owner:string,id:string,thread:Chat,version:number,base:WorldSpec,
  prompt:string,history:{role:string;text:string}[],unlimited:boolean) {
  // A mixed conversion or scene edit must not be reduced to a 2D style or
  // campaign shortcut. Let the dedicated generator apply the complete turn.
  const change=requestedChange(prompt,history)
  let reset:WorldSpec|undefined
  if(base.scene3d || base.creative){
    try { reset=base.scene3d?.maze || base.creative ? resetSpatial(base,prompt) : resetEnvironment(base,prompt) }
    catch { return fail(422,'Choose an existing stage, world or map in Environment.') }
    if(!reset)return
    if(JSON.stringify(base)===JSON.stringify(reset))return fail(422,'This selection already uses the default scenery.')
  }else if(isMazePrompt(change) || /\b(?:3[ -]?d|tridimensional\w*|three dimensional)\b/.test(change)) return
  const choice=reset?undefined:artDirection(prompt,history)
  const sound=reset?undefined:audioDirection(prompt,history,base.audio)
  const campaign=reset?{config:reset,reply:'Default scenery restored in the preview. Gameplay is unchanged.'}:campaignCommand(base,prompt,history)
  if (!campaign && (choice && sound || !(choice?.only || sound?.only))) return
  // One-click audio or style shortcuts must not absorb a mixed mechanics edit.
  if (!campaign && featureRequest(requestedChange(prompt,history))) return
  if (!uuid.test(id.toLowerCase())) return fail(400,'Use a valid request ID.')
  if (pendingOrDuplicate(db,id,owner,Date.now())) return fail(409,'A request is pending or already submitted.')
  if (campaign && 'error' in campaign)return fail(422,campaign.error)
  if (!campaign && choice && (base.style??'pixel')===choice.style)
    return fail(422,'This draft already uses '+styleLabel(choice.style)+'. Try a specific change to the theme or colors.')
  if (!campaign && sound && sound.audio===base.audio)
    return fail(422,base.audio ? 'This draft already has '+audioLabel(base.audio).toLowerCase()+'. Select Play preview and check the speaker button.' : 'Audio is already off in this draft.')
  const config=campaign?.config ?? (choice ? withStyle(base,choice.style) : withAudio(base,sound?.audio))
  if (!isWorldSpec(config)) return fail(422,'This game is too large for another setting.')
  const reply=campaign ? campaign.reply : sound
    ? (sound.audio ? audioLabel(sound.audio)+' enabled. Select Play preview to listen.' : 'Audio turned off for this preview.')+' Gameplay is unchanged.'
    : choice?.style==='smooth'
    ? 'Smooth HD preview ready. The scenery, characters and objects have been redrawn. Gameplay is unchanged.'
    : 'Pixel art preview ready. The original pixel graphics are back. Gameplay is unchanged.'
  claimChat(db,owner,thread.thread,id,false)
  db.exec('INSERT INTO studio_turns(thread,position,action,version,prompt,reply) VALUES(?,?,?,?,?,?)',
    thread.thread,thread.after,'build',version,prompt,reply)
  return {config,messages:turns(db,thread.thread,100),cursor:unlimited ? thread.after+2 : undefined}
}

// Called immediately before settling the same reservation. An expired
// request, logout or concurrent edit must not append an old provider answer.
export function finishChat(db:SqlStorage, owner:string|null, id:string, body:Record<string,unknown>, unlimited=false,session?:string) {
  const {chat,version,prompt,reply}=body
  if (!validChat(chat) || typeof prompt!=='string' || !prompt.trim() || prompt.length>2400 ||
      typeof reply!=='string' || !reply.trim() || reply.length>(chat.action==='plan'?2000:1000)) return fail(502,'Invalid Studio reply.')
  if (!owner || !db.exec('SELECT 1 FROM studio_chats c JOIN ai_usage a ON a.id=c.request ' +
      'WHERE c.id=? AND c.owner=? AND a.username=? AND c.request=? AND a.finished IS NULL',
      chat.thread,owner,owner,id).toArray().length) return stale()
  const {project}=ownership(db,chat.thread)
  if (project?.version!==version || (project && (project.owner!==owner || project.trashed_at!==null)) ||
      chat.after!==cursor(db,chat.thread)) return stale()
  db.exec('INSERT INTO studio_turns(thread,position,action,version,prompt,reply) VALUES(?,?,?,?,?,?)',
    chat.thread,chat.after,chat.action,version??null,prompt,reply)
  if(chat.action!=='build'){
    const ideas=readIdeas({suggestions:body.suggestions,citations:chat.search?body.citations:undefined},reply)
    if(ideas.suggestions?.length||ideas.citations?.length)
      db.exec('INSERT INTO studio_turn_ideas(thread,position,ideas) VALUES(?,?,?)',chat.thread,chat.after,JSON.stringify(ideas))
  }
  const recoverable=chat.action==='build' && session && !isDeveloperBuild(prompt) && saveRecovery(db,owner,session,id,chat.thread,chat.after+2,
    project?.version,body.recovery,Date.now())
  return {messages:turns(db,chat.thread,100),cursor:unlimited ? chat.after+2 : undefined,
    ...(recoverable?{recoverable:true}:{})}
}

// The project revision doesn't advance while other tabs generate proposals.
// Check the turn that produced this preview in the same transaction as the
// save, including the interval between a new claim and the next cursor.
export function checkChatSave(db:SqlStorage, owner:string, thread:string, expected?:unknown, version?:number) {
  if (expected!==undefined) {
    if(typeof expected!=='number'||!Number.isSafeInteger(expected)||expected<2||expected%2)
      return fail(400,'Choose a valid build to save.')
    const latest=db.exec<{position:number;action:string;version:number|null}>(
      'SELECT t.position,t.action,t.version FROM studio_turns t JOIN studio_chats c ON c.id=t.thread '+
      'WHERE t.thread=? AND c.owner=? ORDER BY t.position DESC LIMIT 1',thread,owner).toArray()[0]
    if(!latest||latest.position!==expected-2||latest.action!=='build'||latest.version!==(version??null))return stale()
  }
  if (db.exec('SELECT 1 FROM studio_chats c JOIN ai_usage a ON a.id=c.request WHERE c.id=? AND a.finished IS NULL',
    thread).toArray().length) return fail(409,'Wait for the current request to finish before saving.')
}

export function moveChat(db:SqlStorage, owner:string, thread:unknown, projectId:string, expected?:unknown) {
  if (typeof thread!=='string' || !uuid.test(thread)) return fail(400,'Invalid conversation ID.')
  const {chat,project}=ownership(db,thread)
  if (project || chat?.owner!==owner || !db.exec('SELECT 1 FROM studio_turns WHERE thread=? AND action=? LIMIT 1',
    thread,'build').toArray().length) return missing()
  const conflict=checkChatSave(db,owner,thread,expected)
  if(conflict)return conflict
  forgetRecovery(db,owner,thread)
  db.exec('UPDATE studio_chats SET id=? WHERE id=? AND owner=?',projectId,thread,owner)
}
