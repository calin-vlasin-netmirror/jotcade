import {useEffect,useState} from 'react'
import {api} from './projects'
import {Modal} from './ui'

type Status={active?:string;ready:boolean;enabled:boolean;mode:string;viewer:string|null;canBook:boolean;paused?:boolean;sandboxConnected?:boolean;recipient?:'individual'|'shared'|'pending'|'manual'}
export type Sale={kind:'club'|'sponsor';gross:number;creator:number;platform:number;paid:number;refunded:number;id?:string;pending?:{request:string;amount:number}}
export type Earnings={mode:string;rows:Sale[]}
const usd=(cents:number)=>'$'+(cents/100).toFixed(2)
const path='/api/games/sponsors'
export function Sponsorship({slug,release}:{slug:string;release?:number}){
  const [status,set]=useState<Status>()
  const [error,fail]=useState('')
  const [busy,wait]=useState(false)
  const [open,show]=useState(false)
  const endpoint=release?path:'/api/player/sponsors'
  async function refresh(){
    try{set(await api<Status>(endpoint,{action:'status',slug}))}catch{set(undefined)}
  }
  useEffect(()=>{void refresh()},[slug,release])
  async function submit(action:'configure'|'connect'='configure'){
    wait(true);fail('')
    try{
      const data=await api<{url?:string}>(endpoint,release?{action,slug,release,enabled:action==='connect'?!status?.sandboxConnected:!status?.enabled}:
        {action:'book',slug,viewer:status?.viewer})
      if(data.url)location.assign(data.url)
      else await refresh()
    }catch(e){fail(e instanceof Error?e.message:'Please retry.')}finally{wait(false)}
  }
  if(!status)return null
  if(release)return <section>
    {status.sandboxConnected!==undefined&&<>
      <label className="dc-check"><input type="checkbox" checked={status.sandboxConnected}
        disabled={busy||status.recipient==='pending'||status.recipient==='manual'||status.paused&&!status.sandboxConnected}
        onChange={()=>submit('connect')}/>Test payments with Stripe Connect</label>
      <p>{status.recipient==='individual'?'Your own Stripe Express test account receives new payments.':
        status.recipient==='pending'?'Finish verification in Earnings & payouts before accepting new payments.':
        status.recipient==='manual'?'This game uses a test recipient assigned by the platform.':
        'This game uses a shared test account. Open Earnings & payouts to set up your own.'}</p>
      <p>List a Supporter pass to offer Club at $5 a month, or enable sponsorships below. Changes save immediately. Existing subscriptions keep their original recipient until canceled.</p>
    </>}
    <label className="dc-check"><input type="checkbox" checked={status.enabled} disabled={busy||status.paused&&!status.enabled} onChange={()=>submit()}/>Accept game sponsorships</label>
    <p>Applies to future public releases too. Existing placements run until expiry. {status.paused?'New sponsorships are paused for review.':status.ready?'Seven days at $25. Your share is $20 before adjustments.':'Checkout stays off until Stripe and a verified recipient are configured.'}</p>
    {error&&<p role="alert">{error}</p>}
  </section>
  return <>
    {status.active&&<p className="dc-hint">Sponsored by @{status.active}{status.mode==='test'?' · Test placement':''}</p>}
    {status.canBook&&<button className="dc-settings" onClick={()=>show(true)}>Sponsor this game</button>}
    {open&&<Modal title="Sponsor this game" close={()=>show(false)} busy={busy}>
      <p>Your username @{status.viewer} will appear publicly on the game for seven days. This placement costs $25 USD once. The creator receives $20 before adjustments. No minimum audience is guaranteed.</p>
      {status.mode==='test'&&<p>Stripe sandbox · Use a test card only.</p>}
      <button className="primary" disabled={busy} onClick={()=>submit()}>{status.mode==='test'?'Start test checkout':'Continue to checkout'}</button>
      {error&&<p role="alert">{error}</p>}
    </Modal>}
  </>
}
export function SponsorEarnings(){
  const [data,set]=useState<Earnings>()
  const [error,fail]=useState('')
  async function load(){
    try{fail('');set(await api<Earnings>(path,{action:'earnings'}))}catch{fail('Could not load sponsorships.')}
  }
  return <details onToggle={e=>{if(e.currentTarget.open)void load()}}>
    <summary>Game earnings · Club &amp; sponsorships</summary>
    {error&&<p role="alert">{error}</p>}
    {data&&<>
      <p>{data.mode==='test'?'Stripe test activity':data.mode==='live'?'Last 50 bookings':'Checkout disabled on this server'}</p>
      {data.rows.length?<><p>Latest {data.rows.length} confirmed payments in USD after refunds.</p>
        {(['club','sponsor'] as const).map(kind=>{
          const rows=data.rows.filter(r=>r.kind===kind)
          return rows.length>0&&<p key={kind}><strong>{kind==='club'?'Club':'Sponsorships'} · {usd(rows.reduce((s,r)=>s+r.gross,0))}</strong><br/>
            Your share {usd(rows.reduce((s,r)=>s+r.creator,0))} · Jotcade {usd(rows.reduce((s,r)=>s+r.platform,0))} before processing fees</p>
        })}</>:<p>No confirmed sales. In My Games, open Remix &amp; weekly jam on a public release to opt in.</p>}
    </>}
  </details>
}
