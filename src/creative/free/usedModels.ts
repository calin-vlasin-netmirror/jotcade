import type {CreativeProject} from '../types'
import {assetKind} from './api'
import {isLibraryKind} from '../../models3d/names'
import {swapsOf} from './modelSwaps'

/** The library models that a 3D program names in its model calls, read from the text without running it. */
export function usedModels(project?:Pick<CreativeProject,'format'|'scripts'>){
  if(project?.format!=='3d')return []
  const code=project.scripts.map(s=>s.source).join('\n').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g,' '),found=new Set<string>()
  const add=(text:string)=>{for(const [,name] of text.matchAll(/['"]([a-zA-Z]+)['"]/g)){const kind=assetKind(name);if(isLibraryKind(kind))found.add(kind)}}
  let dynamic=false
  for(const [,first] of code.matchAll(/\bmodel\s*\(\s*([^,;]+)/g)){
    add(first)
    if(!/['"]/.test(first))dynamic=true
  }
  // A name kept in a variable can come from anywhere in the program.
  if(dynamic)add(code)
  // Models chosen by hand take the place of the ones in the scripts.
  const swaps=swapsOf(project.scripts.find(s=>s.id==='draw')?.source??'')
  return [...new Set([...[...found].filter(kind=>!swaps.has(kind)),...swaps.values()])]
}
