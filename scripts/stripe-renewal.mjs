import {setTimeout as wait} from 'node:timers/promises'
import {offers} from '../src/studioOffers.ts'

const verify=(ok,label)=>{if(!ok)throw Error('QA '+label)}
const clockPath='test_helpers/test_clocks'
const offer=offers.creator

// The staging Worker reads wall time. Freeze Stripe one billing cycle ago so
// that the renewal, rather than the first invoice, is spendable today.
export async function testRenewal({provider,read,c,price}){
  verify(c.sku==='creator'&&c.order&&price.startsWith('price_'),'clock test order')
  const post=(url,data,label)=>provider(url,data,'POST',label+'-'+c.order)
  const now=c.targetTime??=Math.floor(Date.now()/1000)
  const clock=c.clock??=await post(clockPath,{name:'Jotcade test renewal',frozen_time:now-33*86400},'clock')
  verify(clock.livemode===false&&/^clock_[a-zA-Z0-9]+$/.test(clock.id),'test clock')
  const path=clockPath+'/'+clock.id
  const buyer=c.buyer??=await post('customers',{
    test_clock:clock.id,name:'Jotcade renewal test',payment_method:'pm_card_visa',
    'metadata[studio_order]':c.order
  },'clock-customer')
  verify(buyer.livemode===false&&buyer.test_clock===clock.id&&buyer.metadata.studio_order===c.order,'test customer')
  const cards=await provider('customers/'+buyer.id+'/payment_methods?type=card')
  verify(cards.data.length===1&&cards.data[0].customer===buyer.id&&!cards.data[0].livemode,'test card')
  const sub=c.clockSub??=await post('subscriptions',{
    customer:buyer.id,default_payment_method:cards.data[0].id,payment_behavior:'error_if_incomplete',
    'items[0][price]':price,'metadata[studio_order]':c.order,'metadata[studio_sku]':'creator'
  },'clock-subscription')
  verify(sub.livemode===false&&sub.status==='active'&&sub.test_clock===clock.id&&sub.metadata.studio_order===c.order&&
    sub.customer===buyer.id&&sub.current_period_end<now,'clock subscription')
  if(!c.advanced){
    for(let i=0;i<7;i++){
      await wait(2100)
      const status=await read(c)
      if(!status.history.length)continue
      verify(status.history.length===1&&status.credits===0&&!status.plan&&
        status.history[0].expires===sub.current_period_end*1000,'expired invoice granted credits')
      console.log('First monthly invoice recorded, expired balance 0')
      c.advanced=await post(path+'/advance',{frozen_time:now},'advance')
      break
    }
    verify(c.advanced,'first invoice delivery')
  }
  for(let i=0;i<30;i++){
    const status=await provider(path)
    if(status.status==='ready'&&status.frozen_time===now)break
    verify(i<29&&status.status==='advancing','clock status')
    await wait(1700)
  }
  for(let i=0;i<10;i++){
    const status=await read(c)
    if(status.history.length===2){
      const [renewal,first]=status.history
      verify(status.plan==='creator'&&status.credits===(status.coins?offer.coins:offer.credits)&&status.canManage&&renewal.at===first.expires&&
        renewal.expires>Date.now()&&status.history.every(r=>r.sku==='creator'&&r.amount===offer.amount&&!r.voided),'renewal balance')
      console.log('Renewal confirmed, 2 contiguous paid periods, only',status.credits,(status.coins?'coins':'credits')+' available')
      return
    }
    verify(i<9,'renewal invoice delivery')
    await wait(2400)
  }
}

export async function endRenewal({provider,read,c}){
  if(!c.clock||c.clockRemoved)return
  const sub=c.clockSub
  if(sub){
    const actual=await provider('subscriptions/'+sub.id)
    verify(actual.livemode===false&&actual.test_clock===c.clock.id&&actual.customer===c.buyer.id&&
      actual.metadata.studio_order===c.order,'clock ownership')
    if(actual.status!=='canceled'){
      const cancelled=await provider('subscriptions/'+actual.id,undefined,'DELETE')
      verify(cancelled.status==='canceled','clock cancellation')
    }
    const invoices=await provider('invoices?subscription='+actual.id+'&status=paid')
    verify(!invoices.has_more,'unexpected recurring invoices')
    for(const inv of invoices.data){
      verify(inv.livemode===false&&inv.customer===c.buyer.id&&inv.subscription===actual.id&&
        inv.amount_paid===offer.amount&&inv.currency==='usd'&&inv.payment_intent?.startsWith('pi_'),'clock payment')
      const refund=await provider('refunds',{payment_intent:inv.payment_intent},'POST','reverse-'+inv.id)
      verify(refund.status==='succeeded'&&refund.amount===offer.amount,'clock refund')
    }
    for(let i=0;i<8;i++){
      await wait(2100)
      const a=await read(c)
      if(!a.plan&&a.credits===0&&a.history.length===invoices.data.length&&a.history.every(r=>r.voided))break
      verify(i<7,'clock refund delivery')
    }
    console.log('Clock subscription cancelled, refunded invoices',invoices.data.length,'balance 0')
  }
  const gone=await provider(clockPath+'/'+c.clock.id,undefined,'DELETE')
  verify(gone.deleted&&gone.id===c.clock.id,'test clock cleanup')
  c.clockRemoved=true
}
