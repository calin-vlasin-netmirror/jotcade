import {useRef,useState} from 'react'
import {artStyles,landscapes,settlements,armorStyles,weapons,type ArenaSpec,type ArtDirection,type Hero,type HeroDesign} from '../types'
import {direction,outfit,styleNames,paletteFromPixels} from '../direction'
import {arenaHeroes} from '../catalog'
import {lastCheck} from '../visualCheck'
import './artDirection.css'

export function ArtPanel({spec,edit,review}:{spec:ArenaSpec;edit:(spec:ArenaSpec)=>void;review?:(image:string)=>void}){
  const [error,report]=useState('')
  const [selected,pick]=useState(spec.heroes[0])
  const current=useRef(spec);current.current=spec
  const a=direction(spec),heroes=arenaHeroes(spec),h=heroes.find(x=>x.id===selected)??heroes[0],costume=outfit(h)
  const rest=(spec.customHeroes??[]).filter(other=>other.id!==h.id)
  const checked=lastCheck(spec)
  function change(patch:Partial<ArtDirection>){edit({...spec,art:{...a,...patch}})}
  function fit(patch:Partial<HeroDesign>){
    const next:Hero={...h,design:{...costume,...patch}}
    edit({...spec,customHeroes:[...rest,next]})
  }
  async function reference(file:File){
    report('')
    try{
      if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>8000000)throw Error('Use a JPG, PNG or WebP under 8 MB.')
      const bitmap=await createImageBitmap(file,{resizeWidth:48,resizeHeight:48})
      const tile=document.createElement('canvas')
      tile.width=tile.height=48
      const ctx=tile.getContext('2d')!
      try{ctx.drawImage(bitmap,0,0,48,48)}finally{bitmap.close()}
      const palette=paletteFromPixels(ctx.getImageData(0,0,48,48).data)
      if(current.current===spec)change({palette,style:'custom'})
      else report('The settings changed. Choose the reference again.')
    }catch(e){report(e instanceof Error?e.message:'Could not read the image.')}
  }
  return <div className="rd-stack">
    <div className="rd-style-banner" style={{background:'radial-gradient(ellipse at 88% 105%, '+a.palette+'ad, transparent 59%), #101426'}}>
      <small>ART DIRECTION</small><h3>{styleNames[a.style]}</h3><span>{a.landscape} · {a.settlement} · {spec.theme}</span>
    </div>
    <div className="rd-grid">
      <label>Art style<select value={a.style} onChange={e=>change({style:e.target.value as ArtDirection['style']})}>
        {artStyles.map(k=><option value={k} key={k}>{styleNames[k]}</option>)}</select></label>
      <label>Landscape<select value={a.landscape} onChange={e=>change({landscape:e.target.value as ArtDirection['landscape']})}>
        {landscapes.map(k=><option key={k}>{k}</option>)}</select></label>
      <label>Architecture<select value={a.settlement} onChange={e=>change({settlement:e.target.value as ArtDirection['settlement']})}>
        {settlements.map(k=><option key={k}>{k}</option>)}</select></label>
      <label>World accent<input type="color" value={a.palette} onChange={e=>change({palette:e.target.value})}/></label>
      <label>Effects · {a.intensity}%<input type="range" min="0" max="100" step="5" value={a.intensity} onChange={e=>change({intensity:+e.target.value})}/></label>
      {([['wildlife','Wildlife'],['bridges','Breakable bridges'],['weatherEffects','Weather slows travel'],['boss','Neutral boss']] as const).map(([k,name])=>
        <label key={k}>{name}<button aria-pressed={!!a[k]} onClick={()=>change({[k]:!a[k]})}>{a[k]?'On':'Off'}</button></label>)}
    </div>
    <p>Change landscape to reroute lanes. In 3D solo and online matches, meteors can break a bridge temporarily and storms can slow off-road travel.</p>
    <label className="rd-reference">Pick a color from a reference
      <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';if(file)void reference(file)
      }}/>
      <small>Only the color is saved. The image stays on this device.</small>
    </label>
    {error&&<p role="alert">{error}</p>}
    <h3>Hero workshop</h3>
    <p>Adjust the 3D costume independently of combat stats. Imported meshes use their own gear.</p>
    <div className="rd-grid">
      <label>Character<select value={h.id} onChange={e=>pick(e.target.value)}>{heroes.map(hero=><option key={hero.id} value={hero.id}>{hero.name}</option>)}</select></label>
      {rest.length>=10?<p>All ten custom slots are in use. Choose a custom hero.</p>:<>
        <label>Armor<select value={costume.armor} onChange={e=>fit({armor:e.target.value as HeroDesign['armor']})}>{armorStyles.map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Weapon<select value={costume.weapon} onChange={e=>fit({weapon:e.target.value as HeroDesign['weapon']})}>{weapons.map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Trim<input type="color" value={costume.accent} onChange={e=>fit({accent:e.target.value})}/></label>
        <label>Cape<button aria-pressed={costume.cape} onClick={()=>fit({cape:!costume.cape})}>{costume.cape?'On':'Off'}</button></label>
        <label>Size · {Math.round(costume.scale*100)}%<input type="range" step="5" min="85" max="120" value={Math.round(costume.scale*100)} onChange={e=>fit({scale:+e.target.value/100})}/></label>
      </>}
    </div>
    <h3>Visual check</h3>
    {!checked?<p>Play a 3D preview for a few seconds. Return here to inspect the latest frame and performance.</p>:
      <div className="rd-check">
        <img src={checked.image} alt="Last inspected battle frame"/>
        <p>{checked.summary}</p>
        {review&&checked.image&&<button onClick={()=>review(checked.image)}>Open in Game Director</button>}
        <small>The check runs locally. You choose whether to share this frame for an AI review.</small>
      </div>}
  </div>
}
