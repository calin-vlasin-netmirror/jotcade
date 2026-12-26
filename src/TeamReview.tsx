import {useRef,useState} from 'react'
import {Check,LoaderCircle,Users} from 'lucide-react'
import {Modal} from './ui'
import {crew,productionBrief,reviewTask} from './production'
import {postTurn,type CreativeFormat,type Dimension} from './studioChat'
import type {Project} from './projects'
import {checkProject} from './creative/project'
import type {CreativeProject} from './creative/types'
import './production.css'

type Props={
  thread:string;game?:Project;project?:CreativeProject;initial:string;limit:number;metrics:string;image:string;build?:(brief:string)=>void
  dimension:Dimension;format:CreativeFormat;cursor:number;available:boolean;close:()=>void
  receive:(result:Awaited<ReturnType<typeof postTurn>>)=>void
  useBrief:(s:string)=>void;preview:(p:CreativeProject)=>void;refresh:()=>void
}
export default function TeamReview(p:Props){
  const [goal,setGoal]=useState(p.initial)
  const [chosen,select]=useState([0,1,6])
  const [notes,setNotes]=useState<string[]>([])
  const [done,finish]=useState(false)
  const [error,warn]=useState('')
  const [active,start]=useState<number>()
  const stop=useRef(false)
  const [cancelling,cancel]=useState(false)
  const [memory,setMemory]=useState(p.project?.memory??'')
  const busy=active!==undefined
  const [parallel,batch]=useState(false)
  const [includeFrame,share]=useState(false)
  const [autoBuild,automate]=useState(false)
  const [running,setRunning]=useState<number[]>([])
  const mayShare=parallel&&chosen.includes(3)&&!!p.image
  const max=p.limit===500?230:1200
  const [brief,edit]=useState('')
  async function review(){
    if(busy||!chosen.length||goal.length>max||!goal.trim())return
    stop.current=false;cancel(false);finish(false);warn('');setNotes([])
    let cursor=p.cursor
    const out:string[]=[]
    try{
      if(parallel&&p.game){
        const game=p.game
        for(let i=0;i<chosen.length&&!stop.current;i+=3){
          const roles=chosen.slice(i,i+3)
          start(roles[0]);setRunning(roles)
          const results=await Promise.allSettled(roles.map(async role=>{
            const r=await fetch('/api/team/review',{method:'POST',
              headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
              body:JSON.stringify({role,projectId:game.id,version:game.version,prompt:goal,
                metrics:role===3?p.metrics:undefined,frame:role===3&&mayShare&&includeFrame?p.image:undefined})})
            const data=await r.json()
            if(!r.ok||!data.reply)throw Error(data.error||'Review unavailable.')
            return crew[role][0]+' · '+data.reply
          }))
          for(const r of results)if(r.status==='fulfilled')out.push(r.value)
          setNotes([...out]);setRunning([])
          const failed=results.find(r=>r.status==='rejected')
          if(failed)throw failed.reason
        }
        if(autoBuild&&!stop.current&&out.length===chosen.length)p.build?.(productionBrief(goal,out,p.limit))
        return
      }
      for(const role of chosen){
        if(stop.current)break
        start(role)
        const request=reviewTask(role,goal,out.at(-1)??'',p.metrics,p.limit)
        const result=await postTurn(p.thread,cursor,'discuss',request,p.game,p.dimension,p.format,false)
        p.receive(result)
        cursor=result.cursor
        const reply=result.messages.at(-1)
        if(reply?.role!=='assistant')throw Error('The reviewer did not return a recommendation.')
        out.push(crew[role][0]+' · '+reply.text)
        setNotes([...out])
      }
    }catch(e){warn(e instanceof Error?e.message:'Review interrupted.');p.refresh()}
    finally{
      edit(productionBrief(goal,out,p.limit))
      finish(true);start(undefined);cancel(false)
    }
  }
  return <Modal title="AI production team" close={p.close} busy={busy}>
    <section className="jc-team">
      <p>{parallel?'Independent reviewers read the same saved version, three at a time. Only the build brief enters your chat if you send it.':'Pick reviewers for one change. They work in order, sharing the private chat. Their advice becomes an editable brief.'}</p>
      {p.game&&p.project&&<label><input type="checkbox" disabled={busy} checked={parallel}
        onChange={e=>{batch(e.target.checked);share(false);automate(false)}}/> Parallel review</label>}
      <label>Creative goal <small>{goal.length}/{max}</small>
        <textarea value={goal} rows={3} disabled={busy} onChange={e=>setGoal(e.target.value)} placeholder="Make the first encounter feel fair and teach the dodge mechanic."/></label>
      <div className="jc-roles">{crew.map(([name,task],i)=><button key={name}
        aria-pressed={chosen.includes(i)} disabled={busy} title={task}
        onClick={()=>select(c=>c.includes(i)?c.filter(n=>n!==i):[...c,i].sort((a,b)=>a-b))}>
        {active===i||running.includes(i)?<LoaderCircle className="spin"/>:chosen.includes(i)?<Check/>:<Users/>}{name}
      </button>)}</div>
      {p.metrics&&chosen.includes(3)&&<p>{p.metrics} {(!mayShare||!includeFrame)&&'Only these numbers are shared with the art director.'}</p>}
      {mayShare&&<label><img src={p.image} style={{display:'block',width:'100%',maxWidth:300,borderRadius:8,marginBottom:8}} alt="Frame for art review"/>
        <input type="checkbox" disabled={busy} checked={includeFrame} onChange={e=>share(e.target.checked)}/> Send this frame to OpenAI for art review</label>}
      {parallel&&<label><input type="checkbox" disabled={busy||!p.build} checked={autoBuild} onChange={e=>automate(e.target.checked)}/> Build a tested preview after all reviews succeed</label>}
      <p>{chosen.length} metered OpenAI chat requests · {autoBuild?'Plus one build with playtesting and a possible repair. You decide whether to apply it.':'Review only. Build separately when ready.'}</p>
      {goal.length>max&&<p role="alert">Shorten the goal so each reviewer can include context.</p>}
      {busy?<button className="outline" disabled={cancelling} onClick={()=>{stop.current=true;cancel(true)}}>
          {cancelling?'Stopping after this reply…':parallel?'Stop after this group':'Stop after '+crew[active][0]}</button>:
        <button className="primary" onClick={()=>void review()} disabled={!p.available||!goal.trim()||!chosen.length||goal.length>max}>
          {p.available?'Run team review':'Review unavailable'}</button>}
      {error&&<p role="alert">{error}</p>}
      <div aria-live="polite">{notes.map((n,i)=><p className="jc-note" key={i}>{n}</p>)}</div>
      {done&&!!notes.length&&<>
        <label>Build brief · condensed for chat <small>{brief.length}/{p.limit}</small>
          <textarea rows={5} value={brief} maxLength={p.limit} onChange={e=>edit(e.target.value)}/></label>
        <button className="primary" disabled={!brief.trim()} onClick={()=>p.useBrief(brief)}>Use brief in chat</button>
        {p.game&&p.project&&<button className="outline" disabled={!brief.trim()||!p.build} onClick={()=>p.build?.(brief)}>Build reviewed preview</button>}
      </>}
      {p.project&&<details><summary>Project memory · private</summary>
        <p>Pin design choices for future edits. Saving creates a draft revision. Exported project files include these notes.</p>
        <textarea aria-label="Project memory" rows={5} maxLength={2000} value={memory} onChange={e=>setMemory(e.target.value)}/>
        <button className="outline" disabled={busy||memory===p.project.memory} onClick={()=>{
          const next={...p.project!,memory}
          const issues=checkProject(next)
          if(issues.length)return warn(issues[0])
          p.preview(next)
        }}>Preview memory change</button>
      </details>}
    </section>
  </Modal>
}
