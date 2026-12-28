import {useId} from 'react'
import {coins,type Quote} from './coins'
import './coinQuote.css'

/** Leave the size to Jotcade, or ask for a complex game at a higher price. */
export function SizeChoice({auto,complex,chosen,choose,disabled,editing}:{
  auto:Quote;complex:Quote;chosen:boolean;choose:(complex:boolean)=>void;disabled?:boolean;editing?:boolean
}){
  const name=useId()
  const price=(quote:Quote)=>quote.have===undefined?quote.model(quote.wanted):'up to '+coins(quote.most)
  const options=[
    {value:false,title:'Auto',note:'Fits the size of your idea',quote:auto},
    {value:true,title:editing?'Complex change':'Complex game',note:'Strongest model, more custom code',quote:complex},
  ]
  return <fieldset className="size-choice" disabled={disabled}>
    <legend>Size of the {editing?'change':'game'}</legend>
    {options.map(({value,title,note,quote})=><label key={title}>
      <input type="radio" name={name} checked={chosen===value} onChange={()=>choose(value)}/>
      <span><b>{title}</b><small>{note}</small><em>{price(quote)}</em></span>
    </label>)}
  </fieldset>
}
