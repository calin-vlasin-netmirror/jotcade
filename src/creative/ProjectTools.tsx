import { useEffect, useRef, useState } from 'react'
import { Check, FileUp } from 'lucide-react'
import { Modal } from '../ui'
import { changeFile, importProject, projectFormat, sourceLimit } from './source'
import { drawApi, modelKinds, spriteKinds } from './free/api'
import type { CreativeProject } from './types'

const errorText=(reason:unknown)=>reason instanceof Error?reason.message:'Check the selected project.'

export function ProjectImport({save,disabled}:{save:(project:CreativeProject)=>void;disabled:boolean}) {
  const picker=useRef<HTMLInputElement>(null)
  const [project,setProject]=useState<CreativeProject>()
  const [error,setError]=useState('')
  const [reading,setReading]=useState(false)
  async function load(file:File) {
    setReading(true)
    setError('')
    try {
      if(file.size>sourceLimit)throw new Error('Choose a project up to 256 KB.')
      setProject(importProject(await file.text()))
    } catch(reason) {setError(errorText(reason))}
    finally {setReading(false)}
  }
  return <div className="project-import">
    <button onClick={()=>picker.current?.click()} disabled={disabled||reading}>
      <FileUp aria-hidden="true"/>{reading?'Checking project…':'Import project'}
    </button>
    <input type="file" hidden accept=".json,application/json" ref={picker} onChange={e=>{
      const file=e.currentTarget.files?.[0]
      e.currentTarget.value=''
      if(file) void load(file)
    }}/>
    {error && <p role="alert">{error}</p>}
    {project && <Modal title="Import project" close={()=>setProject(undefined)}>
      <strong>{project.title} · {projectFormat(project)}</strong>
      <p>{project.objective}</p>
      <p>Save a private copy with the game files and design notes. Chat history, releases and player progress stay separate.</p>
      <button className="primary" disabled={disabled} onClick={()=>{save(project);setProject(undefined)}}>Save private copy</button>
      <button onClick={()=>setProject(undefined)}>Cancel</button>
    </Modal>}
  </div>
}

export function EditFile({project,file,apply,close}:{
  project:CreativeProject;file:{path:string;content:string};apply:(next:CreativeProject)=>void;close:()=>void
}) {
  const [content,setContent]=useState(file.content)
  const [error,setError]=useState('')
  const dirty=file.content!==content
  useEffect(()=>{
    if(!dirty)return
    function guard(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',guard)
    return ()=>window.removeEventListener('beforeunload',guard)
  },[dirty])
  function save(){
    try {
      const next=changeFile(project,file.path,content)
      apply(next)
      close()
    }catch(reason) {setError(errorText(reason))}
  }
  return <Modal title={'Edit '+file.path} close={close} busy={dirty}>
    <section className="project-edit">
      {file.path==='game.json' && <p>Only title and objective can change here.</p>}
      {file.path.endsWith('.js') && <details>
        <summary>Writing game scripts</summary>
        <p>Studio runs a limited subset of JavaScript. In init.js, store the starting state on <code>s</code>. Update.js runs 30 times a second. Draw.js reads the state and paints each frame.</p>
        <p>Read controls from <code>i.left</code>, <code>i.right</code>, <code>i.up</code>, <code>i.down</code>, <code>i.a</code>, <code>i.b</code> and <code>i.c</code>. Use <code>i.tap</code> with <code>i.x</code> and <code>i.y</code> for taps or clicks.</p>
        <p>In update.js, set points with <code>score(s.points)</code> and end the game with <code>win()</code> or <code>lose()</code>.</p>
        <p>Draw in a 960 × 540 view. Use hex colors like #C8FF46.</p>
        <pre><code>{Object.entries(drawApi)
          .filter(([name])=>project.format==='3d'||!['camera','box','sphere','cylinder','cone','model','sky'].includes(name))
          .map(([name,args])=>name+'('+args+')').join('\n')}</code></pre>
        <p>Sprites · {spriteKinds.join(', ')}</p>
        {project.format==='3d' && <p>Models · {modelKinds.join(', ')}</p>}
      </details>}
      {file.path.endsWith('.jot') && <details>
        <summary>Writing Jot scripts</summary>
        <p>Write one event rule per line. Use entity IDs from the scene file. Variables start at zero and persist across scenes.</p>
        <pre><code>{'on touch key -> hide key; set found 1\non use gate if found == 1 -> open gate\non touch exit if found == 1 -> win'}</code></pre>
        <p>For a custom model, add a box, ball, cone or cylinder per line. Set the two opposite corners from 0 to 16 and choose a hex color or tint.</p>
        <pre><code>{'// @model panel box 1 0 2 15 14 13 #233448\n// @model panel box 3 8 13 13 12 15 tint glow'}</code></pre>
      </details>}
      <textarea aria-label="File contents" spellCheck={false} autoCapitalize="none" autoCorrect="off" value={content}
        maxLength={sourceLimit} onChange={e=>{setContent(e.target.value);setError('')}}/>
      {error && <p role="alert">{error}</p>}
      <p>Studio checks all files, then saves a new private version. Play it before publishing.</p>
      <div className="project-actions">
        <button className="outline" onClick={close}>{dirty?'Discard':'Cancel'}</button>
        <button className="primary" disabled={!dirty} onClick={save}><Check aria-hidden="true"/>Check &amp; apply</button>
      </div>
    </section>
  </Modal>
}
