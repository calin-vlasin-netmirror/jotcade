import {useState} from 'react'
import type {GameDesign,Architecture} from './types'
import {estimateBuild} from './architecture'
import './blueprint.css'

const labels={actors:'Characters & roles',layout:'World & navigation',progression:'Difficulty & progression',economy:'Resources & trade'}
const fields=Object.keys(labels) as (keyof typeof labels)[]
export function Blueprint({design,index,revise}:{design:GameDesign;index:number;revise?:(s:string)=>void}){
  const a=design.architecture
  const cost=estimateBuild(design,index)
  const [notes,set]=useState('')
  return <section className="jc-plan">
    {a&&!!a.conflicts.length&&<div className="jc-conflicts" role="alert">
      <h4>Choose how the rules should work</h4>
      <p>Building has paused before the first step. Earlier versions are safe.</p>
      {a.conflicts.map((row,i)=><div key={i}><strong>{row.problem}</strong><p>{row.resolution}</p></div>)}
      {revise&&<>
        <button type="button" className="cb-link" onClick={()=>set(a.conflicts.map(x=>x.resolution).join('\n'))}>Use suggested resolutions</button>
        <label>Your decision<textarea value={notes} maxLength={900} rows={3} onChange={e=>set(e.target.value)}/></label>
        <button type="button" className="primary" disabled={!notes.trim()} onClick={()=>revise(notes)}>Revise design · 1 AI request</button>
      </>}
    </div>}
    {!!design.engineGaps?.length&&<p className="jc-gaps">Written from scratch, because the ready MOBA engine does not have: {design.engineGaps.join('; ')}. Remove this from your idea to start from the engine, which costs less.</p>}
    <details open={!!a&&index===0}>
      <summary>Game architecture · {cost.format}</summary>
      {!!cost.steps&&<small>{cost.scope} · {cost.steps} steps left · ${cost.reservation} reserved before retries</small>}
      {a?<><div className="jc-contracts">{a.systems.map((s,i)=><div key={i}>
        <strong>{s.name}</strong><span>{s.input} <b>→</b> {s.output}</span>
      </div>)}</div>
      {fields.map(k=><p key={k}><strong>{labels[k]}</strong> {a[k]}</p>)}</>:<p dir="auto">{design.goal}</p>}
      {cost.steps>0&&<small>{cost.checks} planned control checks · {cost.manual} planned manual checks. Scope is an estimate based on remaining work.</small>}
    </details>
  </section>
}

export function ArchitectureFields({value,set}:{value:Architecture;set:(a:Architecture)=>void}){
  return <details><summary>Edit game architecture</summary>
    {fields.map(k=><label key={k}>{labels[k]}<textarea required rows={2} maxLength={220} value={value[k]} onChange={e=>set({...value,[k]:e.target.value})}/></label>)}
    {value.systems.map((row,i)=><fieldset key={i}><legend>System {i+1}</legend>
      {(['name','input','output'] as const).map(k=><label key={k}>{k}
        <input required value={row[k]} maxLength={k==='name'?70:140} onChange={e=>set({...value,systems:value.systems.map((r,j)=>j===i?{...r,[k]:e.target.value}:r)})}/></label>)}
    </fieldset>)}
  </details>
}
