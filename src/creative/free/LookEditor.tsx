import {useEffect,useMemo,useRef,useState} from 'react'
import {Camera,Check,ChevronDown,RotateCcw,ScanSearch,Scan} from 'lucide-react'
import {Modal} from '../../ui'
import {useArtwork} from '../../loadArtwork'
import type {Artwork} from '../../artwork'
import type {CreativeProject} from '../types'
import {customSky} from '../../studio3d/render'
import {freeRenderer} from './render'
import {createFree} from './game'
import {backdropKinds,surfaceKinds} from './api'
import {changeLook,inspectLook,verifyLook,type Backdrop,type Swatch} from './look'
import {paintSlot} from './palette'
import ModelPicker from './ModelPicker'
import {changeModels,modelSwaps,modelsIn} from './castModels'
import type {Swaps} from './modelSwaps'
import {dresser} from './dressing'
import {isPlain,setPlain} from './dressing/plain'
import {fitOpening,originalView,type ViewChange} from './lookCamera'
import './look.css'
import {projectDirection,setDirection} from '../../graphicsDirector'
import {DirectionPicker} from '../../graphics/DirectionPicker'

const titles:Record<Backdrop,string>={aurora:'Aurora',grove:'Grove',reef:'Reef',dunes:'Dunes',orbit:'Orbit',skyline:'Skyline',meadow:'Meadow',tundra:'Snow peaks',castle:'Castle hall',stadium:'Stadium'}
type Props={project:CreativeProject;artwork?:Artwork;close:()=>void;preview:(next:CreativeProject)=>void;make?:(kind:string)=>void}
const message=(error:unknown)=>error instanceof Error?error.message:'The scene could not be rendered.'
export default function LookEditor({project,artwork,close,preview,make}:Props){
  const look=useMemo(()=>inspectLook(project,!!(artwork?.background||customSky(project.studio))),[project,artwork])
  const [theme,setTheme]=useState(look.sky?.kind)
  const [lighting,setLighting]=useState(()=>projectDirection(project))
  const [view,setView]=useState<ViewChange>(originalView)
  const [swatches,edit]=useState<Swatch[]>(look.groups)
  const names=useMemo(()=>modelsIn(project),[project])
  const [swaps,setSwaps]=useState<Swaps>(()=>modelSwaps(project))
  // Only games with a place that the engine can fill have this choice.
  const fills=useMemo(()=>!!dresser(setPlain(project,false)),[project])
  const [full,fill]=useState(()=>!isPlain(project))
  const [index,select]=useState(0)
  const [before,compare]=useState(false)
  const [locating,locate]=useState(false)
  const [problem,report]=useState('')
  const [error,setError]=useState('')
  const images=useArtwork(artwork),canvas=useRef<HTMLCanvasElement>(null)
  const proposed=useMemo(()=>{
    try{return {value:setDirection(setPlain(changeModels(changeLook(project,look,theme,swatches,look.camera?view:undefined),swaps),!full),lighting)}}
    catch(e){return {error:message(e)}}
  },[project,look,theme,swatches,view,lighting,swaps,full])
  const changed=proposed.value!==project
  const scene=before?project:proposed.value
  const swatch=swatches[index],group=look.groups[index]
  useEffect(()=>{
    if(!images||!canvas.current||!scene?.format)return
    try{
      const frame=createFree(scene).frame()
      if(locating&&group?.layer){
        // Mutate a temporary frame only. No marker ever reaches a project.
        const selected=new Set(group.layer.indices)
        frame.commands.forEach((cmd,i)=>{
          const slot=paintSlot(cmd)
          if(slot)cmd.args[slot.at]=selected.has(i)?'#ff18cd':'#2d3348'
        })
      }
      const view=freeRenderer(canvas.current,scene.format,true,images,scene)
      try{view.draw(frame)}finally{view.dispose()}
      setError('')
    }catch(e){setError(message(e))}
  },[scene,images,locating,group])
  function revise(){
    report('')
    compare(false)
    locate(false)
  }
  function update(changes:Partial<Swatch>){
    revise()
    edit(items=>items.map((v,i)=>i===index?{...v,...changes}:v))
  }
  function adjust(change:Partial<ViewChange>){
    revise()
    setView(current=>({...current,...change}))
  }
  const camera=look.camera
  const zoom=camera&&!Object.keys(artwork??{}).length?fitOpening(camera,view):undefined
  function reframe(pitch:number){
    if(!camera)return
    const elevation=Math.max(camera.low,Math.min(camera.high,Math.round(pitch-camera.pitch)))
    const next={...view,elevation}
    const fitted=fitOpening(camera,next)
    if(fitted===undefined){report('This angle would crop the opening. Try a smaller angle.');return}
    adjust({...next,zoom:fitted})
  }
  const moved=!!(view.orbit||view.elevation||view.zoom!==100)
  function slider(key:keyof ViewChange,label:string,min:number,max:number){
    const value=view[key]
    const readout=key==='zoom'?value+'%':(value>0?'+':'')+value+'°'
    return <label>
      <span>{label}<b>{readout}</b></span>
      <input type="range" aria-label={'Camera '+key} aria-valuetext={readout} min={min} max={max} value={value}
        onChange={e=>adjust({[key]:e.currentTarget.valueAsNumber})}/>
    </label>
  }
  function use(){
    if(!proposed.value||!changed||error||before||locating)return
    try{preview(verifyLook(proposed.value))}catch(e){report(message(e))}
  }
  const issue=error||proposed.error||problem
  return <Modal title="Art direction" close={close}>
    <div className="look-editor">
      <div className="look-layout">
        <section>
          <canvas ref={canvas} width={960} height={540} aria-label="Opening frame"/>
          <div className="look-caption">
            <span>{locating?'Marked in pink':before?'Original':changed?'Edited':'Current'} · Opening frame</span>
            <button type="button" aria-pressed={before} disabled={!changed} onClick={()=>{locate(false);compare(!before)}}>
              {before?'Show edits':'Compare'}
            </button>
          </div>
        </section>
        <div className="look-pane">
          <DirectionPicker value={lighting} change={next=>{revise();setLighting(next)}}
            suggestedSky={look.sky?kind=>{revise();setTheme(kind)}:undefined}/>
          {camera?<details className="look-camera">
            <summary><Camera aria-hidden="true"/>Camera <small>{moved?'Edited':'Fixed view'}</small><ChevronDown aria-hidden="true"/></summary>
            <div>
              {zoom!==undefined&&<div className="framing-options">
                <button type="button" onClick={()=>reframe(15)}>Low angle</button>
                <button type="button" onClick={()=>reframe(38)}>Diorama</button>
                <button type="button" onClick={()=>reframe(76)}>Overhead</button>
              </div>}
              {slider('orbit','Orbit',-180,180)}
              {slider('elevation','Elevation',camera.low,camera.high)}
              {slider('zoom','Zoom',25,200)}
              <div className="camera-actions">
                {zoom!==undefined&&<button type="button" disabled={zoom===view.zoom} onClick={()=>adjust({zoom})}>
                  <Scan aria-hidden="true"/>Fit opening</button>}
                <button type="button" disabled={!moved} onClick={()=>adjust(originalView)}>
                  <RotateCcw aria-hidden="true"/>Reset camera</button>
              </div>
              <p>{zoom!==undefined?'Fit uses starting objects and ignores scenery. ':''}Play the preview to check framing as objects move.</p>
            </div>
          </details>:look.cameraNote&&<p>{look.cameraNote}</p>}
          {look.sky?<fieldset>
            <legend>Backdrop</legend>
            <div className="look-skies">
              {backdropKinds.map(k=><button type="button" key={k} aria-pressed={theme===k}
                onClick={()=>{revise();setTheme(k)}}>
                <span data-kind={k} aria-hidden="true">{theme===k&&<Check/>}</span>{titles[k]}
              </button>)}
            </div>
          </fieldset>:<p>{look.reason}</p>}
          {fills&&<label className="look-scenery">
            <input type="checkbox" checked={full} onChange={e=>{revise();fill(e.target.checked)}}/>
            <span>Fill the scene<small>Trees, houses and rocks around the game that suit its theme.</small></span>
          </label>}
          {!!names.length&&<ModelPicker names={names} swaps={swaps} change={next=>{revise();setSwaps(next)}} own={artwork} make={changed?undefined:make}/>}
          {!!swatch&&<fieldset>
            <legend>Object colors</legend>
            {group.layer&&<button type="button" className="locate-swatch" aria-pressed={locating}
              onClick={()=>{compare(false);locate(!locating)}}><ScanSearch aria-hidden="true"/>
              {locating?'Show colors':'Find in scene'}</button>}
            <div className="look-swatches">
              {swatches.map((chip,i)=>{
                const name=look.groups[i].label+' '+(i+1)+' · '+chip.color
                return <button type="button" key={i} aria-pressed={i===index} aria-label={name} title={name}
                  onClick={()=>select(i)}><span style={{backgroundColor:chip.color}}/></button>
              })}
            </div>
            <div className="look-object">
              <label>
                <input type="color" value={swatch.color} aria-label="Object color" onChange={e=>update({color:e.target.value})}/>
                <span>{group.label} {index+1}<small>{swatch.color}</small></span>
              </label>
              {swatch.finish&&<select aria-label="Material" value={swatch.finish}
                onChange={e=>update({finish:e.target.value as Swatch['finish']})}>
                {['plain',...surfaceKinds].map(k=><option key={k} value={k}>{k[0].toUpperCase()+k.slice(1)}</option>)}
              </select>}
            </div>
            <p>{group.layer?'Changes matching colors throughout the run. '+group.layer.indices.length+' in the opening frame. ':group.chips.length>1?'Changes all '+group.chips.length+' matching draw calls. ':''}{!group.layer&&'Play the preview to check objects that appear later.'}</p>
          </fieldset>}
          {!swatch&&<p>Object colors are set in the game scripts.</p>}
        </div>
      </div>
      {issue&&<p role="alert">{issue}</p>}
      <footer>
        <small>No AI used. Review before saving.</small>
        <button type="button" className="outline" disabled={!changed}
          onClick={()=>{revise();setTheme(look.sky?.kind);setLighting(projectDirection(project));setSwaps(modelSwaps(project));fill(!isPlain(project));edit(look.groups);setView(originalView)}}><RotateCcw aria-hidden="true"/>Reset</button>
        <button type="button" className="primary" onClick={use} disabled={!images||!!issue||!changed||before||locating}>Preview changes</button>
      </footer>
    </div>
  </Modal>
}
