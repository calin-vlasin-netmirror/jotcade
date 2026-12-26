import {localCheck,type LocalCheck as Interaction} from './recording'

// Only explicitly pinned assertions and optional short controller replays.
// No rendered frames, scripts, prompt or server-side data.
export function pinKey(owner?:string,game?:string){
  return owner&&game?'jotcade:checks:1:'+encodeURIComponent(owner)+':'+encodeURIComponent(game):undefined
}
export function readPins(key?:string):Interaction[]{
  try{
    if(!key)return []
    const text=localStorage.getItem(key)
    if(!text||text.length>12000)return []
    const raw:unknown=JSON.parse(text)
    if(!Array.isArray(raw)||raw.length>4)return []
    const checks=raw.map(localCheck)
    if(checks.every((c):c is Interaction=>!!c))return checks
  }catch{/* Private windows and disabled storage still support one-off checks. */}
  return []
}
export function matchPin(a:Interaction,b:Interaction){
  return a.actions===b.actions&&a.field===b.field&&a.op===b.op&&a.value===b.value&&a.clip?.tape===b.clip?.tape&&a.clip?.score===b.clip?.score
}
export function togglePin(key:string,test:Interaction,remove:boolean){
  const safe=localCheck(test)
  if(!safe)throw Error('Invalid test')
  const pins=readPins(key)
  const next=pins.filter(p=>!matchPin(p,safe))
  if(!remove)next.push(safe)
  if(next.length>4)throw Error('Full')
  if(next.length)localStorage.setItem(key,JSON.stringify(next))
  else localStorage.removeItem(key)
  window.dispatchEvent(new Event('jotcade-pins'))
  return next
}
