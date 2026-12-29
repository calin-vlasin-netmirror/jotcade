import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties,type FormEvent} from 'react'
import {ArrowUpRight,CalendarClock,Flag,Gift,Share2,Trophy,Users} from 'lucide-react'
import FreePlayer from '../creative/free/FreePlayer'
import {controlGuide} from '../creative/free/controlGuide'
import {creativeWorld} from '../creative/world'
import {WorldArt} from '../game2d/WorldArt'
import {useArtwork} from '../loadArtwork'
import {readableOn} from './colors'
import type {BoardRow,PublicContest} from './spec'
import {spoken,when,words} from './words'
import '../home.css'
import '../site/site.css'
import './contest.css'

type Standing={name:string;best:number|null;place:number|null}
type Result={score:number;board:BoardRow[];me:Standing|null;place?:number;player?:string}
/** Contest calls carry no cookies, so the page works the same inside another site. */
async function call<T>(slug:string,body?:object,keepalive=false):Promise<T>{
  let response:Response
  try{
    response=await fetch('/api/c/'+slug,{credentials:'omit',cache:'no-store',redirect:'error',keepalive,signal:AbortSignal.timeout(20000),
      ...(body&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})
  }catch{throw new Error('Connection lost. Check your connection and try again.')}
  const data=await response.json().catch(()=>null)
  if(!response.ok||!data)throw Object.assign(new Error(data?.error??'Unavailable.'),{status:response.status})
  return data as T
}
const key=(slug:string)=>'jotcade.contest.'+slug
function remembered(slug:string){try{return localStorage.getItem(key(slug))??undefined}catch{return undefined}}
function remember(slug:string,player?:string){
  try{if(player)localStorage.setItem(key(slug),player);else localStorage.removeItem(key(slug))}catch{/* The entry then lasts until this page closes. */}
}
// Chosen here, so an entry whose answer got lost still belongs to this device.
const secret=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=/g,'')
// The server keeps a checked round for two hours. Leave some time to fill in the form.
const nameTime=110*60000
const browserLanguage=()=>navigator.language.startsWith('ro')?'ro' as const:'en' as const

export default function ContestPage({slug,embedded=false}:{slug:string;embedded?:boolean}){
  const [contest,setContest]=useState<PublicContest>()
  const [error,setError]=useState('')
  const [gone,setGone]=useState(false)
  const [removed,setRemoved]=useState(false)
  // Resolves to false when it is worth trying again.
  const load=useCallback(()=>{
    setError('')
    return call<PublicContest>(slug).then(c=>{
      setContest(c);setGone(false);document.title=c.settings.name+' · '+c.settings.organiser;document.documentElement.lang=c.settings.language
      return true
    }).catch((e:Error&{status?:number})=>{
      const missing=e.status===404
      if(missing)setContest(undefined)
      setGone(missing);setError(e.message)
      return missing
    })
  },[slug])
  useEffect(()=>{void load()},[load])
  const t=words[contest?.settings.language??browserLanguage()]
  if(contest)return <Contest contest={contest} embedded={embedded} reload={load}/>
  const player=gone?remembered(slug):undefined
  return <main className="missing"><h1>{gone?t.missing:error?spoken(error,browserLanguage()):t.loading}</h1>
    {gone?<p>{removed?t.left:t.missingNote}</p>:error&&<button className="primary" onClick={()=>void load()}>{t.retry}</button>}
    {player&&<><p>{t.stillIn}</p><Leave language={browserLanguage()} slug={slug} player={player} done={()=>{remember(slug);setRemoved(true)}}/></>}</main>
}

function Contest({contest,embedded,reload}:{contest:PublicContest;embedded:boolean;reload:()=>Promise<boolean>}){
  const {settings,game,slug,status}=contest
  const language=settings.language,t=words[language]
  const [player,setPlayer]=useState(()=>remembered(slug))
  const [me,setMe]=useState<Standing|null>(null)
  const [board,setBoard]=useState(contest.board)
  // People who joined or left on this page since it was loaded.
  const [extra,setExtra]=useState(0)
  const [ticket,setTicket]=useState('')
  const [phase,setPhase]=useState<'idle'|'starting'|'playing'|'checking'|'done'>('idle')
  const [result,setResult]=useState<Result>()
  // Best verified round that has no name yet. Another round does not lose it.
  const [unsaved,keep]=useState<{ticket:string;score:number;until:number}>()
  const [error,setError]=useState('')
  const [note,setNote]=useState('')
  const answers=useRef(0),tape=useRef(''),panel=useRef<HTMLDivElement>(null)
  const artwork=useArtwork(game.artwork)
  const [world,guide]=useMemo(()=>[creativeWorld(game.project),controlGuide(game.project)],[game.project])
  const live=status==='live'
  // A loaded contest brings the current board, for example the final one after closing.
  useEffect(()=>{
    setBoard(contest.board);setExtra(0)
    if(!player)return
    const asked=answers.current
    call<{me:Standing|null;board:BoardRow[]}>(slug,{action:'me',player}).then(r=>{
      // A round finished in the meantime already brought a newer standing.
      if(asked!==answers.current)return
      setBoard(r.board)
      if(r.me)setMe(r.me)
      else{remember(slug);setPlayer(undefined);setMe(null)}
    }).catch(()=>{/* The page still works without the previous standing. */})
  // Only when a contest was loaded. Later results already carry the standing.
  },[contest])
  // Open and close at the right moment without a manual reload. A phone that
  // just woke up may be offline, so a failed attempt is repeated.
  useEffect(()=>{
    const next=status==='scheduled'?settings.opens:status==='live'?settings.closes:0
    if(!next)return
    const due=Date.now()+Math.max(1000,next-contest.now+800)
    let timer=0,busy=false,stopped=false
    const check=()=>{
      clearTimeout(timer)
      if(stopped||busy)return
      const wait=due-Date.now()
      if(wait>0){timer=window.setTimeout(check,Math.min(wait,2**31-1));return}
      busy=true
      void reload().then(ok=>{busy=false;if(!ok&&!stopped)timer=window.setTimeout(check,5000)})
    }
    check()
    document.addEventListener('visibilitychange',check)
    window.addEventListener('online',check)
    return ()=>{
      stopped=true;clearTimeout(timer)
      document.removeEventListener('visibilitychange',check)
      window.removeEventListener('online',check)
    }
  },[contest,status,settings,reload])
  const fail=(e:unknown)=>setError(spoken((e as Error).message,language))
  async function start(){
    if(phase==='starting'||phase==='checking')return
    setPhase('starting');setError('');setNote('');setResult(undefined)
    try{
      // The server clock starts first, so a slow connection never invalidates a round.
      const next=await call<{ticket:string}>(slug,{action:'start'})
      tape.current='';setTicket(next.ticket);setPhase('playing')
    }catch(e){setTicket('');setPhase('idle');fail(e)}
  }
  async function submit(){
    setPhase('checking');setError('')
    try{
      const r=await call<Result>(slug,{action:'finish',ticket,tape:tape.current,...(player&&{player})})
      answers.current++
      setResult(r);setBoard(r.board)
      if(r.me)setMe(r.me)
      else if(!unsaved||r.score>unsaved.score||unsaved.until<Date.now())keep({ticket,score:r.score,until:Date.now()+nameTime})
      setPhase('done')
      requestAnimationFrame(()=>panel.current?.scrollIntoView({block:'nearest',behavior:'smooth'}))
    }catch(e){setPhase('playing');fail(e)}
  }
  async function share(){
    const url=location.origin+'/c/'+slug
    if(navigator.share&&matchMedia('(pointer:coarse)').matches)try{
      await navigator.share({title:settings.name,url})
      return
    }catch(e){
      // Closing the share sheet is not an error. Another site can forbid the sheet.
      if((e as Error).name==='AbortError')return
    }
    // Without clipboard access the link is shown, ready to select.
    await navigator.clipboard.writeText(url).then(()=>setNote(t.copied),()=>setNote(url))
  }
  const accent={'--accent':settings.accent,'--on-accent':readableOn(settings.accent)} as CSSProperties
  const finished=phase==='playing'&&!!error
  const away=!error&&phase!=='idle'&&phase!=='done'
  return <main className="site contest" lang={language} style={accent} data-embedded={embedded}>
    <header className="contest-head">
      <div><h1>{settings.name}</h1><p>{t.by} {settings.organiser}</p></div>
      <button type="button" className="outline" onClick={()=>void share()}><Share2 aria-hidden/>{t.share}</button>
    </header>
    <div className="contest-facts">
      {settings.prize&&<span><Gift aria-hidden/><b>{t.prize}</b> {settings.prize}</span>}
      <span><CalendarClock aria-hidden/>{status==='ended'?t.ended:<><b>{status==='scheduled'?t.opens:t.closes}</b> {when(status==='scheduled'?settings.opens:settings.closes,language)}</>}</span>
      <span><Users aria-hidden/>{t.players(Math.max(0,contest.players+extra))}</span>
    </div>
    <div className="contest-body">
      <section className="contest-game" aria-label={game.title}>
        {ticket&&phase!=='idle'&&artwork?<FreePlayer key={ticket} project={game.project} guide={guide} artwork={artwork} language={language}
          onSave={next=>{tape.current=next}} onFinish={()=>void submit()} onRestart={()=>void start()}/>:
          <div className="contest-poster"><WorldArt spec={world} artwork={game.artwork} language={language}/>
            {live?<button type="button" className="primary" disabled={phase==='starting'||!artwork} onClick={()=>void start()}>{phase==='starting'?t.starting:t.play}</button>:
              <p>{status==='ended'?t.ended:t.soon}</p>}</div>}
        <div ref={panel} className="contest-result" aria-live="polite">
          {phase==='checking'&&<p>{t.checking}</p>}
          {error&&<p className="site-error" role="alert">{error}{finished&&<> <button type="button" className="outline" onClick={()=>void submit()}>{t.retry}</button></>}</p>}
          {note&&<p className="site-note">{note}</p>}
          {phase==='done'&&result&&<p className="contest-score">{t.score} <strong>{result.score}</strong>
            {!result.me&&settings.board&&<span>{t.would} {result.place}</span>}</p>}
          {/* The form stays in place during another round, with whatever was typed. */}
          {!me&&unsaved&&<div hidden={away}><Join contest={contest} {...unsaved} done={r=>{
            answers.current++
            keep(undefined);setError('');setExtra(n=>n+1);remember(slug,r.player);setPlayer(r.player);setResult(r);setBoard(r.board);setMe(r.me);setPhase('done')
          }} lost={message=>{keep(undefined);setError(message)}}/></div>}
        </div>
        {settings.intro&&<p className="contest-intro">{settings.intro}</p>}
        {live&&<p className="site-note">{t.howto}</p>}
        {status==='ended'&&<p className="site-note">{t.endedNote}</p>}
        {settings.buttonUrl&&settings.buttonLabel&&<a className="contest-cta" href={settings.buttonUrl} target="_blank" rel="noopener noreferrer nofollow"
          onClick={()=>void call(slug,{action:'click'},true).catch(()=>{})}>{settings.buttonLabel}<ArrowUpRight aria-hidden/></a>}
      </section>
      <aside>
        {me&&<div className="site-panel contest-me"><small>{t.signedAs}</small><b>{me.name}</b>
          <dl><div><dt>{t.best}</dt><dd>{me.best??0}</dd></div>{settings.board&&me.place&&<div><dt>{t.place}</dt><dd>{me.place}</dd></div>}</dl></div>}
        <section className="site-panel"><h2><Trophy aria-hidden/>{t.board}</h2>
          {!settings.board?<p className="site-note">{t.hiddenBoard}</p>:!board.length?<p className="site-note">{t.empty}</p>:
            <ol className="contest-board">{board.map((row,i)=><li key={i} data-you={!!row.you}>
              <span>{i+1}</span><b>{row.name}{row.you&&<small> ({t.you})</small>}</b><strong>{row.score}</strong></li>)}</ol>}
        </section>
        <details className="site-panel"><summary>{t.readRules}</summary>{contest.extended&&<p className="site-note">{t.extended(when(settings.closes,language))}</p>}<p className="contest-rules">{settings.rules}</p></details>
        <details className="site-panel"><summary>{t.details}</summary>
          <p className="site-note">{t.data(settings.organiser,settings.email!=='none')}</p>
          <p className="site-note">{t.contact}: <Contact value={settings.contact}/>{settings.privacy&&<><br/><a href={settings.privacy} target="_blank" rel="noopener noreferrer nofollow">{t.privacy}</a></>}<br/><a href="/privacy" target="_blank" rel="noopener">{t.privacy} · Jotcade</a></p>
          {player&&me&&<Leave language={language} slug={slug} player={player} done={next=>{
            remember(slug);setPlayer(undefined);setMe(null);setExtra(n=>n-1);setBoard(next);setResult(undefined);setPhase('idle');setTicket('');setNote(t.left)
          }}/>}
          <Report slug={slug} language={language}/>
        </details>
      </aside>
    </div>
    <footer className="contest-foot">
      {contest.badge&&<a href="/kits" target={embedded?'_blank':undefined} rel="noopener">{t.made} <b>Jotcade</b></a>}
      {embedded&&<a href={'/c/'+slug} target="_blank" rel="noopener">{t.open}</a>}
    </footer>
  </main>
}
const Contact=({value}:{value:string})=>value.startsWith('https://')?
  <a href={value} target="_blank" rel="noopener noreferrer nofollow">{new URL(value).hostname}</a>:<a href={'mailto:'+value}>{value}</a>

function Join({contest:{slug,settings},ticket,score,done,lost}:{contest:PublicContest;ticket:string;score:number;done:(r:Result)=>void;lost:(message:string)=>void}){
  const language=settings.language,t=words[language]
  const own=useRef('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  async function join(e:FormEvent<HTMLFormElement>){
    e.preventDefault()
    if(busy)return
    const form=new FormData(e.currentTarget)
    setBusy(true);setError('')
    try{
      // Another site can block storage. Repeating the request still needs the same secret.
      const player=remembered(slug)??(own.current||=secret())
      remember(slug,player)
      done(await call<Result>(slug,{action:'join',player,ticket,name:form.get('name'),email:form.get('email')??'',
        rules:form.has('rules'),age:form.has('age'),marketing:form.has('marketing')}))
    }catch(x){
      const message=spoken((x as Error).message,language)
      setBusy(false);setError(message)
      // The kept round is gone. The next one can be entered instead.
      if((x as {status?:number}).status===403)lost(message)
    }
  }
  return <form className="form site-panel contest-join" onSubmit={e=>void join(e)}>
    <h2>{t.saveTitle}: {score}</h2>
    <label className="field"><span className="form-label">{t.name}</span>
      <input name="name" required minLength={2} maxLength={24} autoComplete="nickname"/></label>
    {settings.email!=='none'&&<label className="field"><span className="form-label">{t.email}{settings.email==='optional'&&' ('+t.optional+')'}</span>
      <input name="email" type="email" required={settings.email==='required'} maxLength={160} autoComplete="email"/><small>{t.emailNote}</small></label>}
    <div>
      <label className="form-check"><input type="checkbox" name="rules" required/><span>{t.rules}</span></label>
      {settings.age>0&&<label className="form-check"><input type="checkbox" name="age" required/><span>{t.age(settings.age)}</span></label>}
      {settings.email!=='none'&&settings.marketing&&<label className="form-check"><input type="checkbox" name="marketing"/><span>{settings.marketing} ({t.optional})</span></label>}
    </div>
    {error&&<p className="site-error" role="alert">{error}</p>}
    <button className="primary" disabled={busy}>{busy?t.entering:t.enter}</button>
  </form>
}
function Leave({slug,player,language,done}:{slug:string;player:string;language:PublicContest['settings']['language'];done:(board:BoardRow[])=>void}){
  const t=words[language]
  const [sure,ask]=useState(false)
  const [error,setError]=useState('')
  async function leave(){
    try{
      // An entry that no longer exists needs no removal.
      await call(slug,{action:'leave',player}).catch((e:Error&{status?:number})=>{if(e.status!==404)throw e})
      done(await call<{board:BoardRow[]}>(slug,{action:'me'}).then(r=>r.board,()=>[]))
    }catch(e){setError(spoken((e as Error).message,language))}
  }
  return <div className="contest-leave">{sure?<><p>{t.leaveSure}</p><div className="site-actions">
    <button type="button" className="primary" onClick={()=>void leave()}>{t.yes}</button>
    <button type="button" className="outline" onClick={()=>ask(false)}>{t.no}</button></div></>:
    <button type="button" className="outline" onClick={()=>ask(true)}>{t.leave}</button>}
    {error&&<p className="site-error" role="alert">{error}</p>}</div>
}
function Report({slug,language}:{slug:string;language:PublicContest['settings']['language']}){
  const t=words[language]
  const [state,set]=useState<'closed'|'open'|'sent'>('closed')
  const [error,setError]=useState('')
  if(state==='sent')return <p className="site-note" role="status">{t.sent}</p>
  if(state==='closed')return <button type="button" className="contest-report" onClick={()=>set('open')}><Flag aria-hidden/>{t.report}</button>
  return <form className="form" onSubmit={e=>{
    e.preventDefault()
    call(slug,{action:'report',reason:new FormData(e.currentTarget).get('reason')}).then(()=>set('sent')).catch((x:Error)=>setError(spoken(x.message,language)))
  }}>
    <label className="field"><span className="form-label">{t.reason}</span><textarea name="reason" required minLength={5} maxLength={500}/></label>
    {error&&<p className="site-error" role="alert">{error}</p>}
    <button className="outline">{t.send}</button>
  </form>
}
