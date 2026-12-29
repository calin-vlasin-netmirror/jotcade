import {lazy,Suspense,type ReactNode} from 'react'
import {ArrowRight} from 'lucide-react'
import {commerceOpen,hosted} from '../deploymentTarget'
import {Brand} from '../ui'
import {LegalLinks} from '../legal/Links'
import {LanguageChoice} from '../i18n/LanguageChoice'
import '../home.css'
import './site.css'

const ExploreAccount=lazy(()=>import('../PlayerAccount').then(m=>({default:m.ExploreAccount})))
export type Section='kits'|'market'|'campaigns'
// Selling and contests run on the test deployment only.
const links:[string,string,Section|undefined,boolean][]=[
  ['/','Create',undefined,true],
  ['/kits','Formats','kits',true],
  ['/market','Market','market',commerceOpen],
  ['/campaigns','Contests','campaigns',hosted],
  ['/explore','Explore',undefined,true],
]
export function SiteLinks({current}:{current?:Section}){
  return <>{links.filter(l=>l[3]).map(([href,name,key])=>
    <a key={href} href={href} aria-current={key&&key===current?'page':undefined}>{name}</a>)}</>
}
/** Frame shared by the public product pages. Works without an account. */
export function Shell({current,children}:{current?:Section;children:ReactNode}){
  return <div className="page site">
    <a className="catalog-skip" href="#main-content">Skip to content</a>
    <header className="top site-top">
      <Brand/>
      <nav aria-label="Main"><SiteLinks current={current}/></nav>
      {hosted&&<Suspense fallback={<span className="account-badge" aria-busy="true">Account</span>}><ExploreAccount/></Suspense>}
    </header>
    <main id="main-content" tabIndex={-1}>{children}</main>
    <footer className="home-footer">
      <Brand/>
      <div><a href="/">Create a game <ArrowRight aria-hidden/></a><a href="/explore">Explore games</a><LegalLinks/><LanguageChoice/></div>
    </footer>
  </div>
}
