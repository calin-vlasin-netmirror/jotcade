import {useEffect,useRef,useState,type ReactNode} from 'react'
import {ArrowLeft,ArrowRight,Check,LoaderCircle,Play,Search,Share2,Star,Tag} from 'lucide-react'
import {Shell} from '../site/Shell'
import {api} from '../projects'
import type {Game} from '../catalog'
import {GameArt} from '../GameArt'
import {copied,details,labels,permission} from '../MarketTools'
import {label,preference} from '../creative/free/rewards'
import {KitCards} from '../kits/KitsPage'
import {isGroup,marketGroups,marketSorts,playerKind,priceText,type MarketDetail,type MarketGroup,type MarketItem,type MarketPage as Page,type MarketSort} from './catalog'
import './market.css'

// Covers without a picture are drawn from the public game, once per game and
// only when the card comes into view.
const games=new Map<string,Promise<Game|undefined>>()
function publicGame(slug:string){
  let game=games.get(slug)
  if(!game)games.set(slug,game=api<{game:Game}>('/api/play/'+slug).then(d=>d.game).catch(()=>undefined))
  return game
}
function Cover({item,eager}:{item:MarketItem;eager?:boolean}){
  const ref=useRef<HTMLSpanElement>(null)
  const [game,set]=useState<Game>()
  useEffect(()=>{
    if(item.cover)return
    let gone=false
    const watch=new IntersectionObserver(entries=>{
      if(!entries.some(e=>e.isIntersecting))return
      watch.disconnect()
      void publicGame(item.slug).then(g=>{if(!gone)set(g)})
    },{rootMargin:'200px'})
    watch.observe(ref.current!)
    return ()=>{gone=true;watch.disconnect()}
  },[item.cover,item.slug])
  return <span className="site-cover" ref={ref}>
    {item.cover?<img src={item.cover} alt="" width="960" height="540" loading={eager?'eager':'lazy'}/>:game&&<GameArt game={game}/>}
  </span>
}
const Rating=({item}:{item:MarketItem})=>item.rating.count>0?<span className="site-meta" title="Player rating of the game">
  <Star aria-hidden/>{item.rating.average?.toFixed(1)}<span className="sr-only"> out of 5</span> ({item.rating.count})</span>:null
const bought=(n:number)=>n===1?'1 sale':n+' sales'

function ProductCard({item}:{item:MarketItem}){
  return <a className="site-card market-card" href={'/market/'+item.id}>
    <Cover item={item}/>
    <span className="market-line"><small>{labels[item.kind]}</small><b>{priceText(item.price)}</b></span>
    <h3 dir="auto">{item.title}</h3>
    <small><span>@{item.creator}</span><Rating item={item}/>{item.sold>0&&<span>{bought(item.sold)}</span>}</small>
  </a>
}
const Cards=({items}:{items:MarketItem[]})=><div className="site-grid">{items.map(item=><ProductCard key={item.id} item={item}/>)}</div>

type Filters={query:string;group:MarketGroup|'';sort:MarketSort;free:boolean}
function readFilters():Filters{
  const q=new URLSearchParams(location.search),group=q.get('type'),sort=q.get('sort')??''
  return {query:(q.get('q')??'').slice(0,60),group:isGroup(group)?group:'',sort:Object.hasOwn(marketSorts,sort)?sort as MarketSort:'new',free:q.get('free')==='1'}
}
function keepFilters(f:Filters){
  const q=new URLSearchParams()
  if(f.query.trim())q.set('q',f.query.trim())
  if(f.group)q.set('type',f.group)
  if(f.sort!=='new')q.set('sort',f.sort)
  if(f.free)q.set('free','1')
  history.replaceState(history.state,'',location.pathname+(q.size?'?'+q:''))
}
function Listings({seller,children}:{seller?:string;children:(page?:Page)=>ReactNode}){
  const [filters,change]=useState(readFilters)
  const [page,load]=useState<Page>()
  const [busy,work]=useState(true)
  const [error,fail]=useState('')
  const latest=useRef(0)
  const first=useRef(true)
  const request=(from=0)=>api<Page>('/api/market',{query:filters.query.trim(),...(filters.group&&{group:filters.group}),sort:filters.sort,free:filters.free,...(seller&&{seller}),from})
  async function fetchPage(from=0){
    const turn=++latest.current
    work(true);fail('')
    try{
      const next=await request(from)
      if(turn!==latest.current)return
      // A new listing can move the page boundary. Never show one product twice.
      load(old=>from&&old?{...next,items:[...old.items,...next.items.filter(i=>!old.items.some(o=>o.id===i.id))]}:next)
    }catch(e){if(turn===latest.current)fail((e as Error).message)}
    if(turn===latest.current)work(false)
  }
  useEffect(()=>{
    keepFilters(filters)
    const timer=setTimeout(()=>void fetchPage(),first.current?0:250)
    first.current=false
    return ()=>clearTimeout(timer)
  },[filters])
  const set=(more:Partial<Filters>)=>change(f=>({...f,...more}))
  const filtered=!!(filters.query.trim()||filters.group||filters.free)
  return <>
    {children(page)}
    <form className="market-filters" role="search" onSubmit={e=>{e.preventDefault();void fetchPage()}}>
      <label className="market-search"><Search aria-hidden/><span className="sr-only">Search the market</span>
        <input type="search" value={filters.query} maxLength={60} placeholder={seller?'Search this shop':'Game, product or @creator'} onChange={e=>set({query:e.target.value})}/></label>
      <div className="market-groups" role="group" aria-label="Product type">{([['','All'],...Object.entries(marketGroups).map(([id,g])=>[id,g.name])] as [MarketGroup|'',string][]).map(([id,name])=>
        <button type="button" key={id} aria-pressed={filters.group===id} onClick={()=>set({group:id})}>{name}</button>)}</div>
      <div className="market-sort">
        <label className="form-check"><input type="checkbox" checked={filters.free} onChange={e=>set({free:e.target.checked})}/><span>Free only</span></label>
        <label><span className="sr-only">Sort by</span><select value={filters.sort} onChange={e=>set({sort:e.target.value as MarketSort})}>
          {Object.entries(marketSorts).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
      </div>
    </form>
    <p className="site-note market-count" role="status">{page?page.total===1?'1 product':page.total+' products':busy?'Loading products…':''}</p>
    {error&&<p className="site-error" role="alert">{error} <button className="link" onClick={()=>void fetchPage()}>Try again</button></p>}
    {page&&<Cards items={page.items}/>}
    {page&&!page.items.length&&<div className="site-panel market-empty"><h2>{filtered?'Nothing matches these filters':'No products on sale yet'}</h2>
      <p>{filtered?'Try another word or product type.':'Publish a game and be the first to sell a template, a pack or a contest licence.'}</p>
      <div className="site-actions">{filtered?<button className="outline" onClick={()=>change({query:'',group:'',sort:'new',free:false})}>Clear filters</button>:
        <a className="primary" href="/my-games?sell=1">Sell your work</a>}</div></div>}
    {page?.next&&<button className="outline market-more" disabled={busy} onClick={()=>void fetchPage(page.next!)}>{busy&&<LoaderCircle className="spin" aria-hidden/>}Show more</button>}
  </>
}

function Home(){
  return <><Listings>{()=><section className="site-hero market-hero">
    <h1>Games, parts and licences from other creators</h1>
    <p>Buy an editable game, a sound or art pack, or the right to run a contest with a finished game. Sell what you make and keep 80% of every sale.</p>
    <div className="site-actions"><a className="primary" href="/my-games?sell=1"><Tag/>Sell your work</a><a className="outline" href="/market?type=contest">Contest licences</a></div>
    <p className="site-note">Test version: prices are in test coins or Stripe test mode, so no real money moves.</p>
  </section>}</Listings>
    <section className="site-section"><h2>Start free with a Jotcade format</h2><KitCards/></section></>
}
function Seller({name}:{name:string}){
  return <Listings seller={name}>{page=><section className="site-hero market-hero">
    <a className="market-back" href="/market"><ArrowLeft aria-hidden/>All products</a>
    <h1>@{name}</h1>
    {page?.seller&&<p>{page.seller.listings===1?'1 product':page.seller.listings+' products'} on sale{page.seller.sold>0?' · '+bought(page.seller.sold):''}</p>}
  </section>}</Listings>
}

function ProductPage({id}:{id:string}){
  const [data,load]=useState<MarketDetail>()
  const [error,fail]=useState('')
  const [live,play]=useState(false)
  const [shared,note]=useState('')
  useEffect(()=>{
    api<MarketDetail>('/api/market/'+id).then(d=>{document.title=d.item.title+' • Jotcade';load(d)}).catch((e:Error)=>fail(e.message))
  },[id])
  if(!data)return <section className="site-hero"><a className="market-back" href="/market"><ArrowLeft aria-hidden/>All products</a>
    {error?<><h1>This product is not available</h1><p role="alert">{error}</p></>:<p role="status">Loading product…</p>}</section>
  const {item,more}=data
  const forPlayers=playerKind(item.kind)
  async function share(){
    const url=location.origin+'/market/'+item.id
    try{
      if(navigator.share)await navigator.share({title:item.title,url})
      else{await navigator.clipboard.writeText(url);note('Link copied.')}
    }catch(e){if((e as Error).name!=='AbortError')note(url)}
  }
  const facts=[
    copied(item.kind)?'A private copy in My Games that you can edit line by line':
      item.kind==='contest'?'Your brand, prize, rules, dates and results for every contest':
      forPlayers?'Works in the game right after you unlock it':'Ready to add to your own games from Studio',
    'Version '+item.version+', exactly as it was published',
    ...(item.price?['You can ask for a refund within 14 days']:[]),
  ]
  return <article className="market-product">
    <a className="market-back" href="/market"><ArrowLeft aria-hidden/>All products</a>
    <div className="market-main">
      <div className="market-stage">
        {live?<iframe src={'/embed/'+item.slug} title={'Play '+item.title} allow="fullscreen; gamepad; autoplay"/>:
          <><Cover item={item} eager/><button className="primary" onClick={()=>play(true)}><Play aria-hidden/>Play the game</button></>}
      </div>
      <div className="site-panel market-buy">
        <p className="market-kind">{labels[item.kind]}</p>
        <h1 dir="auto">{item.title}</h1>
        <p className="site-meta"><a href={'/market/by/'+item.creator}>@{item.creator}</a><Rating item={item}/>{item.sold>0&&<span>{bought(item.sold)}</span>}</p>
        <p className="market-price">{priceText(item.price)}{item.price>0&&<small>{item.price} test coins</small>}</p>
        <a className="primary" href={forPlayers?'/play/'+item.slug:'/my-games?product='+item.id}>
          {forPlayers?'Open the game shop':item.price?'Buy with a creator account':'Get it with a creator account'}<ArrowRight aria-hidden/></a>
        <button className="outline" onClick={()=>void share()}><Share2 aria-hidden/>Share</button>
        <p role="status" className="site-note">{shared}</p>
        <ul>{facts.map(f=><li key={f}><Check aria-hidden/>{f}</li>)}</ul>
        <p className="site-note">Test version: no real money moves.</p>
      </div>
    </div>
    <div className="market-text">
      <section><h2>What you get</h2><p>{details[item.kind]}</p>
        {!!item.includes?.length&&<ul className="market-parts" aria-label="Included">{item.includes.map(name=><li key={name}>{name}</li>)}</ul>}</section>
      <section><h2>About the game</h2>{item.description&&<p>{label(item.description,preference())}</p>}{item.objective&&<p><b>Goal:</b> {label(item.objective,preference())}</p>}
        <p><a href={'/play/'+item.slug}>Open the full game page</a></p></section>
      <section><h2>Licence</h2><p>{permission(item.kind)}</p>
        {item.kind==='contest'&&<p>The licence stays yours when the creator updates the game or stops selling it. It ends if you get a refund or if the game is removed for breaking the rules.</p>}</section>
    </div>
    {more.length>0&&<section className="site-section"><h2>More from @{item.creator}</h2><Cards items={more}/></section>}
  </article>
}
export default function MarketPage({id,seller}:{id?:string;seller?:string}){
  return <Shell current="market">{id?<ProductPage id={id}/>:seller?<Seller name={seller}/>:<Home/>}</Shell>
}
