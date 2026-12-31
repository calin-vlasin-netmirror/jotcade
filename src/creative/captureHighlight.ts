import type {LoadedArtwork} from '../loadArtwork'
import {height,width} from './free/api'
import {freeRenderer} from './free/render'
import {highlightReplay} from './highlight'
import type {Recording} from './recording'
import {HZ} from './tape'
import type {CreativeProject} from './types'
import {sceneModels} from './free/dressing'
import {loadModels} from '../models3d/library'

const sizeLimit=16*1024*1024

// Only this detached game canvas is captured. The editor, user inputs, audio
// and the browser tab never enter the media stream.
export async function captureHighlight(
  project:CreativeProject,images:LoadedArtwork,clip:Recording,mimeType:string,
  signal:AbortSignal,progress:(percent:number)=>void,
){
  const models=sceneModels(project)
  if(models.length)await loadModels(models)
  if(signal.aborted||document.hidden)throw Error('Export cancelled')
  const replay=highlightReplay(project,clip)
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  // Both poster painters target a 2D context. Opaque output avoids encoding
  // a separate alpha plane and keeps transparent pixels black in players.
  // Readback matters for software WebGL. An asynchronously queued 3D draw
  // can otherwise arrive after the recorder has already closed its track.
  const context=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
  if(!context)throw Error('Canvas unavailable')
  const flush=()=>context.getImageData(0,0,1,1)
  const view=freeRenderer(canvas,project.format!,true,images,project)
  let stream:MediaStream|undefined
  try{
    // Let 3D shaders and background caches initialize before starting the clock.
    const opening=replay.frame(0)
    view.draw(opening)
    flush()
    stream=canvas.captureStream(HZ)
    const recorder=new MediaRecorder(stream,{mimeType,videoBitsPerSecond:3_000_000})
    return await new Promise<Blob>((resolve,reject)=>{
      const parts:Blob[]=[]
      let bytes=0,position=0,task=0,finishing=false
      const fail=()=>finish()
      const timeout=window.setTimeout(fail,1000*replay.length/HZ+5000)
      function finish(result?:Blob){
        clearTimeout(timeout)
        cancelAnimationFrame(task)
        document.removeEventListener('visibilitychange',fail)
        signal.removeEventListener('abort',fail)
        recorder.ondataavailable=recorder.onerror=recorder.onstop=null
        if(recorder.state!=='inactive'){
          try{recorder.stop()}catch{/* The stream is always closed below. */}
        }
        if(result)resolve(result)
        else reject(Error('Clip export interrupted'))
      }
      recorder.ondataavailable=e=>{
        bytes+=e.data.size
        if(bytes>sizeLimit)fail()
        else if(e.data.size)parts.push(e.data)
      }
      recorder.onstop=()=>finish(finishing&&bytes?new Blob(parts,{type:recorder.mimeType||mimeType}):undefined)
      recorder.onerror=fail
      signal.addEventListener('abort',fail)
      document.addEventListener('visibilitychange',fail)
      // Encoder startup can lag the actual capture, so use a wall clock.
      // Capture on canvas changes at most once per tick, avoiding duplicates.
      const start=performance.now()+50
      let last=0,drainUntil=0
      function advance(){
        try{
          const now=performance.now()
          // Give the capture track a chance to receive the actual terminal frame.
          if(position===replay.length){
            if(!drainUntil&&now-last>=100){
              // Chromium discards frames still in the software encoder on
              // stop. Pause the stream and let pending packets finish first.
              recorder.pause()
              drainUntil=now+650
            }
            if(!drainUntil||now<drainUntil){
              task=requestAnimationFrame(advance)
              return
            }
            finishing=true
            recorder.stop()
            return
          }
          const target=Math.min(replay.length,Math.floor((now-start)*HZ/1000))
          if(target>position){
            if(target-position>HZ)throw Error('Browser stalled')
            view.draw(replay.frame(target))
            if(project.format==='3d')flush()
            position=target
            last=performance.now()
            progress(Math.floor(100*position/replay.length))
          }
          task=requestAnimationFrame(advance)
        }catch{fail()}
      }
      try{
        recorder.start(500)
        view.draw(opening)
        task=requestAnimationFrame(advance)
      }catch{fail()}
    })
  }finally{
    for(const track of stream?.getTracks()??[])track.stop()
    view.dispose()
    canvas.width=canvas.height=0
  }
}
