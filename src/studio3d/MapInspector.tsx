import {useState} from 'react'
import {Castle,MapPin,Mountain,Route,Shield,Store,Tent,TreePine,Trash2} from 'lucide-react'
import type {MapObject} from '../arena/mapEdit'
import type {Terrain} from '../arena/types'

const glyphs={tower:Castle,core:Shield,tree:TreePine,rock:Mountain,camp:Tent,shop:Store,waypoint:Route}
const hints={
  tower:'This tower defends its lane. Keep it on its team’s side of the river.',
  core:'Moving the core also moves the team’s spawn, home shop and lane entrances.',
  tree:'Trees interrupt movement and sight. Heroes can cut them down.',
  rock:'Rocks block movement. Keep the surrounding path clear.',
  camp:'The neutral creature spawns here and returns after a fight.',
  shop:'Heroes in range can buy items here.',
  waypoint:'Drag this bend to reroute the lane. Waves follow the new path.',
}
export const features=['tree','rock','camp','shop'] as const
export function MapIcon({kind}:{kind:MapObject['kind']}){
  const Glyph=glyphs[kind]
  return <Glyph aria-hidden="true"/>
}

export function BattlefieldList({objects,selected,select,disabled,focus}:{
  objects:MapObject[],selected:string,select:(key:string)=>void,disabled:boolean,focus:()=>void
}){
  const [filter,set]=useState('')
  return <>
    <input className="j3-find" aria-label="Find map objects" placeholder="Find towers, camps…" value={filter}
      onChange={e=>set(e.target.value)} maxLength={48}/>
    <div className="j3-tree j3-map-list">
      {objects.filter(n=>(n.label+' '+n.kind).toLowerCase().includes(filter.trim().toLowerCase())).map(o=>
        <button key={o.id} aria-pressed={o.id===selected} disabled={disabled} data-testid={'map-layer-'+o.id}
          onClick={()=>select(o.id)} onDoubleClick={focus} className={'j3-feature-'+o.kind}>
          <MapIcon kind={o.kind}/><span>{o.label}</span>
        </button>)}
    </div>
  </>
}

export default function MapInspector({item,move,remove,reset,changed,add}:{
  item?:MapObject,move:(id:string,x:number,y:number)=>void,remove:()=>void,reset:()=>void,changed:boolean,add:(kind:Terrain['kind'])=>void
}){
  const initialX=Math.round(item?.x??0),initialY=Math.round(item?.y??0)
  const [x,setX]=useState(String(initialX)),[y,setY]=useState(String(initialY))
  return <div className="j3-fields j3-map-info">
    {item?<>
      <strong><MapIcon kind={item.kind}/>{item.label}</strong>
      <p>{hints[item.kind]}</p>
      <form onSubmit={e=>{e.preventDefault();move(item.id,Number(x),Number(y))}}>
        <label>East · X<input data-testid="map-x" type="number" required min={24} max={976} step="1" value={x} onChange={e=>setX(e.target.value)}/></label>
        <label>South · Y<input data-testid="map-y" type="number" required min={24} max={976} step="1" value={y} onChange={e=>setY(e.target.value)}/></label>
        <button type="submit" className="j3-primary" disabled={initialX===Number(x)&&initialY===Number(y)}>Set position</button>
      </form>
      <p>Use map units from 24 to 976. One metre is 20 units.</p>
      {features.some(k=>k===item.kind)&&<button onClick={remove}><Trash2/>Remove from map</button>}
    </>:<>
      <strong><MapPin/>Battlefield</strong>
      <p>Select a map object and drag its marker to move it. Drag the ground to orbit the camera.</p>
      <p>Move a bend to change the path of a wave. Use Preview to try the updated map in a match.</p>
    </>}
    <div className="j3-quick">
      {features.map(k=><button key={k} onClick={()=>add(k)}><MapIcon kind={k}/>Add {k}</button>)}
    </div>
    <p>Map features affect matches. Switch to Objects for decorative models, lights and effects.</p>
    {changed&&<button onClick={reset}>Restore saved map</button>}
  </div>
}
