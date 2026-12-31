import {modelKinds,type DrawCommand} from './api'
import {isLibraryKind} from '../../models3d/names'

// Models that a creator chose by hand, as one inert comment in the draw file.
// The scripts keep their own names, so the simulation and the rules of a game
// stay as they were and any choice can be taken back.
export const swapMark='// @jotcade-models-v1 '
export const swapLimit=48
export type Swaps=Map<string,string>
const line=/(?:^|\n)\/\/ @jotcade-models-v1 ([^\n]*)/
const own=new Set(modelKinds)
export function swapsOf(source:string):Swaps{
  const out:Swaps=new Map(),text=line.exec(source)?.[1].trim()
  if(!text||text.length>1800)return out
  for(const pair of text.split(' ').slice(0,swapLimit)){
    const [from,to,rest]=pair.split(':')
    if(rest===undefined&&own.has(from)&&isLibraryKind(to)&&from!==to)out.set(from,to)
  }
  return out
}
export const swapText=(swaps:Swaps)=>swaps.size?swapMark+[...swaps].map(([from,to])=>from+':'+to).join(' '):''
/** Adds a comment line to a draw file, before the light, which has to stay the last line. */
export function beforeLight(source:string,text:string){
  const light=/\n\/\/ @jotcade-light-v1 [^\n]*\s*$/.exec(source),at=light?light.index:source.length
  return source.slice(0,at)+'\n'+text+source.slice(at)
}
/** Takes the choices out of a draw file. */
export const plainDraw=(source:string)=>source.replace(line,'')

// Older models have their middle where these say, library models stand at half their size.
export const feet:Record<string,number>={car:.195,rock:.43,chest:.42}
export function swapModel({op,args}:DrawCommand,swaps:Swaps){
  if(op!=='model')return
  const from=String(args[0]),to=swaps.get(from)
  if(!to)return
  args[0]=to
  const low=feet[from]
  if(low!==undefined&&typeof args[2]==='number'&&typeof args[4]==='number')args[2]+=args[4]*(.5-low)
}
