import {useCallback,useEffect,useRef,useState,type ReactNode} from 'react'
import {CalendarClock,Plus,Users} from 'lucide-react'
import {Shell} from '../site/Shell'
import {Account} from '../Account'
import {api} from '../projects'
import {Editor} from './Editor'
import {Results} from './Results'
import type {Contest,ContestDay,ContestPlan,ContestSource,ContestSummary} from './spec'
import {when} from './words'
import './organiser.css'

export type Usage={plan:ContestPlan;live:number}
export type Detail=Usage&{contest:Contest;sources:ContestSource[];days:ContestDay[];reports:number}
export const act=<T,>(action:string,more:object={})=>api<T>('/api/campaigns',{action,...more})
export const statusNames={draft:'Draft',scheduled:'Scheduled',live:'Live',ended:'Ended'}

export default function Organiser({view}:{view:string}){
  const [owner,setOwner]=useState<string|null>()
  const [error,setError]=useState('')
  useEffect(()=>{api<{username:string|null}>('/api/session').then(s=>setOwner(s.username)).catch((e:Error)=>setError(e.message))},[])
  if(owner===null)return <Shell current="campaigns"><Account initial="Log in" done={setOwner} close={()=>location.assign('/campaigns')}/>
    <Hero title="Log in to manage contests">Contests belong to your creator account.</Hero></Shell>
  return <Shell current="campaigns">{error?<Problem message={error}/>:!owner?<Waiting/>:view==='mine'?<Mine/>:<One id={view==='new'?undefined:view}/>}</Shell>
}
const Hero=({title,children}:{title:string;children?:ReactNode})=><section className="site-hero contest-hero"><h1>{title}</h1>{children&&<p>{children}</p>}</section>
const Waiting=()=><p className="contest-wait" role="status">Loading…</p>
const Problem=({message}:{message:string})=><div className="contest-wait"><p className="site-error" role="alert">{message}</p>
  <button type="button" className="outline" onClick={()=>location.reload()}>Try again</button></div>

function Mine(){
  const [data,set]=useState<Usage&{contests:ContestSummary[]}>()
  const [error,setError]=useState('')
  useEffect(()=>{act<Usage&{contests:ContestSummary[]}>('list').then(set).catch((e:Error)=>setError(e.message))},[])
  if(error)return <Problem message={error}/>
  if(!data)return <Waiting/>
  return <>
    <section className="site-hero contest-hero"><h1>My contests</h1>
      <p>{data.plan.name} plan: {data.live} of {data.plan.live} running, up to {data.plan.players.toLocaleString('en')} players in each.</p>
      <div className="site-actions"><a className="primary" href="/campaigns/new"><Plus aria-hidden/>New contest</a></div></section>
    {!data.contests.length?<p className="site-note">Nothing here yet. Your drafts, running contests and past results will show up on this page.</p>:
      <ul className="contest-list">{data.contests.map(c=><li key={c.id}><a className="site-panel" href={'/campaigns/'+c.id}>
        <span className="contest-status" data-status={c.status}>{statusNames[c.status]}</span>
        <h2>{c.name||'Untitled contest'}</h2><p dir="auto">{c.title}</p>
        <small className="site-meta"><span className="site-meta"><Users aria-hidden/>{c.players} players, {c.rounds} rounds</span>
          <span className="site-meta"><CalendarClock aria-hidden/>{when(c.opens,'en')} to {when(c.closes,'en')}</span></small></a></li>)}</ul>}
  </>
}
function One({id}:{id?:string}){
  const [data,set]=useState<Omit<Detail,'contest'>&{contest?:Contest}>()
  const [error,setError]=useState('')
  // A new contest gets its id with the first save.
  const current=useRef(id)
  const load=useCallback(()=>{
    const own=current.current
    act<Detail>(own?'get':'list',own?{id:own}:{}).then(d=>set({...d,days:d.days??[],reports:d.reports??0})).catch((e:Error)=>setError(e.message))
  },[])
  useEffect(load,[load])
  if(error)return <Problem message={error}/>
  if(!data)return <Waiting/>
  const update=(contest:Contest)=>{
    if(!current.current){
      current.current=contest.id
      history.replaceState(null,'','/campaigns/'+contest.id)
    }
    set(d=>d&&{...d,contest})
  }
  return data.contest&&data.contest.status!=='draft'?<Results detail={data as Detail} update={update} reload={load}/>:
    <Editor contest={data.contest} usage={data} sources={data.sources} update={update}/>
}
