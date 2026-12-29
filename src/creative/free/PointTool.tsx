import {useEffect,useMemo,useRef,useState,type FormEvent} from 'react'
import {createPortal} from 'react-dom'
import {tr} from '../../i18n/translate'
import {Check,MousePointerClick,Sparkles,Undo2,X} from 'lucide-react'
import type {CreativeProject} from '../types'
import type {Quote} from '../../coins'
import {CoinQuote} from '../../CoinQuote'
import type {FreeFrame} from './api'
import type {FreeSnapshot} from './game'
import {paintSlot} from './palette'
import {cropped,midpoint,type Opening,type Point} from './pickScene'
import {momentScene,pointAt,pointBrief,quickPaint,quickWords,shapes,type Quick,type Target} from './pointing'
import './point-tool.css'

export type Pointing={
  /** Saves a free change as a new version. */
  keep:(next:CreativeProject,note:string,tape:string)=>Promise<boolean>
  /** Sends a change to the AI, with the words of the creator first. */
  ask:(request:string)=>void
  quote:(request:string)=>Quote|undefined
}
const tones=['#ff5a4f','#ff962f','#fdda4e','#4ad98b','#35c9ff','#5b7cff','#b06bff','#ff8ac2','#ffffff','#2a2d38']
const words=(error:unknown)=>error instanceof Error?error.message:'This cannot be changed here. Describe it for the AI.'

/** The creator taps a thing in the paused game and says what to change. */
export default function PointTool({project,state,tape,screen,show,close,pointing}:{
  project:CreativeProject;state?:FreeSnapshot;tape:string;screen:HTMLElement;show:(frame?:FreeFrame)=>void;close:()=>void;pointing:Pointing
}){
  const start=useMemo(()=>{
    try{return {scene:momentScene(project,state)}}catch{return {}}
  },[project,state])
  const [edits,edit]=useState<Opening[]>([])
  const scene=edits.at(-1)??start.scene
  const [at,aim]=useState<Point>()
  const [text,write]=useState('')
  const [error,warn]=useState('')
  const [note,tell]=useState<{shared:number}>()
  const [saving,save]=useState(false)
  const box=useRef<HTMLTextAreaElement>(null),sheet=useRef<HTMLFormElement>(null)
  const target=useMemo(()=>scene&&at?pointAt(scene,at):undefined,[scene,at])
  // Everything that can be tapped, for the keyboard and for very small things.
  const list=useMemo(()=>{
    if(!start.scene)return []
    const count=new Map<string,number>()
    const known=new Map<string,{at:Point;target:Target;name:string}>()
    for(const item of [...start.scene.items].reverse()){
      const point=midpoint(cropped(item.bounds)),found=pointAt(start.scene,point)
      if(!found||known.has(found.parts.join()))continue
      const same=(count.get(found.label)??0)+1
      count.set(found.label,same)
      known.set(found.parts.join(),{at:point,target:found,name:found.label+(same>1?' '+same:'')})
      if(known.size>=60)break
    }
    // Loose shapes come last. The things with a name are what people look for.
    return [...known.values()].sort((a,b)=>Number(shapes.has(a.target.label))-Number(shapes.has(b.target.label)))
  },[start.scene])
  useEffect(()=>{
    if(edits.length)show(edits.at(-1)!.frame)
    else show()
  },[edits])
  useEffect(()=>()=>show(),[])
  function choose(point:Point){
    aim(point);warn('');tell(undefined)
    // A phone would cover the game with its keyboard.
    requestAnimationFrame(()=>{
      if(matchMedia('(pointer:fine)').matches)box.current?.focus({preventScroll:true})
      sheet.current?.scrollIntoView({block:'nearest'})
    })
  }
  function change(run:()=>Quick|undefined){
    warn('')
    try{
      const next=run()
      if(!next)return false
      edit(all=>[...all,next.scene]);tell({shared:next.shared})
      return true
    }catch(reason){warn(words(reason));return false}
  }
  function submit(event?:FormEvent){
    event?.preventDefault()
    const wish=text.trim()
    if(!scene||!at||!wish||saving)return
    // A color or a small move needs no AI and costs nothing.
    if(change(()=>quickWords(scene,target,at,wish))){write('');return}
    if(edits.length){warn('Keep or undo your free change first.');return}
    pointing.ask(wish+pointBrief(scene,target,at))
  }
  async function keep(){
    if(!edits.length||saving)return
    save(true);warn('')
    const name=target?' “'+target.label+'”':''
    if(!await pointing.keep(edits.at(-1)!.project,tr('Pointed at the game and changed its look'+name+'. No AI used.'),tape)){
      save(false);warn('Could not save. Check your connection and try again.')
    }
  }
  if(!scene)return <div className="point-sheet"><p role="alert">This moment cannot be edited. Resume the game and try again.</p>
    <button type="button" className="outline" onClick={close}><X/>Close</button></div>
  const paint=target&&paintSlot(scene.frame.commands[target.tapped])
  const quote=text.trim()?pointing.quote(text.trim()):undefined
  const mark=target?.bounds,pad=6
  return <>
    {createPortal(<svg className="point-layer" viewBox="0 0 960 540" preserveAspectRatio="none" aria-hidden="true" data-testid="point-layer"
      onClick={e=>{
        const r=e.currentTarget.getBoundingClientRect()
        if(r.width&&r.height)choose({x:(e.clientX-r.left)*960/r.width,y:(e.clientY-r.top)*540/r.height})
      }}>
      {mark&&<rect x={mark.x-pad} y={mark.y-pad} width={mark.w+2*pad} height={mark.h+2*pad} rx="8" vectorEffect="non-scaling-stroke"/>}
      {at&&!mark&&<circle cx={at.x} cy={at.y} r="16" vectorEffect="non-scaling-stroke"/>}
    </svg>,screen)}
    <form className="point-sheet" ref={sheet} onSubmit={submit} aria-label="Point and change" onKeyDown={e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
    }}>
      <div className="point-head">
        <MousePointerClick aria-hidden="true"/>
        {at?target?<strong>{shapes.has(target.label)?<span data-testid="point-label">This part</span>:<bdi data-testid="point-label">{target.label}</bdi>}</strong>:<strong>This place</strong>:<strong>Tap the thing you want to change</strong>}
        {paint&&<i style={{background:paint.color}} aria-hidden="true"/>}
        <select data-chosen={!!at||undefined} aria-label="Things in this scene" value={target?list.findIndex(i=>i.target.parts.join()===target.parts.join()):-1} onChange={e=>{
          const item=list[Number(e.target.value)]
          if(item)choose(item.at)
        }}>
          <option value={-1}>Or choose from the list</option>
          {list.map((item,i)=><option key={i} value={i} dir="auto">{item.name}</option>)}
        </select>
        <button type="button" className="icon" aria-label="Close" title="Close" onClick={close}><X/></button>
      </div>
      {at&&<>
        {paint&&<div className="point-tones" role="group" aria-label="Free colors">
          {tones.map(tone=><button key={tone} type="button" aria-label={'Color '+tone} title={tone} style={{background:tone}} disabled={saving}
            aria-pressed={paint.color===tone} onClick={()=>change(()=>quickPaint(scene,target,tone))}/>)}
        </div>}
        <textarea ref={box} rows={2} maxLength={400} value={text} aria-label="What should change?" dir="auto"
          placeholder={target?'What should change? For example: make it faster':'What should be here? For example: a tree'}
          onChange={e=>{write(e.target.value);warn('')}}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit()}}}/>
        <div className="point-actions">
          {edits.length>0&&<>
            <button type="button" className="primary" disabled={saving} onClick={()=>void keep()}><Check/>{saving?'Saving…':'Keep it'}</button>
            <button type="button" className="outline" disabled={saving} onClick={()=>{edit(all=>all.slice(0,-1));tell(undefined);warn('')}}><Undo2/>Undo</button>
          </>}
          <button type="submit" className={edits.length?'outline':'primary'} disabled={!text.trim()||saving}><Sparkles/>Change it</button>
        </div>
        {/* Below the buttons, so that nothing moves under the finger. */}
        {error&&<p role="alert">{error}</p>}
        {note&&!!edits.length&&!error&&<p role="status">{note.shared>1?'Changed. '+note.shared+' parts share this color.':'Changed. Free, no AI used.'}</p>}
        {quote&&!edits.length&&!error&&<CoinQuote quote={quote} editing/>}
      </>}
    </form>
  </>
}
