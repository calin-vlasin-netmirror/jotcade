import { useState } from 'react'
import { stageLayout, type StageSpec } from './stages'
import './map-editor.css'

type Props={stage:StageSpec;save:(stage:StageSpec)=>void}

export function platformBounds(stage:StageSpec,i:number) {
  const {platforms,mapHeight=480,mapWidth=800,width}=stage
  const dir=Math.sign(platforms[1][0]-platforms[0][0])
  let left=Math.ceil(width/2), right=mapWidth-left, top=92, bottom=mapHeight-30
  for(const j of [i-1,i+1]){
    if(!platforms[j])continue
    const [x,y]=platforms[j]
    const before=(j-i)*dir<0
    left=Math.max(left,x+(before?126:-168))
    right=Math.min(right,x+(before?168:-126))
    top=Math.max(top,y-90)
    bottom=Math.min(bottom,y+90)
  }
  return {left,right,top,bottom}
}

export function MapEditor({stage,save}:Props){
  const [selection,select]=useState(0)
  const {mapWidth=800,mapHeight=480,platforms,spikes}=stage
  const index=Math.min(selection,platforms.length-1)
  const {ledges,arena}=stageLayout(stage)
  const {left,right,top,bottom}=platformBounds(stage,index)
  const [x,y]=platforms[index]
  const hazard=spikes.includes(index)
  const move=(x:number,y:number)=>save({...stage,platforms:platforms.map((p,i)=>i===index?[x,y]:p)})
  function locate(clientX:number,clientY:number,svg:SVGSVGElement) {
    const matrix=svg.getScreenCTM()
    if(!matrix)return
    const point=new DOMPoint(clientX,clientY).matrixTransform(matrix.inverse())
    let nearest=0
    for(let i=1;i<platforms.length;i++)
      if(Math.abs(point.x-platforms[i][0])<Math.abs(point.x-platforms[nearest][0]))nearest=i
    select(nearest)
  }
  return <details className="map-editor">
    <summary>Edit platform layout</summary>
    <p>Select a platform on the side view, then adjust its position. The ranges keep adjacent jumps within reach.</p>
    <svg viewBox={[-20,0,mapWidth+40,mapHeight+50].join(' ')} role="img" aria-label="Platform elevation profile"
      onPointerDown={e=>locate(e.clientX,e.clientY,e.currentTarget)}>
      <polyline points={ledges.map(({x,y})=>x+','+y).join(' ')} fill="none" stroke="#8689ab" strokeWidth="9" strokeDasharray="18 18"/>
      {ledges.map((p,i)=><g key={i}>
        {i===index && <rect x={p.x-70} y={20} width={140} height={mapHeight} fill="#ccff4620"/>}
        <rect x={p.x-p.width/2} width={p.width} y={p.y} height="35" rx="10" fill={i===index?'#caff46':p.checkpoint?'#55e5ef':p.foe?'#ff788e':'#c6c9e5'}/>
        {spikes.includes(i)&&i+1<arena && <path d="M-28 0 L0 -62 L28 0Z" transform={'translate('+((p.x+ledges[i+1].x)/2)+' '+Math.max(p.y,ledges[i+1].y)+')'} fill="#ff657a"/>}
      </g>)}
    </svg>
    <label>Platform
      <select aria-label="Platform to edit" value={index} onChange={e=>select(Number(e.target.value))}>
        {ledges.map((p,i)=><option key={i} value={i}>{i+1}{p.checkpoint?' · Flag':i>=arena?' · Arena':i===0?' · Start':p.foe?' · Patrol':''}</option>)}
      </select>
    </label>
    <label>Horizontal · {x}
      <input aria-label="Platform X" type="range" min={left} max={right} value={x} disabled={left>=right} onChange={e=>move(Number(e.target.value),y)}/>
    </label>
    <label>Elevation · {mapHeight-ledges[index].y}
      <input aria-label="Platform elevation" type="range" min={mapHeight-bottom} max={mapHeight-top} value={mapHeight-y}
        disabled={index>arena || top>=bottom} onChange={e=>move(x,mapHeight-Number(e.target.value))}/>
    </label>
    {index>arena && <p>The boss arena follows platform {arena+1}.</p>}
    {index+1<arena && <label className="gap-hazard">
      <input type="checkbox" checked={hazard} disabled={!hazard&&spikes.length>=9}
        onChange={()=>save({...stage,spikes:hazard?spikes.filter(i=>i!==index):[...spikes,index].sort((a,b)=>a-b)})}/>
      Spikes after platform {index+1}
    </label>}
  </details>
}
