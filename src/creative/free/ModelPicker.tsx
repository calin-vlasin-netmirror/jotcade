import {useMemo,useState} from 'react'
import {ArrowRight,Box,RotateCcw,Sparkles} from 'lucide-react'
import {tr} from '../../i18n/translate'
import {libraryGroups,type LibraryGroup} from '../../models3d/names'
import {groupLabels,groupOrder,modelLabel,sheetPlace} from '../../models3d/labels'
import sheet from '../../models3d/sheet.webp'
import {figureSlot,type Artwork} from '../../artwork'
import type {Swaps} from './modelSwaps'
import './model-picker.css'

const plain=(text:string)=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
export function ModelPicture({kind}:{kind:string}){
  const place=sheetPlace(kind)
  return <span className="model-picture" aria-hidden="true" style={place?{backgroundImage:'url('+sheet+')',...place}:undefined}>{!place&&<Box/>}</span>
}
const groupOf=(kind:string)=>groupOrder.find(group=>libraryGroups[group].includes(kind))
/** Swaps the models of a 3D game by hand. */
export default function ModelPicker({names,swaps,change,own,make}:{names:string[];swaps:Swaps;change:(next:Swaps)=>void;
  /** Figures with a model that was made for this game. */
  own?:Artwork;make?:(kind:string)=>void}){
  const [open,setOpen]=useState(''),[group,setGroup]=useState<LibraryGroup>('people'),[query,search]=useState('')
  const found=useMemo(()=>{
    const words=plain(query).trim()
    return words?groupOrder.flatMap(id=>libraryGroups[id]).filter(kind=>(kind+' '+plain(modelLabel(kind))+' '+plain(tr(modelLabel(kind)))).includes(words)):libraryGroups[group]
  },[query,group])
  function choose(kind:string){
    const next=new Map(swaps)
    if(kind===open)next.delete(open)
    else next.set(open,kind)
    change(next)
  }
  const shown=swaps.get(open)??open
  return <fieldset className="model-swaps">
    <legend>3D models</legend>
    <div className="model-cast">
      {names.map(name=>{
        const now=swaps.get(name)
        return <button type="button" key={name} aria-expanded={open===name} onClick={()=>{
          setOpen(open===name?'':name);search('');setGroup(groupOf(now??name)??'people')
        }}>
          <ModelPicture kind={name}/>{now&&<><ArrowRight aria-hidden="true"/><ModelPicture kind={now}/></>}
          <span>{!now&&own?.[figureSlot(name)]?modelLabel(name)+' · own model':modelLabel(now??name)}</span>
        </button>
      })}
    </div>
    {open?<div className="model-shelf">
      <div className="model-search">
        <input type="search" value={query} placeholder="Search models" aria-label="Search models" onChange={e=>search(e.target.value)}/>
        <button type="button" disabled={!swaps.has(open)} onClick={()=>choose(open)}><RotateCcw aria-hidden="true"/>Original</button>
        {make&&<button type="button" onClick={()=>make(open)}><Sparkles aria-hidden="true"/>Make your own model</button>}
      </div>
      {!query.trim()&&<div className="model-groups">
        {groupOrder.map(id=><button type="button" key={id} aria-pressed={id===group} onClick={()=>setGroup(id)}>{groupLabels[id]}</button>)}
      </div>}
      <div className="model-grid">
        {found.map(kind=><button type="button" key={kind} aria-pressed={kind===shown} onClick={()=>choose(kind)}>
          <ModelPicture kind={kind}/><span>{modelLabel(kind)}</span></button>)}
      </div>
      {!found.length&&<p>No model has this name.</p>}
    </div>:<p>Choose a model to put another one in its place. The rules of the game stay the same.</p>}
  </fieldset>
}
