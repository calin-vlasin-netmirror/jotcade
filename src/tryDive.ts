// Keep the optional game, renderer and project validator out of the initial
// Northlight bundle. Links contain only these three public preset identifiers.
export const tides={Calm:.4,Rolling:1.25,Strong:2} as const
export const boosts=[36,72,108] as const
export const rewards=[20,50,100] as const
export type Dive={tide:keyof typeof tides;boost:typeof boosts[number];points:typeof rewards[number]}
export const standardDive:Dive={tide:'Rolling',boost:72,points:50}

export function validDive(v:unknown):v is Dive{
  if(!v||typeof v!=='object')return false
  const d=v as Dive
  return typeof d.tide==='string'&&Object.hasOwn(tides,d.tide)&&boosts.includes(d.boost)&&rewards.includes(d.points)
}
export function diveStamp(v:Dive){
  if(!validDive(v))throw Error('Choose a listed dive setting.')
  return v.tide===standardDive.tide&&v.boost===standardDive.boost&&v.points===standardDive.points
    ?'pearl':['pearl',v.tide,v.boost,v.points].join('.')
}
export function parseDive(stamp:string):Dive|undefined{
  if(stamp==='pearl')return standardDive
  if(stamp.length>32||!stamp.startsWith('pearl.'))return
  const items=stamp.split('.')
  if(items.length!==4)return
  const [,tide,ticks,score]=items
  const dive={tide,boost:boosts.find(n=>String(n)===ticks),points:rewards.find(n=>String(n)===score)}
  if(validDive(dive))return dive
}
