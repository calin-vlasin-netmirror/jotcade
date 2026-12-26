import {useEffect,useState} from 'react'
import {Download,Box,CloudDownload} from 'lucide-react'

import {strToU8,zipSync} from 'fflate'
import type {StudioScene} from './scene'
import {exportedNodes,validBlenderJob,type BlenderJob} from './blenderJob'
import builder from './blender/build_scene.py?raw'
import './blender-export.css'

const instructions=`Jotcade Studio • Blender 4.2 LTS
Extract this archive to a new folder. Keep job.json and build_scene.py together.
In Blender open Scripting → Open, select build_scene.py and click Run Script.
The script starts a separate Blender process. It writes Jotcade.blend and
Jotcade.glb next to the script. Move any previous exports before running it again.

Or open a terminal in this folder and run
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python build_scene.py

The .blend file includes editable materials, lighting and a framing camera.
Press F12 to render. The .glb file includes the meshes and optional animation.
You can import smaller models in Jotcade Art Studio using Import GLB / glTF.
For a single reusable model choose the selection and Mobile options in Studio.
This is a mesh export. Game rules, physics simulation and embedded code remain in Jotcade.
Licensed Marketplace models and materials may be edited for your games and may
not be resold as standalone assets. License references remain in job.json.
`
function save(data:ArrayBuffer,filename:string,type:string){
  const href=URL.createObjectURL(new Blob([data],{type}))
  const link=document.createElement('a')
  link.download=filename
  link.href=href
  link.click()
  setTimeout(()=>URL.revokeObjectURL(href),30000)
}
async function browserGlb(job:BlenderJob){
  const [{mountStudio},{Group},{GLTFExporter}]=await Promise.all([
    import('./render'),import('three'),import('three/addons/exporters/GLTFExporter.js')
  ])
  const group=new Group()
  const nodes=exportedNodes(job).map(n=>n.id===job.selected?{...n,parent:'',x:0,y:0,z:0}:n)
  const view=mountStudio(group,{...job.scene,nodes},true)
  try{
    for(const n of nodes){
      const obj=view.objects.get(n.id)
      if(obj)Object.assign(obj.userData,{license:n.license,materialLicense:n.materialLicense})
    }
    group.updateMatrixWorld(true)
    const result=await new GLTFExporter().parseAsync(group,{binary:true,onlyVisible:true,maxTextureSize:1024})
    if(!(result instanceof ArrayBuffer))throw Error('No GLB data.')
    return result
  }finally{view.dispose()}
}

export default function BlenderExport({scene,selected}:{scene:StudioScene;selected?:string}){
  const [only,setOnly]=useState(false)
  const [mobile,setMobile]=useState(true)
  const [animate,setAnimate]=useState(true)
  const [busy,setBusy]=useState(false)
  const [message,setMessage]=useState('')
  const [remote,setRemote]=useState<'glb'|'blend'|null>(null)
  const [opened,setOpened]=useState(false)
  useEffect(()=>{
    if(!opened)return
    const controller=new AbortController()
    void fetch('/api/blender',{signal:controller.signal,redirect:'error'}).then(async response=>{
      if(!response.ok)return
      const {configured,native}=await response.json()
      if(configured===true)setRemote(native===true?'blend':'glb')
    }).catch(()=>{})
    return ()=>controller.abort()
  },[opened])
  const node=scene.nodes.find(n=>n.id===selected)
  const job:BlenderJob={version:1,scene,selected:only&&node?node.id:'',quality:mobile?'mobile':'studio',animate}
  const visible=exportedNodes(job)
  const allowed=validBlenderJob(job)
  const licensed=visible.some(n=>n.license||n.materialLicense)
  async function download(kind:'kit'|'browser'|'service'|'blend'){
    if(!allowed||busy)return
    setBusy(true)
    setMessage('')
    try{
      // Do not include hidden geometry or unrelated nodes in an asset export.
      const output={...job,scene:{...scene,nodes:visible.map(n=>n.id===job.selected?{...n,parent:'',x:0,y:0,z:0}:n)}}
      const prefix='Jotcade'
      if(kind==='kit'){
        const data=zipSync({'README.txt':strToU8(instructions),'build_scene.py':strToU8(builder),
          'job.json':strToU8(JSON.stringify(output))})
        save(data.slice().buffer,prefix+'-Blender.zip','application/zip')
        setMessage('Extract the kit. Run build_scene.py in a fresh Blender 4.2 session to create your .blend and .glb files.')
      }else{
        let asset:ArrayBuffer
        const native=kind==='blend'
        const type=native?'application/x-blender':'model/gltf-binary'
        if(kind==='service'||native){
          setMessage('Preparing the scene in Blender Cloud. The first export can take a minute.')
          const res=await fetch('/api/blender',{method:'POST',redirect:'error',signal:AbortSignal.timeout(90000),
            headers:{'Content-Type':'application/json','X-Blender-Format':native?'blend':'glb'},body:JSON.stringify(output)})
          if(!res.ok||res.headers.get('Content-Type')!==type){
            setMessage(res.status===429?'Blender is busy. Try again in a minute.':'The server could not convert this scene. Download the local Blender kit instead.')
            return
          }
          asset=await res.arrayBuffer()
        }else asset=await browserGlb(output)
        save(asset,prefix+(native?'.blend':kind==='service'?'-Blender.glb':'.glb'),type)
        setMessage(native?'Open the downloaded .blend in Blender 4.2 or later.':'GLB ready. Import small models back into Art Studio.')
      }
    }catch{setMessage('Could not export. Try selecting one visible model or downloading the Blender kit.')}
    finally{setBusy(false)}
  }
  return <details className="blender-export" onToggle={e=>setOpened(e.currentTarget.open)}>
    <summary><Box size={16} aria-hidden/>Blender &amp; GLB</summary>

    {node&&<label><input type="checkbox" checked={only} onChange={e=>setOnly(e.target.checked)}/>Only {node.name} and its children</label>}
    {!allowed&&<p>Add or select visible geometry to export.</p>}
    {licensed&&<p>Marketplace licenses allow game use and editing. Standalone resale is prohibited.</p>}
    <button type="button" disabled={busy||!allowed} onClick={()=>void download('browser')}><Download size={16} aria-hidden/>Download static GLB</button>
    <p>Use Blender for detailed geometry, lighting and rigged heroes.</p>
    <label><input type="checkbox" checked={mobile} onChange={e=>setMobile(e.target.checked)}/>Lower polygon count</label>
    <label><input type="checkbox" checked={animate} onChange={e=>setAnimate(e.target.checked)}/>Include motion</label>
    {remote==='blend'&&<button type="button" disabled={busy||!allowed} onClick={()=>void download('blend')}><CloudDownload size={16} aria-hidden/>Download .blend from cloud</button>}
    {remote&&<button type="button" disabled={busy||!allowed} onClick={()=>void download('service')}>Build GLB on server</button>}
    <button type="button" disabled={busy||!allowed} onClick={()=>void download('kit')}><Download size={16} aria-hidden/>Download Blender kit</button>
    <p role="status">{message||(busy?'Preparing export…':remote==='blend'?'Cloud exports process visible geometry and lighting. The kit also works offline.':'Open the kit in Blender 4.2 to build a .blend and a .glb locally.')}</p>
  </details>
}
