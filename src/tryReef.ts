import {pearlbound} from './creative/free/pearlbound'
import capture from './try-previews/pearl.json'
import type {DrawCommand} from './creative/free/api'
import {colorReader,drawFlat} from './creative/free/drawing'
import type {CreativeProject} from './creative/types'
import {diveStamp,tides,type Dive} from './tryDive'
export {default as Panel} from './TryDivePanel'

export function diveProject(settings:Dive){
  if(diveStamp(settings)==='pearl')return pearlbound
  // diveStamp validates the three allow-listed presets. Keep the parser,
  // simulation and editor out of this preview until Play, Save or Download.
  const [init,...rest]=pearlbound.scripts
  const defaults='s.currentSpeed=1.25;s.boostRechargeTicks=72;\ns.pearlPoints=50;'
  if(!init.source.includes(defaults))throw Error('Unknown preset bindings')
  const values='s.currentSpeed='+tides[settings.tide]+';s.boostRechargeTicks='+settings.boost+';\ns.pearlPoints='+settings.points+';'
  return {...pearlbound,scripts:[{id:init.id,source:init.source.replace(defaults,values)},...rest]}
}

let key=0
for(const c of JSON.stringify(pearlbound.scripts).split(''))key=(Math.imul(key,31)+c.charCodeAt(0))>>>0
export const firstFrame=capture.revision===key?capture.commands as DrawCommand[]:undefined
export async function reefPreview(canvas:HTMLCanvasElement,project:CreativeProject,signal:AbortSignal){
  delete canvas.dataset.renderer
  await document.fonts.ready
  if(signal.aborted)return
  const context=canvas.getContext('2d')
  if(!context)throw Error('Canvas unavailable')
  const commands=firstFrame??(await import('./creative/free/game')).createFree(project).frame().commands
  if(signal.aborted)return
  drawFlat(context,commands,colorReader(),false,undefined,0,canvas.clientWidth)
  canvas.dataset.renderer='reef'
}
