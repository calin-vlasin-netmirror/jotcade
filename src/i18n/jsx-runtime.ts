import {Fragment,jsx as make,jsxs as makeMany} from 'react/jsx-runtime'
import type {ElementType,Key} from 'react'
import {tr,translating} from './translate'

// React's own runtime with one step before it. English costs a single check.
export {Fragment}
type Props=Record<string,unknown>
const spoken=['aria-label','aria-description','aria-roledescription','aria-valuetext','placeholder','title','alt','label']
// Their attributes are translated, their content is not. dir="auto" and <bdi>
// mark what people wrote themselves.
const verbatim=new Set(['code','pre','textarea','script','style','kbd','samp','bdi'])
const word=(value:unknown)=>typeof value==='string'||typeof value==='number'
const nothing=(value:unknown)=>value===null||value===undefined||typeof value==='boolean'||value===''

function children(value:unknown):unknown{
  if(typeof value==='string')return tr(value)
  if(!Array.isArray(value))return value
  const parts=value.filter(part=>!nothing(part))
  // "3", " games" is one sentence on the screen, so it is looked up as one.
  if(parts.length>1&&parts.every(word)){
    const whole=parts.join(''),translated=tr(whole)
    if(translated!==whole)return translated
  }
  let changed=false
  const next=value.map(part=>{
    if(typeof part!=='string')return part
    const translated=tr(part)
    changed||=translated!==part
    return translated
  })
  return changed?next:value
}
/** Exported for the test. */
export function speak(type:unknown,props:Props):Props{
  if(typeof type!=='string'&&type!==Fragment||props.translate==='no')return props
  let next=props
  const set=(name:string,value:unknown)=>{
    if(value===props[name])return
    if(next===props)next={...props}
    next[name]=value
  }
  if(typeof type==='string')for(const name of spoken){
    const value=props[name]
    if(typeof value==='string')set(name,tr(value))
  }
  if(typeof type==='string'&&(props.dir==='auto'||verbatim.has(type)))return next
  if('children' in props){
    const said=children(props.children)
    // Without a value, the text of an option is its value.
    if(type==='option'&&props.value===undefined&&said!==props.children)
      set('value',Array.isArray(props.children)?props.children.filter(part=>!nothing(part)).join(''):props.children)
    set('children',said)
  }
  return next
}
const said=(type:unknown,props:Props)=>translating()?speak(type,props):props
export const jsx=(type:ElementType,props:Props,key?:Key)=>make(type,said(type,props),key)
export const jsxs=(type:ElementType,props:Props,key?:Key)=>{
  const next=said(type,props)
  // A sentence that became one piece is no longer a list.
  return (Array.isArray(next.children)?makeMany:make)(type,next,key)
}
