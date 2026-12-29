import {locale} from './i18n/language'
import {useEffect,useRef,useState} from 'react'
import {ArrowUpRight,CheckCircle2,Landmark,RefreshCw,Wallet} from 'lucide-react'
import {Modal} from './ui'
import {api} from './projects'
import {connectCountries} from './connectCountries'
import {amountText,currencyAmount as money,stripeConnectLink,toMinor} from './connectMoney'
import type {Earnings,Sale} from './Sponsorship'
import './creatorWallet.css'

type Account={connected:boolean;active:boolean;payouts:boolean;detailsSubmitted:boolean;country?:string;currentlyDue:number;url?:string}
type Balance={currency:string;available:number;pending:number;bank?:{name:string;last4:string}}
type Payout={amount:number;currency:string;created:number;arrival:number;status:string;failure?:string}
type Funds={enabled:boolean;message?:string;balances:Balance[];payouts:Payout[];submitted?:boolean}
type Panel='Account'|'Payouts'|'Sales'
type Review={kind:'refund';row:Sale;request:string}|{kind:'withdraw';row:Balance;request:string}
const region=new Intl.DisplayNames([locale],{type:'region'})
const date=(at:number)=>new Date(at).toLocaleDateString(locale,{year:'numeric',month:'short',day:'numeric'})
const label=(r:Sale)=>r.kind==='club'?'Club membership':'Game sponsorship'
const bankLabel=(r:Balance)=>r.bank?r.bank.name+' •••• '+r.bank.last4:'No linked bank for '+r.currency.toUpperCase()

export function CreatorWallet({username}:{username:string}){
  const [open,show]=useState(()=>new URLSearchParams(location.search).has('connect'))
  function close(){
    show(false)
    const url=new URL(location.href)
    url.searchParams.delete('connect')
    history.replaceState(null,'',url)
  }
  return <>
    <button className="outline" onClick={()=>show(true)}><Wallet/>Earnings &amp; payouts</button>
    {open&&<WalletDialog key={username} close={close} username={username}/>}
  </>
}

function WalletDialog({username,close}:{username:string;close:()=>void}){
  const [panel,tab]=useState<Panel>('Account')
  const [account,setAccount]=useState<Account>()
  const [funds,setFunds]=useState<Funds>()
  const [sales,setSales]=useState<Earnings>()
  const [country,select]=useState('RO')
  const [busy,wait]=useState(false)
  const [error,fail]=useState('')
  const [note,notify]=useState('')
  const [review,edit]=useState<Review>()
  const [value,type]=useState('')
  const [reason,explain]=useState('')
  const [confirm,ready]=useState(false)
  const locked=useRef(false)
  const currency=review?.kind==='withdraw'?review.row.currency:'usd'
  const limit=review?.kind==='withdraw'?review.row.available:review?.row.gross??0
  const amount=toMinor(value,currency)
  const expired=new URLSearchParams(location.search).get('connect')==='refresh'
  const valid=amount>0&&amount<=limit&&(review?.kind==='withdraw'||reason.trim().length>=5)

  async function run(job:()=>Promise<void>){
    if(locked.current)return
    locked.current=true
    wait(true);fail('');notify('')
    try{await job()}
    catch(e){fail(e instanceof Error?e.message:'Please refresh and try again.')}
    finally{locked.current=false;wait(false)}
  }
  async function stripe(action:'status'|'start'|'dashboard'){
    const status=await api<Account>('/api/games/connect',{action,...action==='start'?{country}:{}})
    if(status.url){location.assign(stripeConnectLink(status.url));return}
    setAccount(status)
    if(status.country)select(status.country)
  }
  async function load(next:Panel){
    if(next==='Account')await stripe('status')
    if(next==='Payouts')setFunds(await api<Funds>('/api/games/payouts',{action:'status'}))
    if(next==='Sales')setSales(await api<Earnings>('/api/games/sponsors',{action:'earnings'}))
  }
  function view(next:Panel){
    tab(next);edit(undefined);setFunds(undefined);setSales(undefined)
    void run(()=>load(next))
  }
  useEffect(()=>{void run(()=>load('Account'))},[])
  function start(r:Review){
    const prior=r.kind==='refund'?r.row.pending:undefined
    edit(r);type(prior?amountText(prior.amount):'');explain(prior?'Retry pending refund':'')
    ready(false);fail('');notify('')
  }
  function submit(r:Review){
    if(!valid||!confirm)return
    void run(async()=>{
      if(r.kind==='withdraw'){
        const data=await api<Funds>('/api/games/payouts',{action:'withdraw',currency,amount,
          requestId:r.request,bankLast4:r.row.bank!.last4})
        setFunds(data)
        notify('Payout submitted. Refresh to check its status.')
      }else{
        const result=await api<{pending?:boolean}>('/api/games/refund',{
          id:r.row.id,amount,expected:r.row.refunded??0,request:r.request,reason:reason.trim(),
        })
        notify(result.pending?'Stripe is confirming the refund. Refresh Sales to check.':'Refund recorded. The sale and both shares have been updated.')
        edit(undefined);setSales(undefined)
        await load('Sales')
      }
      edit(undefined)
    })
  }
  return <Modal title="Earnings & payouts" close={close} busy={busy}>
    <section className="creator-wallet" aria-busy={busy}>
      <div className="cw-meta"><b>Stripe sandbox</b><span>@{username}</span></div>
      {!review&&<nav aria-label="Earnings sections">{(['Account','Payouts','Sales'] as Panel[]).map(t=>
        <button key={t} disabled={busy} aria-pressed={panel===t} onClick={()=>view(t)}>{t}</button>)}</nav>}
      {busy&&<p role="status">Checking Stripe…</p>}
      {note&&<p role="status" className="cw-notice">{note}</p>}
      {error&&<p role="alert">{error}</p>}
      {review?<section className="cw-box">
        <h3>{review.kind==='withdraw'?'Withdraw to bank':'Refund a payment'}</h3>
        <p>{review.kind==='withdraw'?bankLabel(review.row):label(review.row)+' · '+date(review.row.paid)}</p>
        <label>Amount in {currency.toUpperCase()}<input inputMode="decimal" value={value} autoComplete="off"
          readOnly={confirm||!!(review.kind==='refund'&&review.row.pending)} disabled={busy} onChange={e=>type(e.target.value)}/></label>
        <div className="cw-row"><small>{money(limit,currency)} {review.kind==='refund'?'refundable':'available'}</small>
          {!confirm&&!(review.kind==='refund'&&review.row.pending)&&<button className="cw-link" onClick={()=>type(amountText(limit,currency))}>Use full amount</button>}</div>
        {value&&(!amount||amount>limit)&&<p role="alert">Enter a positive amount up to {money(limit,currency)}.</p>}
        {review.kind==='refund'&&<>
          <label>Reason for refund<input maxLength={120} placeholder="At least 5 characters" value={reason} readOnly={confirm} disabled={busy} onChange={e=>explain(e.target.value)}/></label>
          <p>Stripe reverses the creator and platform shares proportionally. A partial refund keeps the benefit active.
            {review.row.kind==='club'?' Refunding a payment does not cancel future renewals.':''}</p>
        </>}
        {confirm&&<p className="cw-notice">{review.kind==='withdraw'?'Send '+money(amount,currency)+' to '+bankLabel(review.row)+'?':'Return '+money(amount)+' to the original payment method?'}</p>}
        <button className="primary" disabled={!valid||busy} onClick={()=>confirm?submit(review):ready(true)}>
          {confirm?(review.kind==='withdraw'?'Confirm test payout':'Confirm test refund'):'Review amount'}</button>
        <button className="outline" disabled={busy} onClick={()=>view(panel)}>Back to {panel.toLowerCase()}</button>
      </section>:<>
        {panel==='Account'&&account&&<>
          <section className="cw-box">
            <h3>{account.active?<CheckCircle2/>:<Landmark/>} {account.active?'Payments enabled':account.connected?'Finish Stripe verification':'Set up Stripe Express'}</h3>
            {!account.connected?<><p>Connect your own test account to receive 80% of Club payments and sponsorships. Stripe collects the verification and bank details.</p>
              <label>Business country<select value={country} disabled={busy||!!account.country} onChange={e=>select(e.target.value)}>
                {connectCountries.map(c=><option key={c} value={c}>{region.of(c)}</option>)}</select></label>
              <small>The country is fixed when you start. Use fictional details only. Starting setup pauses new sales to the shared account.</small>
            </>:<p>{region.of(account.country!)} · {account.payouts?'Bank payouts enabled':'Bank payouts pending'}
              {!!account.currentlyDue&&' · '+account.currentlyDue+' verification items due'}</p>}
            {expired&&!account.active&&<p>This setup link expired. Continue to get a new one.</p>}
            {(!account.active||!account.payouts||account.currentlyDue>0)&&<button className="primary" disabled={busy}
              onClick={()=>run(()=>stripe('start'))}>{account.connected?'Continue verification':'Connect with Stripe'} <ArrowUpRight/></button>}
            {account.detailsSubmitted&&<button className="outline" disabled={busy} onClick={()=>run(()=>stripe('dashboard'))}>Manage bank in Express <ArrowUpRight/></button>}
          </section>
          <p>After verification, open a public game in <b>My Games → Remix &amp; weekly jam</b> and turn on <b>Test payments with Stripe Connect</b> for that game. Existing subscriptions keep their original recipient.</p>
        </>}
        {panel==='Payouts'&&funds&&<>
          {funds.message&&<p>{funds.message}</p>}
          {funds.balances.map(row=><section key={row.currency} className="cw-box">
            <div className="cw-row"><span>Available</span><strong>{money(row.available,row.currency)}</strong></div>
            <div className="cw-row"><span>Pending</span><b>{money(row.pending,row.currency)}</b></div>
            <small>{bankLabel(row)}</small>
            <button className="primary" disabled={busy||!funds.enabled||!row.bank||row.available<=0} onClick={()=>start({kind:'withdraw',row,request:crypto.randomUUID()})}>Withdraw to bank</button>
          </section>)}
          <h3>Recent payouts</h3>
          {!funds.payouts.length&&<p>No payouts yet. Only available funds can be withdrawn.</p>}
          {funds.payouts.map((p,i)=><section className="cw-box" key={i}>
            <div className="cw-row"><b>{money(p.amount,p.currency)}</b><span>{p.status.replaceAll('_',' ')}</span></div>
            <small>{date(p.created)}{['pending','in_transit'].includes(p.status)?' · Expected '+date(p.arrival):''} {p.failure}</small>
          </section>)}
        </>}
        {panel==='Sales'&&sales&&<>
          <p>Latest 50 payments in USD, after refunds. Only sales to your own Express account can be refunded here.</p>
          {!sales.rows.length&&<p>No payments yet. Fully refunded sales are excluded.</p>}
          {sales.rows.map((r,i)=><section className="cw-box" key={r.id??i}>
            <div className="cw-row"><b>{label(r)}</b><strong>{money(r.gross)}</strong></div>
            <small>{new Date(r.paid).toLocaleString(locale)}{r.refunded>0?' · Refunded '+money(r.refunded):''}</small>
            <div className="cw-row"><span>You {money(r.creator)}</span><span>Jotcade {money(r.platform)}</span></div>
            {r.id&&<button className="outline" disabled={busy} onClick={()=>start({kind:'refund',row:r,request:r.pending?.request??crypto.randomUUID()})}>
              {r.pending?'Check pending refund':'Refund payment'}</button>}
          </section>)}
        </>}
        <button className="outline" disabled={busy} onClick={()=>view(panel)}><RefreshCw/>Refresh {panel.toLowerCase()}</button>
      </>}
      <small>Test mode only. No real money moves.</small>
    </section>
  </Modal>
}
