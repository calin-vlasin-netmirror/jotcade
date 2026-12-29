import { useEffect, useState } from 'react'
import { api } from './projects'
import { financePeriods, type Allocation, type FinancePeriod, type FinanceReport, type SalesLedger, type Refundable, type MarketFinance, type CoinFinance } from './finance-types'
import { coveredByStripe } from './coinTax'
import './admin-finance.css'

const usd = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6})
const cents = (n:number) => usd.format(n/100)
const micros = (n:number) => usd.format(n/1e6)

function Receipts({name,ledger,live=false}:{name:string; ledger:SalesLedger; live?:boolean}) {
  const entries = {
    'Studio plans': cents(ledger.studioCents),
    'Coin packs': cents(ledger.packCents),
    'Sponsorships': cents(ledger.sponsorshipCents),
    'Club memberships': cents(ledger.clubCents),
    'Total sales': cents(ledger.studioCents+ledger.packCents+ledger.sponsorshipCents+ledger.clubCents),
    'Creator share': cents(ledger.creatorCents),
    'Jotcade share': cents(ledger.platformCents),
    [`Refunds & voids (${ledger.reversals})`]: cents(ledger.reversedCents),
  }
  return <article className="finance-ledger">
    <div className="admin-row"><h3>{name}</h3><span className={'admin-badge'+(live?' ok':'')}>{live?'Live':'No cash'}</span></div>
    <p>{ledger.sales} valid {ledger.sales===1?'sale':'sales'}</p>
    <dl>{Object.entries(entries).map(([label,value])=>
      <div className="admin-row" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
  </article>
}

function MarketReceipts({data}:{data:MarketFinance}){
  return <section className="admin-section" aria-label="Marketplace test receipts">
    <div className="admin-row"><h2>Marketplace · Stripe Connect</h2><span className="admin-badge">Sandbox only</span></div>
    <p>Test USD before processing fees. These amounts are separate from the sales above and from test coins.</p>
    <div className="finance-ledgers">
      {(['paid','refunded'] as const).map(state=>{
        const totals=data[state]
        return <article className="finance-ledger" key={state}>
          <div className="admin-row"><h3>{state==='paid'?'Paid orders':'Refunded orders'}</h3><span className="admin-badge">{totals.orders}</span></div>
          <p>{state==='paid'?'Current split after refunds':'Original split · '+data.reversals+' transfer '+(data.reversals===1?'reversal':'reversals')}</p>
          <dl>
            <div className="admin-row"><dt>Creators</dt><dd>{cents(totals.creatorCents)}</dd></div>
            <div className="admin-row"><dt>Collaborators</dt><dd>{cents(totals.partnerCents)}</dd></div>
            <div className="admin-row"><dt>Jotcade</dt><dd>{cents(totals.platformCents)}</dd></div>
            <div className="admin-row"><dt>{state==='paid'?'Gross sales':'Total refunded'}</dt><dd>{cents(totals.grossCents)}</dd></div>
          </dl>
        </article>
      })}
    </div>
    <p>Awaiting checkout or transfers · {data.pending} · Refunds in progress · {data.refunding}</p>
    {data.review>0&&<p role="alert">Review required for {data.review} Marketplace {data.review===1?'order':'orders'}. Check the Stripe sandbox before reconciling.</p>}
    <p>Refunds appear in the original sale period. Orders awaiting delivery use the checkout start date. Pending and flagged orders are excluded from both totals.</p>
  </section>
}

const inCurrency = (n:number,currency:string) => {
  const format=new Intl.NumberFormat('en-US',{style:'currency',currency})
  return format.format(n/10**(format.resolvedOptions().maximumFractionDigits??2))
}
const place = (code:string) => code ? new Intl.DisplayNames('en',{type:'region'}).of(code)??code : 'Unknown country'
/** One line per country, ready for a spreadsheet or an accountant. */
export function coinTable(data:CoinFinance){
  const usd=(n:number)=>(n/100).toFixed(2)
  return [['Country','Code','Sales','Paid USD','Of which tax USD','Refunded USD','Tax filed by'],...data.countries.map(c=>
    [place(c.country),c.country,String(c.sales),usd(c.grossCents),usd(c.taxCents),usd(c.refundedCents),coveredByStripe(c.country)?'Stripe':'You'])]
    .map(row=>row.map(cell=>/[",;\n]/.test(cell)?'"'+cell.replaceAll('"','""')+'"':cell).join(',')).join('\r\n')
}
export function CoinSales({data,period}:{data:CoinFinance;period:FinancePeriod}){
  const {countries,settled,waiting,open,lost,won,check}=data
  const sum=(key:'sales'|'grossCents'|'taxCents'|'refundedCents')=>countries.reduce((n,c)=>n+c[key],0)
  const own=countries.filter(c=>!coveredByStripe(c.country)),result=check?.result
  return <section className="admin-section" aria-label="Coin sales and tax">
    <div className="admin-row"><h2>Coin sales and tax</h2><span className="admin-badge">Test mode</span>
      {countries.length>0&&<a className="admin-link" download={'jotcade-coins-'+period+'.csv'} href={'data:text/csv;charset=utf-8,'+encodeURIComponent('\ufeff'+coinTable(data))}>Save as CSV</a>}</div>
    <p>Stripe sells the coins in its own name, takes the tax out of the price and files it. Amounts in USD.</p>
    <div className="admin-metrics">
      {Object.entries({'Paid by buyers':cents(sum('grossCents')),'Of which tax':cents(sum('taxCents')),'Refunded':cents(sum('refundedCents'))}).map(([title,value])=>
        <div className="admin-metric" key={title}><span>{title}</span><strong>{value}</strong></div>)}
    </div>
    {countries.length>0&&<div className="finance-table"><table>
      <thead><tr>{['Country','Sales','Paid','Tax','Refunded','Tax filed by'].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
      <tbody>{countries.map(c=><tr key={c.country}><th scope="row">{place(c.country)}</th><td>{c.sales}</td><td>{cents(c.grossCents)}</td>
        <td>{cents(c.taxCents)}</td><td>{cents(c.refundedCents)}</td><td>{coveredByStripe(c.country)?'Stripe':'You'}</td></tr>)}</tbody>
    </table></div>}
    {own.length>0&&<p role="alert">Stripe does not file tax for {own.map(c=>place(c.country)).join(', ')}. Ask your accountant about {own.length===1?'this country':'these countries'}.</p>}
    {settled.map(s=><p key={s.currency}>Reaches the account from {s.sales} {s.sales===1?'sale':'sales'}: <b>{inCurrency(s.net,s.currency)}</b>, after {inCurrency(s.fees,s.currency)} in Stripe fees
      and {inCurrency(s.withheld,s.currency)} in tax. Refunds and dispute fees come off later. Stripe’s payout report has the exact amount.</p>)}
    {waiting>0&&<p>{waiting} {waiting===1?'sale is':'sales are'} waiting for Stripe’s fee.</p>}
    {open+lost+won>0&&<p>Disputes · {open} open · {won} won · {lost} lost</p>}
    {check&&<p role={result?.unmatched||result?.missing||check.failed?'alert':undefined}>
      {check.done&&result?<>Compared with Stripe on {new Date(check.done).toUTCString()}: {result.sales} recent {result.sales===1?'payment':'payments'}, {result.fixed} repaired, {result.unmatched} without coins, {result.missing} without a payment{result.complete?'':'. There was more than one run can check'}.</>:'Not compared with Stripe yet.'}
      {check.failed&&' The last try failed: '+check.problem}</p>}
  </section>
}

function AllocationList({rows,games}:{rows:Allocation[];games:boolean}) {
  if(!rows.length)return <p>No {games?'game':'account'} activity linked to this period.</p>
  return <ul className="finance-rows">{rows.map((row,index)=>
    <li key={index}>
      <div><strong>{games ? row.title ?? 'Title hidden' : row.account ? '@'+row.account : 'Account unavailable'}</strong>
        <p>{games && row.account ? '@'+row.account+' · ' : ''}{row.requests} AI {row.requests===1?'request':'requests'}</p>
      </div>
      <div><p>AI cost</p>{micros(row.costMicros)}</div>
      <div><p>Of which failed</p>{micros(row.failedMicros)}</div>
      <div><p>On hold</p>{micros(row.heldMicros)}</div>
      <div><p>Live · Jotcade</p>{cents(row.platformCents)}</div>
      <div><p>Live · creator</p>{cents(row.creatorCents)}</div>
    </li>)}</ul>
}

function TestRefunds({rows,refresh,lock}:{rows:Refundable[];refresh:()=>void;lock:()=>void}) {
  const [id,select]=useState('')
  const [amount,enter]=useState('')
  const [reason,describe]=useState('')
  const [review,confirm]=useState(false)
  const [busy,work]=useState(false)
  const [message,report]=useState('')
  const payment=rows.find(r=>r.id===id)
  const remaining=payment?payment.amount-payment.refunded:0
  const clean=amount.trim().replace(',','.')
  const requested=payment?.pending?.amount??(/^\d{1,3}(?:\.\d{1,2})?$/.test(clean)?Math.round(Number(clean)*100):0)
  async function submit(){
    if(!payment||!review||busy)return
    work(true)
    try{
      const result=await api<{pending?:boolean}>('/api/admin/refund',{id,amount:requested,expected:payment.refunded,
        reason:payment.pending?'Retry prior request':reason.trim(),request:payment.pending?.request??crypto.randomUUID()})
      report(result.pending?'Waiting for Stripe to confirm the refund.':cents(requested)+' refunded in the Stripe sandbox.')
    }catch(e){
      if(e instanceof Error&&'status' in e&&(e.status===401||e.status===403))lock()
      report(e instanceof Error?e.message:'Check the latest balance before retrying.')
    }finally{select('');confirm(false);work(false);refresh()}
  }
  return <section className="admin-section finance-refunds">
    <div className="admin-row"><h2>Connect refunds</h2><span className="admin-badge">Sandbox only</span></div>
    {message&&<p role="status">{message}</p>}
    {!rows.length?<p>No refundable Club or sponsorship payments in this period.</p>:<>
      <p>Choose from the last 50 eligible payments in this period. Stripe reverses the creator transfer and Jotcade fee proportionally.</p>
      <label>Payment
        <select value={id} disabled={busy||review} onChange={e=>{select(e.target.value);enter('');describe('');report('')}}>
          <option value="">Choose a payment</option>
          {rows.map(r=><option key={r.id} value={r.id}>
            {r.kind==='club'?'Club':'Sponsor'} · {r.creator?'@'+r.creator:'Former creator'} · {cents(r.amount-r.refunded)} left · {new Date(r.paid).toLocaleString()} · #{r.id.split('-')[1]}{r.pending?' · Pending':''}
          </option>)}
        </select>
      </label>
      {payment&&<>
        <p>{cents(payment.amount)} paid · {cents(payment.refunded)} refunded · {cents(remaining)} available</p>
        {payment.pending?<p>Check or retry the pending {cents(requested)} refund using the original request.</p>:<>
          <div className="admin-inline">
            <label>Refund in USD<input inputMode="decimal" placeholder="0.00" value={amount} disabled={busy||review} onChange={e=>enter(e.target.value)}/></label>
            <button className="outline" disabled={busy||review} onClick={()=>enter((remaining/100).toFixed(2))}>Use full balance</button>
          </div>
          <label>Reason for audit log<input maxLength={180} value={reason} disabled={busy||review}
            placeholder="Leave out personal and card details" onChange={e=>describe(e.target.value)}/></label>
        </>}
        {!review?<button className="outline" disabled={requested<=0||requested>remaining||!payment.pending&&reason.trim().length<4}
          onClick={()=>confirm(true)}>Review refund</button>:<>
          <p>{requested===remaining?'A full refund removes this benefit.':'The player keeps this benefit.'}
            {payment.kind==='club'&&' This does not cancel future Club renewals.'}</p>
          <div className="admin-inline">
            <button className="outline" disabled={busy} onClick={()=>confirm(false)}>Back</button>
            <button className="primary" disabled={busy} onClick={submit}>{busy?'Checking Stripe…':'Confirm '+cents(requested)+' test refund'}</button>
          </div>
        </>}
      </>}
    </>}
  </section>
}

function Snapshot({period,lock}:{period:FinancePeriod;lock:()=>void}) {
  const [data,setData] = useState<FinanceReport>()
  const [error,setError] = useState(false)
  const [games,setGames] = useState(false)
  const [version,refresh] = useState(0)
  useEffect(()=>{
    let current=true
    api<FinanceReport>('/api/admin',{action:'finance',period}).then(r=>{
      if(current)setData(r)
    }).catch(e=>{
      if(!current)return
      if(e.status===403 || e.status===401)lock()
      else setError(true)
    })
    return ()=>{current=false}
  },[period,lock,version])

  if(error)return <p role="alert">Finance data is unavailable. Refresh the dashboard to try again.</p>
  if(!data)return <p role="status">Loading financial activity…</p>
  const {sales,usage}=data
  return <>
    <section className="admin-section">
      <div className="admin-metrics">
        <div className="admin-metric"><span>Live Jotcade share</span><strong>{cents(sales.live.platformCents)}</strong></div>
        <div className="admin-metric"><span>Estimated AI cost</span><strong>{micros(usage.costMicros)}</strong></div>
        <div className="admin-metric"><span>Live share less AI cost</span><strong>{micros(sales.live.platformCents*10000-usage.costMicros)}</strong></div>
      </div>
      <p>Estimate before fees, taxes and other operating costs. AI charges can apply even when all sales are simulated.</p>
    </section>
    <section className="admin-section">
      <h2>Sales by payment mode</h2>
      <div className="finance-ledgers">
        <Receipts name="Stripe" ledger={sales.live} live/>
        <Receipts name="Stripe test" ledger={sales.test}/>
        <Receipts name="Local preview" ledger={sales.preview}/>
      </div>
      <p>Refunds and voids reduce sales in their original period. Club memberships and sponsorships split the remaining amount 80% to creators and 20% to Jotcade before fees. Studio plans and coin packs go to Jotcade.</p>
      {sales.test.clubCents+sales.test.sponsorshipCents>0&&<div className="admin-metrics">
        <div className="admin-metric"><span>Connect test sales</span><strong>{cents(sales.test.clubCents+sales.test.sponsorshipCents)}</strong></div>
        <div className="admin-metric"><span>Creators · 80%</span><strong>{cents(sales.test.creatorCents)}</strong></div>
        <div className="admin-metric"><span>Jotcade · 20%</span><strong>{cents(sales.test.clubCents+sales.test.sponsorshipCents-sales.test.creatorCents)}</strong></div>
      </div>}
      {data.unclassified>0 && <p role="alert">Excluded purchases with missing or unknown payment details · {data.unclassified}</p>}
    </section>
    {data.coinSales&&<CoinSales data={data.coinSales} period={period}/>}
    {data.marketplace&&<MarketReceipts data={data.marketplace}/>}
    <TestRefunds rows={data.refundable} refresh={()=>refresh(v=>v+1)} lock={lock}/>
    <section className="admin-section">
      <div className="admin-row"><h2>AI services</h2><span className="admin-badge">{usage.attempts} requests · {usage.failures} failed</span></div>
      <div className="admin-metrics">
        <div className="admin-metric"><span>Included cost of failures</span><strong>{micros(usage.failedMicros)}</strong></div>
        <div className="admin-metric"><span>In progress</span><strong>{micros(usage.pendingMicros)}</strong></div>
        <div className="admin-metric"><span>Held for review</span><strong>{micros(usage.reviewMicros)}</strong></div>
      </div>
      <p>Requests use their start date. Estimates exclude open holds. Reconcile unknown charges in AI &amp; Usage against the provider invoice.</p>
    </section>
    <section className="admin-section">
      <div className="admin-row"><h2>Cost breakdown</h2>
        <div className="admin-inline" role="group" aria-label="Group by">
          <button className="outline" aria-pressed={!games} onClick={()=>setGames(false)}>By account</button>
          <button className="outline" aria-pressed={games} onClick={()=>setGames(true)}>By game</button>
        </div>
      </div>
      <p>Up to 50 {games?'games':'accounts'} by AI cost, including live payment shares only.
        {games && ' Only public titles are shown. Studio purchases belong to accounts.'}</p>
      {usage.unassignedRequests>0 && <p>AI requests without a verified game link · {usage.unassignedRequests} ({micros(usage.unassignedMicros)}). These costs remain in the total.</p>}
      <AllocationList rows={games?data.games:data.accounts} games={games}/>
    </section>
    <p className="admin-help">Last updated {new Date(data.updated).toUTCString()}</p>
  </>
}

export function AdminFinance({revision,lock}:{revision:number; lock:()=>void}) {
  const [period,setPeriod]=useState<FinancePeriod>('month')
  return <div className="finance">
    <label className="admin-inline">Period
      <select value={period} onChange={e=>setPeriod(e.target.value as FinancePeriod)}>
        {Object.entries(financePeriods).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    <Snapshot period={period} key={period+'-'+revision} lock={lock}/>
  </div>
}
