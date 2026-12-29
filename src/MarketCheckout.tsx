import {ArrowUpRight,CreditCard} from 'lucide-react'
import {amountText} from './connectMoney'

export type PaymentState='opening'|'open'|'processing'|'paid'|'refunding'|'refunded'|'expired'|'review'
export type PaymentStatus={state:PaymentState;url?:string}
export type PendingOrder={offer:string;token:string;title:string;gross:number;state:PaymentState}
export type StripeSale={
  offer:string;title:string;gross:number;owner:number;partner:number;platform:number
  role:'owner'|'partner';state:PaymentState;created:number;direct:boolean|0|1;transfers:number;reversals:number
}
export type CheckMode='check'|'resume'|'cancel'
export const testUSD=(cents:number)=>'$'+amountText(cents)
export const stripeEligible=(price:number)=>Number.isInteger(price)&&price>=50&&price<=1000&&price%5===0

// A return URL only identifies which order the signed-in buyer wants to check.
// Even the cancellation link needs an explicit click to expire the session.
export function checkoutReturn(search:string){
  const q=new URLSearchParams(search)
  const token=q.get('market'),result=q.get('result')
  if(q.getAll('market').length!==1||q.getAll('result').length!==1||
    (result!=='success'&&result!=='cancel')||!token||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(token))return
  return token
}

export function checkoutLink(raw:string|undefined){
  const fail=()=>Error('Could not verify this Stripe test link. Check your order before trying again.')
  if(!raw)throw fail()
  let url:URL
  try{url=new URL(raw)}catch{throw fail()}
  if(url.origin!=='https://checkout.stripe.com'||url.username||url.password||
    !/^\/(?:[cg]\/)?pay\/cs_test_[a-zA-Z0-9]+\/?$/.test(url.pathname))throw fail()
  return url.href
}

export const paymentNotice:Record<PaymentState,string>={
  opening:'Preparing your Stripe checkout…',
  open:'This checkout is still open. Resume it or cancel to pay with test coins.',
  processing:'Checking your payment and creator transfers. Please wait before purchasing again.',
  paid:'Stripe payment confirmed.',
  refunding:'The Stripe refund is in progress.',
  refunded:'Stripe payment refunded. Access has ended.',
  expired:'This checkout has closed. You can choose another payment method.',
  review:'This order needs review. Please contact support before trying again.'
}
export function checkAgain(state:PaymentState,afterRedirect=false){
  // A simultaneous webhook may still hold the processing lease while the
  // status read sees the last open Checkout session.
  return state==='processing'||state==='opening'||state==='refunding'||(state==='open'&&afterRedirect)
}

export function StripeOption({price,busy,demo,start}:{price:number;busy:boolean;demo?:boolean;start:()=>void}){
  if(!stripeEligible(price))return null
  return <div className="lab-stripe-option">
    <button className="outline" data-testid="market-stripe-buy" disabled={busy} onClick={start}>
      <CreditCard aria-hidden="true"/>Stripe test · {testUSD(price)}<ArrowUpRight aria-hidden="true"/>
    </button>
    <span>One-time test in USD. Use a Stripe test card. Your test coins stay in your wallet.</span>
    {demo&&<span>Demo split between preset Stripe sandbox accounts.</span>}
  </div>
}

export function OpenCheckouts({orders,busy,check}:{orders:PendingOrder[];busy:boolean;check:(token:string,mode:CheckMode)=>void}){
  return orders.map(o=><article className="lab-checkout" key={o.token}>
    <small>Stripe sandbox · {testUSD(o.gross)} USD</small>
    <h3 dir="auto">{o.title}</h3>
    <p>{paymentNotice[o.state]}</p>
    <div className="lab-actions">
      {o.state==='open'&&<>
        <button className="primary" disabled={busy} onClick={()=>check(o.token,'resume')}>Resume checkout</button>
        <button className="outline" disabled={busy} onClick={()=>check(o.token,'cancel')}>Cancel checkout</button>
      </>}
      <button className="outline" disabled={busy} onClick={()=>check(o.token,'check')}>Check status</button>
    </div>
  </article>)
}

const saleLabels:Record<PaymentState,string>={
  opening:'Preparing checkout',open:'Awaiting payment',processing:'Processing',paid:'Transferred',
  refunding:'Refund in progress',refunded:'Refunded',expired:'Expired',review:'Under review'
}
export function StripeEarnings({sales}:{sales:StripeSale[]}){
  if(!sales.length)return null
  return <section className="lab-stripe-earnings" aria-label="Stripe test earnings">
    <h3>Stripe Connect · test USD</h3>
    <p>Each order shows its original split before processing fees. Refunds reverse both creator shares.</p>
    {sales.map((s,i)=><article key={i} data-testid="market-stripe-sale">
      <small>{saleLabels[s.state]} · {new Date(s.created).toLocaleDateString()} · {s.direct?'Creator link':'Standard'}</small>
      <h3 dir="auto">{s.title}</h3>
      <p>{testUSD(s.gross)} order · {s.role==='owner'?'Creator':'Collaborator'}</p>
      <dl className="lab-stripe-split">
        <div className={s.role==='owner'?'lab-your-share':''}><dt>Creator{s.role==='owner'?' · you':''}</dt><dd>{testUSD(s.owner)}</dd></div>
        <div className={s.role==='partner'?'lab-your-share':''}><dt>Collaborator{s.role==='partner'?' · you':''}</dt><dd>{testUSD(s.partner)}</dd></div>
        <div><dt>Platform</dt><dd>{testUSD(s.platform)}</dd></div>
      </dl>
      <p>{s.transfers} {s.transfers===1?'transfer':'transfers'} · {s.reversals} {s.reversals===1?'reversal':'reversals'}
        {s.state==='refunded'&&s.transfers===s.reversals?' · Split reversed · $0.00 retained':''}</p>
    </article>)}
  </section>
}
