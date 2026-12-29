import {tr} from '../i18n/translate'
import {language,locale} from '../i18n/language'
import {useCallback,useEffect,useRef,useState} from 'react'
import {Copy,Download,ExternalLink,EyeOff,Eye,Play,Trash2} from 'lucide-react'
import {QRCodeSVG} from 'qrcode.react'
import {Modal} from '../ui'
import type {CreativeProject} from '../creative/types'
import type {Artwork} from '../artwork'
import {loadArtwork} from '../loadArtwork'
import {createFree} from '../creative/free/game'
import {freeRenderer} from '../creative/free/render'
import {localizedFrame} from '../creative/free/rewards'
import {decode,HZ} from '../creative/tape'
import {resultsCsv} from './csv'
import {DateField,OpenFields} from './Editor'
import {act,statusNames,type Detail} from './Organiser'
import {keepDays,type Contest,type ContestDay,type ContestEntry} from './spec'
import {staleDates,withDates} from './rules'
import {when} from './words'

const totals=(days:ContestDay[])=>days.reduce((sum,d)=>({views:sum.views+d.views,starts:sum.starts+d.starts,finishes:sum.finishes+d.finishes,entries:sum.entries+d.entries,clicks:sum.clicks+d.clicks}),
  {views:0,starts:0,finishes:0,entries:0,clicks:0})
export function Results({detail:{contest,days,reports,plan},update,reload}:{detail:Detail;update:(c:Contest)=>void;reload:()=>void}){
  const [error,setError]=useState('')
  const [note,setNote]=useState('')
  const [settings,setSettings]=useState(contest.settings)
  const [busy,setBusy]=useState(false)
  const url=location.origin+'/c/'+contest.slug
  const frame=`<iframe src="${location.origin}/embed/c/${contest.slug}" title="${contest.settings.name.replace(/&/g,'&amp;').replace(/"/g,'&quot;')}" style="width:100%;height:900px;border:0" allow="fullscreen; gamepad; clipboard-write; web-share"></iframe>`
  const sum=totals(days),running=contest.status!=='ended'
  const copy=(text:string,name:string)=>navigator.clipboard.writeText(text).then(()=>setNote(name+' copied.'),()=>setError('Copying is blocked here. Select the text instead.'))
  async function run(action:string,more:object={}){
    if(busy)return
    setBusy(true);setError('');setNote('')
    try{
      const r=await act<{contest?:Contest}>(action,{id:contest.id,...more})
      if(action==='delete')location.assign('/campaigns/mine')
      else if(action==='duplicate'){
        // The copy has new dates, so the date line of the rules template moves with them.
        const {id,updated,settings,game}=r.contest!
        if(staleDates(settings))await act('save',{id,updated,settings:withDates(settings),game}).catch(()=>{/* The editor points out the old dates. */})
        location.assign('/campaigns/'+id)
      }
      else if(r.contest){update(r.contest);setSettings(r.contest.settings);setNote(action==='save'?'Changes saved.':'The contest is closed.')}
    }catch(e){setError((e as Error).message)}
    setBusy(false)
  }
  return <>
    <section className="site-hero contest-hero">
      <span className="contest-status" data-status={contest.status}>{statusNames[contest.status]}</span>
      <h1 dir="auto">{contest.settings.name}</h1>
      <p><bdi>{contest.title}</bdi> · {when(contest.settings.opens,language)} – {when(contest.closed??contest.settings.closes,language)}</p>
      <div className="site-actions"><a className="primary" href={url} target="_blank" rel="noopener"><ExternalLink aria-hidden/>Open contest page</a>
        <button type="button" className="outline" disabled={busy} onClick={()=>void run('duplicate')}><Copy aria-hidden/>Duplicate</button></div>
      {error&&<p className="site-error" role="alert">{error}</p>}{note&&<p className="site-note" role="status">{note}</p>}
      {contest.held&&<p className="site-error">Jotcade closed this contest after reports. The public page is offline and your results stay available here.</p>}
      {reports>0&&<p className="site-error">{reports===1?'One player reported':reports+' players reported'} a problem with this contest. Check the name, prize and rules.</p>}
    </section>
    <dl className="contest-numbers">{([['Visits',sum.views],['Rounds started',sum.starts],['Rounds finished',sum.finishes],['Players entered',sum.entries],['Button clicks',sum.clicks]] as const).map(([name,value])=>
      <div className="site-panel" key={name}><dt>{name}</dt><dd>{value.toLocaleString(locale)}</dd></div>)}</dl>
    <p className="site-note">A visit counts once per half hour for each network, so offices and schools can count as one. {sum.entries} of {plan.players.toLocaleString('en')} places used.</p>
    {days.length>1&&<Days days={days}/>}
    <Entries contest={contest}/>
    <section className="site-section"><h2>Share</h2>
      <div className="contest-share">
        <div className="site-panel form">
          <label className="field"><span className="form-label">Link</span><input readOnly value={url} onFocus={e=>e.target.select()}/></label>
          <button type="button" className="outline" onClick={()=>void copy(url,'Link')}><Copy aria-hidden/>Copy link</button>
          <label className="field"><span className="form-label">Code for your website</span><textarea readOnly value={frame} onFocus={e=>e.target.select()}/></label>
          <button type="button" className="outline" onClick={()=>void copy(frame,'Code')}><Copy aria-hidden/>Copy code</button>
        </div>
        <Scan url={url} name={contest.slug}/>
      </div>
    </section>
    {running&&<section className="site-section"><h2>Edit</h2>
      <form className="site-panel form" onSubmit={e=>{e.preventDefault();void run('save',{settings,updated:contest.updated})}}>
        <OpenFields settings={settings} set={part=>setSettings(s=>({...s,...part}))}/>
        <DateField label="Closes (can only be later)" value={settings.closes} min={contest.settings.closes} change={closes=>setSettings(s=>({...s,closes}))}/>
        <div className="site-actions"><button className="primary" disabled={busy||JSON.stringify(settings)===JSON.stringify(contest.settings)}>Save changes</button>
          <button type="button" className="outline" disabled={busy} onClick={()=>{if(confirm('Close the contest now? Nobody can play after this, and it cannot be opened again.'))void run('end')}}>End contest now</button></div>
      </form></section>}
    {contest.status!=='live'&&<section className="site-section"><div className="site-panel contest-publish">
      <p className="site-note">Deleting removes the page, all entries and all statistics. Download the results first.</p>
      <div className="site-actions"><button type="button" className="outline" disabled={busy} onClick={()=>{if(confirm('Delete this contest and all its results? This cannot be undone.'))void run('delete')}}>
        <Trash2 aria-hidden/>Delete contest</button><button type="button" className="outline" onClick={reload}>Refresh</button></div></div></section>}
  </>
}
function Days({days}:{days:ContestDay[]}){
  const top=Math.max(1,...days.map(d=>d.finishes))
  return <figure className="site-panel contest-days"><figcaption>Rounds finished per day</figcaption>
    <div>{days.map(d=><span key={d.day} title={d.day+': '+d.finishes+' rounds, '+d.entries+' new players'} style={{height:Math.max(2,d.finishes/top*100)+'%'}}>
      <span className="sr-only">{d.day}: {d.finishes}</span></span>)}</div>
    <small><span>{days[0].day}</span><span>Most in a day: {top}</span><span>{days[days.length-1].day}</span></small></figure>
}
function Scan({url,name}:{url:string;name:string}){
  const code=useRef<SVGSVGElement>(null)
  function save(){
    const file=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(code.current!)],{type:'image/svg+xml'}))
    const link=document.createElement('a')
    link.href=file;link.download=name+'-qr.svg';link.click()
    setTimeout(()=>URL.revokeObjectURL(file),30000)
  }
  return <div className="site-panel contest-qr"><QRCodeSVG ref={code} value={url} size={220} level="Q" marginSize={4} fgColor="#0b0e16" bgColor="#ffffff" title="QR code of the contest link"/>
    <button type="button" className="outline" onClick={save}><Download aria-hidden/>Download QR code</button></div>
}
type Page={entries:ContestEntry[];next:number|null;wiped:boolean}
function Entries({contest}:{contest:Contest}){
  const {id,settings}=contest
  const [data,set]=useState<Page>()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const [watch,show]=useState<ContestEntry>()
  const load=useCallback((from=0)=>act<Page>('results',{id,from}).then(page=>set(old=>from&&old?{...page,entries:[...old.entries,...page.entries]}:page)).catch((e:Error)=>setError(e.message)),[id])
  useEffect(()=>{void load()},[load])
  async function change(action:'hide'|'remove',entry:ContestEntry){
    if(action==='remove'&&!confirm(tr('Delete the entry of '+entry.name+' for good?')))return
    setError('')
    try{await act(action,{id,entry:entry.id,...(action==='hide'&&{hidden:!entry.hidden})});await load()}catch(e){setError((e as Error).message)}
  }
  async function download(){
    if(busy)return
    setBusy(true);setError('')
    try{
      const all:ContestEntry[]=[]
      for(let from:number|null=0;from!==null;){
        const page:Page=await act<Page>('results',{id,from})
        all.push(...page.entries);from=page.next
      }
      const file=URL.createObjectURL(new Blob([resultsCsv(all,settings.winners)],{type:'text/csv;charset=utf-8'}))
      const link=document.createElement('a')
      link.href=file;link.download=contest.slug+'-results.csv';link.click()
      setTimeout(()=>URL.revokeObjectURL(file),30000)
    }catch(e){setError((e as Error).message)}
    setBusy(false)
  }
  let place=0
  return <section className="site-section"><div className="contest-table-head"><h2>Results</h2>
    <div className="site-actions"><button type="button" className="outline" onClick={()=>void load()}>Refresh</button>
      <button type="button" className="primary" disabled={busy||!data?.entries.length} onClick={()=>void download()}><Download aria-hidden/>{busy?'Preparing…':'Download CSV'}</button></div></div>
    {error&&<p className="site-error" role="alert">{error}</p>}
    {data?.wiped&&<p className="site-note">Names and email addresses were deleted {keepDays} days after the contest closed.</p>}
    {!data?<p className="site-note">Loading…</p>:!data.entries.length?<p className="site-note">No entries yet. Share the link to get the first players.</p>:
      <div className="contest-table" tabIndex={0} role="region" aria-label="Contest results"><table><thead><tr><th>Place</th><th>Name</th>{settings.email!=='none'&&<th>Email</th>}<th>Best score</th><th>Rounds</th><th>Check</th><th><span className="sr-only">Actions</span></th></tr></thead>
        <tbody>{data.entries.map(e=>{
          const rank=e.hidden||e.score===null?0:++place
          return <tr key={e.id} data-winner={rank>0&&rank<=settings.winners} data-hidden={e.hidden}>
            <td>{rank||''}</td><td dir="auto">{e.name}</td>{settings.email!=='none'&&<td dir="auto">{e.email}{e.marketing&&<small>Agreed to news</small>}</td>}
            <td>{e.score??''}</td><td>{e.plays}</td><td>{e.note||(e.hidden?'Hidden':'')}</td>
            <td><div>{e.replay&&<button type="button" className="icon" aria-label={'Watch the best round of '+e.name} title="Watch best round" onClick={()=>show(e)}><Play/></button>}
              <button type="button" className="icon" aria-label={(e.hidden?'Show ':'Hide ')+e.name} title={e.hidden?'Show in the ranking':'Hide from the ranking'} onClick={()=>void change('hide',e)}>{e.hidden?<Eye/>:<EyeOff/>}</button>
              <button type="button" className="icon" aria-label={'Delete entry of '+e.name} title="Delete entry" onClick={()=>void change('remove',e)}><Trash2/></button></div></td></tr>
        })}</tbody></table></div>}
    {data?.next!=null&&<button type="button" className="outline" onClick={()=>void load(data.next!)}>Show more</button>}
    {watch&&<Modal title={watch.name+' · '+watch.score} close={()=>show(undefined)}><Watch id={id} entry={watch.id}/></Modal>}
  </section>
}
/** Plays recorded controls through the same rules that verified the score. */
function Watch({id,entry}:{id:string;entry:number}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const [error,setError]=useState('')
  const [progress,setProgress]=useState(0)
  const [speed,setSpeed]=useState(1)
  const rate=useRef(speed)
  rate.current=speed
  const [run,setRun]=useState(0)
  useEffect(()=>{
    let stopped=false,request=0,view:ReturnType<typeof freeRenderer>|undefined
    act<{tape:string;project:CreativeProject;artwork?:Artwork}>('replay',{id,entry}).then(async({tape,project,artwork})=>{
      const images=await loadArtwork(artwork)
      if(stopped||!canvas.current)return
      const game=createFree(project),total=tape.length/4
      view=freeRenderer(canvas.current,project.format!,false,images,project)
      let tick=0,last=performance.now()
      const loop=(now:number)=>{
        if(stopped)return
        try{
          const due=Math.min(total-tick,Math.floor((now-last)*HZ/1000*rate.current),HZ)
          if(due>0){
            for(let i=0;i<due;i++)game.step(decode(tape,tick++*4))
            last=now
            view!.draw(localizedFrame(game.frame(),'en'))
            setProgress(tick/total)
          }
          if(tick<total)request=requestAnimationFrame(loop)
        }catch{setError('This round could not be shown.')}
      }
      request=requestAnimationFrame(loop)
    }).catch((e:Error)=>{if(!stopped)setError(e.message)})
    return ()=>{stopped=true;cancelAnimationFrame(request);view?.dispose()}
  },[id,entry,run])
  return <div className="contest-watch">{error?<p className="site-error" role="alert">{error}</p>:<>
    <canvas key={run} ref={canvas} aria-label="Recorded round"/><progress value={progress} max={1} aria-label="Progress"/>
    <div className="site-actions">{[1,2,4].map(n=><button type="button" key={n} className="outline" aria-pressed={speed===n} onClick={()=>setSpeed(n)}>{n}×</button>)}
      <button type="button" className="outline" onClick={()=>{setProgress(0);setRun(n=>n+1)}}>From the start</button></div></>}</div>
}
