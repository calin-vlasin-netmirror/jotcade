import {useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {ArrowRight,Paintbrush} from 'lucide-react'
import {artUrl,type Artwork} from '../../artwork'
import example from '../frostveil/art/cover.webp'
import type {ArenaSpec} from '../types'
import {arenaOf,isChanged,pictureOf,withPaintings,type PaintedGame,type Painter} from './run'
import './paint-card.css'

const key=(game:string)=>'jotcade-paint-later-'+game
const later=(game:string)=>{try{return !!localStorage.getItem(key(game))}catch{return false}}

type Props={game:PaintedGame;painter:Painter;open:()=>void;preview:(next:{artwork:Artwork;arena:ArenaSpec})=>void}
/** What the chat says about the paintings: an offer, the progress, or that they are ready. */
export default function PaintCard({game,painter,open,preview}:Props){
  const state=useSyncExternalStore(painter.subscribe,painter.get),[closed,setClosed]=useState(()=>later(game.id))
  const heroes=arenaOf(game)?.heroes??[],painted=heroes.filter(hero=>pictureOf(state,game,'splash',hero)),running=!!state.phase
  const changed=isChanged(state,game),ready=changed&&painted.length>0,problem=!running&&state.problem,busy=running||ready||!!problem
  const card=useRef<HTMLDivElement>(null)
  // The chat moves to work that begins or is done, as it does for a message.
  useEffect(()=>{
    const chat=card.current?.parentElement
    if(!busy||!chat)return
    const box=card.current!.getBoundingClientRect(),view=chat.getBoundingClientRect()
    chat.scrollTop+=Math.min(box.top-view.top,Math.max(0,box.bottom-view.bottom))
  },[running,ready,problem])
  if(!busy&&(closed||painted.length))return null
  const faces=heroes.flatMap(hero=>pictureOf(state,game,'portrait',hero)??[])
  return <div className="paint-offer" role="status" data-testid="paint-card" ref={card}>
    {busy?faces.length>0&&<div className="paint-faces">{faces.slice(0,10).map(id=><img key={id} src={artUrl(id)} alt="" draggable={false}/>)}</div>:
      <img className="paint-example" src={example} alt="" draggable={false}/>}
    <strong>{running?'Painting your heroes':problem?'The painter stopped':ready?'Your heroes are painted':'Paint your heroes'}</strong>
    {running?<>
      <progress max={state.heroes} value={state.ready} aria-label="Heroes that are ready"/>
      <p>{state.phase==='texts'?'Writing titles and stories…':state.ready+' of '+state.heroes+(state.heroes===1?' hero ready.':' heroes ready.')} Keep this page open.</p>
    </>:<p>{problem||(ready?painted.length+' of '+heroes.length+(heroes.length===1?' hero painted.':' heroes painted.')+' See them in the game before you save.':
      'A big picture, four ability icons, a title and a short story for every hero, all in one style.')}</p>}
    <div>
      {changed&&!running&&<button type="button" className={ready?'primary':'outline'} onClick={()=>preview(withPaintings(state,game))}>Preview changes<ArrowRight aria-hidden="true"/></button>}
      <button type="button" className={running||ready?'outline':'primary'} onClick={open}>{!busy&&<Paintbrush aria-hidden="true"/>}{busy?'Show the heroes':'Paint heroes'}</button>
      {problem?<button type="button" className="outline" onClick={painter.calm}>Close</button>:
        !busy&&<button type="button" className="outline" onClick={()=>{setClosed(true);try{localStorage.setItem(key(game.id),'1')}catch{/* Asks again next time. */}}}>Not now</button>}
    </div>
  </div>
}
