import {useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Check,LockKeyhole,Palette} from 'lucide-react'
import {activeKit,atmospheres,compatibleFamily,defaultKit,grades,kitCover,kitNames,templateDraft,type ArtKit} from './artKits'
import {api,type Draft,type Project} from './projects'
import {StudioPreview} from './StudioPreview'
import {Brand} from './ui'
import './art-direction.css'

export function ArtDirection({draft,edit,optional=true}:{
  draft:Draft;edit:(patch:Partial<Draft>)=>void;optional?:boolean
}){
  const family=compatibleFamily(draft.config)
  if(!family)return null
  const kit=activeKit(draft)
  const cover=kitCover(draft)
  const custom=Object.keys(draft.artwork??{}).length>0
  return <section className="art-direction" aria-label="Art direction">
    <h2><Palette aria-hidden="true"/>{kitNames[family]} HD</h2>
    {custom?<p>Custom assets take priority. Remove them in Art Studio to use this kit.</p>:<>
      {optional&&<div className="engine-picker" role="group" aria-label="Artwork source">
        <button type="button" aria-pressed={!kit} onClick={()=>edit({kit:undefined})}>Standard</button>
        <button type="button" aria-pressed={!!kit} onClick={()=>edit({kit:kit??defaultKit(family)})}>HD kit</button>
      </div>}
      {kit&&<>
        <div className="kit-grades" role="group" aria-label="Color grade">
          {(Object.keys(grades) as ArtKit['grade'][]).map(grade=><button key={grade} type="button"
            aria-pressed={kit.grade===grade} onClick={()=>edit({kit:{...kit,grade}})}>
            <img style={{filter:grades[grade]}} alt="" src={'/brand/'+cover+'-hd.webp'}/>
            {grade}{kit.grade===grade && <Check aria-hidden="true"/>}
          </button>)}
        </div>
        <label>Atmosphere
          <select value={kit.atmosphere} onChange={e=>edit({kit:{...kit,atmosphere:e.target.value as ArtKit['atmosphere']}})}>
            {Object.entries(atmospheres).map(([key,title])=><option key={key} value={key}>{title}</option>)}
          </select>
        </label>
        <p>Play the preview to see the effects. Player motion preferences take priority.</p>
      </>}
    </>}
  </section>
}

// Link visits are read-only. The creator explicitly confirms a new private
// project, even when they return here after signing in.
export function TemplateStudio({slug}:{slug:string}){
  const [draft,setDraft]=useState(()=>templateDraft(slug))
  const [busy,setBusy]=useState(false)
  const pending=useRef(false)
  const [error,setError]=useState('')
  if(!draft)return <main className="missing"><Brand/><h1>Template unavailable</h1>
    <a className="outline" href="/explore">Explore games</a></main>
  const valid=!!draft.title.trim() && !/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(draft.title)
  function edit(patch:Partial<Draft>){setDraft(current=>current&&({...current,...patch}));setError('')}
  async function create(){
    if(!draft||!valid||pending.current)return
    pending.current=true
    setBusy(true)
    setError('')
    try{
      const {game}=await api<{game:Project}>('/api/games',{draft})
      location.replace('/studio/'+game.id+'#preview')
    }catch(e){
      setError(e instanceof Error?e.message:'Could not save your game.')
      pending.current=false
      setBusy(false)
    }
  }
  return <div className="page studio kit-workspace">
    <header className="kit-nav"><Brand/><a href={'/play/'+slug}><ArrowLeft/>Back to game</a></header>
    <main className="template-studio">
      <form onSubmit={e=>{e.preventDefault();void create()}}>
        <small><LockKeyhole aria-hidden="true"/>Private template · No credits needed</small>
        <h1>Make it yours</h1>
        <p>Keep the artwork and game rules. Once saved, change the gameplay in Studio or ask AI for an edit.</p>
        <fieldset disabled={busy}>
          <label>Game title<input required maxLength={60} value={draft.title} onChange={e=>edit({title:e.target.value})}/></label>
          {!valid&&<p role="alert">Enter a title without angle brackets or formatting characters.</p>}
          <ArtDirection draft={draft} edit={edit} optional={false}/>
        </fieldset>
        {error&&<p role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy||!valid}>
          {busy?'Saving…':'Create private draft'}<ArrowRight aria-hidden="true"/>
        </button>
      </form>
      <StudioPreview draft={draft} busy={busy}/>
    </main>
  </div>
}
