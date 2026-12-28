import {useEffect,useRef,useState,type ReactNode,type SyntheticEvent} from 'react'
import {createPortal} from 'react-dom'
import {BadgeDollarSign,Gift,Store} from 'lucide-react'
import {Modal} from './ui'
import {MarketCalculator} from './MarketCalculator'
import {checkAgain,checkoutLink,checkoutReturn,OpenCheckouts,paymentNotice,StripeEarnings,stripeEligible,StripeOption,testUSD,
  type CheckMode,type PaymentStatus,type PendingOrder,type StripeSale} from './MarketCheckout'
import {api,type Project} from './projects'
import {Campaign,copied,editionLink,InvitePartner,labels,MarketLibrary,NewCopy,PastPurchases,permission,RefundRequest,revenueTip,SaleNotice,
  type MarketDetails,type PastPurchase} from './MarketTools'
import {InsertItem,listingSource,PickPublishedItem,releaseScene} from './studio3d/MarketActions'
import {isStudioProduct,studioProducts,type OwnedPack} from './studio3d/marketPacks'
import type {SceneMarketProps} from './studio3d/SceneMarket'
import './exchange.css'

// The Layers panel may be hidden at a responsive breakpoint. Keep this
// modal independent of the editor and stop Escape/Undo at the inner layer.
function StoreLayer({isolated,children}:{isolated:boolean;children:ReactNode}){
  const stop=(event:SyntheticEvent)=>event.stopPropagation()
  const handlers={onCancel:stop,onKeyDown:stop}
  return isolated?createPortal(<div {...handlers}>{children}</div>,document.body):children
}

const ranks=['Supporter','Scout','Vanguard','Guardian','Champion','Legend']
const hues=['#ffce51','#77e2fe','#a9e573','#e6a2ff','#ff978a','#fbea69']
const helpers=['modules','audio','textures','animations']
const artPacks=['models','art']
const details={
  premium:'Unlock an extra playable edition. The original game stays free. Single-player only, without cloud saves or custom artwork.',
  template:'Copy game rules and levels to My Games. Original artwork and private notes are excluded.',
  frame:'Add a luminous cyan border to your game screen.',
  pass:'Show a gold badge. Check in from this game on five different days to unlock new ranks and frame colors.',
  prefab:'Add one 3D object and its children to a scene. Includes geometry, motion and physics settings.',
  material:'Apply a surface to a selected object in 3D Studio. Includes color, texture, metal, roughness and glow.',
  scene:'Use the entire scene with its lighting or add just its objects to your game. Gameplay scripts stay with the seller.',
  maps:'Get a private editable FPS project with every map and its gameplay scripts. Artwork and private notes are excluded.',
  audio:'Get the audio_pack module with original sound routines. Reuse it from My modules in a Creative project.',
  textures:'Get the texture_pack module with procedural drawing functions for Creative projects.',
  animations:'Get the animation_pack module with reusable motion functions for Creative projects.',
  art:'Copy the listed images into Art Studio. Includes attached, locally stored images and sprite sheets. Previously purchased artwork is excluded.',
  models:'Copy eligible 3D models into your Art Studio library. Includes imported models and newly generated 3D assets.',
  modules:'Get the reusable functions from this release. Review and install them from Project files → Reusable modules → My purchases. Optional hooks connect the pack to gameplay.'
}
type Kind=keyof typeof labels
type Offer={id:string;kind:Kind;slug:string;version:number;title:string;creator:string;price:number;own:boolean;owned:boolean;copy?:string;trashed?:boolean;refundable?:boolean;variant?:number;claimed:boolean;rank:number;checkedIn:boolean;claim?:string;paused?:boolean;includes?:string[];premium?:{title:string;description:string;version:number};stripe?:boolean;stripeDemo?:boolean}
type Sale=Pick<Offer,'id'|'kind'|'version'|'title'|'price'>&{project:string;edition:number|null;active:number;visitors:number;sales:number;gross:number;net:number;viewsB:number;salesB:number;repeatVisits:number;plays:number;channel?:string;slug?:string;shared:number;direct:number;stripe?:boolean|0|1;stripeReady?:boolean|0|1}
type Data=MarketDetails&{studioPacks?:OwnedPack[];editions?:PastPurchase[];next?:string|null;cases:{id:string;kind:Kind;reason:string;gross:number;stripe?:boolean|0|1}[];offers:Offer[];wallet:{coins:number;earned:number;paid:number};sales:Sale[];modules:{id:string;source:string}[];settlementPaused?:boolean;stripeEnabled?:boolean;pending?:PendingOrder[];stripeSales?:StripeSale[]}
type Props={slug?:string;games?:Project[];editor?:Omit<SceneMarketProps,'game'>}
export function Exchange({games,slug,editor}:Props){
  const [sourceId,setSourceId]=useState('')
  const [focus,focusOffer]=useState<string>()
  const [open,toggle]=useState(false)
  const [panel,change]=useState<'Browse'|'List'|'Earnings'|'Library'>('Browse')
  const [find,search]=useState('')
  const [filter,show]=useState('')
  const [status,report]=useState('')
  const [data,load]=useState<Data>()
  const [busy,work]=useState(false)
  const locked=useRef(false)
  const [poll,schedule]=useState<{token:string;remaining:number}>()
  const [stripeListing,enableStripe]=useState<boolean>()
  const [chosen,select]=useState('')
  const [kind,pick]=useState<Kind>('template')
  const [price,charge]=useState(100)
  const [rights,accept]=useState(false)
  const [reward,watch]=useState('')
  const [seconds,clock]=useState(5)
  const releases=games?.filter(g=>g.live?.visibility==='public')??[]
  const game=releases.find(g=>g.id===chosen)??releases[0]
  const source=isStudioProduct(kind)&&game&&listingSource(game,kind,sourceId)
  const changed=editor&&JSON.stringify(editor.scene)!==JSON.stringify(releaseScene(game))
  const currentSale=data?.sales?.find(s=>s.kind===kind&&s.project===game?.id&&s.version===game?.live?.version)
  const stripeEnabled=!!data?.stripeEnabled&&stripeEligible(price)&&(stripeListing??!!(currentSale?.active&&currentSale.stripe))
  // A release keeps one premium edition, so list it again from its own draft.
  const edition=currentSale?.edition
  const path=slug?'/api/player/store':'/api/games/exchange'
  const [gear,equip]=useState('')
  type ClubStatus={enabled:boolean;active:boolean;canManage:boolean;canStart:boolean}
  const [club,access]=useState<ClubStatus>()
  const [sponsor,advert]=useState<{copy:string;demo:boolean}>()
  async function stripe(action:'checkout'|'portal'){
    if(busy||!club?.enabled)return
    work(true)
    try{
      const {url}=await api<{url:string}>('/api/player/membership',{slug,action})
      if(!url||!['https://checkout.stripe.com','https://billing.stripe.com'].includes(new URL(url).origin))throw Error('Test checkout unavailable.')
      location.assign(url)
    }catch(e){report(e instanceof Error?e.message:'Stripe session unavailable.')}
    finally{work(false)}
  }
  useEffect(()=>{
    if(!reward)return
    const timer=setInterval(()=>clock(s=>Math.max(0,s-1)),1000)
    return ()=>clearInterval(timer)
  },[reward])
  // The server searches all listings and returns them in pages.
  const pages=useRef(1)
  const shown=useRef('')
  const searchKey=(text=find,type=filter)=>type+' '+text.trim()
  function page(cursor?:string,selected=focus,text=find,type=filter){
    return api<Data>(path,{action:'browse',slug,studio:!!editor,focus:selected,channel:slug?new URLSearchParams(location.search).get('shop'):undefined,
      ...(slug||selected?{}:{query:text.trim(),kind:type||undefined,cursor})})
  }
  async function browse(selected=focus,text=find,type=filter){
    const key=searchKey(text,type)
    if(shown.current!==key)pages.current=1
    shown.current=key
    let next=await page(undefined,selected,text,type)
    // Keep a purchase from a later page on screen after the store reloads.
    for(let i=1;i<pages.current&&next.next;i++){
      const more=await page(next.next,selected,text,type)
      next={...more,offers:[...next.offers,...more.offers]}
    }
    load(next)
    // A buyer still needs the cancellation portal after the creator removes the pass.
    if(slug)
      access(await api<ClubStatus>('/api/player/membership',{slug,action:'status'}).catch(()=>undefined))
    else access(undefined)
    if(slug&&next.offers.some(o=>o.kind==='frame'))advert(await api<{copy:string;demo:boolean}>('/api/player/sponsor',{}).catch(()=>undefined))
    if(gear&&gear!=='club'&&!next.offers.some(o=>o.kind===gear&&o.owned))equip('')
  }
  async function run(task:()=>Promise<void>,recoverOrder=false){
    if(busy||locked.current)return
    locked.current=true
    work(true);report('');schedule(undefined)
    try{
      await task()
    }catch(e){
      report(e instanceof Error?e.message:'Store unavailable.')
      // A timeout can occur after a session was reserved. Offer recovery
      // from the ledger instead of silently starting a second checkout.
      if(recoverOrder)await browse().catch(()=>{})
    }finally{locked.current=false;work(false)}
  }
  function loadMore(){
    void run(async()=>{
      if(!data?.next||shown.current!==searchKey())return browse()
      const more=await page(data.next)
      pages.current++
      load({...more,offers:[...data.offers,...more.offers]})
    })
  }
  async function refresh(body?:object,message=''){
    await run(async()=>{
      const result=body&&await api<{state?:PaymentStatus['state']}>(path,body)
      await browse()
      report(result?.state&&paymentNotice[result.state]||message)
    })
  }
  function startOrder(o:Offer){
    void run(async()=>{
      const {url}=await api<{url?:string}>(path,{action:'stripe',id:o.id,price:o.price,slug})
      location.assign(checkoutLink(url))
    },true)
  }
  function checkOrder(token:string,mode:CheckMode='check',remaining=4){
    void run(async()=>{
      const afterRedirect=mode==='check'&&checkoutReturn(location.search)===token&&new URLSearchParams(location.search).get('result')==='success'
      const result=await api<PaymentStatus>(path,{action:'stripeStatus',token,slug,...mode==='cancel'?{cancel:true}:{}}).catch(err=>{
        if(afterRedirect&&remaining>0&&(!err?.status||err.status>=500))schedule({token,remaining:remaining-1})
        throw err
      })
      if(result.state==='open'&&mode==='resume'){
        location.assign(checkoutLink(result.url))
        return
      }
      if(!slug&&(result.state==='paid'||result.state==='refunded'))change('Library')
      await browse()
      const again=remaining>0&&checkAgain(result.state,afterRedirect)
      report(again&&result.state==='open'?paymentNotice.processing:paymentNotice[result.state]||'Please check your Stripe payment status.')
      if(again)schedule({token,remaining:remaining-1})
    },true)
  }
  useEffect(()=>{
    const token=checkoutReturn(location.search)
    if(token&&!editor){toggle(true);checkOrder(token);return}
    const selected=new URLSearchParams(location.search).get('market3d')
    if(!slug&&!editor&&selected&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(selected)){
      focusOffer(selected);toggle(true);void run(()=>browse(selected))
    }
  },[])
  useEffect(()=>{
    if(!open||!poll||busy)return
    const timer=setTimeout(()=>checkOrder(poll.token,'check',poll.remaining),2200)
    return ()=>clearTimeout(timer)
  },[open,poll,busy])
  // Search after a pause in typing. A change made during a request runs next.
  useEffect(()=>{
    if(!open||!data||busy||slug||focus||shown.current===searchKey())return
    const timer=setTimeout(()=>void run(()=>browse()),300)
    return ()=>clearTimeout(timer)
  },[open,find,filter,busy])
  function close(){
    toggle(false);watch('');schedule(undefined)
    if(checkoutReturn(location.search)||focus){
      focusOffer(undefined)
      const url=new URL(location.href)
      url.searchParams.delete('market');url.searchParams.delete('result');url.searchParams.delete('market3d')
      history.replaceState(history.state,'',url)
    }
  }
  const due=data?data.wallet.earned-data.wallet.paid:0
  const insert=(id:string,product:Kind)=>editor&&isStudioProduct(product)&&<InsertItem
    editor={editor} id={id} kind={product} busy={busy} run={run} close={close}/>
  const button=(o:Offer)=><button className="primary" disabled={busy||!!data&&data.wallet.coins<o.price} onClick={()=>refresh(
    {action:'buy',id:o.id,price:o.price},isStudioProduct(o.kind)?'Added to your 3D Studio library.':['template','maps'].includes(o.kind)?'Private copy added to My Games.':artPacks.includes(o.kind)?'Added to Art Studio.':helpers.includes(o.kind)?'Added to My modules.':'Unlocked for this release.')}>
    {o.price?(o.variant?'Unlock for ':'Buy for ')+o.price+' coins':'Get for free'}</button>
  const rank=data?.offers.find(o=>o.owned&&o.kind==='pass')?.rank??0
  const premiumReady=game&&game.live&&game.version>game.live.version&&price>0
  function reviewSale(sale:Sale,note:string){
    if(!releases.some(g=>g.id===sale.project))return
    return (next:number)=>{
      select(sale.project);setSourceId('');pick(sale.kind);charge(next);accept(false);enableStripe(undefined);change('List')
      report(note)
    }
  }
  function relist(sale:Sale){
    if(data?.sales.some(s=>s.slug&&s.project===sale.project&&s.kind===sale.kind))return
    const review=reviewSale(sale,'Confirm the terms to list your current public version.')
    return review&&(()=>review(sale.price))
  }
  return <>
    {slug&&gear==='club'&&club?.active&&<div className="lab-equipped pass" style={{boxShadow:'inset 0 0 0 5px #cd93ff'}}><b style={{background:'#cd93ff'}}>✦ Club</b></div>}
    {slug&&gear&&gear!=='club'&&<div className={'lab-equipped '+gear} style={gear==='pass'?{boxShadow:'inset 0 0 0 4px '+hues[rank]}:undefined}>{gear==='pass'&&<b style={{background:hues[rank]}}>★ {ranks[rank]}</b>}</div>}
    <button className={slug?'lab-trigger lab-game':'lab-trigger'} data-testid="market-open" disabled={editor?.disabled}
      onClick={()=>{
        toggle(true);load(undefined);change('Browse');accept(false);enableStripe(undefined);search('');show('')
        if(editor){setSourceId(editor.selected??'');pick('prefab')}
        void run(()=>browse(undefined,'',''))
      }}>
      <Store/>{slug?'Test shop':'Marketplace'}{!slug&&!editor&&<small>Sandbox</small>}</button>
    {open&&<StoreLayer isolated={!!editor}><Modal title={slug?'Game shop':editor?'3D marketplace':'Creator marketplace'} busy={busy} close={close}>
      <section className="lab-store">
        <p className="lab-sandbox"><BadgeDollarSign/> Staging only · Stripe test payments and test coins have no cash value.</p>
        {data&&<div className="lab-tabs">{!slug&&(['Browse','List','Library','Earnings'] as const).filter(t=>!editor||t!=='Earnings').map(t=><button aria-pressed={panel===t} disabled={busy} key={t} onClick={()=>{change(t);watch('');report('');accept(false);enableStripe(undefined);schedule(undefined);if(t==='Earnings'||t==='Library')void refresh()}}>{t}</button>)}<b>{data.wallet.coins} coins</b></div>}
        {busy&&<p role="status">Updating…</p>}
        {status&&<p role="status">{status} {slug&&!data&&<a href="/dashboard">Player account</a>}</p>}
        {!data&&!busy&&<button className="outline" onClick={()=>refresh()}>Try again</button>}
        {!editor&&data?.pending&&(panel==='Browse'||panel==='Library')&&<OpenCheckouts orders={data.pending.filter(o=>o.token!==poll?.token)} busy={busy} check={checkOrder}/>}
        {data&&!slug&&panel==='Library'&&<>
          {editor&&<button type="button" className="outline" disabled={busy} onClick={()=>refresh()}>Refresh purchases</button>}
          {!!data.studioPacks?.length&&<section>
            <h3>3D Studio assets</h3>
            {data.studioPacks.map(p=><article key={p.offer}>
              <small>{labels[p.kind]} · {p.title} · v{p.version}</small>
              <h3>{p.name}</h3>
              {editor?insert(p.offer,p.kind):<p>In 3D Studio choose Marketplace → Library to use this item.</p>}
            </article>)}
          </section>}
          {editor?!data.studioPacks?.length&&<p>Browse the marketplace to add a 3D object, material or scene to your library.</p>:
            <MarketLibrary data={data} busy={busy} refresh={refresh}/>}
        </>}
        {data&&panel==='Browse'&&<>
          {focus?<button className="outline" disabled={busy} onClick={()=>{
            focusOffer(undefined)
            const url=new URL(location.href)
            url.searchParams.delete('market3d')
            history.replaceState(history.state,'',url)
            void run(()=>browse(''))
          }}>Browse all listings</button>:!slug&&<div className="lab-search">
            <label>Find by game or creator<input type="search" value={find} maxLength={60} placeholder="Game or @creator" onChange={e=>search(e.target.value)}/></label>
            <label>Product type<select value={filter} onChange={e=>show(e.target.value)}><option value="">All products</option>
              {Object.entries(editor?studioProducts:labels).map(([k,label])=><option key={k} value={k}>{label}</option>)}
            </select></label>
          </div>}
          {club?.enabled&&slug&&<article>
            <small>Monthly club · Stripe test mode</small>
            <h3>Amethyst frame</h3>
            <p>US$5 per month in test mode. The creator receives 80% before fees. Manage or cancel the subscription in the test portal.</p>
            <div className="lab-actions">
              {club.active?<button className="primary" onClick={()=>equip(gear==='club'?'':'club')}>{gear==='club'?'Remove club frame':'Equip club frame'}</button>
              :!club.canStart||!data.offers.some(o=>o.kind==='pass'&&!o.paused&&!o.own)?<span>New subscriptions are unavailable.</span>:
                <button className="primary" disabled={busy} onClick={()=>stripe('checkout')}>Start test subscription</button>}
              {club.canManage&&<button className="outline" disabled={busy} onClick={()=>stripe('portal')}>Manage subscription</button>}
            </div>
          </article>}
          {!editor&&!!data.modules.length&&<details><summary>My modules · {data.modules.length}</summary>
            <p>In Project files → Reusable modules, choose My purchases and select a helper. You can review the code before adding it.</p>
            {data.modules.map((file,i)=><article key={i}><b>{file.id}.js</b>
              <textarea aria-label={file.id+' source'} rows={5} readOnly style={{width:'100%'}} value={file.source} onFocus={e=>e.target.select()}/>
              <a className="outline" href={'data:text/javascript;charset=utf-8,'+encodeURIComponent(file.source)} download={file.id+'.js'}>Download module</a>
            </article>)}
          </details>}
          {slug&&<PastPurchases items={data.editions??[]} slug={slug} busy={busy} refresh={refresh}/>}
          {!data.offers.length&&!data.editions?.length&&<p>{focus?'This 3D offer is unavailable.':slug?'No offers for this release.':find.trim()||filter?'No matching listings.':editor?'No public 3D packs yet. Choose List to share your own work.':'List a public game as an editable template or offer cosmetics to players.'}</p>}
          {data.offers.map(o=><article key={o.id}>
            <small>{labels[o.kind]} · v{o.version} · @{o.creator}</small>
            <h3>{o.title}</h3>
            {o.premium&&<p><b>{o.premium.title} · v{o.premium.version}</b> {o.premium.description}</p>}
            <p>{details[o.kind]}</p>
            {o.includes&&<p><b>Includes</b> · {o.includes.join(', ')}</p>}
            <p>{permission(o.kind)}</p>
            {slug&&o.kind==='pass'&&o.owned&&<section>
              <div className="lab-actions">{ranks.map((name,i)=><small key={name} style={{color:i<=o.rank?hues[i]:'#abaec3'}}>{i<=o.rank?'★':'☆'} {name}</small>)}</div>
              <progress aria-label="Pass rank" max={5} value={o.rank}/> {o.rank}/5
              <button className="outline" disabled={busy||o.checkedIn||o.rank===5} onClick={()=>refresh({action:'checkin',id:o.id,slug},'Rank unlocked.')}>
                {o.rank===5?'Pass complete':o.checkedIn?'Next rank tomorrow · UTC':'Daily check-in'}</button>
            </section>}
            <div className="lab-actions">
              {!slug&&<a className="outline" target={editor?'_blank':undefined} rel="noopener" href={'/play/'+o.slug}>Play</a>}
              {o.premium&&(o.owned||o.own)?<a className="primary" href={editionLink(o.slug,o.id)}>Play edition</a>:o.own?<strong>Your listing · {o.price} coins</strong>:o.owned?
                o.copy?<a className="primary" href={'/studio/'+o.copy}>Open copy</a>:copied(o.kind)?<NewCopy id={o.id} trashed={o.trashed} busy={busy} refresh={refresh}/>:slug?
                  <button className="primary" onClick={()=>equip(gear===o.kind?'':o.kind)}>{gear===o.kind?'Remove':'Equip'}</button>:<b>Owned · {isStudioProduct(o.kind)?'3D Studio':artPacks.includes(o.kind)?'Art Studio':helpers.includes(o.kind)?'My modules':'Equip in game'}</b>
                :o.claim==='refunded'?<b>License ended</b>:o.paused?<b>Sales paused</b>:
                data.pending?.some(p=>p.offer===o.id)?<b>Checkout in progress</b>:<>
                  {button(o)}
                  {o.stripe&&(editor?<a className="outline" href={'/my-games?market3d='+o.id} target="_blank" rel="noopener">Stripe test checkout in My Games ↗</a>:
                    <StripeOption price={o.price} demo={o.stripeDemo} busy={busy} start={()=>startOrder(o)}/>)}
                </>}
            </div>
            {o.owned&&insert(o.id,o.kind)}
            {o.claim?<p>Refund request · {o.claim}</p>:o.refundable&&<RefundRequest id={o.id} busy={busy} refresh={refresh}/>}
            {o.kind==='frame'&&!o.own&&!o.claimed&&!o.paused&&(reward===o.id?<div className="lab-sponsor">
              <strong>{sponsor&&!sponsor.demo?'Sponsored message':'Jotcade · Sample sponsor break'}</strong><p>{sponsor?.copy??'Turn your next idea into a playable world.'}</p>
              <button className="outline" disabled={busy||seconds>0} onClick={()=>{watch('');void refresh({action:'reward',id:o.id},'Added 10 test coins.')}}>
                {seconds?'Preview · '+seconds+'s':'Claim 10 test coins'}</button>
              <button onClick={()=>watch('')}>Skip</button></div>:
              <button className="lab-link" onClick={()=>{watch(o.id);clock(5)}}><Gift/> {sponsor&&!sponsor.demo?'View sponsor message':'Watch a demo ad'} for 10 test coins</button>)}
          </article>)}
          {data.next&&<button className="outline" disabled={busy} onClick={loadMore}>Load more</button>}
        </>}
        {panel==='List'&&(!game?<p>Publish a public release first. Private drafts and unlisted games are never listed.</p>:<article>
          <label>Game<select value={game.id} onChange={e=>{select(e.target.value);setSourceId('');accept(false);enableStripe(undefined)}}>{releases.map(g=><option key={g.id} value={g.id}>{g.title} · public v{g.live?.version}{g.version!==g.live?.version?' · draft v'+g.version:''}</option>)}</select></label>
          {game.version!==game.live?.version&&<p>The title shown is from your draft v{game.version}. The public game is still on v{game.live?.version}.</p>}
          <label>Product<select value={kind} onChange={e=>{pick(e.target.value as Kind);accept(false);enableStripe(undefined)}}>{(Object.keys(editor?studioProducts:labels) as Kind[]).map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>
          {changed&&<p className="lab-tip">Your edits are private. List only from the saved public scene, or save and publish your changes first.</p>}
          {isStudioProduct(kind)&&<PickPublishedItem game={game} kind={kind} sourceId={sourceId}
            select={id=>{setSourceId(id);accept(false)}}/>}
          <label>Test coins · 0 to 1,000 in steps of 5<input type="number" min={0} max={1000} step={5} value={price} onChange={e=>charge(+e.target.value)}/></label>
          <div className="lab-stripe-setup">
            <label className="lab-confirm"><input type="checkbox" role="switch" checked={stripeEnabled} disabled={busy||!data?.stripeEnabled||!stripeEligible(price)}
              onChange={e=>{enableStripe(e.target.checked);accept(false)}}/>Offer Stripe test checkout{stripeEligible(price)?' · '+testUSD(price)+' USD':''}</label>
            <p>{!data?.stripeEnabled?'Stripe sandbox is unavailable. Saving this listing will offer test coins only.':
              stripeEligible(price)?'Buyers can choose a test card or test coins. A price of 100 coins sets the Stripe price to $1.00.':'Use a price of at least 50 coins for Stripe test checkout.'}</p>
            {stripeEnabled&&<p>Each creator, including an accepted collaborator, needs an active Stripe Connect account. Set yours up in <a className="lab-origin" href="/my-games?connect=account">Earnings &amp; payouts</a>. Coin sales remain available during setup.</p>}
          </div>
          <p>{details[kind]}</p>
          <p>The creator team earns 80% of test sales{['pass','frame','premium'].includes(kind)?' or 90% through an eligible creator link':''}. Listing again updates the price.</p>
          {kind==='premium'&&<p>{edition?'This release already has an edition from draft v'+edition+'. Listing again updates its price and checkout. Its content stays the same.':premiumReady?'The public version is the free demo. Buyers get a fixed snapshot of your latest draft. Its title and description appear in the shop.':'Save a newer draft with different gameplay, keep the free release public and set a price of at least five coins.'}</p>}
          <label className="lab-confirm"><input type="checkbox" checked={rights} onChange={e=>accept(e.target.checked)}/>
            {kind==='premium'?'I own the rights and authorize buyers to play '+(edition?'the saved edition from draft v'+edition:'draft v'+game.version+' of “'+game.title+'”')+' while this game is public. Playable scripts are visible to buyers.':
              !['frame','pass'].includes(kind)?'I own the rights and allow buyers to copy, edit and republish the selected content in their games. Resale of the pack itself is excluded.':'Enable this cosmetic on the public play page.'}</label>
          <button className="primary" disabled={!rights||busy||isStudioProduct(kind)&&!source||price<0||price>1000||!!(price%5)||kind==='premium'&&!premiumReady}
            onClick={()=>{accept(false);void refresh({action:'list',id:game.id,version:game.live?.version,kind,price,license:true,...(isStudioProduct(kind)&&kind!=='scene'?{node:sourceId}:{}),...(stripeEnabled?{stripe:true}:{}),...(kind==='premium'?{shareDraft:true,draftVersion:edition??game.version}:{})},'Listing saved. Check Browse.')}}>List on staging</button>
        </article>)}
        {data&&panel==='Earnings'&&<>
          {data.stripeSales&&<StripeEarnings sales={data.stripeSales}/>}
          <h3>{due} test coins {data.settlementPaused?'on hold':'available'}</h3>
          {data.settlementPaused&&<p>Settlement is paused while a game or a partner refund is under review. You can still respond to refund requests.</p>}
          <p>{data.wallet.earned} earned · {data.wallet.paid} settled</p>
          {data.shares.map(s=><article key={s.id}><small>Partner income · @{s.owner} · {labels[s.kind]} · v{s.version}</small>
            <h3>{s.title}</h3><p>{s.orders} orders · {s.earned} test coins to you</p></article>)}
          {data.cases.map(c=><article key={c.id}><small>Open refund request · {labels[c.kind]}</small>
            <h3>{c.reason}</h3><p>{c.stripe?testUSD(c.gross)+' USD · Stripe sandbox':c.gross+' test coins'} · A refund reverses all original creator shares.</p>
            <div className="lab-actions"><button disabled={busy} className="outline" onClick={()=>refresh({action:'resolve',id:c.id,refund:false},'Request declined.')}>Decline request</button>
              <button disabled={busy} className="primary" onClick={()=>refresh({action:'resolve',id:c.id,refund:true},c.stripe?'Refund requested. Check Stripe test earnings.':'Purchase refunded.')}>
                {c.stripe?'Refund '+testUSD(c.gross)+' via Stripe':'Refund '+c.gross+' coins'}</button></div>
          </article>)}
          <button className="outline" disabled={busy||!!data.settlementPaused||!!data.cases.length||due<=0} onClick={()=>refresh({action:'settle',amount:due},'Test payout recorded. No money was transferred.')}>Simulate payout</button>
          {data.sales.map(s=><article key={s.id}><small>{labels[s.kind]} · v{s.version} · {s.price} coins</small>
            <h3>{s.title}</h3><p>{s.plays} game {s.plays===1?'start':'starts'} · {s.visitors} store {s.visitors===1?'visitor':'visitors'} · {s.repeatVisits} returned after 24h</p>
            <SaleNotice sale={s} busy={busy} relist={relist(s)}/>
            {!!s.stripe&&<small>Test coin sales</small>}
            <p>{s.sales} {s.sales===1?'sale':'sales'} · {s.gross} gross · {s.net} to you · {s.shared} to partners · {s.gross-s.net-s.shared} to platform</p>
            {s.channel&&<p>{s.direct} creator-link sales · {s.sales-s.direct} standard sales</p>}
            {s.price>0&&<p>Button test · Buy {s.visitors>s.viewsB?(s.sales-s.salesB)+'/'+(s.visitors-s.viewsB):'—'} · Unlock {s.viewsB?s.salesB+'/'+s.viewsB:'—'}</p>}
            {s.slug&&<><p className="lab-tip"><b>Next step</b> {revenueTip(s)}</p>
              <MarketCalculator price={s.price} visitors={s.visitors} sales={s.sales} linked={!!s.channel} premium={s.kind==='premium'}
                team={data.teams.find(t=>t.offer===s.id)}
                review={reviewSale(s,'Review your simulated price. Confirm the terms and list again to save it.')}/>
              {s.channel&&<Campaign slug={s.slug} token={s.channel}/>}
              <InvitePartner team={data.teams.find(t=>t.offer===s.id)} id={s.id} busy={busy} refresh={refresh}/></>}
            {s.active?<button disabled={busy} className="outline" onClick={()=>refresh({action:'hide',id:s.id},'Removed from sale.')}>Stop listing</button>:<b>Inactive</b>}
          </article>)}
        </>}
      </section>
    </Modal></StoreLayer>}
  </>
}
