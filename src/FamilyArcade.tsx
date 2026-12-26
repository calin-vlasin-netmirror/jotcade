import {useRef,useState} from 'react'
import {galleryGames} from './catalog'
import {templateDraft} from './artKits'
import {Player} from './Player'
import {Gamepad2} from 'lucide-react'
// A curated guest view. No public game fetch, accounts, social, chat or commerce.
const collection=galleryGames.filter(g=>['rooftop-rush','petal-post'].includes(g.slug))
export default function FamilyArcade(){
  const [slug,choose]=useState('')
  const ref=useRef<HTMLElement>(null)
  const game=collection.find(g=>g.slug===slug)
  return <main ref={ref} className="dc-embed" tabIndex={-1}>
    {game?<><div className="dc-nav"><button onClick={()=>choose('')}>← All family games</button><strong>{game.title}</strong></div>
      <Player game={{...game,kit:templateDraft(game.slug)?.kit,preview:true,release:undefined}} embedded={ref}/>
    </>:<section><Gamepad2 size={40}/><h1>Family arcade</h1>
      <p>A selection of Jotcade originals with no accounts, purchases or chat. Leaving a game resets your run.</p>
      {collection.map(g=><button className="outline" key={g.slug} onClick={()=>{ref.current?.focus();choose(g.slug);scrollTo(0,0)}}>
        <img src={'/brand/'+g.slug+'-hd.webp'} width="96" alt=""/>{g.title}</button>)}
      <p>For adults · This view is a playlist. It does not lock the browser or restrict access to other pages.</p>
      <a href="/explore">Exit to Explore</a>
    </section>}
  </main>
}
