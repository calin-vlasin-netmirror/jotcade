import {useEffect,useMemo,useRef,useState} from 'react'
import {Modal} from '../ui'
import {api,type Project} from '../projects'
import {worldGame} from '../catalog'
import {creativeWorld,fromBunker,checkProject} from '../creative/project'
import {ControlsError,passPlaytest,type Balance,type CreativeFormat} from '../studioChat'
import {ceilings,coins as amount,quoteFor} from '../coins'
import {CoinQuote} from '../CoinQuote'
import {complexityOf} from '../complexity'
import {sourceSize} from '../modelTiers'
import {suggestEngine} from './route'
import {compactIndex} from './indexFiles'
import {requestStep,checkAndSave,type Candidate,turn,simulate,planUrl,programOf,conversionPrompt,type Target} from './build'
import {briefLimit,buildPrompt,isDeveloperBuild,stepKey,checkProblem,emptyTask,freshPlan,parsePlan,planningPrompt,resetFrom,validPlan,visualReview,type Development,type Task} from './plan'
import './developer.css'

interface Props {
  game?:Project;initial:string;format:CreativeFormat;available:boolean;close:(id?:string)=>void;useCreative?:(text:string)=>void
  /** The coins of the account, a way to tell Studio what is left of them, and one to look again after a refusal. */
  funds?:Balance;receive?:(balance:Balance)=>void;recheck?:()=>void;getCoins?:()=>void
}
export default function DeveloperPanel({game,initial,format,available,close,useCreative,funds,receive,recheck,getCoins}:Props){
  const incoming=isDeveloperBuild(initial)||initial.startsWith('Developer plan. Split the brief')?'':initial
  const [current,setCurrent]=useState(game)
  const source=programOf(current)
  const usesProgram=!!source?.format
  const [target,setTarget]=useState<Target>(()=>source?.format??(format==='3d'||format==='fps'||format==='auto'&&suggestEngine(initial)?.format==='3d'?'3d':'2d'))
  const [thread]=useState(()=>crypto.randomUUID())
  const [plan,setPlan]=useState<Development>(()=>freshPlan(game?.version??0,incoming))
  const [savedBrief,setSavedBrief]=useState<string>()
  const [failure,setFailure]=useState<{key:string;retry:ControlsError}>()
  const [loading,setLoading]=useState(!!game&&usesProgram)
  const [error,setError]=useState('')
  const [status,setStatus]=useState('')
  const [held,hold]=useState<{candidate:Candidate;test:string}>()
  const [busy,setBusy]=useState(false)
  const [pausing,setPausing]=useState(false)
  const [series,setSeries]=useState(false)
  const [copyGoal,setCopyGoal]=useState('')
  const pause=useRef(false),guard=useRef(false)
  const changed=current&&(game?.id!==current.id||game.version!==current.version)
  const canBuild=!current||usesProgram
  const next=plan.steps.findIndex(s=>!s.version)
  const stale=current&&usesProgram&&plan.version!==current.version
  const retained=next>=0&&held&&held.candidate.key===stepKey(current,thread,target,plan,next)?held:undefined
  const retry=next>=0&&failure&&failure.key===stepKey(current,thread,target,plan,next)&&
    failure.retry.original===buildPrompt(plan,next)?failure.retry:undefined
  const over=plan.brief.length-briefLimit
  // Accounts with coins see the highest price of everything that they can start here.
  const wallet=funds?.unlimited?undefined:funds?.coins
  const priceOf=(prompt:string,config?:unknown)=>funds&&wallet!==undefined?quoteFor(complexityOf(prompt,sourceSize(config)),funds,false):undefined
  const quotes=plan.steps.map((step,i)=>step.version?undefined:priceOf(buildPrompt(plan,i),current?.config))
  const quote=quotes[next],open=quotes.filter(Boolean).length,poor=!!quote&&!quote.tier
  const copies=useMemo(()=>current&&(['2d','3d'] as const).map(to=>({to,quote:priceOf(conversionPrompt(current,to,copyGoal))})),[current,copyGoal,funds])
  const separate=!!incoming&&!changed&&savedBrief!==undefined&&savedBrief!==incoming&&plan.brief===savedBrief
  const original=incoming||plan.brief
  const revised=!!retained&&!!plan.steps[next].test.trim()&&plan.steps[next].test.trim()!==retained.test.trim()
  const index=useMemo(()=>source?.format?compactIndex(source.scripts):[],[source])
  const gameId=changed?current?.id:undefined
  useEffect(()=>{
    let active=true
    if(game&&programOf(game)?.format)api<Development>(planUrl(game)).then(doc=>{
      if(!active)return
      if(doc.revision)setSavedBrief(doc.brief)
      setPlan(doc.revision?doc:{...doc,brief:incoming})
      setLoading(false)
    }).catch(()=>{if(active)setError('Could not read the private plan. Reopen Developer.')})
    return ()=>{active=false}
  },[game,incoming])
  async function operate(task:()=>Promise<void>){
    if(guard.current)return
    guard.current=true;pause.current=false;setPausing(false);setBusy(true);setStatus('');setError('')
    try{await task()}
    catch(e){
      setError(e instanceof Error?e.message:'The operation stopped.');setStatus('')
      // There can be fewer coins than this page knew.
      if(wallet!==undefined)recheck?.()
    }
    finally{guard.current=false;setBusy(false);setSeries(false)}
  }
  const change=(d:Partial<Development>)=>{
    const updated={...plan,...d}
    if(held&&held.candidate.key!==stepKey(current,thread,target,updated,next))hold(undefined)
    if(failure&&failure.key!==stepKey(current,thread,target,updated,next))setFailure(undefined)
    setPlan(updated);setError('');setStatus('')
  }
  function edit(i:number,patch:Partial<Task>){
    change({steps:resetFrom(plan.steps,i).map((s,j)=>i===j?{...s,...patch}:s)})
  }
  function validate(doc:Development,through:number){
    if(doc.brief.length>briefLimit)throw Error('Shorten the project brief before continuing.')
    if(!validPlan({...doc,version:doc.version||1}))throw Error('Check the brief and fill in every step.')
    for(const [i,t] of doc.steps.slice(0,through).entries()){
      const issue=checkProblem(t.test)
      if(issue)throw Error('Check '+(i+1)+'. '+(visualReview(t.test)?'Move the description to manual review in this step.':issue))
    }
  }
  async function save(){
    if(!current)return
    validate(plan,0)
    setPlan(await api<Development>(planUrl(current),plan))
    setSavedBrief(plan.brief)
    setFailure(undefined)
    hold(undefined)
    setStatus('Private plan saved.')
  }
  async function generate(){
    if(!plan.brief.trim()||plan.brief.length>briefLimit)throw Error('Enter a brief up to 1,200 characters.')
    setStatus('Planning playable steps…')
    const response=await turn(current,thread,target,'plan',planningPrompt(plan.brief))
    receive?.(response.balance)
    const tasks=parsePlan(response.messages.at(-1)?.text??'')
    const done=plan.steps.filter(s=>s.version)
    if(tasks.length+done.length>8)throw Error('Too many steps. Add a smaller step by hand.')
    const proposed=[...done,...tasks]
    setPlan({...plan,steps:proposed})
    setFailure(undefined)
    hold(undefined)
    const invalid=proposed.findIndex(t=>!t.version&&checkProblem(t.test))
    if(invalid>=0)setError('Review test '+(invalid+1)+' before building. '+checkProblem(proposed[invalid].test))
    else setStatus(tasks.some(t=>t.review)?'The drawing check tests whether the game draws something. Review the scene details yourself in Preview.':'Review the proposed steps and tests before building.')
  }
  async function execute(all:boolean,mode:'build'|'reuse'|'retry'='build'){
    const reuse=mode==='reuse'
    if(reuse&&(!revised||!retained))throw Error('Edit only the failed test before rechecking.')
    if(mode==='retry'&&!retry)throw Error('This step changed. Review it before building.')
    if(mode==='build'&&(retry||retained))throw Error('Recheck the test or choose Fix & retry for this step.')
    validate(plan,all?plan.steps.length:next+1)
    setSeries(all)
    let doc=plan,base=current,partial=false
    for(let i=next;i<plan.steps.length;i++){
      setStatus((mode==='retry'?'Retrying step ':'Building step ')+(i+1)+' of '+doc.steps.length+'…')
      // Local rechecks never fall through to a paid request or run the next step.
      let candidate:Candidate
      try{
        candidate=reuse?retained!.candidate:await requestStep(base,thread,target,doc,i,mode==='retry'?retry:undefined,quotes[i]?.most)
        if(!reuse&&candidate.balance)receive?.(candidate.balance)
      }catch(reason){
        if(reason instanceof ControlsError)setFailure({key:stepKey(base,thread,target,doc,i),retry:reason})
        throw reason
      }
      hold(undefined);setFailure(undefined)
      const result=await checkAndSave(candidate,base,thread,target,doc,i,setStatus)
      if(result.failure!==undefined){
        if(result.failure===i)hold({candidate,test:doc.steps[i].test})
        // A local check runs after a successful, already metered chat turn.
        // Bind a paid retry to the new cursor and the exact test just run.
        setFailure({key:candidate.key,retry:new ControlsError(result.message,candidate.cursor,target,base?.version,
          result.message.includes('missing number')?'playtest_rules':'playtest_behavior',buildPrompt(doc,i),base?.id??thread)})
        throw Error(result.message)
      }
      doc=result.doc;base=result.game;partial=partial||result.partial
      setPlan(doc);setCurrent(base)
      if(mode!=='build'||!all||pause.current)break
    }
    setStatus('Saved v'+base!.version+'. '+(doc.steps.some(s=>!s.version)?'Ready to resume.':'Step checks passed. Play the draft to review the design.')+
      (partial?' Some AI checks still need review.':''))
  }
  async function replay(){
    if(!source||!current)return
    const completed=plan.steps.filter(t=>t.version)
    if(completed.length){
      const results=await simulate(source,completed.map(t=>t.test))
      const i=results.findIndex(r=>!r.ok)
      if(i>=0)throw Error('Saved game failed check '+(i+1)+'. '+results[i].evidence+'. Reset from that step to revise it.')
      setPlan({...plan,version:current.version,steps:plan.steps.map((s,i)=>results[i]?{...s,evidence:results[i].evidence}:s)})
    }else setPlan({...plan,version:current.version})
    hold(undefined)
    setStatus('Plan checked against v'+current.version+'. Save the plan to keep this review.')
  }
  async function convert(kind:'view'|'maze'|'ai',to:Target){
    if(!current)return
    setStatus('Creating a separate private game…')
    if(kind==='ai'){
      const copyThread=crypto.randomUUID()
      const response=await turn(undefined,copyThread,to,'build',conversionPrompt(current,to,copyGoal),undefined,copies?.find(c=>c.to===to)?.quote?.most)
      if(!response.draft||programOf(response.draft)?.format!==to)throw Error('The new format was not returned.')
      const {game:copy}=await api<{game:Project}>('/api/games',{draft:{...response.draft,prompt:''},chatThread:copyThread})
      if(response.playtest)passPlaytest(copy,response.playtest)
      close(copy.id)
    }else{
      const project=kind==='maze'&&worldGame(current.config)?fromBunker(current.config):
        (await import('./convert')).convertProject(source!,to)
      const errors=checkProject(project)
      if(errors.length)throw Error(errors[0])
      const config=creativeWorld(project)
      const {game:copy}=await api<{game:Project}>('/api/games',{draft:{title:config.title,description:config.description,prompt:'',config}})
      close(copy.id)
    }
  }
  return <Modal title="Manual steps" busy={busy} close={()=>close(gameId)}>
    <section className="dev-plan">
      <p>{current?<strong>{current.title} · v{current.version}</strong>:'New private game'} · {plan.steps.filter(t=>t.version).length}/{plan.steps.length} steps saved</p>
      {loading&&!error&&<p>Loading your private plan…</p>}
      {canBuild&&!loading&&<fieldset disabled={busy}>
        {!current&&<label>Programmable game<select value={target} onChange={e=>{hold(undefined);setFailure(undefined);setError('');setTarget(e.target.value as Target)}}>
          <option value="2d">Creative 2D</option><option value="3d">Creative 3D</option>
        </select></label>}
        {stale&&<p>Another edit changed the game. Recheck the saved steps on v{current.version} before continuing.</p>}
        <label>Project brief · private
          <textarea maxLength={2400} rows={3} value={plan.brief} aria-invalid={over>0} aria-describedby="dev-brief-length"
            placeholder="Describe the game, controls and goals in your language…"
            onChange={e=>change({brief:e.target.value})}/>
        </label>
        {(separate||over>0)&&<aside className="dev-retry">
          {separate&&<>
            <p>Your saved plan is open. Your Studio message is still in Chat.</p>
            <button type="button" className="dev-link" onClick={()=>change({brief:incoming})}>Use Studio message as brief</button>
          </>}
          {over>0&&<p role="status">Shorten this brief by {over} character{over===1?'':'s'} to leave room for step instructions and tests.
            {incoming===plan.brief?' Your original message stays in Studio.':''}</p>}
          {useCreative&&!changed&&original.length>briefLimit&&<button type="button" className="secondary"
            onClick={()=>{close();useCreative(original)}}>Use full prompt in Creative</button>}
        </aside>}
        <div className="dev-row">
          <small id="dev-brief-length">{plan.brief.length} / {briefLimit}</small>
          {wallet!==undefined&&<small>{'Up to '+amount(ceilings.creativeDiscuss)}</small>}
          <button type="button" className="secondary" disabled={!available||!plan.brief.trim()||over>0||!!stale||plan.steps.length>=8||wallet!==undefined&&wallet<ceilings.creativeDiscuss}
            onClick={()=>void operate(generate)}>{next>=0?'Replan pending steps':'Plan with AI'}</button>
        </div>
        <details><summary>How to test a step</summary>
          <p>Start from a fresh game at 30 ticks per second. For example, <code>right 60: score &gt;= 1</code> holds Right for two seconds. Chain inputs with commas or hold two with +.</p>
          <p>Use idle, left, right, up, down, a, b, c or click. Use 1–300 ticks in total. Test win, lose, running, stage, score, state.coins or visible #ffcc00. Visible checks a draw command. Blank tests check drawing only.</p>
          <p>For Custom Duo use <code>duo right/idle 35, idle/idle 15: p1 &gt;= 1</code>. Check p1, p2, winner1, winner2 or tie.</p>
        </details>
        {plan.steps.map((task,i)=>{
          const issue=checkProblem(task.test)
          const fix=!task.review&&issue?visualReview(task.test):undefined
          return <article className="dev-step" key={i}>
          <div className="dev-row"><strong>Step {i+1}{task.version?' · saved v'+task.version:''}</strong>
            <button className="dev-link" onClick={()=>change({steps:task.version?resetFrom(plan.steps,i):plan.steps.filter((_,j)=>j!==i)})}>
              {task.version?'Reset from here':'Remove'}</button></div>
          {task.version?<><p>{task.prompt}</p><code>{task.test||'draw'}</code><small>{task.evidence}</small></>:<>
            <textarea aria-label={'Step '+(i+1)} rows={2} maxLength={700} value={task.prompt} placeholder="One playable change…"
              onChange={e=>edit(i,{prompt:e.target.value})}/>
            <input aria-label={'Test '+(i+1)} aria-invalid={!!issue} maxLength={180} value={task.test} placeholder="Test · draw" onChange={e=>edit(i,{test:e.target.value})}/>
            {!issue&&/\bstate\./.test(task.test)&&<small>This checks a numeric field in the script. Verify its name or test a result players can observe.</small>}
            {retained&&next===i&&<aside className="dev-retry">
              <strong>Unsaved build · Step {i+1}</strong>
              <p>Edit only this test to reuse the build. Rechecking runs every earlier test and saves one private version if all pass.</p>
              <small>A new build uses {wallet===undefined?'a generation':'coins again'}. Leaving this panel or changing the plan discards the unsaved build.</small>
              <button type="button" className="secondary" disabled={!revised||!!issue||!!stale}
                onClick={()=>void operate(()=>execute(false,'reuse'))}>Recheck &amp; save · no AI</button>
            </aside>}
            {fix?<button type="button" className="dev-link" onClick={()=>edit(i,fix)}>
              Move description to manual review and use <code>{fix.test}</code>
            </button>:issue&&<small>{issue}</small>}
          </>}
          {task.review&&<aside className="dev-review">
            <strong>Manual review in Preview</strong>
            <p>{task.review}</p>
            <small>The automated test cannot verify these visual details.</small>
            {!task.version&&<button type="button" className="dev-link" onClick={()=>edit(i,{review:undefined})}>Remove review note</button>}
          </aside>}
        </article>})}
        <div className="dev-row">
          <button className="dev-link" disabled={plan.steps.length>=8} onClick={()=>change({steps:[...plan.steps,emptyTask()]})}>+ Add step</button>
          {current&&(stale||plan.steps.some(t=>t.version))&&<button className="dev-link" onClick={()=>void operate(replay)}>Recheck saved steps</button>}
          {current&&!stale&&<button className="dev-link" disabled={over>0} onClick={()=>void operate(save)}>Save plan</button>}
        </div>
        <p>{wallet===undefined?'Planning uses one AI request. Each build uses one generation.':'Each step has its own price. You pay only for what it uses.'} Keep this tab open. Each passing step saves a draft version and your plan. Nothing is published.</p>
        {quote&&<CoinQuote quote={quote} editing={!!current} getCoins={getCoins}/>}
        {open>1&&<small>{'All '+open+' steps together: up to '+amount(quotes.reduce((n,q)=>n+(q?.most??0),0))+'.'}</small>}
        <div className="dev-row">
          <button className="secondary" disabled={next<0||over>0||!available||!!stale||!!retry||!!retained||poor} onClick={()=>void operate(()=>execute(false))}>Build next step</button>
          <button className="primary" disabled={next<0||over>0||!available||!!stale||!!retry||!!retained||poor} onClick={()=>void operate(()=>execute(true))}>Build all &amp; save</button>
        </div>
      </fieldset>}
      {index.length>0&&<details><summary>Project files · {index.length}</summary>
        {index.map(r=><p key={r.id}><strong>{r.id}</strong> {r.defines.join(', ')}
          <small>{r.needs.length?'Uses '+r.needs.join(', ')+' · ':''}{r.fields.length?'State '+r.fields.join(', '):'No direct state fields'}</small></p>)}
      </details>}
      {current&&<details open={!canBuild}><summary>Convert a private copy</summary>
        <fieldset disabled={busy}>
          <p>The original stays intact. Versions, artwork overrides, player progress and published links stay with it.</p>
          {source?.format&&<p>View adaptation keeps the rules and projects them into front-facing 3D or overhead 2D. Appearance may change.</p>}
          {source?.format&&<button className="secondary" onClick={()=>void operate(()=>convert('view',source.format==='2d'?'3d':'2d'))}>
            Adapt view to {source.format==='2d'?'3D':'2D'} · no AI</button>}
          {worldGame(current.config)&&current.config.scene3d?.maze&&<button className="secondary" onClick={()=>void operate(()=>convert('maze','3d'))}>Import map into Creative FPS · no AI</button>}
          <p>AI rebuilds a programmable game using the title, design facts and a short sample of its rules. Review mechanics and visuals after conversion.{wallet===undefined&&' One generation.'}</p>
          <textarea aria-label="Conversion instructions" rows={2} maxLength={620} value={copyGoal} onChange={e=>setCopyGoal(e.target.value)} placeholder="What should the new game keep or change?"/>
          <div className="dev-row">{copies?.map(({to,quote})=><button className="secondary" key={to} disabled={!available||!!quote&&!quote.tier} onClick={()=>void operate(()=>convert('ai',to))}>AI copy in {to.toUpperCase()}{quote&&' · up to '+amount(quote.most)}</button>)}</div>
        </fieldset>
      </details>}
      {(status||error||changed||retry)&&<div className="dev-status">
        {status&&<p role="status">{status}</p>}{error&&<p role="alert">{error}</p>}
        {retained&&!busy&&error&&<button type="button" className="dev-link"
          onClick={e=>{
            const field=e.currentTarget.closest('.dev-plan')?.querySelector<HTMLInputElement>('[aria-label="Test '+(next+1)+'"]')
            field?.scrollIntoView({block:'center'})
            field?.focus({preventScroll:true})
          }}>Edit test {next+1} and recheck without AI</button>}
        {retry&&!busy&&<div className="dev-row">
          <small>Retry only step {next+1} with the same request. Uses {quote?'up to '+amount(quote.most):'one generation'} and reruns all checks through this step.</small>
          <button type="button" className="primary" disabled={!available||!!stale||over>0||poor}
            onClick={()=>void operate(()=>execute(false,'retry'))}>Fix &amp; retry step {next+1}</button>
        </div>}
        {series&&busy&&next>=0&&<button className="dev-link" disabled={pausing} onClick={()=>{pause.current=true;setPausing(true)}}>{pausing?'Pausing after this step…':'Pause after this step'}</button>}
        {changed&&!busy&&<button className="primary" onClick={()=>close(gameId)}>Open saved game</button>}
      </div>}
    </section>
  </Modal>
}
