// Local display settings. These do not enter a project, replay or network packet.
export const graphicsOptions=['Auto','Low','Medium','High','Ultra'] as const
export type GraphicsPreference=typeof graphicsOptions[number]
export type GraphicsLevel=Exclude<GraphicsPreference,'Auto'>
const key='jotcade.3d.quality'
const listeners=new Set<()=>void>()
let level:GraphicsPreference='Auto'
try{
  const saved=localStorage.getItem(key) as GraphicsPreference
  if(graphicsOptions.includes(saved))level=saved
}catch{/* Embedded canvas without storage. */}
export const graphicsPreference=()=>level
export function setGraphicsLevel(next:GraphicsPreference){
  if(!graphicsOptions.includes(next)||next===level)return
  level=next
  try{localStorage.setItem(key,next)}catch{/* In-memory only. */}
  for(const f of listeners)f()
}
export function observeGraphics(f:()=>void){
  listeners.add(f)
  return ()=>{listeners.delete(f)}
}
export function graphicsLevel(compact:boolean):GraphicsLevel{
  if(level!=='Auto')return level
  if(compact)return 'Medium'
  if(typeof navigator!=='undefined'&&navigator.hardwareConcurrency<=4)return 'Medium'
  return 'High'
}
