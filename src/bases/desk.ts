import type {CreativeProject} from '../creative/types'
import {createFree,testProgram} from '../creative/free/game'
import type {FreeFrame} from '../creative/free/api'
import type {Lens,MapDesk,WithMaps} from './place'
import {changeAction,readAction} from './action'
import {actionDesk} from './action/map'
import {changeAim,readAim} from './aim'
import {aimDesk} from './aim/map'
import {changeBuild,readBuild} from './build'
import {buildDesk} from './build/map'
import {changePlatform,readPlatform} from './platform'
import {platformDesk} from './platform/map'
import {changeRace,readRace} from './race'
import {raceDesk} from './race/map'
import {changeStory,readStory} from './story'
import {storyDesk} from './story/map'

export {canBalance} from './level'
// Finds how the maps of a game can be changed by hand, whatever base made it.
export type AnySpec=WithMaps&{title:string}
export type MapTable={base:string;desk:MapDesk<AnySpec>;spec:AnySpec;change:(project:CreativeProject,spec:AnySpec)=>CreativeProject}
type Entry={base:string;desk:unknown;read:(project?:CreativeProject)=>unknown;change:unknown}
const tables:Entry[]=[
  {base:'action',desk:actionDesk,read:readAction,change:changeAction},
  {base:'aim',desk:aimDesk,read:readAim,change:changeAim},
  {base:'build',desk:buildDesk,read:readBuild,change:changeBuild},
  {base:'platform',desk:platformDesk,read:readPlatform,change:changePlatform},
  {base:'race',desk:raceDesk,read:readRace,change:changeRace},
  {base:'story',desk:storyDesk,read:readStory,change:changeStory},
]
/** Nothing for a game without maps, and for one whose files were changed in ways that its base does not know. */
export function mapTable(project?:CreativeProject):MapTable|undefined{
  for(const {base,desk,read,change} of tables){
    const spec=read(project)
    if(spec&&(desk as MapDesk<AnySpec>).names(spec as AnySpec).length)return {base,desk,spec,change} as MapTable
  }
}
/** Whether a changed game still runs: everything in it has to be worked out and drawn in time. Says what is wrong, or nothing. */
export function heavy(project:CreativeProject,table:MapTable,spec:AnySpec,on:number,id?:string):string|undefined{
  try{
    testProgram(table.change(project,spec))
    const item=table.desk.sheet(spec,on).items.find(one=>one.id===id)
    if(item)stillMap(project,table,spec,on).frame(item.x,item.y)
  }catch{return 'That is more than this game can carry. Take something away first.'}
}
export type Still={frame:(x:number,y:number)=>{frame:FreeFrame;lens:Lens}}
/** One map standing still, as the game itself draws it, without the readouts. */
export function stillMap(project:CreativeProject,{desk,change}:MapTable,spec:AnySpec,on:number):Still{
  const made=change(project,desk.seen?.(spec)??spec)
  const game=createFree({...made,scripts:made.scripts.map(file=>file.id==='init'?{...file,source:file.source+'\n'+desk.still(spec,on)}:file.id==='draw'?{...file,source:file.source.replace(/^panel\(\);$/m,'')}:desk.shape?{...file,source:desk.shape(file.source)}:file)})
  return {frame(x,y){
    const {lens,state}=desk.look(spec,on,x,y)
    game.touch(s=>{Object.assign(s,state)})
    return {frame:game.frame(),lens}
  }}
}
