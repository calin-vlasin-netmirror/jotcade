import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {X,Undo2,Download} from 'lucide-react'
import {appearances,defaultRules,timesOfDay,weathers,type ArenaSpec} from '../types'
import {arenaHeroes,arenaItems,heroes} from '../catalog'
import {validArena} from '../spec'
import {arenaMap} from '../world'
import {mapIssue} from '../mapEdit'
import {ArenaCover,palette} from '../ArenaCover'
import {modulesFor,parseModules,type ModuleName} from './modules'
import {Balance} from './Balance'
import {MapPanel} from './MapPanel'
import './director.css'
import {ArtPanel} from './ArtDirection'
import {pruneSlots} from '../direction'

const fields=[
  ['minutes','Match limit (min)',5,45],['startingGold','Starting gold',0,3000],['towerPower','Tower damage (%)',50,200],['waveSeconds','Wave interval (s)',12,45],
  ['towerHp','Tower HP',500,5000],['coreHp','Core HP',1000,10000],['creeps','Units per wave',1,12],['goldRate','Gold (%)',25,300],
  ['xpRate','Experience (%)',25,300],['neutralPower','Neutral power (%)',25,300],['respawnSeconds','Base respawn (s)',3,60]
] as const
const tabs=['Match','Art direction','Map','Heroes','Shop','Files','Balance'] as const
type Props={spec:ArenaSpec;close:()=>void;preview:(s:ArenaSpec)=>void;simulations:number;discuss:(text:string)=>void;review?:(frame:string)=>void}
function Modules({spec,edit}:{spec:ArenaSpec;edit:(s:ArenaSpec)=>void}){
  const files=modulesFor(spec)
  const [name,pick]=useState<ModuleName>('match.json')
  const [source,write]=useState('')
  const [message,report]=useState('')
  useEffect(()=>{write(JSON.stringify(modulesFor(spec)[name],null,2))},[spec,name])
  function read(s:string,all=false){
    let next
    try{
      if(s.length<=64000){
        const json=JSON.parse(s)
        next=parseModules(all?json:{...files,[name]:json})
      }
    }catch{/* invalid JSON */}
    if(!next)return report('Check the JSON, value ranges, roster, recipes and terrain positions. No changes made.')
    edit(next)
    report('Loaded into the editor. Preview to review your changes.')
  }
  function download(){
    const url=URL.createObjectURL(new Blob([JSON.stringify(files,null,2)],{type:'application/json'}))
    const link=document.createElement('a')
    link.href=url;link.download='arena-modules.json';link.click()
    setTimeout(()=>URL.revokeObjectURL(url),2000)
  }
  return <div className="rd-stack">
    <div className="rd-tools">
      <select aria-label="Module" value={name} onChange={e=>{pick(e.target.value as ModuleName);report('')}}>
        {Object.keys(files).map(k=><option key={k}>{k}</option>)}
      </select>
      <button onClick={download}><Download size={15}/>Export all</button>
      <label>Import all<input type="file" accept=".json" onChange={async e=>{
        const f=e.target.files?.[0];e.target.value=''
        if(f&&f.size<=80000)read(await f.text(),true)
        else report('Choose a JSON project under 80 KB.')
      }}/></label>
    </div>
    <textarea aria-label="Module source" rows={14} maxLength={64000} value={source} spellCheck={false} onChange={e=>write(e.target.value)}/>
    <div><button onClick={()=>read(source)}>Load module</button></div>
    <p role="status">{message||'Use Load module before switching files. Public games include these settings.'}</p>
  </div>
}
export default function Director({spec,close,preview,simulations,discuss,review}:Props){
  const modal=useRef<HTMLDialogElement>(null)
  const [tab,select]=useState<typeof tabs[number]>(simulations?'Balance':'Match')
  const [rounds,auto]=useState(simulations)
  const [stack,set]=useState<ArenaSpec[]>([spec])
  const [error,report]=useState('')
  const s=stack.at(-1)!
  const team=arenaHeroes(s)
  const shop=arenaItems(s)
  useEffect(()=>{const d=modal.current!;d.showModal();return ()=>d.close()},[])
  function edit(next:ArenaSpec){
    next=pruneSlots(next)
    if(next.mapEdits){
      const issue=mapIssue(next)
      if(issue)return report(issue)
    }
    if(!validArena(next))return report('Check the settings. Select at least one hero and keep values in range.')
    const active=arenaMap(next).terrain
    if(!next.terrain.every(t=>active.includes(t)))return report('A new lane would block custom terrain. Move that feature first.')
    report('')
    set(prev=>[...prev.slice(-39),next])
  }
  const rules={...defaultRules,...s.rules}
  return createPortal(<dialog ref={modal} className="rift-director" data-testid="director" aria-label="Arena editor" onCancel={close}>
    <header><div><strong>Arena editor</strong><small> {s.teamSize}v{s.teamSize} · {team.length} heroes · {shop.length} items</small></div>
      <button onClick={close} aria-label="Close arena editor"><X/></button></header>
    <nav>{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>{select(t);auto(0);report('')}}>{t}</button>)}</nav>
    <div className="rd-content" key={tab}>
      {tab==='Match'&&<>
        <div className="rd-cover"><ArenaCover spec={s}/><div><b>{s.theme} · {s.lanes} {s.lanes===1?'lane':'lanes'}</b><small>{s.minutes} minutes · {s.fog?'Fog of war':'Full visibility'}</small></div></div>
        <div className="rd-grid">
          {([['teamSize','Team size',[1,2,3,4,5]],['lanes','Lanes',[1,2,3]],['theme','Region',Object.keys(palette)],['difficulty','Bot skill',['easy','normal','hard']],['weather','3D weather',weathers],['timeOfDay','3D lighting',timesOfDay]] as const).map(([k,label,values])=>
            <label key={k}>{label}<select value={s[k]??'dynamic'} onChange={e=>edit({...s,[k]:typeof s[k]==='number'?Number(e.target.value):e.target.value})}>
              {values.map(v=><option key={v} value={v}>{k==='teamSize'?v+'v'+v:v}</option>)}</select></label>)}
          {fields.map(([k,label,min,max])=><label key={k}>{label}
            <input type="number" min={min} max={max} key={k in rules?rules[k as keyof typeof rules]:s[k as 'minutes']}
              defaultValue={k in rules?rules[k as keyof typeof rules]:s[k as 'minutes']} onBlur={e=>{
                const val=e.currentTarget.valueAsNumber
                if(!Number.isInteger(val)||val<min||val>max){
                  e.currentTarget.value=e.currentTarget.defaultValue
                  report('Use a whole number from '+min+' to '+max+' for '+label+'.')
                }else if(String(val)!==e.currentTarget.defaultValue)edit(k in rules?{...s,rules:{...s.rules,[k]:val}}:{...s,[k]:val})
              }} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()
              }}/></label>)}
          <label>Visibility<button aria-pressed={s.fog} onClick={()=>edit({...s,fog:!s.fog})}>{s.fog?'Fog of war':'Full vision'}</button></label>
        </div></>}
      {tab==='Art direction'&&<ArtPanel spec={s} edit={edit} review={stack.length===1?review:undefined}/>}
      {tab==='Map'&&<MapPanel spec={s} edit={edit}/>}
      {tab==='Heroes'&&<div className="rd-stack">
        <p>Choose the available roster. Ask the AI for new heroes or change their abilities in heroes.json.</p>
        <div className="rd-list">{[...new Map([...heroes,...s.customHeroes??[]].map(h=>[h.id,h])).values()].map(h=>{
          const on=s.heroes.includes(h.id)
          return <button key={h.id} aria-pressed={on} onClick={()=>edit({...s,heroes:on?s.heroes.filter(id=>id!==h.id):[...s.heroes,h.id]})}>
            <b style={{color:h.color}}>{h.name} · {h.role}</b>
            <small>{h.hp} HP · {h.damage} attack · {h.mana} mana</small>
            <small>{h.abilities.map(a=>a.name).join(' / ')}</small></button>
        })}</div>
        <p>3D models for selected heroes. Auto uses their role and identity. A custom model takes one of ten custom hero slots.</p>
        <div className="rd-grid">{team.map(h=>{
          const others=(s.customHeroes??[]).filter(other=>other.id!==h.id)
          return <label key={h.id}>{h.name}<select aria-label={h.name+' model'} value={h.appearance??''} disabled={others.length>=10}
            onChange={e=>{
              const next={...h}
              if(e.target.value)next.appearance=e.target.value as typeof appearances[number]
              else delete next.appearance
              const original=heroes.find(entry=>entry.id===h.id)
              edit({...s,customHeroes:JSON.stringify(original)===JSON.stringify(next)?others:[...others,next]})
            }}>
            <option value="">Auto</option>{appearances.map(a=><option key={a} value={a}>{a}</option>)}
          </select></label>
        })}</div>
      </div>}
      {tab==='Shop'&&<div className="rd-stack"><p>Ask the AI for new gear or use shop.json for custom recipes and overrides.</p>
        <div className="rd-list">{shop.map(i=><div key={i.id}><b style={{color:i.color}}>{i.name} · {i.cost} gold</b>
          <small>{i.id} · {i.description}</small>{i.recipe.length>0&&<small>Requires {i.recipe.join(' + ')}</small>}</div>)}</div></div>}
      {tab==='Files'&&<Modules spec={s} edit={edit}/>}
      {tab==='Balance'&&<Balance spec={s} rounds={rounds} discuss={JSON.stringify(spec)===JSON.stringify(s)?discuss:undefined}/>}
    </div>
    {error&&<p role="alert">{error}</p>}
    <footer><button disabled={stack.length<2} onClick={()=>{set(stack.slice(0,-1));report('')}}><Undo2 size={16}/>Undo</button>
      <button className="rd-preview" data-testid="director-preview" disabled={JSON.stringify(spec)===JSON.stringify(s)} onClick={()=>preview(s)}>Preview changes</button></footer>
  </dialog>,document.body)
}
