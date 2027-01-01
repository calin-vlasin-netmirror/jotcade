import {locale} from './i18n/language'
import { hostedProduction } from './deploymentTarget'
import {Exchange} from './Exchange'
import {CreatorPlans} from './CreatorPlans'
import {CreatorWallet} from './CreatorWallet'
import {CreatorInsights} from './CreatorInsights'
import {ExportGame} from './ExportGame'
import {DiscoverySettings} from './Discovery'
import { memo, useEffect, useId, useRef, useState } from 'react'
import { browseProjects, formats, pendingRelease, projectFormat } from './projectBrowse'
import { SupportSettings } from './Support'
import {
  Archive, ArchiveRestore, ArrowUpRight, Check, CheckSquare, Clock3, Copy, Ellipsis,
  FolderOpen, Gamepad2, Globe, Link, LockKeyhole, Pencil, Plus, RotateCcw, Trash2, X,
  ArrowDownUp, ChevronDown, CircleHelp, Eye, Layers, Play, Search, SearchX, SlidersHorizontal,
} from 'lucide-react'
import { api, type GameCollection, type ManagedProject, type TrashedProject } from './projects'
import { Modal } from './ui'
import { PersonalBar } from './PersonalBar'
import { GameArt } from './GameArt'
import { Rating } from './Rating'
import { worldGame } from './catalog'
import { formatOf } from './kits/names'
import { reviewMessage } from './releaseReview'
import './my-games.css'

const endpoint = '/api/games/manage'
const maxSelection = 50
const date = new Intl.DateTimeFormat(locale, {dateStyle:'medium', timeStyle:'short'})
const shortDate = new Intl.DateTimeFormat(locale,{month:'short',day:'numeric',year:'numeric'})
const folders = {
  active: {label:'Active', icon:FolderOpen},
  archived: {label:'Archived', icon:Archive},
  trash: {label:'Trash', icon:Trash2},
} as const
const actions = {
  rename: {label:'Rename', icon:Pencil},
  duplicate: {label:'Duplicate', icon:Copy},
  archive: {label:'Archive', icon:Archive},
  unarchive: {label:'Unarchive', icon:ArchiveRestore},
  trash: {label:'Move to Trash', icon:Trash2},
  restore: {label:'Restore', icon:RotateCcw},
  delete: {label:'Delete permanently', icon:Trash2},
} as const
type Folder = keyof typeof folders
type Action = keyof typeof actions
type Item = ManagedProject | TrashedProject
type Request = {action:Action; items:Item[]}
type Notice = {message:string; destination?:Folder}
const bulk:Record<Folder,Action[]> = {
  active:['archive','trash'], archived:['unarchive','trash'], trash:['restore','delete'],
}
const failure = (error:unknown) => error instanceof Error ? error.message : 'Unable to update your games.'
const playCount = (item:Item) => 'Version '+item.version+' · '+item.plays.toLocaleString()+(item.plays===1?' play':' plays')

function success({action,items}:Request):Notice {
  const subject = items.length===1 ? 'Game' : items.length+' games'
  switch (action) {
    case 'rename': return {message:'Draft renamed.'}
    case 'duplicate': return {message:'Private copy created in My Games.',destination:'active'}
    case 'archive': return {message:subject+' archived. Live links still work.',destination:'archived'}
    case 'unarchive': return {message:subject+' returned to My Games.',destination:'active'}
    case 'trash': return {message:subject+' moved to Trash for 30 days.',destination:'trash'}
    case 'restore': return {message:subject+' restored. Publish again to share.',destination:'active'}
    case 'delete': return {message:subject+' permanently deleted.'}
  }
}

function ActionsMenu({game,folder,disabled,choose}:{
  game:Item;folder:Folder;disabled:boolean;choose:(action:Action)=>void
}) {
  const trigger=useRef<HTMLButtonElement>(null)
  const menu=useRef<HTMLDivElement>(null)
  const [position,setPosition]=useState<'above'|'below'>()
  const menuId=useId()
  const options:Action[]=folder==='trash'?bulk.trash:['rename','duplicate',...bulk[folder]]
  function close(){
    setPosition(undefined)
    trigger.current?.focus({preventScroll:true})
  }
  useEffect(()=>{
    if(!position)return
    menu.current?.querySelector('button')?.focus({preventScroll:true})
    const outside=(event:PointerEvent)=>{
      if(!trigger.current?.parentElement?.contains(event.target as Node))setPosition(undefined)
    }
    document.addEventListener('pointerdown',outside)
    return ()=>document.removeEventListener('pointerdown',outside)
  },[position])
  return <div className="project-menu" onBlur={e=>{
    if(e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))setPosition(undefined)
  }}>
    <button ref={trigger} className="project-menu-trigger icon" type="button" data-testid="game-menu"
      aria-label={'Actions for '+game.title} aria-haspopup="menu" aria-expanded={!!position}
      aria-controls={position?menuId:undefined} disabled={disabled}
      onClick={e=>{
        if(position){close();return}
        const {top,bottom}=e.currentTarget.getBoundingClientRect()
        setPosition(innerHeight-bottom<options.length*44+24 && top>innerHeight-bottom?'above':'below')
      }}><Ellipsis aria-hidden="true"/></button>
    {position && <div id={menuId} ref={menu} className={'project-options '+position} role="menu"
      aria-label={'Manage '+game.title} onKeyDown={e=>{
        if(e.key==='Escape'){e.preventDefault();close();return}
        const buttons=Array.from(e.currentTarget.querySelectorAll('button'))
        const i=buttons.indexOf(e.target as HTMLButtonElement)
        const next=e.key==='ArrowDown'?i+1:e.key==='ArrowUp'?i-1:e.key==='Home'?0:e.key==='End'?buttons.length-1:null
        if(next!==null){e.preventDefault();buttons[(next+buttons.length)%buttons.length].focus()}
      }}>
      {options.map(action=>{
        const {label,icon:Icon}=actions[action]
        return <button key={action} role="menuitem" type="button" tabIndex={-1} data-action={action}
          onClick={()=>{close();choose(action)}}><Icon aria-hidden="true"/>{label}</button>
      })}
    </div>}
  </div>
}

function ShareGame({path,title}:{path:string;title:string}){
  const [status,setStatus]=useState<'copied'|'manual'>()
  const url=new URL(path,location.origin).href
  useEffect(()=>{
    if(status!=='copied')return
    const timeout=setTimeout(()=>setStatus(undefined),2600)
    return ()=>clearTimeout(timeout)
  },[status])
  return <>
    <button type="button" className="project-share" title="Copy the live game link"
      aria-label={'Copy link to '+title} onClick={async()=>{
        try{await navigator.clipboard.writeText(url);setStatus('copied')}
        catch{setStatus('manual')}
      }}>
      {status==='copied'?<Check aria-hidden="true"/>:<Copy aria-hidden="true"/>}
      <span role="status">{status==='copied'?'Copied':'Copy link'}</span>
    </button>
    {status==='manual'&&<label className="project-manual">Copy this link to share
      <input type="text" readOnly autoFocus value={url} onFocus={e=>e.currentTarget.select()}/>
    </label>}
  </>
}

// Keep the title, controls and reserved cover space accessible for all games.
// A scrolled-off card should not retain its own canvas or loaded art textures.
function ProjectArt({game}:{game:ManagedProject}){
  const holder=useRef<HTMLDivElement>(null)
  const [near,setNear]=useState(()=>typeof IntersectionObserver==='undefined')
  useEffect(()=>{
    if(typeof IntersectionObserver==='undefined')return
    const observer=new IntersectionObserver(([entry])=>setNear(entry.isIntersecting),{rootMargin:'360px'})
    observer.observe(holder.current!)
    return ()=>observer.disconnect()
  },[])
  const {live}=game
  const Status=live?.visibility==='public'?Globe:live?Link:LockKeyhole
  return <div ref={holder} className="card-art">
    {near&&<GameArt game={game}/>}
    <span data-visibility={live?.visibility??'draft'}><Status aria-hidden="true"/>{live?(live.visibility==='public'?'Public':'Unlisted')+' · Release '+live.number:'Draft'}</span>
  </div>
}

const ProjectInfo=memo(function ProjectInfo({game,selecting}:{game:ManagedProject;selecting:boolean}){
  const {live}=game
  const studio='/studio/'+game.id
  const format=worldGame(game.config)?formatOf(game.config.creative):undefined
  const info=<>
    <ProjectArt game={game}/>
    <div className="project-meta">
      <div className="project-updated">
        <span>{projectFormat(game.config).label}</span>
        <time title={'Edited '+date.format(game.updated)} dateTime={new Date(game.updated).toISOString()}>
          {shortDate.format(game.updated)}
        </time>
      </div>
      <h3 dir="auto">{game.title}</h3>
      <p>{playCount(game)}</p>
      {live&&pendingRelease(game)&&<p className="project-pending">New draft · Players see v{live.version}</p>}
      {game.review&&<p className="project-pending">{reviewMessage(game.review)}</p>}
      {!selecting&&<div className="project-edit"><Pencil aria-hidden="true"/>Edit in Studio</div>}
    </div>
  </>
  if(selecting)return <div className="card">{info}</div>
  return <>
    <div className="project-open">
      <a href={studio} className="card">{info}</a>
      <a href={studio+'#preview'} className="project-preview" aria-label={'Preview draft of '+game.title}
        title="Open the private preview in Studio"><Play aria-hidden="true"/>Preview</a>
    </div>
    {format&&<a className="review-card-link" href={'/kits/'+format+'?project='+game.id}><SlidersHorizontal aria-hidden="true"/>Change format options</a>}
    {game.rating && live?.visibility==='public' &&
      <a className="review-card-link" href={live.path+'#reviews'}>
        <Rating summary={game.rating}/><span>Reviews ({game.rating.written})</span>
      </a>}
    {live && <div className="project-publish">
      <a className="game-link" href={live.path}>View game <ArrowUpRight aria-hidden="true"/></a>
      <ShareGame key={live.path} path={live.path} title={game.title}/>
    </div>}
    {live?.visibility==='public'&&<div role="group" aria-label={'Release tools for '+game.title} className="project-release-actions">
      <DiscoverySettings game={game}/>
      <CreatorInsights project={game.id} path={live.path} title={game.title}/>
      {!(worldGame(game.config)&&game.config.arena)&&<ExportGame project={game}/>}
    </div>}
  </>
})

function ActionDialog({request,busy,error,close,submit}:{
  request:Request;busy:boolean;error:string;close:()=>void;submit:(options:object)=>void
}) {
  const {action,items}=request
  const first=items[0]
  const naming=action==='rename'||action==='duplicate'
  const deleting=action==='delete'
  const [title,setTitle]=useState(action==='duplicate'?('Copy of '+first.title).slice(0,60).replace(/[\uD800-\uDBFF]$/,''):first.title)
  const [confirmation,setConfirmation]=useState('')
  const invalid=naming?(!title.trim() || (action==='rename' && title.trim()===first.title) ||
    /[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(title)):deleting && confirmation!=='DELETE'
  const description={
    rename:'Renaming creates a new draft version.'+('live' in first && first.live?' Publish the update to change the live title.':''),
    duplicate:'The new copy starts as a private draft. Links, history, reviews and player progress stay with the original.',
    trash:'Players will lose access immediately. You have 30 days to restore the games and their versions, chats, reviews and cloud saves.',
    restore:'Restored games return to My Games as private drafts. Publish again when you’re ready to share.',
    delete:'This removes all versions, chats, reviews and cloud saves for the selected games. You can’t undo this.',
    archive:'',unarchive:'',
  }[action]
  return <Modal title={actions[action].label+(naming?' game':'?')} close={close} busy={busy}>
    <form className="manage-form" onSubmit={e=>{
      e.preventDefault()
      if(!invalid && !busy)submit(naming?{title:title.trim()}:deleting?{confirm:confirmation}:{})
    }}>
      {!naming && <div className="managed-titles">
        {items.length>1 && <strong>{items.length} games selected</strong>}
        <ul>{items.map(item=><li key={item.id} dir="auto">{item.title}</li>)}</ul>
      </div>}
      <p>{description}</p>
      {naming && <label>Game title
        <input maxLength={60} required autoFocus disabled={busy} value={title} onFocus={e=>e.currentTarget.select()}
          onChange={e=>setTitle(e.target.value)}/>
      </label>}
      {deleting && <label>Type DELETE to confirm
        <input autoComplete="off" spellCheck={false} disabled={busy} value={confirmation}
          onChange={e=>setConfirmation(e.target.value)}/>
      </label>}
      {error && <p role="alert">{error}</p>}
      <div className="manage-form-actions">
        <button type="button" className="outline" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="primary" data-action={action} disabled={busy || invalid}>
          {busy?'Working…':actions[action].label}
        </button>
      </div>
    </form>
  </Modal>
}

function Empty({folder,first}:{folder:Folder;first:boolean}){
  if(first)return <div className="creator-first">
    <div>
      <h2>Make your first game</h2>
      <p>Start with an idea or try an example. Studio saves your first game as a private draft. Play it, make changes and share it when you’re ready.</p>
      <a className="primary" href="/studio/new"><Plus/>Create a game</a>
    </div>
  </div>
  const Icon=folders[folder].icon
  return <div className="manage-empty">
    <Icon aria-hidden="true"/>
    <h2>{folder==='active'?'No active games':folder==='archived'?'No archived games':'Trash is empty'}</h2>
    <p>{folder==='active'?'Create a game or bring one back from Archived or Trash.':
      folder==='archived'?'Choose Archive from a game’s menu to put it aside without taking it offline.':
      'Games you move here can be restored for 30 days.'}</p>
  </div>
}

function ProjectHelp(){
  return <details className="project-help">
    <summary><CircleHelp aria-hidden="true"/>How sharing works<ChevronDown aria-hidden="true"/></summary>
    <p>Choose <strong>Edit in Studio</strong> and then <strong>Publish</strong> to share a game. Each new edit stays private until you publish it.</p>
    <ul>
      <li><LockKeyhole aria-hidden="true"/><span><strong>Draft</strong> Only you can open it.</span></li>
      <li><Link aria-hidden="true"/><span><strong>Unlisted</strong> Anyone with the link can play.</span></li>
      <li><Globe aria-hidden="true"/><span><strong>Public</strong> Anyone can find it in Explore.</span></li>
    </ul>
  </details>
}

export function MyGames({ username }: { username: string }) {
  const [collection,setCollection]=useState<GameCollection>()
  const [folder,setFolder]=useState<Folder>('active')
  const [query,setQuery]=useState('')
  const [visibility,setVisibility]=useState('all')
  const [sort,setSort]=useState('recent')
  const [format,setFormat]=useState('all')
  const search=useRef<HTMLInputElement>(null)
  function clearFilters(){setQuery('');setVisibility('all');setFormat('all')}
  const [selection,setSelection]=useState<string[]>()
  const [request,setRequest]=useState<Request>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState<Notice>()
  const [refresh,setRefresh]=useState(0)
  const inFlight=useRef(false)
  const heading=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{
    let active=true
    api<GameCollection>(endpoint).then(data=>{if(active)setCollection(data)})
      .catch(reason=>{if(active)setError(failure(reason))})
    return ()=>{active=false}
  },[refresh])
  const data={
    active:collection?.games.filter(g=>g.archivedAt===null)??[],
    archived:collection?.games.filter(g=>g.archivedAt!==null)??[],
    trash:collection?.trash??[],
  }
  const items:Item[]=data[folder]
  const games=browseProjects(items,{query,format,visibility,sort})
  const filtered=!!query.trim()||visibility!=='all'||format!=='all'
  const latest=data.active.reduce<ManagedProject|undefined>((current,g)=>!current||g.updated>current.updated?g:current,undefined)
  const available=new Set(items.flatMap(item=>'config' in item?projectFormat(item.config).matches:[]))
  const chosen=games.filter(game=>selection?.includes(game.id))
  const all=chosen.length===Math.min(games.length,maxSelection)
  function changeFolder(next:Folder){
    setFolder(next)
    if(sort==='expiring')setSort('recent')
    clearFilters()
    setSelection(undefined)
    setNotice(undefined)
    setError('')
  }
  async function commit(task:Request,options:object={}){
    if(inFlight.current || !task.items.length)return
    inFlight.current=true
    setBusy(true)
    setError('')
    try {
      const targets=task.items.map(({id,token})=>({id,token}))
      const result=await api<GameCollection>(endpoint,{action:task.action,targets,...options})
      setCollection(result)
      setSelection(undefined)
      setRequest(undefined)
      setNotice(success(task))
      heading.current?.focus({preventScroll:true})
    } catch(reason) {
      const status=(reason as {status?:number})?.status
      setError(failure(reason))
      if(!status || status===404 || status===409){
        // Never replay a destructive request automatically. Fetch fresh tokens
        // and let the owner review the latest versions before choosing again.
        setRequest(undefined)
        setSelection(undefined)
        setCollection(undefined)
        setRefresh(n=>n+1)
      }
    } finally {
      inFlight.current=false
      setBusy(false)
    }
  }
  function choose(action:Action,items:Item[]){
    if(!items.length || busy)return
    setError('')
    setNotice(undefined)
    if(action==='archive'||action==='unarchive')void commit({action,items})
    else setRequest({action,items})
  }
  return <div className="page library my-games" onKeyDown={e=>{
    if(e.key==='Escape' && selection && !request && !busy)setSelection(undefined)
  }}>
    <PersonalBar path="/my-games" creator name={'@'+username}/>
    <main className="personal-content">
      <div className="personal-title">
        <div>
          <h1 ref={heading} tabIndex={-1}>My Games</h1>
          {latest&&folder==='active'&&!selection?<p className="project-resume">
            <a href={'/studio/'+latest.id} title={'Continue editing '+latest.title}>
              <Clock3 aria-hidden="true"/>Resume <bdi dir="auto">{latest.title}</bdi><ArrowUpRight aria-hidden="true"/>
            </a>
          </p>:<p>Work on drafts and share published games with players.</p>}
        </div>
        {(!collection||data.active.length+data.archived.length+data.trash.length>0||folder!=='active')&&
          <a className="primary" href="/studio/new"><Plus aria-hidden="true"/>Create game</a>}
      </div>
      {collection && <nav className="project-folders" aria-label="Game folders">
        {(Object.keys(folders) as Folder[]).map(key=>{
          const {label,icon:Icon}=folders[key]
          return <button key={key} data-testid={'games-'+key} aria-pressed={folder===key} disabled={busy}
            onClick={()=>changeFolder(key)}>
            <Icon aria-hidden="true"/>{label}<span aria-hidden="true">{data[key].length}</span>
          </button>
        })}
      </nav>}
      {collection&&data[folder].length>0&&!selection&&<div className="project-tools" data-folder={folder} role="group" aria-label="Find projects">
        <label className="project-search"><Search aria-hidden="true"/>
          <input ref={search} type="search" aria-label="Search projects" value={query} placeholder={folder==='trash'?'Search by title':'Title or format'} onChange={e=>setQuery(e.target.value)}/>
        </label>
        {folder!=='trash'&&<label><Layers aria-hidden="true"/>
          <select aria-label="Game format" value={format} onChange={e=>setFormat(e.target.value)}>
            <option value="all">Format</option>
            {Object.entries(formats).map(([value,label])=><option key={value} value={value}
              disabled={!available.has(value as keyof typeof formats)}>{label}</option>)}
          </select>
        </label>}
        {folder!=='trash'&&<label><Eye aria-hidden="true"/>
          <select aria-label="Visibility" value={visibility} onChange={e=>setVisibility(e.target.value)}>
            <option value="all">All states</option><option value="draft">Draft</option>
            <option value="pending">New draft</option>
            <option value="unlisted">Unlisted</option><option value="public">Public</option>
          </select>
        </label>}
        <label><ArrowDownUp aria-hidden="true"/>
          <select aria-label="Sort projects" value={sort} onChange={e=>setSort(e.target.value)}>
            <option value="recent">{folder==='trash'?'Trashed recently':'Recent'}</option>
            {folder==='trash'&&<option value="expiring">Expiring soon</option>}
            <option value="plays">Top plays</option><option value="title">Title A–Z</option>
          </select>
        </label>
        <button className="manage-select" disabled={busy||!games.length} onClick={()=>{
          setNotice(undefined);setSelection([])
        }}><CheckSquare aria-hidden="true"/>Select</button>
      </div>}
      {collection&&data[folder].length>0&&<div className="project-caption">
        <p aria-live="polite">{games.length===data[folder].length?games.length:games.length+' of '+data[folder].length}
          {data[folder].length===1?' game':' games'}</p>
        {filtered&&!selection&&games.length>0&&<button className="project-clear"
          onClick={()=>{clearFilters();search.current?.focus()}}>Clear filters</button>}
        {folder==='active'&&!selection&&<ProjectHelp/>}
      </div>}
      {selection && <div className="manage-selection">
        <span role="status">{chosen.length} selected</span>
        <button disabled={busy} onClick={()=>setSelection(all?[]:games.slice(0,maxSelection).map(game=>game.id))}>
          {all?'Deselect all':games.length>maxSelection?'Select first '+maxSelection:'Select all'}
        </button>
        <button disabled={busy} onClick={()=>setSelection(undefined)}><X aria-hidden="true"/>Cancel</button>
        <div>{bulk[folder].map(key=>{
          const {label,icon:Icon}=actions[key]
          return <button key={key} data-action={key} disabled={busy || !chosen.length} onClick={()=>choose(key,chosen)}>
            <Icon aria-hidden="true"/>{label}
          </button>
        })}</div>
      </div>}
      {notice && <div role="status" className="manage-notice">
        <Check aria-hidden="true"/><span>{notice.message}</span>
        {notice.destination && notice.destination!==folder && <button onClick={()=>changeFolder(notice.destination!)}>
          View {notice.destination==='active'?'My Games':folders[notice.destination].label}
        </button>}
        <button className="icon" aria-label="Dismiss" onClick={()=>setNotice(undefined)}><X /></button>
      </div>}
      {error && !request && <div role="alert" className="manage-notice">
        <span>{error}</span><button onClick={()=>{
          setError('')
          setSelection(undefined)
          setCollection(undefined)
          setRefresh(n=>n+1)
        }}>Refresh games</button>
      </div>}
      {!collection ? !error && <p role="status">Loading your games…</p> : <>
        {folder==='archived'&&items.length>0&&<p className="folder-info"><Archive aria-hidden="true"/>Archived games stay editable. Published games remain available to players.</p>}
        {folder==='trash'&&items.length>0&&<p className="folder-info"><Clock3 aria-hidden="true"/>Games in Trash are offline and get permanently deleted after 30 days.</p>}
        {!items.length ? <Empty folder={folder} first={folder==='active'&&!data.archived.length&&!data.trash.length}/> :
          !games.length?<div className="manage-empty"><SearchX aria-hidden="true"/><h2>No matching games</h2>
            <p>Try another search or clear your filters to see all games in this folder.</p>
            <button className="outline" onClick={()=>{clearFilters();search.current?.focus()}}>Clear filters</button>
          </div> :
          <div className={folder==='trash'?'trashed-games':'games'}>{games.map(game=>{
            const checked=!!selection?.includes(game.id)
            return <article key={game.id} data-game-id={game.id} data-testid={'manage-card-'+game.id}
              className="managed-game" data-selected={checked}>
              {'config' in game ? <ProjectInfo game={game} selecting={!!selection}/> : <>
                <Gamepad2 aria-hidden="true" className="trash-row-icon"/>
                <div><h3 dir="auto">{game.title}</h3><p>{playCount(game)}</p></div>
                <p>Deletes <time dateTime={new Date(game.expiresAt).toISOString()}>{date.format(game.expiresAt)}</time></p>
                {!selection&&<button type="button" className="restore-project" aria-label={'Restore '+game.title}
                  disabled={busy} onClick={()=>choose('restore',[game])}><RotateCcw aria-hidden="true"/>Restore</button>}
              </>}
              {selection ? <label className="choose-game">
                <input type="checkbox" aria-label={'Select '+game.title} checked={checked}
                  disabled={busy || (!checked && selection.length>=maxSelection)}
                  onChange={()=>setSelection(checked?selection.filter(id=>id!==game.id):[...selection,game.id])}/>
                <span>{checked && <Check aria-hidden="true"/>}</span>
              </label> : <ActionsMenu game={game} folder={folder} disabled={busy} choose={action=>choose(action,[game])}/>}
            </article>
          })}</div>}
      </>}
      {collection&&<section className="creator-tools" aria-label="Creator tools">
        <div><h2>Creator tools</h2><p>{hostedProduction?'Add a tip link to your games and see your coins.':'Manage sales, payouts and your Studio plan.'}</p></div>
        <SupportSettings/>
        {!hostedProduction && <CreatorWallet username={username}/>}
        <CreatorPlans/>
        {!hostedProduction && <Exchange games={collection.games}/>}
      </section>}
      {request && <ActionDialog request={request} busy={busy} error={error}
        close={()=>{setRequest(undefined);setError('')}} submit={options=>void commit(request,options)}/>}
    </main>
  </div>
}
