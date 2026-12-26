import {lazy,Suspense,useEffect,useMemo,useRef,useState} from 'react'
import {ArrowLeft,ArrowRight,Check,Clock3,Download,Link2,LockKeyhole,RotateCcw,Shield,Square} from 'lucide-react'
import {Brand,playIcon} from './ui'
import {api,type Project} from './projects'
import {tryPreview} from './tryPreview'
import {diveStamp,parseDive,standardDive,type Dive} from './tryDive'
import {backdropKinds} from './creative/free/api'
import {northlight,standardFlight,recharges,timeLimits,validFlight,shipPaints,type Flight} from './creative/free/lighthouse'
import './creative/free/look.css'
import './try-studio.css'

const Account=lazy(()=>import('./Account').then(m=>({default:m.Account})))
const TryPlayer=lazy(()=>import('./TryPlayer').catch(()=>({
  default:()=> <p role="alert">Couldn’t load the player. Stop and edit to save your changes, then reload.</p>,
})))
const storeKey='jotcade.playground.northlight.v1'
const diveKey='jotcade.playground.pearl.v1',returnKey=diveKey+'.return'
type ReefKit=typeof import('./tryReef')
type Edition={settings:Flight;dive:Dive;reef:boolean}
const paints=Object.keys(shipPaints) as Flight['paint'][]
function read(){
  const parts=location.hash.slice(1).split('.')
  if(parts.length===4&&parts[0]!=='pearl'){
    const [theme,paint,sec,wait]=parts
    const value={theme,paint,duration:Number(sec),recharge:Number(wait)}
    return validFlight(value)?value:standardFlight
  }
  try{
    const data=JSON.parse(sessionStorage.getItem(storeKey)??'null')
    if(validFlight(data))return data
  }catch{/* Browser storage is optional. */}
  return standardFlight
}
const stamp=(v:Flight)=>[v.theme,v.paint,v.duration,v.recharge].join('.')
const fragment=(v:Edition)=>v.reef?diveStamp(v.dive):stamp(v.settings)
function initialEdition():Edition{
  const hash=location.hash.slice(1)
  let selected=parseDive(hash),stored:Dive|undefined
  try{
    // The Google redirect returns to /try without a fragment. A sign-in
    // marker restores the same tab's options, never an automatic save.
    if(!hash)selected=parseDive(sessionStorage.getItem(returnKey)??'')
    stored=parseDive(sessionStorage.getItem(diveKey)??'')
  }catch{/* A shared link also works without session storage. */}
  return {settings:read(),dive:selected??stored??standardDive,reef:!!selected}
}

export default function TryStudio({authError}:{authError?:string}){
  const [edition,select]=useState(initialEdition)
  const {settings,dive,reef}=edition
  const [kit,loaded]=useState<ReefKit>()
  const [unavailable,failed]=useState(false)
  const [owner,setOwner]=useState('')
  const [auth,signIn]=useState(false)
  const [busy,setBusy]=useState(false)
  const [playing,setPlaying]=useState(false)
  const [error,report]=useState(authError??'')
  const [share,setShare]=useState('')
  const [copied,copyDone]=useState(false)
  const [device,deviceError]=useState('')
  const [saved,setSaved]=useState('')
  const [volatile,setVolatile]=useState(false)
  const project=useMemo(()=>{
    if(!reef)return northlight(settings)
    try{return kit?.diveProject(dive)}
    catch{return null}
  },[settings,dive,reef,kit])
  const canvas=useRef<HTMLCanvasElement>(null),play=useRef<HTMLButtonElement>(null)
  const pending=useRef(false)
  const slot=useRef<HTMLElement>(null)
  useEffect(()=>{
    let alive=true
    const shared=()=>{
      if(pending.current)return
      const selected=parseDive(location.hash.slice(1))
      const flight=selected?undefined:read()
      select(old=>({settings:flight??old.settings,dive:selected??old.dive,reef:!!selected}))
      setPlaying(false)
      setSaved('')
      report('')
      copyDone(false)
      setShare('')
    }
    window.addEventListener('hashchange',shared)
    api<{username:string|null}>('/api/session').then(data=>{
      if(alive&&data.username)setOwner(data.username)
    }).catch(()=>{})
    return ()=>{alive=false;window.removeEventListener('hashchange',shared)}
  },[])
  useEffect(()=>{
    try{sessionStorage.setItem(storeKey,JSON.stringify(settings))}catch{setVolatile(true)}
  },[settings])
  useEffect(()=>{
    if(reef&&!location.hash){
      try{history.replaceState(null,'',location.pathname+'#'+diveStamp(dive))}catch{/* Optional link persistence. */}
    }
    try{
      if(reef)sessionStorage.setItem(diveKey,diveStamp(dive))
      if(auth&&reef)sessionStorage.setItem(returnKey,diveStamp(dive))
      else sessionStorage.removeItem(returnKey)
    }catch{setVolatile(true)}
  },[reef,dive,auth])
  useEffect(()=>{
    if(!reef||kit)return
    let active=true
    failed(false)
    void import('./tryReef').then(m=>{if(active)loaded(m)}).catch(()=>{if(active)failed(true)})
    return ()=>{active=false}
  },[reef,kit])
  useEffect(()=>{
    if(playing||!canvas.current||!project)return
    const request=new AbortController()
    const painting=reef&&kit?kit.reefPreview(canvas.current,project,request.signal):tryPreview(canvas.current,settings,project,request.signal)
    void painting.then(()=>{
      if(!request.signal.aborted)deviceError('')
    }).catch(()=>{
      if(!request.signal.aborted)deviceError('Preview unavailable. You can still edit, save or download your project.')
    })
    return ()=>request.abort()
  },[settings,project,playing,reef,kit])
  function update(next:Partial<Edition>){
    if(busy||playing||auth)return
    const value={...edition,...next}
    select(value)
    report('')
    setShare('')
    setSaved('')
    copyDone(false)
    // Preserve unsaved settings on refresh even when storage is disabled.
    try{history.replaceState(null,'',location.pathname+'#'+fragment(value))}catch{/* Still editable. */}
  }
  const change=(next:Partial<Flight>)=>update({settings:{...settings,...next}})
  function toggle(){
    setPlaying(!playing)
    setShare('')
    requestAnimationFrame(()=>{
      if(playing)play.current?.focus({preventScroll:true})
      if(playing)play.current?.scrollIntoView({block:'nearest'})
      else slot.current?.scrollIntoView({block:'start'})
    })
  }
  async function save(){
    if(!project||pending.current||playing)return
    if(!owner){signIn(true);return}
    pending.current=true
    setBusy(true)
    report('')
    try{
      const [{checkProject,creativeWorld},check]=await Promise.all([
        import('./creative/project'),api<{username:string|null}>('/api/session'),
      ])
      if(check.username!==owner){
        setOwner(check.username??'')
        report('Your account changed. Check the destination and save again.')
        return
      }
      if(checkProject(project).length)throw Error('This edition could not be checked. Reset to the original and try again.')
      const config=creativeWorld(project)
      const {game}=await api<{game:Project}>('/api/games',{draft:{title:config.title,description:config.description,prompt:'',config}})
      const path='/studio/'+game.id
      setSaved(path)
      location.assign(path)
    }catch(e){report(e instanceof Error?e.message:'Could not save your copy. Your settings are still here.')}
    finally{pending.current=false;setBusy(false)}
  }
  async function copy(){
    const link=location.origin+'/try#'+fragment(edition)
    try{await navigator.clipboard.writeText(link);setShare('');copyDone(true)}
    catch{setShare(link)}
  }
  async function download(){
    if(!project)return
    try{(await import('./creative/source')).downloadProject(project)}
    catch{report('Couldn’t download the project. Check your connection and try again.')}
  }
  const dirty=reef?diveStamp(dive)!=='pearl':stamp(settings)!==stamp(standardFlight)
  return <div className="try-page" data-running={playing} data-reef={reef}>
    <header className="try-top"><Brand/><span>Playground</span>
      <a href="/"><ArrowLeft aria-hidden="true"/>Home</a>
    </header>
    <main className="try-main">
      <section className="try-stage" ref={slot} aria-label="Game">
        <div className="try-name">
          <h1>{reef?'Pearlbound':'Northlight Keeper'}</h1>
          {!playing?<div className="try-switch" role="group" aria-label="Choose a game">
            <button disabled={auth||busy} aria-pressed={!reef} onClick={()=>update({reef:false})}><span>3D</span> Northlight Keeper</button>
            <button disabled={auth||busy} aria-pressed={reef} onClick={()=>update({reef:true})}><span>2D</span> Pearlbound</button>
          </div>:
            <button className="outline" onClick={toggle}><Square aria-hidden="true" fill="currentColor"/>Stop & edit</button>}
        </div>
        {!project?<div className="try-starting" role="status">{unavailable||project===null?'Pearlbound couldn’t load. Refresh this page to try again.':'Loading Pearlbound…'}</div>:
        playing?<Suspense fallback={<div className="try-starting" role="status">Loading your game…</div>}>
          <TryPlayer project={project}/>
        </Suspense>:<>
          <button type="button" className="try-poster" onClick={toggle} aria-label="Play your version" ref={play} disabled={auth||busy}>
            <canvas width={960} height={540} ref={canvas} key={project.format} aria-hidden="true"/>
            <span className="primary">{playIcon}Play your version</span>
          </button>
          {device&&<p role="alert">{device}</p>}
          {reef?<><h2>Bring five pearls back to the boat</h2>
          <p>Tap a pearl or steer with the arrow keys. Carry up to three at once. Tap Boost or press Space to dash past jellyfish. Deliver pearls to refill your air.</p></>:<>
          <h2>Bring light back to the islands</h2>
          <p>Tap a crystal or use the arrow keys to fly. Carry two at a time to the lighthouse. Deliver all four before nightfall. Tap Shield or press Space to deflect a mine.</p>
          </>}
          <div className="try-actions">
            <button onClick={()=>void copy()}>{copied?<Check/>:<Link2/>}{copied?'Link copied':'Copy remix link'}</button>
            <button onClick={()=>void download()}><Download/>Download project</button>
          </div>
          {share&&<input value={share} readOnly aria-label="Remix link" onFocus={e=>e.target.select()}/>}
        </>}
      </section>
      {!playing&&project&&<aside className="try-panel">
        <div className="try-title">
          <h2>Make it yours</h2>
          <button onClick={()=>reef?update({dive:standardDive}):change(standardFlight)} disabled={!dirty||busy}><RotateCcw/>Reset</button>
        </div>
        {reef&&kit?<kit.Panel value={dive} busy={busy} change={next=>update({dive:next})}/>:<>
        <p>Change the scene and rules, then play for free.</p>
        <fieldset disabled={busy}>
          <legend>World</legend>
          <div className="look-skies">
            {backdropKinds.map(theme=><button key={theme} aria-pressed={theme===settings.theme} onClick={()=>change({theme})}>
              <span data-kind={theme} aria-hidden="true">{theme===settings.theme&&<Check/>}</span>{theme[0].toUpperCase()+theme.slice(1)}
            </button>)}
          </div>
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Airship <small>{settings.paint}</small></legend>
          <div className="try-colors">{paints.map(paint=>
            <button key={paint} aria-label={paint} title={paint} aria-pressed={paint===settings.paint}
              onClick={()=>change({paint})}><i style={{backgroundColor:shipPaints[paint]}}>{settings.paint===paint&&<Check/>}</i></button>)}</div>
        </fieldset>
        <fieldset disabled={busy}>
          <legend><Clock3/>Time limit</legend>
          <div className="try-options">
            {timeLimits.map(duration=><button key={duration} aria-pressed={settings.duration===duration} onClick={()=>change({duration})}>{duration}s</button>)}
          </div>
        </fieldset>
        <fieldset disabled={busy}>
          <legend><Shield/>Shield recharge</legend>
          <div className="try-options">
            {recharges.map(recharge=><button key={recharge} aria-pressed={settings.recharge===recharge} onClick={()=>change({recharge})}>{recharge}s</button>)}
          </div>
        </fieldset>
        </>}
        <div className="try-save">
          {error&&<p role="alert">{error}</p>}
          {volatile&&(dirty||reef)&&!owner&&<p role="status">Storage is off. Copy the remix link before signing in so you can return to these settings.</p>}
          {saved?<a className="primary" href={saved}>Open private copy <ArrowRight/></a>:
            <button className="primary" onClick={()=>void save()} disabled={busy}>
              {busy?'Saving…':owner?'Save to My Games':'Sign in to save'}<ArrowRight/></button>}
          <small><LockKeyhole/>{owner?'Private copy for @'+owner:'A free account lets you keep editing in Studio.'}</small>
        </div>
      </aside>}
    </main>
    {auth&&<Suspense fallback={<p role="status">Loading…</p>}>
      <Account initial="Log in" close={()=>signIn(false)} done={name=>{setOwner(name);signIn(false);report('')}}/>
    </Suspense>}
  </div>
}
