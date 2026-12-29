import { createRoot } from 'react-dom/client'
import { Component, lazy, Suspense, type ReactNode } from 'react'
import '@fontsource-variable/outfit'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/space-grotesk'
import './style.css'
import { Home } from './Home'
import { builtins } from './catalog'
import { Brand } from './ui'
import { hosted } from './projects'
import { AppVersion } from './AppVersion'

import {language} from './i18n/language'
import {tr} from './i18n/translate'
import {installController} from './playController'
import {commerceOpen,frostveilDemo,hostedProduction} from './deploymentTarget'

const path = window.location.pathname.replace(/\/+$/, '') || '/'
const winter=!hostedProduction&&(path===frostveilDemo||path==='/frostveil')
if(!winter&&(path==='/try'||/^\/(play|embed|studio|kits|c)\//.test(path)||path==='/explore'&&location.search==='?family=1'))installController()
const Player = lazy(()=>import('./Player').then(m=>({default:m.Player})))
const TryStudio = lazy(()=>import('./TryStudio'))
const Workspace = lazy(()=>import('./Hosted').then(m=>({default:m.Workspace})))
const GuestGame = lazy(()=>import('./Hosted').then(m=>({default:m.GuestGame})))
const EmbeddedGame = lazy(()=>import('./EmbeddedGame').then(m=>({default:m.EmbeddedGame})))
const AdminAccess = lazy(()=>import('./AdminAccess'))
const Dashboard = lazy(()=>import('./Dashboard'))
const AuthAction = lazy(()=>import('./AuthAction'))
const personal=hosted && ['/dashboard','/library','/profile'].includes(path)
const accountAction=hosted && ['/verify-email','/reset-password'].includes(path)
const errorCode=new URLSearchParams(location.search).get('auth')
const googleError=errorCode==='conflict'?'This email is already registered or does not match. Log in with your original method and connect Google in My profile.':
  errorCode==='invite'?'Creating games is by invitation for now. Open Studio, choose Sign up and enter your invitation code first.':
  errorCode==='age'?'To make an account with Google, choose Sign up and enter your date of birth first.':
  errorCode==='young'?'You are below the minimum age for an account. You can still play the public games without one.':
  errorCode==='denied'?'Google sign-in was cancelled or access was denied.':
  errorCode==='error'?'Google sign-in could not be verified. Please try again.':''
if(hosted && path==='/admin') document.title='Super Admin • Jotcade'
const game = builtins.find(item => '/play/' + item.slug === path)
const explore = path === '/explore'
const Frostveil = lazy(() => import('./arena/ui/FrostveilDemo'))
if (hosted && path==='/try')document.title='Playground • Jotcade'
if (winter) document.title = 'Frostveil • Jotcade'
function leaveFrostveil(){
  const previous=document.referrer&&new URL(document.referrer)
  if(previous&&previous.origin===location.origin&&['/','/explore'].includes(previous.pathname)){
    location.assign(previous.pathname+previous.search)
  }else location.assign(path===frostveilDemo?'/explore':'/')
}
const FamilyArcade=lazy(()=>import('./FamilyArcade'))
const KitsPage=lazy(()=>import('./kits/KitsPage'))
const ContestPage=lazy(()=>import('./campaigns/ContestPage'))
const ContestsHome=lazy(()=>import('./campaigns/ContestsHome'))
const Organiser=lazy(()=>import('./campaigns/Organiser'))
const contest=hosted?path.match(/^(\/embed)?\/c\/([a-z0-9-]{1,64})$/):null
const contests=hosted?path.match(/^\/campaigns(?:\/(mine|new|[a-f0-9-]{36}))?$/):null
if(contests)document.title='Contests • Jotcade'
const market=commerceOpen?path.match(/^\/market(?:\/([a-f0-9-]{36})|\/by\/([a-z0-9_]{1,40}))?$/):null
if(market)document.title='Market • Jotcade'
const MarketPage=lazy(()=>import('./market/MarketPage'))
const LegalPage=lazy(()=>import('./legal/LegalPage'))
const legalPage=hosted&&(path==='/terms'||path==='/privacy')?path.slice(1) as 'terms'|'privacy':null
const kitPage=path.match(/^\/kits(?:\/([a-z]{1,20}))?$/)
if(kitPage)document.title='Game formats • Jotcade'
const studioId = path.match(/^\/studio\/([a-f0-9-]{36})$/)?.[1]
const newStudio = path === '/studio' || path === '/studio/new'
if (hosted && (studioId || newStudio || path === '/my-games')) document.title = (studioId || newStudio ? 'Studio' : 'My Games') + ' • Jotcade'
if (game || explore) document.title = (game?.title ?? 'Explore') + ' • Jotcade'
if (hosted) window.addEventListener('pageshow', e => { if (e.persisted) location.reload() })

// A cached tab can reference an asset from before a deployment. Do not
// blindly reload the page or submit another build on behalf of the creator.
class PageRecovery extends Component<{children:ReactNode},{failed:boolean}>{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  render(){
    if(!this.state.failed)return this.props.children
    return <main className="missing recovery-screen" role="alert">
      <Brand/>
      <h1>We couldn’t open this view</h1>
      <p>Check your connection and reload for the latest version.
        {newStudio||studioId?' If you started a build, check My Games before trying again.':''}</p>
      <button className="primary" onClick={()=>location.reload()}>Reload page</button>
      <a href={hosted&&(newStudio||studioId)?'/my-games':'/'}>{hosted&&(newStudio||studioId)?'My Games':'Back home'}</a>
    </main>
  }
}

const view=()=>winter?
  <Suspense fallback={<main className="missing">Loading Frostveil…</main>}><Frostveil exit={leaveFrostveil}/></Suspense>:
  contest?<ContestPage slug={contest[2]} embedded={!!contest[1]}/>:
  hosted&&/^\/embed\/[a-z0-9-]{1,64}$/.test(path)?<EmbeddedGame slug={path.slice(7)}/>:<>
  {personal||accountAction?<Suspense fallback={<main className="missing">Loading account…</main>}>
    {personal?<Dashboard signInError={googleError}/>:<AuthAction/>}
  </Suspense> :
  hosted && path==='/admin' ? <Suspense fallback={<main className="missing">Checking access…</main>}><AdminAccess/></Suspense> :
  explore&&location.search==='?family=1'?<Suspense fallback={<p>Loading arcade…</p>}><FamilyArcade/></Suspense>:
  kitPage?<KitsPage kit={kitPage[1]}/>:
  legalPage?<LegalPage page={legalPage}/>:
  market?<MarketPage id={market[1]} seller={market[2]}/>:
  contests?contests[1]?<Organiser view={contests[1]}/>:<ContestsHome/>:
  game ? <Player game={game} /> :
    hosted && path==='/try' ? <TryStudio authError={googleError}/> :
    hosted && path.startsWith('/play/') ? <GuestGame path={path}/> :
    hosted && (studioId || newStudio || path === '/my-games') ? <Workspace id={studioId} create={newStudio}/> :
    path === '/' || explore ? <Home explore={explore} /> :
    <main className="missing"><Brand /><h1>Page not found</h1><a className="primary" href="/">Back home</a></main>
  }
  <AppVersion />
</>
// A contest page speaks the language its organiser chose.
const translated=language!=='en'&&!contest
const start=()=>{
  if(translated){document.documentElement.lang=language;document.title=tr(document.title)}
  createRoot(document.getElementById('root')!).render(
    <PageRecovery><Suspense fallback={<main className="missing" role="status"><Brand/>Loading…</main>}>
      {view()}
    </Suspense></PageRecovery>
  )
}
if(translated)void import('./i18n/words').then(m=>m.load(path)).catch(()=>{}).then(start)
else start()
