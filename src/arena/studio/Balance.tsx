import {useEffect,useRef,useState} from 'react'
import type {ArenaSpec} from '../types'
import {getHero} from '../catalog'
import {teamNames} from '../world'
import {estimate,summary,type Snapshot} from './balanceReport'
import {Suggest} from './Suggest'
import './balance.css'

function Results({r,spec}:{r:Snapshot;spec:ArenaSpec}){
  const [order,sort]=useState('pairs')
  const bluePercent=Math.round(100*r.blue/r.done)
  const [blue,red]=teamNames(spec)
  const side=estimate(r.pairs+r.blueSweeps-r.redSweeps,r.pairs)
  const rows=[...r.results]
  const lost=r.done-r.blue
  if(order==='rate')rows.sort((a,b)=>(b.pairs?b.pairedWins/b.pairs:-1)-(a.pairs?a.pairedWins/a.pairs:-1))
  if(order==='name')rows.sort((a,b)=>getHero(spec,a.id)!.name.localeCompare(getHero(spec,b.id)!.name))
  const notes:string[]=[]
  if(!r.pairs)notes.push('One match is a playtest. Try 10 matches to see both sides of each draft.')
  else {
    if(r.pairs<10)notes.push('Early sample. Use 100 matches before making a balance decision.')
    if(side&&(side.low>50||side.high<50))
      notes.push('Check the '+(side.low>50?blue:red)+' advantage. Compare tower coverage, camp access and routes on both sides.')
    if(!rows.some(h=>h.pairs))notes.push('The same heroes appeared on both teams. Expand the roster to compare individual heroes.')
    if(r.decisions>r.done/2)notes.push('Most matches reached the timer. Test longer matches or lower tower health.')
  }
  if(!notes.length)notes.push('Compare a single rule change using the same drafts. Human playtests can reveal problems the bots miss.')
  return <>
    <div data-testid="balance-results" className="rb-results">
      <div className="rb-line"><b>{r.done} / {r.rounds} matches</b><span data-testid="balance-pairs">{r.pairs} mirrored {r.pairs===1?'pair':'pairs'}</span></div>
      <progress aria-label="Matches simulated" value={r.done} max={r.rounds}/>
      <div className="rb-line rb-sides"><b>{blue} · {r.blue} {r.blue===1?'win':'wins'}</b><b>{lost} {lost===1?'win':'wins'} · {red}</b></div>
      <div className="rb-share" aria-label={blue+' '+bluePercent+'%, '+red+' '+(100-bluePercent)+'%'}><i style={{width:bluePercent+'%'}}/></div>
      <div className="rb-totals">
        <div><b>{bluePercent}%</b><small>{blue} win rate</small></div>
        <div><b>{Math.floor(r.seconds/60)}m {r.seconds%60}s</b><small>Mean duration</small></div>
        <div><b>{r.decisions}</b><small>At time limit</small></div>
      </div>
      {side&&<div className="rb-drafts">
        <p>{blue} swept {r.blueSweeps} of {r.pairs} pairs. {red} swept {r.redSweeps}. The same lineup won on both sides in {r.pairs-r.blueSweeps-r.redSweeps} of {r.pairs} pairs.</p>
        <small>Estimated {blue} win rate across completed pairs · {side.percent}% ({side.low}–{side.high}%)</small>
      </div>}
    </div>
    <div className="rb-notes">{notes.map(n=><p key={n}>{n}</p>)}</div>
    <div className="rb-line"><h3>Hero results</h3>
      <select aria-label="Order hero results" value={order} onChange={e=>sort(e.target.value)}>
        <option value="pairs">Most pairs</option><option value="rate">Paired win rate</option><option value="name">Hero name</option>
      </select>
    </div>
    <small>{r.pairs?'Paired win rates show how often a hero won across both sides. A wide range means there is more uncertainty.':'Run at least 10 matches to see paired win rates and uncertainty.'}</small>
    <div className="rb-list" data-testid="balance-heroes">
      {rows.map(h=>{
        const hero=getHero(spec,h.id)!
        const band=estimate(h.pairedWins,h.pairs)
        return <div className="rb-hero" key={h.id}>
          <div><b><i style={{background:hero.color}}/><bdi>{hero.name}</bdi></b>
            <small>{h.wins}/{h.picks} wins · {h.kills}/{h.deaths} K/D</small></div>
          {band?<div>
            <div className="rb-line"><b>{band.percent}%</b><span>{h.pairs} {h.pairs===1?'pair':'pairs'} · {band.low}–{band.high}%</span></div>
            <div className="rb-band">
              <i style={{left:band.low+'%',width:band.high-band.low+'%'}}/>
              <b style={{left:band.percent+'%'}}/>
            </div>
          </div>:r.pairs?<small>No pair with this hero on just one team</small>:null}
        </div>
      })}
    </div>
    <details className="rb-method">
      <summary>How to read the ranges</summary>
      <p>Wins and kills include every pick. The paired rate uses complete, side-swapped drafts where a hero appeared on just one lineup. Multiple copies on that lineup count once. The middle mark shows 50%.</p>
      <p>The bars show conservative 95% ranges using Hoeffding’s inequality. Each draft contributes zero, half or one point. The estimate assumes independent drafts and covers one metric at a time. Team composition, bot behavior and repeatable seeds limit what you can infer about human play.</p>
    </details>
  </>
}
export function Balance({spec,rounds,discuss,edit}:{spec:ArenaSpec;rounds:number;discuss?: (summary:string)=>void;edit:(next:ArenaSpec)=>void}){
  const [changed,note]=useState(false)
  const job=useRef<Worker>(undefined)
  const [snapshot,show]=useState<Snapshot>()
  const [status,set]=useState('')
  const [active,busy]=useState(false)
  useEffect(()=>{
    if(rounds)run(rounds)
    else {show(undefined);busy(false);set('')}
    return ()=>{job.current?.terminate();job.current=undefined}
  },[spec,rounds])
  function stop(message:string){
    job.current?.terminate()
    job.current=undefined
    set(message)
    busy(false)
  }
  function run(rounds:number){
    if(job.current)return
    show(undefined)
    set('Simulating bot matches on this device…')
    busy(true)
    try{
      const w=new Worker(new URL('./balance.worker.ts',import.meta.url),{type:'module'})
      job.current=w
      w.onerror=()=>{if(w===job.current)stop('A simulation failed. Check your rules and try again.')}
      w.onmessage=({data}:{data:Snapshot})=>{
        if(w!==job.current)return
        show(data)
        if(data.done===rounds)stop('Simulation complete')
      }
      w.postMessage({spec,rounds})
    }catch{stop('Unable to start the simulation on this device.')}
  }
  return <section className="rd-stack rb-panel">
    <Suggest spec={spec} use={next=>{note(true);edit(next)}}/>
    {changed&&<p role="status" className="rs-good">The settings are changed. Choose Preview changes to keep them, or Undo.</p>}
    <h3>Match balance</h3>
    <p>Run bot matches locally. In batches of 10 or 100, each lineup plays both sides of the same map. Repeat a batch after an edit to compare the same draft seeds.</p>
    <div className="rd-tools">
      {[1,10,100].map(n=><button key={n} data-testid={'balance-'+n} disabled={active} onClick={()=>run(n)}>Run {n} {n===1?'match':'matches'}</button>)}
      {active&&<button onClick={()=>stop('Simulation stopped')}>Stop</button>}
    </div>
    <div className="rb-line"><p role="status">{status}</p>
      {snapshot&&!active&&discuss&&<button onClick={()=>discuss(summary(snapshot))}>Use results in chat</button>}
    </div>
    {snapshot&&<Results r={snapshot} spec={spec}/>}
  </section>
}
