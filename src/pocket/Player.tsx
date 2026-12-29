import {useEffect,useMemo,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ArrowLeft,Play,RotateCcw} from 'lucide-react'
import TryPlayer from '../TryPlayer'
import type {CreativeProject} from '../creative/types'
import {LaunchControls} from '../creative/free/ControlHelp'
import {controlGuide} from '../creative/free/controlGuide'
import type {FreeFrame} from '../creative/free/api'
import {freeRenderer} from '../creative/free/render'
import {label,localizedFrame,preference} from '../creative/free/rewards'
import {loadModels,packModels} from '../models3d/library'
import {usedModels} from '../creative/free/usedModels'
import './player.css'

// A single immutable URL shared with freeSession for this document's lifetime.
// It contains the interpreter only. Project data crosses via postMessage.
declare const __POCKET_WORKER__:string

function Poster({project}:{project:CreativeProject}){
  const ref=useRef<HTMLCanvasElement>(null)
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    const canvas=ref.current!
    let worker:Worker|undefined
    function stop(){clearTimeout(timeout);worker?.terminate()}
    function fail(){stop();setFailed(true)}
    const timeout=setTimeout(fail,14000)
    try{
      worker=new Worker(__POCKET_WORKER__)
      worker.onerror=worker.onmessageerror=fail
      worker.onmessage=({data}:MessageEvent<{frame?:FreeFrame}>)=>{
        stop()
        const {frame}=data
        if(!frame){fail();return}
        void loadModels(usedModels(project)).then(()=>{try{
          const view=freeRenderer(canvas,project.format!,true,undefined,project)
          try{view.draw(localizedFrame(frame,preference()))}
          finally{view.dispose()}
        }catch{fail()}})
      }
      worker.postMessage({project,resume:''})
    }catch{fail()}
    return stop
  },[project])
  return <div className="cover">
    <canvas ref={ref} width={960} height={540} aria-label={project.title+' opening scene'} role="img"/>
    {failed&&<span role="status">Preview unavailable. {project.format==='3d'?'Use a browser with WebGL 2.':'Try starting the game.'}</span>}
  </div>
}

function Player({project,attribution}:{project:CreativeProject;attribution?:string}){
  const [play,setPlay]=useState(0)
  const start=useRef<HTMLButtonElement>(null)
  useEffect(()=>{start.current?.focus({preventScroll:true})},[play])
  const guide=useMemo(()=>controlGuide(project),[project])
  const locale=preference()
  function change(value:number){
    setPlay(value)
    window.scrollTo(0,0)
  }
  if(play)return <main className="playing creative-guest">
    <nav aria-label="Game">
      <button className="back" aria-label="Back to menu" onClick={()=>change(0)}>
        <ArrowLeft aria-hidden/>Menu
      </button>
      <button aria-label="Restart" title="Restart" onClick={()=>change(play+1)}><RotateCcw aria-hidden/></button>
    </nav>
    <TryPlayer key={play} project={project}/>
  </main>
  return <main className="menu">
    <div className="art">
      <Poster project={project}/>
      <div className="caption"><span>{project.format!.toUpperCase()} game</span><i/>Single player</div>
    </div>
    <div className="intro">
      <h1 dir="auto">{project.title}</h1>
      <p lang={locale} dir="auto">{label(project.objective,locale)}</p>
      {attribution&&<small dir="auto">{attribution}</small>}
      <button ref={start} className="primary start" onClick={()=>change(1)}><Play fill="currentColor" aria-hidden/>Play game</button>
      <LaunchControls guide={guide} locale={locale}/>
    </div>
  </main>
}

const root=createRoot(document.getElementById('root')!)
try{
  const encoded=document.getElementById('game')!.textContent!
  const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))
  const {attribution,models,...project}:CreativeProject&{attribution?:unknown;models?:Record<string,string>}=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if(!project||!['2d','3d'].includes(project.format!)||!Array.isArray(project.scripts)||
    typeof project.title!=='string'||typeof project.objective!=='string')throw Error('Invalid game')
  if(models)packModels(models)
  document.title=project.title+' · Jotcade'
  root.render(<Player project={project} attribution={typeof attribution==='string'?attribution:undefined}/>)
}catch{
  root.render(<main role="alert"><h1>Couldn’t open this game</h1><p>Get a fresh copy of the HTML file and open it in your browser.</p></main>)
}
