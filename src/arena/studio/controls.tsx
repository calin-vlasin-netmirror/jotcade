import {useState,type ReactNode} from 'react'

export type Range=readonly [number,number]
const tidy=(n:number,step:number)=>step>=1?Math.round(n):Math.round(n*100)/100
/** A number with its limits. A value outside them moves to the nearest one. */
export function NumberField({label,value,range:[min,max],usual,step=1,change}:{
  label:string;value:number;range:Range;usual?:number;step?:number;change:(n:number)=>void
}){
  const [note,tell]=useState('')
  const own=usual!==undefined&&Math.abs(value-usual)>.001
  function commit(input:HTMLInputElement){
    const typed=input.valueAsNumber
    if(!Number.isFinite(typed)){input.value=String(value);return tell('')}
    const next=Math.max(min,Math.min(max,tidy(typed,step)))
    input.value=String(next)
    tell(next===tidy(typed,step)?'':'The limits are '+min+' to '+max+'.')
    if(next!==value)change(next)
  }
  return <label className={own?'rd-own':undefined}>{label}
    <input type="number" aria-label={label} min={min} max={max} step={step} key={value} defaultValue={value} title={min+'–'+max}
      onBlur={e=>commit(e.currentTarget)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}/>
    {(note||own)&&<small>{note||'Usually '+usual}</small>}
  </label>
}
export function TextField({label,value,max,hint,change,empty=false}:{label:string;value:string;max:number;hint?:string;empty?:boolean;change:(text:string)=>void}){
  return <label>{label}
    <input key={value} defaultValue={value} maxLength={max} placeholder={hint} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}} onBlur={e=>{
      const next=e.currentTarget.value.replace(/[<>\u0000-\u001f]/g,'').trim()
      if(!next&&!empty)e.currentTarget.value=value
      else if(next!==value)change(next)
    }}/>
  </label>
}
export function Choice<T extends string>({label,value,options,change,disabled}:{
  label:string;value:T;options:readonly (readonly [T,string])[];change:(v:T)=>void;disabled?:boolean
}){
  return <label>{label}<select aria-label={label} className="rd-plain" value={value} disabled={disabled} onChange={e=>change(e.target.value as T)}>
    {options.map(([key,name])=><option key={key} value={key}>{name}</option>)}
  </select></label>
}
/** Settings that belong together. The summary tells how many differ from an ordinary game. */
export function Group({title,changed=0,reset,open,children}:{title:string;changed?:number;reset?:()=>void;open?:boolean;children:ReactNode}){
  return <details className="rd-group" open={open}>
    <summary><b>{title}</b>{changed>0&&<small>{changed} changed</small>}</summary>
    <div className="rd-stack">{children}
      {changed>0&&reset&&<div><button onClick={reset}>Use the usual values</button></div>}
    </div>
  </details>
}
/** Drop empty parts, so an untouched hero or item stays equal to the original. */
export function compact<T extends object>(value:T):T|undefined{
  const kept=Object.entries(value).filter(([,v])=>v!==undefined)
  return kept.length?Object.fromEntries(kept) as T:undefined
}
