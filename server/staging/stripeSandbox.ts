import target from './stripeSandbox.json'
import {offers, type SKU} from '../../src/studioOffers'

export type Catalog={account:string;portal:string;prices:Record<SKU,string>}
export type SandboxEnv={STRIPE_TEST_CATALOG?:string;JOTCADE_ENV?:string}
export function catalog(env:SandboxEnv):Catalog|undefined{
  if(env.JOTCADE_ENV==='production')return
  try {
    const data:Catalog=JSON.parse(env.STRIPE_TEST_CATALOG??'')
    if(data.account===target.account&&/^bpc_[a-zA-Z0-9]+$/.test(data.portal)&&
       Object.keys(offers).every(key=>/^price_[a-zA-Z0-9]+$/.test(data.prices[key as SKU]))&&
       new Set(Object.values(data.prices)).size===Object.keys(offers).length)return data
  }catch{/* absent or broken bindings disable payments */}
}

// A test key could belong to another app. Check the provider before sending
// any order, game, customer or recipient identifiers, including portal requests.
export async function sandboxKey(secret:string,send:typeof fetch,account:string=target.account){
  if(!secret.startsWith('sk_test_'))return false
  try {
    const r=await send('https://api.stripe.com/v1/account',{headers:{Authorization:'Bearer '+secret},
      // workerd only supports "manual" and "follow". Never forward authorization.
      redirect:'manual',signal:AbortSignal.timeout(8000)})
    return r.ok&&(await r.json() as {id?:string}).id===account
  } catch { return false }
}
