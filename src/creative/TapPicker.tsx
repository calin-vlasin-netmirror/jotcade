import {useEffect,useMemo,useRef,useState,type KeyboardEvent} from 'react'
import {MousePointerClick,Plus} from 'lucide-react'
import type {Artwork} from '../artwork'
import {useArtwork} from '../loadArtwork'
import type {CreativeProject} from './types'
import {freeRenderer} from './free/render'
import {parseInteraction} from './interactions'
import {useLab} from './useLab'
import type {Sample} from './lab'
import {HZ} from './tape'
import './tap-picker.css'

type Point={x:number;y:number}
type Props={
  project:CreativeProject;artwork?:Artwork;actions:string
  add:(value:string)=>void;done:()=>void
}

export function TapMark({point}:{point?:Point}){
  return point&&<span className="tap-mark" aria-hidden="true"
    style={{left:point.x/9.6+'%',top:point.y/5.4+'%'}}/>
}

const bound=(n:number,max:number)=>Math.min(max-1,Math.max(0,Math.floor(n)))
const keys=new Map([['ArrowLeft',[-1,0]],['ArrowRight',[1,0]],['ArrowUp',[0,-1]],['ArrowDown',[0,1]]])
function Board({project,artwork,add,actions,sample}:Omit<Props,'done'>&{sample:Sample}){
  const images=useArtwork(artwork)
  const canvas=useRef<HTMLCanvasElement>(null)
  const [ok,drawn]=useState<boolean>()
  const [aim,set]=useState<Point>({x:480,y:270})
  const command='tap '+aim.x+' '+aim.y
  const valid=parseInteraction({actions:actions?actions+';'+command:command,field:'running',op:'eq',value:1})
  const ended=sample.frame.status!=='running'
  useEffect(()=>{
    if(!images||!canvas.current)return
    try{
      const view=freeRenderer(canvas.current,project.format!,true,images,project)
      try{view.draw(sample.frame);drawn(true)}finally{view.dispose()}
    }catch{drawn(false)}
  },[sample,images,project])
  function steer(e:KeyboardEvent){
    const move=keys.get(e.key)
    if(!move)return
    e.preventDefault()
    const step=e.shiftKey?1:10
    set(p=>({x:bound(p.x+step*move[0],960),y:bound(p.y+step*move[1],540)}))
  }
  if(ok===false)return <p role="alert">Could not draw this frame. Try a keyboard sequence.</p>
  return <>
    <button type="button" className="tap-board" disabled={!ok||ended} onKeyDown={steer}
      aria-label="Place the tap target" aria-describedby="tap-hint" onClick={event=>{
        if(!event.detail){if(valid)add(command);return}
        const r=canvas.current!.getBoundingClientRect()
        set({x:bound((event.clientX-r.left)*960/r.width,960),y:bound((event.clientY-r.top)*540/r.height,540)})
      }}>
      <canvas ref={canvas} width={960} height={540} aria-hidden="true"/>
      {!ended&&<TapMark point={aim}/>}
    </button>
    <div className="lab-inputs">
      <small role="status">{ended?sample.frame.status+' · '+sample.frame.score+' pts':'Target '+aim.x+', '+aim.y} · {(sample.frame.tick/HZ).toFixed(2)}s</small>
      {!ended&&<button type="button" className="primary" disabled={!ok||!valid} onClick={()=>add(command)}><Plus/>Add tap</button>}
    </div>
    {ended?<p>This run has ended. Choose Run test or remove a move to change it.</p>:
      !valid?<p>Remove a move to fit another tap.</p>:null}
  </>
}

export function TapPicker({actions,done,...props}:Props){
  const test=useMemo(()=>parseInteraction({actions:actions||'wait',field:'running',op:'eq',value:1}),[actions])
  const report=useLab(props.project,false,test,test?undefined:empty)
  const row=report?.rows[0]
  const sample=actions?row?.frames.at(-1):row?.frames[0]
  return <section className="tap-picker" aria-label="Point and tap">
    <div className="lab-summary"><strong><MousePointerClick/>Point and tap</strong>
      <button type="button" onClick={done}>Done</button></div>
    <p id="tap-hint">Pick a spot on the game or move with the arrow keys. Hold Shift for small steps. Add tap includes a press and release.</p>
    {!test?<p role="alert">Shorten the sequence to place a tap.</p>:
      report===undefined?<p role="status">Playing the sequence…</p>:
      !sample||!row?.status?<p role="alert">The sequence stopped before this move.</p>:
      <Board {...props} actions={actions} sample={sample}/>}
  </section>
}
const empty:never[]=[]
