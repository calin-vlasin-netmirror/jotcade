import {useEffect,useState} from 'react'
import {Check,Share2} from 'lucide-react'
import {countDay,dailyCopy,publicLink,shareText,type Outcome} from './daily'
import type {Locale} from './rewards'
import {dayNumber} from './typing'

/** The result line, the days in a row and one button that shares both. */
export function ShareResult({title,name,outcome,locale}:{title:string;name:string;outcome:Outcome;locale:Locale}){
  const text=dailyCopy[locale]
  const [row]=useState(()=>outcome.daily===undefined?undefined:countDay(name,dayNumber(),outcome.daily))
  const [state,set]=useState<'ready'|'copied'|'manual'>('ready')
  const message=shareText(title,outcome.share??'',publicLink(location))
  useEffect(()=>{
    if(state!=='copied')return
    const timer=setTimeout(()=>set('ready'),2500)
    return ()=>clearTimeout(timer)
  },[state])
  async function share(){
    if(typeof navigator.share==='function'&&matchMedia('(pointer:coarse)').matches)try{await navigator.share({text:message});return}
    catch(error){if((error as Error).name==='AbortError')return}
    try{await navigator.clipboard.writeText(message);set('copied')}catch{set('manual')}
  }
  return <div className="free-share" lang={locale}>
    {row&&<p>{row.streak>0&&<><b>{text.row(row.streak)}{row.best>row.streak?' · '+text.best(row.best):''}</b> · </>}{text.next}</p>}
    {outcome.share&&(state==='manual'?<label><span>{text.select}</span><textarea readOnly rows={3} value={message} onFocus={e=>e.currentTarget.select()}/></label>:
      <pre aria-hidden>{outcome.share}</pre>)}
    {outcome.share&&<button className="outline" onClick={()=>void share()}>{state==='copied'?<Check/>:<Share2/>}<span role="status">{state==='copied'?text.copied:text.share}</span></button>}
  </div>
}
