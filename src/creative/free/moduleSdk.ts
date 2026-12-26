import {parse} from 'acorn'
import {indexFiles} from '../../development/indexFiles'
import type {ScriptFile} from '../types'
import {compile,type Phase} from './language'
import {maxModules,moduleId,sourceBudget,sourceSize} from './modules'

export const packLimit=260*1024
export type ModulePack={kind:'jotcade.modules';version:1;files:ScriptFile[]}
type Hook={phase:Phase;name:string}
const signature='// @jotcade-patch'

function inspect(file:ScriptFile){
  const comments:string[]=[]
  const {body}=parse(file.source,{ecmaVersion:2022,onComment(block,value){
    if(!block&&value.trim().startsWith('@jotcade-hook'))comments.push(value.trim())
  }})
  const symbols=body.map(fn=>{
    if(fn.type!=='FunctionDeclaration'||!fn.id)throw Error(file.id+'.js must contain named functions only.')
    const args=fn.params.map(param=>{
      if(param.type!=='Identifier')throw Error('Use simple parameters in '+file.id+'.js.')
      return param.name
    })
    return {name:fn.id.name,args,start:fn.start,end:fn.end}
  })
  if(!symbols.length)throw Error(file.id+'.js needs a named function.')
  if(comments.length>12)throw Error('Use at most 12 hooks per module.')
  const hooks:Hook[]=[]
  for(const comment of comments){
    const match=/^@jotcade-hook\s+(init|update|draw)\s+([a-zA-Z_$][a-zA-Z0-9_$]{0,79})$/.exec(comment)
    if(!match||!symbols.some(f=>f.name===match[2]&&!f.args.length))
      throw Error(file.id+'.js needs a declared zero-argument hook, for example // @jotcade-hook draw showMeter')
    if(hooks.some(h=>h.name===match[2]&&h.phase===match[1]))throw Error('Repeated hook in '+file.id+'.js.')
    hooks.push({phase:match[1] as Phase,name:match[2]})
  }
  return {symbols,hooks}
}

// Declarations and references only. Never run imported JS in the browser or server.
export function moduleIndex(files:ScriptFile[]){
  return indexFiles(files).map(({id,needs},j)=>{
    const {symbols,hooks}=inspect(files[j])
    return {id,provides:symbols.map(f=>f.name+'('+f.args.join(', ')+')'),needs,hooks}
  })
}
function validate(files:ScriptFile[]){
  if(!files.length||files.length>maxModules)throw Error('Choose 1–'+maxModules+' module files.')
  const ids=new Set<string>()
  for(const f of files){
    if(!f||!moduleId(f.id)||typeof f.source!=='string'||!f.source.trim()||Object.keys(f).length!==2||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/.test(f.source))throw Error('Check the file names and contents in this module pack.')
    if(ids.has(f.id))throw Error('Duplicate file '+f.id+'.js.')
    ids.add(f.id)
  }
  if(sourceSize(files)>sourceBudget)throw Error('Module sources exceed the project budget.')
}
export function verifyPack(files:ScriptFile[]){
  validate(files)
  const index=moduleIndex(files)
  const shared=new Map()
  const scope={s:{},i:{},tick:0,time:0,emit:()=>undefined}
  compile('module',files.map(f=>f.source).join('\n'),scope,shared)
  // Compile, but do not invoke, hooks in their actual permission scope.
  for(const phase of ['init','update','draw'] as const){
    const calls=index.flatMap(row=>row.hooks.filter(h=>h.phase===phase).map(h=>h.name+'();'))
    if(calls.length)compile(phase,(phase==='update'?'if(i.a)score(0);':'')+calls.join('\n'),scope,shared)
  }
  return index
}
export function exportPack(files:ScriptFile[],entry?:string):ModulePack{
  validate(files)
  const selected=new Set(entry?[entry]:files.map(f=>f.id))
  if(entry){
    const graph=new Map(indexFiles(files).map(row=>[row.id,row.needs]))
    if(!graph.has(entry))throw Error('Unknown module.')
    // Set iteration includes newly added members, terminating even on cycles.
    for(const id of selected)for(const dep of graph.get(id)??[])selected.add(dep)
  }
  const included=files.filter(f=>selected.has(f.id)).map(({id,source})=>({id,source}))
  verifyPack(included)
  return {kind:'jotcade.modules',version:1,files:included}
}
export function readPack(raw:string):ModulePack{
  if(raw.length>packLimit||new TextEncoder().encode(raw).length>packLimit)throw Error('Choose a module pack up to 260 KiB.')
  const data=JSON.parse(raw)
  if(data?.kind!=='jotcade.modules'||data.version!==1||!Array.isArray(data.files)||Object.keys(data).length!==3)
    throw Error('Choose a version 1 Jotcade module pack.')
  verifyPack(data.files)
  return data
}
const callLine=(id:string,h:Hook)=>';'+h.name+'(); // @jotcade-installed '+id
export function installPack(scripts:ScriptFile[],files:ScriptFile[],connect=false){
  const index=verifyPack(files)
  const current=new Map(scripts.map(file=>[file.id,file]))
  const additions:ScriptFile[]=[]
  for(const file of files){
    const existing=current.get(file.id)
    if(!existing)additions.push({...file})
    else if(existing.source!==file.source)throw Error(file.id+'.js has different code. Rename it or review individual files.')
  }
  const next=scripts.map(f=>({...f}))
  if(connect)for(const row of index)for(const hook of row.hooks){
    const target=next.find(f=>f.id===hook.phase)!
    const line=callLine(row.id,hook)
    if(!target.source.split('\n').includes(line))target.source+='\n'+line
  }
  if(!additions.length&&next.every((f,j)=>f.source===scripts[j].source))throw Error('This pack is already installed.')
  next.push(...additions)
  if(next.length>maxModules+3||sourceSize(next)>sourceBudget)throw Error('Free some project space before installing this pack.')
  return next
}
// Only remove exact calls generated by the installer. Manual calls still have
// to pass normal project validation after a module is removed.
export function removeModule(scripts:ScriptFile[],id:string){
  const file=scripts.slice(3).find(f=>f.id===id)
  if(!file)throw Error('Unknown module.')
  const next=scripts.filter(f=>f.id!==id).map(f=>({...f}))
  if(file.source.includes('@jotcade-hook')){
    for(const hook of inspect(file).hooks){
      const target=next.find(f=>f.id===hook.phase)!
      const line=callLine(id,hook)
      target.source=target.source.split('\n').filter(s=>s!==line).join('\n')
    }
  }
  return next
}

// For revisions the AI can replace one helper without regenerating the whole
// library. Existing signatures and untouched bytes are immutable in this mode.
export function patchModule(id:string,source:string,base?:ScriptFile){
  if(source.split('\n',1)[0].trim()!==signature)return source
  if(!base)throw Error('A function patch requires an existing '+id+'.js.')
  const old=inspect(base).symbols,replacement=inspect({id,source})
  if(replacement.hooks.length)throw Error('Use a complete module to edit hook declarations.')
  const changed=new Map<string,string>()
  for(const fn of replacement.symbols){
    const prior=old.find(f=>f.name===fn.name)
    if(!prior||prior.args.length!==fn.args.length||changed.has(fn.name))
      throw Error('Patch existing functions once and keep their argument count in '+id+'.js.')
    changed.set(fn.name,source.slice(fn.start,fn.end))
  }
  let result=base.source
  for(const fn of old.reverse()){
    const body=changed.get(fn.name)
    if(body)result=result.slice(0,fn.start)+body+result.slice(fn.end)
  }
  return result
}
