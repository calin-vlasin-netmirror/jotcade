import {useState} from 'react'
import {Download} from 'lucide-react'
import type {Artwork} from '../../artwork'
import {ArenaPicture} from '../ArenaCover'
import {savePoster,type Shot} from '../posters'
import type {ArenaSpec} from '../types'

/** The two pictures of an arena, drawn from the settings on screen, and a large copy of each to keep. */
export function Pictures({spec,title,artwork}:{spec:ArenaSpec;title:string;artwork?:Artwork}){
  const [busy,wait]=useState<Shot>()
  const [failed,report]=useState(false)
  async function save(shot:Shot){
    wait(shot);report(false)
    const picture=await savePoster(spec,shot,title,artwork).catch(()=>undefined)
    wait(undefined)
    if(!picture)return report(true)
    const url=URL.createObjectURL(picture),link=document.createElement('a')
    link.href=url
    link.download=(title.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'')||'arena')+(shot==='heroes'?'-cover':'-map')+'.jpg'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(url),4000)
  }
  return <><div className="rd-pictures">
    {(['heroes','map'] as const).map(shot=><figure key={shot}>
      <ArenaPicture spec={spec} shot={shot} artwork={artwork}/>
      <figcaption><b>{shot==='heroes'?'Cover':'Map'}</b>
        <button data-testid={'save-'+shot} disabled={!!busy} onClick={()=>save(shot)}><Download size={15}/>{busy===shot?'Drawing…':'Save picture'}</button></figcaption>
    </figure>)}
  </div>
  {failed&&<p role="alert">This browser could not draw the picture. Try a current desktop browser with hardware acceleration.</p>}</>
}
