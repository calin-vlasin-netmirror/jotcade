import {useState} from 'react'

type Scenario={price:number;visitors:number;rate:number;percent:number;linked:boolean}

// Preview each order separately. The ledger rounds the creator pool and
// partner allocation down before adding orders together. No writes or API calls.
export function estimateSales({price,visitors,rate,percent,linked}:Scenario){
  if(!Number.isInteger(price)||price<0||price>1000||price%5||
    !Number.isInteger(visitors)||visitors<0||visitors>100000||
    !Number.isInteger(rate*10)||rate<0||rate>100||
    !Number.isInteger(percent)||percent<0||percent>75||percent%5)return null
  const orders=Math.floor(visitors*(rate*10)/1000)
  function channel(direct:boolean){
    const platform=Math.ceil(price*(direct?1:2)/10)
    const partner=Math.floor((price-platform)*percent/100)
    const owner=price-platform-partner
    return {each:{owner,partner,platform},total:{owner:owner*orders,partner:partner*orders,platform:platform*orders}}
  }
  return {orders,gross:orders*price,standard:channel(false),direct:linked?channel(true):null}
}

type Props={
  price:number;visitors:number;sales:number;linked:boolean;premium:boolean
  team?:{percent:number;accepted:number|null;partner:string}
  review?:(price:number)=>void
}
const format=(n:number)=>n.toLocaleString('en-US')
const rows=[['owner','You'],['partner','Partner'],['platform','Platform fee']] as const

export function MarketCalculator({price,visitors,sales,linked,premium,team,review}:Props){
  const [coins,changeCoins]=useState(String(price))
  const [traffic,changeTraffic]=useState('100')
  const [rate,changeRate]=useState('5')
  const percent=team?.accepted!=null?team.percent:0
  const estimate=coins&&traffic&&rate&&(!premium||+coins>=5)?
    estimateSales({price:+coins,visitors:+traffic,rate:+rate,percent,linked}):null
  const observed=visitors?Math.round(1000*sales/visitors)/10:null
  return <details className="lab-estimate">
    <summary>Help me earn</summary>
    <p>Simulation only · Test coins have no cash value. Try a price and estimate how many new visitors will buy. Your listing stays unchanged.</p>
    <div className="lab-forecast-inputs">
      <label>Price in coins<input type="number" inputMode="numeric" min={premium?5:0} max={1000} step={5} value={coins} onChange={e=>changeCoins(e.target.value)}/></label>
      <label>New visitors<input type="number" inputMode="numeric" min={0} max={100000} step={1} value={traffic} onChange={e=>changeTraffic(e.target.value)}/></label>
      <label>Buyers (%)<input type="number" inputMode="decimal" min={0} max={100} step={0.1} value={rate} onChange={e=>changeRate(e.target.value)}/></label>
    </div>
    <div className="lab-actions">
      {observed!==null&&<button className="outline" type="button" onClick={()=>changeRate(String(observed))}>Use observed {observed}%</button>}
      <button className="outline" type="button" onClick={()=>{changeCoins(String(price));changeTraffic('100');changeRate('5')}}>Reset example</button>
    </div>
    {team&&<p>{percent?'@'+team.partner+' receives '+percent+'% of the creator share.':'The pending invitation has no effect until accepted.'}</p>}
    {estimate?<div aria-live="polite" aria-atomic="true">
      <p><strong>{format(estimate.orders)} expected {estimate.orders===1?'purchase':'purchases'} · {format(estimate.gross)} gross</strong><br/>Rounded down to whole purchases, before refunds.</p>
      <table aria-label="Estimated test coins by sales channel">
        <thead><tr><th scope="col">Test coins</th><th scope="col">Standard</th>{estimate.direct&&<th scope="col">Creator link</th>}</tr></thead>
        <tbody>{rows.map(([key,label])=><tr key={key}>
          <th scope="row">{label}</th>
          {[estimate.standard,estimate.direct].map((channel,i)=>channel&&<td key={i}>{format(channel.total[key])}
            <span>{format(channel.each[key])} per sale</span></td>)}
        </tr>)}</tbody>
      </table>
      {!+coins?<p>Free items earn zero coins. Try a price of 5 or more to compare proceeds.</p>:
        !estimate.orders?<p>Increase visitors or the buyer percentage to reach one whole purchase.</p>:
        estimate.direct&&estimate.direct.total.owner===estimate.standard.total.owner?<p>Whole-coin rounding gives you the same amount on both channels. Try the next price step to compare.</p>:
        estimate.direct?<p>If every buyer first opens the shop through your creator link, you keep <b>{format(estimate.direct.total.owner-estimate.standard.total.owner)} extra test coins</b>. Use the link below to try it.</p>:
        <p>Standard sales give the creator team 80%. Creator links are available for passes, frames and premium editions.</p>}
    </div>:<p role="alert">Use {premium?5:0}–1,000 coins in steps of 5, 0–100,000 whole visitors and 0–100% buyers with up to one decimal place.</p>}
    {review&&estimate&&+coins!==price&&<button type="button" className="outline" onClick={()=>review(+coins)}>Review price in List</button>}
  </details>
}
