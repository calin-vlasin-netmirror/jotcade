import { hostedProduction } from './deploymentTarget'
import { lazy, Suspense, useEffect, useState } from 'react'
import { LoaderCircle, RotateCw } from 'lucide-react'
import { Brand } from './ui'
import { Account } from './Account'
import { api, type Project } from './projects'
import type { Game } from './catalog'
import {remixLink} from './remixLink'
import {creativeWorld} from './creative/world'

const Studio = lazy(() => import('./Studio').then(m => ({default:m.Studio})))
const NewStudio = lazy(() => import('./ChatStudio').then(m => ({default:m.NewStudio})))
const Library = lazy(() => import('./MyGames').then(m => ({default:m.MyGames})))
const Exchange = lazy(() => import('./Exchange').then(m => ({default:m.Exchange})))
const loadPlayer = () => import('./Player')
const Player = lazy(() => loadPlayer().then(m => ({default:m.Player})))
function Loading() {
  return <main className="missing workspace-state" role="status"><Brand/><span><LoaderCircle aria-hidden="true"/>Loading…</span></main>
}

function TryAgain() {
  return <button className="outline" onClick={() => location.reload()}><RotateCw aria-hidden="true"/>Try again</button>
}

export function GuestGame({ path }: {path:string}) {
  const [game,setGame] = useState<Game>()
  const [message,setMessage] = useState('')
  const edition=hostedProduction?null:new URLSearchParams(location.search).get('edition')
  useEffect(() => {
    const request=edition?api<{game:Game}>('/api/player/store',{action:'premium',id:edition}):api<{game:Game}>('/api'+path)
    // Start the player alongside the release lookup only on a play route.
    // A failed chunk will be handled by PageRecovery when Player renders.
    void loadPlayer().catch(() => {})
    request.then(({game})=>{
      if(edition&&'/play/'+game.slug!==path)throw Error('This edition belongs to another release.')
      document.title = game.title + ' • Jotcade'
      setGame(game)
    }).catch((e:Error) => setMessage(e.message))
  },[path,edition])
  if(edition&&game)return <Suspense fallback={<Loading/>}><Player game={game} onExit={()=>location.assign(path)}/></Suspense>
  if(edition&&message)return <main className="missing workspace-state"><Brand/><h1>Premium edition</h1>
    <p role="alert">{message}</p><a className="primary" href={path}>Back to free game</a></main>
  if (game) return <Suspense fallback={<Loading/>}>
    <Player game={game} />
    {!hostedProduction&&game.shopEnabled&&<Suspense fallback={null}><Exchange slug={game.slug}/></Suspense>}
  </Suspense>
  return message ? <main className="missing workspace-state"><Brand/><h1>This game is unavailable</h1>
    <p role="alert">{message.startsWith('Connection') ? message : 'The link may have changed or the creator may have taken the game offline.'}</p>
    <div><a className="primary" href="/explore">Explore games</a>{message.startsWith('Connection') && <TryAgain/>}</div>
  </main> : <Loading/>
}

function RemixStart({slug,release}:{slug:string;release:number}){
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  async function start(){
    wait(true)
    try{
      const {id}=await api<{id:string}>('/api/games/remix',{slug,release})
      location.replace('/studio/'+id)
    }catch(e){wait(false);fail((e as Error).message)}
  }
  return <main className="missing workspace-state"><Brand/><h1>Remix this game?</h1>
    <p>Save a private copy of release {release} with a link to its creator. Attached artwork stays with the original.</p>
    {error&&<p role="alert">{error}</p>}
    <div><button className="primary" disabled={busy} onClick={start}>Create private remix</button>
    <a className="outline" href={'/play/'+slug}>View original</a></div>
  </main>
}
// Options chosen on a format page become a private project after login.
function KitStart(){
  const [error,fail]=useState('')
  useEffect(()=>{
    void (async()=>{
      const {takeKit,keepKit}=await import('./kits/handoff')
      const spec=takeKit()
      // A reload must not create a second copy.
      if(!spec){location.replace('/my-games');return}
      try{
        const {buildKit,kitOf}=await import('./kits')
        const creative=buildKit(spec)
        const {game}=await api<{game:Project}>('/api/games',{draft:{title:creative.title,
          description:kitOf(spec.kit).pitch,prompt:'',config:creativeWorld(creative)}})
        location.replace('/studio/'+game.id)
      }catch(e){keepKit(spec);fail((e as Error).message)}
    })()
  },[])
  return error?<main className="missing workspace-state"><Brand/><h1>Your game was not saved</h1><p role="alert">{error}</p>
    <div><TryAgain/><a className="outline" href="/kits">Back to formats</a></div></main>:<Loading/>
}
export function Workspace({ id, create }: {id?:string; create?:boolean}) {
  const [owner,setOwner] = useState<string|null>()
  const [error,setError] = useState('')
  const [game,setGame] = useState<Project>()
  useEffect(() => {
    api<{username:string|null}>('/api/session').then(s=>setOwner(s.username)).catch(e=>setError(e.message))
  },[])
  useEffect(() => {
    if (!owner || !id) return
    api<{game:Project}>('/api/games/'+id).then(r=>setGame(r.game)).catch(e=>setError(e.message))
  },[owner,id])
  if (error) return <main className="missing workspace-state"><Brand/><h1>Couldn’t open Studio</h1>
    <p role="alert">{error}</p><div><TryAgain/><a className="primary" href="/">Back home</a></div></main>
  if (owner === null) return <main className="missing"><Brand/><Account initial="Log in"
    done={setOwner} close={() => location.assign('/')} /></main>
  if (!owner || (id && !game)) return <Loading/>
  const remix=create&&remixLink(location.pathname+location.search)
  if(remix)return <RemixStart slug={remix[1]} release={Number(remix[2])}/>
  if(create&&new URLSearchParams(location.search).get('kit')==='1')return <KitStart/>
  return <Suspense fallback={<Loading/>}>
    {create ? <NewStudio owner={owner}/> : game ? <Studio username={owner} initial={game}/> : <Library username={owner}/>}
  </Suspense>
}
