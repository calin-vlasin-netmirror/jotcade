import {Languages} from 'lucide-react'
import {chooseLanguage,language} from './language'

/** Offers the other language, written in that language. */
export function LanguageChoice(){
  const next=language==='ro'?'en':'ro'
  return <button type="button" className="language-choice" lang={next} translate="no" onClick={()=>chooseLanguage(next)}>
    <Languages aria-hidden="true"/>{next==='ro'?'Română':'English'}</button>
}
