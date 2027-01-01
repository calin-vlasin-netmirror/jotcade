import {useEffect,useState,useSyncExternalStore} from 'react'
import type {PaintedGame,PaintState,Painter} from './run'

const nothing=()=>()=>{}
/** The painter of an open lane battle. Its code loads only for such a game. */
export function usePainter(game:PaintedGame|undefined,offered:boolean){
  const [painter,setPainter]=useState<Painter>(),id=game?.id
  useEffect(()=>{
    let live=true
    if(game&&offered)void import('./run').then(run=>{
      if(!live)return
      const painter=run.painterFor(game)
      setPainter(painter)
      // What was on its way when the page closed arrives without anybody opening the window.
      if(painter.expects())return painter.load()
    }).catch(()=>{/* No painter this time. The window says so when its pictures cannot be loaded. */})
    else setPainter(undefined)
    return ()=>{live=false}
  // A new version of the same game keeps its painter.
  },[id,offered])
  useEffect(()=>{if(game)painter?.meet(game)},[painter,game])
  const painting=useSyncExternalStore<PaintState|undefined>(painter?.subscribe??nothing,()=>painter?.get())
  return {painter:painter?.id===id?painter:undefined,painting}
}
