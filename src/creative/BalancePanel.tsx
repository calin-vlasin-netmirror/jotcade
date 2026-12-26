import {useMemo,useState} from 'react'
import {ArrowRight,CheckCircle2,Play,RotateCcw,TriangleAlert} from 'lucide-react'
import {applyDials,type Dial} from './free/tuning'
import {goal,moveList,labSummary,type Report,type Row} from './lab'
import {useLab} from './useLab'
import type {Interaction} from './interactions'
import type {CreativeProject} from './types'
import {HZ} from './tape'
import './balance-panel.css'

type Props={
  project:CreativeProject
  dials:Dial[]
  before?:Report|null
  pins?:Interaction[]
  custom?:Interaction
  preview:(next:CreativeProject)=>void
}
function result(row:Row){
  return row.status?`${row.status} · ${row.score??'–'} pts · ${(row.ticks/HZ).toFixed(2)} s`:row.outcome
}

function Comparison({project,before,pins,custom,preview}:Omit<Props,'dials'>){
  const after=useLab(project,true,custom,pins)
  if(before===null||after===null)return <p role="alert">The comparison stopped. Reset a value and try again.</p>
  if(!before||!after)return <p role="status">Playing the same inputs with your new values…</p>
  if(before.rows.length!==after.rows.length)return <p role="alert">The selected tests changed. Compare again.</p>
  const runtime=after.rows.some(row=>!row.status)
  const review=after.rows.some(row=>!row.passed)
  return <section className="balance-results" aria-label="Comparison">
    <p role="status">{labSummary(after)} · {after.source==='warmup'?'Opening only':after.source==='custom'?'Your controls':after.source==='pinned'?'Pinned tests':'Automatic tests'}</p>
    {after.rows.map((row,i)=>{
      const prior=before.rows[i]
      const changed=result(prior)!==result(row)||prior.outcome!==row.outcome
      return <div className="balance-run" key={i} data-review={!row.passed}>
        <strong>{row.passed?<CheckCircle2 aria-label="Passed"/>:<TriangleAlert aria-label="Review"/>}{goal(row.check)}</strong>
        <small>{moveList(row.actions)}</small>
        <div className="balance-delta">
          <span><span>Current</span>{result(prior)}</span>
          <span><span>Proposed</span>{result(row)}</span>
        </div>
        {(!row.passed||changed&&prior.outcome!==row.outcome)&&<small>{row.outcome}</small>}
      </div>
    })}
    {runtime?<p role="alert">A simulation could not finish. Adjust the values and run it again.</p>:
      review?<p className="balance-note">One or more targets were missed. The original checks are still in place. Play the preview before deciding.</p>:
      <small>These results cover the inputs shown. Try other moves in the preview.</small>}
    {!runtime&&<button className="primary" onClick={()=>preview(project)}>Preview changes<ArrowRight/></button>}
  </section>
}

const valid=(dial:Dial,input:string)=>{
  const n=Number(input),steps=(n-dial.min)/dial.step
  return /^\d+(?:\.\d{1,4})?$/.test(input)&&n>=dial.min&&n<=dial.max&&Math.abs(Math.round(steps)-steps)<1e-6
}

export default function BalancePanel({project,dials,...props}:Props){
  const [values,write]=useState<Map<string,string>>(()=>new Map())
  const [candidate,set]=useState<CreativeProject>()
  const [error,report]=useState('')
  const changes=useMemo(()=>new Map(dials.filter(d=>values.has(d.key)&&Number(values.get(d.key))!==d.value)
    .map(d=>[d.key,Number(values.get(d.key))])),[dials,values])
  function adjust(key:string,input?:string){
    set(undefined)
    report('')
    const next=new Map(values)
    if(input===undefined)next.delete(key)
    else next.set(key,input)
    write(next)
  }
  const invalid=dials.some(d=>values.has(d.key)&&!valid(d,values.get(d.key)!))
  function compare(){
    if(!changes.size||invalid)return
    try{set(applyDials(project,changes))}
    catch(e){report(e instanceof Error?e.message:'Could not check these values. Reset and try again.')}
  }
  return <div className="balance-panel">
    <p>Adjust the rules, then compare the same moves in both versions. Nothing is saved until you apply the preview.</p>
    {dials.some(d=>'inferred' in d&&d.inferred)&&<p className="balance-note">Studio found settings in the game rules. Review the objective and any on-screen text after an edit. Labels and test targets stay unchanged.</p>}
    <div className="balance-dials">
      {dials.map(d=>{
        const text=values.get(d.key)??String(d.value)
        const ok=valid(d,text)
        const unit=d.unit?' '+d.unit:''
        return <div key={d.key} className="balance-dial" data-changed={changes.has(d.key)}>
          <div>
            <label htmlFor={'tune-'+d.key}>{d.label}{d.unit&&<small> · {d.unit}</small>}</label>
            <input id={'tune-'+d.key} type="number" inputMode="decimal" step={d.step} min={d.min} max={d.max}
              value={text} aria-invalid={!ok} onChange={e=>adjust(d.key,e.target.value)}/>
            <button title={'Reset '+d.label} aria-label={'Reset '+d.label} disabled={!values.has(d.key)}
              onClick={()=>adjust(d.key)}><RotateCcw/></button>
          </div>
          <input type="range" aria-label={'Adjust '+d.label} step={d.step} min={d.min} max={d.max} value={ok?text:d.value}
            aria-valuetext={(ok?text:d.value)+unit} onChange={e=>adjust(d.key,e.target.value)}/>
          <small>{ok?'Current '+d.value+unit+' · '+d.min+' to '+d.max:'Enter '+d.min+' to '+d.max+' in steps of '+d.step}</small>
        </div>
      })}
    </div>
    {dials.some(d=>d.unit==='ticks')&&<small>30 ticks = 1 second.</small>}
    <div className="lab-inputs">
      <button disabled={!values.size} onClick={()=>{set(undefined);report('');write(new Map())}}>Reset all</button>
      {!candidate&&<button className="primary" disabled={invalid||!changes.size} onClick={compare}><Play/>Compare runs</button>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {candidate&&<Comparison {...props} project={candidate}/>}
  </div>
}
