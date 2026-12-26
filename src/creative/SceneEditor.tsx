import {lazy,Suspense,useEffect,useMemo,useRef,useState,type PointerEvent} from 'react'
import {createPortal} from 'react-dom'
import {ArrowDownToLine,ArrowUpRight,Box,Brush,CheckCircle2,Copy,Diamond,Eye,Flag,Layers,MapPin,Minus,MousePointer2,Play,Plus,Redo2,RotateCw,Sparkles,Trash2,Undo2,X} from 'lucide-react'
import {checkProject} from './project'
import {downloadProject} from './source'
import type {CreativeProject,Entity,SceneFile} from './types'
import {breakable,hasRule,isFloor,kinds,paint,prefabNames,removeObject,replaceScene,roundTo,rulesFor,stamp,switchRule,tag,turn,type Position,type Stamp} from './sceneTools'
import './scene-editor.css'
import {lookName,looks,setLook} from './sceneLooks'
import {spatialChoices,spatialFor,type SpatialEnvironment} from '../game3d/spatialEnvironment'
import {useArtwork} from '../loadArtwork'
import type {Artwork} from '../artwork'

const CreativePlayer=lazy(()=>import('./CreativePlayer'))
const SpatialCanvas=lazy(()=>import('./SpatialCanvas'))
type Props={project:CreativeProject;artwork?:Artwork;close:()=>void;preview:(next:CreativeProject)=>void;discuss?:(text:string)=>void;saveDirect?:boolean}
type Mode='select'|'wall'|'floor'|'add'|'spawn'|'copy'
type State={project:CreativeProject;sceneId:string;focus:string}
const spawnId='@spawn'
const textures=['metal','stone','grid','wood','brick','ice'] as const
const tools=[
  ['select','Select',MousePointer2],['wall','Wall',Layers],['floor','Floor',Brush],['spawn','Spawn',MapPin],
] as const
const swatches=[['wall','Wall'],['floor','Floor'],['sky','Sky']] as const
const resizeFields=[['width','Width',.05,16],['height','Height',.05,16],['depth','Depth',.05,16],['y','Lift',0,12]] as const

function Numeric({label,value,min,max,step=.05,edit}:{label:string;value:number;min:number;max:number;step?:number;edit:(n:number)=>void}){
  return <label>{label}
    <input type="number" key={value} min={min} max={max} step={step} defaultValue={value} onBlur={e=>{
      const input=e.currentTarget,n=input.valueAsNumber
      if(!Number.isFinite(n)||n<min||n>max){input.value=String(value);return}
      if(n!==value)edit(roundTo(n))
    }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>
  </label>
}
function point(svg:SVGSVGElement,e:PointerEvent,step:number){
  const matrix=svg.getScreenCTM()?.inverse()
  if(!matrix)return {x:-1,z:-1}
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix)
  const snap=(v:number)=>roundTo(step===1?Math.floor(v)+.5:Math.round(v/step)*step)
  return {x:snap(p.x),z:snap(p.y)}
}
export default function SceneEditor({project,artwork,close,preview,discuss,saveDirect}:Props){
  const [spatial,setSpatial]=useState(false)
  const art=useArtwork(artwork)
  const [stack,setStack]=useState<State[]>([{project,sceneId:project.scenes[0].id,focus:project.scenes[0].entities[0]?.id||spawnId}])
  const [future,setFuture]=useState<State[]>([])
  const {project:p,sceneId,focus}=stack[stack.length-1]
  const scene=p.scenes.find(s=>s.id===sceneId)!
  const env=spatialFor(p,scene.id)
  const look=lookName(env)
  const entity=scene.entities.find(e=>e.id===focus)
  const subject=entity??scene.spawn
  const [error,report]=useState('')
  const [mode,tool]=useState<Mode>('select')
  const [shape,choose]=useState<Stamp>('crate')
  const [step,snap]=useState(1)
  const [zoom,scale]=useState(1)
  const [playing,play]=useState(false)
  const [question,ask]=useState('')
  const [ghost,move]=useState<Position>()
  const [confirm,discard]=useState(false)
  const dialog=useRef<HTMLDialogElement>(null)
  const grab=useRef<{id:string;index:number;start:Position;moved:boolean}|undefined>(undefined)
  const changed=JSON.stringify(p)!==JSON.stringify(project)
  const issue=useMemo(()=>checkProject(p)[0],[p])
  const mapIndex=p.scenes.indexOf(scene)
  const isolated=useMemo(()=>mapIndex?{...p,scenes:[scene,...p.scenes.filter(s=>s!==scene)]}:p,[p,scene,mapIndex])
  const isolatedProblem=useMemo(()=>p===isolated?issue:checkProject(isolated)[0],[isolated,issue,p])
  const h=scene.map.length,w=scene.map[0].length
  const modelled=entity&&p.scripts.some(s=>s.source.includes('@model '+entity.id+' '))
  useEffect(()=>{
    const d=dialog.current!
    d.showModal()
    return ()=>d.close()
  },[])
  function select(id:string,s=scene){
    setStack(old=>[...old.slice(0,-1),{project:p,sceneId:s.id,focus:id}])
    tool('select');report('');ask('');move(undefined)
  }
  function commit(next:CreativeProject,id=focus){
    report('')
    if(JSON.stringify(p)===JSON.stringify(next))return
    setStack(old=>[...old.slice(-39),{project:next,sceneId,focus:id}])
    setFuture([])
  }
  function edit(next:Partial<SceneFile>){commit(replaceScene(p,{...scene,...next}))}
  function update(fields:Partial<Entity>,id=focus){
    if(id===spawnId){
      const {x=scene.spawn.x,z=scene.spawn.z,yaw=scene.spawn.yaw}=fields
      edit({spawn:{x,z,yaw}})
    }else edit({entities:scene.entities.map(e=>e.id===id?{...e,...fields}:e)})
  }
  function undo(){
    if(stack.length<2)return
    setFuture([stack.at(-1)!,...future]);setStack(stack.slice(0,-1));tool('select');report('');ask('')
  }
  function redo(){
    if(!future.length)return
    setStack([...stack,future[0]]);setFuture(future.slice(1));tool('select');report('');ask('')
  }
  function cancel(){
    if(playing)play(false)
    else if(changed)discard(true)
    else close()
  }
  function place(pos:Position){
    report('')
    try{
      if(mode==='add'||mode==='copy'){
        const result=stamp(p,scene,mode==='copy'?'copy':shape,pos,entity)
        commit(result.project,result.selected)
        tool('select')
        return
      }
      if(mode==='wall'||mode==='floor'){
        edit(paint(scene,pos.x,pos.z,mode==='wall'?'#':'.'))
        return
      }
      if(mode==='spawn'){
        if(!isFloor(scene,pos))throw Error('Choose a floor tile for the player.')
        commit(replaceScene(p,{...scene,spawn:{...scene.spawn,...pos}}),spawnId)
        tool('select')
        return
      }
    }catch(err){report((err as Error).message)}
  }
  function down(e:PointerEvent<SVGSVGElement>){
    if(grab.current||e.button!==0)return
    const svg=e.currentTarget
    if(mode!=='select'){place(point(svg,e,step));return}
    try{
      const id=(e.target as Element).closest('[data-object]')?.getAttribute('data-object')
      if(!id)return
      const original=id===spawnId?scene.spawn:scene.entities.find(u=>u.id===id)
      if(!original)return
      select(id)
      svg.setPointerCapture(e.pointerId)
      grab.current={id,index:e.pointerId,start:{x:e.clientX,z:e.clientY},moved:false}
    }catch(err){report((err as Error).message)}
  }
  function drag(e:PointerEvent<SVGSVGElement>){
    const g=grab.current
    if(!g||g.index!==e.pointerId)return
    if(g.moved||Math.hypot(g.start.x-e.clientX,g.start.z-e.clientY)>4){
      g.moved=true
      move(point(e.currentTarget,e,step))
    }
  }
  function release(e:PointerEvent<SVGSVGElement>,cancelled=false){
    const g=grab.current
    if(!g||g.index!==e.pointerId)return
    grab.current=undefined;move(undefined)
    if(cancelled||!g.moved)return
    const pos=point(e.currentTarget,e,step)
    if(!isFloor(scene,pos)){report('Drop on a clear floor cell.');return}
    update(pos,g.id)
  }
  function marker(u:Entity|undefined,spawn=false){
    const id=u?.id??spawnId
    const selected=focus===id
    const pos=selected&&ghost?ghost:u??scene.spawn
    const color=u?.color??'#d2ff6a'
    const ex=u?.width??.6,ez=u?.depth??.6
    const yaw=(u??scene.spawn).yaw
    const circle=!!u&&['guard','npc','orb','item','switch','light'].includes(u.kind)
    return <g key={id} data-object={id} data-testid={'scene-object-'+id} transform={'translate('+pos.x+' '+pos.z+')'}>
      <title>{spawn?'Player spawn':u?.label+' · '+id}</title>
      <rect x={-.41} y={-.41} width={.82} height={.82} fill="transparent"/>
      {selected&&<rect x={-Math.max(.44,ex/2+.07)} y={-Math.max(.44,ez/2+.07)}
        width={Math.max(.88,ex+.14)} height={Math.max(.88,ez+.14)}
        stroke="#ccff49" strokeWidth=".065" fill="#c8ff461b" rx=".11"/>}
      {spawn?<path transform={'rotate('+yaw+')'} d="M0 -.4 L.3 .32 L0 .19 L-.3 .32 Z" fill={color} stroke="#122" strokeWidth=".035"/>:
        circle?<circle r={Math.max(.2,Math.min(.4,ex/2))} fill={color} stroke="#121c2b" strokeWidth=".05"/>:
        <rect x={-ex/2} y={-ez/2} width={ex} height={ez} fill={color} fillOpacity=".84" stroke="#111927" strokeWidth=".04" rx=".05"/>}
      {u?.kind==='guard'||u?.kind==='npc'?<path transform={'rotate('+yaw+')'} d="M0 -.57 L.12 -.33 L-.12 -.33 Z" fill={color}/>:null}
      {u&&<text y=".087" fill="#0c1529" textAnchor="middle" fontWeight="900" fontSize=".25">{u.kind[0].toUpperCase()}</text>}
    </g>
  }
  function flag(line:string,label:string){
    return <label className="fs-check"><input type="checkbox" checked={hasRule(p,line)} onChange={()=>{
      try{commit(switchRule(p,line))}catch(err){report((err as Error).message)}
    }}/>{label}</label>
  }
  const objectLabel=entity?.label||entity?.id||'Player spawn'
  const hint=mode==='select'?'Select and drag an object to move it. Use the object list for stacked items.':
    mode==='add'||mode==='copy'?'Tap a floor tile to place '+(mode==='copy'?'a copy of '+objectLabel:shape)+'.':
    mode==='spawn'?'Tap a clear floor tile to move the player spawn.':'Tap a tile to paint '+mode+'.'
  return createPortal(<dialog ref={dialog} className="fps-scene-editor" aria-label="Scene editor" data-testid="scene-editor"
    onCancel={e=>{e.preventDefault();cancel()}} onKeyDown={e=>{
      if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement||playing)return
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}
    }}>
    <header>
      <div><small>Creative FPS</small><h2>Scene editor</h2></div>
      {!playing&&<div className="fs-line">
        <button aria-label="Undo scene edit" title="Undo" disabled={stack.length===1} onClick={undo}><Undo2/></button>
        <button aria-label="Redo scene edit" title="Redo" disabled={!future.length} onClick={redo}><Redo2/></button>
        <button aria-label="Export project" title="Export JSON" disabled={!!issue} onClick={()=>downloadProject(p)}><ArrowDownToLine/></button>
      </div>}
      <button aria-label="Close scene editor" onClick={cancel}><X/></button>
    </header>
    {playing?<div className="fs-preview">
      <div className="fs-line"><button onClick={()=>play(false)}><ArrowUpRight/>Back to editor</button>
        <p>Playtest · {scene.name}{mapIndex>0?' · Fresh start':''}</p></div>
      <Suspense fallback={<p>Preparing the scene…</p>}>
        <CreativePlayer project={isolated} artwork={art} autoPlay onExit={()=>play(false)}/>
      </Suspense>
    </div>:<>
    <div className="fs-workspace">
      <div className="fs-viewport">
        <div className="fs-line fs-scene">
          <select aria-label="Edit scene" value={scene.id} onChange={e=>{
            const next=p.scenes.find(s=>s.id===e.currentTarget.value)!
            select(next.entities[0]?.id??spawnId,next);scale(1)
          }}>
            {p.scenes.map((s,i)=><option key={s.id} value={s.id}>{i+1} · {s.name}</option>)}
          </select>
          <button aria-label="3D view" aria-pressed={spatial} data-testid="scene-view" onClick={()=>setSpatial(!spatial)}>
            <Box/>{spatial?'Map':'3D view'}
          </button>
          <button disabled={!!isolatedProblem} data-testid="scene-test" onClick={()=>play(true)}><Play/>Playtest</button>
        </div>
        <div className="fs-line fs-tools" aria-label="Scene tools">
          {tools.map(([key,label,Icon])=><button key={key} data-testid={'scene-tool-'+key} aria-pressed={mode===key} onClick={()=>{tool(key);report('')}}><Icon/>{label}</button>)}
          <button aria-pressed={mode==='add'} data-testid="scene-add" onClick={()=>tool(mode==='add'?'select':'add')}><Plus/>Place</button>
          <select aria-label="Object to place" value={shape} onChange={e=>{choose(e.target.value as Stamp);tool('add')}}>
            <optgroup label="Objects">{kinds.map(k=><option key={k}>{k}</option>)}</optgroup>
            <optgroup label="Prefabs">{Object.entries(prefabNames).map(([k,label])=><option key={k} value={k}>{label}</option>)}</optgroup>
          </select>
        </div>
        {spatial?<Suspense fallback={<p>Building the 3D view…</p>}>
          <SpatialCanvas project={p} scene={scene} focus={focus} art={art} step={step} placing={mode!=='select'}
            select={select} update={update} place={place} report={report}/>
        </Suspense>:<div className="fs-map">
          <svg data-testid="scene-board" role="img" aria-label="Scene map" viewBox={'0 0 '+w+' '+h}
            style={{width:zoom*100+'%',height:zoom*100+'%'}}
            onPointerDown={down} onPointerMove={drag} onPointerUp={e=>release(e)} onPointerCancel={e=>release(e,true)} onLostPointerCapture={e=>release(e,true)}>
            <defs><pattern id="fs-tile-pattern" patternUnits="userSpaceOnUse" width="1" height="1">
              <path fill="none" stroke="#e0f8ff35" strokeWidth=".032" d="M0 1V0H1"/>
            </pattern></defs>
            <rect width={w} height={h} fill={scene.floor}/>
            {scene.map.map((row,z)=>[...row.matchAll(/#+/g)].map(m=>
              <g key={m.index}><rect x={m.index} y={z} width={m[0].length} height={1} fill={scene.wall}/>
                <rect x={m.index} y={z} width={m[0].length} height={.13} fill="#ffffff22"/>
                <rect x={m.index} y={z+.81} width={m[0].length} height={.19} fill="#09112545"/></g>))}
            <rect width={w} height={h} fill="url(#fs-tile-pattern)"/>
            {scene.entities.filter(e=>e!==entity).map(e=>marker(e))}
            {marker(undefined,true)}
            {entity&&marker(entity)}
          </svg>
        </div>}
        <div className="fs-line fs-map-controls">
          <span>{w} × {h} m · {scene.entities.length} objects</span>
          <select aria-label="Grid snap" value={step} onChange={e=>snap(Number(e.target.value))}>
            <option value={1}>Cell center</option><option value={.25}>¼ m snap</option><option value={.05}>5 cm snap</option>
          </select>
          {!spatial&&<>
            <button aria-label="Zoom out" disabled={zoom===1} onClick={()=>scale(zoom-.5)}><Minus/></button>
            <button aria-label="Zoom in" disabled={zoom===4} onClick={()=>scale(zoom+.5)}><Plus/></button>
          </>}
        </div>
        <p className="fs-hint">{spatial&&mode==='select'?'Drag the handles to transform. Orbit with one finger, pinch to zoom or pan with two. Walls are cut away for editing.':hint}</p>
        {isolatedProblem&&!issue&&<p>Play from the first scene to check this level. {isolatedProblem}</p>}
      </div>
      <aside key={scene.id}>
        <div className="fs-heading"><Box/><b>Inspector</b></div>
        <select aria-label="Selected object" data-testid="scene-object" value={focus} onChange={e=>select(e.target.value)}>
          <option value={spawnId}>Player spawn</option>
          {scene.entities.map(e=><option key={e.id} value={e.id}>{e.id} · {e.label||e.kind}</option>)}
        </select>
        <div key={focus} className="fs-group">
          {entity&&<div className="fs-line fs-title">
            <label>Label<input maxLength={60} defaultValue={entity.label} key={entity.label} onBlur={e=>update({label:e.target.value})}/></label>
            <label>Color<input type="color" value={entity.color} onChange={e=>update({color:e.target.value})}/></label>
          </div>}
          <div className="fs-fields">
            <Numeric label="X" min={1} max={w-1.01} value={subject.x} edit={x=>update({x})}/>
            <Numeric label="Z" min={1} max={h-1.01} value={subject.z} edit={z=>update({z})}/>
            {entity&&resizeFields.map(([key,label,min,max])=><Numeric key={key} label={label} min={min} max={max} value={entity[key]} edit={v=>update({[key]:v})}/>)}
            {(!entity||entity.kind==='guard'||entity.kind==='npc')&&<Numeric label="Yaw (°)" value={subject.yaw} min={-360} max={360} step={1} edit={yaw=>update({yaw})}/>}
            {entity?.kind==='guard'&&<Numeric label="Speed" value={entity.speed} min={0} max={12} edit={speed=>update({speed})}/>}
            {entity&&<Numeric label="HP" min={1} max={1000} step={1} value={entity.hp} edit={hp=>update({hp})}/>}
            {entity&&<Numeric label="Radius" min={.1} max={8} value={entity.radius} edit={radius=>update({radius})}/>}
          </div>
          <div className="fs-line">
            <button data-testid="scene-turn" title="Rotate by 90 degrees" onClick={()=>update(entity?turn(entity):{yaw:(subject.yaw+90)%360})}><RotateCw/>90°</button>
            {entity&&<>
              <button aria-pressed={mode==='copy'} title="Duplicate appearance and dimensions" onClick={()=>tool(mode==='copy'?'select':'copy')}><Copy/>Copy</button>
              <button aria-label="Delete object" onClick={()=>commit(removeObject(p,scene,entity.id),spawnId)}><Trash2/></button>
            </>}
          </div>
          {entity?.kind==='crate'&&<>
            {flag(breakable(entity.id),'Break on gunfire at 0 HP')}
            {entity.y===0?flag(tag('push',entity.id),'Push by walking into cover'):<p>Set lift to 0 for movable cover.</p>}
          </>}
          {entity?.kind==='light'&&flag(tag('pulse',entity.id),'Pulsing light')}
          {entity&&['light','door','switch','hazard','item','exit','orb'].includes(entity.kind)&&flag(tag('embers',entity.id),'Floating sparks')}
          {entity&&<details><summary>Linked rules · {rulesFor(p,entity.id).length}</summary>
            <p>Review scripts in Project files before removing a linked object.</p>
            {rulesFor(p,entity.id).map((line,i)=><code key={i}>{line}</code>)}
            {modelled&&<small>This object uses a custom model.</small>}
          </details>}
          {discuss&&<details data-testid="scene-prompt"><summary><Sparkles/>Ask AI about this selection</summary>
            {changed?<p>Apply your changes before asking AI to edit the saved scene.</p>:<>
              <p>{scene.name} · {entity?entity.kind+' '+entity.id:'Player spawn'} · X {subject.x} · Z {subject.z}</p>
              {entity&&<div className="fs-line">
                <button onClick={()=>ask('Improve the silhouette and material details. Keep the current dimensions, position, collision and linked rules.')}>Refine model</button>
                <button onClick={()=>ask('Light this object with a subtle accent that matches the scene. Keep the other objects and rules unchanged.')}>Accent light</button>
              </div>}
              <textarea aria-label="Change to selected object" placeholder="Describe a change…" value={question} maxLength={1600} onChange={e=>ask(e.currentTarget.value)}/>
              <button disabled={!question.trim()} onClick={()=>{
                discuss('In scene '+scene.id+', edit '+(entity?entity.kind+' '+entity.id:'the player spawn')+
                  ' at X '+subject.x+', Z '+subject.z+'. '+question.trim())
                close()
              }}>Use in chat</button>
            </>}
          </details>}
        </div>
        <div className="fs-group fs-look">
          <div className="fs-heading"><Diamond/><b>Scene appearance</b></div>
          <label>Environment preset<select aria-label="Environment preset" value={look} onChange={e=>commit(setLook(p,scene.id,looks[e.target.value]))}>
            <option value="">Base colors</option>
            {Object.keys(looks).map(k=><option key={k}>{k}</option>)}
            {look==='Custom'&&<option disabled>Custom</option>}
          </select></label>
          {env?<><div className="fs-line">
            <label>Lighting<select aria-label="Lighting" value={env.lighting} onChange={e=>commit(setLook(p,scene.id,{...env,lighting:e.target.value as SpatialEnvironment['lighting']}))}>
              {spatialChoices.lighting.map(t=><option key={t}>{t}</option>)}
            </select></label>
            <label>Weather<select aria-label="Weather" value={env.weather} onChange={e=>commit(setLook(p,scene.id,{...env,weather:e.target.value as SpatialEnvironment['weather']}))}>
              {spatialChoices.weather.map(t=><option key={t}>{t}</option>)}
            </select></label>
          </div>
          <label>Accent<input type="color" value={env.accent} onChange={e=>commit(setLook(p,scene.id,{...env,accent:e.target.value}))}/></label>
          <p>{env.weather==='rain'?'Rain adds ripples and reflections. ':''}{env.lighting==='emergency'?'Lights respond to alerted guards. ':''}Choose Base colors to clear this environment.</p>
          </>:<><label>Surface<select value={scene.texture} onChange={e=>edit({texture:e.currentTarget.value as SceneFile['texture']})}>
            {textures.map(t=><option key={t}>{t}</option>)}
          </select></label>
          <div className="fs-palette">
            {swatches.map(([key,label])=><label key={key}>{label}<input type="color" value={scene[key]} onChange={e=>edit({[key]:e.currentTarget.value})}/></label>)}
          </div>
          </>}
          {!mapIndex&&flag(tag('intro',scene.id),'Cinematic mission briefing')}
        </div>
      </aside>
    </div>
    <footer>
      {confirm?<><p>Discard unsaved scene edits?</p><div className="fs-line"><button onClick={()=>discard(false)}>Keep editing</button><button onClick={close}>Discard</button></div></>:
        <><div>{issue||error?<p role="alert">{issue||error}</p>:<p className="fs-ok"><CheckCircle2/>{changed?'Checks passed':'No unsaved changes'}</p>}</div>
          <button className="fs-apply" disabled={!changed||!!issue} data-testid="scene-preview" onClick={()=>{preview(p);close()}}>
            {saveDirect?<><Flag/>Apply to draft</>:<><Eye/>Preview changes</>}
          </button>
        </>}
    </footer></>}
  </dialog>,document.body)
}
