import {Fragment,jsxDEV as make} from 'react/jsx-dev-runtime'
import type {ElementType,Key} from 'react'
import {speak} from './jsx-runtime'
import {translating} from './translate'

export {Fragment}
export const jsxDEV=(type:ElementType,props:Record<string,unknown>,key:Key|undefined,many:boolean,...rest:[never,never])=>{
  const next=translating()?speak(type,props):props
  return make(type,next,key,many&&Array.isArray(next.children),...rest)
}
