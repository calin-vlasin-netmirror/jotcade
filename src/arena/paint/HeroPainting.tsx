import {useContext,useEffect,useRef,useState} from 'react'
import {artUrl,heroSlot} from '../../artwork'
import {HeroPictures} from '../pictures'
import type {ArenaSpec} from '../types'
import {paintingStyle} from './painting'
import './hero-painting.css'

/** The painting of the chosen hero. The last one stays until the next one is there. */
export function HeroPainting({spec,hero,id,fail}:{spec:ArenaSpec;hero:string;id:string;fail:()=>void}){
  const pictures=useContext(HeroPictures)
  const [back,keep]=useState<{hero:string;id:string}>()
  const [shown,show]=useState('')
  const waiting=useRef<HTMLImageElement[]>([])
  const [now,turn]=useState({hero,id}),first=!!shown
  // The painting that was there stays below, also when it was still appearing.
  if(now.id!==id){
    turn({hero,id})
    if(shown===now.id&&back?.id!==id)keep(now)
  }
  // Somebody who goes back at once finds the painting that never left.
  const ready=shown===id||back?.id===id
  // The others load one after another once the first one is there. Then each choice shows at once.
  useEffect(()=>{
    if(!first||(navigator as {connection?:{saveData?:boolean}}).connection?.saveData)return
    const rest=spec.heroes.flatMap(h=>pictures?.[heroSlot('splash',h)]??[])
    let gone=false
    const next=()=>{
      const one=rest.shift()
      if(!one||gone)return
      const image=new Image()
      image.fetchPriority='low'
      image.onload=image.onerror=next
      image.src=artUrl(one)
      waiting.current.push(image)
    }
    next()
    return ()=>{gone=true;waiting.current=[]}
  },[first,pictures,spec])
  return <div className="fv-splash" data-testid="hero-painting" data-ready={ready}>
    {back&&back.id!==id&&<img key={back.id} data-on src={artUrl(back.id)} alt="" draggable={false} style={paintingStyle(spec,back.hero)}/>}
    <img key={id} data-on={ready||undefined} src={artUrl(id)} alt="" decoding="async" draggable={false} style={paintingStyle(spec,hero)}
      onLoad={()=>show(id)} onError={fail} onTransitionEnd={()=>keep({hero,id})}/>
  </div>
}
