import {useEffect,useRef,useState} from 'react'
import {Trophy} from 'lucide-react'
import type {CupView} from './cup'

type Props={slug:string;version:number;guest:string;openRoom:(code:string)=>void;returning:boolean}
export function Cup({slug,version,guest,openRoom,returning}:Props){
  const [code,edit]=useState(''),[pending,wait]=useState(false),[error,fail]=useState('')
  const [view,update]=useState<CupView>()
  const [open,expand]=useState(returning)
  const bracket=view?.bracket
  const lock=useRef<AbortController|null>(null)
  const roster=bracket?.names.filter(Boolean)??[]
  const final=bracket?.matches[2]
  async function request(op:string){
    if(lock.current)return
    const control=new AbortController()
    lock.current=control
    wait(true);fail('')
    try{
      const r=await fetch('/api/duo',{method:'POST',headers:{'Content-Type':'application/json'},redirect:'error',signal:control.signal,
        body:JSON.stringify({mode:'cup',slug,version,guest,code:bracket?.code??code,op})})
      const data=await r.json()
      if(control.signal.aborted)return
      if(!r.ok){fail(data.error||'Tournament unavailable.');return}
      update(data);edit('')
    }catch{if(!control.signal.aborted)fail('Tournament unavailable. Try again.')}
    finally{if(lock.current===control){lock.current=null;wait(false)}}
  }
  useEffect(()=>{
    if(open&&!view)void request(returning?'mine':'scores')
    return ()=>{lock.current?.abort();lock.current=null;wait(false)}
  },[open])
  return <div className="duo-cup" data-testid="duo-cup">
    <button className="outline" aria-expanded={open} onClick={()=>expand(!open)}><Trophy size={17}/>FPS Cup · 4 players</button>
    {open&&<div>
      <p>Two semifinals and one final. Each winner advances. Draws require a rematch. The bracket expires 45 minutes after creation.</p>
      <p>Sign in to compete. Your username and season results are visible on this release’s leaderboard.</p>
      <fieldset disabled={pending}>
        {!bracket?<><div className="duo-line">
          <button className="primary" onClick={()=>void request('create')}>Create cup</button>
          <button className="outline" onClick={()=>void request('mine')}>My latest cup</button>
        </div><form onSubmit={e=>{e.preventDefault();void request('enter')}}>
          <input aria-label="Cup code" maxLength={12} placeholder="Tournament code" required value={code} pattern="[A-F0-9]{12}" onChange={e=>edit(e.target.value.trim().toUpperCase())}/>
          <button className="outline" disabled={code.length!==12}>Enter cup</button>
        </form></>:<>
          <div className="duo-line"><code>{bracket.code}</code><button className="outline" onClick={()=>void request('refresh')}>Refresh bracket</button></div>
          <p>{roster.length}/4 entered · Closes {new Date(bracket.expires).toLocaleTimeString()}</p>
          {!bracket.matches.length?<><p>Share this code with three friends. They can enter from the FPS Cup panel on this page.</p>
            <p>{roster.map(x=>'@'+x).join(' · ')}</p>
            <button className="outline" onClick={()=>void request('leave')}>{bracket.seat===0?'Cancel cup':'Leave cup'}</button></>:
            bracket.matches.map(m=><div className="duo-round" key={m.round}>
              <small>{m.round===2?'Final':'Semifinal '+(m.round+1)}</small>
              <strong>@{bracket.names[m.a]} vs @{bracket.names[m.b]}</strong>
              {m.winner>=0?<span>Winner · @{bracket.names[m.winner]}</span>:m.room?
                <button className="primary" onClick={()=>openRoom(m.room!)}>Join duel</button>:<span>Pending</span>}
            </div>)}
          {final&&final.winner>=0&&<p><b>Champion · @{bracket.names[final.winner]}</b></p>}
          <button className="outline" onClick={()=>void request('scores')}>Back to season</button>
        </>}
      </fieldset>
      {error&&<p role="alert">{error}</p>}
      {view&&<section aria-label="Monthly standings">
        <h3>Season {view.season} · UTC</h3>
        <p>Only completed cups count. Champions rank first by titles, then match wins.</p>
        {view.leaders.length?<table><thead><tr><th>Player</th><th>Titles</th><th>Wins</th><th>Played</th></tr></thead>
          <tbody>{view.leaders.map(row=><tr key={row.username}><td>@{row.username}</td><td>{row.titles}</td><td>{row.wins}</td><td>{row.games}</td></tr>)}</tbody>
        </table>:<small>No completed cups on this release this month.</small>}
      </section>}
    </div>}
  </div>
}
