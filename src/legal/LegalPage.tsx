import {useEffect,useState} from 'react'
import {CircleAlert} from 'lucide-react'
import {Shell} from '../site/Shell'
import {missingDetails,updated} from './company'
import {legal,type Language,type Page} from './texts'
import {language as chosen} from '../i18n/language'
import './legal.css'

const words={
  en:{updated:'Last changed',draft:'Draft. Company details and a legal review are still missing, so this page is not in force yet.',other:'Citește în română',choose:'Also read'},
  ro:{updated:'Ultima modificare',draft:'Ciornă. Lipsesc datele firmei și verificarea juridică, așa că pagina nu este încă în vigoare.',other:'Read in English',choose:'Citește și'},
}
export default function LegalPage({page}:{page:Page}){
  const [language,setLanguage]=useState<Language>(()=>{
    const asked=new URLSearchParams(location.search).get('lang')
    return asked==='ro'||asked==='en'?asked:chosen
  })
  const t=words[language],text=legal(page,language),other=page==='terms'?'privacy':'terms'
  useEffect(()=>{document.title=text.title+' • Jotcade'},[text.title])
  const change=()=>{
    const next=language==='ro'?'en':'ro'
    history.replaceState(null,'',location.pathname+'?lang='+next)
    setLanguage(next)
  }
  return <Shell><article className="legal" lang={language}>
    <header className="site-hero"><h1 dir="auto">{text.title}</h1><p>{text.intro}</p>
      <div className="site-actions"><small>{t.updated}: {new Date(updated+'T12:00:00').toLocaleDateString(language==='ro'?'ro-RO':'en-GB',{day:'numeric',month:'long',year:'numeric'})}</small>
        <button type="button" className="outline" lang={language==='ro'?'en':'ro'} onClick={change}>{t.other}</button></div></header>
    {missingDetails().length>0&&<p className="legal-draft" role="note"><CircleAlert aria-hidden/>{t.draft}</p>}
    {text.sections.map(section=><section key={section.title}><h2>{section.title}</h2>
      {section.text.map(line=><p key={line}>{line}</p>)}
      {section.list&&<ul>{section.list.map(line=><li key={line}>{line}</li>)}</ul>}
    </section>)}
    <p className="site-note">{t.choose}: <a href={'/'+other+'?lang='+language}>{legal(other,language).title}</a></p>
  </article></Shell>
}
