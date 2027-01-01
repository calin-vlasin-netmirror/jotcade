import {Coins} from 'lucide-react'
import {coins,heldNote,type Quote} from './coins'
import {tierInfo} from './modelTiers'
import './coinQuote.css'

const sizes={simple:'Small',medium:'Medium',complex:'Large'}
/** The size, the model and the highest price, shown next to the button that spends it. */
export function CoinQuote({quote,editing,getCoins}:{quote:Quote;editing?:boolean;getCoins?:()=>void}){
  const {wanted,tier,most,start,have,held,model,chosen}=quote
  const why=chosen?'Why: you asked for a complex '+(editing?'change':'game'):'Why: '+tierInfo[wanted].reason
  const kind=(chosen?'Complex':sizes[wanted])+(editing?' change':' game')
  const get=heldNote(start,have,held)??(getCoins&&<button type="button" onClick={getCoins}>Get coins</button>)
  if(have===undefined)return <p className="coin-quote" title={why}>
    <Coins aria-hidden="true"/><span><b>{kind} · {model(wanted)}</b></span></p>
  if(!tier)return <p className="coin-quote" data-short><Coins aria-hidden="true"/>
    <span><b>{kind}</b> · Needs {coins(start)} to start. You have {have}. {get}</span></p>
  const weaker=tier!==wanted
  return <p className="coin-quote" data-short={weaker||undefined} title={why}><Coins aria-hidden="true"/>
    <span><b>{kind} · {model(tier)} · up to {coins(most)}</b>
      {weaker&&(model(tier)===model(wanted)?
        <> Your balance covers a smaller build. The full one needs {coins(start)} to start. {get}</>:
        <> {model(wanted)} suits this idea better and needs {coins(start)} to start. {get}</>)}
      {!weaker&&have<most&&<> You have {have}, enough for the first playable version. {get}</>}
    </span></p>
}
