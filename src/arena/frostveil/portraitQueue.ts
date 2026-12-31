import type {Hero} from '../types'
import type {PortraitJob} from './portrait.worker'
import {portraitMesh} from './portraitMesh'

type Waiting={job:PortraitJob;done:(pixels:Uint8ClampedArray)=>void}
const waiting=new Map<number,Waiting>()
let worker:Worker|undefined,broken=false,last=0,timer:ReturnType<typeof setTimeout>|undefined

// A page without the worker file, such as an exported game, draws one portrait
// at a time between frames.
function here(){
  timer=undefined
  const next=waiting.values().next().value
  if(!next)return
  waiting.delete(next.job.id)
  if(waiting.size)timer=setTimeout(here,30)
  next.done(portraitMesh(next.job.hero,next.job.size,next.job.large,next.job.way))
}
function fail(){
  broken=true
  worker?.terminate()
  worker=undefined
  timer??=setTimeout(here,0)
}
/** Draws away from the page's own thread. Returns a way to give up waiting. */
export function requestPortrait(hero:Hero,size:number,large:boolean,way:number|undefined,done:Waiting['done']){
  const id=++last,job={id,hero,size,large,way}
  waiting.set(id,{job,done})
  if(!broken&&!worker)try{
    worker=new Worker(new URL('./portrait.worker.ts',import.meta.url),{type:'module'})
    worker.onmessage=(e:MessageEvent<{id:number;pixels:Uint8ClampedArray}>)=>{
      const found=waiting.get(e.data.id)
      waiting.delete(e.data.id)
      found?.done(e.data.pixels)
    }
    worker.onerror=fail
  }catch{fail()}
  if(worker)try{worker.postMessage(job)}catch{fail()}
  else timer??=setTimeout(here,0)
  return ()=>{waiting.delete(id)}
}
