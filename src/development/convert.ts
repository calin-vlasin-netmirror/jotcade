import {parse,type AnyNode as Node} from 'acorn'
import {checkProject} from '../creative/project'
import type {CreativeProject} from '../creative/types'
import type {Format} from '../creative/free/api'
import {layoutId} from '../creative/free/layout'
import {maxModules} from '../creative/free/modules'

// These are ordinary sandbox-language functions. They travel with the new
// project, including exports, replays and published games. Only drawing changes.
// The mutable context belongs to this draw call and never enters game state.
const moduleId='converted_view'
const start={
  '3d':'const jcv={z:0}; camera(0,0,50.382686,0,0,0,30);\n',
  '2d':'const jcv={}; jcvCamera(jcv,0,9,13,0,0,0,55);\n'
}
// A 960×540 plane at z=0. Compensate for perspective as each layer advances,
// so pointer coordinates and collision tests remain in the original space.
const raised={
  rect:'function jcvRect(v,x,y,w,h,c,r){\n'+
    '  v.z+=.03; const f=(50.382686-v.z)/1007.65372;\n'+
    '  box((x+w/2-480)*f,(270-y-h/2)*f,v.z,abs(w)*f,abs(h)*f,.015,c);\n}',
  line:'function jcvLine(v,x,y,u,t,c,w){\n'+
    '  v.z+=.03; const f=(50.382686-v.z)/1007.65372;\n'+
    '  box(((x+u)/2-480)*f,(270-(y+t)/2)*f,v.z,hypot(u-x,t-y)*f,(w===undefined?2:w)*f,.015,c,0,0,atan2(y-t,u-x));\n}',
  circle:'function jcvCircle(v,x,y,r,c){\n'+
    '  v.z+=.03; const f=(50.382686-v.z)/1007.65372;\n'+
    '  cylinder((x-480)*f,(270-y)*f,v.z,abs(r)*f,.015,c,0,PI/2);\n}',
  // A flat triangle would become a HUD overlay and hide foreground actors.
  // Place a cone behind the current plane, with its tip at the second vertex.
  triangle:'function jcvTriangle(v,x,y,u,t,a,b,c){\n'+
    '  v.z+=.03; const f=(50.382686-v.z)/1007.65372;\n'+
    '  const dx=(x+a)/2-u; const dy=(y+b)/2-t; const r=hypot(x-a,y-b)*f/2;\n'+
    '  cone((u+dx/2-480)*f,(270-t-dy/2)*f,v.z-r,r,hypot(dx,dy)*f,c,0,0,atan2(dx,dy));\n}',
  sprite:'function jcvSprite(v,kind,x,y,size,c,angle){\n'+
    "  if(kind==='star'||kind==='heart'){sprite(kind,x,y,size,c,angle===undefined?0:angle);return;}\n"+
    '  v.z+=.03; const f=(50.382686-v.z)/1007.65372;\n'+
    '  model(kind,(x-480)*f,(270-y)*f,v.z,abs(size)*f,c,PI+(angle===undefined?0:angle));\n}'
}
// Orthographic overhead projection, with a vertical contribution for jumps.
// Keep the camera's target, heading and zoom. HUD primitives stay in pixels.
const flat={
  camera:'function jcvCamera(v,x,y,z,tx,ty,tz,fov){\n'+
    '  const d=hypot(x-tx,z-tz); const angle=clamp(fov===undefined?55:fov,10,135)*PI/360;\n'+
    '  v.x=tx; v.y=ty; v.z=tz; v.c=d<.001?1:(z-tz)/d; v.s=d<.001?0:(x-tx)/d;\n'+
    '  v.k=270/(max(1,hypot(d,y-ty))*tan(angle));\n}',
  box:'function jcvBox(v,x,y,z,w,h,d,c,yaw){\n'+
    '  const p=jcvPoint(v,x,y,z);const a=atan2(v.s,v.c)-(yaw===undefined?0:yaw);\n'+
    '  const width=(abs(w*cos(a))+abs(d*sin(a)))*v.k;\n'+
    '  const height=(.82*(abs(d*cos(a))+abs(w*sin(a)))+.57*abs(h))*v.k;\n'+
    '  rect(p.x-width/2,p.y-height/2,width,height,c);\n}',
  sphere:'function jcvSphere(v,x,y,z,r,c){const p=jcvPoint(v,x,y,z);circle(p.x,p.y,r*v.k,c);}',
  cone:'function jcvCone(v,x,y,z,r,h,c){const p=jcvPoint(v,x,y,z);triangle(p.x-r*v.k,p.y+h*v.k*.3,p.x+r*v.k,p.y+h*v.k*.3,p.x,p.y-h*v.k*.5,c);}',
  cylinder:'function jcvCylinder(v,x,y,z,r,h,c){const p=jcvPoint(v,x,y,z);circle(p.x,p.y,r*v.k,c);}',
  model:'function jcvModel(v,kind,x,y,z,size,c,yaw){\n'+
    '  const p=jcvPoint(v,x,y,z);const w=size*v.k;\n'+
    "  if(kind==='tower'||kind==='crate'){rect(p.x-w/2,p.y-w/2,w,w,c,3);return;}\n"+
    '  sprite(kind,p.x,p.y,w,c,atan2(v.s,v.c)-(yaw===undefined?0:yaw));\n}',
  burst3D:'function jcvBurst3D(v,x,y,z,age,c,r,n){const p=jcvPoint(v,x,y,z);burst(p.x,p.y,age,c,(r===undefined?2:r)*v.k,n===undefined?12:n);}',
  drawBody3D:"function jcvDrawBody3D(v,b,c){if(b.shape==='sphere')jcvSphere(v,b.x,b.y,b.z,b.radius,c);else jcvBox(v,b.x,b.y,b.z,b.w,b.h,b.d,c,b.yaw);}"
}
const point='function jcvPoint(v,x,y,z){\n'+
  '  const side=(x-v.x)*v.c-(z-v.z)*v.s;const depth=(x-v.x)*v.s+(z-v.z)*v.c;\n'+
  '  return {x:480+side*v.k,y:270+(.82*depth-.57*(y-v.y))*v.k};\n}'

type Change={from:number;to:number;value:string}
type Call=Extract<Node,{type:'CallExpression'}>
type FunctionNode=Extract<Node,{type:'FunctionDeclaration'}>
type Script={id:string;source:string;edits:Change[]}
function apply({id,source,edits}:Script){
  let text='',last=0
  for(const {from,to,value} of edits.sort((a,b)=>a.from-b.from)){
    text+=source.slice(last,from)+value
    last=to
  }
  return {id,source:text+source.slice(last)}
}
function walk(node:Node,visit:(node:Node)=>void){
  visit(node)
  for(const value of Object.values(node)){
    if(Array.isArray(value)){
      for(const child of value)if(child?.type)walk(child,visit)
    }else if(value?.type)walk(value,visit)
  }
}
function adapter(name:string){return 'jcv'+name[0].toUpperCase()+name.slice(1)}
function checked(p:CreativeProject){
  const [problem]=checkProject(p)
  if(problem)throw Error('Cannot convert this game. '+problem)
  return p
}

// Unwrap a previous conversion only when rebuilding it reproduces every byte.
// Values changed via the Inspector survive. Hand-written view edits are never lost.
function unwrap(p:CreativeProject,target:Format){
  const header=start[p.format!]
  const names=Object.keys(p.format==='2d'?flat:raised)
  const original=new Map(names.map(name=>[adapter(name),name]))
  const error='The view adapter was edited. Use the original version to avoid losing changes.'
  if(!p.scripts[2].source.startsWith(header))throw Error(error)
  const scripts=p.scripts.filter(f=>f.id!==moduleId).map(({id,source})=>{
    if(id==='draw')source=source.slice(header.length)
    const edits:Change[]=[]
    walk(parse(source,{ecmaVersion:2022,allowReturnOutsideFunction:true}),node=>{
      const params=node.type==='FunctionDeclaration'?node.params:node.type==='CallExpression'?node.arguments:[]
      const first=params[0]
      if(first?.type!=='Identifier'||first.name!=='jcv')return
      edits.push({from:first.start,to:first.end+(params.length>1?1:0),value:''})
      if(node.type==='CallExpression'&&node.callee.type==='Identifier'){
        const op=original.get(node.callee.name)
        if(op)edits.push({from:node.callee.start,to:node.callee.end,value:op})
      }
    })
    return apply({id,source,edits})
  })
  const restored=checked({...p,format:target,scripts})
  const rebuilt=convertProject(restored,p.format!)
  if(rebuilt.scripts.some((f,i)=>f.id!==p.scripts[i]?.id||f.source!==p.scripts[i].source))throw Error(error)
  return restored
}

export function convertProject(p:CreativeProject,target:Format):CreativeProject{
  if(!p.format)throw Error('Choose a programmable Creative 2D or 3D project.')
  if(target===p.format)return p
  checked(p)
  if(p.environments?.length)throw Error('A 3D environment cannot be displayed in 2D. Remove it from a copy first.')
  if(p.scripts.some(f=>f.id===layoutId))throw Error('Remove the visual placement layer from a copy before converting. Its coordinates depend on the view.')
  if(p.scripts.some(f=>f.id===moduleId))return unwrap(p,target)
  if(p.scripts.some(f=>/\bjcv\w*/.test(f.source)))throw Error('Rename variables beginning with jcv before converting.')
  if(p.scripts.length>=3+maxModules)throw Error('Free one module slot for the new view.')
  const rules=new Map(Object.entries(target==='2d'?flat:raised))
  const scripts:Script[]=p.scripts.map(f=>({...f,edits:[]}))
  const shared=new Map<string,{script:Script;fn:FunctionNode}>()
  const calls:{script:Script;name:string;node:Call;owner?:string}[]=[]
  for(const script of scripts){
    const tree=parse(script.source,{ecmaVersion:2022,allowReturnOutsideFunction:true})
    for(const line of tree.body){
      const external=script.id!=='draw'&&script.id!=='update'
      const owner=external&&line.type==='FunctionDeclaration'?line.id?.name:undefined
      if(owner&&line.type==='FunctionDeclaration')shared.set(owner,{script,fn:line})
      walk(line,node=>{
        if(node.type==='CallExpression'&&node.callee.type==='Identifier'){
          if(node.callee.name==='streamWorld')throw Error('Streamed terrain needs a 3D view. Keep this game in 3D.')
          calls.push({script,name:node.callee.name,node,owner})
        }
      })
    }
  }
  // Include callers of shared drawing helpers, even across modules. Calls
  // outside the draw phase must never mutate the ephemeral view context.
  const used=new Set<string>()
  const needsView=new Set<string>()
  for(const {name,owner} of calls)if(rules.has(name)&&!shared.has(name)){
    used.add(name)
    if(owner)needsView.add(owner)
  }
  if(!used.size)throw Error('No compatible shapes or models found. Keep this view or adapt the drawing script first.')
  for(const id of needsView){
    for(const call of calls)if(call.name===id&&call.owner)needsView.add(call.owner)
    const {fn,script}=shared.get(id)!
    const at=fn.params[0]?.start??script.source.indexOf('(',fn.id!.end)+1
    script.edits.push({from:at,to:at,value:fn.params.length?'jcv,':'jcv'})
  }
  for(const {script,node,name,owner} of calls){
    if(!used.has(name)&&!needsView.has(name))continue
    if(!owner&&script.id!=='draw')throw Error('Move the '+name+' call into draw or a named draw helper before converting.')
    if(used.has(name))script.edits.push({from:node.callee.start,to:node.callee.end,value:adapter(name)})
    const at=node.arguments[0]?.start??node.end-1
    script.edits.push({from:at,to:at,value:node.arguments.length?'jcv,':'jcv'})
  }
  const output=scripts.map(apply)
  output[2].source=start[target]+output[2].source
  if(target==='2d')used.add('camera')
  if(used.has('drawBody3D')){used.add('sphere');used.add('box')}
  const functions=[...rules].filter(([name])=>used.has(name)).map(([,code])=>code)
  if(target==='2d')functions.unshift(point)
  output.push({id:moduleId,source:functions.join('\n')})
  return checked({...p,format:target,scripts:output})
}
