import {useEffect,useMemo,useRef,useState} from 'react'
import {CheckCircle2,ChevronLeft,ChevronRight,Copy,Download,Pause,Play,Plus,RotateCcw,TriangleAlert} from 'lucide-react'
import {Modal} from '../ui'
import type {Artwork} from '../artwork'
import {useArtwork} from '../loadArtwork'
import {freeRenderer} from './free/render'
import {parseInteraction,type Interaction} from './interactions'
import {describeReport,goal,moveList,repairRequest,labSummary,showKeys,type Report,type Row} from './lab'
import {HZ} from './tape'
import type {CreativeProject} from './types'
import {useLab} from './useLab'
import {recordedCheck,type Recording} from './recording'
import {matchPin,togglePin} from './pins'
import {usePins} from './usePins'
import FindRoute from './FindRoute'
import {TapMark,TapPicker} from './TapPicker'
import {controlGuide,pointer} from './free/controlGuide'
import {HighlightExport} from './HighlightExport'
import {readDials} from './free/tuning'
import BalancePanel from './BalancePanel'
import './lab.css'

type Game={project:CreativeProject;artwork?:Artwork;pinScope?:string;recording?:Recording;onReview?:(message:string)=>void}
function Film({project,artwork,row}:{row:Row}&Game){
  const canvas=useRef<HTMLCanvasElement>(null)
  const images=useArtwork(artwork)
  const [at,seek]=useState(0)
  const [playing,play]=useState(false)
  const [error,setError]=useState(false)
  const {frames}=row
  const last=frames.length-1
  const sample=frames[at]
  useEffect(()=>{
    if(!canvas.current||!images||!sample)return
    try{
      const view=freeRenderer(canvas.current,project.format!,true,images,project)
      try{view.draw(sample.frame)}finally{view.dispose()}
    }catch{setError(true);play(false)}
  },[images,project,sample])
  useEffect(()=>{
    if(!playing||!images||!sample)return
    if(at>=last){play(false);return}
    const delay=Math.max(220,1000*(frames[at+1].frame.tick-sample.frame.tick)/HZ)
    const timer=setTimeout(()=>seek(at+1),Math.min(1000,delay))
    return ()=>clearTimeout(timer)
  },[at,playing,images,sample,frames,last])
  if(!sample||error)return <p role="status">Could not display these frames. Check the simulation result below.</p>
  function move(n:number){play(false);seek(n)}
  function download(){
    const a=document.createElement('a')
    a.download='jotcade-frame-'+sample.frame.tick+'.png'
    a.href=canvas.current!.toDataURL('image/png')
    a.click()
  }
  return <div className="lab-film">
    <div className="lab-sample"><canvas width={960} height={540} aria-label="Sampled gameplay" ref={canvas}/><TapMark point={sample.point}/></div>
    <div className="lab-data"><b>{sample.frame.tick===0?'Start':showKeys(sample.keys)}</b>
      <span>Score {sample.frame.score}</span><span>{sample.frame.status}</span>
      <time>{(sample.frame.tick/HZ).toFixed(2)} s</time>
    </div>
    <div className="lab-timeline">
      <button aria-label={playing?'Pause replay':'Play replay'} disabled={!images||!last} onClick={()=>{
        if(at===last)seek(0)
        play(!playing)
      }}>{playing?<Pause/>:<Play/>}</button>
      <button disabled={at===0} aria-label="Previous sample" onClick={()=>move(at-1)}><ChevronLeft/></button>
      <input aria-label="Replay position" type="range" min="0" max={last} value={at} disabled={!last}
        onChange={e=>move(Number(e.currentTarget.value))}/>
      <button aria-label="Next sample" disabled={at===last} onClick={()=>move(at+1)}><ChevronRight/></button>
      <button title="Save current frame as PNG" aria-label="Save frame" disabled={!images} onClick={download}><Download/></button>
    </div>
    {row.passed&&row.check.clip&&<HighlightExport project={project} images={images} clip={row.check.clip}/>}
  </div>
}

const buttons=[['left','←'],['up','↑'],['down','↓'],['right','→'],['a','Space'],['b','E'],['c','Q'],['wait','Wait']]
function Custom({start,project,artwork}:Pick<Game,'project'|'artwork'>&{start:(test:Interaction)=>void}){
  const touch=useMemo(()=>!!(controlGuide(project).mask&pointer),[project])
  const [picking,openPicker]=useState(false)
  const tapButton=useRef<HTMLButtonElement>(null)
  const [sequence,write]=useState<string[]>([])
  const [duration,setDuration]=useState('1')
  const [together,combine]=useState<string[]>()
  const picker=useRef<HTMLButtonElement>(null)
  const [field,setField]=useState('running')
  const [score,setScore]=useState('1')
  const actions=sequence.join(';')
  const test=parseInteraction({actions,field,op:field==='score'?'gte':'eq',value:field==='score'?Number(score):1})
  const valid=!!test&&!together&&(field!=='score'||/^\d{1,7}$/.test(score))
  const full=sequence.length>=32
  function finishSelection(){
    picker.current?.focus({preventScroll:true})
    combine(undefined)
  }
  function append(command:string){
    write([...sequence,command+(duration==='1'?'':' '+duration)])
    if(together)finishSelection()
  }
  function choose(key:string){
    if(!together)return append(key)
    combine(together.includes(key)?together.filter(k=>k!==key):[...together,key])
  }
  return <details className="lab-custom">
    <summary>Try your own controls</summary>
    <p>{together?'Select two or more keys to press at the same time.':'Choose a duration, then add moves in order. Each run starts from the beginning.'}</p>
    <div className="lab-inputs">
      <select aria-label="Hold duration" value={duration} onChange={e=>setDuration(e.target.value)}>
        <option value="1">Tap</option><option value="15">0.5 s</option><option value="30">1 s</option><option value="60">2 s</option>
      </select>
      <button ref={picker} aria-pressed={!!together} disabled={full} onClick={()=>{openPicker(false);combine(together?undefined:[])}}>
        Combine keys
      </button>
      {touch&&<button type="button" ref={tapButton} aria-pressed={picking} disabled={!!together||full&&!picking}
        onClick={()=>openPicker(!picking)}>Place tap</button>}
    </div>
    <div className="lab-inputs lab-keypad" role="group" aria-label="Game controls">
      {buttons.map(([key,label])=>together&&key==='wait'?null:
        <button key={key} disabled={full} aria-pressed={together?.includes(key)}
          aria-label={(together?'Select ':'Add ')+(key.length===1?label:key)} onClick={()=>choose(key)}>{label}</button>)}
    </div>
    {together&&<div className="lab-inputs lab-combine">
      <button onClick={finishSelection}>Cancel</button>
      <button className="primary" disabled={together.length<2}
        onClick={()=>append(together.join('+'))}><Plus aria-hidden="true"/>Add combination</button>
    </div>}
    {picking&&<TapPicker project={project} artwork={artwork} actions={actions} add={command=>write(list=>[...list,command])}
      done={()=>{openPicker(false);tapButton.current?.focus({preventScroll:true})}}/>}
    {sequence.length>0&&<div className="lab-inputs lab-chips">{sequence.map((command,i)=>{
      const label=moveList(command)
      return <button key={i} onClick={()=>write(sequence.filter((_,n)=>n!==i))} title="Remove move">
        {label.replace(/(\.\d)0s$/,'$1s').replace(/\.0s$/,'s')} ×</button>
    })}<button onClick={()=>write([])}><RotateCcw/>Clear</button></div>}
    {full&&<p role="status">32 moves added. Remove a move to add another.</p>}
    {sequence.length>0&&!test&&<p role="alert">Keep the sequence under 20 seconds and 200 characters. Check the score target.</p>}
    <div className="lab-inputs">
      <select aria-label="Expected outcome" value={field} onChange={e=>setField(e.target.value)}>
        <option value="running">Stay in play</option><option value="won">Reach victory</option>
        <option value="lost">Reach defeat</option><option value="score">Score at least</option>
      </select>
      {field==='score'&&<input aria-label="Score target" inputMode="numeric" value={score} maxLength={7} onChange={e=>setScore(e.target.value)}/>}
      <button className="primary" disabled={!valid} onClick={()=>{if(valid)start(test)}}>Run test</button>
    </div>
  </details>
}

function Replay({project,artwork,report,onReview,pinScope,pins}:Game&{report:Report;pins:Interaction[]}){
  const [i,select]=useState(()=>Math.max(0,report.rows.findIndex(r=>!r.passed)))
  const [copy,setCopy]=useState<'copied'|'manual'>()
  const [failure,fail]=useState(false)
  const row=report.rows[i]??report.rows[0]
  const pinned=pins.some(t=>matchPin(t,row.check))
  const full=!pinned&&pins.length>=4
  const label=report.source==='pinned'?'Pinned checks':report.source==='custom'?'Your controls':report.source==='warmup'?'Opening check':'Saved checks'
  const text=describeReport(report)
  const request=repairRequest(row)
  return <>
    <div className="lab-summary"><strong>{labSummary(report)}</strong>
      <button onClick={async()=>{try{await navigator.clipboard.writeText(text);setCopy('copied')}catch{setCopy('manual')}}}>
        <Copy/>{copy==='copied'?'Copied':'Copy report'}</button>
    </div>
    {copy==='manual'&&<textarea aria-label="Report to copy" readOnly value={text} onFocus={e=>e.target.select()}/>}
    <div className="lab-rows" aria-label={label} role="group">
      {report.rows.map((r,n)=><button key={n} aria-pressed={i===n} data-ok={r.passed} onClick={()=>select(n)}>
        {r.passed?<CheckCircle2 aria-label="Passed"/>:<TriangleAlert aria-label="Review"/>}{goal(r.check)}</button>)}
    </div>
    <Film project={project} artwork={artwork} row={row} key={i}/>
    <p className="lab-verdict"><b>{row.passed?'Passed':'Review'} · {row.ticks} {row.ticks===1?'tick':'ticks'}.</b> {row.status&&row.outcome.startsWith('Observed ')&&['running','won','lost'].includes(row.field)
      ?(row.status==='won'?'Won':row.status==='lost'?'Lost':'Still playing')+' · '+row.score+' pts · '+(row.ticks/HZ).toFixed(2)+' s'
      :row.outcome}</p>
    <small className="lab-track">{row.check.clip?'Replay uses your exact game controls. Pin to save these inputs in this browser.':moveList(row.actions)}</small>
    {pinScope&&<div className="lab-inputs">
      <button disabled={full} onClick={()=>{
        fail(false)
        try{togglePin(pinScope,row.check,pinned)}catch{fail(true)}
      }}>{pinned?'Unpin check':'Pin check'}</button>
      <small>{full?'Unpin a check to make room.':'Across versions in this browser · '+pins.length+'/4'}</small>
      {failure&&<small role="alert">Could not update local storage. Try copying the report instead.</small>}
    </div>}
    {onReview&&request&&<button onClick={()=>onReview(request)}>Add this issue to Chat</button>}
    {report.source==='warmup'&&<p>No saved checks found. Only the opening second was simulated.</p>}
    {!!report.notes.length&&<details><summary>Visual suggestions ({report.notes.length})</summary>
      {report.notes.map(note=><p key={note}>{note}</p>)}</details>}
  </>
}

export default function PlayLab({project,artwork,close,onReview,pinScope,recording,preview}:Game&{close:()=>void;preview?:(p:CreativeProject)=>void}){
  const [tuning,adjust]=useState(false)
  const dials=useMemo(()=>preview?readDials(project):[],[project,!!preview])
  const [custom,set]=useState<Interaction>()
  const labRef=useRef<HTMLDivElement>(null)
  function openResult(){
    requestAnimationFrame(()=>labRef.current?.scrollIntoView({block:'start'}))
  }
  const pins=usePins(pinScope)
  const [mode,pick]=useState<'pinned'|'auto'>('auto')
  const usingPins=mode==='pinned'&&!!pins.length&&!custom
  const report=useLab(project,false,custom,usingPins?pins:undefined)
  return <Modal title="Test game" close={close}>
    <div className="lab" data-testid="play-lab" ref={labRef}>
      <p>Sampled frames from private simulations. They use no AI and do not change progress or leaderboards.</p>
      {!recording&&<small>Play a preview for up to 20 seconds, then stop it to replay your run here.</small>}
      {(!!pins.length||recording||!!dials.length)&&<div className="lab-tabs">
        <button aria-pressed={!tuning&&!usingPins&&!custom} onClick={()=>{adjust(false);set(undefined);pick('auto')}}>Automatic</button>
        {recording&&<button aria-pressed={!tuning&&!!custom&&'clip' in custom} onClick={()=>{adjust(false);set(recordedCheck(recording))}}>Last run</button>}
        {!!pins.length&&<button aria-pressed={!tuning&&usingPins} onClick={()=>{adjust(false);set(undefined);pick('pinned')}}>Pinned ({pins.length})</button>}
        {!!dials.length&&<button aria-pressed={tuning} onClick={()=>adjust(true)}>Balance</button>}
      </div>}
      {preview&&!!dials.length&&<div hidden={!tuning}>
        <BalancePanel project={project} dials={dials} pins={usingPins?pins:undefined} custom={custom} before={report}
          preview={next=>{close();preview(next)}}/>
      </div>}
      {!tuning&&<>{report?<Replay project={project} artwork={artwork} report={report} pinScope={pinScope} pins={pins}
        onReview={onReview&&(message=>{close();onReview(message)})} key={JSON.stringify(custom??(usingPins?pins:'auto'))}/>:
        <p role="status">{report===null?'Simulation stopped. Try a shorter test or open Play preview.':'Simulating from the start…'}</p>}
      {custom&&!recording&&!pins.length&&<button onClick={()=>set(undefined)}>Back to automatic checks</button>}
      <FindRoute project={project} replay={test=>{openResult();set(test)}}/>
      <Custom start={test=>{openResult();set(test)}} project={project} artwork={artwork}/></>}
    </div>
  </Modal>
}
