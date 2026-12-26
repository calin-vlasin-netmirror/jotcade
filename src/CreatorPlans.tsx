import {useEffect,useState} from 'react'
import {Check, CreditCard, RefreshCw} from 'lucide-react'
import {api} from './projects'
import {offers,type SKU,type PlanStatus} from './studioOffers'
import {Modal} from './ui'
import './creatorPlans.css'
import {SponsorEarnings} from './Sponsorship'

const money=(cents:number)=>'$'+(cents/100).toFixed(2)
const date=(t:number)=>new Date(t).toLocaleDateString('en',{month:'short',day:'numeric',year:'numeric'})
const path='/api/creator/plans'

export function CreatorPlans({summary=false}:{summary?:boolean}){
  const [open,show]=useState(!summary&&new URLSearchParams(location.search).has('plans'))
  const [status,set]=useState<PlanStatus>()
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const [note,notify]=useState(new URLSearchParams(location.search).get('result')==='submitted'?'Checkout submitted. Refresh to check payment confirmation.':'')
  const preview=status?.mode==='preview'
  const test=status?.mode==='test'
  async function update(action='status',sku?:SKU){
    wait(true);fail('')
    try{
      if(action!=='status'){
        const result=await api<{url?:string;ok?:boolean}>(path,{action,sku})
        if(result.url){location.assign(result.url);return}
        notify(action==='reset'?'Preview reset.':'Simulated purchase recorded. No money moved.')
      }
      set(await api<PlanStatus>(path,{action:'status'}))
    }catch(e){fail(e instanceof Error?e.message:'Could not load plans.')}finally{wait(false)}
  }
  useEffect(()=>{if(open)void update()},[open])
  const options=<div className="plan-grid">
    <div><span><b>Free</b><small>Play, publish and share games</small></span><b>$0</b></div>
    {(Object.keys(offers) as SKU[]).map(key=>{
      const item=offers[key],pack=key==='pack'
      return <div key={key} className={status?.plan===key?'current':''}>
        <span><b>{item.name}</b><small>{item.credits} extra builds {pack?'· one-time pack':'per month'}</small></span>
        <span><b>{money(item.amount)}</b><small>{pack?'once':'/ month'}</small></span>
        {!summary&&status&&status.mode!=='off'&&(pack||!status.plan?
          <button className="outline" disabled={busy} aria-label={(preview?'Simulate ':'Choose ')+item.name}
            onClick={()=>update('checkout',key)}>{preview?'Simulate':test?'Test':'Select'}</button>:status.plan===key&&<Check/>)}
      </div>
    })}
  </div>
  if(summary)return <><p>Creator plans · USD. Preview pricing on staging. Players always play for free.</p>{options}
    <a className="outline" href="/my-games?plans=1">View creator plans</a></>
  return <>
    <button className="outline" onClick={()=>show(true)}><CreditCard/>Creator plans</button>
    {open&&<Modal title="Creator plans" busy={busy} close={()=>{show(false);if(location.search.includes('plans='))history.replaceState(null,'','/my-games')}}>
      {preview&&<p className="plan-tag">Preview only · No charges or spendable credits</p>}
      {test&&<p className="plan-tag">Stripe sandbox · Use test cards only</p>}
      {status?.mode==='off'&&<p>Checkout is unavailable.</p>}
      {status&&<p><b>{status.credits} {preview?'simulated ':''}extra credits</b>{status.expires?' · Plan through '+date(status.expires):''}
        {status.unlimited&&<><br/>Unlimited staging access. Builds do not use credits here.</>}</p>}
      {options}
      <p>All prices in USD. Plans renew monthly. Monthly credits expire at the end of each billing period. Packs do not expire. On metered accounts, one successful generation uses one extra credit after the free allowance. Shared budgets still apply.</p>
      {note&&<p role="status">{note}</p>}{error&&<p role="alert">{error}</p>}
      {status?.canManage&&<button disabled={busy} className="outline" onClick={()=>update('portal')}>Manage or cancel subscription</button>}
      {!!status?.history.length&&<details><summary>Recent purchases</summary>{status.history.map((r,i)=>
        <p key={i}>{date(r.at)} · {offers[r.sku].name} · {money(r.amount)} {r.voided?'· Reversed':''}</p>)}</details>}
      <button disabled={busy} className="outline" onClick={()=>update()}><RefreshCw/> Refresh balance</button>
      <SponsorEarnings/>
      {preview&&!!status?.history.length&&<button disabled={busy} onClick={()=>update('reset')}>Reset preview</button>}
    </Modal>}
  </>
}
