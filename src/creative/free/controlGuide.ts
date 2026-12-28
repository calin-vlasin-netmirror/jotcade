import {tokenizer} from 'acorn'
import type {CreativeProject} from '../types'
import {readPressSequence} from './pressSequence'

export const movement = 1|2|4|8, actions = 16|32|64, pointer = 128
export const allControls=movement|actions|pointer
export type ControlGuide = {mask:number;names:Map<number,string>;keyboard?:CreativeProject['keyboard']}
const bits=new Map([
  ['left',1],['right',2],['up',4],['down',8],['a',16],['b',32],['c',64],
  ['click',128],['x',128],['y',128],['tap',128],
  ['pressLeft',1],['pressRight',2],['pressUp',4],['pressDown',8],['pressA',16],['pressB',32],['pressC',64],
])

// Read input references, never execute project code. Fall back to the full pad
// on indirect access, helper aliases, unsupported syntax or unrecognized input.
function references(source:string){
  const stream=tokenizer(source,{ecmaVersion:2022})
  let mask=0,previous=''
  for(;;){
    const token=stream.getToken()
    if(token.type.label==='eof')return mask
    if(token.type.label==='name'&&source[token.start]==='\\')return allControls
    if(token.type.label==='name'&&previous!=='.'&&source.slice(token.start,token.end)==='pressSequence'){
      // A simple cursor and literal pattern are sufficient to recover the
      // required touch buttons. More involved expressions may read i too.
      if(stream.getToken().type.label!=='(')return allControls
      const index=stream.getToken()
      if(!['name','num'].includes(index.type.label)||source.slice(index.start,index.end)==='i')return allControls
      let next=stream.getToken()
      while(next.type.label==='.'){
        if(stream.getToken().type.label!=='name')return allControls
        next=stream.getToken()
      }
      if(next.type.label!==',')return allControls
      const pattern=stream.getToken()
      if(pattern.type.label!=='string'||stream.getToken().type.label!==')')return allControls
      mask|=readPressSequence(source.slice(pattern.start+1,pattern.end-1)).mask
      previous=')'
      continue
    }
    if(token.type.label==='name'&&previous!=='.'&&source.slice(token.start,token.end)==='i'){
      if(stream.getToken().type.label!=='.')return allControls
      const member=stream.getToken()
      const bit=bits.get(source.slice(member.start,member.end))
      if(!bit)return allControls
      mask|=bit
    }
    previous=token.type.label
  }
}

function systemLabels(project:CreativeProject){
  const names=new Map<string,string>()
  const header=project.scripts[1]?.source.split('\n',1)[0]
  const prefix='// @jotcade-composition-v1 '
  if(!header?.startsWith(prefix)||header.length>16000)return names
  try{
    const data=JSON.parse(header.slice(prefix.length))
    if(!Array.isArray(data?.systems)||data.systems.length>24)return names
    for(const system of data.systems){
      const {id,label}=system??{}
      if(typeof id!=='string'||!/^[_a-z][_a-z0-9]{0,40}$/i.test(id)||names.has(id)||
         typeof label!=='string'||!label.trim()||label.length>100||/[<>\u0000-\u001f\u2028-\u202e]|https?:\/\/|www\./i.test(label))return new Map<string,string>()
      names.set(id,label.trim())
    }
  }catch{/* Optional labels can be absent or out of date. */}
  return names
}

export function controlGuide(project:CreativeProject):ControlGuide{
  const fallback={mask:allControls,names:new Map<number,string>(),keyboard:project.keyboard}
  if(!project.format)return fallback
  let mask=0,size=0
  const names=new Map<number,string>(),seen=new Set<number>()
  const labels=systemLabels(project)
  try{
    for(const {id,source} of project.scripts){
      size+=source.length
      if(size>96000)return fallback
      const used=references(source)
      if(!used)continue
      if(used===allControls)return fallback
      mask|=used
      // Only show a creator-authored label for an unambiguous binding.
      for(const bit of [1,2,4,8,16,32,64,128]){
        if(!(bit&used))continue
        const name=labels.get(id)
        if(!seen.has(bit)&&used===bit&&name&&source.startsWith('function step_'+id+'('))names.set(bit,name)
        else names.delete(bit)
        seen.add(bit)
      }
    }
  }catch{return fallback}
  return mask?{mask,names,keyboard:project.keyboard}:fallback
}
