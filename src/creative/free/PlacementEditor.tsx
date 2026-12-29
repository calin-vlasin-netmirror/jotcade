import {useEffect,useId,useRef,useState,type PointerEvent} from 'react'
import {Boxes,ChevronDown,Copy,Plus,Redo2,Trash2,Undo2} from 'lucide-react'
import type {CreativeProject} from '../types'
import {createFree} from './game'
import {freeRenderer} from './render'
import {constrain,coordinates,initialProp,layoutId,layoutText,layoutTextLimit,loadLayout,palette,position,propLimit,readLayer,withLayout,type Placement} from './layout'
import {isLibraryKind,libraryGroups} from '../../models3d/names'
import {groupLabels,groupOrder,modelLabel} from '../../models3d/labels'
import {actionLabels,guessBinding,hudPositions,movingPosition,numericFields,type Action,type Binding,type Motion} from './propEvents'
import './placement.css'

type Props={project:CreativeProject;apply:(next:CreativeProject)=>void;disabled?:boolean}
type Step={items:Placement[];index:number;binding:Binding}
type Drag={pointer:number;dx:number;dy:number;base:Step}
function open(p:CreativeProject){
  try{
    const layer=readLayer(p),backdrop=withLayout(p,[])
    const fields=numericFields(createFree(backdrop).snapshot())
    return {items:layer.items,binding:layer.binding??guessBinding(p.format!,fields),issue:'',backdrop,fields}
  }catch(e){
    const fields=new Map<string,number>()
    return {items:[],binding:guessBinding(p.format!,fields),issue:(e as Error).message,backdrop:p,fields}
  }
}
function Poster({project}:{project:CreativeProject}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const [error,setError]=useState('')
  useEffect(()=>{
    let view:ReturnType<typeof freeRenderer>|undefined
    try{
      const frame=createFree(project).frame()
      view=freeRenderer(canvas.current!,project.format!,true,undefined,project)
      view.draw(frame)
      setError('')
    }catch{
      setError('Frame unavailable on this device. Review the generated layer in Studio.')
    }
    return ()=>view?.dispose()
  },[project])
  return <>{error&&<small role="status">{error}</small>}
    <canvas hidden={!!error} aria-label="Opening frame" width={960} height={540} ref={canvas}/></>
}
function NumberField({label,value,min,max,step,update}:{
  label:string;value:number;min:number;max:number;step:number;update:(n:number)=>void
}){
  const [draft,type]=useState(String(value))
  useEffect(()=>type(String(value)),[value])
  function commit(){
    const n=draft.trim()?Number(draft):NaN
    const next=Number.isFinite(n)?constrain(n,min,max):value
    type(String(next))
    if(next!==value)update(next)
  }
  return <label>{label}<input type="number" inputMode="decimal" min={min} max={max} step={step} value={draft}
    onChange={e=>type(e.target.value)} onBlur={commit} onKeyDown={e=>{
      if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
    }}/></label>
}

function LayoutShare({format,step,load,blocked}:{
  format:'2d'|'3d';step:Step;load:(step:Step)=>void;blocked:boolean
}){
  const [raw,write]=useState(''),[status,report]=useState(''),[error,warn]=useState('')
  const box=useRef<HTMLTextAreaElement>(null)
  function reset(){report('');warn('')}
  async function copy(){
    reset()
    let text:string
    try{text=layoutText(format,step.items,step.binding)}
    catch(e){warn((e as Error).message);return}
    write(text)
    try{
      await navigator.clipboard.writeText(text)
      report('Layout copied. Share it with another '+format.toUpperCase()+' creator.')
    }catch{
      report('Select and copy the layout text below.')
      requestAnimationFrame(()=>box.current?.select())
    }
  }
  function review(){
    reset()
    try{
      load({...loadLayout(format,raw,step.binding),index:0})
      report('Loaded for review. Check the player coordinates and preview before applying.')
    }catch(e){warn((e as Error).message)}
  }
  return <details className="prop-share">
    <summary>Share or import a layout <ChevronDown aria-hidden/></summary>
    <div className="prop-rules">
      <small>Exchange objects, motion and rules with another {format.toUpperCase()} creator. Your scripts, prompts and player fields stay private.</small>
      <button type="button" className="outline" disabled={blocked||!step.items.length} onClick={copy}>Copy layout</button>
      <label>Layout text<textarea aria-label="Layout text" ref={box} value={raw} maxLength={layoutTextLimit+1} rows={3} spellCheck={false}
        placeholder="Paste a shared layout here" onChange={e=>{write(e.target.value);reset()}}/></label>
      <small>Loading replaces the current layer in this editor. You can undo it before saving.</small>
      <button type="button" className="outline" disabled={blocked||!raw.trim()} onClick={review}>Load into editor</button>
      {status&&<small role="status">{status}</small>}
      {error&&<small role="alert">{error}</small>}
    </div>
  </details>
}

function Editor({project,apply,disabled}:Props){
  const format=project.format!,flat=format==='2d'
  const [base]=useState(()=>({project,saved:open(project)}))
  const stale=base.project!==project&&JSON.stringify(base.project)!==JSON.stringify(project)
  const [step,set]=useState<Step>({items:base.saved.items,index:0,binding:base.saved.binding})
  const {items,index,binding}=step
  const [undo,back]=useState<Step[]>([]),[redo,forward]=useState<Step[]>([])
  const [kind,choose]=useState(initialProp(format).kind),[snap,grid]=useState(true)
  const [error,warn]=useState(''),[preview,show]=useState<CreativeProject>()
  const [seconds,scrub]=useState(0)
  const drag=useRef<Drag>(undefined)
  const gridId=useId().replace(/:/g,'')
  const selected=items[index]
  const interactive=items.some(p=>p.action),moving=items.some(p=>p.motion)
  const changed=JSON.stringify(items)!==JSON.stringify(base.saved.items)||interactive&&JSON.stringify(binding)!==JSON.stringify(base.saved.binding)
  const blocked=!!disabled||!!drag.current
  function resetPreview(){show(undefined);warn('');scrub(0)}
  function change(next:Pick<Step,'items'|'index'>&Partial<Step>,before:Step=step){
    const updated={binding,...next}
    if(JSON.stringify(updated.items)===JSON.stringify(before.items)&&JSON.stringify(updated.binding)===JSON.stringify(before.binding)){
      set(updated);return
    }
    resetPreview();back(u=>[...u.slice(-39),before]);forward([]);set(updated)
  }
  function history(isUndo:boolean){
    const source=isUndo?undo:redo
    if(!source.length)return
    resetPreview();set(source[source.length-1])
    if(isUndo){back(undo.slice(0,-1));forward([...redo,step])}
    else{forward(redo.slice(0,-1));back([...undo,step])}
  }
  function add(x=480+items.length%5*60,y=270+Math.floor(items.length/5)*30){
    if(items.length===propLimit)return
    const item=position(format,{...initialProp(format),kind},x,y,snap)
    change({items:[...items,item],index:items.length})
  }
  function replace(p:Placement){
    change({items:items.map((item,k)=>k===index?p:item),index})
  }
  function remove(){
    change({items:items.filter((_,k)=>k!==index),index:Math.max(0,index-1)})
  }
  function duplicate(){
    if(items.length===propLimit)return
    const {x,y}=coordinates(format,selected)
    const copy=position(format,selected,x+(x>900?-60:60),y,snap)
    change({items:[...items,copy],index:items.length})
  }
  function setAction(kind:Action['kind']|''){
    const next={...selected}
    if(!kind)delete next.action
    else next.action={kind,points:kind==='pickup'?100:0,radius:selected.action?.radius??constrain(selected.size*.65,flat?14:.4,flat?320:12)}
    replace(next)
  }
  function setMotion(axis:Motion['axis']|''){
    const next={...selected}
    if(!axis)delete next.motion
    else next.motion={distance:flat?90:3,seconds:4,...selected.motion,axis}
    replace(next)
  }
  function configure(patch:Partial<Binding>){change({...step,binding:{...binding,...patch}})}
  function point(e:PointerEvent<SVGSVGElement>){
    const box=e.currentTarget.getBoundingClientRect()
    return {x:(e.clientX-box.left)*960/box.width,y:(e.clientY-box.top)*540/box.height}
  }
  function start(e:PointerEvent<SVGSVGElement>){
    if(disabled||drag.current||e.button!==0)return
    const hit=(e.target as Element).closest('[data-index]')
    const cursor=point(e)
    if(!hit){add(cursor.x,cursor.y);return}
    const i=Number(hit.getAttribute('data-index')),center=coordinates(format,items[i])
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current={pointer:e.pointerId,dx:cursor.x-center.x,dy:cursor.y-center.y,base:{...step,index:i}}
    set({...step,index:i})
  }
  function move(e:PointerEvent<SVGSVGElement>){
    const d=drag.current
    if(!d||e.pointerId!==d.pointer)return
    const p=point(e)
    const moved=d.base.items.map((item,k)=>k===d.base.index?position(format,item,p.x-d.dx,p.y-d.dy,snap):item)
    set({...d.base,items:moved})
  }
  function stop(e:PointerEvent<SVGSVGElement>){
    const d=drag.current
    if(!d||e.pointerId!==d.pointer)return
    drag.current=undefined
    if(e.type==='pointerup')change({items,index},d.base)
    else set({...d.base})
  }
  function build(){
    try{
      const result=withLayout(project,items,binding)
      show(result);warn('')
    }catch(e){warn((e as Error).message)}
  }
  if(stale||base.saved.issue)return <p role="alert">{stale?'Project changed. Close and reopen the layout editor to use the new version.':base.saved.issue}</p>
  const center=selected&&coordinates(format,selected)
  const own=palette(format).filter(name=>!isLibraryKind(name)).map(name=><option key={name} value={name}>{name}</option>)
  const options=format==='3d'?<><optgroup label="Simple shapes">{own}</optgroup>{groupOrder.map(group=><optgroup key={group} label={groupLabels[group]}>
    {libraryGroups[group].map(name=><option key={name} value={name}>{modelLabel(name)}</option>)}</optgroup>)}</>:own
  const {fields}=base.saved
  const actorOptions=[['0',0] as const,...fields].map(([path,value])=>
    <option key={path} value={path}>{path==='0'?'Fixed at zero':path+' · '+Number(value.toFixed(2))}</option>)
  const actor=interactive&&binding.mode==='contact'?coordinates(format,{...initialProp(format),
    x:fields.get(binding.x)??0,y:fields.get(binding.depth)??0,z:fields.get(binding.depth)??0}):null
  const action=selected?.action,motion=selected?.motion
  return <div className="prop-editor">
    <p>{flat?'Place sprites on the opening frame.':'Place models from above on the X/Z plane. Y is height.'} Tap to add, drag to move or use arrow keys on the grid.</p>
    <fieldset disabled={disabled}>
      <div className="prop-tools">
        <select aria-label="New prop" value={kind} onChange={e=>choose(e.target.value)}>{options}</select>
        <button className="outline" type="button" onClick={()=>add()} disabled={blocked||items.length===propLimit}><Plus/> Add</button>
        <button className="icon" type="button" aria-label="Undo placement" disabled={!undo.length||blocked} onClick={()=>history(true)}><Undo2/></button>
        <button className="icon" type="button" aria-label="Redo placement" disabled={!redo.length||blocked} onClick={()=>history(false)}><Redo2/></button>
      </div>
      <div className="prop-grid">
        {flat&&<Poster project={base.saved.backdrop}/>}
        <svg viewBox="0 0 960 540" role="group" aria-label="Placement grid" tabIndex={0}
          onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
          onKeyDown={e=>{
            if(!selected||blocked||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
            e.preventDefault();e.stopPropagation()
            const n=snap?30:e.shiftKey?10:1
            replace(position(format,selected,center.x+(e.key==='ArrowRight'?n:e.key==='ArrowLeft'?-n:0),
              center.y+(e.key==='ArrowDown'?n:e.key==='ArrowUp'?-n:0),snap))
          }}>
          <defs><pattern id={gridId} width="30" height="30" patternUnits="userSpaceOnUse">
            <path d="M30 0H0V30" fill="none" stroke="#bcdfff" strokeOpacity=".35" strokeWidth="2"/>
          </pattern></defs>
          <rect width="960" height="540" fill={'url(#'+gridId+')'}/>
          <path d="M480 0V540M0 270H960" stroke="#bcdfff" strokeOpacity=".55" strokeWidth="3"/>
          {actor&&<g pointerEvents="none" transform={'translate('+actor.x+' '+actor.y+')'}>
            <path d="M-32 0H32M0 -32V32" stroke="#4effef" strokeWidth="5"/>
            <circle r={20} fill="none" stroke="#4effef" strokeWidth="4"/>
          </g>}
          {items.map((p,k)=>{
            const point=coordinates(format,movingPosition(format,p,seconds)),r=Math.max(22,p.size*(flat?.5:15))
            const origin=coordinates(format,p),travel=(p.motion?.distance??0)*(flat?1:30)
            const dx=p.motion?.axis==='x'?travel:0,dy=dx?0:travel
            return <g key={k} data-index={k}>
              {p.motion&&<line x1={origin.x-dx} y1={origin.y-dy} x2={origin.x+dx} y2={origin.y+dy} stroke="#ffca69" strokeDasharray="9 9" strokeWidth="5" pointerEvents="none"/>}
              <g transform={'translate('+point.x+' '+point.y+')'}>
              {p.action&&<circle r={p.action.radius*(flat?1:30)} stroke={p.action.kind==='hazard'?'#ff657d':'#6ff8d4'} fill="none" strokeWidth="5" strokeDasharray="9 8" pointerEvents="none"/>}
              <circle r={r} fill={p.color} fillOpacity=".65" stroke={index===k?'#d1ff55':'white'} strokeWidth={index===k?7:3}/>
              <path d={'M0 '+(-r-13)+'L-9 '+(-r+5)+'H9Z'} fill="white" transform={'rotate('+(flat?p.angle:-p.angle)+')'}/>
              <text y="10" fill="white" textAnchor="middle" stroke="#111629" strokeWidth="5" paintOrder="stroke" fontSize="32">{k+1}</text>
            </g></g>
          })}
        </svg>
      </div>
      {moving&&<label className="prop-scrub">Motion preview <output>{seconds.toFixed(1)} s</output>
        <input type="range" min="0" max={Math.max(...items.map(p=>p.motion?.seconds??0))} step=".1"
          value={seconds} onChange={e=>scrub(Number(e.target.value))}/>
      </label>}
      <div className="prop-tools">
        <label><input type="checkbox" checked={snap} onChange={e=>grid(e.target.checked)}/> Snap</label>
        <output>{selected?'X '+selected.x+(flat?' · Y '+selected.y:' · Z '+selected.z):'No selection'}</output>
        <small>{items.length}/{propLimit}</small>
      </div>
      {!selected&&<small>Choose an object and press Add. Use Interaction to turn it into a pickup, hazard or goal.</small>}
      {selected&&<>
        <div className="prop-tools">
          <select aria-label="Selected prop" value={index} onChange={e=>set({...step,index:Number(e.target.value)})}>
            {items.map((p,k)=><option value={k} key={k}>{k+1} · {p.kind}{p.action?' · '+p.action.kind:''}</option>)}
          </select>
          <select aria-label="Prop kind" value={selected.kind} onChange={e=>replace({...selected,kind:e.target.value})}>{options}</select>
          <button className="icon" type="button" aria-label="Duplicate prop" disabled={blocked||items.length===propLimit} onClick={duplicate}><Copy/></button>
          <button className="icon" type="button" aria-label="Remove prop" onClick={remove}><Trash2/></button>
        </div>
        <div className="prop-fields" key={index}>
          <NumberField label="X" min={flat?0:-16} max={flat?960:16} step={flat?1:.1} value={selected.x} update={x=>replace({...selected,x})}/>
          <NumberField label="Y" min={flat?0:-10} max={flat?540:30} step={flat?1:.1} value={selected.y} update={y=>replace({...selected,y})}/>
          {!flat&&<NumberField label="Z" min={-9} max={9} step={.1} value={selected.z} update={z=>replace({...selected,z})}/>}
          <NumberField label="Size" min={flat?8:.1} max={flat?320:12} step={flat?1:.1} value={selected.size} update={size=>replace({...selected,size})}/>
          <NumberField label={flat?'Angle °':'Yaw °'} min={-180} max={180} step={5} value={selected.angle} update={angle=>replace({...selected,angle})}/>
          <label>Color<input type="color" value={selected.color} onChange={e=>replace({...selected,color:e.target.value})}/></label>
        </div>
        <div className="prop-rules">
          <strong>Object {index+1} · {selected.kind}</strong>
          <label>Motion<select aria-label="Motion" value={motion?.axis??''} onChange={e=>setMotion(e.target.value as Motion['axis']|'')}>
            <option value="">Stay in place</option><option value="x">Patrol left and right</option>
            <option value="depth">{flat?'Patrol up and down':'Patrol forward and back'}</option>
          </select></label>
          {motion&&<div className="prop-fields">
            <NumberField label="Travel each way" min={flat?1:.1} max={flat?480:16} step={flat?1:.1} value={motion.distance} update={distance=>replace({...selected,motion:{...motion,distance}})}/>
            <NumberField label="Cycle (s)" min={.5} max={30} step={.5} value={motion.seconds} update={seconds=>replace({...selected,motion:{...motion,seconds}})}/>
          </div>}
          {motion&&<small>The dashed line shows the full route. Scrub Motion preview to check the timing.</small>}
          <label>Interaction<select aria-label="Interaction" value={action?.kind??''} onChange={e=>setAction(e.target.value as Action['kind']|'')}>
            <option value="">Scenery only</option>
            {Object.entries(actionLabels).map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select></label>
          {action&&<div className="prop-fields">
            <NumberField label="Trigger radius" min={flat?4:.1} max={flat?320:12} step={flat?1:.1} value={action.radius} update={radius=>replace({...selected,action:{...action,radius}})}/>
            {action.kind==='pickup'&&<NumberField label="Bonus points" min={0} max={10000} step={1} value={action.points} update={points=>replace({...selected,action:{...action,points:Math.round(points)}})}/>}
          </div>}
          {action?.kind==='gate'&&<small>Collect all pickups on this layer before entering the goal. Original game pickups count separately.</small>}
          {action?.kind==='hazard'&&<small>Keep the red ring clear of the starting position.</small>}
        </div>
      </>}
      {interactive&&<div className="prop-rules">
        <strong>All interactions</strong>
        {flat&&<label>Trigger<select aria-label="Trigger" value={binding.mode} onChange={e=>configure({mode:e.target.value as Binding['mode']})}>
          <option value="contact">Player enters the ring</option><option value="tap">Tap or click the object</option>
        </select></label>}
        {binding.mode==='contact'&&<>
          <small>Check the player coordinates below. The turquoise cross marks the starting position. {flat?'Use screen pixels.':'Use world X and Z. Height does not affect contact.'}</small>
          <div className="prop-fields">
            <label>Player X<select value={binding.x} onChange={e=>configure({x:e.target.value})}>{actorOptions}</select></label>
            <label>Player {flat?'Y':'Z'}<select value={binding.depth} onChange={e=>configure({depth:e.target.value})}>{actorOptions}</select></label>
          </div>
        </>}
        <label>Score panel<select aria-label="Score panel" value={binding.hud} onChange={e=>configure({hud:e.target.value as Binding['hud']})}>
          {Object.entries(hudPositions).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select></label>
        <small>Existing win and loss rules stay active. New pickups count once per run.</small>
      </div>}
      <LayoutShare format={format} step={step} load={next=>change(next)} blocked={blocked}/>
      <small>Preview checks your changes before you propose them. Changing a module can start a new save.</small>
      {error&&<p role="alert">{error}</p>}
      <button className="outline" type="button" disabled={blocked} onClick={build}>Preview layout</button>
      {preview&&<>
        <strong>Opening frame · built-in art</strong>
        <Poster project={preview}/>
        <small>{flat?'Props appear above the original drawing.':'The game camera may hide props. Check the playable view before saving.'}</small>
        {items.length>0&&<details><summary>Generated module</summary>
          <pre tabIndex={0}><code>{preview.scripts.find(f=>f.id===layoutId)?.source}</code></pre></details>}
        <button className="primary" type="button" disabled={!changed||blocked} onClick={()=>apply(preview)}>
          {items.length?'Propose layout':'Propose layer removal'}
        </button>
      </>}
    </fieldset>
  </div>
}

export default function PlacementEditor(props:Props){
  const [expanded,toggle]=useState(false)
  return <details className="module-tools" onToggle={e=>toggle(e.currentTarget.open)}>
    <summary><Boxes aria-hidden/>Visual layout <small>{props.project.format==='2d'?'2D':'3D'}</small><ChevronDown aria-hidden/></summary>
    {expanded&&<Editor {...props}/>}
  </details>
}
