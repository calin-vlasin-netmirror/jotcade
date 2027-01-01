import { useEffect, useId, useRef, useState } from 'react'
import { artUrl, type Artwork } from '../artwork'
import { arenaMap } from './world'
import { poster, posterKey, type Shot } from './posters'
import { paintingFor, paintingStyle } from './paint/painting'
import type { ArenaSpec } from './types'
import './arenaCover.css'

export const palette={
  forest:['#091a2c','#186252','#3b9975','#9bce93','#35525a'],
  desert:['#341c31','#9e563b','#da8951','#ffdd94','#7c4951'],
  ice:['#141d47','#2e68a0','#63c7ec','#dbffff','#535eaa'],
  volcanic:['#1c1231','#6f2745','#d84445','#ffc34c','#602248'],
  neon:['#160b38','#28327d','#8654de','#f68aff','#05556f']
}
/** A painted hero, or else the game's own heroes or its whole battlefield, drawn by the 3D arena. */
export function ArenaCover({spec,artwork}:{spec:ArenaSpec;artwork?:Artwork}){
  const [lost,lose]=useState('')
  const painted=paintingFor(spec,artwork)
  if(!painted||painted.id===lost)return <ArenaPicture spec={spec} artwork={artwork}/>
  return <div className="arena-cover" aria-hidden="true" data-testid="arena-poster" data-state="painted">
    <img src={artUrl(painted.id)} alt="" loading="lazy" decoding="async" style={paintingStyle(spec,painted.hero)} onError={()=>lose(painted.id)}/>
  </div>
}
/** The plan of the map stands in until the 3D arena has drawn it, and stays on a device that cannot draw. */
export function ArenaPicture({spec,shot='heroes',artwork}:{spec:ArenaSpec;shot?:Shot;artwork?:Artwork}){
  const holder=useRef<HTMLDivElement>(null)
  const key=posterKey(spec,shot,artwork)
  const [drawn,show]=useState<{key:string;url?:string}>()
  const wanted=useRef({spec,shot,artwork})
  useEffect(()=>{wanted.current={spec,shot,artwork}})
  useEffect(()=>{
    if(!('IntersectionObserver' in window))return
    let gone=false
    const watcher=new IntersectionObserver(entries=>{
      if(!entries.some(entry=>entry.isIntersecting))return
      watcher.disconnect()
      const {spec,shot,artwork}=wanted.current
      void poster(spec,shot,artwork).then(url=>{if(!gone)show({key,url})})
    },{rootMargin:'160px'})
    watcher.observe(holder.current!)
    return ()=>{gone=true;watcher.disconnect()}
  },[key])
  // The last picture stays while an edit is being drawn.
  const state=drawn?.key!==key?'drawing':drawn.url?'ready':'plan'
  return <div ref={holder} className="arena-cover" aria-hidden="true" data-testid="arena-poster" data-state={state}>
    <MapPlan spec={spec}/>
    {drawn?.url&&<img key={drawn.url} src={drawn.url} alt="" decoding="async"/>}
  </div>
}
/** A soft view of the game's own land, for a hero that stands in front of it. */
export function ArenaWorld({spec,artwork}:{spec:ArenaSpec;artwork?:Artwork}){
  const key=posterKey(spec,'world',artwork)
  const [url,show]=useState<string>()
  const wanted=useRef({spec,artwork})
  useEffect(()=>{wanted.current={spec,artwork}})
  useEffect(()=>{
    let gone=false
    const {spec,artwork}=wanted.current
    void poster(spec,'world',artwork).then(url=>{if(!gone)show(url)})
    return ()=>{gone=true}
  },[key])
  return url?<img className="arena-world" src={url} alt="" decoding="async"/>:null
}
/** The cover fills the screen while the 3D battle is being built. */
export function ArenaLoading({spec,artwork}:{spec:ArenaSpec;artwork?:Artwork}){
  return <div className="arena-loading" role="status">
    <ArenaCover spec={spec} artwork={artwork}/>
    <p>Entering the arena…</p>
  </div>
}
function MapPlan({spec}:{spec:ArenaSpec}){
  const id='rift'+useId().replace(/\W/g,'')
  const {paths,terrain}=arenaMap(spec),[night,land,tree,peak,path]=palette[spec.theme]
  const colors=['#6dfff1','#ff668c']
  return <svg viewBox="0 0 1000 600" preserveAspectRatio="xMidYMid slice" aria-hidden="true"
    style={{background:night}}>
    <defs>
      <radialGradient id={id}><stop stopColor={land}/><stop offset="1" stopColor={night}/></radialGradient>
      {colors.map((c,i)=><radialGradient key={i} id={id+i}><stop stopColor={c} stopOpacity=".65"/><stop offset="1" stopColor={c} stopOpacity="0"/></radialGradient>)}
    </defs>
    <rect width="1000" height="600" fill={'url(#'+id+')'}/>
    <g transform="translate(500 318) scale(.83 .43) rotate(45) translate(-500 -500)">
      <rect x="-30" y="-30" width="1060" height="1060" rx="105" fill={night} stroke={tree} strokeWidth="4"/>
      <rect width="1000" height="1000" rx="85" fill={land} stroke={night} strokeWidth="15"/>
      <path d="M0 0 Q430 200 500 500 T1000 1000" stroke="#64cffe" fill="none" strokeWidth="58" opacity=".42"/>
      {paths.map((p,i)=><g key={i}>{[80,63,3].map(w=><polyline key={w} points={p.map(q=>q.x+','+q.y).join(' ')} fill="none"
        stroke={w===80?night:w===63?path:peak} opacity=".68" strokeWidth={w} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={w===3?'10 16':undefined}/>)}</g>)}
      {terrain.map(({x,y,kind},i)=><g key={i} transform={'translate('+x+' '+y+') rotate(-45) scale(1 1.9)'}>
        <ellipse rx="30" ry="11" fill={night} opacity=".4"/>
        {kind==='tree'?<><path d="M-28 0L0 -72L28 0L0 8Z" fill={tree}/><path d="M-28 0L0 -72V8Z" fill={night} opacity=".48"/>
          <path d="M0 -72L14 -36L0 -30Z" fill={peak}/></>:<path d="M-18 0L-8 -20L12 -27L22 -3L4 8Z" fill={kind==='shop'?'#ffdd84':kind==='camp'?'#ee9755':path} stroke={night} strokeWidth="3"/>}
      </g>)}
    </g>
    {colors.map((c,i)=><g key={c} transform={'translate('+(i?851:149)+' 320)'}>
      <circle r="180" fill={'url(#'+id+i+')'}/>
      {[0,1,2].map(j=><path key={j} transform={'translate(0 '+j*(-12)+')'} d="M-72 0L0 33L72 0V-13L0 -44L-72 -13Z" fill={night} stroke={c} strokeWidth="3"/>)}
      <path d="M0 -174L39 -99L0 -33L-39 -99Z" fill={c} stroke="white" strokeWidth="3"/>
      <path d="M0 -174V-33L-39 -99Z" fill={night} opacity=".4"/>
      <path d="M0 -174L39 -99L0 -86Z" fill="#fff" opacity=".55"/>
    </g>)}
    {Array.from({length:80},(_,i)=><circle key={i} cx={i*237%1000} cy={(i*431)%600}
      r={i%3+1} fill={i%2?peak:'#fff'} opacity=".46"/>)}
  </svg>
}
