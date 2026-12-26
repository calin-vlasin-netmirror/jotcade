import {useEffect,useMemo,useRef,useState,type PointerEvent} from 'react'
import {ArrowRight,Box,Eye,MessageCircle,MousePointer2,Palette,Redo2,Scan,Sun,Undo2} from 'lucide-react'
import type {CreativeProject} from '../types'
import type {Artwork} from '../../artwork'
import {useArtwork} from '../../loadArtwork'
import {Modal} from '../../ui'
import {ReferencePalette} from '../../graphics/ReferencePalette'
import {frameReview,sampleImage} from '../../graphics/reference'
import {projectDirection,setDirection,artStyles} from '../../graphicsDirector'
import {freeRenderer} from './render'
import {surfaceKinds,type SurfaceKind} from './api'
import {paintSlot} from './palette'
import {arrange,checked,localEdit,paintSelection,props,pushEdit,startHistory,travel} from './canvasEdits'
import {cropped,focus,hit,members,pickScene,region,round,targetBrief,type Opening,type Point,type Selection} from './pickScene'
import './canvas-director.css'

type Props={
  project:CreativeProject
  artwork?:Artwork
  close:()=>void
  preview:(next:CreativeProject)=>void
  discuss:(request:string)=>void
}
const problem=(err:unknown)=>err instanceof Error?err.message:'Could not preview this change.'
const toPoint=(e:PointerEvent<SVGSVGElement>)=>{
  const b=e.currentTarget.getBoundingClientRect()
  return {x:960*Math.max(0,Math.min(1,(e.clientX-b.left)/b.width)),y:540*Math.max(0,Math.min(1,(e.clientY-b.top)/b.height))}
}
const tones=['#ff715f','#ffaa48','#f4dc66','#76d7a3','#68dfff','#7198ff','#c899fd','#fff7ed']
const describe=(item:Opening['items'][number])=>item.name+' · '+item.at.map(round).join(', ')

export default function CanvasDirector(props:Props){
  const initial=useMemo(()=>{
    try{return {scene:pickScene(props.project)}}catch(err){return {error:problem(err)}}
  },[props.project])
  return <Modal title="Edit on canvas" close={props.close}>
    {initial.scene?<Workspace {...props} original={initial.scene}/>:<p role="alert">{initial.error}</p>}
  </Modal>
}
function Workspace({original,artwork,preview,discuss}:Props&{original:Opening}){
  const [history,update]=useState(()=>startHistory(original))
  const [before,compare]=useState(false)
  const [selection,select]=useState<Selection>()
  const [drag,setDrag]=useState<{from:Point;to:Point;pointer:number}>()
  const [text,write]=useState('')
  const [linked,link]=useState(false)
  const [custom,swatch]=useState('')
  const priorPixels=useRef<Uint8ClampedArray|undefined>(undefined)
  const [error,warn]=useState('')
  const [status,report]=useState('')
  const [review,inspect]=useState<ReturnType<typeof frameReview>>()
  const [failed,fail]=useState('')
  const canvas=useRef<HTMLCanvasElement>(null)
  const images=useArtwork(artwork)
  const current=history.frames[history.at]
  const scene=before?original:current
  const light=projectDirection(scene.project)
  const dirty=current!==original
  const selected=members(scene,selection)
  const area=drag?region(drag.from,drag.to):focus(scene,selection)
  const paintable=selected.filter(s=>s.slot)
  const blocks=paintable.filter(s=>s.slot?.finish)
  const regionSelected=selection&&'area' in selection
  const color=paintable[0]&&paintSlot(scene.frame.commands[paintable[0].index])?.color
  const canEdit=!before&&!failed&&!!images
  const brief=targetBrief(scene,selection,text)
  useEffect(()=>{
    const element=canvas.current
    if(!element||!images)return
    fail('');inspect(undefined)
    try{
      const view=freeRenderer(element,scene.project.format!,true,images,scene.project)
      try{view.draw(scene.frame)}finally{view.dispose()}
    }catch(err){fail(problem(err));return}
    try{
      const pixels=sampleImage(element)
      const checks=frameReview(pixels,projectDirection(scene.project))
      if(scene===original)priorPixels.current=pixels
      else if(priorPixels.current&&pixels.every((v,i)=>v===priorPixels.current![i]))
        checks.message='No difference detected in the sampled opening frame. Check custom art and visibility before saving.'
      inspect(checks)
    }catch{ /* Cross-origin art may prevent reading pixels. */ }
  },[images,scene,original])

  function choose(next?:Selection){
    select(next);link(false);swatch('');warn('');report('')
  }
  function finish(e:PointerEvent<SVGSVGElement>){
    if(!drag||drag.pointer!==e.pointerId)return
    setDrag(undefined)
    const to=toPoint(e),bounds=region(drag.from,to)
    if(bounds.w>=8&&bounds.h>=8){choose({area:bounds});return}
    const index=hit(scene,to)
    choose(index===undefined?undefined:{index})
    if(index===undefined)report('No object here. Drag to select an area.')
  }
  function run(edit:()=>Opening|undefined){
    warn('');report('')
    try{
      const next=edit()
      if(!next){
        report(dirty?'Review your edits first, then return here to pass a new request to chat.':'Continue in chat to work on this idea with AI. Your selection will be included.')
        return
      }
      swatch('');update(pushEdit(history,next))
      report('Preview updated. Game rules are unchanged.')
    }catch(err){warn(problem(err))}
  }
  function move(step:-1|1){
    compare(false);choose();update(travel(history,step))
  }
  const prompt=regionSelected?'Add 5 trees':blocks.length?'Make it glass':paintable.length?'Make it blue':'Set lighting to neon'
  const label=regionSelected?selected.length+' parts in area':selected.length?describe(selected[0]):'Whole scene'
  return <div className="canvas-director">
    <section className="cd-stage" aria-label="Opening scene">
      <div className="cd-toolbar">
        <span><i aria-hidden/>{before?'Original':'Opening frame'} · {scene.camera?'3D':'2D'}</span>
        <button type="button" aria-label="Undo canvas edit" title="Undo" disabled={history.at===0} onClick={()=>move(-1)}><Undo2/></button>
        <button type="button" aria-label="Redo canvas edit" title="Redo" disabled={history.at===history.frames.length-1} onClick={()=>move(1)}><Redo2/></button>
        <button type="button" disabled={!dirty} aria-pressed={before} onClick={()=>compare(!before)}><Eye/>{before?'Show edits':'Compare'}</button>
      </div>
      <div className="cd-view">
        <canvas ref={canvas} width="960" height="540" aria-label="Game opening preview"/>
        {canEdit&&<svg viewBox="0 0 960 540" aria-hidden="true" className="cd-target"
          onPointerDown={e=>{
            if(e.button!==0||!e.isPrimary)return
            e.currentTarget.setPointerCapture(e.pointerId)
            setDrag({from:toPoint(e),to:toPoint(e),pointer:e.pointerId})
          }}
          onPointerMove={e=>{if(drag?.pointer===e.pointerId)setDrag({...drag,to:toPoint(e)})}}
          onPointerUp={finish} onPointerCancel={()=>setDrag(undefined)} onLostPointerCapture={()=>setDrag(undefined)}>
          {regionSelected&&!drag&&selected.slice(0,80).map(item=>{
            const r=cropped(item.bounds)
            return <circle key={item.index} cx={r.x+r.w/2} cy={r.y+r.h/2} r={4} fill="#d0ff69" stroke="#142017"/>
          })}
          {area&&<rect x={area.x} y={area.y} width={area.w} height={area.h} rx="5" fill="#c5ff560e" vectorEffect="non-scaling-stroke" stroke="#ceff72" strokeWidth="2" strokeDasharray={drag||regionSelected?'6 4':undefined}/>}
        </svg>}
      </div>
      {failed?<p role="alert">{failed}</p>:!images?<p role="status">Loading project art…</p>:before?<p>Showing the original. Choose Show edits to keep editing.</p>:<>
        <div className="cd-hints"><span><MousePointer2/>Tap a part</span><span><Scan/>Drag an area</span></div>
        <div className="cd-toolbar">
          <select value={regionSelected?'area':selection&&'index' in selection?selection.index:''} aria-label="Opening frame part"
            onChange={e=>choose(e.target.value?{index:Number(e.target.value)}:undefined)}>
            <option value="">Whole scene</option>{regionSelected&&<option value="area" disabled>{label}</option>}
            {scene.items.map(p=><option key={p.index} value={p.index}>{describe(p)}</option>)}
          </select>
          <button type="button" disabled={!selection} onClick={()=>choose()}>Clear</button>
        </div>
        {review&&<div className="cd-review"><span>Frame palette</span>
          {review.colors.map(c=><i key={c} title={c} style={{background:c}}/>)}
          {review.message&&<p>{review.message}</p>}
        </div>}
      </>}
    </section>
    <section className="cd-controls" aria-label="Canvas controls">
      <h3>{regionSelected?<Scan/>:selected.length?<Box/>:<Palette/>}{label}</h3>
      <textarea value={text} maxLength={800} rows={2} disabled={!canEdit} aria-label="Describe a canvas edit"
        onChange={e=>{write(e.target.value);warn('');report('')}}
        placeholder={'Try “'+prompt+'” or describe an idea for chat…'}/>
      <div className="cd-toolbar">
        <button type="button" disabled={!canEdit} onClick={()=>run(()=>localEdit(scene,selection,text.trim()||prompt,linked))}>{text.trim()?'Try locally':prompt}</button>
        <button type="button" disabled={!canEdit||dirty||!text.trim()} onClick={()=>discuss(brief)}><MessageCircle/>To chat</button>
      </div>
      <p>{dirty?'Review your edits before starting a new chat request.':'Local edits are free. To chat adds selection details to your prompt.'}</p>
      <div role="status" className="cd-status">{status}</div>
      {error&&<p role="alert">{error}</p>}
      {paintable.length>0&&<details open>
        <summary>Paint · {paintable.length} {paintable.length===1?'part':'parts'}</summary>
        <div className="cd-tones">
          {tones.map(tint=><button type="button" key={tint} disabled={!canEdit} aria-label={'Paint '+tint} title={tint}
            style={{backgroundColor:tint}} onClick={()=>run(()=>paintSelection(scene,selection,tint,undefined,linked))}/>)}
          <input type="color" aria-label="Custom paint color" value={custom||color||'#ff715f'} disabled={!canEdit}
            onChange={e=>swatch(e.target.value)}/>
          {custom&&<button className="cd-custom" type="button" disabled={!canEdit}
            onClick={()=>run(()=>paintSelection(scene,selection,custom,undefined,linked))}>Apply {custom}</button>}
        </div>
        {blocks.length>0&&<select aria-label="Block material" disabled={!canEdit} value="" onChange={e=>run(()=>paintSelection(scene,selection,undefined,e.target.value as SurfaceKind|'plain',linked))}>
          <option value="" disabled>Change material · {blocks.length} blocks</option>
          {['plain',...surfaceKinds].map(k=><option key={k}>{k}</option>)}
        </select>}
        <label><input type="checkbox" checked={linked} disabled={!canEdit} onChange={e=>link(e.target.checked)}/>Also paint linked parts outside the selection</label>
        <p>Paint affects built-in shapes. Custom art can cover their color.</p>
      </details>}
      {selected.length===1&&<details>
        <summary>Move &amp; resize</summary>
        <div className="cd-props">
          {(['left','right','up','down','forward','back','smaller','larger'] as const).map(action=>
            !selected[0].model&&['forward','back'].includes(action)?null:
            <button key={action} type="button" disabled={!canEdit} onClick={()=>run(()=>arrange(scene,selection,action))}>
              {action.slice(0,1).toUpperCase()+action.slice(1)}
            </button>)}
        </div>
        <p>{selected[0].model?'World axes · 0.25 units':'12 pixels'} per step. Only fixed visuals move. Collisions stay in place.</p>
      </details>}
      {regionSelected&&<details open>
        <summary>Place scenery</summary>
        <div className="cd-props">
          {Object.keys(props).map(name=><button type="button" key={name} disabled={!canEdit} onClick={()=>run(()=>localEdit(scene,selection,'add '+name))}>+ {name}</button>)}
        </div>
        <p>Decorations have no collisions.{scene.camera?' Placed on the ground plane at Y = 0.':''}</p>
      </details>}
      <details open={!selection}>
        <summary><Sun/>Scene lighting · {light?.name??'Original'}</summary>
        <div className="cd-lights">
          {artStyles.map(s=><button type="button" key={s.id} disabled={!canEdit} onClick={()=>run(()=>checked(scene,setDirection(scene.project,s)))}>
            <i style={{background:'linear-gradient(120deg,'+s.shadow+','+s.light+','+s.goal+')'}}/>{s.name}
          </button>)}
        </div>
        <ReferencePalette disabled={!canEdit} images={images} apply={look=>run(()=>checked(scene,setDirection(scene.project,look)))}/>
        {light&&<button type="button" disabled={!canEdit} onClick={()=>run(()=>checked(scene,setDirection(scene.project,undefined)))}>Remove lighting</button>}
      </details>
      <button className="cd-review-button" type="button" disabled={!dirty||!canEdit} onClick={()=>preview(current.project)}>Review in Studio <ArrowRight/></button>
      <p>Edits are local until applied in Studio. Closing this window discards them.</p>
    </section>
  </div>
}
