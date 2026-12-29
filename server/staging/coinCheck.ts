// Once a day every coin sale is compared with Stripe, in both directions. A
// message from Stripe can get lost, and this finds what it would have said.
import {CoinShop,CoinShopError,isMismatch,isPayment,type ShopSetup} from './coinShop'
import type {CoinCheck} from '../../src/finance-types'

const day=86400000,atOnce=100,mostRepairs=50
type Ask=(data:object)=>Promise<Response>
export async function compareCoins(setup:ShopSetup|undefined,ask:Ask,send:typeof fetch=fetch,now=Date.now()):Promise<CoinCheck['result']>{
  if(!setup)return
  const step=async<T>(data:object)=>{
    const r=await ask({action:'check',...data})
    if(!r.ok)throw Error('The store refused the comparison ('+r.status+').')
    return await r.json() as T
  }
  const start=await step<{due:boolean;since:number;again:string[];ours:string[];plans:{token:string;subscription:string}[]}>({step:'start'})
  if(!start.due)return
  const shop=new CoinShop(setup,send,now)
  try{
    const sessions=await shop.recent<{id:string;created:number;mode:string;payment_status:string;metadata?:{studio_order?:string}}>('checkout/sessions',start.since)
    // A renewal can be paid weeks after its invoice was made.
    const invoices=await shop.recent<{id:string;created:number;amount_paid:number}>('invoices',Math.min(start.since,now-35*day))
    const refunds=await shop.recent<{id:string;created:number;payment_intent?:unknown}>('refunds',start.since)
    const disputes=await shop.recent<{id:string;created:number;payment_intent?:unknown}>('disputes',start.since)
    const paid=[...sessions.rows.filter(s=>s.mode==='payment'&&s.payment_status==='paid').map(s=>s.id),
      ...invoices.rows.filter(i=>i.amount_paid>0).map(i=>i.id)]
    const inParts=async(rows:unknown[],name:string,key:string)=>{
      const found:string[]=[]
      for(let i=0;i<rows.length;i+=atOnce)found.push(...(await step<{ids:string[]}>({step:name,[key]:rows.slice(i,i+atOnce)})).ids)
      return found
    }
    const unknown=await inParts(paid,'unknown','ids')
    const changed=await inParts([...refunds.rows,...disputes.rows].filter(r=>isPayment(r.payment_intent))
      .map(r=>({payment:r.payment_intent,at:r.created*1000})),'changed','rows')
    let fixed=0,unmatched=0,left=mostRepairs
    for(const id of unknown.slice(0,left)){
      // One payment that does not fit must not stop the others.
      const sale=await (id.startsWith('cs_')?shop.sale(id):shop.month(id)).catch(e=>{if(isMismatch(e))return;throw e})
      if(sale&&(await ask({action:'sale',...sale})).ok)fixed++
      else unmatched++
    }
    left-=Math.min(left,unknown.length)
    const again=[...new Set([...changed,...start.again])]
    for(const payment of again.slice(0,left)){
      const r=await ask({action:'state',...await shop.state(payment)})
      if(r.ok&&changed.includes(payment))fixed++
    }
    for(const plan of start.plans)
      if(await shop.ended(plan.subscription)&&(await ask({action:'cancel',...plan})).ok)fixed++
    const listed=new Set(paid),complete=sessions.complete&&invoices.complete&&refunds.complete&&disputes.complete&&unknown.length+again.length<=mostRepairs
    const result={sales:paid.length,fixed,unmatched,missing:sessions.complete&&invoices.complete?start.ours.filter(id=>!listed.has(id)).length:0,complete}
    await step({step:'done',result})
    return result
  }catch(e){
    const problem=e instanceof CoinShopError?e.message:'The comparison stopped.'
    await step({step:'failed',problem}).catch(()=>{})
    throw Error(problem)
  }
}
