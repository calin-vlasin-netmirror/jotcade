import { lazy, Suspense, useLayoutEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronDown, CodeXml, Download, Files, Map as MapIcon, NotebookPen, Pencil } from 'lucide-react'
import { checkProject, projectFiles } from './project'
import { modelRecipes } from './recipes'
import { downloadProject, projectFormat } from './source'
import {keyboardLabel} from './free/keyboard'
import { EditFile } from './ProjectTools'
import type { CreativeProject } from './types'
import {readBrief,writeBrief,briefLimit} from './brief'
import './project-panel.css'
const SceneEditor=lazy(()=>import('./SceneEditor'))
const ModuleTools=lazy(()=>import('./free/ModuleTools'))
const Inspector=lazy(()=>import('./free/InspectorPanel'))

function CreatorBrief({project,apply,disabled}:{project:CreativeProject;apply:(next:CreativeProject)=>void;disabled?:boolean}){
  const {brief,notes}=readBrief(project.memory)
  const [value,edit]=useState(brief)
  const [error,report]=useState('')
  function save(){
    const next={...project,memory:writeBrief(value,notes)}
    const [issue]=checkProject(next)
    if(issue){report(issue);return}
    apply(next)
  }
  return <details className="creator-brief">
    <summary><NotebookPen aria-hidden="true"/>Creator brief <small>{brief?'Pinned':'Optional'}</small><ChevronDown aria-hidden="true"/></summary>
    <p>Pin the story, visual style and rules to preserve across AI edits. Saving creates a private version. Your brief stays out of published games.</p>
    <textarea aria-label="Creator brief" rows={4} maxLength={briefLimit} value={value}
      placeholder="Keep the lake at night. Use one button to jump. Each world ends with a rescue."
      onChange={e=>{edit(e.target.value);report('')}}/>
    {error&&<p role="alert">{error}</p>}
    <div className="project-actions"><button type="button" className="outline" disabled={disabled||value.trim()===brief}
      onClick={save}>{value.trim()?'Save brief':'Remove brief'}</button><small>{value.length} / {briefLimit}</small></div>
  </details>
}

const plural=(n:number,noun:string)=>n+' '+noun+(n===1?'':'s')
export function projectSummary(project:CreativeProject) {
  return [project.format ? projectFormat(project) : plural(project.scenes.length,'scene'),plural(project.scripts.length,'script')].join(' · ')
}

export function changedFiles(before:CreativeProject,after:CreativeProject) {
  const old=new Map(projectFiles(before).map(({path,content})=>[path,content]))
  const next=new Map(projectFiles(after).map(({path,content})=>[path,content]))
  const previous=keyboardLabel(before.keyboard),current=keyboardLabel(after.keyboard)
  const rows=[...new Set([...old.keys(),...next.keys()])].flatMap(path=>old.get(path)===next.get(path) ? [] :
    [[path,!old.has(path)?'—':'Saved',!next.has(path)?'Removed':old.has(path)?'Updated':'Added']])
  if(previous!==current)rows.unshift(['Keyboard controls',previous,current])
  return rows
}

// Sources are text nodes, including script contents and generated filenames.
export function ProjectPanel({project,before,apply,disabled,collapsed,onOccupied}:{
  project:CreativeProject;before?:CreativeProject;apply?:(next:CreativeProject)=>void;disabled?:boolean;collapsed?:boolean;onOccupied?:(occupied:boolean)=>void
}) {
  const [selection,setSelection]=useState('')
  const [showSource,setShowSource]=useState(!!apply&&!collapsed)
  const [editing,setEditing]=useState(false)
  const [layout,setLayout]=useState(false)
  const checks=useMemo(()=>checkProject(project),[project])
  const models=useMemo(()=>checks.length||project.format?[]:Array.from(modelRecipes(project)),[checks,project])
  const files=useMemo(()=>projectFiles(project),[project])
  const changes=useMemo(()=>before?changedFiles(before,project):[],[before,project])
  const selected=files.find(file=>file.path===selection)??files[0]
  const [open,setOpen]=useState(!!apply&&!collapsed)
  useLayoutEffect(()=>{
    if(!open||!onOccupied)return
    onOccupied(true)
    return ()=>onOccupied(false)
  },[open,onOccupied])
  return <details className="project-browser" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary aria-label="Project files">
      <Files aria-hidden="true"/>Project files
      <small>{projectSummary(project)}</small><ChevronDown aria-hidden="true"/>
    </summary>
    {open && <div className="project-body">
      {checks.length ? <p role="alert">{checks.join(' · ')}</p> :
        <p className="project-check"><CheckCircle2 aria-hidden="true"/>Project checks passed</p>}
      {apply&&<CreatorBrief key={project.memory} project={project} apply={apply} disabled={disabled}/>}
      {apply&&project.format&&!checks.length&&<Suspense fallback={<p>Loading Inspector…</p>}>
        <Inspector project={project} apply={apply} disabled={disabled} preview={!!collapsed}/>
      </Suspense>}
      <div className="project-tabs" role="group" aria-label="Project view">
        <button aria-pressed={!showSource} onClick={()=>setShowSource(false)}><NotebookPen aria-hidden="true"/>Overview</button>
        <button aria-pressed={showSource} onClick={()=>setShowSource(true)}><CodeXml aria-hidden="true"/>Source ({files.length})</button>
      </div>
      {showSource && selected ? <>
        <select value={selected.path} aria-label="Project file" onChange={e=>setSelection(e.target.value)}>
          {files.map(({path})=>{
            const change=changes.find(row=>row[0]===path)
            return <option key={path} value={path}>{path}{change&&' · '+change[2]}</option>
          })}
        </select>
        <pre key={selected.path} tabIndex={0}><code>{selected.content}</code></pre>
        {editing && apply && <EditFile project={project} file={selected} apply={apply} close={()=>setEditing(false)}/>}
      </> : <>
        <strong>Objective</strong><p>{project.objective}</p>
        <strong>Project memory</strong><p>{readBrief(project.memory).notes || 'No notes yet.'}</p>
        {project.format ? <>
          <strong>Game scripts</strong>
          {project.scripts.map(script=><div key={script.id} className="project-scene">
            <CodeXml aria-hidden="true"/>{script.id}.js
            <small>{plural(script.source.split('\n').length,'line')}</small>
          </div>)}
        </> : <strong>Scenes</strong>}
        {project.scenes.map(scene=><div key={scene.id} className="project-scene">
          <MapIcon aria-hidden="true"/><span>{scene.name}</span>
          <small>{scene.map[0].length} × {scene.map.length} · {plural(scene.entities.length,'object')}</small>
          <i style={{background:scene.wall}} title={'Wall · '+scene.wall}/>
          <i style={{background:scene.floor}} title={'Floor · '+scene.floor}/>
          <i style={{background:scene.sky}} title={'Sky · '+scene.sky}/>
        </div>)}
        {!!models.length && <>
          <strong>Custom models ({models.length})</strong>
          {models.map(([id,parts])=><div className="project-scene" key={id}>
            <CodeXml aria-hidden="true"/>{id}<small>{plural(parts.length,'part')}</small>
          </div>)}
        </>}
      </>}
      <div className="project-actions">
        {apply&&!project.format&&<button className="outline" onClick={()=>setLayout(true)} disabled={disabled}>
          <MapIcon aria-hidden="true"/>Scene editor</button>}
        {showSource && selected && apply && <button className="primary" onClick={()=>setEditing(true)} disabled={disabled}>
          <Pencil aria-hidden="true"/>Edit source</button>}
        <button className="outline" onClick={()=>downloadProject(project)}><Download aria-hidden="true"/>Export JSON</button>
      </div>
      {apply&&<Suspense fallback={<p>Loading tools…</p>}>
        {project.format?<ModuleTools project={project} apply={apply} disabled={disabled}/>:
          layout?<SceneEditor project={project} preview={apply} close={()=>setLayout(false)} saveDirect/>:null}
      </Suspense>}
      <small>Exports include project memory. Review it before sharing.</small>
    </div>}
  </details>
}
