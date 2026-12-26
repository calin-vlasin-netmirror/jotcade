import {editMap,mapObjects,type MapChange,type MapObject} from '../arena/mapEdit'
import type {ArenaSpec,Terrain} from '../arena/types'

// Scene props are purely visual. Keep match changes separate all the way to
// the game spec. Applying a patch never writes back AI-provided game rules.
export type Layout=Pick<ArenaSpec,'terrain'|'removed'|'mapEdits'>
export function mapLayout({terrain,removed,mapEdits}:ArenaSpec):Layout{
  return {terrain,...(removed?{removed}:{}),...(mapEdits?{mapEdits}:{})}
}
export function applyLayout(spec:ArenaSpec,changes:MapChange[]){
  let arena=spec,focus=''
  for(const change of changes){
    const previous=change.op==='add'?null:mapObjects(arena).find(o=>o.id===change.id)
    if(change.op==='move'&&previous&&previous.x===change.x&&previous.y===change.y)continue
    arena=editMap(arena,change)
    if(change.op==='remove')focus=''
    else {
      const kind=change.op==='add'?change.kind:previous?.kind
      focus=mapObjects(arena).find(o=>o.kind===kind&&o.x===Math.round(change.x)&&o.y===Math.round(change.y))?.id??''
    }
  }
  if(JSON.stringify(mapLayout(spec))===JSON.stringify(mapLayout(arena)))throw Error('The map is unchanged. Try another position.')
  return {arena,focus}
}

export function readMoves(response:unknown,objects:MapObject[]):MapChange[]{
  const items=(response as {changes?:unknown})?.changes
  if(!Array.isArray(items)||!items.length||items.length>6)throw Error('Describe one to six map edits.')
  const used=new Set<string>()
  return items.map(item=>{
    const {op,id,kind,x,y}=item??{}
    if(op!=='add'){
      if(typeof id!=='string'||used.has(id)||!objects.some(o=>o.id===id))throw Error('Select an existing map object.')
      used.add(id)
      if(op==='remove')return {op,id}
    }
    if(!Number.isInteger(x)||!Number.isInteger(y)||x<24||y<24||x>976||y>976)throw Error('Keep map positions between 24 and 976.')
    if(op==='move')return {op,id,x,y}
    if(op==='add'&&['tree','rock','camp','shop'].includes(kind))return {op,kind,x,y}
    throw Error('Unknown map edit.')
  })
}

export function placeNear(spec:ArenaSpec,kind:Terrain['kind'],near?:MapObject):MapChange{
  // Pick a valid empty position before showing the user a new handle.
  const x=near?.x??500,y=near?.y??500
  for(let r=0;r<=700;r+=70)for(let i=0;i<(r?12:1);i++){
    const move={op:'add' as const,kind,x:Math.round(x+r*Math.cos(i*Math.PI/6)),y:Math.round(y+r*Math.sin(i*Math.PI/6))}
    try{editMap(spec,move);return move}catch{/* Try the next empty place. */}
  }
  throw Error('Free up space before adding another feature.')
}
