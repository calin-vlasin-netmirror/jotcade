import {parse,type AnyNode as Node} from 'acorn'
import {exposeBackdrop} from './opening'
import {backdropKinds,drawApi,surfaceKinds,type DrawCommand,type SurfaceKind} from './api'
import type {CreativeProject} from '../types'
import {checkProject} from '../project'
import {createFree} from './game'
import {paletteOf,paletteHeader,paletteLimit,paintSlot,type Palette,type PaletteRow} from './palette'
import {cameraEdits,inspectCamera,type CameraView,type ViewChange} from './lookCamera'

export type Backdrop=typeof backdropKinds[number]
type Finish=SurfaceKind|'plain'
type Span={start:number;end:number}
type Chip={color:Span;call:Span;args?:Span[]}
export type Group={label:string;color:string;finish?:Finish;chips:Chip[];layer?:{key:string;indices:number[];original:Swatch}}
export type Swatch=Pick<Group,'color'|'finish'>
export type Look={groups:Group[];palette?:Palette;sky?:Span&{kind?:Backdrop};reason?:string;camera?:CameraView;cameraNote?:string}

const hex=/^#[0-9a-f]{6}$/i
const backgrounds=new Set(['backdrop','clear','gradient','sky'])
const span=({start,end}:Node)=>({start,end})
const literal=(node?:Node)=>node?.type==='Literal'&&typeof node.value==='string'?node.value:''
function walk(node:Node,fn:(node:Node,top:boolean)=>void,grand?:Node,parent?:Node){
  fn(node,parent?.type==='ExpressionStatement'&&grand?.type==='Program')
  for(const value of Object.values(node)){
    if(Array.isArray(value)){
      for(const child of value)if(child?.type)walk(child,fn,parent,node)
    }else if(value?.type)walk(value,fn,parent,node)
  }
}

// Edit literal draw arguments only. Never replace expressions, input or game state.
export function inspectLook(project:CreativeProject,override=false,literalsOnly=false):Look{
  const groups=new Map<string,Group>(),helpers=new Set<string>()
  let sky:Look['sky'],reason=override?'Your existing artwork or sky setting controls this background.':''
  let camera:Extract<Node,{type:'CallExpression'}>|undefined
  let customView=false,opening:DrawCommand[]|undefined
  const scripts=project.scripts.map(({id,source})=>({id,source,tree:parse(source,{ecmaVersion:2022,allowReturnOutsideFunction:true})}))
  for(const {tree} of scripts)walk(tree,node=>{
    if(node.type==='FunctionDeclaration'&&node.id)helpers.add(node.id.name)
    if(node.type==='VariableDeclarator'&&node.id.type==='Identifier'&&node.id.name==='camera')customView=true
  })
  for(const {id,tree,source} of scripts)walk(tree,(node,top)=>{
    if(node.type!=='CallExpression'||node.callee.type!=='Identifier')return
    const name=node.callee.name
    if(helpers.has(name))return
    if(name==='camera'){
      if(camera||!top||id!=='draw')customView=true
      camera=node
      return
    }
    if(name==='streamWorld')reason='The streamed world controls its own sky.'
    if(backgrounds.has(name)){
      if(sky||!top||id!=='draw'||!node.arguments.every(arg=>literal(arg))){
        reason='This game draws a dynamic sky. Use the draw script to change it.'
        return
      }
      sky={...span(node),kind:backdropKinds.find(k=>name==='backdrop'&&literal(node.arguments[0]).toLowerCase()===k)}
      return
    }
    if(id!=='draw'||!Object.hasOwn(drawApi,name)||name==='text'||name==='worldLabel')return
    const index=drawApi[name as keyof typeof drawApi].replace(/[\[\]]/g,'').split(',').indexOf('color')
    const arg=node.arguments[index],color=literal(arg).toLowerCase()
    if(!hex.test(color))return
    const material=surfaceKinds.find(k=>k===literal(node.arguments[0]).toLowerCase())
    if(name==='surface'&&!material)return
    const first=node.arguments[name==='surface'?1:0]
    const finish=name==='surface'?material:name==='box'?'plain':undefined
    // A box converted to a surface must not invoke an old helper of the same name.
    const prefix=finish&&source.slice(node.start,first.start).match(name==='surface'?/^surface\s*\(\s*(['"])[a-z]+\1\s*,/i:/^box\s*\(/)
    const canFinish=!!prefix&&!helpers.has('surface')&&!helpers.has('box')
    const label=finish?'Block':name==='model'||name==='sprite'?literal(first)||name:name
    const key=JSON.stringify([label,color,finish,canFinish])
    let group=groups.get(key)
    if(!group){
      group={label:label[0].toUpperCase()+label.slice(1),color,finish:canFinish?finish:undefined,chips:[]}
      groups.set(key,group)
    }
    group.chips.push({color:span(arg),call:{start:node.start,end:node.start+(prefix?prefix[0].length:0)},
      ...(literalsOnly?{args:node.arguments.slice(name==='surface'?1:0).map(span)}:{})})
  })
  // A modular game may draw entire scenes through functions, including
  // colors read from state. Sample the actual opening frame. Keep any
  // existing grades for groups that are only visible later in a run.
  const draw=project.scripts.find(f=>f.id==='draw')!
  let palette=paletteOf(draw.source)
  if(!literalsOnly&&(project.scripts.length>3||palette)){
    const source=palette?draw.source.slice(draw.source.indexOf('\n')+1):draw.source
    try{
      const raw=createFree({...project,scripts:project.scripts.map(f=>f===draw?{...f,source}:f)}).frame()
      opening=raw.commands
      const layers=new Map<string,Group>()
      for(const [i,cmd] of raw.commands.entries()){
        const slot=paintSlot(cmd)
        if(!slot)continue
        const {name,key,color,finish}=slot,prior=layers.get(key)
        if(prior?.layer){prior.layer.indices.push(i);continue}
        if(layers.size>=paletteLimit)continue
        const override=palette?.get(key)
        const label=name==='box'?'Block':name[0].toUpperCase()+name.slice(1)
        layers.set(key,{label,color:override?.[1]??color,finish:override?.[2]??finish,chips:[],
          layer:{key,indices:[i],original:{color,finish}}})
      }
      if(layers.size||palette){
        groups.clear()
        for(const [key,g] of [...layers].sort(([,a],[,b])=>b.layer!.indices.length-a.layer!.indices.length))groups.set(key,g)
        palette??=new Map()
      }
    }catch{
      // Let preview show a bounded validation error, keeping the editor usable.
      if(palette)groups.clear()
    }
  }
  if(draw.source.startsWith(paletteHeader)&&!palette)reason='Check the color settings in the draw script.'
  if(helpers.has('backdrop'))reason='A custom script controls this background.'
  const view=camera&&!customView?inspectCamera(project,camera,opening):{}
  return {groups:[...groups.values()],palette,sky:reason?undefined:sky??{start:0,end:0},reason,...view}
}

export function changeLook(project:CreativeProject,look:Look,theme:Backdrop|undefined,swatches:Swatch[],view?:ViewChange){
  const edits:(Span&{text:string})[]=[]
  if(view){
    if(!look.camera)throw Error('This camera is controlled by the game.')
    edits.push(...cameraEdits(look.camera,view))
  }
  if(theme&&theme!==look.sky?.kind){
    if(!look.sky||!backdropKinds.includes(theme))throw Error('Choose an available backdrop.')
    edits.push({...look.sky,text:"backdrop('"+theme+"')"+(look.sky.end?'':';\n')})
  }
  const palette:Palette=new Map(look.palette)
  let changed=false
  look.groups.forEach(({color,finish,chips,layer},i)=>{
    const next=swatches[i]
    if(!next)return
    if(!hex.test(next.color))throw Error('Choose a six digit color.')
    if(next.finish!==finish&&(!finish||!next.finish||next.finish!=='plain'&&!surfaceKinds.includes(next.finish)))throw Error('Choose a supported material.')
    if(layer){
      if(color===next.color&&finish===next.finish)return
      changed=true
      if(layer.original.color===next.color&&layer.original.finish===next.finish)palette.delete(layer.key)
      else{
        const row:PaletteRow=next.finish?[layer.key,next.color,next.finish]:[layer.key,next.color]
        palette.set(layer.key,row)
      }
      return
    }
    for(const chip of chips){
      if(color!==next.color)edits.push({...chip.color,text:"'"+next.color+"'"})
      if(finish!==next.finish)edits.push({...chip.call,text:next.finish==='plain'?'box(':"surface('"+next.finish+"',"})
    }
  })
  if(!changed&&!edits.length)return project
  if(palette.size>paletteLimit)throw Error('Reset another color before adding more.')
  const scripts=project.scripts.map(file=>{
    if(file.id!=='draw')return file
    const original=file.source
    let out='',cursor=0
    for(const {start,end,text} of edits.sort((a,b)=>a.start-b.start||a.end-b.end)){
      if(start<cursor)throw Error('Choose a different object.')
      out+=original.slice(cursor,start)+text
      cursor=end
    }
    let source=out+original.slice(cursor)
    if(theme&&theme!==look.sky?.kind)source=exposeBackdrop(source,'')
    if(look.palette){
      if(original.startsWith(paletteHeader)){
        if(!paletteOf(original))throw Error('Check the color settings in the draw script.')
        const header=original.slice(0,original.indexOf('\n')+1)
        source=source.replace(header,'')
      }
      if(palette.size){
        const header=paletteHeader+JSON.stringify([...palette.values()])+'\n'
        if(!paletteOf(header))throw Error('Check your color settings.')
        source=header+source
      }
    }
    if(source.length>8000)throw Error('There is no more room in the draw file. Reset some edits.')
    return {...file,source}
  })
  return {...project,scripts}
}
export function verifyLook(next:CreativeProject){
  const [issue]=checkProject(next)
  if(issue)throw Error(issue)
  return next
}
