import {useEffect,useState} from 'react'
import {Modal} from '../ui'
import {api,type Project} from '../projects'
import type {Experiment} from '../optimization'
import type {CreativeProject} from './types'
import {proposal} from './improvement'

type Props={game:Project;project:CreativeProject;close:()=>void;preview:(p:CreativeProject)=>void;discuss:(s:string)=>void}
export default function Improve({game,project,close,preview,discuss}:Props){
  const [data,set]=useState<ReturnType<typeof proposal>>()
  const [error,fail]=useState(false)
  const release=game.live?.number,same=game.live?.version===game.version
  useEffect(()=>{
    let stop=false
    set(undefined);fail(false)
    if(release)void api<Experiment>('/api/games/insights',{action:'lab',project:game.id})
      .then(lab=>{if(!stop)set(proposal(project,lab,release,same))})
      .catch(()=>{if(!stop)fail(true)})
    return ()=>{stop=true}
  },[game.id,project,release,same])
  const patch=data?.patch
  return <Modal title={'Improve release '+release} close={close}>
    <div className="studio-diagnostic">
      {error?<p role="alert">Could not verify this release. Reopen Studio and try again.</p>:data?<>
        <div className="studio-figures">
          <span><b>{data.starts}</b>Starts</span><span><b>{data.verified}</b>Verified results</span><span><b>{data.wins}</b>Wins</span>
        </div>
        <p>{data.summary}</p>
        {!same&&<p>Your draft differs from this release. Automatic comparisons are paused.</p>}
        {patch&&<>
          <h3>Try a gentler setting</h3>
          <p>{patch.label} · {patch.from} → {patch.value} {patch.unit}</p>
          <small>{patch.warmup?'Opening check only. Test the full game before saving.':'Saved routes replayed on both versions.'}</small>
          {patch.rows.map((r,i)=><div key={i}><strong>{r.actions}</strong><p>Original · {r.before}</p><p>Proposed · {r.after}</p></div>)}
          {patch.next?<button className="primary" onClick={()=>patch.next&&preview(patch.next)}>Preview private change</button>:
            <p role="alert">A replay failed. This change is blocked.</p>}
        </>}
        {data.prompt&&<button className="outline" onClick={()=>discuss(data.prompt!)}>Use results in chat</button>}
        <small>These counts suggest what to try. A start can still be in progress. Your live release stays unchanged.</small>
      </>:<p role="status">Checking release and replaying controls…</p>}
    </div>
  </Modal>
}
