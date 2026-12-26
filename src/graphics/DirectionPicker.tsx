import {ChevronDown,Sun} from 'lucide-react'
import {useState} from 'react'
import {artStyle,artStyles,suggestDirection,type ArtDirection} from '../graphicsDirector'
import './direction-picker.css'
import {ReferencePalette} from './ReferencePalette'

type Props={
  value?:ArtDirection
  change:(look?:ArtDirection)=>void
  suggestedSky?:(kind:ArtDirection['sky'])=>void
}
export function DirectionPicker({value,change,suggestedSky}:Props){
  const [message,report]=useState('')
  const [prompt,write]=useState('')
  const select=(look?:ArtDirection)=>{
    report('')
    change(look)
  }
  function apply(){
    const chosen=suggestDirection(prompt)
    if(!chosen){
      report('Try a setting like forest, ocean or neon city. You can also enter key light #e0aaff.')
      return
    }
    select(chosen)
    write('')
  }
  return <details className="look-camera light-picker">
    <summary><Sun aria-hidden/>Lighting <small>{value?.name??'Original'}</small><ChevronDown aria-hidden/></summary>
    <div>
      <p>Set a mood for all stages. Score gains add a soft glow during play.</p>
      <div className="light-prompt">
        <input type="text" aria-label="Describe lighting" maxLength={180} placeholder="Moonlight, shadows #18457f" value={prompt}
          onChange={e=>{write(e.target.value);report('')}}
          onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing){e.preventDefault();apply()}}}/>
        <button disabled={!prompt.trim()} type="button" onClick={apply}>Try</button>
      </div>
      {message&&<p role="status">{message}</p>}
      <ReferencePalette apply={select}/>
      <div className="light-options">
        {artStyles.map(look=><button key={look.id} type="button" aria-pressed={look.id===value?.id}
          onClick={()=>select(look)}>
          <i aria-hidden style={{background:'linear-gradient(120deg,'+look.shadow+','+look.light+' 70%,'+look.goal+')'}}/>
          {look.name}</button>)}
      </div>
      {value&&<>
        <div className="light-roles">
          {(['shadow','light','goal'] as const).map(key=><label key={key}>
            <input type="color" aria-label={{shadow:'Shadow color',light:'Key light color',goal:'Rim light color'}[key]}
              value={value[key]} onChange={e=>select({...value,[key]:e.target.value})}/>
            {{shadow:'Shade',light:'Light',goal:'Rim'}[key]}
          </label>)}
        </div>
        <div className="camera-actions">
          {suggestedSky&&<button type="button" onClick={()=>suggestedSky(value.sky)}>Pair with {value.sky}</button>}
          <button type="button" onClick={()=>select(undefined)}>Use original lighting</button>
        </div>
      </>}
      <p>English or Romanian. Local suggestions use no credits. Choose a backdrop separately.</p>
    </div>
  </details>
}
