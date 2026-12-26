import {useRef,useState} from 'react'
import {ArrowLeft,ChartNoAxesColumn,Copy,RefreshCw} from 'lucide-react'
import {api} from './projects'
import {Modal} from './ui'
import './creator-insights.css'
import './creator-insights-panel.css'
import {compareOpenings,optimizationKey,type Experiment} from './optimization'
import {adviceFor,aggregate,checkInsights,checkLab,comparison,devices,num,rate,stageLosses,zone,type Insights} from './creatorInsightsMetrics'

const endpoint='/api/games/insights'
type Game={project:string;path?:string;title?:string}
function Retention({day,eligible,returned}:{day:number;eligible:number;returned:number}){
  return <div className="insight-retention">
    <strong>Day {day}</strong>
    {eligible>0&&<progress aria-label={'Day '+day+' return rate'} value={returned} max={eligible}/>}
    <span>{eligible?rate(returned,eligible)+' · '+num(returned)+' of '+num(eligible):'Waiting for a full return day'}</span>
  </div>
}
function Audience({data}:{data:Pick<Insights,'eligible1'|'eligible7'|'returned1'|'returned7'>}){
  return <>
    <Retention day={1} eligible={data.eligible1} returned={data.returned1}/>
    <Retention day={7} eligible={data.eligible7} returned={data.returned7}/>
  </>
}

function Overview({data}:{data:Insights}){
  const [selected,choose]=useState<number>()
  const latest=data.releases[0]
  const prior=data.releases.slice(1).find(r=>r.number===selected)??data.releases[1]
  const delta=latest&&prior?comparison(latest,prior):undefined
  return <>
    <h3>All releases</h3>
    <dl className="insight-totals">
      {([['Starts',data.starts],['Verified finishes',data.finishes],['Wins',data.wins],['Signed-in finishers',data.players]] as const)
        .map(([label,value])=><div key={label}><dt>{label}</dt><dd>{num(value)}</dd></div>)}
    </dl>
    <p>Verified finishes include public wins and losses confirmed by Jotcade.</p>
    {!latest?<p className="insight-callout">Release data is unavailable. Try refreshing this report.</p>:
    <section className="insight-block" aria-label="Release comparison">
      <div className="insight-line">
        <h3>Release {latest.number} · Win rate</h3>
        {prior&&<label>Compare with <select value={prior.number} onChange={e=>choose(Number(e.target.value))}>
          {data.releases.slice(1).map(r=><option key={r.number} value={r.number}>Release {r.number}</option>)}
        </select></label>}
      </div>
      {(prior?[latest,prior]:[latest]).map(r=><div key={r.number} className="insight-rate">
        <span>R{num(r.number)}</span>
        <div className="insight-track" aria-hidden><i style={{width:r.finishes?r.wins/r.finishes*100+'%':'0%'}}/></div>
        <strong>{rate(r.wins,r.finishes)}</strong>
        <small>{num(r.wins)} of {num(r.finishes)} finishes</small>
      </div>)}
      {latest.finishes===0?<p>{latest.starts>0?'No verified finishes on this release yet. A start without a result can still be in progress. Open the lab to check devices.':
        'No starts on this release yet. Open the playtest lab to create a link for your first testers.'}</p>:
        <p>{delta??(prior?'The comparison release has no verified finishes.':'Win rate counts wins per verified finish.')}
          {prior&&delta&&' '+(Math.min(latest.finishes,prior.finishes)<10?'Small sample. Play more rounds before drawing conclusions.':
            'Different groups can play each release. Check the lab before changing the game.')}</p>}
      <details>
        <summary>Latest releases</summary>
        <table aria-label="Latest releases">
          <thead><tr><th>Release</th><th>Starts</th><th>Finishes</th><th>Wins</th></tr></thead>
          <tbody>{data.releases.map(r=><tr key={r.number}><th scope="row">R{r.number}</th>
            <td>{num(r.starts)}</td><td>{num(r.finishes)}</td><td>{num(r.wins)}</td></tr>)}</tbody>
        </table>
      </details>
    </section>}
    <h3>Returning players</h3>
    <p>Signed-in players who finished another verified round exactly 1 or 7 days after their first finish. Only complete UTC days count.</p>
    <Audience data={data}/>
  </>
}

export function CreatorInsights({project,path,title}:Game){
  const [open,show]=useState(false)
  const [data,set]=useState<Insights>()
  const [lab,update]=useState<Experiment>()
  const [error,report]=useState('')
  const [busy,wait]=useState(false)
  const sequence=useRef(0)
  const retry=useRef<'lab'|'overview'>('overview')
  async function load(view:'overview'|'lab',mode?:Experiment['mode']){
    const id=++sequence.current
    retry.current=view
    wait(true);report('');show(true)
    try{
      if(view==='lab'){
        const next=checkLab(await api<Experiment>(endpoint,{action:'lab',project,mode,release:lab?.release}))
        if(id===sequence.current)update(next)
      }else{
        const next=checkInsights(await api<Insights>(endpoint,{project}))
        if(id===sequence.current){set(next);update(undefined)}
      }
    }catch(e){if(id===sequence.current)report((e as Error).message)}
    finally{if(id===sequence.current)wait(false)}
  }
  function close(){
    sequence.current++
    show(false);wait(false);set(undefined);update(undefined);report('')
  }
  return <>
    <button type="button" className="outline" onClick={()=>load('overview')} disabled={busy}>
      <ChartNoAxesColumn aria-hidden/>Player insights</button>
    {open&&<Modal title="Player insights" close={close}>
      <section className="creator-insights insight-panel" aria-busy={busy}>
        {title&&<strong dir="auto" className="insight-title">{title}</strong>}
        {data&&<div className="insight-line insight-actions">
          {lab?<button className="outline" disabled={busy} onClick={()=>load('overview')}><ArrowLeft aria-hidden/>Overview</button>:
            <button className="primary" disabled={busy} onClick={()=>load('lab')}>Open playtest lab</button>}
          <button type="button" className="outline" disabled={busy} onClick={()=>load(lab?'lab':'overview')}>
            <RefreshCw aria-hidden/>{lab?'Refresh playtest lab':'Refresh'}</button>
        </div>}
        {busy&&<p role="status">Checking verified rounds…</p>}
        {error&&<div role="alert">{error} {data&&'Showing the last available report.'}
          <button type="button" className="outline" onClick={()=>load(retry.current)}>Retry</button></div>}
        {lab?<OptimizationLab key={lab.release} project={project} path={path} data={lab} busy={busy||!!error} change={mode=>load('lab',mode)}/>:
          data&&<Overview data={data}/>}
      </section>
    </Modal>}
  </>
}

function PromptEditor({project,suggestion,disabled}:{project:string;suggestion:string;disabled:boolean}){
  const [text,edit]=useState<string>()
  const [error,fail]=useState('')
  const prompt=text??suggestion
  function review(){
    try{
      sessionStorage.setItem(optimizationKey(project),prompt.trim())
      location.assign('/studio/'+project)
    }catch{fail('This browser blocked the handoff. Copy your prompt and paste it into Studio.')}
  }
  return <>
    <label>Edit the test prompt
      <textarea value={prompt} onChange={e=>edit(e.target.value)} maxLength={500} rows={4}/>
    </label>
    <div className="insight-line">
      <small>{prompt.length}/500</small>
      {prompt!==suggestion&&<button className="outline" onClick={()=>edit(undefined)}>Reset suggestion</button>}
      <button className="primary" disabled={disabled||!prompt.trim()} onClick={review}>Review prompt in Studio</button>
    </div>
    <p>Opens an editable message in this tab. Nothing runs until you submit it in Studio.</p>
    {error&&<p role="alert">{error}</p>}
  </>
}

function LossMap({spots}:{spots:Experiment['spots']}){
  const stages=[...new Set(spots.map(s=>s.stage))]
  const [stage,select]=useState(stages[0])
  const focus=stages.includes(stage)?stage:stages[0]
  const {cells,missing,total}=stageLosses(spots,focus)
  const [chosen,choose]=useState<number>()
  const hot=cells.find(c=>c.cell===chosen)??cells[0]
  const peak=Math.max(1,cells[0]?.losses??1)
  const positions=new Map(cells.map(c=>[c.cell,c.losses]))
  return <section className="insight-block">
    <div className="insight-line">
      <h3>Loss map</h3>
      <label>View <select aria-label="Loss map stage" value={focus} onChange={e=>{select(Number(e.target.value));choose(undefined)}}>
        {stages.map(s=><option key={s} value={s}>Stage {s}</option>)}
      </select></label>
    </div>
    {hot?<div className="insight-loss">
      <div className="loss-map" aria-hidden>{Array.from({length:100},(_,i)=>{
        const n=positions.get(i)??0
        return <span key={i} title={zone(i)+' · '+num(n)+' losses'} data-active={i===hot.cell}
          style={{backgroundColor:'rgba(223,92,67,'+(.07+.62*n/peak)+')'}}>{n>99?'99+':n||''}</span>
      })}</div>
      <div>
        <label>Inspect a zone
          <select value={hot.cell} onChange={e=>choose(Number(e.target.value))}>
            {cells.map(c=><option key={c.cell} value={c.cell}>{zone(c.cell)}</option>)}
          </select>
        </label>
        <p aria-live="polite"><strong>{num(hot.losses)} of {num(total)} losses</strong> ended in the selected square.</p>
        <p>Brighter squares have more verified losses. Check the approach to this zone in the preview.</p>
      </div>
    </div>:<p>Position unavailable for this stage.</p>}
    {missing>0&&<p>Losses without location data on stage {focus} · {num(missing)}</p>}
  </section>
}

function Traffic({path,channels}:{path:string;channels:Experiment['channels']}){
  const [channel,pick]=useState('discord')
  const [feedback,set]=useState({link:'',message:''})
  const link=location.origin+path+'?via='+channel
  const field=useRef<HTMLInputElement>(null)
  async function copy(){
    try{await navigator.clipboard.writeText(link);set({link,message:'Campaign link copied.'})}
    catch{if(field.current?.value===link){field.current.select();set({link,message:'Select Copy to copy this link manually.'})}}
  }
  return <section className="insight-block">
    <div className="insight-line">
      <h3>Find my players</h3>
      <label>Share on <select value={channel} onChange={e=>{pick(e.target.value);set({link:'',message:''})}}>
        {['Discord','TikTok','YouTube','Newsletter','Community'].map(c=><option value={c.toLowerCase()} key={c}>{c}</option>)}
      </select></label>
    </div>
    <p>Use a different link for each channel. Anyone can change a tag. Rates show verified finishes per tracked start on this release.</p>
    <div className="insight-copy">
      <input ref={field} aria-label="Campaign link" readOnly value={link} onFocus={e=>e.target.select()}/>
      <button className="outline" onClick={copy}><Copy aria-hidden/>Copy campaign link</button>
    </div>
    <p role="status">{feedback.link===link?feedback.message:''}</p>
    {channels.length>0&&<table><caption>Traffic by link</caption>
      <thead><tr><th>Channel</th><th>Starts</th><th>Finishes</th><th>Rate</th></tr></thead>
      <tbody>{channels.map(c=><tr key={c.channel}><th scope="row">{c.channel}</th><td>{num(c.starts)}</td>
        <td>{num(c.verified)}</td><td>{rate(c.verified,c.starts)}</td></tr>)}</tbody></table>}
  </section>
}

function OptimizationLab({project,path,data,busy,change}:Game&{data:Experiment;busy:boolean;change:(m:Experiment['mode'])=>void}){
  const {groups,spots,channels,retention}=data
  const advice=adviceFor(data)
  const overall=aggregate(groups)
  return <>
    <section className="insight-block insight-action">
      <h3>Release {data.release} · Suggested next test</h3>
      <p>{advice.summary}</p>
      {advice.prompt&&<PromptEditor project={project} suggestion={advice.prompt} disabled={busy}/>}
    </section>
    {!!groups.length&&<section className="insight-block">
      <h3>Round results by device</h3>
      <p>{num(overall.verified)} of {num(overall.starts)} tracked starts have a verified result. Rounds can be unfinished or still in play.</p>
      <table aria-label="Round results by device">
        <thead><tr><th>Device</th><th>Starts</th><th>Finishes</th><th>Wins</th><th>Avg.</th></tr></thead>
        <tbody>{devices(groups).map(g=><tr key={g.device}><th scope="row">{g.device}</th><td>{num(g.starts)}</td>
          <td>{num(g.verified)}</td><td>{num(g.wins)}</td><td>{g.verified?num(Math.round(g.seconds/g.verified))+'s':'—'}</td></tr>)}</tbody>
      </table>
      <p>Average time covers verified rounds only, across all openings.</p>
    </section>}
    {!!spots.length&&(spots.some(s=>s.cell>=0)?<LossMap spots={spots}/>:
      <p>Loss map unavailable. The game did not report final positions.</p>)}
    <section className="insight-block">
      <h3>Opening hint</h3>
      <p>Changes apply to new plays of release {data.release}. Run A/B compares the original opening (A) with a five-second controls tip (B). Use hint shows the tip to everyone.</p>
      <div className="dc-nav" role="group" aria-label="Opening hint mode">
        {(['off','test','hint'] as const).map((m,i)=><button key={m} aria-pressed={data.mode===m} disabled={busy}
          onClick={()=>{if(m!==data.mode)change(m)}}>{['Original','Run A/B','Use hint'][i]}</button>)}
      </div>
      {(data.mode==='test'||groups.some(g=>['A','B'].includes(g.arm)))&&<>
        <dl>{compareOpenings(groups).map(g=><div key={g.arm}><dt>{g.arm==='A'?'Original':'Hint'} · {num(g.wins)} wins / {num(g.n)} starts</dt>
          <dd>{g.percent===null?'—':g.percent+'%'}</dd></div>)}</dl>
        <p>Only A/B starts count here. Restarting the test retains previous results on this release. Check sample sizes before choosing.</p>
      </>}
      {groups.length>0&&<details>
        <summary>New rounds by opening</summary>
        <table aria-label="New rounds by opening"><thead><tr><th>Group</th><th>Starts</th><th>Ends</th><th>Wins</th><th>Avg.</th></tr></thead>
          <tbody>{groups.map(g=><tr key={g.arm+g.device}><th scope="row">{g.arm} · {g.device}</th><td>{num(g.starts)}</td>
            <td>{num(g.verified)}</td><td>{num(g.wins)}</td><td>{g.verified?num(Math.round(g.seconds/g.verified))+'s':'—'}</td></tr>)}</tbody></table>
      </details>}
    </section>
    {path&&<Traffic path={path} channels={channels}/>}
    <h3>Return after first play · 28 days</h3>
    <p>Across releases, including {num(retention.guests)} opted-in guest browsers. Signed-in players and guest browsers count separately. Only complete return days count.</p>
    <Audience data={retention}/>
  </>
}
