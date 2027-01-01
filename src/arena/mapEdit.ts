import {crossings} from './bridges'
import {ruleLimits,type ArenaSpec,type Point,type Road,type Terrain} from './types'
import {arenaBases,arenaMap,laneDistanceSq,laneNames,point,sortRoads,sq,towerPosition,towersPerLane} from './world'

export type MapObject=Point & {id:string;kind:Terrain['kind']|'tower'|'core'|'waypoint';label:string}
export type MapChange=
  |({op:'move';id:string}&Point)
  |({op:'add';kind:Terrain['kind']}&Point)
  |{op:'remove';id:string}

const terrainId=(t:Terrain)=>t.kind+'-'+t.x+'-'+t.y
const inside=(p:Point,pad:number)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=pad&&p.x<=1000-pad&&p.y>=pad&&p.y<=1000-pad
const teams=[0,1] as const

// Ground geometry, simulation, inspector and multiplayer all use the same
// authored coordinates. No sampled game state or presentation meshes are saved.
export function mapObjects(spec:ArenaSpec):MapObject[]{
  const homes=arenaBases(spec),names=laneNames(spec)
  const {paths,terrain}=arenaMap(spec)
  const result:MapObject[]=[]
  for(const team of teams){
    const side=team?'Red':'Blue'
    result.push({...homes[team],kind:'core',label:side+' core',id:'core-'+team})
    for(const [lane,path] of paths.entries())for(let step=0;step<towersPerLane(spec);step++){
      result.push({...towerPosition(spec,path,team,lane,step),kind:'tower',
        label:side+' '+names[lane].toLowerCase()+(step?' inner':'')+' tower'+(step>1?' '+step:''),
        id:'tower-'+team+'-'+lane+(step?'-'+step:'')})
    }
  }
  for(const [lane,path] of paths.entries())for(let i=1;i<path.length-1;i++){
    result.push({...path[i],kind:'waypoint',label:names[lane]+' bend '+i,id:'waypoint-'+lane+'-'+i})
  }
  const count={tree:0,rock:0,camp:0,shop:0}
  for(const t of terrain)result.push({...t,id:terrainId(t),label:t.kind[0].toUpperCase()+t.kind.slice(1)+' '+(++count[t.kind])})
  return result
}

/** Forget routes and positions that a changed number of lanes or towers no longer has. */
export function fitMap(spec:ArenaSpec):ArenaSpec{
  const next={...spec}
  if(next.roads&&next.roads.length!==next.lanes)delete next.roads
  if(next.mapEdits){
    const {mapEdits,...plain}=next,ids=new Set(mapObjects(plain).map(o=>o.id))
    const kept=Object.entries(mapEdits).filter(([id])=>ids.has(id))
    if(kept.length)next.mapEdits=Object.fromEntries(kept)
    else delete next.mapEdits
  }
  return next
}
/** Give up positions made by hand that no longer fit the lanes: first those of the towers, then the bends. */
export function settleMap(spec:ArenaSpec):ArenaSpec{
  let next=fitMap(spec)
  for(const kind of ['tower-','waypoint-']){
    // Scenery in the way is another matter. It can move on its own.
    if(!next.mapEdits||!mapIssue(next)||!mapIssue({...next,terrain:[]}))break
    next=fitMap({...next,mapEdits:Object.fromEntries(Object.entries(next.mapEdits).filter(([id])=>!id.startsWith(kind)))})
  }
  return next
}
/** Choose how many towers stand on each lane. The inner ones spread out evenly again. */
export function withTowers(spec:ArenaSpec,each:number):ArenaSpec{
  const {towersPerLane:_,...rules}=spec.rules??{},{rules:__,...plain}=spec
  const next:ArenaSpec=each===ruleLimits.towersPerLane[0]?plain:{...plain,rules:{...rules,towersPerLane:each}}
  if(!next.rules&&Object.keys(rules).length)next.rules=rules
  if(next.mapEdits)next.mapEdits=Object.fromEntries(Object.entries(next.mapEdits).filter(([id])=>!/^tower-\d-\d-\d$/.test(id)))
  return settleMap(next)
}
/** Take one tower off the map, with its counterparts on every lane of both sides.
 * The match stays fair, and the other towers stay where they are. */
export function withoutTower(spec:ArenaSpec,id:string):ArenaSpec{
  const each=towersPerLane(spec),step=Number(/^tower-\d-\d-(\d)$/.exec(id)?.[1]??0)
  if(each===1)throw new Error('Each lane needs at least one tower.')
  const {paths}=arenaMap(spec),next=withTowers(spec,each-1),mapEdits={...next.mapEdits}
  for(const team of teams)for(const [lane,path] of paths.entries())for(let i=0;i<each-1;i++){
    const at=towerPosition(spec,path,team,lane,i<step?i:i+1)
    mapEdits['tower-'+team+'-'+lane+(i?'-'+i:'')]={x:Math.round(at.x),y:Math.round(at.y)}
  }
  return {...next,mapEdits}
}
/** Choose the route of every lane, or none to follow the landscape. Bends and towers
 * that were moved by hand belong to the old route. The cores stay where they are. */
export function withRoads(spec:ArenaSpec,roads?:Road[]):ArenaSpec{
  const next={...spec}
  if(roads){next.roads=sortRoads(roads);next.lanes=roads.length as ArenaSpec['lanes']}
  else delete next.roads
  if(next.mapEdits){
    const cores=Object.entries(next.mapEdits).filter(([id])=>id.startsWith('core-'))
    if(cores.length)next.mapEdits=Object.fromEntries(cores)
    else delete next.mapEdits
  }
  return next
}

// Called by validArena on untrusted game saves after validating all other map fields.
export function mapIssue(spec:ArenaSpec):string|undefined{
  const edits=spec.mapEdits===undefined?{}:spec.mapEdits
  if(!edits||typeof edits!=='object'||Array.isArray(edits)||Object.keys(edits).length>32)return 'Invalid map positions.'
  const allowed=new Set(['core-0','core-1'])
  for(const [key,p] of Object.entries(edits)){
    if(!p||typeof p!=='object'||Array.isArray(p)||Object.keys(p).length!==2||!Object.hasOwn(p,'x')||!Object.hasOwn(p,'y')
      ||!Number.isInteger(p.x)||!Number.isInteger(p.y)||!inside(p,24))return 'Keep objects at least 24 units from the edge.'
    if(!/^(core-[01]|tower-[01]-[0-2](-[12])?|waypoint-[0-2]-[1-4])$/.test(key))return 'Unknown map position.'
  }
  const homes=arenaBases(spec),{paths,terrain}=arenaMap(spec)
  const towers:Point[]=[]
  for(const side of teams){
    const c=homes[side]
    if(!inside(c,70)||(c.y-c.x)*(side?-1:1)<250)return 'Keep each core on its side, away from the river and outer edge.'
  }
  const spans=crossings(paths)
  for(const [lane,path] of paths.entries()){
    for(let i=1;i<path.length;i++){
      const prev=path[i-1],p=path[i]
      if(i<path.length-1)allowed.add('waypoint-'+lane+'-'+i)
      if(sq(prev,p)<(i===1||i===path.length-1?120:42)**2)return 'Leave room between lane bends and space for waves at each core.'
      if(prev.x>=prev.y&&p.x<=p.y)return 'Each lane must cross the river only once.'
    }
    if(lane&&spans[lane]-spans[lane-1]<55)return 'Keep neighboring bridge crossings separate.'
    for(const team of teams)for(let step=0;step<towersPerLane(spec);step++){
      allowed.add('tower-'+team+'-'+lane+(step?'-'+step:''))
      const pos=towerPosition(spec,path,team,lane,step)
      if((pos.y-pos.x)*(team?-1:1)<35||!path.slice(1).some((p,i)=>laneDistanceSq(pos,path[i],p)<=92**2))
        return 'Move the tower closer to its lane on its own side of the river.'
      if(homes.some(p=>sq(pos,p)<90**2)||towers.some(p=>sq(pos,p)<(step?42:62)**2))return 'Leave more space between towers and cores.'
      if(terrain.some(p=>sq(pos,p)<30**2))return 'Move the terrain feature away from the tower.'
      towers.push(pos)
    }
  }
  if(Object.keys(edits).some(k=>!allowed.has(k)))return 'That lane or bend is missing. Reset map positions before changing the layout.'
  if(!spec.terrain.every(t=>terrain.includes(t)))return 'This would block a placed feature. Move the tree, rock, camp or shop first.'
}

/** Apply one immutable map edit. Throw before modifying the draft on any conflict. */
export function editMap(spec:ArenaSpec,change:MapChange):ArenaSpec{
  const next={...spec}
  if(change.op!=='remove'&&!inside(change,24))throw new Error('Keep objects at least 24 units from the edge.')
  const at=change.op==='remove'?undefined:{x:Math.round(change.x),y:Math.round(change.y)}
  const {terrain}=arenaMap(spec)
  const found=change.op==='add'?undefined:terrain.find(t=>terrainId(t)===change.id)
  if(change.op!=='add'&&!found){
    if(!mapObjects(spec).some(t=>t.id===change.id))throw new Error('Select an available map object.')
    if(!at)throw new Error('Cores, towers and lane bends can only be moved here. Choose the number of towers in the Arena editor, under Map.')
    next.mapEdits={...spec.mapEdits,[change.id]:at}
  }else{
    if(found){
      if(spec.visualEdits?.[change.op==='add'?'':change.id]){
        const style={...spec.visualEdits},prior=terrainId(found)
        if(at)style[terrainId({...found,...at})]=style[prior]
        if(!at||terrainId({...found,...at})!==prior)delete style[prior]
        if(Object.keys(style).length)next.visualEdits=style
        else delete next.visualEdits
      }
      next.terrain=spec.terrain.filter(t=>t!==found)
      // A custom object can also occupy a default slot. Hide the underlying
      // object on removal so it does not immediately respawn under the cursor.
      if(arenaMap(next).terrain.some(t=>sq(t,found)===0)){
        if((spec.removed?.length??0)>=64)throw new Error('Up to 64 default features can be removed.')
        next.removed=[...spec.removed??[],point(found)]
      }
    }
    if(at){
      if(next.terrain.length>=64)throw new Error('Remove a placed feature before adding another.')
      const kind=change.op==='add'?change.kind:found!.kind
      if(!['rock','camp','shop','tree'].includes(kind))throw new Error('Unknown map feature.')
      if(terrain.some(t=>t!==found&&sq(t,at)<(t.kind==='camp'||kind==='camp'?65:49)**2))
        throw new Error('Leave more space between features.')
      const placed={...at,kind}
      next.terrain=[...next.terrain,placed]
      if(!arenaMap(next).terrain.includes(placed))throw new Error('Leave space around lanes, cores and other features.')
    }
  }
  const issue=(next.mapEdits||next.roads||towersPerLane(next)>1)&&mapIssue(next)
  if(issue)throw new Error(issue)
  return next
}
