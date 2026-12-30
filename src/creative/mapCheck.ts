import {flyAction} from '../bases/action/pilot'
import {flyAim} from '../bases/aim/pilot'
import {flyBuild} from '../bases/build/pilot'
import {flyPlatform} from '../bases/platform/pilot'
import {flyRace} from '../bases/race/pilot'
import {flyStory} from '../bases/story/pilot'
import type {CreativeProject} from './types'

// The test player tries a map that was changed by hand. It runs in a Worker of
// its own, because a whole game takes it a few seconds.
export type MapVerdict={won:true;seconds:number}|{won:false;
  /** The map on which it gave up, where that is known. */
  on?:number
  /** The game could not be finished before the change either. */
  before?:true}
type Flight={status:string;tick:number;level?:number;here?:number}
const pilots:Record<string,(project:CreativeProject,how:{skill:number})=>Flight>={action:flyAction,aim:flyAim,build:flyBuild,platform:flyPlatform,race:flyRace,story:flyStory}
export function tryMaps(project:CreativeProject,base:string,first?:CreativeProject):MapVerdict{
  const got=play(project,base)
  return got.won||!first||play(first,base).won?got:{...got,before:true}
}
function play(project:CreativeProject,base:string):MapVerdict{
  let on:number|undefined
  for(const skill of [2,1]){
    const got=pilots[base](project,{skill})
    if(got.status==='won')return {won:true,seconds:Math.round(got.tick/30)}
    const at=got.here??got.level
    if(at!==undefined)on=Math.max(on??0,at)
  }
  return {won:false,on}
}
