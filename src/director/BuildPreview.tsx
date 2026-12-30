import {useEffect,useState} from 'react'
import {ArrowUpRight,Cloud,ShieldCheck} from 'lucide-react'
import {api,type Project} from '../projects'
import {openBuild,playableDraft} from './BuildNotice'
import type {BuildRecord} from './jobs'

// The project endpoint reads the latest version. Never present a subsequent
// manual edit (or the base of an edit job) as output from this build.
export function previewTarget(job?:BuildRecord){
  if(!job?.projectId||job.mode!=='autonomous'||!job.version||
    job.currentVersion!==undefined&&job.currentVersion!==job.version)return
  const verified=job.version===job.verifiedVersion
  if(job.restored!==job.version&&(verified?(!job.index&&!job.progress&&!job.recovery):!playableDraft(job)))return
  return {id:job.projectId,version:job.version,verified}
}

// Read only on version changes, not every poll. Keep the previous draft on
// screen while loading, and discard any in-flight read when play/edit starts.
export function useBuildPreview(job:BuildRecord|undefined,game:Project|undefined,hold:boolean,update?:(game:Project)=>void){
  const [snapshot,show]=useState<{jobId:string;game:Project}>()
  const jobId=job?.id
  const current=game??(!jobId||snapshot?.jobId===jobId?snapshot?.game:undefined)
  const target=previewTarget(job)
  // A professional build also becomes the active project on first save.
  // Binding its editor doesn't imply that it passed autonomous checks.
  const id=target?.id??(!game?job?.projectId:undefined)
  const version=target?.version??(!game?job?.currentVersion??job?.version:undefined)
  const refresh=!!game&&game.version===version&&!!game.reviewPending&&!!target?.verified
  const load=!hold&&(!game||!!update&&game.id===id)&&(!current||current.version<(version??0)||refresh)
  useEffect(()=>{
    if(!load||!jobId||!id||!version)return
    let active=true,timer:number,attempt=0
    const read=async()=>{
      try{
        const {game:next}=await api<{game:Project}>('/api/games/'+id)
        if(!active||next.id!==id||next.version!==version||refresh&&next.reviewPending)return
        if(update)update(next)
        else show({jobId,game:next})
      }catch(error){
        if(!active||error instanceof Error&&'status' in error&&[401,403,404].includes(Number(error.status)))return
        timer=window.setTimeout(read,Math.min(15000,1500*2**attempt++))
      }
    }
    void read()
    return ()=>{active=false;window.clearTimeout(timer)}
  },[jobId,id,version,load,refresh,update])
  return {saved:current,target}
}

export function BuildPreviewStatus({job,game,editor,open,load}:{
  job?:BuildRecord;game:Project;editor:boolean;open:()=>void;load?:()=>void
}){
  const verified=game.version===(job?.verifiedVersion??game.verifiedVersion)
  const kept=job?.milestones.find(step=>step.unverified&&!step.left&&step.version===game.version)
  const choice=job?.unproven?.version===game.version?'Not confirmed · Your decision':
    kept?kept.won?'Won · One check open':'Kept unverified':undefined
  const newer=previewTarget(job)
  const waiting=newer&&newer.version>game.version
  const paused=job?.status==='stopped'||job?.status==='ready'
  const message=waiting?'v'+newer.version+' ready when you finish':
    choice??(verified?paused?'Verified · Build paused':'Verified':
    paused?'Checks paused':job?.status==='cancelled'?'Checks incomplete':
    job?.phase==='repair'?'Repairing':'Checks pending')
  const Icon=verified?ShieldCheck:Cloud
  return <div className="build-preview-status" data-verified={verified}>
    <button onClick={open} aria-haspopup="dialog" title="View build details">
      <Icon aria-hidden="true"/><span role="status">Private v{game.version}{job&&' · '+message}</span>
    </button>
    {waiting&&load&&<button onClick={load}>Load v{newer.version} and keep text</button>}
    {editor&&<a onClick={openBuild} href={'/studio/'+game.id+'#preview'}>Open editor<ArrowUpRight aria-hidden="true"/></a>}
  </div>
}
