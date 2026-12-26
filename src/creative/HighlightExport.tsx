import {useEffect,useRef,useState} from 'react'
import {Clapperboard,X} from 'lucide-react'
import type {LoadedArtwork} from '../loadArtwork'
import {highlightFormat} from './highlight'
import type {Recording} from './recording'
import {HZ} from './tape'
import type {CreativeProject} from './types'
import './highlight.css'

function format(){
  try{
    if(typeof HTMLCanvasElement.prototype.captureStream==='function'&&typeof MediaRecorder!=='undefined')
      return highlightFormat(t=>MediaRecorder.isTypeSupported(t))
  }catch{/* Browser or privacy settings may disable recording. */}
}

type Props={project:CreativeProject;images?:LoadedArtwork;clip:Recording}
export function HighlightExport({project,images,clip}:Props){
  const [type]=useState(format)
  const [percent,report]=useState<number>()
  const [failed,fail]=useState(false)
  const [ready,save]=useState('')
  const pending=useRef<AbortController>(undefined)
  const url=useRef('')
  function release(){
    pending.current?.abort()
    pending.current=undefined
    if(url.current)URL.revokeObjectURL(url.current)
    url.current=''
  }
  useEffect(()=>release,[project,clip])
  if(!type)return null
  const name='jotcade-highlight.'+(type.startsWith('video/mp4')?'mp4':'webm')
  const duration=clip.tape.length/4/HZ
  async function start(){
    if(!type||!images||pending.current)return
    const action=new AbortController()
    pending.current=action
    report(0)
    fail(false)
    try{
      const {captureHighlight}=await import('./captureHighlight')
      if(action.signal.aborted)return
      const blob=await captureHighlight(project,images,clip,type,action.signal,report)
      if(action.signal.aborted)return
      const a=document.createElement('a')
      url.current=URL.createObjectURL(blob)
      save(url.current)
      a.href=url.current
      a.download=name
      a.click()
    }catch{if(!action.signal.aborted)fail(true)}
    finally{
      if(pending.current===action){
        pending.current=undefined
        report(undefined)
      }
    }
  }
  return <div className="lab-highlight">
    {percent!==undefined?<><progress aria-label="Video export" max={100} value={percent}/>
      <small>Exporting {percent}%</small>
      <button type="button" aria-label="Cancel export" onClick={()=>{release();report(undefined)}}><X/>Cancel</button>
    </>:ready?<><small role="status">Video ready on this device</small>
      <a href={ready} download={name}>Save again</a></>:<>
      <button type="button" disabled={!images} onClick={start}><Clapperboard/>Export clip</button>
      <small>{duration.toFixed(2)} s · Silent {type.startsWith('video/mp4')?'MP4':'WebM'} · Local only</small>
    </>}
    {failed&&<small role="alert">Export stopped. Keep this tab visible and try again, or save a frame.</small>}
  </div>
}
