import {useEffect,useState} from 'react'
import type {CreativeProject} from './types'
import type {Interaction} from './interactions'
import type {Report} from './lab'

type Result={project:CreativeProject;custom?:Interaction;pins?:Interaction[];summary:boolean;report:Report|null}
export function useLab(project:CreativeProject,summary:boolean,custom?:Interaction,pins?:Interaction[]){
  const [state,set]=useState<Result>()
  useEffect(()=>{
    if(pins&&!pins.length)return
    let done=false,worker:Worker|undefined
    function stop(){
      done=true
      clearTimeout(timer)
      worker?.terminate()
    }
    function receive(report:Report|null){
      if(done)return
      stop()
      set({project,custom,pins,summary,report})
    }
    const timer=setTimeout(()=>receive(null),12000)
    try{
      worker=new Worker(new URL('./lab.worker.ts',import.meta.url),{type:'module'})
      worker.onmessage=({data})=>receive(data)
      worker.onerror=()=>receive(null)
      worker.onmessageerror=()=>receive(null)
      worker.postMessage({project,custom,pins,summary})
    }catch{receive(null)}
    return stop
  },[project,summary,custom,pins])
  return state?.project===project&&state.custom===custom&&state.pins===pins&&state.summary===summary?state.report:undefined
}
