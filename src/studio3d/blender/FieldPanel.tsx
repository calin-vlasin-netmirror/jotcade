import {useEffect,useRef,useState} from 'react'
import {Box,CloudDownload,Download,Upload} from 'lucide-react'
import type {ArenaSpec} from '../../arena/types'
import type {StudioScene} from '../scene'
import {fieldContent,fieldLimit,fieldResponse,blendLimit,type FieldJob} from './field'
import type {MapReview} from './roundtrip'

const help=`Extract the zip to a new directory and open a terminal there.
Run Blender 4.2 in an isolated, background session.
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python build_field.py

Open Jotcade.blend. Use Material Preview or Rendered view for the packed map.
Move map objects, rotate or scale features, tint with Object Properties > Viewport Display > Color.
Move Ground vertices vertically (G then Z). In Edit Mode keep the original vertex order and faces on towers and cores.
Keep the Map identity collection and custom properties. Save as a Blender 4.2 file and import into the same map.
Lighting, environment batches, custom materials and new arbitrary meshes stay in Blender.
Marketplace items remain licensed for game use, without standalone resale.
`
function download(data:ArrayBuffer,name:string,type:string){
  const link=document.createElement('a')
  const url=URL.createObjectURL(new Blob([data],{type}))
  link.href=url;link.download=name;link.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
async function cloud(job:FieldJob){
  const source=new Blob([JSON.stringify(job)])
  const body=await new Response(source.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
  if(body.byteLength>fieldLimit)throw Error('Map too large for cloud conversion. Download the Blender kit.')
  const res=await fetch('/api/blender',{method:'POST',redirect:'error',signal:AbortSignal.timeout(150000),
    headers:{'Content-Type':fieldContent,'X-Blender-Format':'field'},body})
  if(!res.ok||res.headers.get('Content-Type')!==fieldResponse||!res.body){
    const reason=await res.json().catch(()=>null)
    throw Error(reason?.error||'Cloud export unavailable. Download the Blender kit.')
  }
  const stream=res.body.pipeThrough(new DecompressionStream('gzip')).getReader()
  let size=0
  const chunks:Uint8Array<ArrayBuffer>[]=[]
  for(;;){
    const {value,done}=await stream.read()
    if(done)break
    size+=value.length
    if(size>blendLimit){await stream.cancel();throw Error('Cloud file exceeds 96 MiB. Download the Blender kit.')}
    chunks.push(value.slice())
  }
  const data=await new Blob(chunks).arrayBuffer()
  if(new TextDecoder().decode(data.slice(0,12))!=='BLENDER-v402')throw Error('Incomplete map. Retry the export.')
  download(data,'Jotcade-Map.blend','application/x-blender')
}
type Props={arena:ArenaSpec,scene:StudioScene,locked:boolean,busy:(b:boolean)=>void,apply:(result:MapReview)=>void}
export default function FieldPanel({arena,scene,locked,busy,apply}:Props){
  const [helpOpen,toggleHelp]=useState(false)
  const [open,setOpen]=useState(false),[available,setAvailable]=useState(false)
  const [review,setReview]=useState<MapReview>(),[message,setMessage]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const status=useRef<HTMLParagraphElement>(null)
  useEffect(()=>{setReview(undefined);setMessage('')},[arena,scene])
  useEffect(()=>{
    if(!open)return
    const controller=new AbortController()
    void fetch('/api/blender',{signal:controller.signal,redirect:'error'}).then(async res=>{
      if(res.ok)setAvailable((await res.json()).native===true)
    }).catch(()=>{})
    return ()=>controller.abort()
  },[open])
  useEffect(()=>{if(message)status.current?.scrollIntoView({block:'nearest'})},[message])
  async function process(mode:'kit'|'cloud'|File){
    if(locked)return
    busy(true);setReview(undefined)
    setMessage(typeof mode==='string'?'Collecting the complete battlefield…':'Reading locally in your browser…')
    try{
      const {fieldIdentity,verifyStamp,reviewMap}=await import('./roundtrip')
      const identity=await fieldIdentity(arena,scene)
      if(typeof mode!=='string'){
        if(mode.size>blendLimit)throw Error('Choose a Blender 4.2 map under 96 MiB.')
        const {readBlend}=await import('./readBlend')
        const file=await readBlend(new Uint8Array(await mode.arrayBuffer()))
        verifyStamp(file,identity)
        const {captureArena}=await import('./capture')
        const result=reviewMap(arena,scene,await captureArena({...arena,studio:scene}),file)
        setReview(result)
        setMessage(result.changes.length?'Review your edits before applying.':'No supported changes detected.')
        return
      }
      const {captureArena}=await import('./capture')
      const job={...await captureArena({...arena,studio:scene}),identity}
      if(mode==='kit'){
        const [{strToU8,zipSync},{default:script}]=await Promise.all([import('fflate'),import('./build_field.py?raw')])
        const kit=zipSync({'README.txt':strToU8(help),'build_field.py':strToU8(script),'job.json':strToU8(JSON.stringify(job))},{level:0})
        download(kit.slice().buffer,'Jotcade-Map-Blender.zip','application/zip')
        setMessage('Extract the kit and follow README.txt to build one .blend file locally.')
      }else{
        setMessage('Building one file in Blender Cloud. Keep this tab open.')
        await cloud(job)
        setMessage('Open the file in Blender 4.2. Choose Material Preview to see the packed textures.')
      }
    }catch(e){setMessage(e instanceof Error?e.message:'Could not process the map. Your draft is unchanged.')}
    finally{busy(false)}
  }
  return <details className="blender-export field-panel" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><Box size={16} aria-hidden/>Blender &amp; GLB</summary>
    <div hidden={!!review}>
    <p>Full map and visible layers in one Blender 4.2 file. For GLB, switch to Objects.</p>
    {scene.nodes.some(n=>n.license||n.materialLicense)&&<p>Marketplace assets are licensed for game use only. No standalone resale.</p>}
    {available&&<button className="j3-primary" type="button" disabled={locked} onClick={()=>void process('cloud')}><CloudDownload size={16}/>Export .blend</button>}
    <button type="button" disabled={locked} onClick={()=>void process('kit')}><Download size={16}/>Download Blender kit</button>
    <input ref={input} hidden type="file" disabled={locked} aria-label="Import .blend" accept=".blend" onChange={e=>{
      const file=e.target.files?.[0];e.target.value=''
      if(file)void process(file)
    }}/>
    <button type="button" disabled={locked} onClick={()=>input.current?.click()}><Upload size={16}/>Import .blend</button>
    <button type="button" className="field-help" aria-expanded={helpOpen} onClick={()=>toggleHelp(!helpOpen)}>What can I edit? {helpOpen?'−':'+'}</button>
    <div hidden={!helpOpen}>
      <p>Move map objects. Scale, rotate or tint with Object Color. Duplicate or remove trees, rocks, camps and shops.</p>
      <p>In Edit Mode, move Ground vertices along Z and reshape towers or cores. Keep the same faces and vertex order. Keep the Map identity collection.</p>
    </div>
    <p>Imports stay local. Lighting, background scenery, new meshes and shader edits stay in Blender.</p>
    </div>
    <p role="status" ref={status}>{message}</p>
    {review&&<div className="field-review">
      <div className="field-diff">{review.changes.map((line,i)=><p key={i}>{line}</p>)}
      {review.notes.map(line=><p className="field-note" key={line}>{line}</p>)}</div>
      {!!review.changes.length&&<button type="button" className="j3-primary" disabled={locked} onClick={()=>apply(review)}>Apply map edits</button>}
      <button type="button" disabled={locked} onClick={()=>{setReview(undefined);setMessage('')}}>Cancel import</button>
    </div>}
  </details>
}
