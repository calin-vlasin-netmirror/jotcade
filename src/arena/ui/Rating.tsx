import {useEffect,useState} from 'react'
import {Clock3,Search,Trophy,Users} from 'lucide-react'
import type {useArenaNet} from '../net/client'
import './rating.css'

type Net=ReturnType<typeof useArenaNet>
type Rating=NonNullable<Net['matchmaking']>

export function RatingStatus({info,queue=false}:{info:Rating;queue?:boolean}){
  const label=!info.eligible?'Guest · Unranked':queue?'Signed in':info.ranked?'Rated':'Unranked'
  return <span className="rf-rating" data-testid="arena-rating-status" data-rated={info.ranked}>
    {info.ranked?<Trophy/>:<Users/>}{label}
  </span>
}

export function Queue({net,seats}:{net:Net;seats:number}){
  const info=net.matchmaking
  const [time,setTime]=useState<number>()
  useEffect(()=>{
    if(!info)return
    // Schedule against the server's remaining time. A device clock can be
    // minutes off and the page may have been backgrounded for several seconds.
    const end=performance.now()+1000*info.seconds
    const tick=()=>setTime(Math.max(0,Math.ceil((end-performance.now())/1000)))
    tick()
    const id=setInterval(tick,250)
    return ()=>clearInterval(id)
  },[info?.seconds,net.starts])
  if(!info)return <p role="status">Getting your matchmaking details…</p>
  const seconds=Math.min(time??info.seconds,info.seconds)
  const players=net.people.filter(p=>p.connected).length
  return <section className="rf-queue" data-testid="arena-queue" aria-label="Quick match queue">
    <div className="rf-qline">
      <RatingStatus info={info} queue/>
      <span><Users/>{players}/{seats} players</span>
      <span><Clock3/><b data-testid="arena-queue-time">{seconds?seconds+'s left':'Starting…'}</b></span>
    </div>
    <progress aria-label="Match search" max={20} value={Math.max(0,20-seconds)}/>
    <div className="rf-qcolumns">
      <div><small>{info.eligible?'Your rating':'Guest baseline'}</small><b data-testid="arena-queue-rating">{info.rating}</b></div>
      <div><small>Search range</small><b data-testid="arena-queue-range">±{info.range}</b></div>
      <div><small>Opponents</small><b>{info.opponents}</b></div>
    </div>
    <p><Search/>The rating range widens as you wait. A full room starts immediately. Bots fill open seats when the timer ends.</p>
    <p>{info.eligible?'Rating changes only when both sides have the same number of signed-in players.':'Guests play each other in a separate queue. Sign in before your next match to earn a rating.'}</p>
  </section>
}

export function RatingResult({info}:{info:Rating}){
  const [waiting,wait]=useState(true)
  useEffect(()=>{
    if(!info.ranked||info.delta!==undefined)return
    const timer=setTimeout(()=>wait(false),8000)
    return ()=>clearTimeout(timer)
  },[info.ranked,info.delta])
  return <div className="rf-settlement" data-testid="arena-rating-result" role="status">
    <RatingStatus info={info}/>
    {!info.ranked?<p>{info.eligible?'The teams had different numbers of human players. Your rating stays at '+info.rating+'.':'Guest matches do not affect ratings.'}</p>:
      info.delta===undefined?<p>{waiting?'Updating rating…':'Rating update pending. Check Rankings from hero selection for your latest score.'}</p>:
        <div className="rf-change"><span>Rating</span><b>{info.rating-info.delta} → {info.rating}</b>
          <strong data-testid="arena-rating-delta" data-loss={info.delta<0}>{info.delta>0?'+':''}{info.delta}</strong>
        </div>}
  </div>
}
