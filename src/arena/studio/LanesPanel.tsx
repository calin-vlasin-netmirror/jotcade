import {Pencil,Plus,Trash2} from 'lucide-react'
import {roadNames,type ArenaSpec,type Point,type Road} from '../types'
import {withRoads} from '../mapEdit'
import {laneNames} from '../world'

const routeNames:Record<typeof roadNames[number],string>={
  top:'Along the top edge',upper:'Inside the top edge',diagonal:'Straight diagonal',winding:'Winding through the middle',
  lower:'Inside the bottom edge',bottom:'Along the bottom edge',
}
// Both use the same crossing in the middle of the river.
const together=(roads:Road[])=>!(roads.includes('diagonal')&&roads.includes('winding'))
const usual:Record<ArenaSpec['lanes'],Road[]>={1:['diagonal'],2:['top','bottom'],3:['top','diagonal','bottom']}
export const roadsOf=(spec:ArenaSpec):Road[]=>spec.roads??usual[spec.lanes]

export type Drawing={lane:number;points:Point[]}
export function LanesPanel({spec,edit,drawing,draw}:{spec:ArenaSpec;edit:(s:ArenaSpec)=>void;drawing?:Drawing;draw:(d?:Drawing)=>void}){
  const roads=roadsOf(spec),names=laneNames(spec)
  const set=(next:Road[])=>{draw();edit(withRoads(spec,next))}
  const swap=(lane:number,road:Road)=>roads.map((old,i)=>i===lane?road:old)
  const free=(others:Road[])=>roadNames.filter(road=>!others.includes(road)&&together([...others,road]))
  const spare=free(roads)
  return <div className="rd-stack" data-testid="lanes">
    <h3>Lanes</h3>
    <p>Choose the route of each lane, or draw your own. Both sides always walk the same distance.</p>
    {roads.map((road,lane)=><div className="rd-lane" key={lane}>
      <label>{names[lane]+' lane'}<select aria-label={names[lane]+' lane'} value={typeof road==='string'?road:'own'} onChange={e=>set(swap(lane,e.target.value as Road))}>
        {typeof road!=='string'&&<option value="own">Drawn by hand</option>}
        {roadNames.map(name=><option key={name} value={name} disabled={name!==road&&!free(roads.filter((_,i)=>i!==lane)).includes(name)}>{routeNames[name]}</option>)}
      </select></label>
      <button aria-label={'Draw the '+names[lane].toLowerCase()+' lane'} title="Draw a route" aria-pressed={drawing?.lane===lane}
        onClick={()=>draw(drawing?.lane===lane?undefined:{lane,points:[]})}><Pencil size={16}/></button>
      <button aria-label={'Remove the '+names[lane].toLowerCase()+' lane'} title="Remove" disabled={roads.length===1}
        onClick={()=>set(roads.filter((_,i)=>i!==lane))}><Trash2 size={16}/></button>
    </div>)}
    {drawing&&<div className="rd-draw" role="status">
      <p>{drawing.points.length?drawing.points.length+' of 4 bends. Tap the next bend, or use this route.':'Tap up to four bends on the map, from the blue core to the red core.'}</p>
      <div className="rd-tools">
        <button className="rd-preview" disabled={!drawing.points.length} onClick={()=>set(swap(drawing.lane,drawing.points))}>Use this route</button>
        <button disabled={!drawing.points.length} onClick={()=>draw({...drawing,points:drawing.points.slice(0,-1)})}>Remove the last bend</button>
        <button onClick={()=>draw()}>Cancel</button>
      </div>
    </div>}
    <div className="rd-tools">
      <button disabled={roads.length===3||!spare.length} onClick={()=>set([...roads,spare[0]])}><Plus size={16}/>Add a lane</button>
      {spec.roads&&<button onClick={()=>{draw();edit(withRoads(spec))}}>Follow the landscape</button>}
    </div>
  </div>
}
