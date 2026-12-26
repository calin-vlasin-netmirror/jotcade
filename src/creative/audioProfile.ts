import type {CreativeProject} from './types'

export const scores=['script','off','calm','drive','battle','adaptive'] as const
export const places=['none','forest','rain','waves','wind','machine','space'] as const
export const speakers=['off','auto','ro','en','es','fr','de'] as const
export type Mix={
  style:typeof scores[number];bed:typeof places[number];voice:typeof speakers[number]
  music:number;effects:number;air:number;spatial:boolean
}
export type AudioMap={stage:number;mix:Mix}[]
export const defaultMix:Mix={style:'script',bed:'none',voice:'off',music:100,effects:100,air:46,spatial:true}
export const maxMixes=17
export const audioHeader='// @jotcade-audio-v1 '
const valid=(v:number,max:number)=>Number.isInteger(v)&&v>=0&&v<=max

export function stageMix(mixes:AudioMap,stage:number):Mix{
  return mixes.find(v=>v.stage===stage)?.mix??mixes.find(v=>!v.stage)?.mix??defaultMix
}

// Only a bounded, numeric mix map travels with the project. The player has no
// media URLs or script-supplied voice identifiers to dereference.
export function mixMap(project?:CreativeProject):AudioMap{
  if(!project?.format)return []
  const source=project.scripts.find(f=>f.id==='draw')?.source??''
  const line=source.split('\n',2).find(l=>l.startsWith(audioHeader))
  if(!line||line.length>800)return []
  const rows=line.slice(audioHeader.length).split(';')
  if(rows.length>maxMixes)return []
  const map:AudioMap=[]
  for(const row of rows){
    if(!/^\d{1,3}(?:,\d{1,3}){7}$/.test(row))return []
    const [stage,s,b,v,music,effects,air,pan]=row.split(',').map(Number)
    if(!valid(stage,256)||map.some(v=>v.stage===stage)||!scores[s]||!places[b]||!speakers[v]||
      ![music,effects,air].every(n=>valid(n,100))||!valid(pan,1))return []
    map.push({stage,mix:{style:scores[s],bed:places[b],voice:speakers[v],music,effects,air,spatial:!!pan}})
  }
  return map.length===maxMixes&&!map.some(m=>m.stage===0)?[]:map
}

export function encodeMixes(map:AudioMap){
  if(map.length>maxMixes||map.length===maxMixes&&!map.some(m=>m.stage===0))throw Error('Use up to 16 custom stage mixes and one default.')
  return map.slice().sort((a,b)=>a.stage-b.stage).map(({stage,mix:m},i,rows)=>{
    if(!valid(stage,256)||rows[i-1]?.stage===stage||!scores.includes(m.style)||!places.includes(m.bed)||
      !speakers.includes(m.voice)||![m.music,m.effects,m.air].every(v=>valid(v,100))||typeof m.spatial!=='boolean')
      throw Error('Check the audio mix values.')
    return [stage,scores.indexOf(m.style),places.indexOf(m.bed),speakers.indexOf(m.voice),m.music,m.effects,m.air,Number(m.spatial)].join(',')
  }).join(';')
}

export const audioToken=(project?:CreativeProject)=>encodeMixes(mixMap(project))
