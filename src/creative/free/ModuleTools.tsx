import { hostedProduction } from '../../deploymentTarget'
import {useEffect,useRef,useState} from 'react'
import {api} from '../../projects'
import {Blocks,ChevronDown,Download,Plus,Trash2,Upload} from 'lucide-react'
import type {CreativeProject} from '../types'
import {checkProject} from '../project'
import {maxModules,moduleId,moduleTemplates,sourceBudget,sourceSize} from './modules'
import {exportPack,installPack,packLimit,readPack,removeModule,verifyPack} from './moduleSdk'
import './module-tools.css'
import PlacementEditor from './PlacementEditor'

type Purchase={offer:string;creator:string|null;version:number|null;title:string|null;files:CreativeProject['scripts']}
type PackReview={files:Purchase['files'];index:ReturnType<typeof verifyPack>}

export default function ModuleTools({project,apply,disabled}:{
  project:CreativeProject;apply:(next:CreativeProject)=>void;disabled?:boolean
}){
  const [template,setTemplate]=useState(moduleTemplates[0])
  const [id,setId]=useState(template.id)
  const [error,setError]=useState('')
  const [source,setSource]=useState(template.source)
  const files=project.scripts.slice(3)
  const [purchases,browse]=useState<Purchase[]>()
  const [review,setReview]=useState<PackReview>()
  const picker=useRef<HTMLInputElement>(null)
  const reviewPanel=useRef<HTMLElement>(null)
  useEffect(()=>{if(review)reviewPanel.current?.scrollIntoView({block:'nearest'})},[review])
  useEffect(()=>setReview(undefined),[source,id])
  const [loading,wait]=useState(false)
  async function loadPurchases(){
    wait(true)
    try{
      const result=await api<{packs:Purchase[]}>('/api/games/exchange',{action:'purchases'})
      browse(result.packs);setError('')
    }catch{setError('Unable to load purchased modules.')}
    finally{wait(false)}
  }
  const total=sourceSize(project.scripts)
  function update(scripts:CreativeProject['scripts']){
    const next={...project,scripts}
    const [issue]=checkProject(next)
    if(issue){setError(issue);return}
    setError('');setReview(undefined);apply(next)
  }
  function add(){
    if(!moduleId(id)){setError('Use a new lowercase module name of 1–24 letters, numbers or underscores. Start with a letter.');return}
    if(files.some(file=>file.id===id)){setError('A module with this name already exists.');return}
    update([...project.scripts,{id,source:source.trim()}])
  }
  function reviewPack(parts:Purchase['files']){
    try{setReview({files:parts,index:verifyPack(parts)});setError('')}
    catch(e){setReview(undefined);setError((e as Error).message)}
  }
  function change(build:()=>Purchase['files']){
    try{update(build())}
    catch(e){setError((e as Error).message)}
  }
  async function readFile(file:File){
    wait(true);setReview(undefined)
    try{
      if(file.size>packLimit)throw Error('Choose a module pack up to 260 KiB.')
      reviewPack(readPack(await file.text()).files)
    }catch(e){setError(e instanceof SyntaxError?'Choose a Jotcade module JSON file.':(e as Error).message)}
    finally{wait(false)}
  }
  function download(id?:string){
    try{
      const json=JSON.stringify(exportPack(files,id))
      const link=document.createElement('a')
      const url=URL.createObjectURL(new Blob([json],{type:'application/json'}))
      link.href=url;link.download=(id??'modules')+'.jotmodule.json'
      try{link.click()}finally{setTimeout(()=>URL.revokeObjectURL(url),5000)}
      setError('')
    }catch(e){setError((e as Error).message)}
  }
  return <><details className="module-tools">
    <summary><Blocks aria-hidden/>Reusable modules <small>{files.length}/{maxModules}</small><ChevronDown aria-hidden/></summary>
    <div className="module-area">
      <div className="module-budget">
        <span>Source budget</span><span>{total.toLocaleString('en-US')} / {sourceBudget.toLocaleString('en-US')}</span>
        <progress aria-label="Source characters" value={total} max={sourceBudget}/>
      </div>
      <div className="module-io">
        <input hidden type="file" ref={picker} accept=".json,application/json" aria-label="Module pack file" onChange={event=>{
          const file=event.target.files?.[0];event.target.value=''
          if(file)void readFile(file)
        }}/>
        <button type="button" className="outline" disabled={loading||disabled} onClick={()=>picker.current?.click()}><Upload aria-hidden/>Import pack</button>
        {!!files.length&&<button type="button" className="outline" onClick={()=>download()}><Download aria-hidden/>Export pack</button>}
      </div>
      {files.map(f=><div key={f.id} className="module-file">
        <code>{f.id}.js</code>
        <button type="button" aria-label={'Export '+f.id+'.js with dependencies'} title="Export with dependencies" className="icon"
          onClick={()=>download(f.id)}><Download aria-hidden/></button>
        <button type="button" aria-label={'Remove '+f.id+'.js'} className="icon"
          disabled={disabled} onClick={()=>change(()=>removeModule(project.scripts,f.id))}><Trash2 aria-hidden/></button>
      </div>)}
      {!!files.length&&<small>Exports include the selected functions and required modules. Only share code you own.</small>}
      <p>Use a helper from init, update or draw. For automatic connections, try Score streak or Guild standing and review the hooks.</p>
      {files.length<maxModules&&<>
        {!hostedProduction && <button className="outline" type="button" disabled={loading||disabled} onClick={loadPurchases}>{loading?'Loading…':'My purchases'}</button>}
        {purchases&&(purchases.length?purchases.map(pack=><div key={pack.offer} className="module-purchase">
          <b>{pack.title??'Purchased pack'} {pack.creator&&'· @'+pack.creator+' · v'+pack.version}</b>
          <p>Choose a file to review its code below.</p>
          <div className="module-templates">{pack.files.map(file=><button type="button" key={file.id}
            aria-pressed={id===file.id&&file.source===source} disabled={disabled}
            onClick={()=>{setId(file.id);setSource(file.source);setError('')}}>{file.id}.js</button>)}</div>
          <button className="outline" type="button" disabled={disabled} onClick={()=>reviewPack(pack.files)}>Review complete pack</button>
        </div>):<small>No purchased modules yet.</small>)}
        <div className="module-templates" role="group" aria-label="Module templates">
          {moduleTemplates.map(t=><button type="button" key={t.id} aria-pressed={t===template} onClick={()=>{
            setTemplate(t);setId(t.id);setSource(t.source);setError('')
          }}>{t.name}</button>)}
        </div>
        <label>Module name<input type="text" value={id} maxLength={24} autoComplete="off" spellCheck={false}
          onChange={event=>setId(event.target.value)}/></label>
        <label>Functions<textarea rows={7} value={source} spellCheck={false} maxLength={sourceBudget}
          onChange={event=>setSource(event.target.value)}/></label>
        {source===template.source&&<small>{template.source.includes('@jotcade-hook')?template.use:<>Example call <code>{template.use}</code></>}</small>}
        {source.includes('@jotcade-hook')?
          <button type="button" className="outline" disabled={disabled} onClick={()=>reviewPack([{id,source:source.trim()}])}>Review hooks</button>:
          <button type="button" className="outline" disabled={disabled||!source.trim()} onClick={add}><Plus aria-hidden/>Add module</button>}
      </>}
      {review&&<section className="module-purchase module-review" aria-label="Pack review" ref={reviewPanel}>
        <b>Review {review.files.length} {review.files.length===1?'module':'modules'}</b>
        {review.index.map((row,j)=><details key={row.id}>
          <summary>{row.id}.js · View code</summary>
          <code>{row.provides.join(' · ')}</code>
          {!!row.needs.length&&<p>Uses {row.needs.join(', ')}</p>}
          <pre>{review.files[j].source}</pre>
        </details>)}
        <button type="button" className="outline" disabled={disabled} onClick={()=>change(()=>installPack(project.scripts,review.files))}>Add functions only</button>
        {review.index.some(row=>row.hooks.length>0)&&<>
          <p>Connect these calls at the end of each script to activate the pack.</p>
          {review.index.flatMap(row=>row.hooks.map(h=><code key={h.phase+h.name}>{h.phase} → {h.name}()</code>))}
          <button type="button" className="primary" disabled={disabled} onClick={()=>change(()=>installPack(project.scripts,review.files,true))}>Install &amp; connect</button>
        </>}
        <button type="button" onClick={()=>{setReview(undefined);setError('')}}>Cancel import</button>
      </section>}
      {error&&<p role="alert">{error}</p>}
    </div>
  </details>
    <PlacementEditor project={project} apply={apply} disabled={disabled}/>
  </>
}
