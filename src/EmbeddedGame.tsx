import {useEffect,useRef,useState} from 'react'
import {Player} from './Player'
import {builtins, type Game,worldGame} from './catalog'
import {templateDraft} from './artKits'

// A frame gets the guest play projection only, never the account, shop or editor.
export function EmbeddedGame({slug}:{slug:string}){
  const [game,set]=useState<Game|null|undefined>(builtins.find(g=>g.slug===slug))
  const [play,start]=useState(false)
  const ref=useRef<HTMLElement>(null)
  useEffect(()=>{
    if(game!==undefined)return
    fetch('/api/play/'+slug,{credentials:'omit',redirect:'error'}).then(async r=>{
      if(!r.ok)throw Error()
      const data=await r.json() as {game:Game}
      set(data.game)
    }).catch(()=>set(null))
  },[slug,game])
  if(!game)return <main className="missing">{game===null?'Game unavailable':'Loading game…'}</main>
  return <main className="dc-embed" ref={ref} tabIndex={-1}>
    {!play?<section>
      {!game.creator&&<img src={'/brand/'+slug+'-hd.webp'} alt=""/>}
      <h1 dir="auto">{game.title}</h1><p dir="auto">{game.description}</p>
      {!(worldGame(game.config)&&game.config.arena)&&<button className="primary" onClick={()=>{ref.current?.focus();start(true)}}>Play here</button>}
    </section>:<Player game={{...game,kit:game.creator?game.kit:templateDraft(game.slug)?.kit,preview:true,support:undefined,shopEnabled:false,release:undefined}} embedded={ref}/>}
    <a href={'/play/'+slug} target="_blank" rel="noopener noreferrer">Open on Jotcade ↗</a>
  </main>
}
