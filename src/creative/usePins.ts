import {useEffect,useState} from 'react'
import {readPins} from './pins'

export function usePins(key?:string){
  const [stored,set]=useState(()=>({key,pins:readPins(key)}))
  useEffect(()=>{
    const refresh=()=>set({key,pins:readPins(key)})
    const changed=(event:StorageEvent)=>{if(!event.key||event.key===key)refresh()}
    refresh()
    if(!key)return
    window.addEventListener('storage',changed)
    window.addEventListener('jotcade-pins',refresh)
    return ()=>{
      window.removeEventListener('storage',changed)
      window.removeEventListener('jotcade-pins',refresh)
    }
  },[key])
  return key===stored.key?stored.pins:[]
}
