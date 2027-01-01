import {unlimitedFor} from './openAccess'
import {fetchArtwork,ownsArtwork} from './artwork'
import {plannerModel} from './cloudPolicy'
import {isBrowserEvidence,validDirectionEvidence} from '../vision/validation'
import {directionEdit} from './directionEdit'
import type { DurableObjectStorage, SqlStorage, R2Bucket } from '@cloudflare/workers-types'
import {dedicatedEngine,isDedicated,nativeDimension,nativePlan,nativeSuggestion} from '../../src/director/engines'
import {directorDoc} from './directorStore'
import {MAX_CLOUD_BRIEF,isDesignMemory, isGameDesign, type DesignMemory,type GameDesign,type Witness} from '../../src/director/types'
import {buildQuality,type BuildRecord,type RecentBuild,type BuildDiagnosis} from '../../src/director/jobs'
import type {StudioUsage} from '../../src/admin-types'
import type {Draft} from '../../src/projects'
import {isHeroSlot,retainedArtwork} from '../../src/artwork'
import {requiredProofs} from '../../src/director/requirements'
import {undoneReasons} from '../../src/arena/project'
import {editViolation} from '../../src/director/editScope'
import {keepModels} from '../../src/creative/free/castModels'
import {isVerificationStep} from '../director/planAudit'
import {quickDesign} from '../director/quickChange'
import {pinIn} from '../../src/pin'
import {reviewOpinion} from '../creativeSignals'
import {actionAnimation,testedPoses} from '../vision/animation'
import {projectRequests,recordDirection} from './projectDirection'
import type {CloudTask,Candidate,TaskOutput} from './cloudTasks'
import {editSnapshot,games,projectCount,projectLimit} from './games'
import {expire,jobWindow,policy,refund,reserve,settle,type SizedJob} from './usage'
import {balance,heldByPaintings,stillHeld} from './coins'
import {coinMode} from './studioCredits'
import {affordable,buildCeiling,coins,costCeiling,extraCost,gameCeiling,gameStart,planCeiling} from '../../src/coins'
import {complexityOf} from '../../src/complexity'
import {asksComplex,higher,nextTier,planComplexity,sourceSize} from '../../src/modelTiers'
import {userLimit} from './admin'
import {pruneChangedRecoveries} from './buildRecovery'
import {checkBuildChat,commitBuildChat,initBuildThreads,linkBuildChat,ownsBuildThread} from './buildThreads'
import {checkChatSave} from './chat'
import {acceptUnverified,markVerified,requireReview,verifiedVersion} from './verifiedBuild'

import {clearRecovery,expensiveRecovery,finishFragment,noPlayableChange,rebuildNote,repeatedReview,scheduleRecovery,workingDesign,type RecoveryState} from './stepRecovery'

export type CloudEnv={ART_BUCKET?:R2Bucket;GENERATOR?:{fetch(request:Request):Promise<Response>};STAGING_TEST_MODE?:string;STAGING_ACCESS?:string}
type Job=BuildRecord & RecoveryState & {
  editSourceVersion?:number
  plannerModel?:ReturnType<typeof plannerModel>
  chatThread?:string
  editing?:boolean; priorRequests?:string[]
  /** The creator pointed at one thing in the running game, so one request changes it. */
  quick?:boolean
  /** The same for a small wish that was typed for a game on a tested base. */
  small?:boolean
  pendingMechanics?:TaskOutput['pendingMechanics']
  autoRoute?:boolean; manualRun?:boolean; inferredPlan?:boolean
  witnesses?:Witness[]; directorBrief?:string; guidance?:string
  /** A running game from an attempt that was rebuilt. Saved only if no later attempt does better. */
  spare?:Candidate
  /** Coins charged for the current step, returned when no check confirms it. */
  stepPaid?:{request:string;coins:number}[]
  /** Version before the current step, 0 for a new game. */
  stepBase?:number
  /** The tested base did not fit, so no program of this step was paid for yet. */
  declined?:boolean
  /** Raised only by a retry or a new plan that the creator asks for. */
  costCap?:number
  draft?:Candidate; revision?:string; retryFeedback?:string; stepStarted?:number; fault?:string;resampled?:boolean;runtimeRepair?:boolean;browserOnly?:boolean
}
type Row={owner:string; data:string; request:string|null}
const day=86400000

const fail=(error:string,status=400)=>Response.json({error},{status})
const text=(value:unknown,max:number):value is string=>typeof value==='string'&&!!value.trim()&&value.length<=max
const available=(db:SqlStorage,owner:string)=>!userLimit(db,owner).suspended
const reasons:ReadonlySet<string>=new Set(Object.values(undoneReasons))

export function initBuilds(db:SqlStorage){
  db.exec(`CREATE TABLE IF NOT EXISTS cloud_builds(
    id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    project TEXT REFERENCES projects(id) ON DELETE CASCADE,
    updated INTEGER NOT NULL, status TEXT NOT NULL, due INTEGER NOT NULL, request TEXT, data TEXT NOT NULL)`)
  db.exec('CREATE INDEX IF NOT EXISTS build_due ON cloud_builds(due)')
  initBuildThreads(db)
  db.exec('CREATE INDEX IF NOT EXISTS build_history ON cloud_builds(owner,updated DESC)')
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS build_slot ON cloud_builds(owner) WHERE status=\'running\'')
  db.exec(`CREATE TABLE IF NOT EXISTS design_memory(
    project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE, version INTEGER NOT NULL, data TEXT NOT NULL)`)
}
export function nextBuild(db:SqlStorage){
  return db.exec<{due:number|null}>('SELECT min(due) due FROM cloud_builds').one().due
}
/** Read only after getBase/editSnapshot has confirmed the project owner. */
export function remember(db:SqlStorage,id?:string):DesignMemory|undefined{
  if(!id)return
  const row=db.exec<{data:string;version:number;current:number}>(`SELECT m.data,m.version,p.version AS current FROM design_memory m JOIN projects p ON p.id=m.project
    WHERE m.project=? AND m.version<=p.version`,id).toArray()[0]
  if(!row)return
  const memory=JSON.parse(row.data) as DesignMemory
  // Other Studio workflows can edit or restore the game between cloud builds.
  // Carry the creative direction, but never claim an old build's tests still hold.
  if(row.version!==row.current)return {...memory,visual:undefined,verified:[],mechanics:[],decisions:[
    'Historical design from v'+row.version+'. Treat current files as authoritative.',...memory.decisions.slice(0,15),
  ]}
  return memory
}
function verificationStep(job:Job){
  const step=job.design?.steps[job.index]
  return !!(job.editing&&!job.engine&&step&&job.verifiedVersion===job.version&&
    job.milestones[job.index-1]?.version===job.version&&isVerificationStep(step,job.index))
}
// This option accompanies a normal, metered build. It cannot start another
// request or count an early/unverified preview as a finished implementation.
function canReplayFinal(job:Job){
  return job.phase==='build'&&job.mode==='autonomous'&&job.inferredPlan===true&&job.editing===false&&
    !job.engine&&!job.guidance&&!job.manualRun&&!job.pauseRequested&&!job.fragment&&!job.playableVersion&&
    !job.pendingMechanics&&!job.draft&&!job.retryFeedback&&!!job.design?.mechanics?.length&&
    job.index===job.design.steps.length-1&&!!job.projectId&&job.version>0&&job.verifiedVersion===job.version&&
    (job.milestones[job.index-1]?.version===job.version||job.intermediateVersion===job.version)
}
function present(job:Job){
  const {editing,editSourceVersion,priorRequests,pendingMechanics,draft,revision,retryFeedback,stepStarted,fault,resampled,runtimeRepair,browserOnly,witnesses,directorBrief,guidance,manualRun,autoRoute,
    inferredPlan,fragment,intermediateVersion,failures,diagnostic,recoveryCost,spare,stepPaid,stepBase,costCap,declined,quick,small,...build}=job
  delete build.chatThread
  if(verificationStep(job)&&!job.fragment&&job.phase!=='repair'&&!job.guidance&&
    (!job.recovery||noPlayableChange(job.recovery.reason)))build.verificationOnly=true
  return Response.json({build})
}
function save(db:SqlStorage,owner:string,job:Job,now:number,request:string|null=null,lease=200000){
  job.seq++
  job.updated=now
  // A request in flight is a lease, never permission to replay a paid call.
  const due=job.status!=='running'?now+30*day:request?now+lease:now
  db.exec(`INSERT INTO cloud_builds(id,owner,project,updated,status,due,request,data) VALUES(?,?,?,?,?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET project=excluded.project,updated=excluded.updated,status=excluded.status,
    due=excluded.due,request=excluded.request,data=excluded.data`,
    job.id,owner,job.projectId??null,now,job.status,due,request,JSON.stringify(job))
}
// Only public, owner-facing verifier messages belong in this history.
// Never copy the provider payload or private recovery instructions.
function recordCheck(job:Job,diagnosis:BuildDiagnosis,detail:string,phase=job.phase){
  const message=detail.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,480)
  job.diagnostics=[...(job.diagnostics??[]),{phase,step:job.index+1,version:job.version,
    diagnosis,detail:message,attempt:job.calls}].slice(-16)
}
function stop(db:SqlStorage,owner:string,job:Job,now:number,reason:string,diagnosis:BuildDiagnosis='service',detail?:string){
  recordCheck(job,diagnosis,detail||reason)
  job.diagnosis=diagnosis
  job.error=reason;job.status='stopped';delete job.pauseRequested
  save(db,owner,job,now)
  return undefined
}
// The browser review costs a cent or two and decides whether a paid step
// counts, so the other requests always leave that much of the limit.
const reviewShare=30_000
const costLimit=(job:Job)=>job.tier&&(job.costCap??costCeiling(job.tier))
function costLeft(job:Job){
  const limit=costLimit(job)
  return limit===undefined?undefined:limit-reviewShare-job.costMicros
}
type Saved=Exclude<ReturnType<typeof getBase>,Response>
/** Save a game that runs but whose step no check confirmed. It stays private until the creator decides. */
function saveDraft(db:SqlStorage,owner:string,job:Job,draft:Candidate|undefined,current:Saved){
  const {design}=job
  if(!draft?.config||!design||job.engine||job.playableVersion||verificationStep(job)||
    !('creative' in draft.config)||draft.config.creative?.format!==design.format||draft.config.creative.studio||
    !isDesignMemory(draft.memory)||draft.memory.format!==design.format||!(draft.playtest?.runs>0&&draft.playtest.ticks>0))return
  const {creative}=draft.config
  const prior=current&&'creative' in current.config?current.config.creative:undefined
  if(prior&&(JSON.stringify(prior.scripts)===JSON.stringify(creative.scripts)||job.editing&&(
    prior.keyboard?.horizontal!==creative.keyboard?.horizontal||prior.keyboard?.vertical!==creative.keyboard?.vertical||
    editViolation(job.prompt,prior,creative))))return
  const source=job.version
  const project=checkpoint(db,owner,job,draft)
  if(!project)return
  requireReview(db,project,job.version)
  job.playableVersion=job.version
  // The first step of an automatic plan can be checked again on these exact
  // files. A later step has no such check, so a retry builds it again.
  const again=!job.index&&!!job.inferredPlan
  job.draft={...draft,provisional:again||undefined}
  if(again&&job.editing)job.editSourceVersion=source
  job.phase=again?job.pendingMechanics?'contract':'verify':'build'
}
/** A creator pays for steps that Studio confirmed. Return the rest and let the creator decide about the draft. */
function leaveUnproven(db:SqlStorage,job:Job,reason:string){
  for(const {request,coins} of job.stepPaid??[]){
    refund(db,request)
    job.coins=Math.max(0,(job.coins??0)-coins)
  }
  delete job.stepPaid
  delete job.spare
  if(job.projectId&&job.draft&&job.playableVersion===job.version)
    job.unproven={version:job.version,base:job.stepBase??0,step:job.index,reason:reason.slice(0,400)}
}
/** The step runs, nothing contradicts it, and only a measurement is missing. In a large
 * game the interesting part is often minutes away, out of reach of a short replay. Its
 * build does not wait for an answer then: the browser looks at the draft, and it goes on. The version stays marked as unverified, and its step costs nothing. */
function carryOn(job:Job){
  if(!job.rich||job.mode!=='autonomous'||job.engine||job.editing||job.pauseRequested||job.unknown||!job.unproven||!job.draft||
    job.draft.autoplay?.verdict==='defect'||job.draft.playtest.checks.some(c=>c.evidence.startsWith('The automatic player found a problem')))return false
  job.draft={...job.draft,provisional:undefined,needsChallengeRepair:undefined}
  job.browserOnly=true;job.phase='review'
  job.review='The game runs. One check could not be measured, so the browser takes a last look.'
  clearRecovery(job)
  delete job.pendingMechanics;delete job.retryFeedback;delete job.runtimeRepair;delete job.resampled;delete job.fault
  return true
}
/** A large game keeps what works. When a later part fails for good, the game is finished
 * with the last version that passed, and it says which parts are missing. They cost nothing.
 * A draft of the failed part stays in the history of the game. */
function finishWithout(db:SqlStorage,owner:string,job:Job,reason:string,now:number){
  const steps=job.design?.steps
  if(!job.rich||job.mode!=='autonomous'||job.editing||job.pauseRequested||job.unknown||!steps||
    !job.index||job.index>=steps.length||!job.version)return false
  if(job.unproven&&(!job.unproven.base||!dropDraft(db,owner,job)))return false
  if(job.playableVersion===job.version)return false
  for(const {title} of steps.slice(job.index))job.milestones.push({title,version:job.version,left:true,unverified:true,repaired:false,frames:0,
    summary:reason.slice(0,300),ticks:0,runs:0,won:false,elapsedMs:now-(job.stepStarted??now),issues:[],issueCount:0})
  recordCheck(job,'implementation',reason)
  finishStep(job)
  job.index=steps.length;job.status='complete'
  delete job.pendingMechanics;delete job.browserOnly;delete job.fault;delete job.review
  return true
}
function finishStep(job:Job){
  job.index++
  delete job.editSourceVersion;delete job.playableVersion;delete job.stepPaid;delete job.stepBase
  delete job.draft;delete job.retryFeedback;delete job.stepStarted;delete job.runtimeRepair;delete job.resampled;clearRecovery(job);delete job.guidance
  job.phase='build'
}
/** Continue from the draft as it is. It never becomes a verified version. */
function keepDraft(db:SqlStorage,job:Job,now:number){
  const {memory,playtest}=job.draft!,{version,reason}=job.unproven!
  acceptUnverified(db,job.projectId!,version)
  job.memory=memory
  db.exec('INSERT OR REPLACE INTO design_memory(project,version,data) VALUES(?,?,?)',job.projectId!,version,JSON.stringify(memory))
  job.milestones.push({title:job.design!.steps[job.index].title,version,unverified:true,repaired:false,frames:0,summary:reason,
    ticks:playtest.ticks,runs:playtest.runs,won:playtest.won,elapsedMs:now-(job.stepStarted??now),issues:[reason.slice(0,300)],issueCount:1})
  finishStep(job)
  delete job.unproven;delete job.pendingMechanics;delete job.browserOnly;delete job.fault;delete job.review
  job.status=job.index===job.design!.steps.length?'complete':'ready'
}
/** Bring back the version from before the unverified step, as a new version with the same files. */
function dropDraft(db:SqlStorage,owner:string,job:Job){
  const project=job.projectId!,{base}=job.unproven!
  const draft=revisionDraft(db,job,base)
  const verified=verifiedVersion(db,project)===base
  const waiting=db.exec('SELECT 1 FROM pending_reviews WHERE project=? AND version=?',project,base).toArray().length>0
  if(!draft||!games(db,'POST','/api/games/'+project,{version:job.version,draft},owner).ok)return false
  job.version++
  if(verified){
    markVerified(db,project,job.version)
    db.exec('UPDATE design_memory SET version=? WHERE project=? AND version=?',job.version,project,base)
  }else if(waiting)requireReview(db,project,job.version)
  else acceptUnverified(db,project,job.version)
  const last=job.milestones.at(-1)
  if(last?.version===base)last.version=job.version
  job.verifiedVersion=verifiedVersion(db,project)
  job.restored=job.version
  delete job.unproven;delete job.playableVersion;delete job.draft;delete job.stepBase;delete job.editSourceVersion;delete job.directionFix
  delete job.retryFeedback;delete job.runtimeRepair;delete job.resampled;delete job.browserOnly;delete job.fault;delete job.review
  job.phase='build'
  return true
}
function active(db:SqlStorage,owner:string){
  return db.exec("SELECT 1 FROM cloud_builds WHERE owner=? AND status='running'",owner).toArray().length>0
}
function getBase(db:SqlStorage,owner:string,id?:string,version=0){
  if(!id)return
  const base=editSnapshot(db,owner,id,version)
  if(base instanceof Response)return base
  if(!dedicatedEngine(base.config)&&!('creative' in base.config&&base.config.creative?.format&&!base.config.creative.studio))
    return fail('Choose a programmable game, MOBA, FPS maze or Runner for a cloud build.',422)
  return base
}
export function buildAction(db:SqlStorage,owner:string,body:Record<string,unknown>,now:number,unlimited=false){
  if(!available(db,owner))return fail('This account is suspended.',403)
  const {action,id,prompt,mode,format,projectId,version}=body
  if(action==='history'||action==='start'||action==='forget'){
    if(projectId!==undefined&&(!text(projectId,36)||!Number.isSafeInteger(version)))return fail('Choose a saved version.')
    const project=projectId as string|undefined
    const base=getBase(db,owner,project,Number(version))
    if(base instanceof Response)return base
    if(action==='forget'){
      if(!project||active(db,owner))return fail('Stop your current build first.',409)
      db.exec('DELETE FROM design_memory WHERE project=?',project)
      db.exec('DELETE FROM project_direction WHERE project=?',project)
      db.exec('DELETE FROM cloud_builds WHERE owner=? AND project=?',owner,project)
      return Response.json({recent:[]})
    }
    const memory=remember(db,project)
    if(action==='history'){
      const rows=db.exec<{data:string}>(`SELECT data FROM cloud_builds b WHERE owner=?
        AND (project IS NULL OR NOT EXISTS(SELECT 1 FROM project_lifecycle WHERE project=b.project AND trashed_at IS NOT NULL))
        ORDER BY updated DESC LIMIT 12`,owner).toArray()
      const jobs=rows.map(({data})=>JSON.parse(data) as Job)
      const recent=jobs.map((job):RecentBuild=>{
        const {id,mode,status,phase,updated,projectId,design,prompt}=job
        return {id,mode,status,phase,updated,projectId,title:design?.title??prompt.slice(0,72)}
      })
      return Response.json({recent,memory,quality:buildQuality(jobs),
        verifiedVersion:project?verifiedVersion(db,project):undefined})
    }
    if(!text(prompt,MAX_CLOUD_BRIEF)||!['2d','3d','auto'].includes(String(format))||typeof format!=='string'||
      (mode!=='professional'&&mode!=='autonomous'))return fail('Describe a game in up to 6,000 characters.')
    const saved=base&&dedicatedEngine(base.config)
    const requested=body.engine
    if(requested!==undefined&&requested!=='creative'&&!isDedicated(requested))return fail('Choose a supported build engine.')
    if(base&&requested!==undefined&&requested!==(saved??'creative'))return fail('Keep the saved game engine or start a new project.',409)
    const engine=base?saved:isDedicated(requested)?requested:requested===undefined&&format==='auto'&&mode==='professional'?nativeSuggestion(prompt):undefined
    const dimension=engine?nativeDimension(engine):undefined
    if(dimension&&format!=='auto'&&dimension!==format)return fail('Check the dimension for the selected engine.')
    if(active(db,owner))return fail('You already have a cloud build running. Open it in Recent builds.',409)
    // A finished game without a place to save it would cost money for nothing.
    if(!project&&projectCount(db,owner)>=projectLimit)
      return fail('Your account is full: it keeps up to 50 games. Move one to the trash in My Games, then start again.',409)
    const chatThread=checkBuildChat(db,owner,body)
    if(chatThread instanceof Response)return chatThread
    if(body.size!==undefined&&!asksComplex(body.size))return fail('Choose Auto or a complex build.')
    const rich=asksComplex(body.size)
    const wantedTier=rich?'complex':complexityOf(prompt,sourceSize(base?.config))
    let tier=wantedTier
    const wallet=coinMode(db)&&!unlimited
    if(wallet){
      expire(db,now)
      const have=balance(db,owner,now),fits=affordable(wantedTier,have,gameStart)
      // Never a smaller model than the one on the button without a word.
      const shown=rich?gameCeiling('complex'):Number(body.coins??0),less=!fits||fits!==wantedTier&&gameCeiling(fits)<shown
      const soon=less&&affordable(wantedTier,have+heldByPaintings(db,owner),gameStart)
      if(soon&&(gameCeiling(soon)>=shown||!fits&&!rich))return fail(stillHeld,409)
      if(rich&&fits!=='complex')return fail('A complex build needs '+coins(gameStart('complex'))+' to start and you have '+coins(have)+'. Get coins or choose Auto.',402)
      if(!fits)return fail('A new build needs '+coins(gameStart('simple'))+' and you have '+coins(have)+'. Get coins to continue.',402)
      tier=fits
      // Never start at a higher price than the one on the button.
      if(body.coins!==undefined&&(less||typeof body.coins!=='number'||gameCeiling(tier)>body.coins))
        return fail('The price changed. Check it and start again.',409)
    }
    const job:Job={tier,...(rich?{rich}:{}),...(wantedTier===tier?{}:{wantedTier}),...(wallet?{coins:0,coinCap:gameCeiling(tier)}:{}),id:crypto.randomUUID(),seq:0,mode,status:'running',phase:'design',chatThread,
      prompt:prompt.trim(),engine,index:0,inferredPlan:mode==='autonomous',
      autoRoute:!base&&!engine&&format==='auto'&&mode==='autonomous'&&(requested===undefined||body.autoRoute===true),
      format:dimension??(base&&'creative' in base.config?base.config.creative?.format:undefined)??format as Job['format'],
      projectId:project,version:project?Number(version):0,memory,milestones:[],
      editing:!!base,priorRequests:project?projectRequests(db,project):undefined,
      verifiedVersion:project?verifiedVersion(db,project):undefined,
      directorBrief:project?directorDoc(db,project)?.brief.trim()||undefined:undefined,
      created:now,updated:now,costMicros:0,calls:0,unknown:0,repairs:0}
    save(db,owner,job,now)
    if(chatThread)linkBuildChat(db,owner,chatThread,job.id)
    return present(job)
  }
  if(!text(id,36))return fail('Choose a build.')
  const row=db.exec<Row>('SELECT owner,data,request FROM cloud_builds WHERE id=? AND owner=?',id,owner).toArray()[0]
  if(!row)return fail('Build not found.',404)
  const job=JSON.parse(row.data) as Job
  if(action==='status'){
    if(job.projectId){
      job.verifiedVersion=verifiedVersion(db,job.projectId)
      job.currentVersion=db.exec<{version:number}>('SELECT version FROM projects WHERE id=? AND owner=?',job.projectId,owner).toArray()[0]?.version
    }
    return present(job)
  }
  if(action==='pause'){
    if(job.status!=='running'||job.mode!=='autonomous')return fail('Only a running autonomous build can pause.',409)
    if(job.pauseRequested)return present(job)
    // Keep any in-flight lease intact. Otherwise an alarm could duplicate a paid task.
    if(job.phase==='build'&&!row.request&&!job.stepStarted){
      job.status='ready'
      delete job.pauseRequested
    }else job.pauseRequested=true
    if(row.request){
      job.seq++
      job.updated=now
      db.exec('UPDATE cloud_builds SET data=?,updated=? WHERE id=? AND owner=?',JSON.stringify(job),now,id,owner)
    }else save(db,owner,job,now)
    return present(job)
  }
  if(job.seq!==body.seq && action!=='cancel')return fail('This build changed. Reopen it before continuing.',409)
  if(job.status==='cancelled'||job.status==='complete')return fail('This build has ended.',409)
  if(action==='cancel'){
    job.status='cancelled'; delete job.draft;delete job.unproven;delete job.spare;delete job.pauseRequested;delete job.guidance
    save(db,owner,job,now)
    return present(job)
  }
  if(active(db,owner))return fail('Another build is running.',409)
  const base=getBase(db,owner,job.projectId,job.version)
  if(base instanceof Response)return base
  const thread=job.chatThread??job.projectId
  if(thread){
    if(job.chatThread&&!ownsBuildThread(db,owner,thread,job.id))return fail('This conversation has moved. Reopen the latest draft.',409)
    const conflict=checkChatSave(db,owner,thread)
    if(conflict)return conflict
  }
  if(action==='keep'||action==='discard'){
    if(job.status!=='stopped'||job.unproven?.version!==job.version||!job.design||!job.draft||!job.projectId)
      return fail('There is no unverified draft to decide about.',409)
    const {base}=job.unproven
    if(action==='keep')keepDraft(db,job,now)
    else if(!base)return fail('This is the first version of the game. You can move the game to Trash in My Games.',409)
    else if(!dropDraft(db,owner,job))return fail('Could not bring back v'+base+'. Your draft is unchanged.',409)
    delete job.error;delete job.diagnosis
    save(db,owner,job,now)
    return present(job)
  }
  if(action==='revise'&&job.design&&!job.index&&text(body.revision,900)){
    delete job.directionFix;delete job.editSourceVersion
    delete job.pendingMechanics;delete job.unproven;delete job.spare
    job.phase='design';job.revision=body.revision.trim();job.mode='professional'
    // A new plan is extra work. It must not use up the price of the build.
    if(job.coinCap!==undefined&&job.tier)job.coinCap+=planCeiling(job.tier)
    if(job.tier)job.costCap=(job.costCap??costCeiling(job.tier))+extraCost(job.tier,'plan')
    delete job.draft;delete job.retryFeedback;delete job.review;delete job.fault;delete job.runtimeRepair
    clearRecovery(job);delete job.guidance;delete job.stepStarted;delete job.resampled;delete job.autoRoute;delete job.inferredPlan
  }else if(action==='edit'&&job.design&&!job.index&&job.status==='ready'){
    if(!isGameDesign(body.design)||/[<>]/.test(body.design.title)||body.design.format!==job.design.format||
        (body.design.engine!==undefined&&body.design.engine!==job.engine)||(job.engine&&!nativePlan(job.engine,body.design))||
        body.design.steps.some(step=>!step.roles.includes('gameplay')||!step.roles.includes('qa')))return fail('Check the design fields.')
    // A creator revision can introduce mechanics outside the original compiler.
    job.design={...body.design}
    delete job.design.assembly
    delete job.design.mechanics
    delete job.pendingMechanics
    // A new plan after a paused subtask is a creator edit. Retain its
    // verified base, but never reuse the old recovery budget or credit.
    clearRecovery(job);delete job.guidance;delete job.stepStarted;delete job.inferredPlan
    save(db,owner,job,now)
    return present(job)
  }else if(action==='run'&&job.status==='ready'&&job.design){
    if(job.design.architecture?.conflicts.length)return fail('Review the conflicting requirements before you start.',409)
    job.mode=body.all===true?'autonomous':'professional'
    delete job.inferredPlan;delete job.pendingMechanics
    job.phase='build'
  }else if(action==='retry'&&job.status==='stopped'){
    job.manualRun=true
    // The first price covers the work that Studio plans itself. A retry that
    // the creator asks for can add one more step to it.
    if(job.coinCap!==undefined&&job.tier)job.coinCap=Math.max(job.coinCap,(job.coins??0)+buildCeiling(job.tier))
    if(job.tier)job.costCap=Math.max(job.costCap??costCeiling(job.tier),job.costMicros+extraCost(job.tier,'build'))
    // A step without a check of its own starts again from the version before it.
    // The first version of a game has nothing before it, so its files stay the base.
    if(job.unproven&&job.phase==='build'){
      if(job.unproven.base){
        if(!dropDraft(db,owner,job))return fail('Could not bring back v'+job.unproven.base+'. Your draft is unchanged.',409)
      }else{
        delete job.playableVersion;delete job.draft
        if(body.guidance===undefined)job.guidance=job.unproven.reason
      }
      clearRecovery(job);delete job.stepStarted
    }
    delete job.unproven
    // Old versions treated regression checks as new implementation work.
    // Resume from the approved version, never a redundant split or failed patch.
    if(job.phase==='build'&&verificationStep(job)&&!body.guidance&&!job.playableVersion&&
       job.recovery&&noPlayableChange(job.recovery.reason)){
      clearRecovery(job)
      delete job.stepStarted
    }
    // Honor a creator's explicit retry of a legacy stopped job, without
    // silently reopening dormant jobs or resetting a new strategy's budget.
    if(job.recovery&&!job.progress&&!job.engine&&job.mode==='autonomous')job.recovery.limit=3
    if(body.guidance!==undefined){
      if(job.phase!=='build'||!text(body.guidance,600))return fail('Add up to 600 characters for the current build step.')
      job.guidance=body.guidance.trim()
    }
    if(job.fault==='visual'){
      job.phase='repair'
      job.fault=undefined
    }
  }else return fail('Choose an available build action.')
  job.status='running';delete job.error;delete job.diagnosis
  save(db,owner,job,now)
  return present(job)
}

export function trashBuilds(db:SqlStorage,owner:string){
  db.exec(`DELETE FROM cloud_builds WHERE owner=? AND project IN
    (SELECT project FROM project_lifecycle WHERE trashed_at IS NOT NULL)`,owner)
}

type Ticket={id:string;owner:string;request:string;task:CloudTask;automatic:boolean}
type WaitingCreator={id:string;owner:string}
function revisionDraft(db:SqlStorage,job:Job,version:number){
  if(!job.projectId||!Number.isSafeInteger(version)||version<1||version>job.version)return
  const row=db.exec<{contents:string}>('SELECT contents FROM revisions WHERE project=? AND version=?',job.projectId,version).toArray()[0]
  if(row)return JSON.parse(row.contents) as Draft
}
function claim(db:SqlStorage,now:number,env:CloudEnv,waiting?:WaitingCreator):Ticket|undefined{
  db.exec("DELETE FROM cloud_builds WHERE due<=? AND status<>'running'",now)
  // An opt-in staging poll may pick up only its own scheduled work. Leave
  // expired leases and the regular three queue slots to the durable alarm.
  if(waiting&&(!unlimitedFor(db,env,waiting.owner)||db.exec<{n:number}>(
    "SELECT count(*) n FROM cloud_builds WHERE request IS NOT NULL").one().n>=21))return
  const row=waiting?db.exec<Row>("SELECT owner,request,data FROM cloud_builds WHERE due<=? AND status='running' AND request IS NULL AND owner=? AND id=?",
    now,waiting.owner,waiting.id).toArray()[0]:
    db.exec<Row>("SELECT owner,request,data FROM cloud_builds WHERE due<=? AND status='running' ORDER BY due,id LIMIT 1",now).toArray()[0]
  if(!row)return
  const {owner,data}=row
  const job=JSON.parse(data) as Job
  if(row.request){
    settle(db,row.request,false,null,now)
    job.unknown++
    const reason='The service did not confirm this request. Check usage before retrying.'
    leaveUnproven(db,job,reason)
    return stop(db,owner,job,now,reason)
  }
  const base=getBase(db,owner,job.projectId,job.version)
  if(base instanceof Response||job.chatThread&&!ownsBuildThread(db,owner,job.chatThread,job.id))
    return stop(db,owner,job,now,'The saved version changed. Start from the latest draft.')
  const user=userLimit(db,owner)
  if(!env.GENERATOR||user.suspended)return stop(db,owner,job,now,'Cloud builds are unavailable.')
  // Probe the real saved game before considering any paid planner. A successful
  // local correction is a review-pending revision, never a new game or a pass.
  if(job.phase==='design'&&job.editing&&job.projectId&&job.mode==='autonomous'&&!job.engine&&
      !job.design&&!job.revision&&!job.pauseRequested&&!job.calls&&base&&'kind' in base.config&&base.config.creative){
    const local=directionEdit(base.config,job.prompt,[revisionDraft(db,job,job.version)?.prompt,job.directorBrief,...job.priorRequests??[]],job.memory)
    if(local){
      if(policy(db).paused)return stop(db,owner,job,now,'Cloud builds are paused.')
      job.design=local.design
      const baseVersion=job.version
      const project=checkpoint(db,owner,job,local.candidate)
      if(!project)return stop(db,owner,job,now,'Could not save the corrected controls. Check project capacity and version.')
      job.directionFix={baseVersion,file:local.file,revisedTests:local.revisedTests}
      job.phase='review';job.stepStarted=job.created
      job.draft=local.candidate
      requireReview(db,project,job.version)
      job.playableVersion=job.version
      job.firstPlayable={version:job.version,elapsedMs:now-job.created,repairs:0,costMicros:0,early:true}
    }
  }
  // Someone who points at one thing has already said what a plan would say. So
  // has someone who types a small wish for a game that its base can play.
  if(job.phase==='design'&&job.editing&&job.projectId&&job.mode==='autonomous'&&!job.engine&&!job.design&&!job.revision&&
      !job.pauseRequested&&!job.calls&&base&&'kind' in base.config&&base.config.creative?.format){
    const design=quickDesign(base.config.creative,job.prompt)
    if(design&&(pinIn(job.prompt)||!job.rich)){job.design=design;job[pinIn(job.prompt)?'quick':'small']=true;job.phase='build'}
  }
  const kind=job.phase
  const left=costLeft(job)
  if(kind!=='review'&&left!==undefined&&left<=0){
    const reason='This game reached its AI cost limit. Your saved versions are safe. Retry only if this step is worth more work.'
    saveDraft(db,owner,job,job.spare,base)
    leaveUnproven(db,job,reason)
    if(carryOn(job)||finishWithout(db,owner,job,reason,now)){save(db,owner,job,now);return}
    return stop(db,owner,job,now,reason,'budget')
  }
  const before=job.directionFix?.baseVersion??job.editSourceVersion
  const source=before&&((kind==='review'&&job.directionFix)||kind==='verify')?revisionDraft(db,job,before)?.config:undefined
  const original=source&&'kind' in source&&source.creative?.format?source:undefined
  if((job.directionFix&&(kind!=='review'||job.directionFix.baseVersion+1!==job.version||!original)||
      job.editSourceVersion&&kind==='verify'&&(!original||job.editSourceVersion+1!==job.version)))
    return stop(db,owner,job,now,'The previous revision is unavailable for comparison. Your draft is safe.','unverified')
  if((kind==='verify'||kind==='contract')&&(!job.draft?.provisional||!!job.pendingMechanics!==(kind==='contract')||job.engine||job.index||!job.projectId||
     !job.inferredPlan||!job.version||job.playableVersion!==job.version))
    return stop(db,owner,job,now,'The private preview is no longer available.')
  const request=crypto.randomUUID()
  const automatic=!job.manualRun&&(kind==='contract'||!!job.recovery||!!job.resampled||kind==='repair'||kind==='review'&&!!job.retryFeedback)
  // Check again at dispatch: pause may have arrived between alarms. Always
  // let a newly simulated candidate reach its first required browser check.
  if(automatic&&(kind!=='review'||job.resampled)){
    if(job.pauseRequested)return stop(db,owner,job,now,'Paused before further automatic work.')
    if(job.unknown)return stop(db,owner,job,now,'Check pending usage before retrying.')
    const expensive=expensiveRecovery(job)
    if(expensive){
      saveDraft(db,owner,job,job.spare,base)
      leaveUnproven(db,job,expensive)
      if(carryOn(job)||finishWithout(db,owner,job,expensive,now)){save(db,owner,job,now);return}
      return stop(db,owner,job,now,expensive,'budget')
    }
  }
  // The first verification belongs to the saved preview, even if its
  // contract had to be retried. Repeating a dispatched verification can
  // generate new repairs and needs the usual creator allowance.
  const checking=kind==='build'&&verificationStep(job)&&!job.fragment&&!job.guidance&&!job.recovery
  const covered=checking&&!job.stepStarted||(kind==='verify'?!job.verificationCalls:
    automatic&&(job.playableVersion===job.version||job.intermediateVersion===job.version||verificationStep(job)))
  // Two failed attempts with the same model are enough. The larger model that
  // takes over is part of the price already shown.
  const tier=job.tier&&kind!=='review'&&job.progress?.strategy==='alternative'?nextTier(job.tier):job.tier
  const sized:SizedJob|undefined=tier&&{tier:kind==='review'?'simple':tier,background:true,
    included:automatic||covered||kind==='review'||kind==='contract',
    // That is also the most a retry of that attempt can cost, as the page says.
    limit:job.coinCap===undefined?undefined:Math.max(0,Math.min(job.coinCap-(job.coins??0),tier===job.tier?Infinity:buildCeiling(job.tier!)))}
  const result=reserve(db,owner,request,user.allowance??policy(db).defaultAllowance,now,
    kind==='review'||kind==='design'||kind==='contract'?'creativeDiscuss':covered?'creativeRecovery':'creative',unlimitedFor(db,env,owner),false,sized)
  if(!result.ok){
    if(result.status!==409)return stop(db,owner,job,now,result.error)
    // Another request from this account is still open, such as artwork or a
    // cancelled build. Its lease always expires, so look again in a moment.
    save(db,owner,job,now)
    db.exec('UPDATE cloud_builds SET due=? WHERE id=? AND owner=?',now+5000,job.id,owner)
    return
  }
  const previewEdit=kind==='build'&&!!job.editing&&job.mode==='autonomous'&&!!job.inferredPlan&&!job.engine&&
    !job.index&&!job.pauseRequested&&!job.playableVersion&&!job.fragment&&!job.recovery&&!job.guidance||undefined
  const task:CloudTask={kind,budget:kind==='review'?undefined:left,tier:kind==='review'?undefined:tier,rich:job.rich,prompt:job.prompt,index:job.index,format:job.format,design:workingDesign(job),memory:job.memory,
    directionPrior:job.directionFix?original?.creative:undefined,
    editBase:kind==='verify'&&job.editSourceVersion?original:undefined,
    previewEdit,quick:previewEdit&&job.quick,small:previewEdit&&job.small,
    priorRequests:kind==='design'||kind==='build'||kind==='repair'||job.editSourceVersion?job.priorRequests:undefined,
    inferredPlan:job.inferredPlan,editing:job.editing,verificationOnly:checking||undefined,
    allowFinalReplay:canReplayFinal(job)||undefined,
    preview:kind==='build'&&job.mode==='autonomous'&&!!job.inferredPlan&&!job.engine&&
      !job.projectId&&!job.index&&!job.pauseRequested,
    deferMechanics:kind==='design'&&!job.projectId&&!job.engine&&!!job.inferredPlan&&!job.revision,
    autoRoute:kind==='design'&&!!job.autoRoute&&!job.revision,
    directorBrief:kind==='review'?undefined:job.directorBrief,
    witnesses:kind==='repair'?job.draft?.witnesses:kind==='build'?job.witnesses:undefined,
    openItems:kind==='build'&&job.index&&!job.engine?openNotes(job.milestones.at(-1)?.issues):undefined,
    runtimeRepair:kind==='repair'?job.runtimeRepair:undefined,
    sampleAgain:kind==='review'&&job.resampled,
    browserOnly:kind==='review'&&job.browserOnly||undefined,
    responseProbe:kind==='review'?job.draft?.responseProbe:undefined,
    revision:job.revision,repair:kind==='repair'?job.retryFeedback:undefined,
    recovery:kind==='build'?rebuildNote(job):undefined,
    // Only a measured failure can retry the compact compiler. A capability
    // mismatch or the alternative strategy must go to the full engine.
    retryAssembly:kind==='build'&&!base&&!!job.design?.assembly&&!!job.diagnostic&&job.progress?.strategy==='targeted',
    engine:job.engine,base:kind==='review'||kind==='repair'||kind==='verify'?job.draft?.config:kind==='contract'?undefined:base?.config,
    art:job.engine==='runner'?(kind==='review'||kind==='repair'?job.draft?.art:base?.art):undefined}
  if(kind==='review'&&job.projectId){
    const {artwork,kit,art}=JSON.parse(db.exec<{contents:string}>(
      'SELECT contents FROM revisions WHERE project=? AND version=?',job.projectId,job.version).one().contents) as Draft
    // The check plays a match. Pictures of heroes belong to the screen before it, and the service that looks knows nothing about them.
    task.appearance={artwork:artwork&&Object.fromEntries(Object.entries(artwork).filter(([slot])=>!isHeroSlot(slot))),kit}
    if(job.engine==='runner'&&job.draft?.art===undefined)task.art=art
  }
  if(kind==='design'){
    job.plannerModel=plannerModel(task)
    if(job.plannerModel==='gpt-5.4-nano')
      db.exec("UPDATE ai_usage SET model=?,rates=? WHERE id=? AND finished IS NULL",job.plannerModel,'2026-12-27',request)
  }
  job.calls++
  if(kind==='verify')job.verificationCalls=(job.verificationCalls??0)+1
  delete job.manualRun
  if(kind==='build'){
    job.stepStarted??=now
    if(task.recovery)job.repairs++
  }
  if(kind==='repair'||kind==='contract')job.repairs++
  save(db,owner,job,now,request,sized&&Math.max(200000,jobWindow(sized)+35000))
  return {id:job.id,owner,request,task,automatic}
}

// Notes that the last review left on the game, without the lines that Studio
// adds to every report. The next step is the time to settle them.
function openNotes(issues?:string[]){
  const notes=issues?.filter(issue=>!/^(?:Specialist · |Simulation$|Review coverage$|Requirement \d)/.test(issue)).slice(0,4)
  return notes?.length?notes:undefined
}
// A complex order on a tested base: the base first, then its own systems.
const declines=(error?:string)=>!!error&&/needs custom mechanics/.test(error)
const baseSteps=(design?:GameDesign)=>!!design?.assembly&&design.assembly!=='lanePursuit'&&design.steps.length===2
function validPreview(candidate:Candidate){
  const p=candidate.playtest,sample=candidate.responseProbe
  return candidate.provisional===true&&!candidate.needsChallengeRepair&&p?.status==='partial'&&
    Number.isSafeInteger(p.runs)&&p.runs>=3&&Number.isSafeInteger(p.ticks)&&p.ticks>0&&
    Array.isArray(p.checks)&&p.checks.some(c=>c.origin==='proof'&&c.requirement==='Visual response'&&
      c.status==='matched'&&text(c.evidence,1000))&&sample&&text(sample.actions,200)&&
    Number.isSafeInteger(sample.tick)&&sample.tick>=4&&sample.tick<=600
}

function validSimulation(candidate:Candidate,job:Job,plan:GameDesign){
  const p=candidate.playtest
  return p&&(p.status==='passed'||p.status==='partial')&&Number.isSafeInteger(p.runs)&&p.runs>0&&
    Number.isSafeInteger(p.ticks)&&p.ticks>0&&Array.isArray(p.checks)&&
    (!p.combination||Array.isArray(p.combination.tests)&&p.combination.tests.every(t=>t.passed===true))&&
    (!plan.steps.slice(0,job.index+1).some(s=>s.check==='win')||p.won===true)
}
// Called inside finish's transaction, after rechecking ownership and the exact base version.
// A browser-approved repair may append a revision. Reviewing the same bytes never does.
function checkpoint(db:SqlStorage,owner:string,job:Job,draft:Candidate) {
  const {config}=draft
  const previous=job.projectId?JSON.parse(db.exec<{contents:string}>(
    'SELECT contents FROM revisions WHERE project=? AND version=?',job.projectId,job.version).one().contents) as Draft:undefined
  const art=job.engine==='runner'?(draft.art===undefined?previous?.art:draft.art??undefined):undefined
  if(previous&&(job.playableVersion===job.version||verificationStep(job)||draft.replayedBase)&&previous.art===art&&
      JSON.stringify(previous.config)===JSON.stringify(config))return job.projectId
  if(draft.replayedBase)return
  const design=job.design!
  const snapshot:Draft={title:(previous?.title||design.title).slice(0,60),
    description:previous?.description??('description' in config?config.description:design.concept.replace(/[<>]/g,'')).slice(0,180),
    art,config,prompt:previous?.prompt??job.prompt,artwork:previous?.artwork&&retainedArtwork(config,previous.artwork),kit:previous?.kit}
  const project=job.projectId??crypto.randomUUID()
  if(job.chatThread&&!ownsBuildThread(db,owner,job.chatThread,job.id))return
  const result=games(db,'POST',job.projectId?'/api/games/'+project:'/api/games',
    {version:job.version,draft:snapshot},owner,false,project)
  if(!result.ok)return
  if(!job.playableVersion)job.stepBase=job.version
  job.version++
  recordDirection(db,project,job.version,job.prompt)
  job.projectId=project
  if(job.chatThread){
    commitBuildChat(db,owner,job.chatThread,project,job.prompt,job.version)
    delete job.chatThread
  }
  pruneChangedRecoveries(db,owner)
  return project
}

function finish(db:SqlStorage,ticket:Ticket,output:TaskOutput,usage:StudioUsage|null,now:number){
  const {request,owner,id,task}=ticket
  const billed=settle(db,request,!output.error,usage,now)
  const row=db.exec<Row>('SELECT owner,data,request FROM cloud_builds WHERE id=? AND owner=?',id,owner).toArray()[0]
  if(!row)return
  const job=JSON.parse(row.data) as Job
  if(billed){
    job.costMicros+=billed.costMicros
    if(billed.coins){
      job.coins=(job.coins??0)+billed.coins
      if(task.kind!=='design')job.stepPaid=[...job.stepPaid??[],{request,coins:billed.coins}]
    }
    if(billed.models&&task.kind!=='review')
      job.models=[...new Set([...job.models??[],...billed.models.map(m=>m.model.replace(':long',''))])].slice(-6)
    if(ticket.automatic)job.automaticCostMicros=(job.automaticCostMicros??0)+billed.costMicros
    // An answer that only declined a base is no build. The first program after
    // it is what later repairs are measured against.
    if(task.kind==='build'&&billed.costMicros>0&&(!ticket.automatic||job.declined)&&!declines(output.error)){
      job.recoveryCost??={basis:billed.costMicros,start:job.automaticCostMicros??0}
      delete job.declined
    }else if(task.kind==='build'&&!job.recoveryCost&&declines(output.error))job.declined=true
  }
  else job.unknown++
  if(job.status==='cancelled')return save(db,owner,job,now)
  if(row.request!==request||job.status!=='running')return
  const giveBack=(reason:string,diagnosis?:BuildDiagnosis)=>{
    // The coins of a whole step can already be back.
    if(billed?.coins&&(task.kind==='design'||job.stepPaid?.some(paid=>paid.request===request))){
      refund(db,request)
      job.coins!-=billed.coins
      job.stepPaid=job.stepPaid?.filter(paid=>paid.request!==request)
    }
    return stop(db,owner,job,now,reason,diagnosis,diagnosis===output.diagnosis?output.checkDetail:undefined)
  }
  if(!billed&&!output.error)return giveBack('The provider did not confirm usage. Check usage before retrying.')
  if(!available(db,owner)||policy(db).paused)return giveBack('Cloud builds are paused.')
  const current=getBase(db,owner,job.projectId,job.version)
  if(current instanceof Response)
    return giveBack('Your draft changed while building. Open the latest version. No changes were overwritten.')
  // Nothing after this point is the creator's doing. A step that ends here was
  // not confirmed, so it is free and its running game is kept for the creator.
  const reject=(reason:string,diagnosis?:BuildDiagnosis)=>{
    const own=job.fragment?undefined:output.draft??(diagnosis==='unverified'?output.candidate:undefined)
    saveDraft(db,owner,job,own??job.spare,current)
    // A draft that already went on without its measurement waits for the creator now.
    const tried=!!job.unproven
    leaveUnproven(db,job,job.unproven?.reason??(diagnosis===output.diagnosis&&output.checkDetail||reason))
    if(!tried&&(diagnosis==='unverified'||diagnosis==='evaluator'||diagnosis==='budget')&&carryOn(job)){
      recordCheck(job,'unverified',reason)
      return save(db,owner,job,now)
    }
    if(diagnosis&&diagnosis!=='service'&&finishWithout(db,owner,job,reason,now))return save(db,owner,job,now)
    return giveBack(reason,diagnosis)
  }
  if(output.error){
    const reason=output.error.slice(0,400)
    // The quick way was too small for this wish. Plan it like any other change.
    if((task.quick||task.small)&&output.rebuild===true&&billed){
      if(billed.coins){
        refund(db,request)
        job.coins!-=billed.coins
      }
      delete job.quick;delete job.small;delete job.design;delete job.stepStarted;delete job.stepPaid;delete job.recoveryCost
      job.phase='design'
      return save(db,owner,job,now)
    }
    // A failed measurement is never a reason to replace the playable
    // version, even if an older worker also sent a generic rebuild flag.
    if(output.diagnosis&&output.diagnosis!=='gameplay'&&output.diagnosis!=='implementation'&&output.diagnosis!=='presentation')
      return reject(reason,output.diagnosis)
    if(!task.verificationOnly&&!job.directionFix&&(task.kind==='build'||task.kind==='repair'||task.kind==='verify')&&output.rebuild===true&&billed){
      const phase=job.phase
      // A later attempt can end with nothing. Remember that this one runs.
      if(output.draft&&!job.playableVersion&&!job.fragment)job.spare=output.draft
      if(scheduleRecovery(job,reason,output.diagnostic,output.outputLimit)){
        recordCheck(job,output.diagnosis??'implementation',reason,phase)
        return save(db,owner,job,now)
      }
    }
    if(output.rebuild&&job.recovery)job.recovery.reason=reason
    // Nothing measured failed, so do not call it a defect of the build.
    return reject(reason,reviewOpinion(output.diagnostic)?'unverified':output.diagnosis??(output.rebuild?'implementation':'service'))
  }
  if(task.kind==='design'){
    if(!isGameDesign(output.design)||(job.engine&&!nativePlan(job.engine,output.design))||(job.format!=='auto'&&job.format!==output.design.format))
      return reject('The proposed design was incomplete. Retry planning.')
    if(output.design.engine){
      if(!task.autoRoute||task.base||job.engine||!isDedicated(output.design.engine)||!nativePlan(output.design.engine,output.design))
        return reject('The proposed engine does not match the request.')
      job.engine=output.design.engine
      job.format=nativeDimension(job.engine)
    }
    if(output.pendingMechanics&&(!task.deferMechanics||job.engine||output.design.mechanics))
      return reject('The original requirements could not be confirmed.')
    job.pendingMechanics=output.pendingMechanics
    job.design=output.design
    // The plan can show more work than the request did. Choose a larger model
    // when the creator still approves the plan, or when there is no price.
    if(job.tier&&(job.coinCap===undefined||job.mode==='professional')){
      const wanted=higher(job.tier,planComplexity(output.design))
      const tier=job.coinCap===undefined?wanted:affordable(wanted,balance(db,owner,now),buildCeiling)??job.tier
      if(tier!==job.tier&&higher(tier,job.tier)===tier){
        job.tier=tier
        if(job.coinCap!==undefined)job.coinCap=gameCeiling(tier)
      }
      if(wanted===job.tier)delete job.wantedTier
      else job.wantedTier=wanted
    }
    delete job.autoRoute
    job.phase='build';delete job.revision
    if(job.mode==='professional'||job.pauseRequested||output.design.architecture?.conflicts.length)job.status='ready'
    if(output.design.architecture?.conflicts.length)job.diagnosis='clarification'
    delete job.pauseRequested
  }else if(task.kind==='contract'){
    // This worker may attach new checks only. Never let it revise the
    // creator's request, plan, files or the expected outcome.
    const mechanics=output.design?.mechanics
    if(!job.pendingMechanics||!job.design||!isGameDesign(output.design)||!mechanics?.length||
       !mechanics.every(m=>job.prompt.includes(m.quote))||
       JSON.stringify({...output.design,mechanics:undefined})!==JSON.stringify({...job.design,mechanics:undefined})||
       !isGameDesign({...job.design,mechanics}))return reject('Could not confirm the gameplay checks. The playable preview is safe.')
    job.design={...job.design,mechanics}
    delete job.pendingMechanics
    job.phase='verify'
  }else if(task.kind==='build'||task.kind==='repair'||task.kind==='verify'){
    const candidate=output.candidate
    const editPreview=task.previewEdit&&task.editing&&current&&task.kind==='build'&&task.index===0&&
      job.projectId&&!job.playableVersion&&job.mode==='autonomous'&&task.inferredPlan
    // The own systems of a base game. The test player of that base has already
    // won with them and lost without playing, so only the browser is left.
    const own=!!candidate?.autoplay?.base&&candidate.autoplay.verdict==='clean'&&baseSteps(job.design)&&job.index===1&&!!current
    if(!candidate?.config||!job.design||!task.design||!isDesignMemory(candidate.memory)||candidate.memory.format!==job.design.format||
       (candidate.provisional!==undefined?(!(own||editPreview||task.preview&&!job.projectId)||task.kind!=='build'&&!own||job.engine||!validPreview(candidate)):
         !validSimulation(candidate,job,task.design)))
      return reject('Simulation did not confirm a playable step.')
    if(job.engine){
      const proof=candidate.playtest.checks
      if(dedicatedEngine(candidate.config)!==job.engine||!nativePlan(job.engine,job.design)||
        !proof.some(c=>c.origin==='proof'&&c.status==='matched'&&text(c.evidence,1000))||
        !proof.some(c=>c.origin==='specialist'&&c.requirement==='Specialist · qa'&&c.status==='matched'&&text(c.evidence,1000)))
        return reject('The game engine or measured gameplay checks did not match the plan.')
    }else if(!('creative' in candidate.config)||candidate.config.creative?.format!==job.design.format||candidate.config.creative.studio)
      return reject('Simulation did not confirm a playable step.')
    else if(job.editing&&current&&'creative' in current.config&&current.config.creative){
      // Include recovery and old generator workers during a rolling deploy.
      // An AI patch is never allowed to erase a saved input mapping.
      const prior=task.editBase?.creative??current.config.creative
      if(candidate.provisional&&JSON.stringify(prior.scripts)===JSON.stringify(candidate.config.creative.scripts))
        return reject('The edit did not change the game files. The current version is safe.','implementation')
      const keyboard=candidate.config.creative.keyboard
      if(prior.keyboard?.horizontal!==keyboard?.horizontal||prior.keyboard?.vertical!==keyboard?.vertical)
        return reject('The proposed change would remove the saved keyboard settings. Your draft is unchanged.')
      const violation=editViolation(job.prompt,prior,candidate.config.creative)
      if(violation)return reject(violation)
      // An AI service from before a new model does not know its name and drops the choice.
      candidate.config.creative=keepModels(candidate.config.creative,prior)
    }
    if(candidate.replayedBase&&(!task.allowFinalReplay||task.kind!=='build'||candidate.provisional||
      candidate.needsChallengeRepair||!current||verifiedVersion(db,job.projectId!)!==job.version||
      JSON.stringify(current.config)!==JSON.stringify(candidate.config)))
      return reject('The saved draft did not match the final replay.')
    if(candidate.provisional||job.pendingMechanics){
      if(job.pendingMechanics&&(!task.inferredPlan||job.projectId||job.engine||task.kind!=='build'))
        return reject('The required gameplay checks could not be confirmed.')
      // Separate committed transaction before any semantic review or repair.
      // Neither simulation nor browser approvals can be earned by this receipt.
      const sourceVersion=job.version
      // A repair stays out of the way until the browser has seen it.
      if(own&&task.kind==='repair'){
        if(JSON.stringify(candidate.config)===JSON.stringify(task.base))
          return reject('The repair repeated the same playable draft. Your saved game is unchanged.')
        job.draft={...candidate,provisional:undefined}
        job.browserOnly=true
        job.phase='review'
        job.repairs+=candidate.playtest.repairCount??Number(candidate.playtest.repaired)
        return save(db,owner,job,now)
      }
      const project=checkpoint(db,owner,job,candidate)
      if(!project)return reject('Could not save the playable draft. Check project capacity and version.')
      if(job.editing)job.editSourceVersion=sourceVersion
      requireReview(db,project,job.version)
      job.playableVersion=job.version
      // In a measured batch, paid checks after this point used a third of the
      // money and improved 3 of 76 games. The automatic player has tried this
      // one, so a paid repair needs a defect that the browser can show. A
      // complex game keeps its included AI check.
      const finished=!!candidate.autoplay?.base&&baseSteps(job.design)
      if(candidate.autoplay&&(task.quick||task.small||!editPreview&&(finished||!job.rich&&job.design.steps.length===1))){
        job.draft={...candidate,provisional:undefined}
        job.browserOnly=true
        delete job.pendingMechanics
        job.phase='review'
      }else{
        job.draft={...candidate,provisional:true}
        job.phase=job.pendingMechanics?'contract':'verify'
      }
      job.repairs+=candidate.playtest.repairCount??Number(candidate.playtest.repaired)
      job.firstPlayable??={version:job.version,elapsedMs:now-job.created,repairs:job.repairs,costMicros:job.costMicros,early:true}
      return save(db,owner,job,now)
    }
    const pendingChallenge=candidate.needsChallengeRepair===true
    if(pendingChallenge&&(job.fragment||job.engine||job.index!==0||job.projectId||task.kind!=='build'||
        !job.design.steps[0].proofs?.some(p=>p.effect==='survive')||
        !candidate.playtest.checks.some(c=>c.origin==='proof'&&c.status==='unverified')))
      return reject('The challenge still needs a verified replay. Your saved draft is unchanged.')
    // During a rolling deploy an older generator must not silently skip new checks.
    if(!job.engine)for(const [step,item] of task.design.steps.slice(0,job.index+1).entries()){
      if(requiredProofs(item).some(({effect,control},proof)=>effect!=='manual'&&
         !(pendingChallenge&&(effect==='survive'||effect==='won'&&control==='any'&&candidate.playtest.won))&&
         !candidate.witnesses?.some(w=>w.step===step&&w.proof===proof&&text(w.actions,200))))
        return reject('The build did not return replay evidence for a required control. Your previous draft is safe.','unverified')
    }
    if(!job.engine&&task.inferredPlan&&job.index===task.design.steps.length-1){
      const final=task.design.steps[job.index]
      const measured=(name:string)=>candidate.playtest.checks.some(c=>
        c.origin==='proof'&&c.requirement===name&&c.status==='matched'&&text(c.evidence,1000))
      // A semantic match, browser frames and one victory cannot substitute
      // for a missing negative control or a distinct defeat path.
      if(task.design.mechanics?.some(({effect},i)=>!measured('Mechanic '+(i+1)+' · '+effect)))
        return reject('The final verification is missing independent mechanic evidence. Your previous draft is safe.','unverified')
      const sample=candidate.responseProbe
      if(!measured('Prompt coverage')||final.check==='win'&&!measured('Repeatable victory')||
          final.check!=='play'&&(!measured('Visual response')||!sample||!text(sample.actions,200)||
            !Number.isSafeInteger(sample.tick)||sample.tick<1||sample.tick>600))
        return reject('The final verification is missing evidence for the request, victory or controls. Your previous draft is safe.','unverified')
    }
    // Do not pay for another browser review of the same rejected game. A
    // missing challenge proof can be fixed with new evidence alone.
    if(task.kind!=='verify'&&(job.playableVersion===job.version||job.draft?.replayedBase)&&!job.draft?.needsChallengeRepair&&
       (job.engine!=='runner'||candidate.art===undefined||(candidate.art??null)===(task.art??null))&&
       JSON.stringify(candidate.config)===JSON.stringify(task.base))
      return reject('The repair repeated the same playable draft. Your saved game is unchanged.')
    // Expose the simulated game immediately. Repairs remain isolated until their
    // own browser pass, so an incomplete repair cannot displace a playable draft.
    if(!job.playableVersion&&!verificationStep(job)&&!candidate.replayedBase&&!job.draft?.replayedBase){
      const project=checkpoint(db,owner,job,candidate)
      if(!project)return reject('Could not save the playable draft. Check project capacity and version.')
      requireReview(db,project,job.version)
      job.playableVersion=job.version
    }
    delete job.resampled
    job.draft=candidate
    if(pendingChallenge){
      job.phase='repair'
      job.runtimeRepair=true
      job.review='The controls work. Checking whether the player can avoid defeat.'
      job.retryFeedback='The playable prototype did not demonstrate a real loss when the defensive action was omitted. Repair gameplay and drawing together. From spawn, idle must lose through the actual hazard before reaching the goal. Supply an active path through the hazard that survives and reaches the requested goal. Keep existing control checks and use the same coordinates for actors, collisions and the finish line.'
    }else job.phase='review'
    job.repairs+=candidate.playtest.repairCount??Number(candidate.playtest.repaired)
    job.firstPlayable??={version:job.version,elapsedMs:now-job.created,repairs:job.repairs,costMicros:job.costMicros,early:false}
  }else{
    const {draft,design}=job
    const visual=output.visual
    if(!draft||!design||draft.provisional||draft.needsChallengeRepair)return reject('Missing checkpoint. Start again from your last saved game.')
    // A known pre-model browser failure may be retried once. Never replay an
    // ambiguous paid request, a quota failure, or an explicit gameplay failure.
    if(visual?.status==='unverified'&&visual.reason==='capture'&&visual.providerAttempted===false&&
       visual.frames===0&&usage?.inputTokens===0&&usage.outputTokens===0&&!job.resampled&&
       !/busy|quota|limit|denied|unauthori/i.test(visual.summary)){
      job.resampled=true
      recordCheck(job,'service','The first browser session ended before recording input. Retrying the same files once.')
      job.review='The browser session was interrupted. Trying a new session with the same draft.'
      return save(db,owner,job,now)
    }
    if(visual?.reason==='uncertain'&&visual.status==='unverified'&&visual.frames>=2){
      if(!job.resampled){
        recordCheck(job,'unverified',visual.summary||'The first sample was inconclusive. Rechecking this version once.')
        job.resampled=true
        job.review='The first view was inconclusive. Checking a second input sequence.'
        return save(db,owner,job,now)
      }
      return reject('The visual review was inconclusive. Retry the review to keep the same playable candidate. '+visual.summary,'unverified')
    }
    if(!visual||visual.status==='unverified'||!Number.isSafeInteger(visual.frames)||visual.frames<2||
        !text(visual.summary,1200)||!Array.isArray(visual.issues))
      return reject(visual?.summary||visual?.reason||'No browser evidence was returned. Retry this review.',
        visual?.reason==='capture'||visual?.reason==='provider'||visual?.reason==='timeout'?'service':'evaluator')
    if(job.directionFix&&(!validDirectionEvidence(visual.browser)||visual.status!=='passed'||visual.providerAttempted!==false))
      return reject('The browser did not confirm both directions against the previous version. Your preview is still available.','unverified')
    if(visual.status==='passed'&&!isBrowserEvidence(visual.browser,draft.config,visual.frames,draft.responseProbe))
      return reject('The player did not return verified browser frames. Retry this review to keep the same draft.','unverified')
    if(visual.status==='passed'&&!job.engine&&!job.directionFix&&job.index===design.steps.length-1){
      const expected='kind' in draft.config&&testedPoses(draft.config.creative)?undefined:
        actionAnimation(task.prompt,draft.responseProbe,task.sampleAgain)
      const measured=visual.browser?.animation
      if(expected&&(!measured||measured.actions!==expected.actions||!text(measured.observation,200)||
        JSON.stringify(measured.ticks)!==JSON.stringify(expected.ticks)))
        return reject('The requested animation needs a comparison against idle. The saved draft is safe.','unverified')
    }
    job.review=visual.summary
    // The test player has already won a new game of a tested base, or one with a small
    // change, and lost it without playing. A single look that disagrees becomes a note. It is no reason to pay for
    // a repair, which would only replace tested parts with new ones.
    const doubt=visual.status==='repair'&&visual.reason!=='runtime'&&!!draft.autoplay?.base&&!job.index&&(!job.editing||!!job.small)&&!job.engine
    if(doubt)job.unproven={version:job.version,base:job.stepBase??0,step:job.index,reason:visual.summary.slice(0,400)}
    if(visual.status==='repair'&&!doubt){
      // A gameplay repair (including a missing hazard proof) has not used
      // the art pass. Allow that one-way transition, never alternate forever.
      const runtime=visual.reason==='runtime'
      const allowArtwork=job.mode==='autonomous'&&job.runtimeRepair&&!runtime&&!job.pauseRequested
      const already=!!job.retryFeedback&&!allowArtwork
      job.runtimeRepair=runtime
      job.retryFeedback=[visual.summary,...visual.issues].join('\n').slice(0,1400)
      if(already||repeatedReview(job,runtime,job.retryFeedback)){
        job.fault='visual'
        return reject('The visual review still found a problem. '+job.retryFeedback.slice(0,300),runtime?'gameplay':'presentation')
      }
      recordCheck(job,runtime?'gameplay':'presentation',visual.summary)
      delete job.browserOnly
      job.phase='repair'
    }else if((doubt||visual.status==='passed')&&job.unproven){
      const summary=job.unproven.reason
      keepDraft(db,job,now)
      job.milestones.at(-1)!.frames=visual.frames
      job.review=summary
      if(job.index<design.steps.length)job.status='running'
    }else if(visual.status==='passed'){
      const {playtest,memory}=draft
      const checking=(verificationStep(job)||draft.replayedBase)&&job.version
      const project=checkpoint(db,owner,job,draft)
      if(!project)return reject('Could not save the validated draft. Check project capacity and version.')
      job.memory=memory;job.witnesses=draft.witnesses
      markVerified(db,project,job.version)
      delete job.playableVersion;delete job.stepPaid;delete job.stepBase
      job.verifiedVersion=job.version
      db.exec('INSERT OR REPLACE INTO design_memory(project,version,data) VALUES(?,?,?)',project,job.version,JSON.stringify(memory))
      if(job.fragment){
        // The smaller behavior passed in the browser. It is playable now,
        // but it cannot earn a full milestone or satisfy any parent proof.
        job.witnesses=draft.witnesses?.filter(w=>w.step<job.index)
        finishFragment(job)
        delete job.draft;delete job.retryFeedback;delete job.runtimeRepair;delete job.resampled
        job.phase='build'
        if(job.pauseRequested){job.status='ready';delete job.pauseRequested}
        return save(db,owner,job,now)
      }
      if(visual.browser?.response&&draft.responseProbe){
        const {pixels,tick}=visual.browser.response
        playtest.checks.push({origin:'proof',status:'matched',requirement:'Browser response',
          evidence:pixels+' playfield pixels differed from idle at tick '+tick+' using '+draft.responseProbe.actions+'.'})
      }
      if(visual.browser?.animation)playtest.checks.push({origin:'proof',status:'matched',
        requirement:'Animation vs idle',evidence:visual.browser.animation.observation})
      // A wish that the arena could not carry out comes with a reason. No look at the game can settle it.
      const open=playtest.checks.filter(c=>c.status==='unverified'),undone=open.filter(c=>reasons.has(c.evidence))
      const issues=[...visual.issues,...open.filter(c=>!undone.includes(c)).map(c=>c.requirement)]
      job.milestones.push({title:design.steps[job.index].title,version:job.version,
        ...(checking===job.version?{verificationOnly:true}:{}),
        repaired:!!job.retryFeedback||draft.repaired||!!job.recovery||!!job.guidance||(!job.index&&!!job.firstPlayable?.repairs),rebuilds:job.recovery?.attempt,
        intermediateVersion:job.intermediateVersion,
        browserMs:visual.browserMs,browser:visual.browser,balance:draft.balance,
        evidence:playtest.checks.filter(c=>c.origin==='specialist'||c.origin==='proof'||c.origin==='creator').map(c=>({
          role:c.requirement.replace(/^Specialist · /,''),passed:c.status==='matched',note:c.evidence.slice(0,c.requirement.startsWith('Mechanic ')?700:300)
        })),
        frames:visual.frames,summary:visual.summary,ticks:playtest.ticks,runs:playtest.runs,won:playtest.won,
        issueCount:issues.length,issues:issues.slice(0,12),
        ...(undone.length?{undone:undone.slice(0,12).map(c=>({want:c.requirement.slice(0,90),why:c.evidence}))}:{}),
        elapsedMs:now-(job.stepStarted??now)})
      finishStep(job)
      if(job.index===design.steps.length)job.status='complete'
      else if(job.mode==='professional'||job.pauseRequested)job.status='ready'
      delete job.pauseRequested
    }else return reject('The review did not pass. Check the game in Studio.')
  }
  save(db,owner,job,now)
}

// Claim a bounded batch before awaiting any provider. Unique running slots
// ensure each ticket belongs to a different creator. A delayed account can
// never be issued two parallel calls or silently consume someone else's turn.
export async function advanceQueue(storage:DurableObjectStorage,env:CloudEnv,schedule:()=>Promise<void>){
  const due=storage.sql.exec<{n:number}>("SELECT COUNT(1) n FROM (SELECT id FROM cloud_builds WHERE due<=? LIMIT 3)",Date.now()).one().n
  if(!due)return
  const attempts=await Promise.allSettled(Array.from({length:due},()=>advanceBuild(storage,env,schedule)))
  if(attempts.some(r=>r.status==='rejected'))throw Error('Cloud build dispatch could not finish.')
}

// One phase per ticket. No cookies, credentials, account data or ownership
// decisions travel with the project. Re-read ownership before each commit.
export async function advanceBuild(storage:DurableObjectStorage,env:CloudEnv,schedule:()=>Promise<void>,waiting?:WaitingCreator){
  const db=storage.sql
  const ticket=storage.transactionSync(()=>claim(db,Date.now(),env,waiting))
  if(!ticket)return
  await schedule()
  let output:TaskOutput={error:'The build was interrupted. Check usage before retrying.'}
  let usage:StudioUsage|null=null
  try{
    // Send the tested revision's own assets only for the isolated browser run.
    // Asset bytes never go into job history or an OpenAI text prompt.
    if(ticket.task.kind==='review'&&ticket.task.appearance?.artwork){
      const art=ticket.task.appearance.artwork
      try{
        if(!ownsArtwork(storage.sql,ticket.owner,art))throw Error()
        const files:Record<string,string>={}
        let total=0
        // Hero pictures stay out: the page draws the costume instead, and thirty of them would not fit.
        for(const id of new Set(Object.entries(art).flatMap(([slot,id])=>id&&!isHeroSlot(slot)?[id]:[]))){
          const file=await fetchArtwork(storage.sql,ticket.owner,id,env.ART_BUCKET)
          if(!file.ok)throw Error()
          const data=new Uint8Array(await file.arrayBuffer())
          total+=data.length
          if(total>12*1024*1024)throw Error()
          let binary=''
          for(let i=0;i<data.length;i+=8192)binary+=String.fromCharCode(...data.subarray(i,i+8192))
          files[id]=btoa(binary)
        }
        ticket.task.files=files
      }catch{
        return storage.transactionSync(()=>finish(storage.sql,ticket,{error:'Could not load the current artwork for browser testing. Check the assets and retry the review.'},
          {inputTokens:0,cachedTokens:0,outputTokens:0},Date.now()))
      }
    }
    const response=await env.GENERATOR!.fetch(new Request('https://ai.internal/internal/cloud-build',{
      method:'POST',headers:{'Idempotency-Key':ticket.request,'Content-Type':'application/json'},
      body:JSON.stringify(ticket.task)
    }))
    const meter=response.headers.get('X-Jotcade-Metering')
    if(meter&&meter!=='unknown')usage=JSON.parse(meter)
    else if(!meter&&[400,409,413,415,429,503].includes(response.status))usage={inputTokens:0,outputTokens:0,cachedTokens:0}
    const data=await response.json() as TaskOutput
    if(response.ok&&data)output={...data,rebuild:false}
    else if(typeof data?.error==='string')output={error:data.error,rebuild:response.status===422&&data.rebuild===true,
      diagnosis:data.diagnosis===undefined?undefined:
        ['gameplay','implementation','presentation','unverified','evaluator','service','budget'].includes(data.diagnosis)?data.diagnosis:'service',
      draft:response.status>=422?data.draft:undefined,
      diagnostic:text(data.diagnostic,480)?data.diagnostic:undefined,outputLimit:data.outputLimit===true,
      checkDetail:text(data.checkDetail,450)?data.checkDetail:undefined}
  }catch{/* Do not blindly replay an interrupted provider call. */}
  storage.transactionSync(()=>finish(db,ticket,output,usage,Date.now()))
}
