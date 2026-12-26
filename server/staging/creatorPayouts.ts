import {createHash} from 'node:crypto'
import type {SqlStorage} from '@cloudflare/workers-types'
import {catalog,sandboxKey,type SandboxEnv} from './stripeSandbox'
import {validRecipient} from './creatorConnect'
import {recipient} from './connectRouting'

type Environment=SandboxEnv & {STRIPE_TEST_SECRET?:string;STRIPE_TEST_DESTINATIONS?:string}
type Owner={binding:string;country:string;account:string;active:number;payouts:number}
type Withdrawal={amount:number;currency:string;requestId:string;bankLast4:string}
type Action=Owner & ({action:'status'}|({action:'withdraw'}&Withdrawal))
type Express={id:string;object:string;type:string;country:string;livemode?:boolean;deleted?:boolean;requirements?:{disabled_reason?:string|null}
  details_submitted:boolean;payouts_enabled:boolean
  metadata?:{jotcade_binding?:string};capabilities?:{transfers?:string};settings?:{payouts?:{schedule?:{interval?:string}}}}
type Bank={id:string;object:string;account?:string;currency:string;status:string;bank_name?:string;last4:string
  default_for_currency?:boolean;available_payout_methods?:string[]}
type Funds={currency:string;amount:number;source_types?:{card?:number}}
type Balance={object:string;livemode:boolean;available:Funds[];pending:Funds[]}
type Payout={id:string;object:string;livemode:boolean;destination:string;amount:number;currency:string;created:number
  arrival_date:number;status:string;automatic:boolean;type:string;method:string;metadata?:{jotcade_request?:string}}
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const currencyCode=/^[a-z]{3}$/
const masked=/^[a-zA-Z0-9]{4}$/
const respond=(body:object,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const fail=(error:string,status=400)=>respond({error},status)
const disabled=(message:string)=>respond({enabled:false,message,balances:[],payouts:[]})

export function initCreatorPayouts(db:SqlStorage){
  // Keep each request fingerprint beyond Stripe's idempotency retention window.
  // It contains no username, account number or bank details.
  db.exec('CREATE TABLE IF NOT EXISTS creator_payout_requests(request TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, created INTEGER NOT NULL)')
}

// Only the private StudioStore provides the creator identity. A game destination
// (including the shared test beneficiary) cannot authorize a bank withdrawal.
export function payoutAction(db:SqlStorage,username:string|null,body:Record<string,unknown>,now:number){
  if(!username)return fail('Sign in to your creator account.',401)
  const {action,amount,currency,requestId,bankLast4}=body
  const allowed=action==='status'?['action']:['action','amount','currency','requestId','bankLast4']
  if((action!=='status'&&action!=='withdraw')||Object.keys(body).some(field=>!allowed.includes(field)))
    return fail('Invalid payout request.')
  const owner=db.exec<Owner>('SELECT binding,country,account,active,payouts FROM creator_connect WHERE owner=?',username).toArray()[0]
  if(!owner?.account)return action==='status'?respond({action}):fail('Connect your individual Stripe account first.',409)
  if(action==='status')return respond({action,...owner})
  if(!owner.active||!owner.payouts)return fail('Refresh your Stripe verification before withdrawing.',409)
  if(typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<1||amount>99999999||
    typeof currency!=='string'||!currencyCode.test(currency)||typeof requestId!=='string'||!uuid.test(requestId)||
    typeof bankLast4!=='string'||!masked.test(bankLast4))return fail('Check the amount, currency and bank account.')
  if(['huf','twd','isk','ugx'].includes(currency)&&amount%100)return fail('Use a whole amount for this currency.')
  const fingerprint=createHash('sha256').update(JSON.stringify([owner.binding,owner.account,amount,currency,bankLast4])).digest('hex')
  db.exec('INSERT OR IGNORE INTO creator_payout_requests VALUES(?,?,?)',requestId,fingerprint,now)
  const row=db.exec<{fingerprint:string;created:number}>('SELECT fingerprint,created FROM creator_payout_requests WHERE request=?',requestId).one()
  if(row.fingerprint!==fingerprint||row.created>now||now-row.created>=23*3600000)
    return fail('This payout request cannot be reused. Review your payout history first.',409)
  return respond({action,...owner,amount,currency,requestId,bankLast4})
}

function defaultBanks(banks:Bank[],account:string){
  const result=new Map<string,Bank>()
  for(const bank of banks){
    if(bank.object!=='bank_account'||!/^ba_[a-zA-Z0-9]+$/.test(bank.id)||!currencyCode.test(bank.currency)||
      (bank.account!=null&&bank.account!==account)||!masked.test(bank.last4)||!['new','validated','verified'].includes(bank.status)||
      (bank.available_payout_methods&&!bank.available_payout_methods.includes('standard')))continue
    if(bank.default_for_currency===true||(bank.default_for_currency==null&&banks.filter(b=>b.currency===bank.currency).length===1))
      result.set(bank.currency,bank)
  }
  return result
}
function balances(data:Balance,banks:Map<string,Bank>){
  if(data.object!=='balance'||data.livemode!==false||!Array.isArray(data.available)||!Array.isArray(data.pending))
    throw Error('balance')
  const currencies=new Set(banks.keys())
  for(const entry of [...data.available,...data.pending]){
    if(!currencyCode.test(entry.currency)||!Number.isSafeInteger(entry.amount))throw Error('balance')
    currencies.add(entry.currency)
  }
  return [...currencies].map(currency=>{
    const funds=data.available.find(f=>f.currency===currency)
    const bank=banks.get(currency)
    return {currency,available:funds?.amount??0,pending:data.pending.find(f=>f.currency===currency)?.amount??0,
      ...(bank?{bank:{name:bank.bank_name?.slice(0,80)||'Bank account',last4:bank.last4}}:{})}
  })
}
function summary(p:Payout){
  if(p.object!=='payout'||p.livemode!==false||!/^po_[a-zA-Z0-9]+$/.test(p.id)||!currencyCode.test(p.currency)||
    !Number.isSafeInteger(p.amount)||!Number.isSafeInteger(p.created)||!Number.isSafeInteger(p.arrival_date)||
    !['pending','paid','failed','canceled','in_transit'].includes(p.status))throw Error('payout')
  return {amount:p.amount,currency:p.currency,created:p.created*1000,arrival:p.arrival_date*1000,status:p.status,
    ...(p.status==='failed'?{failure:'Check your bank details in Stripe Express.'}:{})}
}
function matches(p:Payout,order:Withdrawal){
  return p.type==='bank_account'&&p.method==='standard'&&p.automatic===false&&p.metadata?.jotcade_request===order.requestId&&
    p.amount===order.amount&&p.currency===order.currency
}

export async function payoutRoute(env:Environment,internal:Response,send:typeof fetch=fetch){
  if(!internal.ok)return internal
  const order=await internal.json() as Action
  const {account,binding,action}=order
  if(!account&&action==='status')return disabled('Connect your individual Stripe account to view payouts.')
  const secret=env.STRIPE_TEST_SECRET
  if(!catalog(env)||!secret||!validRecipient(account)||account===recipient(env.STRIPE_TEST_DESTINATIONS,'sandboxCreator')||
    !uuid.test(binding)||!await sandboxKey(secret,send))
    return fail('Stripe sandbox unavailable.',503)
  const stripe=async<T>(path:string,connected:boolean,params?:URLSearchParams):Promise<T>=>{
    const response=await send('https://api.stripe.com/v1/'+path,{
      method:params?'POST':'GET',redirect:'manual',signal:AbortSignal.timeout(10000),body:params,
      headers:{Authorization:'Bearer '+secret,'Stripe-Version':'2024-06-20',
        ...(connected?{'Stripe-Account':account}:{}),
        ...(params&&action==='withdraw'?{'Idempotency-Key':'jotcade-payout-'+binding+'-'+order.requestId}:{})},
    })
    if(!response.ok){
      if(params&&response.status===400)throw new PayoutDeclined()
      throw Error('Stripe unavailable')
    }
    return await response.json() as T
  }
  try{
    const owner=await stripe<Express>('accounts/'+account,false)
    if(owner.id!==account||owner.object!=='account'||owner.type!=='express'||owner.deleted||owner.livemode===true||
      owner.country!==order.country||owner.metadata?.jotcade_binding!==binding)
      return fail('Could not verify payout ownership.',403)
    const eligible=!!order.active&&!!order.payouts&&owner.details_submitted===true&&owner.payouts_enabled===true&&!owner.requirements?.disabled_reason&&
      owner.capabilities?.transfers==='active'&&owner.settings?.payouts?.schedule?.interval==='manual'
    if(action==='withdraw'&&!eligible)return fail('Refresh your Stripe verification before withdrawing.',409)
    const [external,money,history]=await Promise.all([
      stripe<{data:Bank[]}>('accounts/'+account+'/external_accounts?object=bank_account&limit=100',false),
      stripe<Balance>('balance',true),stripe<{data:Payout[]}>('payouts?limit=10',true),
    ])
    const banks=defaultBanks(external.data,account)
    const rows=balances(money,banks)
    const payouts=history.data.map(summary)
    const enabled=eligible&&banks.size>0
    const state={enabled,balances:rows,payouts,...(enabled?{}:{message:eligible?'Add a bank account in Stripe Express.':'Check your verification and payout settings in Stripe Express.'})}
    if(action==='status')return respond(state)
    // When the first response was lost, a successful payout may already have
    // depleted the balance. Check its provider record before rejecting a retry.
    const bank=banks.get(order.currency)
    if(!bank||bank.last4!==order.bankLast4)return fail('Your bank details changed. Refresh before withdrawing.',409)
    const found=history.data.find(p=>p.metadata?.jotcade_request===order.requestId)
    if(found)return matches(found,order)&&found.destination===bank.id?respond({...state,submitted:true}):fail('Review your last payout before retrying.',409)
    const funds=money.available.find(f=>f.currency===order.currency)
    if(!funds||order.amount>funds.amount||order.amount>(funds.source_types?.card??funds.amount))
      return fail('The amount exceeds the available balance in this currency.',409)
    const sent=await stripe<Payout>('payouts',true,new URLSearchParams({
      amount:String(order.amount),currency:order.currency,method:'standard',destination:bank.id,source_type:'card',
      'metadata[jotcade_request]':order.requestId,
    }))
    if(!matches(sent,order)||sent.destination!==bank.id)throw Error('Unconfirmed payout')
    const latest=[summary(sent),...payouts].slice(0,10)
    // A read failure after a successful submission must not suggest resending it.
    try{
      const updated=balances(await stripe<Balance>('balance',true),banks)
      return respond({enabled,balances:updated,payouts:latest,submitted:true})
    }catch{
      return respond({enabled:false,message:'Payout submitted. Refresh to see your updated balance.',balances:[],payouts:latest,submitted:true})
    }
  }catch(error){
    if(error instanceof PayoutDeclined)return fail('Stripe declined the payout. Check the amount, available balance and bank account.',409)
    return fail(action==='withdraw'?'Payout unconfirmed. Refresh your history before retrying.':'Could not retrieve Stripe payouts.',502)
  }
}
class PayoutDeclined extends Error {}
