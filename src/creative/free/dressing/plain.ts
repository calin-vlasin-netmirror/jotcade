import type {CreativeProject} from '../../types'
import {beforeLight} from '../modelSwaps'
import {projectBytes,sourceBudget,sourceSize} from '../modules'

// The engine fills the place around a game by itself. A creator who wants it
// empty leaves one inert comment in the draw file, so the rules never change.
const mark='// @jotcade-scenery-v1 plain',line=/(?:^|\n)\/\/ @jotcade-scenery-v1 plain(?=\n|$)/
export const isPlain=(project?:Pick<CreativeProject,'scripts'>)=>!!project?.scripts.some(file=>file.id==='draw'&&line.test(file.source))
export function setPlain(project:CreativeProject,plain:boolean):CreativeProject{
  const draw=project.scripts.find(file=>file.id==='draw')
  if(!draw||isPlain(project)===plain)return project
  const source=plain?beforeLight(draw.source,mark):draw.source.replace(line,'')
  const scripts=project.scripts.map(file=>file===draw?{...file,source}:file),result={...project,scripts}
  if(source.length>8000||sourceSize(scripts)>sourceBudget||new TextEncoder().encode(JSON.stringify({...result,studio:undefined})).length>projectBytes)
    throw Error('There is no more room in the draw file. Reset some edits.')
  return result
}
/** An AI edit writes new files. The choice of the creator stays. */
export function keepPlain(next:CreativeProject,prior?:CreativeProject):CreativeProject{
  if(!isPlain(prior)||next.format!=='3d')return next
  try{return setPlain(next,true)}catch{return next}
}
