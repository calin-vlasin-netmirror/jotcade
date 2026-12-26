import type {WorldSpec} from '../game2d/rules'
import {isModelSpec,type ModelSpec} from '../modelSpec'

export const kinds=['box','sphere','cylinder','rock','tree','tower','hero','terrain','water','road','light','fire','snow','group','model'] as const
export const textures=['plain','stone','metal','grass','wood','ice'] as const
export const motions=['still','spin','float','patrol','walk','wave','pulse','path'] as const
export const bodies=['none','static','dynamic','sensor'] as const
export const constraints={
  x:[-2048,2048],y:[-2048,2048],z:[-2048,2048],rx:[-360,360],ry:[-360,360],rz:[-360,360],
  w:[.05,256],h:[.05,256],d:[.05,256],metal:[0,1],rough:[0,1],glow:[0,5],
  speed:[0,10],range:[0,100],mass:[.1,100],bounce:[0,1],
} as const
export type Property=keyof typeof constraints
export type SceneNode=Record<Property,number>&{
  id:string;name:string;parent:string;kind:typeof kinds[number];color:string;hidden:boolean
  texture:typeof textures[number];motion:typeof motions[number];body:typeof bodies[number]
  poses?:number[][]
  trigger?:'jump'|'stop'|'reset';heights?:number[];model?:ModelSpec;license?:string;materialLicense?:string
}
export type StudioScene={version:1;nodes:SceneNode[];ambient:number;sun:number;sky:string;fog:number;quality:'auto'|'high'|'mobile'}
export const sceneBytes=24576
export const size=(data:unknown)=>new TextEncoder().encode(JSON.stringify(data)).length
export function defaultScene():StudioScene{
  return {version:1,nodes:[],ambient:1,sun:1.6,sky:'#243451',fog:0,quality:'auto'}
}
type Kind=SceneNode['kind']
export const presets:Record<Kind,[number,number,number,string]>={
  box:[1,1,1,'#7b9efb'],sphere:[1,1,1,'#ffb86c'],cylinder:[1,2,1,'#939fc5'],
  rock:[2,1.4,1.7,'#82798b'],tree:[1.8,4,1.8,'#399974'],tower:[3,6,3,'#828cad'],
  hero:[.9,1.9,.65,'#f6b64e'],terrain:[16,3,16,'#69a872'],water:[6,.12,8,'#2dbce7'],
  road:[3,.12,12,'#62697a'],light:[.34,.34,.34,'#ffde91'],fire:[1.4,2,1.4,'#ff7429'],
  snow:[14,7,14,'#e3f7ff'],group:[1,1,1,'#88aaff'],model:[1.3,2,1.3,'#e6edff'],
}
export function newNode(kind:Kind,id:string):SceneNode{
  const [w,h,d,color]=presets[kind]
  return {id,kind,name:kind[0].toUpperCase()+kind.slice(1),parent:'',x:0,y:0,z:0,rx:0,ry:0,rz:0,w,h,d,color,
    metal:kind==='hero'?.48:.06,rough:.65,glow:kind==='light'?2:kind==='fire'?1:0,
    texture:kind==='terrain'?'grass':kind==='rock'||kind==='tower'?'stone':'plain',
    motion:'still',speed:1,range:1,body:'none',mass:1,bounce:.3,hidden:false,
    ...(kind==='terrain'?{heights:Array<number>(81).fill(0)}:{})}
}
export function newId(nodes:SceneNode[]){
  let n=1
  while(nodes.some(node=>node.id==='obj'+n))n++
  return 'obj'+n
}
const range=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max
const hex=(v:unknown)=>typeof v==='string'&&/^#[0-9a-f]{6}$/i.test(v)
const id=(v:unknown)=>typeof v==='string'&&/^[a-z][a-z0-9_]{0,23}$/.test(v)
const license=(v:unknown)=>v===undefined||typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v)
const allowed=new Set([...Object.keys(newNode('box','obj1')),'poses','trigger','heights','model','license','materialLicense'])
export function validNode(n:SceneNode){
  return n && typeof n==='object' && !Array.isArray(n) && Object.keys(n).every(k=>allowed.has(k)) &&
    id(n.id) && (!n.parent?n.parent==='':id(n.parent)) && typeof n.name==='string' && n.name.trim().length>0 &&
    n.name.length<=42 && !/[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/.test(n.name) &&
    typeof n.hidden==='boolean'&&hex(n.color)&&kinds.includes(n.kind)&&textures.includes(n.texture)&&
    (!Object.hasOwn(n,'trigger')||n.trigger==='jump'||n.trigger==='stop'||n.trigger==='reset')&&
    (n.motion!=='path'||n.body==='none') &&
    (n.poses===undefined||Array.isArray(n.poses)&&n.poses.length<=12&&n.poses.every(frame=>Array.isArray(frame)&&
      frame.length===6&&frame.every((v,i)=>range(v,i<3?-2048:-360,i<3?2048:360)))) &&
    motions.includes(n.motion)&&bodies.includes(n.body)&&license(n.license)&&license(n.materialLicense)&&
    Object.entries(constraints).every(([k,[min,max]])=>range(n[k as Property],min,max)) &&
    (n.kind==='terrain'?Array.isArray(n.heights)&&n.heights.length===81&&n.heights.every(v=>range(v,-1,1)):n.heights===undefined) &&
    (n.model===undefined||n.kind==='model'&&n.model?.version===1&&isModelSpec(n.model))
}
export function sceneIssue(s:StudioScene):string{
  if(!s||typeof s!=='object'||s.version!==1||Object.keys(s).length!==7||!Array.isArray(s.nodes)||
    !range(s.sun,0,5)||!range(s.ambient,0,5)||!range(s.fog,0,1)||!hex(s.sky)||
    !['auto','high','mobile'].includes(s.quality))return 'Check the scene lighting and quality settings.'
  if(s.nodes.length>64)return 'This scene can contain up to 64 objects.'
  if(!s.nodes.every(validNode))return 'Check the object name, material or dimensions.'
  if(size(s)>sceneBytes)return 'This scene exceeds 24 KB. Remove an object or use a simpler model.'
  const ids=new Map(s.nodes.map(n=>[n.id,n]))
  if(ids.size!==s.nodes.length)return 'Object IDs must be unique.'
  for(const item of s.nodes){
    let n=item,depth=1
    while(n.parent){
      const parent=ids.get(n.parent)
      if(!parent||++depth>8)return 'Choose a valid parent. A hierarchy can have up to eight levels and no cycles.'
      n=parent
    }
  }
  return ''
}
export function validStudioScene(value:unknown):value is StudioScene{
  return !sceneIssue(value as StudioScene)
}
export function readScene(world:WorldSpec){
  return world.creative?.studio??world.arena?.studio??world.scene3d?.studio
}
export function supportsStudio(w:WorldSpec){
  return !!(w.arena||w.scene3d||w.creative&&w.creative.format!=='2d')
}
// The generation model only needs the native game. Keep hand-authored scene
// objects (including their marketplace grants) outside its context and output.
export function withoutScene(w:WorldSpec):WorldSpec{
  if(!readScene(w))return w
  if(w.creative)return {...w,creative:{...w.creative,studio:undefined}}
  if(w.arena)return {...w,arena:{...w.arena,studio:undefined}}
  return {...w,scene3d:{...w.scene3d!,studio:undefined}}
}
export function writeScene(w:WorldSpec,scene:StudioScene):WorldSpec{
  if(!validStudioScene(scene)||!supportsStudio(w))throw Error('This scene cannot be used with this game.')
  if(w.creative)return {...w,creative:{...w.creative,studio:scene}}
  if(w.arena)return {...w,arena:{...w.arena,studio:scene}}
  return {...w,scene3d:{...w.scene3d!,studio:scene}}
}
export function descendants(nodes:SceneNode[],root:string){
  const set=new Set([root])
  for(let depth=1;depth<8;depth++)for(const n of nodes)if(set.has(n.parent))set.add(n.id)
  return set
}
export const poseKeys=['x','y','z','rx','ry','rz'] as const
export function poseAt(node:SceneNode,seconds:number){
  const frames=node.poses
  if(!frames?.length)return poseKeys.map(k=>node[k])
  const t=Math.max(0,seconds)*node.speed%frames.length,i=Math.floor(t),blend=t-i
  return frames[i].map((from,j)=>from+(frames[(i+1)%frames.length][j]-from)*blend)
}
export function sculpt(n:SceneNode,index:number,strength:number,radius:number):SceneNode{
  if(!n.heights || !Number.isInteger(index)||index<0||index>=81)return n
  return {...n,heights:n.heights.map((h,i)=>{
    const dist=Math.hypot((i%9)-(index%9),Math.floor(i/9)-Math.floor(index/9))
    return Math.round(100*Math.max(-1,Math.min(1,h+strength*Math.max(0,1-dist/(radius+.01)))))/100
  })}
}
