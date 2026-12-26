import {parse,type AnyNode as Node} from 'acorn'
import {checkProject} from '../project'
import type {CreativeProject} from '../types'
import {drawApi} from './api'
import {layoutId} from './layout'

export type InspectorField={
  id:string; script:string; section:string; label:string
  kind:'number'|'boolean'|'color'|'text'; value:string
  component?:string; attribute?:string; componentStart?:number
  start:number; end:number
}

const bodies=new Map([
  ['body','x,y,width,height,vx,vy'],
  ['boxBody3D','x,y,z,width,height,depth,mass'],
  ['sphereBody3D','x,y,z,radius,mass'],
])
const color=/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i
const title=(v:string)=>v.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/^\w/,a=>a.toUpperCase())
function key(node:Node|undefined){
  if(node?.type==='Identifier')return node.name
  if(node?.type==='Literal'&&(typeof node.value==='number'||typeof node.value==='string'))return String(node.value)
  return ''
}
function objectFields(node:Node,accept:(name:string,child:Node)=>void){
  if(node.type!=='ObjectExpression')return
  for(const p of node.properties){
    if(p.type!=='Property'||p.computed||p.method||p.shorthand)continue
    const name=key(p.key)
    if(name&&!['__proto__','constructor','prototype'].includes(name))accept(name,p.value)
  }
}
function statePath(node:Node):string[]{
  const names:string[]=[]
  while(node.type==='MemberExpression'){
    if(node.computed&&node.property.type!=='Literal')return []
    const name=key(node.property)
    if(!name)return []
    names.unshift(name)
    node=node.object
  }
  return node.type==='Identifier'&&node.name==='s'?names:[]
}

// Never execute source to discover settings. Only the value ranges of named,
// literal initializers and recognized constructor / drawing arguments are editable.
export function inspectProject(project:CreativeProject){
  const fields:InspectorField[]=[]
  if(!project.format)return fields
  const adapted=project.scripts.some(f=>f.id==='converted_view')
  const counts=new Map<string,number>()
  for(const {id:script,source} of project.scripts){
    if(script===layoutId||script==='converted_view')continue // regenerated helpers
    const section=script==='init'?'Starting values':title(script)
    function expose(node:Node,group:string,path:string[],component?:string,componentStart=component?node.start:undefined){
      const child=(name:string,item:Node)=>expose(item,group,[...path,name],component,componentStart)
      if(node.type==='ObjectExpression')return objectFields(node,child)
      if(node.type==='ArrayExpression')return node.elements.forEach((item,i)=>{if(item)child(String(i+1),item)})
      if(node.type==='CallExpression'&&node.callee.type==='Identifier'){
        const names=bodies.get(node.callee.name)?.split(',')
        if(names)node.arguments.forEach((item,i)=>{if(names[i])child(names[i],item)})
        return
      }
      const scalar=node.type==='Literal'?node.value:
        node.type==='UnaryExpression'&&(node.operator==='-'||node.operator==='+')&&
        node.argument.type==='Literal'&&typeof node.argument.value==='number'?
          node.argument.value*(node.operator==='-'?-1:1):undefined
      if(typeof scalar!=='string'&&typeof scalar!=='boolean'&&typeof scalar!=='number')return
      if(typeof scalar==='number'&&!Number.isFinite(scalar))return
      const kind=typeof scalar==='boolean'?'boolean':typeof scalar==='number'?'number':color.test(scalar)?'color':'text'
      const label=path.map(title).join(' · ')
      const k=group+'\n'+label, count=(counts.get(k)??0)+1
      counts.set(k,count)
      fields.push({id:script+':'+node.start,script,section:group,label:label+(count===1?'':' ('+count+')'),
        kind,value:String(scalar),start:node.start,end:node.end,component,componentStart,attribute:path.at(-1)})
    }
    function visit(node:Node,group:string,parent?:Node){
      if(node.type==='FunctionDeclaration'&&node.id)group+=' · '+title(node.id.name)
      if(script!=='update'&&script!=='draw'){
        if(node.type==='AssignmentExpression'&&node.operator==='='&&parent?.type==='ExpressionStatement'){
          const path=statePath(node.left)
          if(path.length)expose(node.right,group,path)
        }
        if(node.type==='VariableDeclaration'&&(parent?.type==='Program'||parent?.type==='BlockStatement')){
          for(const d of node.declarations)if(d.init&&d.id.type==='Identifier')expose(d.init,group,[d.id.name])
        }
        if(node.type==='ReturnStatement'&&node.argument?.type==='ObjectExpression')expose(node.argument,group,[])
      }
      if(node.type==='CallExpression'&&node.callee.type==='Identifier'){
        const raw=node.callee.name,wrapped=adapted&&/^jcv[A-Z]/.test(raw)
        const name=wrapped?raw[3].toLowerCase()+raw.slice(4):raw
        const args=wrapped?node.arguments.slice(1):node.arguments
        const literal=(i:number)=>args[i]?.type==='Literal'?key(args[i]):''
        const entity=literal(0)?title(literal(0)):group+' template'
        if(name==='ecsSpawn'&&args[1]){
          objectFields(args[1],(component,props)=>expose(props,entity+' · '+title(component),[],component))
        }else if(name==='ecsAttach'&&literal(1)&&args[2]){
          expose(args[2],entity+' · '+title(literal(1)),[],literal(1))
        }else if(Object.hasOwn(drawApi,name)){
          const names=drawApi[name as keyof typeof drawApi].replace(/[\[\]]/g,'').split(',')
          const item=names[0]==='kind'&&literal(0)||name
          names.forEach((arg,i)=>{
            if(args[i]?.type==='Literal'&&(/color$/i.test(arg)||arg==='text'))expose(args[i],'Appearance',item===arg||arg.startsWith(item)?[arg]:[item,arg])
          })
        }
      }
      for(const value of Object.values(node)){
        if(Array.isArray(value)){
          for(const child of value)if(child?.type)visit(child,group,node)
        }else if(value?.type)visit(value,group,node)
      }
    }
    visit(parse(source,{ecmaVersion:2022,allowReturnOutsideFunction:true}),section)
  }
  return fields
}

export function fieldError(field:InspectorField,value:string){
  if(typeof value!=='string')return 'Enter a value.'
  switch(field.kind){
    case 'number':
      if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value)||!Number.isFinite(Number(value)))return 'Enter a finite number.'
      if(field.component){
        const n=Number(value)
        if(Math.abs(n)>1000000)return 'Use a number within ±1,000,000.'
        if((field.component==='inventory'||field.component==='cooldown')&&(!Number.isInteger(n)||n<0))return 'Use a nonnegative whole number.'
        if((field.component==='health'||field.component==='motion'&&field.attribute==='speed')&&n<0)return 'Use zero or more.'
        if(field.component==='health'&&field.attribute==='max'&&n===0)return 'Use a positive maximum.'
      }
      break
    case 'color':
      if(!color.test(value))return 'Use a hex color like #206AFF.'
      break
    case 'boolean':
      if(value!=='true'&&value!=='false')return 'Choose on or off.'
      break
    case 'text':
      if(field.component&&value.length>160)return 'Use at most 160 characters.'
      if(value.length>512)return 'Use at most 512 characters.'
      break
  }
  return ''
}

export function patchInspector(project:CreativeProject,edits:ReadonlyMap<string,string>):CreativeProject{
  // Derive every range from the current project. A form cannot provide code,
  // ranges, or a different type for a field.
  const all=inspectProject(project)
  const fields=all.filter(field=>edits.has(field.id))
  if(fields.length!==edits.size)throw Error('Settings changed. Reopen the Inspector.')
  // A conditional spawn may not run in the single-player project check.
  const health=new Map<string,{hp?:number;max?:number}>()
  for(const field of all)if(field.component==='health'&&(field.attribute==='hp'||field.attribute==='max')){
    const id=field.script+':'+field.componentStart
    const values=health.get(id)??{}
    values[field.attribute]=Number(edits.get(field.id)??field.value)
    health.set(id,values)
    if(values.hp!==undefined&&values.max!==undefined&&values.hp>values.max)throw Error(field.section+' · Keep health at or below its maximum.')
  }
  const scripts=project.scripts.map(script=>{
    const changes=fields.filter(f=>f.script===script.id).sort((a,b)=>a.start-b.start)
    if(!changes.length)return script
    let source='',cursor=0
    for(const f of changes){
      const value=edits.get(f.id)!
      const error=fieldError(f,value)
      if(error)throw Error(f.label+' · '+error)
      const literal=f.kind==='number'?String(Number(value)):f.kind==='boolean'?value:JSON.stringify(value)
      source+=script.source.slice(cursor,f.start)+literal
      cursor=f.end
    }
    return {...script,source:source+script.source.slice(cursor)}
  })
  if(scripts.every((f,i)=>f.source===project.scripts[i].source))throw Error('Change at least one value before previewing.')
  const next={...project,scripts}
  const [issue]=checkProject(next)
  if(issue)throw Error(issue)
  return next
}
