import {sandboxKey} from './stripeSandbox'
import sandbox from './stripeSandbox.json'

type ExpectedPayment={
  payment:string;amount:number;fee:number;customer:string
  invoice?:string;sponsor?:string
}
type Transfer={destination:string;transfer:string;refunded:boolean;partial?:number;capturedAt?:number}
type Intent={
  id:string;livemode:boolean;status:string;currency:string;customer:string
  amount:number;amount_received:number;application_fee_amount:number
  metadata?:{studio_sponsor?:string};invoice?:string
  transfer_data?:{destination:string}
  latest_charge?:{
    id:string;status:string;payment_intent:string;customer:string;invoice?:string;created?:number
    livemode:boolean;currency:string;paid:boolean;amount:number;amount_captured:number
    refunded:boolean;amount_refunded?:number;application_fee_amount:number;transfer?:string
    transfer_data?:{destination:string}
  }
}

// A checkout or invoice may be paid without a successful destination transfer.
// Verify the platform charge before exposing a creator share or entitlement.
export async function verifyConnectPayment(secret:string,expected:ExpectedPayment,send:typeof fetch=fetch):Promise<Response|Transfer>{
  const invalid=()=>new Response(null,{status:400})
  const retry=()=>new Response(null,{status:503})
  const {payment,customer,amount,fee,sponsor,invoice}=expected
  if(!/^pi_[A-Za-z0-9]+$/.test(payment)||!/^cus_[A-Za-z0-9]+$/.test(customer)||
    (!!sponsor===!!invoice)||!Number.isSafeInteger(amount)||!Number.isSafeInteger(fee)||fee<=0||fee>=amount)return invalid()
  if(!await sandboxKey(secret,send))return retry()
  try{
    const response=await send('https://api.stripe.com/v1/payment_intents/'+payment+'?expand%5B%5D=latest_charge',{
      headers:{Authorization:'Bearer '+secret,'Stripe-Version':'2024-06-20'},redirect:'manual',signal:AbortSignal.timeout(8000),
    })
    if(!response.ok)return retry()
    const intent=await response.json() as Intent
    const charge=intent.latest_charge
    const destination=intent.transfer_data?.destination
    if(intent.id!==payment||intent.livemode!==false||intent.customer!==customer||intent.status!=='succeeded'||
      intent.amount!==amount||intent.amount_received!==amount||intent.currency!=='usd'||intent.application_fee_amount!==fee||
      (sponsor&&intent.metadata?.studio_sponsor!==sponsor)||!destination||!/^acct_[A-Za-z0-9]+$/.test(destination)||
      destination===sandbox.account)return invalid()
    if(!charge||!charge.transfer)return retry()
    if(charge.payment_intent!==payment||charge.customer!==customer||charge.livemode!==false||charge.status!=='succeeded'||
      !charge.paid||charge.currency!=='usd'||charge.amount!==amount||charge.amount_captured!==amount||
      charge.application_fee_amount!==fee||charge.transfer_data?.destination!==destination||
      !/^tr_[A-Za-z0-9]+$/.test(charge.transfer)||typeof charge.refunded!=='boolean'||
      (invoice&&(charge.invoice??intent.invoice)!==invoice))return invalid()
    const partial=charge.amount_refunded
    if(partial!==undefined&&(!Number.isSafeInteger(partial)||partial<0||partial>amount||charge.refunded!==(partial===amount)))return invalid()
    return {destination,transfer:charge.transfer,refunded:charge.refunded,...partial&&!charge.refunded?{partial}:{},
      ...(charge.created&&Number.isSafeInteger(charge.created)?{capturedAt:charge.created*1000}:{})}
  }catch{return retry()}
}
