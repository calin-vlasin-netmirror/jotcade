import {useState} from 'react'
import type {ArenaSpec,Terrain} from '../types'
import {arenaMap,arenaBases,sq,towersPerLane} from '../world'
import {editMap,mapObjects,withoutTower,withTowers} from '../mapEdit'
import {palette} from '../ArenaCover'
import {Castle} from 'lucide-react'
import {LanesPanel,type Drawing} from './LanesPanel'
export function MapPanel({spec,edit}:{spec:ArenaSpec;edit:(s:ArenaSpec)=>void}){
  const [tool,select]=useState<Terrain['kind']|'erase'|'move'>('tree')
  const [selected,pick]=useState('')
  const [message,note]=useState('')
  const [drawing,draw]=useState<Drawing>()
  const {paths,terrain}=arenaMap(spec)
  const objects=mapObjects(spec)
  const focus=objects.find(o=>o.id===selected)
  const [night,land,tree,peak,road]=palette[spec.theme]
  function place(x:number,y:number){
    note('')
    if(drawing){
      const p={x:Math.max(24,Math.min(976,x)),y:Math.max(24,Math.min(976,y))}
      if(drawing.points.length<4)draw({...drawing,points:[...drawing.points,p]})
      return
    }
    try{
      if(tool==='move'&&focus){
        edit(editMap(spec,{op:'move',id:focus.id,x,y}))
        pick('')
      }else if(tool==='erase'||tool==='move'){
        const nearby=objects.filter(o=>sq(o,{x,y})<32**2).sort((a,b)=>sq(a,{x,y})-sq(b,{x,y}))[0]
        if(tool==='move')return pick(nearby?.id??'')
        if(!nearby)return note('Tap a tree, rock, camp, shop or tower to remove it.')
        if(nearby.kind==='tower'){
          edit(withoutTower(spec,nearby.id))
          note('One tower fewer on every lane, for both sides.')
        }else edit(editMap(spec,{op:'remove',id:nearby.id}))
      }else edit(editMap(spec,{op:'add',kind:tool,x,y}))
    }catch(e){note(e instanceof Error?e.message:'Try a different position.')}
  }
  return <div className="rd-map">
    <svg data-testid="arena-map" viewBox="0 0 1000 1000" role="img" aria-label="Top-down arena map" onClick={e=>{
      const box=e.currentTarget.getBoundingClientRect()
      place(Math.round((e.clientX-box.left)/box.width*1000),Math.round((e.clientY-box.top)/box.height*1000))
    }}>
      <rect width="1000" height="1000" fill={land}/>
      <path d="M0 0 L1000 1000" stroke="#78C7FA" strokeWidth="48" opacity=".4" fill="none"/>
      {paths.map((points,i)=><g key={i}>{[64,46,4].map(w=><polyline key={w} stroke={w===64?night:w===46?road:peak} points={points.map(p=>p.x+','+p.y).join(' ')}
        strokeWidth={w} strokeLinejoin="round" strokeDasharray={w===4?'10 16':undefined} fill="none"/>)}</g>)}
      {terrain.map((t,i)=><g key={i} transform={'translate('+t.x+' '+t.y+')'}>
        <title>{t.kind}</title>
        {t.kind==='tree'?<path d="M0 -25L21 17H-21Z" stroke={night} strokeWidth="5" fill={tree}/>:
         t.kind==='rock'?<path d="M-20 12L-9 -16L12 -19L21 10L2 19Z" fill="#a7bed6" stroke={night} strokeWidth="4"/>:
         <><circle r="24" fill={t.kind==='shop'?'#FFD360':'#FF9566'}/><text y="10" textAnchor="middle" fontWeight="bold" fontSize="30" fill={night}>{t.kind==='shop'?'$':'C'}</text></>}
        {spec.terrain.includes(t)&&<circle r="26" fill="none" stroke="white" strokeWidth="3"/>}
      </g>)}
      {arenaBases(spec).map((p,n)=><path key={n} transform={'translate('+p.x+' '+p.y+')'} d="M0 -56L47 0L0 56L-47 0Z" fill={n?'#ff617e':'#59edff'} stroke="white" strokeWidth="6"/>)}
      {objects.map(o=>o.kind==='tower'?<rect key={o.id} x={o.x-20} y={o.y-20} width={40} height={40} stroke="#fff" strokeWidth={5}
        fill={o.id.startsWith('tower-0')?'#59edff':'#ff617e'}><title>{o.label}</title></rect>:
        tool==='move'&&o.kind==='waypoint'?<circle key={o.id} cx={o.x} cy={o.y} r={14} fill={night} stroke="#fff" strokeWidth={6}><title>{o.label}</title></circle>:null)}
      {drawing&&<g data-testid="drawn-lane"><polyline points={[arenaBases(spec)[0],...drawing.points,arenaBases(spec)[1]].map(p=>p.x+','+p.y).join(' ')}
        stroke="#c5ff32" strokeWidth={12} strokeDasharray="26 14" strokeLinejoin="round" fill="none"/>
        {drawing.points.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={17} fill="#c5ff32" stroke={night} strokeWidth={5}/>)}</g>}
      {focus&&<circle cx={focus.x} cy={focus.y} r={43} fill="none" stroke="#c5ff32" strokeWidth={7}/>}
    </svg>
    <div className="rd-stack">
      <LanesPanel spec={spec} edit={edit} drawing={drawing} draw={d=>{draw(d);pick('');note('')}}/>
      <h3>Towers</h3>
      <div className="rd-tools rd-towers" role="group" aria-label="Towers on each lane">{[1,2,3].map(n=>
        <button key={n} aria-pressed={towersPerLane(spec)===n} aria-label={n+(n===1?' tower on each lane':' towers on each lane')} onClick={()=>{edit(withTowers(spec,n));pick('');note('')}}>
          {Array.from({length:n},(_,i)=><Castle key={i} size={19} aria-hidden="true"/>)}</button>)}</div>
      <p>On each lane, for each side. To choose which one goes, pick erase and tap a tower.</p>
      <h3>Terrain</h3>
      <p>{tool==='move'?'Select a feature, tower, core or lane bend. Tap its new position to move it.':'Choose a tool and tap the map. Trees and rocks block movement. Camps spawn neutral enemies. Shops sell equipment.'}</p>
      <div className="rd-tools rd-kinds">{(['move','tree','rock','camp','shop','erase'] as const).map(t=><button key={t} aria-pressed={t===tool} onClick={()=>{select(t);draw(undefined);pick('');note('')}}>{t}</button>)}</div>
      {tool==='move'&&<label>Map object<select aria-label="Map object" value={focus?.id??''} onChange={e=>{pick(e.target.value);note('')}}>
        <option value="">Select on the map</option>
        {objects.map(o=><option key={o.id} value={o.id}>{o.label} ({Math.round(o.x)}, {Math.round(o.y)})</option>)}
      </select></label>}
      <p role="status">{message||spec.terrain.length+' added · '+(spec.removed?.length??0)+' removed'}</p>
      {spec.mapEdits&&<button onClick={()=>{const {mapEdits,...rest}=spec;edit(rest);pick('');note('')}}>Reset cores, towers and lanes</button>}
      <button onClick={()=>{const {removed,...rest}=spec;edit({...rest,terrain:[]});pick('');note('')}}>Restore default terrain</button>
    </div>
  </div>
}
