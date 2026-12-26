import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

type Controls={pause:()=>void;resume:()=>void}
type Keys<T extends string>=Readonly<Record<string,T>>

// Keep both panels inside the player in fullscreen. In Studio, a shortcut
// typed in Chat or another dialog must never pause or resume the simulation.
export function useRunPanel<T extends string>(keys:Keys<T>,enabled:boolean,paused:boolean,
  session:RefObject<Controls|undefined>,scope?:RefObject<HTMLElement|null>){
  const [view,setView]=useState<{tab:T;resume:boolean}>()
  function open(tab:T){
    session.current?.pause()
    setView({tab,resume:!paused})
  }
  useEffect(()=>{
    if(!enabled){setView(undefined);return}
    if(view)return
    function key(event:KeyboardEvent){
      const target=event.target
      const tab=keys[event.code]
      if(!tab || event.defaultPrevented || event.repeat || event.altKey || event.metaKey || event.ctrlKey ||
        !(target instanceof HTMLElement) || (scope && !scope.current?.contains(target)) ||
        target.isContentEditable || target.closest('input,textarea,select,dialog') || document.querySelector('dialog[open]'))return
      event.preventDefault()
      open(tab)
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[keys,enabled,view,paused,session,scope])
  return {open,view:paused?view:undefined,close:()=>{
    setView(undefined)
    if(view?.resume)session.current?.resume()
  }}
}

export function useRunModal<T extends string>(keys:Keys<T>,initial:T,busy:boolean,close:()=>void,reset:()=>void){
  const dialog=useRef<HTMLDialogElement>(null)
  const [tab,setTab]=useState(initial)
  useLayoutEffect(()=>{
    const node=dialog.current!
    node.showModal()
    node.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus({preventScroll:true})
    return ()=>node.close()
  },[])
  function dismiss(){
    if(busy)return
    dialog.current?.close()
    close()
  }
  function select(next:T){
    reset()
    setTab(next)
    dialog.current?.querySelector<HTMLElement>('[data-tab="'+next+'"]')?.focus()
  }
  useEffect(()=>{
    function key(event:KeyboardEvent){
      if(event.altKey || event.metaKey || event.ctrlKey)return
      if(event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest('textarea,input,select')) &&
        (event.isComposing || event.code!=='Escape'))return
      const next=keys[event.code]
      if(!next && event.code!=='Escape' && event.code!=='KeyP')return
      event.stopPropagation()
      event.preventDefault()
      if(event.repeat)return
      if(next && next!==tab)select(next)
      else dismiss()
    }
    window.addEventListener('keydown',key,true)
    return ()=>window.removeEventListener('keydown',key,true)
  })
  return {dialog,tab,select,dismiss}
}
