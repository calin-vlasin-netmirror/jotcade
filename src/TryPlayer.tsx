import {useEffect,useMemo,useRef} from 'react'
import FreePlayer from './creative/free/FreePlayer'
import {controlGuide} from './creative/free/controlGuide'
import type {CreativeProject} from './creative/types'

export default function TryPlayer({project}:{project:CreativeProject}){
  const guide=useMemo(()=>controlGuide(project),[project])
  const stage=useRef<HTMLDivElement>(null)
  const current=useRef<WebGL2RenderingContext|null>(null)

  function release(){
    const gl=current.current
    current.current=null
    if(gl&&!gl.isContextLost())gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  useEffect(()=>()=>{
    // Let the game dispose its scene, worker, renderer and events first.
    queueMicrotask(release)
  },[])
  return <div ref={stage}>
    <FreePlayer project={project} guide={guide} onStarted={()=>{
      if(project.format!=='3d')return
      // FreePlayer starts a new canvas on a replay. Read an existing context
      // only after a frame was drawn. Never probe by allocating an extra one.
      const gl=stage.current?.querySelector('canvas')?.getContext('webgl2')??null
      if(gl!==current.current)release()
      current.current=gl
    }}/>
  </div>
}
