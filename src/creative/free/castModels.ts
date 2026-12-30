import type {CreativeProject} from '../types'
import {assetKind,modelKinds} from './api'
import {createFree} from './game'
import {paletteHeader,paletteLimit,paletteOf} from './palette'
import {projectBytes,sourceBudget,sourceSize} from './modules'
import {plainDraw,swapLimit,swapText,swapsOf,type Swaps} from './modelSwaps'
import {usedModels} from './usedModels'

const drawOf=(project:CreativeProject)=>project.scripts.find(file=>file.id==='draw')
const without=(project:CreativeProject)=>({...project,scripts:project.scripts.map(file=>file.id==='draw'?{...file,source:plainDraw(file.source)}:file)})
export const modelSwaps=(project:CreativeProject)=>swapsOf(drawOf(project)?.source??'')
/** The models that a 3D game draws, under the names of its scripts. What the opening shows comes first. */
export function modelsIn(project:CreativeProject):string[]{
  if(project.format!=='3d')return []
  const plain=without(project),found=new Set<string>(),add=(name:string)=>{const kind=assetKind(name);if(modelKinds.includes(kind))found.add(kind)}
  try{for(const {op,args} of createFree(plain).frame().commands)if(op==='model')add(String(args[0]))}catch{/* The names in the scripts are enough. */}
  for(const {source} of plain.scripts){
    const code=source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g,' ')
    for(const [,first] of code.matchAll(/\bmodel\s*\(\s*([^,;]+)/g))for(const [,name] of first.matchAll(/['"]([a-zA-Z]+)['"]/g))add(name)
    for(const [,name] of code.matchAll(/\bk\s*:\s*['"]([a-z]+)['"]/g))add(name)
  }
  for(const kind of usedModels(plain))found.add(kind)
  return [...found]
}
/** Draws other models in place of some of a game. Colours chosen by hand follow the model. */
export function changeModels(project:CreativeProject,swaps:Swaps):CreativeProject{
  const draw=drawOf(project)
  if(!draw||project.format!=='3d')return project
  const before=swapsOf(draw.source),wanted=new Map([...swaps].filter(([from,to])=>from!==to))
  if(before.size===wanted.size&&[...wanted].every(([from,to])=>before.get(from)===to))return project
  if(wanted.size>swapLimit)throw Error('Put a few models back before you change more.')
  let source=plainDraw(draw.source)
  const palette=paletteOf(source)
  if(palette){
    const rows=new Map(palette)
    for(const name of new Set([...before.keys(),...wanted.keys()])){
      const old='model:'+(before.get(name)??name)+':',next='model:'+(wanted.get(name)??name)+':'
      if(old!==next)for(const [key,[,color]] of palette)if(key.startsWith(old)&&rows.size<paletteLimit){
        const moved=next+key.slice(old.length)
        rows.set(moved,[moved,color])
      }
    }
    const header=paletteHeader+JSON.stringify([...rows.values()])+'\n'
    if(paletteOf(header))source=header+source.slice(source.indexOf('\n')+1)
  }
  const text=swapText(wanted)
  if(text){
    // Before the light, which has to stay the last line.
    const light=/\n\/\/ @jotcade-light-v1 [^\n]*\s*$/.exec(source),at=light?light.index:source.length
    source=source.slice(0,at)+'\n'+text+source.slice(at)
  }
  const scripts=project.scripts.map(file=>file===draw?{...file,source}:file),result={...project,scripts}
  if(source.length>8000||sourceSize(scripts)>sourceBudget||new TextEncoder().encode(JSON.stringify({...result,studio:undefined})).length>projectBytes)
    throw Error('There is no more room in the draw file. Reset some edits.')
  return result
}
/** An AI edit writes new files. What the creator chose by hand stays, for models that are still there. */
export function keepModels(next:CreativeProject,prior?:CreativeProject):CreativeProject{
  if(!prior||next.format!=='3d'||prior.format!=='3d')return next
  const chosen=modelSwaps(prior),there=modelSwaps(next)
  if([...chosen.keys()].every(from=>there.has(from)))return next
  const names=new Set(modelsIn(next)),kept=new Map([...[...chosen].filter(([from])=>names.has(from)),...there])
  try{return changeModels(next,kept)}catch{return next}
}
