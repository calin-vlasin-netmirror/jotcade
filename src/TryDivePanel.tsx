import {Gem,Waves,Zap} from 'lucide-react'
import {boosts,rewards,tides,type Dive} from './tryDive'
import {HZ} from './creative/tape'

const currents=Object.keys(tides) as Dive['tide'][]
type Props={value:Dive;change:(next:Dive)=>void;busy:boolean}

export default function TryDivePanel({value,change,busy}:Props){
  return <>
    <p>Set the pace of your dive. Try a run after each change.</p>
    <fieldset disabled={busy}>
      <legend><Waves/>Reef current</legend>
      <div className="try-options">{currents.map(tide=>
        <button key={tide} aria-pressed={tide===value.tide} onClick={()=>change({...value,tide})}>{tide}</button>
      )}</div>
      <small>The water pushes you sideways as you cross the middle of the reef.</small>
    </fieldset>
    <fieldset disabled={busy}>
      <legend><Zap/>Boost recharge</legend>
      <div className="try-options">{boosts.map(boost=>
        <button key={boost} aria-pressed={boost===value.boost} onClick={()=>change({...value,boost})}>{boost/HZ}s</button>
      )}</div>
      <small>Shorter waits let you dash through jellyfish more often.</small>
    </fieldset>
    <fieldset disabled={busy}>
      <legend><Gem/>Per pearl</legend>
      <div className="try-options">{rewards.map(points=>
        <button key={points} aria-pressed={points===value.points} onClick={()=>change({...value,points})}>{points} pts</button>
      )}</div>
      <small aria-live="polite">Collect all five for {value.points*5} points before delivery bonuses.</small>
    </fieldset>
  </>
}
