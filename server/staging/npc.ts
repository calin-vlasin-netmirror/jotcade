import type { SqlStorage } from '@cloudflare/workers-types'
import { worldGame } from '../../src/catalog'
import { questOptions, questForGoal, questLimits, validChain, type Quest } from '../../src/game2d/quests'
import type { StageSpec } from '../../src/game2d/stages'
import type { TokenUsage } from '../../src/admin-types'
import { validGuideChain, validGuideReply, type GuideContext, type GuideTurn } from '../openaiNpc'
import { editSnapshot, resolveRelease } from './games'
import { userLimit } from './admin'
import { reserve, settle } from './usage'

type Body=Record<string,unknown>
type Thread={cursor:string;turns:string;pending:string|null;edition:string|null}
type Place={project:string;stage:number;options:Quest[];edition:string;map:StageSpec;spatial:boolean}
const fail=(status:number,error:string)=>Response.json({error},{status})
const invalid=()=>fail(400,'Check your message and game settings.')
const stale=()=>fail(409,'This conversation changed. Reopen AI chat to refresh it.')

export function initNpc(db:SqlStorage){
  db.exec('CREATE TABLE IF NOT EXISTS guide_chats ('+
    'player TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,'+
    'project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,'+
    'guide INTEGER NOT NULL, cursor TEXT NOT NULL, turns TEXT NOT NULL, pending TEXT, edition TEXT,'+
    'PRIMARY KEY(player,project,guide))')
  db.exec('CREATE INDEX IF NOT EXISTS guide_project ON guide_chats(project)')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS guide_pending ON guide_chats(pending) WHERE pending IS NOT NULL')
}

// Resolve the exact playable revision inside the same transaction as the
// reservation, and again on delivery in case a release was withdrawn.
function locate(db:SqlStorage,player:string,creator:boolean,body:Body):Place|Response {
  const {projectId,version,slug,release,stage}=body
  if(typeof stage!=='number'||!Number.isInteger(stage)||stage<1||stage>15)return invalid()
  let project:string,config
  if(projectId!==undefined){
    if(!creator)return fail(403,'Sign in to Studio to play a private draft.')
    if(typeof projectId!=='string'||typeof version!=='number'||slug!==undefined||release!==undefined)return invalid()
    const draft=editSnapshot(db,player,projectId,version)
    if(draft instanceof Response)return draft
    project=projectId
    config=draft.config
  }else{
    if(typeof slug!=='string'||!/^([a-z0-9-]{1,64}|u\/[a-f0-9]{32})$/.test(slug)||version!==undefined||typeof release!=='number')return invalid()
    const live=resolveRelease(db,slug)
    if(!live||live.release.number!==release)return fail(409,'This release is unavailable. Reload the game.')
    project=db.exec<{id:string}>('SELECT id FROM projects WHERE slug=?',slug).one().id
    config=live.config
  }
  if(!worldGame(config)||!config.quests||!config.npcChat||!config.stages?.[stage-1]?.world){
    return fail(409,'AI chat is unavailable in this version. Try the Talk tab.')
  }
  const edition=projectId!==undefined?'draft-'+version:'release-'+release
  const map=config.stages[stage-1]
  return {project,stage,edition,map,spatial:!!config.scene3d,options:questOptions(map,stage,config.shop)}
}

function thread(db:SqlStorage,player:string,place:Place){
  const key=[player,place.project,place.options[0].guide] as const
  const row=db.exec<Thread>('SELECT cursor,turns,pending,edition FROM guide_chats WHERE player=? AND project=? AND guide=?',...key).toArray()[0]
  return {key,row,turns:row?JSON.parse(row.turns) as GuideTurn[]:[]}
}
function result(cursor:string,turns:GuideTurn[],{stage,options,edition,map}:Place,source?:string|null){
  const last=turns.at(-1)
  const current=source===edition && last?.stage===stage
  const chain=current && validGuideChain(last.chain,questLimits(map))?last.chain:null
  const offer=current && !chain && options.some(q=>q.variant===last.variant)?last.variant:null
  return {cursor,turns,offer,chain}
}

function context(place:Place,state:unknown,history:GuideTurn[]):GuideContext|undefined{
  if(!state||typeof state!=='object'||Array.isArray(state))return
  const {quest,questVariant,questStep,questDone}=state as Record<string,number>
  const {index,goals}=state as Body
  const limits=questLimits(place.map)
  let active=place.options.find(q=>q.variant===questVariant)
  let progress:GuideContext['progress']
  if(goals!==undefined){
    if(Object.keys(state).length!==6||!quest||questVariant!==0||!validChain(goals,limits)||
      typeof index!=='number'||!Number.isInteger(index)||index<0||index>=goals.length||
      (quest===2&&index!==goals.length-1))return
    progress={goals,index}
    active=questForGoal(place.map,place.stage,place.options[0].coins>0,goals[index])
  }else if(Object.keys(state).length!==4)return
  if(!active||![0,1,2].includes(quest)||(!quest && questVariant!==0)||
    !Number.isInteger(questStep)||questStep<0||questStep>active.goal||
    questDone!==Number(questStep===active.goal)||(quest===2&&!questDone))return
  const {name,role,story,points,coins,title,objective,hint}=active
  return {
    guide:{name,role,story},stage:place.stage,history,reward:{points,coins},limits,progress,
    ...(place.spatial?{movement3d:{doubleJump:!!place.map.doubleJump,dash:!!place.map.dash,
      weapon:place.map.weapon??'off',requiredCoins:place.map.required}}:{}),
    available:quest?[]:place.options.map(({variant,title,objective,hint})=>({variant,title,objective,hint})),
    current:quest?{title,objective,hint,step:questStep,status:quest===2?'claimed':questDone?'ready':'active'}:null,
  }
}

export function beginNpc(db:SqlStorage,player:string|undefined,creator:boolean,body:Body,now:number,unlimited:boolean){
  if(!player)return fail(401,'Sign in to chat with your guide.')
  if(userLimit(db,player).suspended)return fail(403,'This account is suspended.')
  const {action,id,cursor,state}=body
  const count=action==='read'?4:action==='forget'?5:action==='send'?8:0
  if(!count||Object.keys(body).length!==count)return invalid()
  const place=locate(db,player,creator,body)
  if(place instanceof Response)return place
  const {key,row,turns}=thread(db,player,place)
  if(action==='read'){
    const token=row?.cursor??crypto.randomUUID()
    if(!row)db.exec("INSERT INTO guide_chats(player,project,guide,cursor,turns) VALUES (?,?,?,?,'[]')",...key,token)
    return Response.json(result(token,turns,place,row?.edition))
  }
  if(!row||cursor!==row.cursor)return stale()
  if(action==='forget'){
    // Any response still in flight will be metered but cannot restore this chat.
    const token=crypto.randomUUID()
    db.exec("UPDATE guide_chats SET cursor=?,turns='[]',pending=NULL,edition=NULL WHERE player=? AND project=? AND guide=?",token,...key)
    return Response.json(result(token,[],place))
  }
  if(typeof id!=='string'||typeof body.prompt!=='string'||body.prompt.length>300||
    !body.prompt.trim()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(body.prompt))return invalid()
  const npc=context(place,state,turns.slice())
  if(!npc)return invalid()
  const prompt=body.prompt.trim()
  const encoder=new TextEncoder()
  while(npc.history.length && encoder.encode(JSON.stringify({prompt,npc})).length>24*1024)npc.history.shift()
  const check=reserve(db,player,id,0,now,'npc',unlimited)
  if(!check.ok)return fail(check.status,check.error)
  db.exec('UPDATE guide_chats SET pending=? WHERE player=? AND project=? AND guide=?',id,...key)
  // The site consumes this internal envelope. Only the projection and new
  // message travel over the generator service binding.
  return Response.json({request:{...body,prompt},npc},{status:202})
}

export function finishNpc(db:SqlStorage,player:string|undefined,creator:boolean,body:Body,now:number){
  const request=body.request as Body
  const {id,prompt}=request
  if(typeof id!=='string'||typeof prompt!=='string')return invalid()
  const save=()=>{
    if(!player||userLimit(db,player).suspended)return stale()
    if(!db.exec('SELECT 1 FROM ai_usage WHERE id=? AND username=? AND finished IS NULL',id,player).toArray().length)return stale()
    const place=locate(db,player,creator,request)
    if(place instanceof Response)return place
    const {key,row,turns}=thread(db,player,place)
    if(!row||row.pending!==id||row.cursor!==request.cursor)return stale()
    const npc=context(place,request.state,[])
    const {reply,variant,chain}=body
    if(!validGuideReply(reply)||!npc||(variant!==null && (typeof variant!=='number'||!npc.available.some(q=>q.variant===variant)))){
      return fail(502,'The guide could not reply. Your quest is unchanged.')
    }
    const turn:GuideTurn={stage:place.stage,prompt,reply,variant}
    if(chain!==undefined){
      if(npc.current||variant!==null||!validGuideChain(chain,questLimits(place.map))){
        return fail(502,'This quest does not fit the stage. Ask for a different goal.')
      }
      turn.chain=chain
    }else if(npc.progress){
      // Keep names after a hint, never accepting browser-provided story text.
      const {goals}=npc.progress
      const prior=result(row.cursor,turns,place,row.edition).chain
      if(prior?.length===goals.length && prior.every((q,i)=>q.kind===goals[i].kind && q.goal===goals[i].goal))turn.chain=prior
    }
    const next=[...turns.slice(-9),turn]
    const cursor=crypto.randomUUID()
    db.exec('UPDATE guide_chats SET pending=NULL,cursor=?,turns=?,edition=? WHERE player=? AND project=? AND guide=?',
      cursor,JSON.stringify(next),place.edition,...key)
    return result(cursor,next,place,place.edition)
  }
  const saved=save()
  if(saved instanceof Response)db.exec('UPDATE guide_chats SET pending=NULL WHERE pending=?',id)
  const usage=settle(db,id,!(saved instanceof Response),(body.usage??null) as TokenUsage|null,now)
  if(saved instanceof Response)return saved
  return Response.json({...saved,receipt:usage && {costMicros:usage.costMicros,tokens:usage.inputTokens+usage.outputTokens}})
}
