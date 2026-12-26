import {useMemo,useState} from 'react'
import {ChevronDown,RotateCcw,SlidersHorizontal} from 'lucide-react'
import type {CreativeProject} from '../types'
import {inspectProject,fieldError,patchInspector,type InspectorField} from './inspector'
import './inspector.css'

function Field({field,value,change,searching}:{
  field:InspectorField;value:string;change:(v:string)=>void;searching:boolean
}){
  const error=fieldError(field,value)
  const label=field.label
  const hex=value.length<=5?'#'+value.slice(1).split('').map(c=>c+c).join(''):value
  return <div className="inspector-field" data-changed={field.value!==value}>
    <div>
      <span>{label}</span>
      <small>{searching&&field.section+' · '}{field.script}.js</small>
    </div>
    <div className="inspector-input">
      {field.kind==='boolean'?
        <label><input aria-label={label} type="checkbox" checked={value==='true'}
          onChange={e=>change(String(e.target.checked))}/>{value==='true'?'On':'Off'}</label>:
        field.kind==='color'?<>
          <input aria-label={label+' picker'} type="color" value={error?'#000000':hex.slice(0,7)}
            onChange={e=>change(e.target.value+(error?'':hex.slice(7)))}/>
          <input aria-label={label} aria-invalid={!!error} type="text" maxLength={9}
            value={value} onChange={e=>change(e.target.value)}/>
        </>:field.kind==='number'?
          <input aria-label={label} aria-invalid={!!error} type="number" step="any"
            value={value} onChange={e=>change(e.target.value)}/>:
          <textarea aria-label={label} aria-invalid={!!error} rows={2} maxLength={512}
            value={value} onChange={e=>change(e.target.value)}/>}
      {field.value!==value&&<button type="button" aria-label={'Reset '+label}
        title={'Reset to '+field.value} onClick={()=>change(field.value)}><RotateCcw aria-hidden="true"/></button>}
    </div>
    {error&&<p className="inspector-invalid">{error}</p>}
  </div>
}

const pageSize=12
export default function InspectorPanel({project,apply,disabled,preview}:{
  project:CreativeProject;apply:(project:CreativeProject)=>void;disabled?:boolean;preview:boolean
}){
  const fields=useMemo(()=>inspectProject(project),[project])
  const groups=useMemo(()=>Array.from(new Set(fields.map(f=>f.section))),[fields])
  const [selected,select]=useState('')
  const [query,search]=useState('')
  const [limit,show]=useState(pageSize)
  const [error,report]=useState('')
  const [draft,setDraft]=useState({scripts:project.scripts,edits:new Map<string,string>()})
  // Discard stale offsets whenever another editing tool replaces the scripts.
  if(draft.scripts!==project.scripts){
    setDraft({scripts:project.scripts,edits:new Map()})
    report('')
  }
  const {edits}=draft
  const group=groups.includes(selected)?selected:groups[0]
  const term=query.trim().toLowerCase()
  const visible=fields.filter(f=>term?(f.section+' '+f.label+' '+f.script).toLowerCase().includes(term):f.section===group)
  const invalid=fields.find(f=>edits.has(f.id)&&fieldError(f,edits.get(f.id)!))
  function update(next:Map<string,string>){
    setDraft({scripts:project.scripts,edits:next})
    report('')
  }
  function change(field:InspectorField,value:string){
    const next=new Map(edits)
    if(field.value===value)next.delete(field.id)
    else next.set(field.id,value)
    update(next)
  }
  function submit(){
    try{
      const next=patchInspector(project,edits)
      apply(next)
      update(new Map())
    }catch(e){report(e instanceof Error?e.message:'Check your settings and try again.')}
  }
  return <details className="game-inspector">
    <summary aria-label="Inspector"><SlidersHorizontal aria-hidden="true"/>Inspector
      <small>{edits.size?edits.size+' changed':fields.length+' settings'}</small><ChevronDown aria-hidden="true"/>
    </summary>
    {!fields.length?<p>No editable settings found. Use a starting value like <code>s.speed = 5</code> in init.js.</p>:
      <fieldset disabled={disabled} aria-label="Game settings">
        <p>Adjust starting values and visuals without using credits. {preview?'Preview and playtest before saving a version.':'Update the draft to try your changes.'}</p>
        <input type="search" value={query} placeholder="Find a setting in any section" aria-label="Find a setting"
          onChange={e=>{search(e.target.value);show(pageSize)}}/>
        {!term&&<select aria-label="Inspector section" value={group}
          onChange={e=>{select(e.target.value);show(pageSize)}}>
          {groups.map(g=><option key={g} value={g}>{g}</option>)}
        </select>}
        {!visible.length&&<p>No matching settings. Try a shorter name.</p>}
        <div className="inspector-list">
          {visible.slice(0,limit).map(f=><Field key={f.id} field={f} value={edits.get(f.id)??f.value}
            searching={!!term} change={v=>change(f,v)}/>)}
          {visible.length>limit&&<button className="outline" type="button"
            onClick={()=>show(limit+pageSize)}>More settings ({visible.length-limit} left)</button>}
        </div>
        {invalid?<p role="alert">Check {invalid.section} · {invalid.label}</p>:error&&<p role="alert">{error}</p>}
        <div className="inspector-actions">
          <button className="outline" type="button" disabled={!edits.size} onClick={()=>update(new Map())}>
            Reset all{edits.size?' ('+edits.size+')':''}
          </button>
          <button className="primary" type="button" disabled={!edits.size||!!invalid}
            onClick={submit}>{preview?'Preview settings':'Update draft'}</button>
        </div>
      </fieldset>}
  </details>
}
