import { hostedProduction } from './deploymentTarget'
import {useEffect,useId,useState,useRef} from 'react'
import {ArrowUpRight, Check, Code2, Copy, Flame, GitFork, Sparkles, Trophy, UserPlus, Users} from 'lucide-react'
import {api,hosted,type ManagedProject} from './projects'
import type {Game} from './catalog'
import {Modal} from './ui'
import {views,type BrowseView} from './discoveryBrowse'
import './discovery.css'
import {Sponsorship} from './Sponsorship'

type Entry={slug:string;owner:string;published:number;release:number;remix:boolean;jam:boolean;origin?:{owner:string;slug:string;version:number}}
type Feed={viewer:string|null;saved:string[];following:string[];authors:Record<string,number>;weekly:Record<string,number>;ranked:Record<string,number>;releases:Entry[];today:string}
type Board={viewer:string|null;owner:string;joined:boolean;number:number;scores:{username:string;score:number}[]}
const endpoint='/api/player/discover'
const message=(e:unknown)=>e instanceof Error?e.message:'Unable to update. Try again.'
const daily=(slug:string)=>'/play/'+slug+'?challenge=daily'
const creatorPath=(name:string)=>'/explore?creator='+encodeURIComponent(name)
export function useDiscovery(on:boolean,profile=''){
  const [feed,set]=useState<Feed>()
  const [error,fail]=useState('')
  const [pending,wait]=useState(false)
  async function reload(){
    const data=await api<Feed>(endpoint,{action:'feed',...(profile?{creator:profile}:{})})
    set(data)
  }
  async function retry(){
    wait(true);fail('')
    try{await reload()}catch(e){fail(message(e))}finally{wait(false)}
  }
  useEffect(()=>{if(hosted&&on)void retry()},[on,profile])
  async function follow(owner:string){
    wait(true);fail('')
    try{
      await api(endpoint,{action:'follow',owner,slug:feed?.releases.find(g=>g.owner===owner)?.slug,enabled:!feed?.following.includes(owner)})
      await reload()
    }catch(e){fail(message(e))}finally{wait(false)}
  }
  return {feed,follow,error,pending,retry}
}
type Hub=ReturnType<typeof useDiscovery>
export function DiscoverHeader({hub,profile,view,choose}:{hub:Hub;profile:string;view:BrowseView;choose:(v:BrowseView)=>void}){
  const {feed,follow,error,pending}=hub
  const following=feed?.following.includes(profile)
  const followers=feed&&Object.hasOwn(feed.authors,profile)?feed.authors[profile]:0
  const total=feed?.releases.filter(g=>g.owner===profile).length??0
  const [seen,mark]=useState(0)
  const noticeKey='jotcade.updates.'+feed?.viewer
  useEffect(()=>{try{mark(Number(localStorage.getItem(noticeKey))||0)}catch{}},[noticeKey])
  const updates=feed?.releases.filter(g=>feed.following.includes(g.owner)&&g.published>seen)??[]
  return <>
    {error&&<div className="dc-error" role="alert"><p>{error}</p>
      <button className="outline" disabled={pending} onClick={hub.retry}>Reload activity</button></div>}
    {profile?<section className="dc-feature">
      <div><small>Creator collection</small><h2>@{profile}</h2>
        {feed&&<p>{followers} {followers===1?'follower':'followers'} · {total} public {total===1?'game':'games'}</p>}</div>
      {feed&&Object.hasOwn(feed.authors,profile)&&profile!==feed.viewer&&(feed.viewer?
        <button className="primary" disabled={pending} onClick={()=>follow(profile)}>{following?<Check/>:<UserPlus/>}{following?'Unfollow':'Follow creator'}</button>:
        <a className="outline" href="/dashboard">Log in to follow</a>)}
      <a href="/explore" className="outline">All games</a>
    </section>:<>
    {!!updates.length&&<details className="feed-updates"><summary>{updates.length} new {updates.length===1?'release':'releases'} from creators you follow</summary>
      {updates.map(g=><a href={'/play/'+g.slug} key={g.slug}>@{g.owner} · {g.slug} · v{g.release}</a>)}
      <button className="outline" onClick={()=>{const at=Math.max(...updates.map(g=>g.published));mark(at);try{localStorage.setItem(noticeKey,String(at))}catch{}}}>Mark as read</button>
    </details>}
    <div className="dc-nav" role="group" aria-label="Discover games">
      {(Object.keys(views) as BrowseView[]).map((name,i)=>{
        const Icon=[Sparkles,Sparkles,Flame,ArrowUpRight,Users,Trophy][i]
        return <button key={name} aria-pressed={view===name} onClick={()=>choose(name)}><Icon/>{name}</button>})}
    </div>
    {view!=='All games'&&<p className="dc-hint">{view==='Following'?(feed?.viewer?'Latest games from the creators you follow.':'Log in to follow creators.') :
      view==='For you'?'Your favorites and followed creators first, then games people finished this week.':
      view==='Weekly jam'?'Creators enter from My Games. Ranked by verified rounds on the current release this week. Resets Monday UTC.':
      view==='Trending'?'Ranked by completed rounds verified in the last seven UTC days.':'The latest releases from the community.'}</p>}
    </>}
  </>
}
export function DailyChallenge({game,cover}:{game:Game;cover:string}){
  return <aside className="dc-daily">
    <img src={cover} alt="" width="576" height="323" decoding="async"/>
    <div>
      <small><Trophy aria-hidden/>Daily challenge</small>
      <h2 dir="auto">{game.title}</h2>
      <p>Top the board by midnight UTC.</p>
    </div>
    <a className="primary" href={daily(game.slug)}>Join challenge <ArrowUpRight aria-hidden/></a>
  </aside>
}
export function discoverGames(list:Game[],feed:Feed|undefined,profile:string,view:string){
  const entries=new Map(feed?.releases.map(g=>[g.slug,g]))
  const following=(g:Game)=>!!(g.creator&&feed?.following.includes(g.creator))
  const affinity=(g:Game)=>Number(following(g))+2*Number(!!feed?.saved?.includes(g.slug))
  const score=(g:Game)=>feed?.ranked[g.slug]??0
  const recent=(g:Game)=>entries.get(g.slug)?.published??0
  if(profile)return list.filter(g=>g.creator===profile)
  if(view==='Following')return list.filter(following).sort((a,b)=>recent(b)-recent(a))
  if(view==='Weekly jam')return list.filter(g=>entries.get(g.slug)?.jam).sort((a,b)=>(feed?.weekly[b.slug]??0)-(feed?.weekly[a.slug]??0))
  if(view==='New releases')return list.filter(g=>g.creator).sort((a,b)=>recent(b)-recent(a))
  if(view==='Trending'||view==='For you')return [...list].sort((a,b)=>(view==='For you'?affinity(b)-affinity(a):0)||score(b)-score(a)||recent(b)-recent(a))
  return list
}
export function DiscoverLinks({game,hub,view}:{game:Game;hub:Hub;view:string}){
  const {feed}=hub
  const row=feed?.releases.find(g=>g.slug===game.slug)
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  async function remix(){
    wait(true);fail('')
    try{
      const {id}=await api<{id:string}>('/api/games/remix',{slug:game.slug,release:row?.release})
      location.assign('/studio/'+id)
    }catch(e){
      if((e as {status?:number}).status===401&&row)location.assign('/studio?remix='+game.slug+'&release='+row.release)
      else{wait(false);fail(message(e))}
    }
  }
  return <div className="dc-links">
    {game.creator?<a href={creatorPath(game.creator)} title={'@'+game.creator}><span>@{game.creator}</span><ArrowUpRight/></a>:
     <a href={'/studio?template='+game.slug} aria-label={'Make your own version of '+game.title} title={'Make your own version of '+game.title}>
       <GitFork aria-hidden/><span>Make your own<span className="version-label"> version</span></span></a>}
    {row?.remix&&feed?.viewer!==row.owner&&<button disabled={busy} onClick={remix} aria-describedby={'title-'+game.slug}><GitFork/>Remix</button>}
    {row?.origin&&<a href={'/play/'+row.origin.slug}>Remixed from @{row.origin.owner} · v{row.origin.version}</a>}
    {feed&&['Trending','Weekly jam'].includes(view)&&<small>{(view==='Weekly jam'?feed.weekly:feed.ranked)[game.slug]??0} verified rounds</small>}
    {error&&<span role="alert">{error} <a href="/my-games">My Games</a></span>}
  </div>
}
export function DiscoverySettings({game}:{game:ManagedProject}){
  const [open,show]=useState(false)
  const [settings,set]=useState<{remix:boolean;jam:boolean}>()
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const live=game.live!
  const slug=live.path.slice(6)
  async function start(){
    show(true);fail('');set(undefined)
    try{
      set(await api<{remix:boolean;jam:boolean}>('/api/games/discover',{action:'readSettings',slug,release:live.number}))
    }catch(e){fail(message(e))}
  }
  async function save(){
    wait(true)
    try{
      await api('/api/games/discover',{action:'settings',slug,release:live.number,...settings})
      show(false)
    }catch(e){fail(message(e))}finally{wait(false)}
  }
  return <><button className="dc-settings" onClick={start}><GitFork/>Remix & weekly jam</button>
    {open&&<Modal title="Discovery settings" busy={busy} close={()=>show(false)}>
      <p>{game.title} · Release {live.number}</p>
      {settings&&<>
        <label className="dc-check"><input type="checkbox" checked={settings.remix} onChange={e=>set({...settings,remix:e.target.checked})}/>Allow remix with credit</label>
        <p>Allow others to copy, edit and publish this version's gameplay. Only share work you can license. Private prompts, chats and attached art stay with you. Turning this off stops new copies.</p>
        <label className="dc-check"><input type="checkbox" checked={settings.jam} onChange={e=>set({...settings,jam:e.target.checked})}/>Enter this week's game jam</label>
        <p>Compete for verified rounds until Monday UTC. A new release requires a new opt-in.</p>
        {!hostedProduction && <Sponsorship slug={slug} release={live.number}/>}
        <button className="primary" disabled={busy} onClick={save}>Save settings</button>
      </>}{error&&<p role="alert">{error}</p>}
    </Modal>}
  </>
}

export function GameCommunity({game}:{game:Game}){
  const [friends,filter]=useState(false)
  const [open,show]=useState(()=>location.search==='?challenge=daily')
  const [today,choose]=useState(true)
  const [board,set]=useState<Board>()
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [copied,copy]=useState(false)
  const tag='<iframe title="Jotcade game" src="'+location.origin+'/embed/'+game.slug+'" width="800" height="540" style="width:100%;border:0" allowfullscreen></iframe>'
  async function load(join=false){
    wait(true);fail('')
    try{set(await api<Board>(endpoint,{action:join?'join':'board',slug:game.slug,
      daily:today,friends,...(join?{viewer:board?.viewer,enabled:!board?.joined}:{})}))}
    catch(e){fail(message(e))}finally{wait(false)}
  }
  useEffect(()=>{if(open)void load()},[open,today,friends,game.slug])
  return <>
    <button className="dc-settings" onClick={()=>show(true)}><Trophy/>Leaderboard & embed</button>
    {open&&<Modal title={game.title} busy={busy} close={()=>show(false)}>
      <div className="dc-nav">{['Today','All time'].map((name,i)=>
        <button key={name} disabled={busy} aria-pressed={today===(i===0)} onClick={()=>choose(i===0)}>{name}</button>)}</div>
      {board&&<>
        <button className="primary" onClick={()=>show(false)}>Back to game</button>
        {board.viewer&&<label className="dc-check"><input type="checkbox" disabled={busy} checked={friends} onChange={e=>filter(e.target.checked)}/> Friends & me only</label>}
        <p>Top scores · release {board.number}. {today?'Resets at midnight UTC. ':''}Only verified new rounds count.</p>
        {board.scores.length?<ol className="dc-scores">{board.scores.map(s=><li key={s.username}>@{s.username}<strong>{s.score}</strong></li>)}</ol>:<p>No scores yet. Set the first one!</p>}
        {board.viewer?board.viewer!==board.owner&&<button className="primary" disabled={busy} onClick={()=>load(true)}>
          {board.joined?'Leave & remove my scores':'Join publicly as @'+board.viewer}</button>:<a href="/dashboard" className="outline">Log in to compete</a>}
        <p><Code2/> Embed this game on your website</p>
        <textarea readOnly aria-label="Embed code" value={tag} onFocus={e=>e.target.select()}/>
        <button className="outline" onClick={()=>navigator.clipboard.writeText(tag).then(()=>copy(true)).catch(()=>fail('Select and copy the embed code above.'))}><Copy/>{copied?'Copied':'Copy embed code'}</button>
      </>}
      {error&&<p role="alert">{error}</p>}
    </Modal>}
  </>
}

export function ArcadeFeed({games}:{games:Game[]}){
  const [open,show]=useState(false)
  const [snapshot,freeze]=useState<Game[]>([])
  const [current,select]=useState(0)
  const list=useRef<HTMLDivElement>(null)
  const titles=open?snapshot:games.filter(g=>!('arena' in g.config&&g.config.arena))
  const cards=useId()
  const move=(i:number)=>{
    const box=list.current
    if(!box||i<0||i>=titles.length)return
    // Scroll just the feed. Moving the outer dialog can hide its close button.
    box.scrollTop=i*box.clientHeight
  }
  return <>{!!titles.length&&<button className="dc-settings" onClick={()=>{freeze(titles);select(0);show(true)}}><Flame/>Play feed</button>}
    {open&&<Modal title="Play feed" close={()=>{show(false);freeze([])}}>
      <div className="feed-cards" ref={list} id={cards} role="region" aria-label="Game previews" tabIndex={0}
        aria-keyshortcuts="ArrowUp ArrowDown Home End"
        onKeyDown={event=>{
          if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.defaultPrevented)return
          const to=event.key==='ArrowDown'?current+1:event.key==='ArrowUp'?current-1:
            event.key==='Home'?0:event.key==='End'?titles.length-1:undefined
          if(to===undefined)return
          event.preventDefault()
          move(to)
        }}
        onScroll={e=>{
          const box=e.currentTarget
          if(!box.clientHeight)return
          const index=Math.max(0,Math.min(titles.length-1,Math.round(box.scrollTop/box.clientHeight)))
          if(index!==current&&box.children[current]?.contains(document.activeElement))box.focus({preventScroll:true})
          select(index)
        }}>
        {titles.map((g,i)=><section key={g.slug} aria-hidden={current!==i}>
          {current===i&&<iframe title={g.title} src={'/embed/'+g.slug} allowFullScreen/>}
          <a tabIndex={i===current?0:-1} href={'/play/'+g.slug}>{g.title} · Full game & reviews ↗</a>
        </section>)}
      </div>
      <div className="feed-steps">
        <button aria-controls={cards} aria-disabled={current===0} onClick={()=>move(current-1)}>↑ Previous</button>
        <span role="status" aria-label={titles[current]?.title}>{current+1} / {titles.length}</span>
        <button aria-controls={cards} aria-disabled={current+1>=titles.length} onClick={()=>move(current+1)}>Next ↓</button>
      </div>
      <small>Swipe a title or focus the preview area and use ↑ and ↓. Each new preview starts fresh.</small>
    </Modal>}
  </>
}
