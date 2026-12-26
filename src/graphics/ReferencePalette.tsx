import {useEffect,useRef,useState} from 'react'
import {ImagePlus} from 'lucide-react'
import type {ArtDirection} from '../graphicsDirector'
import type {LoadedArtwork} from '../loadArtwork'
import {fromReference,readReference,sampleImage} from './reference'
import './reference.css'

export function ReferencePalette({apply,disabled,images,label='Use lighting'}:{
  apply:(look:ArtDirection)=>void;disabled?:boolean;images?:LoadedArtwork;label?:string
}){
  const input=useRef<HTMLInputElement>(null)
  const token=useRef(0)
  const [busy,wait]=useState(false)
  const [note,report]=useState('')
  const [look,show]=useState<ArtDirection>()
  const assets=Object.entries(images??{}).filter((entry):entry is [string,HTMLImageElement]=>entry[1] instanceof HTMLImageElement)
  useEffect(()=>()=>{token.current++},[])
  async function sample(image:File|HTMLImageElement){
    const id=++token.current
    wait(true);report('');show(undefined)
    try{
      const result=image instanceof File?await readReference(image):fromReference(sampleImage(image))
      if(token.current===id)show(result)
    }catch(err){
      if(token.current===id)report(err instanceof Error?err.message:'Choose another reference.')
    }finally{if(token.current===id)wait(false)}
  }
  return <div className="reference-palette">
    <div>
      <button type="button" onClick={()=>input.current?.click()} disabled={busy||disabled}>
        <ImagePlus aria-hidden/>{busy?'Sampling…':'Reference image'}
      </button>
      <input hidden type="file" aria-label="Select a local reference image" ref={input} accept="image/jpeg,image/png,image/webp"
        onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void sample(file)}}/>
      {assets.length>0&&<select aria-label="Sample existing artwork" disabled={disabled||busy} value=""
        onChange={e=>{const item=assets.find(([key])=>key===e.target.value);if(item)void sample(item[1])}}>
        <option disabled value="">Project art</option>{assets.map(([key])=><option key={key} value={key}>{key}</option>)}
      </select>}
    </div>
    <small>Only the palette is used. The image stays on this device.</small>
    {note&&<small role="alert">{note}</small>}
    {look&&<>
      <div className="reference-colors">
        {(['shadow','light','goal'] as const).map((k,i)=><span key={k} title={look[k]}>
          <i style={{backgroundColor:look[k]}}/>{['Shade','Light','Rim'][i]}
        </span>)}
      </div>
      <div>
        <button type="button" disabled={disabled} onClick={()=>apply(look)}>{label}</button>
        <button type="button" disabled={disabled} onClick={()=>show(undefined)}>Clear sample</button>
      </div>
    </>}
  </div>
}
