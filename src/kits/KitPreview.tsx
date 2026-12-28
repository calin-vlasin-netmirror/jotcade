import {useEffect,useMemo,useState} from 'react'
import {WorldArt} from '../game2d/WorldArt'
import {creativeWorld} from '../creative/world'
import {controlGuide} from '../creative/free/controlGuide'
import FreePlayer from '../creative/free/FreePlayer'
import {playIcon} from '../ui'
import {buildKit,type KitSpec} from './index'

/** Shows the opening frame of the current options and plays them on request. */
export function KitPreview({spec}:{spec:KitSpec}){
  const [shown,show]=useState(spec)
  const [error,setError]=useState('')
  const [round,setRound]=useState(0)
  const changed=JSON.stringify(shown)!==JSON.stringify(spec)
  useEffect(()=>{
    if(!changed)return
    const timer=setTimeout(()=>{
      // Keep the last valid picture while a title or question is half typed.
      try{buildKit(spec);setError('');setRound(0);show(spec)}catch(e){setError((e as Error).message)}
    },260)
    return ()=>clearTimeout(timer)
  },[spec,changed])
  useEffect(()=>{if(!changed)setError('')},[changed])
  // Play the options as they are now, also right after a key press.
  function play(){
    try{buildKit(spec);show(spec);setRound(n=>n+1)}catch(e){setError((e as Error).message)}
  }
  const game=useMemo(()=>{
    const project=buildKit(shown)
    return {project,world:creativeWorld(project),guide:controlGuide(project)}
  },[shown])
  return <div className="kit-preview">
    {round?<FreePlayer key={round} project={game.project} guide={game.guide} autoPlay
      onRestart={()=>setRound(n=>n+1)} onExit={()=>setRound(0)}/>:
      <div className="kit-poster"><WorldArt spec={game.world}/>
        <button type="button" className="primary" onClick={play}>{playIcon}Play this version</button></div>}
    {error&&<p className="site-error" role="status">{error}.</p>}
  </div>
}
