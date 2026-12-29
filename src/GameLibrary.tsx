import {known} from './i18n/translate'
import {lazy,Suspense,useEffect,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Gamepad2,GitFork,Link2,Search,Shuffle,SlidersHorizontal,X,Check,Users} from 'lucide-react'
import {hosted,hostedProduction,frostveilDemo} from './deploymentTarget'
import {galleryGames,worldGame,type Game} from './catalog'
import {Rating} from './Rating'
import type {RatingSummary} from './reviewTypes'
import {playIcon} from './ui'
import {ArcadeFeed,DailyChallenge,DiscoverHeader,DiscoverLinks,discoverGames,useDiscovery} from './Discovery'
import {allGames,browsePath,filters,gameFormat,matchesFilter,matchesSearch,readBrowse,sharedBrowsePath,type BrowseState} from './discoveryBrowse'
import smallCover from './featured/frostveil-small.webp'
import {smallArt,thumbnail} from './thumbnail'
import {creatorQuery} from './creatorBrowse'

const frostCover='/brand/frostveil-hd.webp'
const GameArt=lazy(()=>import('./GameArt').then(m=>({default:m.GameArt})))
const covers:Record<string,string>={
  'rooftop-rush':'Runner','pulse-patrol':'Arcade shooter','petal-post':'Puzzle',pearlbound:'Diving adventure',
}
const frostveilArt={
  src:frostCover,srcSet:smallCover+' 480w, '+frostCover+' 960w',sizes:'(max-width: 760px) 63vw, 38vw',
}
const frostveil={
  title:'Frostveil', path:frostveilDemo, category:hosted?'3D MOBA · 5v5 · Online & solo':'3D MOBA · 5v5 · Solo', formats:['3D','Arena'],
  description:hosted?'Join a live battle, invite friends to a private room or practice against bots.':'Choose a hero and fight alongside four AI allies to destroy the enemy core.',
}
function FrostveilFeature({explore}:{explore:boolean}){
  return <article className="frostveil-feature">
    <img {...frostveilArt} width="960" height="540" alt="" loading={explore?'eager':'lazy'} decoding="async"/>
    <div id="frostveil-caption">
      <small>{frostveil.category}</small>
      <h3>{frostveil.title}</h3>
      <p>{frostveil.description}</p>
    </div>
    <div className="frostveil-actions">
      <a className="frostveil-play" href={frostveil.path} aria-label="Play Frostveil" aria-describedby="frostveil-caption">
        {playIcon}Play now
      </a>
      {hosted&&!explore&&<a className="frostveil-create" href="/studio?mode=creative&format=arena">
        <GitFork aria-hidden/>Build a MOBA
      </a>}
    </div>
  </article>
}

function genre(item:Game){
  if(galleryGames.includes(item)&&Object.hasOwn(covers,item.slug))return covers[item.slug]
  if(!worldGame(item.config))return 'Runner'
  if(item.config.arena)return 'Arena'
  if(item.config.creative&&!item.config.creative.format)return 'FPS'
  return 'Adventure'
}

function ResultLink({path}:{path:string}){
  const [copied,setCopied]=useState<'ok'|'manual'>()
  useEffect(()=>{
    if(copied!=='ok')return
    const timer=setTimeout(()=>setCopied(undefined),2500)
    return ()=>clearTimeout(timer)
  },[copied])
  const url=new URL(path,location.origin).href
  return copied==='manual'?<input aria-label="Copy this link" readOnly value={url} autoFocus
    onFocus={e=>e.currentTarget.select()} onBlur={()=>setCopied(undefined)}/>:
    <button aria-live="polite" onClick={async()=>{
      try{await navigator.clipboard.writeText(url);setCopied('ok')}catch{setCopied('manual')}
    }}>{copied?<><Check aria-hidden/>Copied</>:<><Link2 aria-hidden/>Copy link</>}</button>
}

export function GameLibrary({explore,published,ratings,loading}:{explore:boolean;published:Game[];ratings?:Record<string,RatingSummary>;loading:boolean}){
  const live=hosted&&explore
  const [state,setState]=useState(()=>live?readBrowse(location.search):allGames)
  const {query,filter,order,view}=state
  const profile=live?creatorQuery(location.search):''
  const [advanced,expand]=useState(()=>filter!=='All'||order!=='original')
  const searchBox=useRef<HTMLInputElement>(null)
  const toggle=useRef<HTMLButtonElement>(null)
  const options=useRef<HTMLDivElement>(null)
  const hub=useDiscovery(explore,profile)
  const path=live?browsePath(location.href,state):''
  // A public browse URL can be shared or revisited without storing searches across accounts.
  useEffect(()=>{
    if(!live)return
    const timer=setTimeout(()=>{
      if(location.pathname==='/explore'&&path!==location.pathname+location.search+location.hash){
        try{history.replaceState(history.state,'',path)}catch{ /* Browsing is usable without URL updates. */ }
      }
    },200)
    return ()=>clearTimeout(timer)
  },[live,path])
  useEffect(()=>{
    if(!explore)return
    function focusSearch(e:KeyboardEvent){
      if(e.key!=='/'||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return
      if(document.querySelector('dialog[open]')||(e.target as Element)?.closest?.('input,textarea,select,[contenteditable]'))return
      e.preventDefault()
      searchBox.current?.select()
    }
    document.addEventListener('keydown',focusSearch)
    return ()=>document.removeEventListener('keydown',focusSearch)
  },[explore])

  function update(values:Partial<BrowseState>){setState(current=>({...current,...values}))}
  function clear(){
    setState({...allGames,view})
    expand(false)
    searchBox.current?.focus()
  }
  const collection=explore?discoverGames([...published,...galleryGames],hub.feed,profile,view):galleryGames
  const matches=matchesSearch(query)
  const isDefault=!profile&&view==='All games'&&!query.trim()&&filter==='All'&&order==='original'
  const feature=!hostedProduction&&!profile&&view==='All games'
  const showFrost=feature&&(filter==='All'||frostveil.formats.includes(filter))&&
    matches(frostveil.title,frostveil.category,frostveil.description,...frostveil.formats)
  const daily=live&&isDefault?galleryGames.find(g=>g.slug===hub.feed?.today):undefined
  const pendingDaily=live&&isDefault&&!hub.feed&&!hub.error
  const allowed=new Set(hub.feed?.releases.filter(g=>g.remix&&g.owner!==hub.feed?.viewer).map(g=>g.slug))
  const games=collection.filter(item=>{
    const format=gameFormat(item)
    return matchesFilter(filter,format,!!item.creator,galleryGames.includes(item)||allowed.has(item.slug))&&
      matches(item.title,item.creator&&'@'+item.creator,item.description,genre(item),format,format==='Arena'?'3D MOBA':undefined)
  })
  const summary=(item:Game)=>item.rating??ratings?.[item.slug]??{average:null,count:0,written:0}
  if(order==='title')games.sort((a,b)=>a.title.localeCompare(b.title))
  if(order==='rating')games.sort((a,b)=>(summary(b).average??0)-(summary(a).average??0)||summary(b).count-summary(a).count)
  const available=filters.filter(key=>key===filter||key==='All'||key==='Remixable'&&live||
    (feature&&frostveil.formats.includes(key))||collection.some(item=>matchesFilter(key,gameFormat(item),!!item.creator,false)))
  const count=games.length+Number(showFrost)
  const waiting=loading||(!hub.feed&&hub.pending&&view!=='All games')
  const filtered=query.trim()!==''||filter!=='All'||order!=='original'
  const shareable=live&&view!=='Following'&&view!=='For you'&&(filtered||profile||view!=='All games')
  const playLink=(game:Game)=>'/play/'+game.slug+(live?'?via=community':'')
  function playRandom(){
    const index=Math.floor(Math.random()*count)
    location.assign(index===games.length?frostveil.path:playLink(games[index]))
  }
  return <section className={'gallery'+(explore?' browse':'')} aria-label={explore?'Game catalog':'Featured games'}>
    {explore?<><div className="gallery-heading">
      <h1>Explore games</h1>
      {!hosted&&<a href="/"><ArrowLeft/> Home</a>}
      <div className="browse-search" role="search">
        <Search aria-hidden/>
        <input type="search" aria-keyshortcuts="/" ref={searchBox} aria-label="Search games" placeholder="Search games or creators" maxLength={120}
          value={query} onChange={e=>update({query:e.target.value})}
          onKeyDown={e=>{if(e.key==='Escape'&&query&&!e.nativeEvent.isComposing){e.preventDefault();update({query:''})}}}/>
        {query?<button aria-label="Clear search" onClick={()=>{update({query:''});searchBox.current?.focus()}}><X/></button>:
          <kbd aria-hidden>/</kbd>}
      </div>
      <button className="browse-random" disabled={!count} onClick={playRandom}><Shuffle aria-hidden/>Play random</button>
      {hosted&&<button ref={toggle} className="browse-toggle outline" aria-label="Filters" aria-controls="browse-options"
        aria-expanded={advanced} onClick={event=>{
          expand(!advanced)
          if(!advanced&&event.detail===0)requestAnimationFrame(()=>{
            options.current?.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus()
          })
        }}>
        <SlidersHorizontal aria-hidden/>Filters
        {(filter!=='All'||order!=='original')&&<span>{Number(filter!=='All')+Number(order!=='original')}</span>}
      </button>}
    </div>
    {live&&<DiscoverHeader {...{hub,profile,view}} choose={view=>update({view,order:'original',filter:'All'})}/>}
    <div id="browse-options" ref={options} className="browse-tools" hidden={hosted&&!advanced}
      onKeyDown={event=>{
        if(event.key==='Escape'&&hosted&&!event.defaultPrevented){
          event.preventDefault()
          expand(false)
          toggle.current?.focus()
        }
      }}>
      <div role="group" aria-label="Filter games">{available.map(key=>
        <button key={key} aria-pressed={filter===key} onClick={()=>update({filter:key})}>{key}</button>)}</div>
      <select aria-label="Sort games" value={order} onChange={e=>update({order:e.target.value as BrowseState['order']})}>
        <option value="original">Default order</option>
        {hosted&&<option value="rating">Top rated</option>}<option value="title">Title A–Z</option>
      </select>
    </div>
    <div className="browse-status">
      <p className="browse-count" role="status">{waiting?'Loading community games…':count+' '+(count===1?'game':'games')}</p>
      {filtered&&!!count&&<button className="reset-results" onClick={clear}><X aria-hidden/>Clear filters</button>}
      {shareable&&<ResultLink key={path} path={sharedBrowsePath(location.origin,profile,state)}/>}
      {live&&<div className="browse-extras"><ArcadeFeed games={games}/><a href="/explore?family=1"><Users aria-hidden/>Family arcade</a></div>}
    </div></>:<div className="gallery-heading">
      <h2><Gamepad2 aria-hidden/>Made with Jotcade</h2><a href="/explore">Explore all <ArrowRight /></a>
    </div>}
    {(showFrost||daily||pendingDaily)&&<div className={'highlights'+(showFrost&&(daily||pendingDaily)?' paired':'')}>
      {showFrost&&<FrostveilFeature explore={explore}/>}
      {pendingDaily&&<aside className="dc-daily daily-skeleton" aria-hidden><span/></aside>}
      {daily&&<DailyChallenge game={daily} cover={smallArt[daily.slug]}/>}
    </div>}
    <div className="games" aria-busy={waiting}>
      {games.map((item,i)=><div key={item.slug} className="game-tile">
        <a className="card" href={playLink(item)} aria-labelledby={'title-'+item.slug} aria-describedby={'genre-'+item.slug}>
          <div className="card-art">
            {galleryGames.includes(item)&&Object.hasOwn(covers,item.slug)?
              <img alt="" width="1178" height="661" loading="lazy" decoding="async"
                {...thumbnail(item.slug,games.length===1?'(max-width: 540px) 92vw, (max-width: 1040px) 46vw, 22vw':
                  '(max-width: 1040px) 46vw, (max-width: 2100px) 22vw, 450px')}/>:
              <Suspense fallback={<div className="art-loading"/>}><GameArt game={item}/></Suspense>}
            <span className="card-play" aria-hidden>{playIcon}</span>
          </div>
          <div className="card-meta"><div><h3 id={'title-'+item.slug} dir="auto">{item.title}</h3>
            {view==='Weekly jam'&&i<3&&!filtered&&(hub.feed?.weekly[item.slug]??0)>0&&<small>🏆 Weekly spotlight · #{i+1}</small>}
            <div className="card-by" id={'genre-'+item.slug}>{genre(item)}{!worldGame(item.config)&&<span> · {item.config.durationSeconds}s</span>}</div>
          </div><span className="format-tag">{gameFormat(item)}</span></div>
          {explore&&summary(item).count>0&&<Rating summary={summary(item)}/>}
          {explore&&<p dir="auto">{known(item.description)}</p>}
        </a>
        {hosted&&<DiscoverLinks {...{game:item,hub,view}}/>}
      </div>)}
    </div>
    {!count&&!waiting&&<div className="no-match">
      <Search aria-hidden/><h2>No games found</h2>
      <p>{filtered?'Try a different name or choose another category.':
        profile?'This creator has no public games here.':
        view==='Following'?'Follow a creator from their profile to see their releases here.':
        view==='Weekly jam'?'Enter one of your games from My Games.':
        'Browse the full catalog to find a game.'}</p>
      {filtered?<button className="outline" onClick={clear}>Clear filters</button>:
        <a className="outline" href="/explore">Browse all games</a>}
    </div>}
  </section>
}
