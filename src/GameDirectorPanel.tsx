import {useEffect,useMemo,useRef,useState} from 'react'
import {ArrowUpRight,Check,ListChecks,LoaderCircle,Sparkles} from 'lucide-react'
import {api,type Project} from './projects'
import {Modal} from './ui'
import {designFacts,directorInsights,factLabel,mazeCheck,validDirectorReview,type DirectorDoc,type DirectorReview} from './gameDirector'
import type {Experiment} from './optimization'
import './game-director.css'
import type {VisualFix} from './gameDirector'

type Props={
  previewFix?:(fix:VisualFix)=>void
  game:Project;initial:string;frame:string;available:boolean
  close:()=>void;choose:(prompt:string)=>void;refresh:()=>void
}
export default function GameDirectorPanel({game,initial,frame,available,close,choose,refresh,previewFix}:Props){
  const path='/api/games/'+game.id+'/director'
  const [doc,setDoc]=useState<DirectorDoc>()
  const [saved,setSaved]=useState<DirectorDoc>()
  const [goal,edit]=useState(initial)
  const [share,consent]=useState(false)
  const [results,setResults]=useState<ReturnType<typeof directorInsights>|null>()
  const [includeResults,shareResults]=useState(false)
  const [review,setReview]=useState<DirectorReview>()
  const [busy,work]=useState<'save'|'plan'|'results'>()
  const [error,fail]=useState('')
  const [notice,tell]=useState('')
  const [confirm,confirmClose]=useState(false)
  const report=useRef<HTMLDivElement>(null)
  const discard=useRef<HTMLButtonElement>(null)
  useEffect(()=>{if(confirm)discard.current?.focus()},[confirm])
  const {engine,facts}=useMemo(()=>designFacts(game.config),[game.config])
  const maze=useMemo(()=>mazeCheck(game.config),[game.config])
  const dirty=doc!==undefined&&JSON.stringify(doc)!==JSON.stringify(saved)
  useEffect(()=>{
    let active=true
    api<DirectorDoc>(path).then(d=>{if(active){setSaved(d);setDoc(d)}}).catch(e=>{if(active)fail(e.message)})
    return ()=>{active=false}
  },[path])
  async function save(){
    if(!doc||busy)return false
    fail('');tell('');work('save')
    try{
      const next=await api<DirectorDoc>(path,{...doc,version:game.version})
      setDoc(next);setSaved(next);tell('Saved privately. Your playable draft is unchanged.');confirmClose(false)
      return true
    }catch(e){fail(e instanceof Error?e.message:'Could not save the plan.');return false}
    finally{work(undefined)}
  }
  async function loadResults(){
    if(busy||game.live?.visibility!=='public')return
    work('results');fail('');shareResults(false)
    try{
      const lab=await api<Experiment>('/api/games/insights',{action:'lab',project:game.id})
      if(lab.release!==game.live.number)throw Error('The live release changed. Reload Studio.')
      setResults(directorInsights(lab)??null)
    }catch(e){fail(e instanceof Error?e.message:'Player results unavailable.')}
    finally{work(undefined)}
  }
  async function plan(){
    if(!doc||busy||dirty||goal.length>1200)return
    const prompt=goal.trim()||'Make it better. Find the most important playable improvement supported by the available evidence. Start with one small change, preserve the controls, objective and art direction, then propose a second improvement. Give a measurable way to compare each preview with the original.'
    fail('');tell('');setReview(undefined);work('plan')
    try{
      const response=await fetch('/api/director',{method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
        headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
        body:JSON.stringify({projectId:game.id,version:game.version,prompt,frame:share?frame:undefined,
          insightRelease:includeResults?results?.release:undefined})})
      const data=await response.json()
      if(!response.ok||!validDirectorReview(data.review,share))throw Error(data.error||'Review interrupted. Check your usage before retrying.')
      setReview(data.review)
      requestAnimationFrame(()=>report.current?.scrollIntoView({block:'nearest'}))
    }catch(e){fail(e instanceof Error?e.message:'Review interrupted. Check your usage before retrying.')}
    finally{
      // An explicit choice covers one review, including failed attempts.
      consent(false);shareResults(false);work(undefined);refresh()
    }
  }
  function amend(value:DirectorDoc){
    setDoc(value);tell('');fail('');confirmClose(false)
  }
  return <Modal title="Game Director" busy={!!busy} close={()=>dirty?confirmClose(true):close()}>
    <section className="jc-team jc-director">
      <div><strong dir="auto">{game.title}</strong> · {engine} · v{game.version}</div>
      <div className="jc-facts">{Object.entries(facts).map(([name,v])=>
        <span key={name}>{factLabel(name)} <b>{typeof v==='boolean'?v?'on':'off':v}</b></span>)}</div>
      {maze&&<p className="jc-note">{maze.won?'Automated escape completed':'Escape unconfirmed'} · {maze.keys} keys collected · {maze.unlocked}/{maze.doors} doors opened · {maze.ticks} ticks</p>}
      {doc?<>
        <label>Private design brief <small>{doc.brief.length}/900</small>
          <textarea rows={3} maxLength={900} disabled={!!busy} dir="auto" value={doc.brief}
            onChange={e=>amend({...doc,brief:e.target.value})} placeholder="Keep the lanterns visible, preserve dash and build difficulty across three worlds."/></label>
        <p>Save decisions to guide future edits in Chat and Cloud when space allows. These notes stay private.</p>
        {initial.trim()&&doc.brief.trim()!==initial.trim()&&<button className="outline" disabled={!!busy||[doc.brief,initial].filter(Boolean).join('\n').length>900}
          onClick={()=>amend({...doc,brief:[doc.brief,initial.trim()].filter(Boolean).join('\n')})}>
          Add my message to the brief</button>}
        {dirty&&<button className="primary" disabled={!!busy} onClick={()=>void save()}>
          <Check aria-hidden="true"/>Save brief and plan</button>}
        {notice&&<p role="status">{notice}</p>}
        {confirm&&<div className="jc-director-actions">
          <button ref={discard} className="outline" onClick={()=>confirmClose(false)}>Keep editing</button>
          <button className="outline" onClick={close}>Discard unsaved edits</button>
        </div>}
        {!!doc.steps.length&&<>
          <strong><ListChecks aria-hidden="true"/> Plan · {doc.steps.filter(s=>s.done).length}/{doc.steps.length} checked</strong>
          {doc.version!==game.version&&<p>This plan was saved on v{doc.version}. Check the current game before continuing.</p>}
          {doc.steps.map(({title,prompt,test,done},i)=><div className="jc-director-step" key={i}>
            <label><input type="checkbox" checked={done} disabled={!!busy}
              onChange={()=>amend({...doc,steps:doc.steps.map((s,j)=>i===j?{...s,done:!done}:s)})}/>
              <bdi>{i+1}. {title}</bdi></label>
            <p dir="auto">{prompt}</p><p dir="auto"><b>Test</b> · {test}</p>
            <button className="outline" disabled={!!busy} onClick={async()=>{if(!dirty||await save())choose(prompt)}}>
              {dirty?'Save and use in chat':'Use in chat'} <ArrowUpRight aria-hidden="true"/></button>
          </div>)}
        </>}
        <label>What should improve? <small>{goal.length}/1200</small>
          <textarea dir="auto" rows={3} maxLength={1200} value={goal} disabled={!!busy}
            onChange={e=>edit(e.target.value)} placeholder="Make the first minute more exciting without changing the controls."/></label>
        {!goal.trim()&&<p>Leave this blank for two improvements based on an automated playtest, with a way to compare each preview to the original.</p>}
        {game.live?.visibility==='public'&&<div className="jc-director-step">
          <strong>Player results · release {game.live.number}</strong>
          {game.live.version!==game.version&&<p>Players tried draft v{game.live.version}. The current draft may play differently.</p>}
          {results===undefined?<button className="outline" disabled={!!busy} onClick={()=>void loadResults()}>
            {busy==='results'?'Checking results…':'View playtest results'}</button>:
            results===null?<p>Waiting for 10 starts in the playtest lab. You can still review this draft.</p>:<>
              <p>{results.starts} starts · {results.verified} verified finishes · {results.wins} wins
                {results.averageVerifiedSeconds!==undefined&&' · '+results.averageVerifiedSeconds+'s average finish'}</p>
              {results.frequentLoss&&<p>{results.frequentLoss.losses} losses on stage {results.frequentLoss.stage}
                {results.frequentLoss.horizontalPercent&&' near '+results.frequentLoss.horizontalPercent.join('–')+'% of the map width'}</p>}
              <label><input type="checkbox" checked={includeResults} disabled={!!busy} onChange={e=>shareResults(e.target.checked)}/>
                Send updated totals and any frequent loss area to OpenAI for this review</label>
            </>}
        </div>}
        {frame?<label><img src={frame} alt="Current preview for visual review"/>
          <input type="checkbox" checked={share} disabled={!!busy} onChange={e=>consent(e.target.checked)}/>
          Send this frame to OpenAI to compare it with my goal</label>:
          <p>No readable frame. Play the preview and reopen Director to try a visual review.</p>}
        <p>One AI request sends a game summary, design notes, recent chat requests and any Creative script excerpts to OpenAI. Review the steps before building.</p>
        {goal.length>1200&&<p role="alert">Shorten your goal to 1,200 characters.</p>}
        <button className="primary" disabled={!!busy||!available||dirty||goal.length>1200}
          onClick={()=>void plan()} data-testid="director-plan">
          {busy==='plan'?<LoaderCircle className="chat-spin"/>:<Sparkles aria-hidden="true"/>}
          {busy==='plan'?'Reviewing…':dirty?'Save before review':!available?'AI unavailable':goal.trim()?'Review and plan':'Make it better'}</button>
        {review&&<div ref={report} className="jc-director-report" data-testid="director-result">
          <strong>Director’s proposal · v{game.version}</strong>
          <p dir="auto">{review.observations}</p>
          {review.visual&&<p className="jc-note" dir="auto">{review.visual}</p>}
          {review.visualFix&&previewFix&&<div className="jc-director-step">
            <strong>Visual correction · {review.visualFix.timeOfDay} · {review.visualFix.palette} · {review.visualFix.intensity}%</strong>
            <p>Compare the new lighting and color in 3D. Your heroes, map and combat stay unchanged.</p>
            <button className="primary" disabled={!!busy||dirty} onClick={()=>previewFix(review.visualFix!)}>Preview visual fix</button>
          </div>}
          <p dir="auto"><b>Proposed brief</b> · {review.brief}</p>
          {review.steps.map((step,i)=><div key={i} className="jc-director-step">
            <strong dir="auto">{i+1}. {step.title}</strong>
            <p dir="auto">{step.prompt}</p><p dir="auto"><b>Test</b> · {step.test}</p>
          </div>)}
          <button className="outline" disabled={!!busy||dirty} onClick={()=>{
            amend({...doc,version:game.version,brief:review.brief,steps:review.steps.map(s=>({...s,done:false}))})
            setReview(undefined)
            report.current?.closest('dialog')?.scrollTo({top:0})
          }}>Replace brief and plan for review</button>
          <p>Save after reviewing to keep this proposal. Your game changes only when you build and apply an edit.</p>
        </div>}
      </>:!error&&<p role="status">Loading design brief…</p>}
      {error&&<p role="alert">{error}</p>}
    </section>
  </Modal>
}
