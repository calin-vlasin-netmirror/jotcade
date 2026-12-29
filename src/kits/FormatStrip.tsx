import {ArrowRight,Heart,LayoutGrid,Store,Trophy} from 'lucide-react'
import {commerceOpen,hosted} from '../deploymentTarget'
import {formatNames} from './names'
import './strip.css'

/** Home page entry to the ready formats. Keeps the game code out of the first load. */
export function FormatStrip({child}:{child:()=>void}){
  return <section className="format-strip" aria-labelledby="format-strip">
    <div className="gallery-heading"><h2 id="format-strip"><LayoutGrid aria-hidden/>Start from a format</h2>
      <a href="/kits">All formats <ArrowRight aria-hidden/></a></div>
    <nav aria-label="Game formats">{formatNames.map(([id,name])=><a key={id} href={'/kits/'+id}>
      <img src={'/art/kit-'+id+'.webp'} alt="" width="320" height="180" loading="lazy"/><span>{name}</span></a>)}</nav>
    {hosted&&<div className="format-more">
      <a href="/campaigns"><Trophy aria-hidden/><span><b>Run a contest with your brand</b>A game, a prize and a leaderboard on one link. Players need no account.</span><ArrowRight aria-hidden/></a>
      <button type="button" onClick={child}><Heart aria-hidden/><span><b>Make a game for your child</b>Start with what they love. They play from your link, without an account.</span><ArrowRight aria-hidden/></button>
      {commerceOpen&&<a href="/market"><Store aria-hidden/><span><b>Buy and sell on the market</b>Editable games, packs and contest licences from other creators.</span><ArrowRight aria-hidden/></a>}
    </div>}
  </section>
}
