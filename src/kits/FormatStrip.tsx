import {ArrowRight,LayoutGrid} from 'lucide-react'
import {formatNames} from './names'
import './strip.css'

/** Home page entry to the ready formats. Keeps the game code out of the first load. */
export function FormatStrip(){
  return <section className="format-strip" aria-labelledby="format-strip">
    <div className="gallery-heading"><h2 id="format-strip"><LayoutGrid aria-hidden/>Start from a format</h2>
      <a href="/kits">All formats <ArrowRight aria-hidden/></a></div>
    <nav aria-label="Game formats">{formatNames.map(([id,name])=><a key={id} href={'/kits/'+id}>
      <img src={'/art/kit-'+id+'.webp'} alt="" width="320" height="180" loading="lazy"/><span>{name}</span></a>)}</nav>
  </section>
}
