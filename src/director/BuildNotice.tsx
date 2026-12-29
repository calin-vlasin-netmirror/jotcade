import {UserRequest} from '../UserRequest'
import {useCallback,useEffect,useMemo,useRef,useState,type MouseEvent} from 'react'
import {Cloud,Play,Sparkles,X} from 'lucide-react'
import type {BuildRecord} from './jobs'
import {api} from '../projects'

type Props={job:BuildRecord;change:(job:BuildRecord)=>void;open:()=>void;dismiss:()=>void;showing?:boolean;preview?:()=>void}
const phases={design:'Planning',build:'Building your game',contract:'Preparing checks',verify:'Testing gameplay',review:'Checking visuals',repair:'Repairing'}
const status={complete:'Draft ready',ready:'Plan ready',stopped:'Build paused',cancelled:'Stopped'}

type NoticeState={job?:BuildRecord;active:boolean}
const activeBuild=(job:BuildRecord)=>job.status==='running'||job.status==='ready'||job.status==='stopped'

export const diagnosisLabel={
  gameplay:'Gameplay issue reproduced',
  implementation:'Build issue',
  presentation:'Visual issue',
  evaluator:'Test issue',
  unverified:'Check inconclusive',
  service:'Service interruption',
  budget:'Spending limit',
  clarification:'Decision needed',
} satisfies Record<NonNullable<BuildRecord['diagnosis']>,string>

export function noModelCharge(job:BuildRecord){
  return !!job.directionFix&&job.costMicros===0&&job.unknown===0
}

/** The creator kept the current version although no check confirmed its last step. */
export function keptDraft(job:BuildRecord){
  const last=job.milestones.at(-1)
  return !!last?.unverified&&!last.left&&last.version===job.version
}
/** Parts of a large game that did not work out. The game was finished without them. */
export const leftOut=(job:BuildRecord)=>job.status==='complete'?job.milestones.filter(step=>step.left).map(step=>step.title):[]
export const confirmedSteps=(job:BuildRecord)=>job.index-job.milestones.filter(step=>step.unverified).length

/** Keep a request in the current chat while the server prepares its first save.
 * The persisted build turn takes over once the new project revision arrives. */
export function BuildTurn({job,saved,open}:{job:BuildRecord;saved:boolean;open:()=>void}){
  if(job.mode!=='autonomous'||job.status==='cancelled'||
    job.currentVersion!==undefined&&job.currentVersion!==job.version)return null
  const ready=job.status==='complete'&&!!job.version&&job.verifiedVersion===job.version
  const preview=playableDraft(job)
  const stopped=job.status==='stopped'
  const reported=job.directionFix
  const choice=stopped&&!!job.unproven,kept=keptDraft(job),left=leftOut(job)
  const action=ready?'Tested v'+job.version:
    choice?'Unverified draft v'+job.version:
    preview?'Private preview v'+preview.version:
    stopped?'Update paused':buildLabel(job)
  const direction=reported&&job.version>reported.baseVersion
  const message=choice?'Studio could not confirm this step. Play it, then keep it or go back.'+(job.coinCap===undefined?'':' It used no coins.'):
    preview&&kept?(job.status==='complete'?'You kept this version. No check confirmed its last step.':
      job.status==='running'?'Play now while Studio works on the next step.':'You kept this step. Open details to continue.'):
    stopped&&job.restored===job.version?'Your earlier version is back. Open details to try the step again.':
    ready&&left.length?'Your private game is ready to play. Left out: '+left.join(', ')+'. Ask for it here to try again.'+(job.coinCap===undefined?'':' It used no coins.'):
    ready?(direction?'Left and right now follow the on-screen direction.':'Your private game is ready to play.'):
    preview?(stopped?'You can play this version. Some checks are still open.':
      'Play now while checks continue in the background.'):
    stopped?(job.diagnosis?diagnosisLabel[job.diagnosis]+'. ':'')+'Open details to see what happened.':
    job.status==='ready'?'Review the plan to continue.':
    reported?'Checking both arrows in the browser.':job.design?.steps[job.index]?.title
  return <>
    {!saved&&<div className="turn user"><UserRequest text={job.prompt}/><small>Build request</small></div>}
    <div className="turn assistant build-turn">
      <div className="build-turn-head">
        <strong><Sparkles aria-hidden="true"/>Jotcade AI</strong>
        <button type="button" aria-haspopup="dialog" onClick={open}>Build details</button>
      </div>
      <div role="status">
        <b>{action}</b>
        {message&&<p dir="auto">{message}</p>}
        {direction&&!ready&&<small>Left and right updated from v{reported.baseVersion}.</small>}
        {noModelCharge(job)&&<small>No AI charge</small>}
      </div>
    </div>
  </>
}

// Session handles belong to one conversation. The account's last handle can
// indicate work in My builds, but cannot identify an untitled conversation.
export function noticeHandles(owner:string,thread:string,projectId?:string){
  const user=encodeURIComponent(owner)
  const key='jotcade.background.v1.'+user+'.'+thread
  const lastKey='jotcade.developer.v1.'+user
  function save(id:string,submitted=false){
    try{sessionStorage.setItem(key,id)}catch{/* Optional tab recovery. */}
    if(submitted)try{localStorage.setItem(lastKey,id)}catch{/* Optional cross-tab indicator. */}
  }
  async function restore(read:(id:string)=>Promise<BuildRecord>,serverJobId?:string):Promise<NoticeState|undefined>{
    let scoped:string|null=null,last:string|null=null
    try{scoped=sessionStorage.getItem(key)}catch{/* Storage can be disabled. */}
    if(!scoped)try{last=localStorage.getItem(lastKey)}catch{/* Optional. */}
    const id=(scoped!==''&&serverJobId)||scoped||last
    if(!id)return
    const build=await read(id)
    if(build.id!==id||build.status==='cancelled'||projectId&&build.projectId!==projectId)return
    // An empty session value explicitly dismissed this notice. It must
    // survive a reload without erasing a running job in another tab.
    const attach=!!scoped||scoped===null&&(!!projectId||!!serverJobId)
    return {job:attach?build:undefined,active:activeBuild(build)}
  }
  return {key,save,restore}
}

export function useBuildNotices(owner:string|undefined,thread:string,projectId:string|undefined,eligible:boolean,serverJobId?:string){
  const handles=useMemo(()=>owner&&eligible?noticeHandles(owner,thread,projectId):undefined,
    [owner,thread,projectId,eligible])
  const scope=handles?.key??''
  const [state,setState]=useState<NoticeState&{scope:string}>({scope,active:false})
  const generation=useRef(0)
  useEffect(()=>{
    const token=++generation.current
    setState(prev=>prev.scope===scope&&prev.job?.id===serverJobId?prev:{scope,active:false})
    if(!handles)return
    let timer:number,attempt=0
    const restore=async()=>{
      if(token!==generation.current)return
      try{
        const result=await handles.restore(async id=>
          (await api<{build:BuildRecord}>('/api/builds',{action:'status',id})).build,serverJobId)
        if(result&&token===generation.current)setState(prev=>
          prev.scope===scope&&prev.job&&prev.job.id===result.job?.id&&prev.job.seq>result.job.seq?prev:{...result,scope})
      }catch(error){
        if(token!==generation.current||attempt>=2||error instanceof Error&&'status' in error&&
          [401,403,404].includes(Number(error.status)))return
        timer=window.setTimeout(restore,1500*2**attempt++)
      }
    }
    void restore()
    return ()=>{generation.current++;window.clearTimeout(timer)}
  },[scope,handles,serverJobId])
  const cloudJob=scope&&state.scope===scope?state.job:undefined
  useEffect(()=>{
    // An inline preview can open its editor even after another conversation
    // changed the account's most recent build.
    if(!owner||projectId||!cloudJob?.projectId)return
    const project=noticeHandles(owner,cloudJob.projectId)
    try{if(sessionStorage.getItem(project.key)===null)project.save(cloudJob.id)}catch{/* Optional. */}
  },[owner,projectId,cloudJob?.projectId,cloudJob?.id])
  const setCloudActive=useCallback((active:boolean)=>{
    setState(prev=>prev.scope===scope&&prev.active!==active?{...prev,active}:prev)
  },[scope])
  const setCloudJob=useCallback((next:BuildRecord)=>{
    setState(prev=>prev.scope===scope&&prev.job?.id===next.id&&next.seq>=prev.job.seq?
      {scope,job:next,active:activeBuild(next)}:prev)
  },[scope])
  function track(next:BuildRecord|undefined,submitted=false){
    if(!handles)return
    // Browsing a past record in My builds is not a new submission.
    if(next&&!submitted&&next.id!==cloudJob?.id&&(!projectId||projectId!==next.projectId))return
    generation.current++
    handles.save(next?.id??'',submitted)
    setState(prev=>({scope,job:next,active:next?activeBuild(next):prev.scope===scope&&prev.active}))
  }
  return {cloudJob,cloudActive:state.scope===scope&&state.active,setCloudActive,setCloudJob,track,
    leaveCloud:()=>track(undefined)}
}

// The preview URL always opens the project's latest version, never an
// arbitrary revision. Do not label somebody's later edit as this simulation.
export function playableDraft(job:BuildRecord){
  const version=job.playableVersion??(keptDraft(job)?job.version:undefined)
  if(!job.projectId||!version||version!==job.version||version!==(job.currentVersion??job.version)||
    version===job.verifiedVersion)return
  return {version,href:'/studio/'+job.projectId+'#preview'}
}

// During later steps the current version may already be verified. Keep a
// direct preview available without labelling an untested revision as tested.
export function playDuringBuild(job:BuildRecord){
  const pending=playableDraft(job)
  if(pending)return {...pending,tested:false}
  if(job.status!=='running'&&job.status!=='stopped')return
  // Starting an edit can inherit a verified version from another build.
  // It is still available via Open draft, not a new result of this build.
  if(!job.index&&!job.progress&&!job.recovery&&job.restored!==job.version)return
  if(!job.projectId||!job.version||job.version!==job.verifiedVersion||
    (job.currentVersion!==undefined&&job.currentVersion!==job.version))return
  return {version:job.version,href:'/studio/'+job.projectId+'#preview',tested:true}
}

export function buildLabel(job:BuildRecord){
  if(job.currentVersion!==undefined&&job.currentVersion!==job.version)return 'Draft changed'
  if(job.status==='stopped'&&job.unproven)return 'Your decision needed'
  if(playableDraft(job)&&job.phase!=='design'&&job.phase!=='build'){
    if(job.status==='stopped')return job.phase==='repair'?'Repair paused':job.phase==='review'?'Review paused':'Checks paused'
    if(job.status==='running')return job.phase==='repair'?'Repairing in background':'Testing in background'
  }
  if(job.status==='ready'&&job.index>0)return 'Paused'
  if(job.status!=='running')return status[job.status]
  if(job.verificationOnly&&job.phase==='build')return 'Checking saved draft'
  if(job.phase==='build'&&job.progress){
    const {strategy,part,parts}=job.progress
    if(strategy==='split')return 'Building part '+part+' of '+parts
    if(strategy==='alternative')return 'Trying a new approach'
    return 'Repairing in background'
  }
  if(job.phase==='build'&&job.recovery)return 'Rebuilding'
  return phases[job.phase]
}

// Only poll a read. A dropped response must never trigger a second paid action.
export function useBuildStatus(job:BuildRecord|undefined,change:(job:BuildRecord)=>void,interval:number){
  const [problem,setProblem]=useState('')
  useEffect(()=>{
    setProblem('')
    if(!job||job.status!=='running')return
    let active=true,reading=false,timeout:number
    const poll=async()=>{
      if(!active||document.hidden||reading)return
      reading=true
      try{
        const {build}=await api<{build:BuildRecord}>('/api/builds',{action:'status',id:job.id})
        if(!active)return
        if(build.id!==job.id||build.seq<job.seq){timeout=window.setTimeout(poll,interval);return}
        setProblem('')
        if(build.seq>job.seq||build.status!==job.status||build.currentVersion!==job.currentVersion||build.projectId!==job.projectId||
          build.verifiedVersion!==job.verifiedVersion||build.playableVersion!==job.playableVersion)change(build)
        else timeout=window.setTimeout(poll,interval)
      }catch(error){
        if(!active)return
        if(error instanceof Error&&'status' in error&&[401,403,404].includes(Number(error.status))){
          setProblem(error.message)
          return
        }
        setProblem('Reconnecting…')
        timeout=window.setTimeout(poll,5000)
      }finally{reading=false}
    }
    const resume=()=>{
      window.clearTimeout(timeout)
      if(!document.hidden)void poll()
    }
    document.addEventListener('visibilitychange',resume)
    timeout=window.setTimeout(poll,interval)
    return ()=>{active=false;window.clearTimeout(timeout);document.removeEventListener('visibilitychange',resume)}
  },[job,change,interval])
  return problem
}

// A fragment-only navigation would keep the pre-build version in Studio.
export function openBuild(event:MouseEvent<HTMLAnchorElement>){
  if(event.button!==0||event.metaKey||event.altKey||event.ctrlKey||event.shiftKey||event.defaultPrevented)return
  const link=event.currentTarget
  if(link.pathname!==location.pathname)return
  event.preventDefault()
  window.history.replaceState(null,'',link.href)
  location.reload()
}

export function BuildNotice({job,change,open,dismiss,showing,preview}:Props){
  const problem=useBuildStatus(job,change,job.mode==='autonomous'&&!job.projectId?1000:2400)
  const playable=playDuringBuild(job)
  const stale=job.currentVersion!==undefined&&job.version!==job.currentVersion
  const label=!stale&&job.status==='running'&&job.pauseRequested?'Pausing after this step':buildLabel(job)
  const count=job.design&&confirmedSteps(job)+'/'+job.design.steps.length+' verified'
  function play(event:MouseEvent<HTMLAnchorElement>){
    if(!preview||event.button!==0||event.metaKey||event.altKey||event.ctrlKey||event.shiftKey)return openBuild(event)
    event.preventDefault()
    preview()
  }
  return <div className="flow-background" data-playable={!!playable&&!showing}>
    <button onClick={open}><Cloud aria-hidden="true"/><span role="status">{problem||label}
      {playable?<small>v{playable.version} {playable.tested?'tested':'saved'}{count&&' · '+count}</small>:!problem&&!stale&&count?' · '+count:''}</span></button>
    {playable&&!showing&&<a className="play-build" onClick={play} href={playable.href}><Play aria-hidden="true"/>Play draft</a>}
    {job.projectId&&job.verifiedVersion&&job.verifiedVersion!==(job.currentVersion??job.version)?
      <a onClick={openBuild} href={'/studio/'+job.projectId+'#versions'}>Tested v{job.verifiedVersion}</a>:
      !playable&&(!showing||stale)&&job.projectId&&(stale||job.index>0||job.verifiedVersion)&&
        <a onClick={play} href={'/studio/'+job.projectId+'#preview'}>{stale?'Open latest draft':'Open draft'}</a>}
    {(!job.projectId&&job.status==='running')?null:<button aria-label="Hide build status" title="Hide status. Any running build continues." onClick={dismiss}><X aria-hidden="true"/></button>}
  </div>
}
