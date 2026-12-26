import {useEffect,useState} from 'react'
import {Timer} from 'lucide-react'
import {api} from '../projects'
import './time-trial.css'

type Result={code:string;lane:number;expires:number;results:{lane:number;ticks:number|null}[]}
export function TimeTrial({slug,release,active}:{slug:string;release:number;active:boolean}){
  const [session,setSession]=useState<Result>()
  const [code,write]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,warn]=useState('')
  const [expanded,open]=useState(false)
  const endpoint='/api/player/challenge'
  const current=session?.code
  useEffect(()=>{
    if(!current||active||!expanded)return
    let cancelled=false
    let timer:number
    async function refresh(){
      try{
        const r=await api<Result>(endpoint,{slug,release,action:'poll',code:current})
        if(!cancelled){setSession(r);warn('')}
      }catch(e){
        if(cancelled)return
        warn((e as Error).message)
        if([403,404,409].includes((e as {status?:number}).status??0)){setSession(undefined);return}
      }
      if(!cancelled)timer=window.setTimeout(refresh,6000)
    }
    void refresh()
    return ()=>{cancelled=true;window.clearTimeout(timer)}
  },[current,slug,release,active,expanded])
  async function request(action:string){
    if(busy)return
    setBusy(true);warn('')
    try{
      const r=await api<Result>(endpoint,{slug,release,action,code:current??code})
      setSession(action==='leave'?undefined:r)
      write('')
    }catch(e){warn((e as Error).message)}
    finally{setBusy(false)}
  }
  if(active)return null
  return <details className="time-trial" open={expanded} onToggle={event=>open(event.currentTarget.open)}>
    <summary><Timer/>Challenge friends</summary>
    <p>Race up to three friends on this release. Start a new run after joining. The fastest completed run wins.</p>
    {session?<><p>Share this game link and code <strong>{session.code}</strong>. Ends at {new Date(session.expires).toLocaleTimeString()}.</p>
      <ol>{session.results.map(r=><li key={r.lane}>Player {r.lane}{session.lane===r.lane?' (you)':''} <b>{r.ticks===null?'No finish':(r.ticks/30).toFixed(2)+'s'}</b></li>)}</ol>
      <button className="text-action" disabled={busy} onClick={()=>void request('leave')}>Leave challenge</button></>
      :<><button className="outline" disabled={busy} onClick={()=>void request('create')}>Create challenge</button>
        <form onSubmit={e=>{e.preventDefault();void request('join')}}>
          <input aria-label="Challenge code" placeholder="Challenge code" maxLength={12} value={code}
            onChange={e=>write(e.target.value.toUpperCase().trim())}/>
          <button className="primary" disabled={busy||code.length!==12}>Join</button>
        </form></>}
    {error&&<p role="alert">{error}</p>}
  </details>
}
