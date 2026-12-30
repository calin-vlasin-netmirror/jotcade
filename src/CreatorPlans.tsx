import {locale} from './i18n/language'
import {useEffect,useState} from 'react'
import {Check, Circle, Coins, CreditCard, LockKeyhole, RefreshCw} from 'lucide-react'
import {api} from './projects'
import {commerceOpen} from './deploymentTarget'
import {offers,type SKU,type PlanStatus} from './studioOffers'
import {coins as amount,gameCeiling,giftTotal,type CoinStatus,type GiftKind} from './coins'
import {modelName,tierInfo,tiers} from './modelTiers'
import {Modal} from './ui'
import './creatorPlans.css'
import {SponsorEarnings} from './Sponsorship'

const money=(cents:number)=>'$'+(cents/100).toFixed(2)
const date=(t:number)=>new Date(t).toLocaleDateString(locale,{month:'short',day:'numeric',year:'numeric'})
const path='/api/creator/plans'
const giftText:Record<GiftKind,{title:string;open:string;used?:string}>={
  welcome:{title:'Welcome',open:'Sign in with Google or confirm an email address.',used:'This email already received its welcome coins.'},
  published:{title:'First published game',open:'Publish any game, also one from a ready-made format.'},
  return:{title:'Come back another day',open:'Open Jotcade on a new day.'},
}
const sizeNames={simple:'Small game',medium:'Medium game',complex:'Large game'}

function Wallet({status,busy,test}:{status:CoinStatus;busy:boolean;test:(on:boolean)=>void}){
  const {active,tester,balance,free,paid,steps,recent}=status
  return <>
    {tester&&<div className="coin-tester"><p>{active?'You are using coins like a new creator would.':'You are an invited tester. AI is free on this account and uses no coins.'}</p>
      <button className="outline" disabled={busy} onClick={()=>test(!active)}>{active?'Go back to free testing':'Try it with coins'}</button></div>}
    {active&&<>
      <p className="coin-balance"><Coins aria-hidden="true"/><b>{amount(balance)}</b><small>{free.toLocaleString('en')} free · {paid.toLocaleString('en')} bought</small></p>
      <section className="coin-list" aria-label="Free coins"><h3>Free coins</h3>
        <ul className="coin-steps">{steps.map(({kind,coins,done,of,state})=><li key={kind} data-state={state}>
          {state==='done'?<Check aria-hidden="true"/>:state==='locked'?<LockKeyhole aria-hidden="true"/>:<Circle aria-hidden="true"/>}
          <span><b>{giftText[kind].title}{of>1&&' · '+done+' of '+of}</b>
            {state!=='done'&&<small>{state==='used'?giftText[kind].used:state==='locked'?'Opens after your welcome coins.':giftText[kind].open}</small>}</span>
          <b>{state==='done'?'Added':'+'+coins}</b></li>)}</ul>
      </section>
    </>}
    <Prices/>
    {active&&!!recent.length&&<details><summary>Recent use</summary><ul className="coin-steps">{recent.map((r,i)=>
      <li key={i}><span><b>{r.what}</b><small>{date(r.at)} · {modelName(r.model)}</small></span><b>−{r.coins}</b></li>)}</ul></details>}
  </>
}
const Prices=()=><section className="coin-list" aria-label="What a game costs"><h3>What a game costs</h3>
  <ul className="coin-steps">{tiers.map(t=><li key={t}><span><b>{sizeNames[t]}</b><small>{tierInfo[t].reason[0].toUpperCase()+tierInfo[t].reason.slice(1)}</small></span><b>up to {gameCeiling(t)}</b></li>)}</ul>
  <p>Studio picks the AI model for the size of your idea and shows the highest price before you start. You pay for the work that was used. Failed attempts, automatic repairs and checks are free. So are ready-made formats, the visual editor, publishing and playing.</p>
</section>

/** Balance, free coins and plans. `modal` opens it over the Studio instead of behind a button. */
export function CreatorPlans({summary=false,modal}:{summary?:boolean;modal?:()=>void}){
  const [open,show]=useState(!!modal||!summary&&new URLSearchParams(location.search).has('plans'))
  const [status,set]=useState<PlanStatus>()
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const [note,notify]=useState(new URLSearchParams(location.search).get('result')==='submitted'?'Checkout submitted. Refresh to check payment confirmation.':'')
  const preview=status?.mode==='preview'
  const test=status?.mode==='test'
  const wallet=status?.coins
  async function update(action='status',sku?:SKU,on?:boolean){
    wait(true);fail('')
    try{
      if(action!=='status'){
        const result=await api<{url?:string;ok?:boolean}>(path,{action,sku,on})
        if(result.url){location.assign(result.url);return}
        notify(action==='coins'?on?'Coins are on for this account.':'Free testing is on again.':
          action==='reset'?'Preview reset.':'Simulated purchase recorded. No money moved.')
      }
      // Only the open window needs to know whether the plan renews. That takes a question to Stripe.
      set(await api<PlanStatus>(path,{action:'status',...(open?{check:true}:{})}))
    }catch(e){fail(e instanceof Error?e.message:'Could not load plans.')}finally{wait(false)}
  }
  // The first visit of the day adds that day's free coins, so ask right away.
  useEffect(()=>{if(!summary&&(open||!status))void update()},[open])
  const priced=summary||!!wallet
  const name=(key:SKU)=>priced&&key==='pack'?offers.pack.coins+' coins':offers[key].name
  const options=<div className="plan-grid">
    <div><span><b>Free</b><small>{priced?'Up to '+amount(giftTotal)+' as you start':'Play, publish and share games'}</small></span><b>$0</b></div>
    {(Object.keys(offers) as SKU[]).map(key=>{
      const item=offers[key],pack=key==='pack'
      return <div key={key} className={status?.plan===key?'current':''}>
        <span><b>{name(key)}</b><small>{priced?pack?'One-time pack · No expiry':item.coins.toLocaleString('en')+' coins every month':
          item.credits+' extra builds '+(pack?'· one-time pack':'per month')}</small></span>
        <span><b>{money(item.amount)}</b><small>{pack?'once':'/ month'}</small></span>
        {!summary&&status&&status.mode!=='off'&&(pack||!status.plan?
          <button className="outline" disabled={busy} aria-label={(preview?'Simulate ':'Choose ')+name(key)}
            onClick={()=>update('checkout',key)}>{preview?'Simulate':test?'Test':'Select'}</button>:status.plan===key&&<Check/>)}
      </div>
    })}
  </div>
  if(summary)return <><p>New creators get up to {amount(giftTotal)} for free. After that, coins pay for the AI that builds your games. Prices in USD, preview on staging. Players always play for free.</p>
    <Prices/>{options}<a className="outline" href="/my-games?plans=1">View coins and plans</a></>
  const title=wallet?'Coins':'Creator plans'
  return <>
    {!modal&&<button className="outline" onClick={()=>show(true)}>{wallet?<><Coins/>{wallet.active?amount(wallet.balance):'Coins'}</>:<><CreditCard/>Creator plans</>}</button>}
    {open&&<Modal title={title} busy={busy} close={()=>{show(false);modal?.();if(location.search.includes('plans='))history.replaceState(null,'','/my-games')}}>
      {wallet&&<Wallet status={wallet} busy={busy} test={on=>void update('coins',undefined,on)}/>}
      {wallet&&<h3>{wallet.active?'Get more coins':'Plans'}</h3>}
      {preview&&<p className="plan-tag">Preview only · No charges or spendable {wallet?'coins':'credits'}</p>}
      {test&&<p className="plan-tag">Stripe sandbox · Use test cards only</p>}
      {status?.seller&&<p>The price already includes VAT or sales tax. You pay on Stripe’s page, in your own currency where possible. Stripe sells the coins for us, sends the receipt and helps with refunds.</p>}
      {status?.mode==='off'&&<p>{wallet?'You cannot buy coins yet. Your free coins work as usual.':'Checkout is unavailable.'}</p>}
      {status&&!wallet&&<p><b>{status.credits} {preview?'simulated ':''}extra credits</b>{status.expires?' · Plan through '+date(status.expires):''}
        {status.unlimited&&<><br/>Unlimited staging access. Builds do not use credits here.</>}</p>}
      {wallet&&status.plan&&status.expires&&(status.renews===undefined?<p>{offers[status.plan].name} plan through {date(status.expires)}</p>:
        status.renews?<p>{offers[status.plan].name} plan, renews on {date(status.expires)}</p>:
        <p><b>{offers[status.plan].name} plan until {date(status.expires)}. It will not renew.</b> You keep its coins until then.</p>)}
      {!(wallet&&status.mode==='off')&&options}
      {wallet?<p>All prices in USD. Plans renew monthly. Coins from a plan last until the end of its month, coins from a pack do not expire. Coins only pay for AI on Jotcade. They cannot be exchanged for money and are separate from the test coins in the market.</p>:
        <p>All prices in USD. Plans renew monthly. Monthly credits expire at the end of each billing period. Packs do not expire. On metered accounts, one successful generation uses one extra credit after the free allowance. Shared budgets still apply.</p>}
      {note&&<p role="status">{note}</p>}{error&&<p role="alert">{error}</p>}
      {status?.canManage&&<button disabled={busy} className="outline" onClick={()=>update('portal')}>{status.renews===false?'Manage subscription':'Manage or cancel subscription'}</button>}
      {!!status?.history.length&&<details><summary>Recent purchases</summary>{status.history.map((r,i)=>
        <p key={i}>{date(r.at)} · {name(r.sku)} · {money(r.amount)}{wallet&&!r.voided?' · '+amount(r.remaining)+' left':''} {r.voided?'· Reversed':''}</p>)}</details>}
      <button disabled={busy} className="outline" onClick={()=>update()}><RefreshCw/> Refresh balance</button>
      {!modal&&commerceOpen&&<SponsorEarnings/>}
      {preview&&!!status?.history.length&&<button disabled={busy} onClick={()=>update('reset')}>Reset preview</button>}
    </Modal>}
  </>
}
