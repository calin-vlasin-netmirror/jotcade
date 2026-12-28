import {useEffect,useMemo,useState} from 'react'
import {ArrowLeft,ArrowRight,Clock3,Download,Gamepad2,LoaderCircle,PencilLine,Trophy} from 'lucide-react'
import {Shell,commerce} from '../site/Shell'
import {hosted} from '../deploymentTarget'
import {api,type Project} from '../projects'
import {creativeWorld} from '../creative/world'
import {worldGame} from '../catalog'
import {buildKit,cleanSpec,kitIds,kitOf,kits,readKit,starterSpec,type KitId,type KitSpec} from './index'
import {KitOptions} from './KitOptions'
import {KitPreview} from './KitPreview'
import {sendToStudio} from './handoff'
import './kits.css'

export const kitCover=(id:KitId)=>'/art/kit-'+id+'.webp'
export function KitCards(){
  return <div className="site-grid">{kits.map(kit=><a className="site-card" href={'/kits/'+kit.id} key={kit.id}>
    <span className="site-cover"><img src={kitCover(kit.id)} alt="" width="960" height="540" loading="lazy"/></span>
    <h3>{kit.name}</h3><p>{kit.pitch}</p>
    <small><span className="site-meta"><Clock3 aria-hidden/>{kit.seconds} s</span><span className="site-meta"><Gamepad2 aria-hidden/>{kit.controls}</span></small>
  </a>)}</div>
}
export default function KitsPage({kit}:{kit?:string}){
  const id=kitIds.find(k=>k===kit)
  if(id)return <Shell current="kits"><Editor id={id}/></Shell>
  return <Shell current="kits">
    <section className="site-hero">
      <h1>Ten game formats, ready to make yours</h1>
      <p>Pick a format, change the look, the pictures, the difficulty and the rules, then play it right away. No account and no AI needed. Keep the result as a normal project and edit every line of it in Studio.</p>
      {commerce&&<div className="site-actions"><a className="outline" href="/campaigns"><Trophy/>Run a contest with one of these</a></div>}
    </section>
    {kit&&<p className="site-error" role="alert">That format does not exist. Choose one below.</p>}
    <KitCards/>
  </Shell>
}

const projectId=()=>new URLSearchParams(location.search).get('project')?.match(/^[a-f0-9-]{36}$/)?.[0]
function Editor({id}:{id:KitId}){
  const kit=kitOf(id)
  const project=hosted?projectId():undefined
  const [spec,change]=useState<KitSpec>(()=>starterSpec(id))
  const [saved,setSaved]=useState<Project>()
  const [busy,setBusy]=useState('')
  const [error,setError]=useState('')
  useEffect(()=>{
    if(!project)return
    api<{game:Project}>('/api/games/'+project).then(({game})=>{
      const found=worldGame(game.config)?readKit(game.config.creative):undefined
      if(found?.kit!==id)throw Error('This project no longer matches a format. Edit it in Studio.')
      setSaved(game);change(found)
    }).catch((e:Error)=>setError(e.message))
  },[project,id])
  const problem=useMemo(()=>{try{cleanSpec(spec);return ''}catch(e){return (e as Error).message}},[spec])
  async function update(){
    if(!saved||busy||problem)return
    setBusy('save');setError('')
    try{
      const creative=buildKit(spec)
      await api('/api/games/'+saved.id,{version:saved.version,draft:{title:creative.title,description:saved.description,
        prompt:saved.prompt,config:creativeWorld(creative),...(saved.art!==undefined&&{art:saved.art}),...(saved.artwork&&{artwork:saved.artwork})}})
      location.assign('/studio/'+saved.id)
    }catch(e){setBusy('');setError((e as Error).message)}
  }
  async function download(){
    if(busy||problem)return
    setBusy('file');setError('')
    try{
      const {standaloneProject}=await import('../pocket/export')
      const url=URL.createObjectURL(new Blob([await standaloneProject(buildKit(spec))],{type:'text/html;charset=utf-8'}))
      const link=document.createElement('a')
      link.href=url
      link.download=(spec.title.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||id)+'.html'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(url),30000)
    }catch(e){setError((e as Error).message)}
    setBusy('')
  }
  return <>
    <div className="kit-head">
      <a href="/kits"><ArrowLeft aria-hidden/>All formats</a>
      <h1>{kit.name}</h1><p>{kit.pitch} {kit.controls}.</p>
    </div>
    <div className="kit-editor">
      <div className="kit-stage"><KitPreview spec={spec}/>
        <div className="site-actions">
          {saved?<button className="primary" disabled={!!busy||!!problem} onClick={()=>void update()}>
            {busy==='save'?<LoaderCircle className="spin"/>:<PencilLine/>}Save to {saved.title}</button>:
            hosted&&!project&&<button className="primary" disabled={!!busy||!!problem} onClick={()=>{
              if(!sendToStudio(cleanSpec(spec)))setError('Your browser blocked the transfer to Studio. Allow site storage and try again.')
            }}><PencilLine/>Open in Studio</button>}
          {commerce&&!project&&(problem?<button className="outline" disabled><Trophy/>Use in a contest</button>:<a className="outline" href={'/campaigns/new?kit='+id} onClick={()=>{
            try{sessionStorage.setItem('jotcade.contest.kit',JSON.stringify(spec))}catch{/* The contest starts from the default options. */}
          }}><Trophy/>Use in a contest</a>)}
          {hosted&&<button className="outline" disabled={!!busy||!!problem} onClick={()=>void download()}>
            {busy==='file'?<LoaderCircle className="spin"/>:<Download/>}Download as a web page</button>}
        </div>
        {(error||problem)&&<p className="site-error" role="alert">{error||problem+'.'}</p>}
        <p className="site-note">{hosted?'Studio keeps your copy private until you publish it. The download is one HTML file that runs offline.':
          'Accounts and saving are available on the hosted site.'}</p>
      </div>
      <section className="site-panel" aria-label="Options">
        <KitOptions spec={spec} change={change}/>
        <button type="button" className="outline kit-reset" onClick={()=>change(starterSpec(id))}>Reset options</button>
      </section>
    </div>
    <section className="site-section"><h2>Other formats</h2>
      <nav className="kit-more" aria-label="Other formats">{kits.filter(k=>k.id!==id).map(k=>
        <a key={k.id} href={'/kits/'+k.id}><img src={kitCover(k.id)} alt="" width="160" height="90" loading="lazy"/>{k.name}<ArrowRight aria-hidden/></a>)}</nav>
    </section>
  </>
}
