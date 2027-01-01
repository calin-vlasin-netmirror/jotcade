import {useCallback, useEffect, useRef, useState, type ReactNode} from 'react'
import {ArrowRight, Check, CircleDot, Cloud, Eye, Layers, LoaderCircle, MonitorPlay, Pause, Pencil, Play, RefreshCw, Scale, ShieldCheck, Sparkles, Undo2} from 'lucide-react'
import {api, type Project} from '../projects'
import {Modal} from '../ui'
import {nativeDimension,nativeNames,nativeSuggestion,type DedicatedEngine} from './engines'
import type {BuildHistory, BuildMode, BuildRecord, Milestone} from './jobs'
import type {BalanceReport, BalanceSample} from './balance'
import {MAX_CLOUD_BRIEF,proofControls,proofEffects,type GameDesign,type DesignMemory} from './types'
import './builds.css'
import {buildCeiling,coins,complexQuote,gameCeiling,planCeiling,quoteFor} from '../coins'
import {CoinQuote} from '../CoinQuote'
import {SizeChoice} from '../SizeChoice'
import {complexityOf} from '../complexity'
import {modelName,sourceSize} from '../modelTiers'
import type {Balance} from '../studioChat'
import {Blueprint,ArchitectureFields} from './Blueprint'
import {requiredProofs} from './requirements'
import {planningHints} from './architecture'
import {NotDone,buildLabel,confirmedSteps,diagnosisLabel,keptDraft,leftOut,noModelCharge,openBuild,playDuringBuild,useBuildStatus,wonDraft} from './BuildNotice'

const route='/api/builds'
const status={ready:'Awaiting approval',stopped:'Paused',complete:'Draft ready',running:'In progress',cancelled:'Stopped'}
const message=(error:unknown)=>error instanceof Error?error.message:'Could not load the build.'
const modes=[
  {id:'autonomous',name:'Autonomous Build',icon:Cloud,hint:'Build, test and repair in the background.'},
  {id:'professional',name:'Professional Build',icon:Layers,hint:'Review the plan and approve each step.'},
  {id:'quick',name:'Quick Build',icon:Play,hint:'Return to chat for a single preview.'},
] as const
type Props={funds?:Balance;
  /** Reads the coins again. */
  recheck?:()=>void;getCoins?:()=>void;chatThread:string;chatCursor:number;idea:string;context:{previous:number;omitted:number};guided:boolean;complex?:boolean;allowAuto?:boolean;engine?:DedicatedEngine;quickLimit:number;initial?:BuildRecord;track:(job:BuildRecord|undefined,submitted?:boolean)=>void;game?:Project;format:'auto'|'2d'|'3d';close:()=>void;onQuick:(prompt:string)=>void;onChange:(running:boolean)=>void}
type Reply={build:BuildRecord}

function BrowserCheck({step,engine}:{step:Milestone;engine?:DedicatedEngine}){
  const {browser,browserMs,summary}=step
  if(!browser)return <>
    <p><Eye aria-hidden="true"/> {engine&&<strong>Layout review only · </strong>}{summary}</p>
    {browserMs!==undefined&&<small>Browser capture · {browserMs} ms</small>}
  </>
  return <section className="cb-report" aria-label="Browser playtest">
    <h4><MonitorPlay aria-hidden="true"/> Browser playtest</h4>
    <p>{summary}</p>
    <dl>
      <div><dt>Player view</dt><dd>{browser.width} × {browser.height} · {browser.renderer}</dd></div>
      <div><dt>Input tested</dt><dd>{browser.input}</dd></div>
      <div><dt>Sampled ticks</dt><dd>{browser.ticks.join(' · ')}</dd></div>
      {browser.direction&&<>
        <div><dt>Arrow check</dt><dd>{browser.direction.after.some(sample=>sample.tracking)?'Movement relative to the track':'Movement on screen'} · compared to idle</dd></div>
        {[browser.direction.before,browser.direction.after].map((samples,i)=><div key={i}>
          <dt>{i?'After':'Before'}</dt>
          <dd>{samples.map(s=>'Tick '+s.tick+' · ← '+Math.round(s.left)+' / → '+Math.round(s.right)).join(' · ')}</dd>
        </div>)}
      </>}
      {browser.animation&&<div><dt>Animation vs idle</dt><dd>{browser.animation.observation} · {browser.animation.ticks.length} pairs of frames</dd></div>}
      {browser.art&&<div><dt>Opening scene</dt><dd>{browser.art.ticks.length} frames · contrast {Math.round(browser.art.contrast)}/255</dd></div>}
      {browser.art?.subjects.map(item=><div key={item.role}><dt>Visible {item.role}</dt>
        <dd>{item.visible} of {item.drawn} drawn frames · {item.peakPixels.toLocaleString('en-US')} pixels at peak</dd></div>)}
      {browser.response&&<div><dt>Screen change vs idle</dt><dd>{browser.response.pixels.toLocaleString('en-US')} pixels at tick {browser.response.tick}</dd></div>}
      {browserMs!==undefined&&<div><dt>Capture time</dt><dd>{browserMs.toLocaleString('en-US')} ms</dd></div>}
    </dl>
  </section>
}

const balanceLabels={adjusted:'Balance adjusted',kept:'Settings kept',limited:'Limited sample'}

function MatchSample({label,sample}:{label:string;sample:BalanceSample}){
  if(!sample.matches)return null
  const seconds=Math.round(sample.meanSeconds)
  return <div className="cb-sample">
    <strong>{label}</strong>
    <div className="cb-winbar" aria-hidden="true"><span style={{width:100*sample.blueWins/sample.matches+'%'}}/></div>
    <div className="cb-wins"><span>Blue {sample.blueWins}</span><span>Red {sample.redWins}</span></div>
    <small>{Math.floor(seconds/60)}m {seconds%60}s average · {sample.clockDecisions} decided on time</small>
    <small>{sample.sweeps} {sample.sweeps===1?'sweep':'sweeps'} · {sample.earlyFinishes} early {sample.earlyFinishes===1?'finish':'finishes'}</small>
  </div>
}

function MatchBalance({report}:{report:BalanceReport}){
  const {status,reason,matches,before,candidate,holdout,changes}=report
  return <section className="cb-report" aria-label="MOBA balance">
    <h4><Scale aria-hidden="true"/> {balanceLabels[status]}</h4>
    <p>{reason}</p>
    {status==='adjusted'&&changes.map(c=><div className="cb-adjust" key={c.setting}>
      <span>{c.setting==='towerHp'?'Tower health':c.setting==='coreHp'?'Core health':c.setting}</span>
      <strong>{c.from} → {c.to}</strong>
    </div>)}
    {!!before.matches&&<details>
      <summary>{matches} bot matches · Compare results</summary>
      <small>Teams switched sides in each pair. Bars show wins by side.</small>
      <div className="cb-samples">
        <MatchSample label="Original" sample={before}/>
        {candidate&&<MatchSample label={status==='adjusted'?'Applied':'Trial only'} sample={candidate}/>}
      </div>
      {holdout&&holdout.before.matches>0&&holdout.candidate.matches>0&&<>
        <small>Recheck with fresh matches</small>
        <div className="cb-samples">
          <MatchSample label="Original" sample={holdout.before}/>
          <MatchSample label={status==='adjusted'?'Applied':'Trial only'} sample={holdout.candidate}/>
        </div>
      </>}
      <small>One side winning both games in a pair counts as a sweep. An early finish falls in the first third of the time limit.</small>
    </details>}
  </section>
}

// A milestone describes one version. Do not carry a successful replay over
// to a newer, untested draft, or infer a result from the planned tests.
function CheckResult({step}:{step:Milestone}){
  const boost=step.evidence?.find(check=>check.role==='Speed boost')
  const findings=step.issueCount??step.issues.length
  const measured=[
    step.won&&!step.balance&&'Victory observed',
    !!step.browser?.response?.pixels&&'Input changed the screen',
  ].filter(Boolean)
  if(step.unverified||!boost&&!findings&&!measured.length&&!step.verificationOnly)return null
  return <details className="cb-result" aria-label={'Check results for v'+step.version}>
    <summary>Checked on v{step.version}
      {findings>0&&<span data-attention="true"> · {findings===1?'1 item needs':findings+' items need'} manual review</span>}
      {boost&&!boost.passed&&!findings&&<span data-attention="true"> · Unverified speed boost</span>}
    </summary>
    {step.verificationOnly&&<small>No game changes were needed.</small>}
    {!!measured.length&&<small>{measured.join(' · ')}</small>}
    {boost&&<p data-attention={!boost.passed}><b>Speed boost · {boost.passed?'Measured':'Unverified'}</b> {boost.note}</p>}
    {findings>0&&<small>Open the tested step for the full checklist.</small>}
  </details>
}

function BuildDetails({compact,children}:{compact:boolean;children:ReactNode}){
  return compact?<details className="cb-details">
    <summary>Build details · Steps, tests and game memory</summary>
    {children}
  </details>:<>{children}</>
}

function StepList({record,design}:{record:BuildRecord;design:GameDesign}){
  return <ol aria-label="Build steps">{design.steps.map((step,i)=>{
    const m=record.milestones[i],proofs=requiredProofs(step),current=i===record.index
    const manual=m&&(m.issueCount??m.issues.length)
    return <li key={i} data-current={current} data-saved={!!m&&!m.unverified} aria-current={current?'step':undefined}>
      <span aria-hidden="true">{m&&!m.unverified?<Check/>:i+1}</span>
      <details className="cb-step" open={current&&record.status==='ready'}>
        <summary>{step.title}
          {m?.unverified&&<small><em>{m.left?'Left out · No coins used':m.won?'Won by the test player · One check open · v'+m.version:'Kept unverified · v'+m.version}</em></small>}
          {m&&!m.unverified&&<small>Tested v{m.version}{m.verificationOnly?' · Checked without changes':m.repaired?' · Repaired':''}
            {m.balance&&' · '+balanceLabels[m.balance.status]}
            {manual>0&&<em> · {manual} to check manually</em>}
            {!!m.undone?.length&&<em> · {m.undone.length} not done</em>}</small>}
        </summary>
        <p dir="auto">{step.prompt}</p>
        <p><b>Expected result</b> {step.acceptance}</p>
        {!m&&!!proofs.length&&<details><summary>Planned tests</summary>
          {proofs.map((proof,p)=><p key={p}>{proof.label} · {proof.effect==='manual'?'Creator review':proof.control+' → '+proof.effect+
            (proof.minimum&&(proof.effect==='score'||proof.effect==='stage')?' ≥ '+proof.minimum:'')}</p>)}
        </details>}
        {m?.left?<p>This part did not work out, so Studio finished the game without it. Ask for it in the chat to try again. · {m.summary}</p>:
          m?.unverified&&<p>It ran without a measured problem. You kept it. Not confirmed · {m.summary}</p>}
        {m&&!m.unverified&&<>
          <small>{m.runs} simulations · {m.frames} {m.browser?'browser frames':record.engine?'layout frames':'frames'}</small>
          <BrowserCheck step={m} engine={record.engine}/>
          {m.balance&&<MatchBalance report={m.balance}/>}
          <small>{m.ticks} simulation ticks{!m.balance&&(m.won?' · Win observed':' · Win not observed')} · {Math.round(m.elapsedMs/1000)}s total
            {!!m.rebuilds&&' · '+m.rebuilds+' automatic rebuild'+(m.rebuilds===1?'':'s')}</small>
          {!!m.evidence?.length&&<details><summary>Checks and replays</summary>
            {m.evidence.map((c,k)=><p key={k}><b>{c.role} · {c.passed?'Measured':'Manual check'}</b> {c.note}</p>)}
          </details>}
          {m.undone&&<NotDone wishes={m.undone}/>}
          {m.issues.filter(issue=>!issue.startsWith('Specialist · ')).map((issue,j)=><p key={j}>Check manually · {issue}</p>)}
          {manual>m.issues.length&&<small>Showing the first {m.issues.length} issues.</small>}
        </>}
        <small>{step.roles.join(' · ')}</small>
      </details>
    </li>
  })}</ol>
}

const usd=(micros:number)=>'$'+(micros/1_000_000).toFixed(4)
const phaseLabel={design:'Planning',build:'Build',contract:'Test design',verify:'Gameplay',review:'Browser review',repair:'Repair'}

function BuildProblem({record}:{record:BuildRecord}){
  const reason=record.recovery?.reason
  const previous=record.status==='stopped'&&reason&&!record.error?.includes(reason)?reason:undefined
  return <>
    {previous&&<p className="cb-finding"><strong>Previous attempt</strong> {previous}</p>}
    {record.error&&<p className="cb-warning">
      {record.status==='stopped'&&record.diagnosis?<><strong>{diagnosisLabel[record.diagnosis]}</strong><br/></>:
        previous&&<strong>Why Studio paused </strong>}{record.error}
    </p>}
  </>
}

function BuildUsage({record}:{record:BuildRecord}){
  const models=record.models?.map(modelName).join(' + ')
  if(record.coinCap!==undefined)return <details className="cb-usage">
    <summary>{noModelCharge(record)?'No coins used':<>{coins(record.coins??0)} used of up to {record.coinCap}</>} · Details</summary>
    {models&&<small>Built by {models}</small>}
    <small>{record.calls} cloud {record.calls===1?'operation':'operations'} · {record.repairs} {record.repairs===1?'repair':'repairs'} across this build</small>
    <small>You pay for the plan and for steps that Studio confirms. Failed attempts, unverified drafts, repairs and checks use no coins.</small>
    {record.recovery&&<div className="cb-recovery"><strong>Automatic rebuild {record.recovery.attempt} of {record.recovery.limit}</strong>
      {record.status!=='stopped'&&record.recovery.reason!==record.error&&<p>{record.recovery.reason}</p>}</div>}
    {record.phase==='repair'&&record.review&&record.review!==record.error&&<p>{record.review}</p>}
  </details>
  const {calls,repairs,costMicros,automaticCostMicros,unknown,recovery,review}=record
  return <details className="cb-usage">
    <summary>{noModelCharge(record)?'No AI charge':<>{models?'AI':'OpenAI'} ~{usd(costMicros)}{unknown>0?' + pending usage':''}</>} · Details</summary>
    {models&&<small>Built by {models}</small>}
    <small>{calls} cloud {calls===1?'operation':'operations'} · {repairs} {repairs===1?'repair':'repairs'} across this build</small>
    {!!automaticCostMicros&&<small>The total includes ~{usd(automaticCostMicros)} for extra automatic work.</small>}
    <small>Estimates include unsuccessful requests. Fixes made within a request are part of its cost.</small>
    {recovery&&<div className="cb-recovery">
      <strong>Automatic rebuild {recovery.attempt} of {recovery.limit}</strong>
      {record.status!=='stopped'&&recovery.reason!==record.error&&<p>{recovery.reason}</p>}
    </div>}
    {record.phase==='repair'&&review&&review!==record.error&&<p>{review}</p>}
  </details>
}

function BuildDiagnostics({record}:{record:BuildRecord}){
  const {directionFix:fix,diagnostics}=record
  return <>
    {fix&&<p className="cb-finding"><strong>Arrow controls · from v{fix.baseVersion}</strong>
      {' · '}{fix.file}
      {fix.revisedTests>0&&<> · {fix.revisedTests} generated {fix.revisedTests===1?'check':'checks'} updated</>}
    </p>}
    {!!diagnostics?.length&&<details className="cb-diagnostics">
      <summary>Check history · {diagnostics.length}</summary>
      <ol>{diagnostics.slice().reverse().map((item,i)=><li key={i}>
        <strong>{diagnosisLabel[item.diagnosis]}</strong>
        <small>{phaseLabel[item.phase]} · Step {item.step} · Attempt {item.attempt}{item.version>0?' · v'+item.version:''}</small>
        <p dir="auto">{item.detail}</p>
      </li>)}</ol>
    </details>}
  </>
}

function BuildActions({cancel,running,children}:{cancel:()=>void;running:boolean;children:ReactNode}){
  const [confirm,ask]=useState(false)
  return confirm?<div className="cb-actions cb-stop" role="group" aria-label="Confirm stop">
    <p>End this build? Saved versions stay in My Games. You won’t be able to resume this build.{running?' Requests already in progress can still incur costs.':''}</p>
    <button autoFocus className="outline" onClick={()=>ask(false)}>{running?'Keep building':'Go back'}</button>
    <button className="cb-end" onClick={cancel}>Confirm stop</button>
  </div>:<div className="cb-actions">
    <button className="cb-link" onClick={()=>ask(true)}>Stop build</button>
    {children}
  </div>
}

function TestedDraft({project,verified,version}:{project:string;verified?:number;version?:number}){
  const earlier=verified&&verified!==version
  return <a className="cb-open" onClick={openBuild} href={'/studio/'+project+(earlier?'#versions':'#preview')}>
    {verified?<ShieldCheck aria-hidden="true"/>:<Play aria-hidden="true"/>}
    {earlier?'View tested v'+verified+' in Versions':verified?'Open draft · Tested v'+verified:'Open saved game'}
    <ArrowRight aria-hidden="true"/>
  </a>
}

function Lab({q}:{q:NonNullable<BuildHistory['quality']>}){
  return <details>
    <summary>Quality Lab · recent builds</summary>
    <p>Based on your latest 12 cloud jobs or fewer. AI cost estimates include unfinished jobs.</p>
    <div className="cb-stats">
      <span><b>{q.completed}</b> complete</span>
      <span><b>{q.stopped}</b> need attention</span>
      <span><b>{q.cancelled}</b> cancelled</span>
      <span><b>{q.checkpoints}</b> steps verified</span>
      <span><b>{q.repaired}</b> repaired steps</span>
      <span><b>{q.issues}</b> to check manually</span>
      <span><b>{q.simulations}</b> simulations</span>
      <span><b>{q.frames}</b> reviewed frames</span>
      <span><b>{q.wins}</b> steps with a win</span>
    </div>
    <small>{q.stepP95Ms?'Step time p95 · '+(q.stepP95Ms/1000).toFixed(1)+'s · ':''}AI ~${(q.costMicros/1000000).toFixed(4)}{q.unknown?' + pending usage':''}</small>
  </details>
}

function Memory({memory,forget}:{memory:DesignMemory;forget?:()=>void}){
  const [confirm,setConfirm]=useState(false)
  return <details>
    <summary>Game memory · {memory.title}</summary>
    <p>{memory.objective}</p>
    {memory.visual&&<section className="cb-report" aria-label="Visual memory">
      <h4>Saved appearance</h4>
      {!!memory.visual.palette.length&&<div className="cb-palette">{memory.visual.palette.map(shade=>
        <span key={shade}><i aria-hidden="true" style={{backgroundColor:shade}}/>{shade}</span>)}</div>}
      {!!memory.visual.scenery.length&&<p><b>Scene</b> {memory.visual.scenery.join(' · ')}</p>}
      {!!memory.visual.subjects.length&&<p><b>Assets</b> {memory.visual.subjects.join(' · ')}</p>}
      {memory.visual.camera&&<p><b>Camera</b> {memory.visual.camera.join(', ')}</p>}
    </section>}
    <ul>{[...memory.decisions,...memory.verified].map((line,i)=><li key={i}>{line}</li>)}</ul>
    {memory.mechanics.length>0&&<p>{memory.mechanics.join(' · ')}</p>}
    {forget&&(confirm?<div className="cb-actions">
      <p>Remove this game's build history and memory? Your saved versions stay in My Games.</p>
      <button className="outline" onClick={()=>setConfirm(false)}>Keep</button>
      <button className="outline" onClick={forget}>Remove history</button>
    </div>:<button className="cb-link" onClick={()=>setConfirm(true)}>Forget design history</button>)}
  </details>
}

function DesignEditor({original,onSave,close}:{original:GameDesign;onSave:(d:GameDesign)=>void;close:()=>void}){
  const [design,set]=useState(original)
  return <form onSubmit={e=>{e.preventDefault();onSave(design)}}>
    {(['title','concept','controls','goal','art','audio'] as const).map(key=>
      <label key={key}>{key}<textarea required maxLength={key==='title'?60:key==='concept'?420:340}
        rows={key==='title'?1:2} value={design[key]} onChange={e=>set({...design,[key]:e.target.value})}/></label>)}
    {design.architecture&&<ArchitectureFields value={design.architecture} set={architecture=>set({...design,architecture})}/>}
    {design.steps.map((step,index)=><fieldset key={index}><legend>Step {index+1}</legend>
      {(['title','prompt','acceptance'] as const).map(key=>
        <label key={key}>{key}<textarea required maxLength={key==='title'?90:key==='prompt'?900:300}
          rows={key==='title'?1:3} value={step[key]} onChange={e=>set({...design,steps:design.steps.map((s,i)=>
            index===i?{...step,[key]:e.target.value}:s)})}/></label>)}
      {step.proofs?.map((proof,no)=><div className="cb-proof" key={no}>
        <p>{proof.label}</p>
        {(['control','effect'] as const).map(key=><label key={key}>{key==='control'?'Input to test':'Expected effect'}
          <select value={proof[key]} onChange={e=>set({...design,steps:design.steps.map((s,j)=>j===index?{
            ...s,proofs:s.proofs?.map((p,i)=>i===no?{...p,[key]:e.target.value,...(key==='effect'?{minimum:0}:{})}:p)}:s)})}>
            {(key==='control'?proofControls:proofEffects).map(value=><option key={value} value={value}>{value}</option>)}
          </select>
        </label>)}
        {(proof.effect==='score'||proof.effect==='stage')&&<label>Minimum {proof.effect}
          <input type="number" required min={0} max={proof.effect==='stage'?256:999999999} step={1} value={proof.minimum??0}
            onChange={e=>set({...design,steps:design.steps.map((s,j)=>j===index?{
              ...s,proofs:s.proofs?.map((p,i)=>i===no?{...p,minimum:Number(e.target.value)}:p)}:s)})}/>
        </label>}
      </div>)}
    </fieldset>)}
    <div className="cb-actions"><button type="button" className="outline" onClick={close}>Cancel</button>
      <button className="primary">Save design</button></div>
  </form>
}

export default function CloudStudio({funds,recheck,getCoins,chatThread,chatCursor,idea,context,game,format,close,onQuick,onChange,initial,track,guided,complex:startComplex,allowAuto,engine,quickLimit}:Props){
  const [complex,chooseComplex]=useState(!!startComplex)
  const [advanced,expand]=useState(!guided)
  const [include,includeChat]=useState(!context.omitted)
  const [mode,choose]=useState<BuildMode|'quick'>('autonomous')
  const [prompt,write]=useState(idea)
  const [choice,select]=useState<DedicatedEngine|'creative'|'auto'>()
  const offerAuto=allowAuto&&!game&&!engine&&format==='auto'&&mode==='autonomous'
  const suggested=engine??(!game&&!idea?nativeSuggestion(prompt):undefined)
  const picker=choice==='auto'&&!offerAuto?'creative':choice??suggested??(offerAuto?'auto':'creative')
  const selected=picker==='auto'?'creative':picker
  const dimension=selected==='creative'?format:nativeDimension(selected)
  const [revision,revise]=useState('')
  const [guidance,guide]=useState('')
  const [editing,edit]=useState(false)
  const [record,set]=useState<BuildRecord|undefined>(initial)
  const [history,list]=useState<BuildHistory>()
  const [error,warn]=useState('')
  const [busy,wait]=useState(false)
  const generation=useRef(0)
  const container=useRef<HTMLDivElement>(null)
  const projectId=game?.id,version=game?.version
  const tracker=useRef(track)
  tracker.current=track
  const recent=useCallback(async()=>{
    const generationId=++generation.current
    set(undefined);edit(false);warn('');revise('');guide('')
    try{
      const value=await api<BuildHistory>(route,{action:'history',projectId,version})
      if(generationId===generation.current){
        list(value)
        onChange(value.recent.some(entry=>entry.status==='running'||entry.status==='ready'||entry.status==='stopped'))
      }
    }catch(error){
      if(generationId!==generation.current)return
      if(projectId){
        try{
          const latest=await api<BuildHistory>(route,{action:'history'})
          if(generationId===generation.current)list(latest)
        }catch{/* use original error */}
      }
      warn(message(error))
    }
  },[projectId,version,onChange])
  useEffect(()=>{if(!initial)void recent();return ()=>{generation.current++}},[recent,initial])
  const show=useCallback((job:BuildRecord,submitted=false)=>{
    set(job);tracker.current(job,submitted);warn('');onChange(job.status==='running'||job.status==='ready'||job.status==='stopped')
  },[onChange])
  async function act(action:string,extra:object={}){
    if(busy)return
    const generationId=++generation.current
    wait(true);warn('')
    try{
      const {build}=await api<Reply>(route,{action,id:record?.id,seq:record?.seq,...extra})
      if(generation.current!==generationId)return
      if(action==='forget'){track(undefined);await recent();return}
      show(build,action==='start');revise('');guide('');edit(false)
      if(action==='start')chooseComplex(false)
      container.current?.closest('dialog')?.scrollTo(0,0)
    }catch(error){
      if(generation.current===generationId)warn(message(error))
      // There can be fewer coins than this page knew.
      if(action==='start')recheck?.()
    }finally{wait(false)}
  }
  const auto=funds?.enabled?quoteFor(complexityOf(prompt,sourceSize(game?.config)),funds,true):undefined
  const large=funds?.enabled?complexQuote(funds,true):undefined
  const quote=complex?large:auto
  const priced=quote?.have!==undefined
  // Coins left in the price that was already shown for this build.
  const left=record?.coinCap===undefined?undefined:Math.max(0,record.coinCap-(record.coins??0))
  const retryPrice=record?.coinCap===undefined||!record.tier||record.phase==='review'||record.phase==='contract'?undefined:
    record.phase==='design'?planCeiling(record.tier):buildCeiling(record.tier)
  const running=record?.status==='running'
  const connection=useBuildStatus(busy?undefined:record,show,1800)
  const design=record?.design
  const active=history?.recent.find(job=>job.status==='running')
  const quickTooLong=prompt.length>quickLimit
  const current=record&&design?.steps[record.index]
  const stale=record?.currentVersion!==undefined&&record.version!==record.currentVersion
  const checked=record?.milestones.filter(step=>!step.left).at(-1)
  const finished=record?.status==='complete'&&!stale&&record.projectId&&record.version&&record.verifiedVersion===record.version
  const playable=finished?{version:record.version,href:'/studio/'+record.projectId+'#preview',tested:true}:record&&playDuringBuild(record)
  const ready=record?.status==='ready'&&!stale
  const stopped=record?.status==='stopped'&&!stale
  const canPause=running&&record.mode==='autonomous'&&(!design||record.index+1<design.steps.length)
  const canGuide=stopped&&record.phase==='build'
  const unproven=stopped?record.unproven:undefined
  const kept=record&&keptDraft(record)
  const confirmed=record?confirmedSteps(record):0
  const missing=record?leftOut(record).length:0
  const verifying=record?.verificationOnly&&!stale&&record.phase!=='repair'&&record.status!=='cancelled'&&!(canGuide&&guidance.trim())
  return <Modal title="AI Game Developer" close={close} busy={busy}>
    <div className="cloud-build" ref={container}>
      {(error||connection)&&<div className="cb-warning" role="alert">{error||connection} {record&&<button className="cb-link" disabled={busy}
        onClick={()=>void act('status')}>Refresh status</button>}</div>}
      <fieldset className="cb-fields" disabled={busy}>
        {!record?<>{!advanced?<div className="cb-ready">
          <Cloud aria-hidden="true"/>
          <div><strong>Autonomous Build</strong>
            <p>{game?'Editing '+game.title+' · v'+game.version+'. Studio will keep your other rules and save changes as a new version.':'Play your first private draft while Studio tests gameplay, checks visuals and makes repairs in the background.'}</p>
            <button className="cb-link" onClick={()=>expand(true)}>Choose how to build</button></div>
        </div>:<div className="cb-modes" role="group" aria-label="Build mode">
          {modes.map(({id,name,icon:Icon,hint})=><button key={id} aria-pressed={mode===id} onClick={()=>choose(id)}>
            <Icon aria-hidden="true"/><strong>{name}</strong><span>{hint}</span>
          </button>)}
        </div>}
        {active&&<button className="cb-current" onClick={()=>void act('status',{id:active.id})}>
          <Cloud aria-hidden="true"/><span><strong>View running build</strong>{active.title}</span><ArrowRight aria-hidden="true"/>
        </button>}
        {context.previous>0&&<p>Included {context.previous} earlier {context.previous===1?'note':'notes'} from this conversation. Edit anything you want to change.</p>}
        {!!context.omitted&&<label className="cb-over"><input type="checkbox" checked={include} onChange={e=>includeChat(e.target.checked)}/>
          {context.omitted} earlier {context.omitted===1?'note did':'notes did'} not fit. I reviewed the brief below.</label>}
        {mode!=='quick'&&<div className="cb-engine">
          <label htmlFor="build-engine">Build engine</label>
          <select id="build-engine" value={picker} disabled={!!game} onChange={e=>select(e.target.value as typeof picker)}>
            {offerAuto&&<option value="auto">Auto · Match my idea</option>}
            <option value="creative">Creative · {format==='auto'?'Auto':format.toUpperCase()}</option>
            <option value="arena">MOBA · 3D</option>
            <option value="fps">FPS maze · 3D</option>
            <option value="runner">Runner · 2D</option>
          </select>
          {selected!=='creative'&&<small>{selected==='runner'?'Jump, collect coins and reach the finish on a rooftop course.':
            selected==='fps'?'Navigate one maze, unlock doors with keycards and reach the exit.':
            'Bots swap sides to test balance. Studio keeps adjustments only when they improve results in fresh matches.'}</small>}
        </div>}
        <label htmlFor="cloud-prompt">{game?'Changes to '+game.title+' · v'+game.version:'Your brief'}</label>
        <textarea value={prompt} id="cloud-prompt" onChange={e=>write(e.target.value)} rows={guided?5:4} maxLength={MAX_CLOUD_BRIEF}
          placeholder="Describe your game, how to play and what you want to achieve…"/>
        {mode!=='quick'&&planningHints(prompt).map(hint=><p className="cb-warning" key={hint}>{hint}</p>)}
        {mode!=='quick'?<div className="cb-estimate">
          <p>{mode==='professional'?'Review the plan before building.':'You can close the tab. Find your progress in Recent builds.'}{game?' New versions extend your private draft.':''}</p>
          {auto&&large&&!!prompt.trim()&&<SizeChoice auto={auto} complex={large} chosen={complex} choose={chooseComplex} editing={!!game}/>}
          {quote&&!!prompt.trim()&&<CoinQuote quote={quote} editing={!!game} getCoins={getCoins}/>}
          <small>{mode==='professional'?'The plan can show that a larger model fits better. You see its price before you approve the build. ':
            'Studio may try up to 3 automatic rebuilds per step, sometimes in smaller parts. '}{priced?'Automatic repairs, rebuilds and checks are included.':'We track the cost of repairs and rebuilds and pause them at a limit.'}</small>
        </div>:quickTooLong?<p className="cb-warning">Shorten the brief to {quickLimit} characters to use Quick Build. You have {prompt.length}.</p>:
          <p>Return your edited brief to chat. No generation is used.</p>}
        <div className="cb-actions">
          {!advanced&&!quickTooLong&&<button className="outline" disabled={!include} onClick={()=>onQuick(prompt)}>Quick Build in chat</button>}
          <button className="primary" disabled={!include||prompt.length>MAX_CLOUD_BRIEF||(mode==='quick'?quickTooLong:!prompt.trim()||!!active||!!quote&&!quote.tier)}
            onClick={()=>mode==='quick'?onQuick(prompt):void act('start',{mode,prompt,format:dimension,engine:selected,projectId,version,chatThread,chatCursor,
              ...(complex?{size:'complex'}:{}),...(priced&&quote?.tier?{coins:gameCeiling(quote.tier)}:{}),...(picker==='auto'?{autoRoute:true}:{})})}>
            {mode==='quick'?'Return to chat':mode==='professional'?'Create design':'Start cloud build'}<ArrowRight aria-hidden="true"/>
          </button>
        </div>
        {projectId&&history?.verifiedVersion&&<TestedDraft project={projectId} verified={history.verifiedVersion} version={version}/>}
        {history?.memory&&<Memory memory={history.memory} forget={()=>void act('forget',{projectId,version})}/>}
        {history?.quality&&!!history.recent.length&&<Lab q={history.quality}/>}
        {history?.recent?.length?<div className="cb-recent"><h3>Recent builds</h3>
          {history.recent.map(entry=><button key={entry.id} onClick={()=>void act('status',{id:entry.id})}>
            <span dir="auto">{entry.title}</span><small>{status[entry.status]}</small><ArrowRight aria-hidden="true"/></button>)}
        </div>:null}
        </>:<>
        <button className="cb-link" onClick={()=>void recent()}>← Build modes & history</button>
        <section className="cb-head" data-status={record.status}>
          <div role="status">{running?<LoaderCircle aria-hidden="true" className="cb-spin"/>:record.status==='complete'?<Check aria-hidden="true"/>:<CircleDot aria-hidden="true"/>}
            {buildLabel(record)}{design&&' · '+confirmed+' of '+design.steps.length+(record.progress?.strategy==='split'?' steps verified':' verified')}
            {!!record.index&&confirmed+missing<record.index&&' · '+(record.index-confirmed-missing)+' kept unverified'}{!!missing&&' · '+missing+' left out'}</div>
          <h3>{design?.title||record.prompt.slice(0,120)}</h3>
          {design&&<progress value={record.index} max={design.steps.length} aria-label={confirmed<record.index?'Finished steps':'Verified steps'}/>}
          {current&&!stale&&record.status!=='cancelled'&&<>
            <p><strong>Step {record.index+1} · {current.title}</strong></p>
            {verifying&&<p className="cb-progress">Verification only · Studio checks v{record.version} first. A failed check may require a repair.</p>}
            {stopped&&<small>Still unverified · {current.acceptance}</small>}
          </>}
          {running&&!stale&&!verifying&&record.phase==='build'&&record.progress&&<p className="cb-progress">{record.progress.label}</p>}
          {playable&&<div className="cb-playable">
            <div>{playable.tested?<><strong><ShieldCheck aria-hidden="true"/> Tested v{playable.version}</strong>
              <small>{finished?'Your private draft is ready to play.':running?'Play while Studio continues in the background.':'You can play this draft while the build is paused.'}</small></>:
              <><strong>{unproven?'Unverified draft':'Private draft'} v{playable.version} saved</strong>
              <small>{unproven?'This version runs, but no check confirmed the step. Play it, then keep it or go back.'+(left===undefined?'':' This step used no coins.'):
                kept?record.status==='complete'?wonDraft(record)?'The test player won this version. One check stayed open.':'You kept this version. No check confirmed its last step.':'You kept this step without a check.':
                running?'Play while checks continue in the background.':
                record.phase==='review'?'Browser review is incomplete. You can still play.':'Checks are incomplete. You can still play.'}</small></>}
            </div>
            <a className="play-build" onClick={openBuild} href={playable.href}><Play aria-hidden="true"/>Play draft</a>
          </div>}
          {!stale&&checked&&<CheckResult step={checked}/>}
          <BuildProblem record={record}/>
          {stale&&<p>This build used v{record.version}. Start from the latest draft to keep recent changes.</p>}
          {record.projectId&&!playable?.tested&&(!playable&&!stale||record.verifiedVersion)&&
            <TestedDraft project={record.projectId} verified={record.verifiedVersion} version={record.currentVersion??record.version}/>}
          {stale&&record.projectId&&record.verifiedVersion!==record.currentVersion&&
            <a className="cb-open" onClick={openBuild} href={'/studio/'+record.projectId+'#preview'}><Play aria-hidden="true"/>Open latest draft · v{record.currentVersion}<ArrowRight aria-hidden="true"/></a>}
          {running&&!stale&&(!playable||record.pauseRequested)&&<small>{record.pauseRequested?'Studio will pause after this step.':'Work continues if you close this tab. Return to Recent builds anytime.'}</small>}
          <BuildDiagnostics record={record}/>
          <BuildUsage record={record}/>
        </section>
        {editing&&design?<DesignEditor original={design} onSave={design=>void act('edit',{design})} close={()=>edit(false)}/>:<>
        {design&&!!design.architecture?.conflicts.length&&<Blueprint design={design} index={record.index} revise={!record.index&&ready?
          value=>void act('revise',{revision:value}):undefined}/>}
        {design&&ready&&!design.architecture?.conflicts.length&&record.tier&&(left!==undefined?<>
          {quote&&<CoinQuote quote={{...quote,wanted:record.wantedTier??record.tier,tier:record.tier,most:left,start:buildCeiling(record.wantedTier??record.tier)}} editing={!!game} getCoins={getCoins}/>}
          <p>{record.wantedTier&&record.wantedTier!==record.tier?'':'The plan is ready. '}This price covers all remaining steps. Repairs and checks are included.</p></>:
          quote&&<CoinQuote quote={{...quote,wanted:record.tier}}/>)}
        {stopped&&<>
          <p>{record.restored===record.version&&'Your earlier version is back as v'+record.version+'. '}{unproven?.base&&record.phase==='build'?'A retry starts again from v'+unproven.base+'. ':
            'No automatic retries are running. '}{left===undefined?'Retrying resumes unfinished work and may use more paid requests.':
            retryPrice===undefined?'Retrying the check uses no coins.':'Retrying uses up to '+coins(retryPrice)+', and none if it fails.'}
            {getCoins&&record.error?.includes('Get coins')&&<> <button className="cb-link" onClick={getCoins}>Get coins</button></>}</p>
          {canGuide&&<details><summary>Add a hint for this step (optional)</summary>
            <textarea rows={2} maxLength={600} value={guidance} onChange={e=>guide(e.target.value)}
              aria-label="Optional hint for this step" placeholder="Explain what should happen when you play…"/>
          </details>}
        </>}
        {(running||record.status==='stopped'||record.status==='ready')&&<BuildActions key={record.id+record.status} running={running} cancel={()=>void act('cancel')}>
          {canPause&&!record.pauseRequested&&<button className="outline" onClick={()=>void act('pause')}><Pause aria-hidden="true"/>Pause after step</button>}
          {ready&&!design?.architecture?.conflicts.length&&<>
            {design&&record.index+1<design.steps.length&&<button className="outline" onClick={()=>void act('run',{all:true})}>Run remaining</button>}
            <button className="primary" onClick={()=>void act('run')}><Sparkles aria-hidden="true"/>{verifying?'Check step ':'Build step '}{record.index+1}</button></>}
          {unproven&&<>
            {unproven.base>0&&<button className="outline" onClick={()=>void act('discard')}><Undo2 aria-hidden="true"/>Go back to v{unproven.base}</button>}
            <button className="outline" onClick={()=>void act('keep')}><Check aria-hidden="true"/>Keep draft</button>
          </>}
          {stopped&&<button className="primary" onClick={()=>void act('retry',canGuide&&guidance.trim()?{guidance:guidance.trim()}:{})}>
            <RefreshCw aria-hidden="true"/>{record.phase==='design'?'Retry planning':record.phase==='review'?'Retry review':
              verifying||record.phase==='verify'||record.phase==='contract'?'Retry checks':'Retry step'}
          </button>}
          {running&&<button className={playable?'outline':'primary'} onClick={close}>Continue in background</button>}
        </BuildActions>}
        {design&&<BuildDetails key={record.id} compact={record.mode==='autonomous'&&!ready&&!design.architecture?.conflicts.length}>
          <StepList record={record} design={design}/>
          {!record.index&&ready&&!design.architecture?.conflicts.length&&<button className="cb-link" onClick={()=>edit(true)}><Pencil/>Edit design</button>}
          {!record.index&&(ready||stopped)&&<details><summary>Ask the director for a revision</summary>
            <textarea aria-label="Design revision" placeholder="What would you change?" maxLength={900} rows={2} value={revision} onChange={e=>revise(e.target.value)}/>
            <button className="outline" disabled={!revision.trim()} onClick={()=>void act('revise',{revision})}>Revise with AI · {record.coinCap!==undefined&&record.tier?'up to '+coins(planCeiling(record.tier)):'1 request'}</button></details>}
          <details><summary>Game design · {record.engine?nativeNames[record.engine]:design.format.toUpperCase()}</summary>
            <p>{design.concept}</p>
            <p><b>Goal</b> {design.goal}</p><p><b>Controls</b> {design.controls}</p>
            <p><b>Art</b> {design.art}</p><p><b>Audio</b> {design.audio}</p>
            {design.constraints.map((c,i)=><p key={i}>{c}</p>)}
            {!design.architecture?.conflicts.length&&<Blueprint design={design} index={record.index}/>}
          </details>
          <details><summary>AI team · {design.roles.length} {design.roles.length===1?'role':'roles'}</summary>
            {design.roles.map(item=><p key={item.role}><b>{item.role}</b> {item.brief}</p>)}</details>
          {record.memory&&<Memory memory={record.memory}/>}
        </BuildDetails>}
        </>}
        </>}
      </fieldset>
    </div>
  </Modal>
}
