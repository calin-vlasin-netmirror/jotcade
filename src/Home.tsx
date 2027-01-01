import {LanguageChoice} from './i18n/LanguageChoice'
import {tr} from './i18n/translate'
import { commerceOpen, demoPath, hostedProduction } from './deploymentTarget'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ArrowRight, Dices, Menu, X, Save, Library, Sparkles, Box, Compass, CircleHelp,
  Undo2, WandSparkles, Layers, Share2, PencilLine, ChevronDown, Play, LayoutGrid, Store, Trophy } from 'lucide-react'
import { api, hosted, refused, type Project } from './projects'
import { examples, worlds, worldGame, type Game } from './catalog'
import type { RatingSummary } from './reviewTypes'
import { Brand, Modal, playIcon } from './ui'
import {GameLibrary} from './GameLibrary'
import {FormatStrip} from './kits/FormatStrip'
import {catalogPath} from './creatorBrowse'
import {LegalLinks} from './legal/Links'
import {homeBuild,openStudio} from './studioHandoff'
import {coins,complexQuote,gameCeiling,gameStart,heldNote,quoteFor,type Funds} from './coins'
import {CoinQuote} from './CoinQuote'
import {SizeChoice} from './SizeChoice'
import type {complexityOf} from './complexity'
import {noticeHandles} from './director/noticeHandles'
import type {BuildRecord} from './director/jobs'
import './home.css'
import './catalog-access.css'

const Account=lazy(()=>import('./Account').then(m=>({default:m.Account})))
const ExploreAccount=lazy(()=>import('./PlayerAccount').then(m=>({default:m.ExploreAccount})))
const Create=lazy(()=>import('./Create').then(m=>({default:m.Create})))
const Player=lazy(()=>import('./Player').then(m=>({default:m.Player})))
const CreatorPlans=lazy(()=>import('./CreatorPlans').then(m=>({default:m.CreatorPlans})))

type Panel = 'How it works' | 'Log in' | 'Sign up' | 'Pricing' | 'Create game'
const draftKey = 'jotcade.idea'
const ideas = [
  ...(hosted ? [
    'Fly a tiny spaceship through an asteroid field. Collect five stars to win.',
    'Race through a 3D canyon in a neon hovercar. Beat the clock and avoid the rocks.',
    'Push two crates onto glowing flowers in a garden puzzle. Tap Action to reset.',
    'Move a paddle left and right to catch falling gems. Win at ten gems, lose after three misses.',
  ] : []),
  ...examples.map(item => item.prompt),
]
const forChild='Make a calm 2D game for a 5-year-old who loves dinosaurs. Guide a little dinosaur with the arrows or a finger and collect ten eggs. Nothing can hurt it, and pictures show what to do.'
type Mode = 'world' | 'runner' | '3d'
const formatKey='jotcade.homeFormat'
function savedFormat():Mode|undefined {
  try {
    const value=sessionStorage.getItem(formatKey)
    if(hosted && (value==='world'||value==='runner'||value==='3d')) return value
  } catch { /* Optional tab preference */ }
}
const formats=[['','Auto'],['world','2D game'],['3d','3D game'],['runner','Runner']] as const
function draft() {
  try { return sessionStorage.getItem(draftKey) ?? '' }
  catch { return '' }
}

function Header({ open, owner, admin, logout, explore }: { explore:boolean; open: (panel: Panel) => void; owner?: string; admin:boolean; logout:()=>void }) {
  const [expanded, setExpanded] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!expanded) return
    function close() {
      setExpanded(false)
      button.current?.focus()
    }
    function outside(event: PointerEvent | FocusEvent) {
      const target = event.target
      if (target instanceof Node && !nav.current?.contains(target) && !button.current?.contains(target))
        setExpanded(false)
    }
    const desktop = matchMedia('(min-width: 1041px)')
    const dismiss = () => setExpanded(false)
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) close() }
    desktop.addEventListener('change', dismiss)
    document.addEventListener('focusin', outside)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      desktop.removeEventListener('change', dismiss)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [expanded])
  const show = (panel: Panel) => {
    if (expanded) button.current?.focus()
    setExpanded(false)
    open(panel)
  }
  const links = <>
    <a href="/" aria-current={explore?undefined:'page'}><WandSparkles aria-hidden/>Create</a>
    <a href="/explore" aria-current={explore?'page':undefined}><Compass aria-hidden/>Explore</a>
    <a href="/kits"><LayoutGrid aria-hidden/>Formats</a>
    {commerceOpen&&<a href="/market"><Store aria-hidden/>Market</a>}{hosted&&<a href="/campaigns"><Trophy aria-hidden/>Contests</a>}
    {hosted && <a href="/studio/new"><Layers aria-hidden/>Studio</a>}
    {owner && <a href="/dashboard">Dashboard</a>}
    {admin && owner && <a href="/admin">Super Admin</a>}
    {!hostedProduction && <button onClick={() => show('Pricing')}>Pricing</button>}
  </>
  return <header className="top home-nav">
    <Brand />
    <nav className="wide-nav" aria-label="Main">{links}</nav>
    <div className="nav-end">
      <button className="nav-help" onClick={()=>show('How it works')} aria-label="How it works">
        <CircleHelp/><span>How it works</span>
      </button>
      {owner ? <>
        <a className="login library" href="/my-games"><Library/>My Games</a>
        <button className="signup outline" onClick={logout}>Log out</button>
      </> : <>
        <button className="login" onClick={() => show('Log in')}>Log in</button>
        <button className="signup primary" onClick={() => show('Sign up')}>Sign up</button>
      </>}
    </div>
    <button className="icon menu" aria-label="Menu" ref={button} aria-expanded={expanded}
      aria-controls={expanded ? 'phone-nav' : undefined} onClick={event=>{
        setExpanded(!expanded)
        if(!expanded&&event.detail===0)requestAnimationFrame(()=>nav.current?.querySelector('a')?.focus())
      }}>
      {expanded ? <X /> : <Menu />}
    </button>
    {expanded && <nav ref={nav} id="phone-nav" aria-label="Mobile" onKeyDown={event=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.defaultPrevented)return
      const items=Array.from(event.currentTarget.querySelectorAll<HTMLElement>('a,button'))
      const index=items.indexOf(event.target as HTMLElement)
      const next=event.key==='ArrowDown'?index+1:event.key==='ArrowUp'?index-1:
        event.key==='Home'?0:event.key==='End'?items.length-1:undefined
      if(next===undefined)return
      event.preventDefault()
      items[(next+items.length)%items.length]?.focus()
    }}>
      {links}
      <button onClick={()=>show('How it works')}><CircleHelp/>How it works</button>
      {owner ? <button onClick={logout}>Log out</button> : <button onClick={()=>show('Sign up')}>Sign up</button>}
    </nav>}
  </header>
}

function Guide({begin}:{begin:()=>void}){
  const steps=hosted?[
    [PencilLine,'Describe the game','Start with the player, the controls and a goal. Leave the format on Auto if you’re unsure.'],
    [WandSparkles,'Build a private draft','Open Creative Studio and sign in. Use Send to explore ideas or Generate game to make a playable version.'],
    [Play,'Play and refine','Try Preview. Ask for one change at a time and apply the ones you like. Each saved version is available in Versions.'],
    [Share2,'Share when ready','Choose Publish and share an unlisted link with friends, or list the game in Explore. Anyone with the link can play.'],
  ] as const:[
    [PencilLine,'Start with an idea','Choose Surprise me for an example or type your own idea for a rooftop runner.'],
    [WandSparkles,'Pick the rules','Choose the speed, jumps and gaps. Preview settings lets you try a round for free.'],
    [Play,'Test your run','Jump with Space or tap the screen. Use Back to return to your idea.'],
  ] as const
  return <>
    <ol className="quick-guide">{steps.map(([Icon,title,body])=><li key={title}><span><Icon/></span><div><strong>{title}</strong><p>{body}</p></div></li>)}</ol>
    <button className="primary" onClick={begin}>Start with an idea <ArrowRight/></button>
  </>
}

export function Home({ explore }: { explore: boolean }) {
  const [idea, setIdea] = useState(draft)
  const [engine, selectEngine] = useState<Mode|undefined>(savedFormat)
  const setEngine=(mode?:Mode)=>{
    selectEngine(mode)
    try { if(mode)sessionStorage.setItem(formatKey,mode); else sessionStorage.removeItem(formatKey) }
    catch { /* Optional tab preference */ }
  }
  const [panel, setPanel] = useState<Panel>()
  const [preview, setPreview] = useState<Game>()
  const [owner, setOwner] = useState<string>()
  const [funds,setFunds]=useState<Funds>()
  // Start a build right from this page: invited testers, and creators with enough coins.
  const developer=!!funds&&(!!funds.unlimited||(funds.coins??0)+(funds.held??0)>=gameStart('simple'))
  const [sizeOf,setSizeOf]=useState<typeof complexityOf>()
  const [starting,setStarting]=useState(false)
  const [started,setStarted]=useState('')
  const [startError,setStartError]=useState('')
  /** How often the server said no to a start. Each time, the coins are read again, because there can be fewer than this page knew. */
  const [refusals,setRefusals]=useState(0),[retryable,setRetryable]=useState(false)
  const submitting=useRef(false)
  const [admin, setAdmin] = useState(false)
  const [loading,setLoading]=useState(hosted&&explore)
  const [attempt,retry]=useState(0)
  const [blocked,setBlocked]=useState(false)
  const [previous,remember]=useState<{idea:string;engine?:Mode}>()
  const [published, setPublished] = useState<Game[]>([])
  const [ratings, setRatings] = useState<Record<string,RatingSummary>>()
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)
  const [resumeCreate, setResumeCreate] = useState(false)
  useEffect(() => {
    if (!hosted) return
    let current = true
    if (explore) {
      api<{games:Game[];builtinRatings?:Record<string,RatingSummary>}>(catalogPath(location.search)).then(r => {
        if (current) { setPublished(r.games); setRatings(r.builtinRatings ?? {}) }
      })
        .catch(() => { if(current)setNotice('Community games could not load. You can still play the demos.') })
        .finally(()=>{if(current)setLoading(false)})
    } else {
      api<{username:string|null;owner?:boolean}>('/api/session').then(r => {
        if (current) { setOwner(r.username ?? undefined); setAdmin(!!r.owner) }
      })
        .catch(() => { if(current)setNotice('Could not check your account.') })
    }
    return () => { current = false }
  },[explore,attempt])
  useEffect(()=>{
    if(import.meta.env.MODE!=='staging'||!owner||explore)return
    let active=true
    void Promise.all([api<{enabled:boolean}&Funds>('/api/preview'),import('./complexity')]).then(([r,size])=>{
      if(!active)return
      setSizeOf(()=>size.complexityOf);setFunds(r.enabled?r:undefined)
    }).catch(()=>{/* The normal creation and Studio actions remain available. */})
    return ()=>{active=false}
  },[owner,explore,refusals])
  // What paintings in progress hold comes back by itself.
  const held=!!funds?.held
  useEffect(()=>{
    if(!held)return
    const timer=setInterval(()=>{if(!document.hidden)setRefusals(n=>n+1)},20_000)
    return ()=>clearInterval(timer)
  },[held])
  const build=developer&&owner&&sizeOf&&(!startError||retryable)&&!started&&homeBuild(idea,engine)
  const [complex,setComplex]=useState(false)
  const auto=build&&funds?quoteFor(sizeOf(idea),funds,true):undefined
  const large=build&&funds?complexQuote(funds,true):undefined
  const quote=complex?large:auto,wait=!!quote&&!!heldNote(quote.start,quote.have,quote.held)&&!quote.tier
  async function start(){
    if(!build||!owner||submitting.current||wait)return
    const thread=crypto.randomUUID()
    const handles=noticeHandles(owner,thread)
    // Submit only from the explicit action here. Opening, duplicating or
    // reloading the resulting Studio URL can only read an existing build.
    try{sessionStorage.setItem(handles.key,'')}catch{setBlocked(true);return}
    submitting.current=true
    setStarting(true)
    setStartError('')
    try{
      const result=await api<{build:BuildRecord}>('/api/builds',{...build,chatThread:thread,chatCursor:0,...(complex?{size:'complex'}:{}),
        ...(quote?.have!==undefined&&quote.tier?{coins:gameCeiling(quote.tier)}:{})})
      handles.save(result.build.id,true)
      setComplex(false)
      const href='/studio#thread='+thread+'&preview=1'
      if(!document.hidden){location.assign(href);return}
      setStarted(href)
      setStarting(false)
      submitting.current=false
    }catch(error){
      // Only after a clear no can the same button try again.
      const no=refused(error)
      setRetryable(no)
      if(no)setRefusals(n=>n+1)
      setStartError((error instanceof Error?error.message:'Could not confirm the build.')+(no?'':' Check My builds in Studio before trying again.'))
      setStarting(false)
      submitting.current=false
    }
  }
  const field = useRef<HTMLTextAreaElement>(null)
  const update = (value: string) => {
    setBlocked(false)
    setStartError('')
    setStarted('')
    setIdea(value)
    try { sessionStorage.setItem(draftKey, value) } catch { /* In-memory draft still works. */ }
  }
  const fillExample=(value:string,mode?:Mode)=>{
    if(idea.trim()&&!previous)remember({idea,engine})
    update(value)
    setEngine(mode)
    field.current?.focus()
  }
  const surprise = () => {
    const eligible=(engine==='runner'?examples.map(e=>e.prompt):engine==='3d'?
      ['A 3D maze inside a research lab. Collect two keys and avoid patrolling robots.', 'Fly over a mountain forest in 3D and steer through ten golden gates.']:
      engine==='world'?ideas.filter(s=>!s.includes('3D')):ideas).map(tr)
    fillExample(eligible[idea===''&&!hosted?1:(eligible.indexOf(idea)+1)%eligible.length],engine)
  }
  const close = () => { setPanel(undefined); setResumeCreate(false) }
  const logout = async () => {
    try {
      await api('/api/logout', {})
      try { sessionStorage.removeItem(draftKey); sessionStorage.removeItem(formatKey) } catch { /* Storage is optional. */ }
      location.replace('/')
    } catch (e) { setNotice((e as Error).message) }
  }
  const save = async () => {
    if (!preview || saving) return
    setSaving(true)
    setNotice('')
    try {
      const result = await api<{game:Project}>('/api/games', {draft: {
        title:worldGame(preview.config)?preview.config.title:'My rooftop run', description:preview.description,
        config:preview.config, prompt:worlds.some(item=>item.config===preview.config)?'':idea.trim(), art:preview.art,
      }})
      location.assign('/studio/'+result.game.id)
    } catch (e) { setNotice((e as Error).message); setSaving(false) }
  }
  const auth = hosted && (panel === 'Log in' || panel === 'Sign up') && <Account initial={panel}
    close={close} done={name=>{
      setOwner(name)
      if (!preview) void api<{owner?:boolean}>('/api/session').then(r=>setAdmin(!!r.owner)).catch(()=>setAdmin(false))
      setNotice('')
      close()
      if (preview) void save()
      else if (resumeCreate) setPanel('Create game')
    }}/>
  if (preview) return <Suspense fallback={<div className="opening-game"><p role="status">Loading game…</p>
    <button className="outline" onClick={()=>setPreview(undefined)}>Back to idea</button></div>}>
    <Player game={preview} onExit={() => { setPreview(undefined); setNotice('') }}
      save={hosted && <>
        {preview.generation && <small role="status">
          {preview.generation.unlimited ? 'Test mode · OpenAI usage tracked' :
            preview.generation.coins ? <>{coins(preview.generation.coins.used)} used · {preview.generation.coins.left.toLocaleString('en')} left</> :
            <>1 credit used · {preview.generation.personalRemaining} left today</>}
          {preview.generation.costMicros !== undefined && !preview.generation.coins && ' · Est. $' + (preview.generation.costMicros / 1e6).toFixed(6)}
        </small>}
        <button className="outline" disabled={saving} onClick={()=>owner ? void save() : setPanel('Log in')}>
          <Save/>{saving ? 'Saving…' : 'Save game'}</button>
        {notice && <p role="alert">{notice}</p>}
      </>}/>
    <Suspense fallback={<p role="status">Opening account…</p>}>{auth}</Suspense>
  </Suspense>
  return <div className="page landing">
    <a className="catalog-skip" href="#main-content">Skip to content</a>
    {hosted && explore ? <header className="top home-nav explore-nav"><Brand/>
        <a className="explore-create" href="/"><WandSparkles aria-hidden/>Create</a>
        <Suspense fallback={<span className="account-badge" aria-busy="true">Account</span>}><ExploreAccount/></Suspense></header>
      : <Header explore={explore} open={setPanel} owner={owner} admin={admin} logout={logout} />}
    <main id="main-content" tabIndex={-1}>
      {notice && <div role="alert" className="home-notice"><p>{notice}</p>
        <button className="outline" onClick={()=>{setNotice('');setLoading(explore);retry(n=>n+1)}}>Try again</button></div>}
      {!explore && <section className="hero" aria-label={hosted?'Build a 2D or 3D game':'Build a runner'}>
        <picture className="hero-art">
          <source media="(max-width: 760px)" srcSet="/brand/orbit-sm.webp"/>
          <img alt="" width="2000" height="1125" fetchPriority="high" src="/brand/orbit.webp"/>
        </picture>
        <div className="copy">
          <h1>Turn your idea<br/><span>into a game.</span></h1>
          <p>{hosted?'Describe a 2D or 3D game. Build it with AI and share a playable link.':'Customize a rooftop runner and play it right in your browser.'}</p>
          <form className="composer" onSubmit={event=>{
            event.preventDefault()
            if(starting)return
            if(started){location.assign(started);return}
            if(build){void start();return}
            if(developer&&idea.trim()){setBlocked(!openStudio(idea,engine));return}
            if (!idea.trim()) update(engine==='3d'?'A 3D maze with two keys, a locked exit and patrolling robots.':engine==='runner'?examples[0].prompt:ideas[0])
            setPanel('Create game')
          }}>
            <textarea ref={field} aria-label="Game idea" placeholder={hosted?'Describe your game idea…':'Describe your rooftop run…'}
              maxLength={hosted?2400:500} rows={2} value={idea} disabled={starting} onChange={e=>{remember(undefined);update(e.target.value)}}
              onKeyDown={e=>{
                if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){
                  e.preventDefault()
                  if(hosted&&idea.trim()&&(e.ctrlKey||e.metaKey)){
                    setBlocked(!openStudio(idea,engine))
                    return
                  }
                  e.currentTarget.form?.requestSubmit()
                }
              }}/>
            {blocked&&<p className="handoff-alert" role="alert">Copy your idea, then open <a href="/studio">Studio</a> and paste it there. Your browser blocked the transfer.</p>}
            {startError&&<p className="handoff-alert" role="alert">{startError}</p>}
            {started&&<p role="status">Your build is running in the background.</p>}
            {!starting&&(previous||hosted&&idea.trim()||idea.length>300)&&<div className="prompt-tools">
              {previous&&<button type="button" onClick={()=>{
                update(previous.idea);setEngine(previous.engine);remember(undefined);field.current?.focus()
              }}><Undo2 aria-hidden/>Undo example</button>}
              {hosted&&!!idea.trim()&&(!developer||build)&&<button type="button" onClick={()=>setBlocked(!openStudio(idea,engine))}
                title="Ctrl or ⌘ + Enter" aria-keyshortcuts="Control+Enter Meta+Enter">Open in Studio <ArrowRight aria-hidden/></button>}
              {developer&&!!idea.trim()&&<button type="button" onClick={()=>setPanel('Create game')}>More options</button>}
              <span>{idea.length} / {hosted?2400:500}</span>
            </div>}
            <div className="actions">
              {hosted&&<label className="home-format">{engine==='3d'?<Box/>:<Layers/>}
                {formats.find(f=>f[0]===(engine??''))?.[1]}<ChevronDown/>
                <select disabled={starting} aria-label="Preferred game format" value={engine??''} onChange={e=>setEngine(e.target.value ? e.target.value as Mode : undefined)}>
                  {formats.map(([key,name])=><option value={key} key={key}>{name}</option>)}
                </select>
              </label>}
              <button className="surprise" type="button" disabled={starting} onClick={surprise} aria-label="Surprise me" title="Fill in an example idea"><Dices/><span>Surprise me</span></button>
              <button key={build?'build':'open'} className="primary" type="submit" disabled={starting||wait} aria-describedby={build?'home-cost':undefined}
                title={build?'Enter to build · Ctrl or ⌘ + Enter to review in Studio':hosted?'Enter to review · Ctrl or ⌘ + Enter for Studio':undefined}>
                <Sparkles/>{starting?'Starting…':started?'View build':build?'Build game':developer&&idea.trim()?'Open in Studio':'Create game'}</button>
            </div>
            {auto&&large&&<SizeChoice auto={auto} complex={large} chosen={complex} choose={setComplex} disabled={starting}/>}
            {build&&<div id="home-cost">{quote&&<CoinQuote quote={quote}/>}
              <small>{quote?.have===undefined?'AI Developer · Multiple paid requests. Tests and repairs run in the background.':'Tests and repairs are included and run in the background.'}</small></div>}
          </form>
          <div className="idea-shortcuts">
            <span>Try</span>
            {(hosted?[
              ['Platformer','Make a 2D platformer where a little fox double jumps over rooftops to collect lanterns.','world'],
              ['3D racing','Race a hovercar through a 3D canyon. Steer through gates to reach the finish in 60 seconds.','3d'],
              ['Puzzle',ideas[2],'world'],
              ['FPS maze','Explore a 3D first-person maze. Find the key, unlock the door and sneak past two guards.','3d'],
            ]:[['Slow run',ideas[1]],['Double jump',ideas[2]],['Speed run',ideas[3]]]).map(([name,prompt,mode])=>
              <button key={name} type="button" disabled={starting} onClick={()=>fillExample(tr(prompt),mode as Mode)}>{name}</button>)}
          </div>
          {hosted&&<div className="home-try" role="group" aria-label="Free playground">
            <a href="/try" aria-label="Remix a 3D game with Northlight Keeper"><Box aria-hidden="true"/>Remix 3D</a>
            <a href="/try#pearl" aria-label="Remix a 2D game with Pearlbound"><Layers aria-hidden="true"/>Remix 2D</a>
            <span>No account needed</span>
          </div>}
        </div>
      </section>}
      {hosted&&owner&&!explore&&<a href="/explore?view=personal" className="dc-personal">For you · Favorites and creators you follow <ArrowRight/></a>}
      {!explore&&<FormatStrip child={()=>fillExample(tr(forChild),'world')}/>}
      <GameLibrary {...{explore,published,ratings,loading}}/>
    </main>
    <footer className="home-footer">
      <Brand/>
      <div>{explore?<a href="/">Create a game <ArrowRight/></a>:<button onClick={()=>setPanel('How it works')}><CircleHelp/>Quick guide</button>}
        <a href={explore&&hosted?'/library':'/explore'}>{explore&&hosted?'My Library':'Explore games'}</a>
        <LegalLinks/>
        <LanguageChoice/>
      </div>
    </footer>
    <Suspense fallback={<Modal title="Opening…" close={close}><p role="status">Loading tools…</p></Modal>}>
    {auth || (panel === 'Create game' ? <Create idea={idea} updateIdea={value=>{remember(undefined);update(value)}} close={close} engine={engine} choose={setEngine}
      signIn={hosted && !owner ? () => { setResumeCreate(true); setPanel('Log in') } : undefined}
      play={game => { close(); setPreview(game); window.scrollTo(0, 0) }} /> :
      panel && <Modal title={panel} close={close}>
        {panel==='How it works'?<Guide begin={()=>{close();requestAnimationFrame(()=>field.current?.focus())}}/>:<>
          {panel === 'Pricing' ?
            hosted&&!hostedProduction?<Suspense fallback={<p role="status">Loading plans…</p>}><CreatorPlans summary/></Suspense>:<p>Anyone can play for free. Customize a runner for free with Preview settings.</p> :
            <p>Accounts are available on the hosted site. You can play and customize a runner as a guest. Your idea stays in this tab.</p>}
          <a className="primary" href={demoPath}>{playIcon}Play demo</a>
          <button className="outline" onClick={close}>Go back</button>
        </>}
      </Modal>)}
    </Suspense>
  </div>
}
