// Keep the original integer unit throughout the review and submission steps.
// The amounts on the sales ledger are USD cents. Payouts use settlement currency.
const zeroDecimal=new Set('bif clp djf gnf jpy kmf krw mga pyg rwf vnd vuv xaf xof xpf'.split(' '))
const wholePayout=new Set(['huf','twd','isk','ugx'])
const scale=(code:string)=>zeroDecimal.has(code)?1:100
export const currencyAmount=(amount:number,code='usd')=>new Intl.NumberFormat('en-US',{
  style:'currency',currency:code,currencyDisplay:'code',
}).format(amount/scale(code))
export const amountText=(amount:number,code='usd')=>(amount/scale(code)).toFixed(scale(code)===1?0:2)
export function toMinor(text:string,code='usd'){
  const parts=/^(\d{1,8})(?:[.,](\d{1,2}))?$/.exec(text.trim())
  if(!parts||scale(code)===1&&parts[2])return 0
  const minor=Number(parts[1])*scale(code)+Number((parts[2]??'').padEnd(2,'0'))
  return minor>99999999||wholePayout.has(code)&&minor%100?0:minor
}
export function stripeConnectLink(raw:string){
  const url=new URL(raw)
  if(url.origin!=='https://connect.stripe.com'||url.username||url.password)throw Error('Unexpected Stripe link.')
  return url.href
}
