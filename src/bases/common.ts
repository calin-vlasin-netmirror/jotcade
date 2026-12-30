import type {CreativeProject} from '../creative/types'
import {hook,initHook,layoutId,updateEnd,updateStart} from '../creative/free/layoutHooks'
import {mixing} from './mix'

// Shared by the tested bases: reading untrusted answers, colours that stay
// readable, and the first line that lets a base recognize its own project.
export const marker='// @jotcade-base '
const unsafe=/[<>\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u
const fail=(message:string):never=>{throw new Error(message)}
export type Raw=Record<string,unknown>
export const record=(value:unknown,name:string):Raw=>value&&typeof value==='object'&&!Array.isArray(value)?value as Raw:fail('Describe '+name)
export function words(value:unknown,max:number,name:string){
  if(typeof value!=='string')return fail('Write '+name)
  const text=value.normalize('NFC').replace(/\s+/g,' ').trim()
  if(!text||text.length>max||unsafe.test(text)||text.includes('[['))return fail(name+' needs 1 to '+max+' plain characters')
  return text
}
export function choice<T extends string>(value:unknown,list:readonly T[],name:string):T{
  return list.find(item=>item===value)??fail('Choose '+name+': '+list.join(', '))
}
export function whole(value:unknown,min:number,max:number,name:string){
  return typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=max?value:fail(name+' must be a whole number from '+min+' to '+max)
}
export const hex=(value:unknown,name:string)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():fail('Use a six digit hex colour for '+name)
export const rows=(value:unknown,min:number,max:number,name:string)=>Array.isArray(value)&&value.length>=min&&value.length<=max?value as unknown[]:fail('Give '+min+' to '+max+' '+name)

/** Lines of code for the moments of a mechanic that belongs to one game. */
export function codeLines<T extends string>(value:unknown,moments:readonly T[],limits:{lines:number;chars:number}):Record<T,string[]>|null{
  if(value===null||value===undefined)return null
  const raw=record(value,'the code of the own mechanic')
  let total=0
  const code=Object.fromEntries(moments.map(name=>[name,rows(raw[name]??[],0,limits.lines,'code lines for '+name).map(line=>{
    if(typeof line!=='string'||/[\r\n\u2028\u2029]/.test(line)||line.length>300)return fail('Write one statement per line in '+name)
    total+=line.length
    return line
  })])) as Record<T,string[]>
  if(total>limits.chars*3)return fail('Shorten the code of the own mechanic')
  return total?code:null
}

// Colours stay as the creator chose them, unless something could not be seen.
const channel=(v:number)=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4
export const rgb=(color:string)=>[1,3,5].map(at=>parseInt(color.slice(at,at+2),16))
export const light=(color:string)=>{const [r,g,b]=rgb(color).map(channel);return .2126*r+.7152*g+.0722*b}
export const contrast=(a:string,b:string)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)}
export const blend=(a:string,b:string,part:number)=>{const x=rgb(a),y=rgb(b);return '#'+x.map((v,k)=>Math.round(v+(y[k]-v)*part).toString(16).padStart(2,'0')).join('')}
export function visible(color:string,ground:string,least:number){
  const goal=light(ground)>.3?'#0b0d16':'#ffffff'
  for(let part=0;part<=.8;part+=.1){const next=blend(color,goal,part);if(contrast(next,ground)>=least)return next}
  return blend(color,goal,.8)
}

export const quote=(value:unknown)=>JSON.stringify(value).replace(/[\u2028\u2029]/g,' ')
export const compact=(value:unknown)=>quote(value).replace(/"([a-zA-Z_]\w*)":/g,'$1:')
/** One line of the title card, or two of about the same length. */
export function folded(line:string){
  if(line.length<=54)return [line]
  const spaces=[...line].flatMap((letter,k)=>letter===' '?[k]:[])
  const cut=spaces.sort((a,b)=>Math.abs(a-line.length/2)-Math.abs(b-line.length/2))[0]
  return cut?[line.slice(0,cut),line.slice(cut+1)]:[line]
}
/** The header of every project that a base made. */
export function composition(systems:{id:string;label:string;dependsOn:string[]}[],tests:object[]){
  return '// @jotcade-composition-v1 '+JSON.stringify({systems:systems.map(({id,label,dependsOn})=>({id,label,dependsOn})),tests})
}

/** Studio keeps the chosen colours, music and light as comments around the drawing. */
const above=/^(?:\/\/ @jotcade-[a-z]+-v1 [^\n]*\n)*/,below=/(?:\n\/\/ @jotcade-[a-z]+-v1 [^\n]*)*$/
export const dressed=(source:string,made:string)=>above.exec(source)![0]+made+below.exec(source)![0]
type File={id:string;source:string}
const seal=/^(\/\/ @jotcade-base \{)"seal":"(\w+)",/,unsealed=(source:string)=>source.replace(seal,'$1')
const same=(file:File,made:File)=>file.id===made.id&&(file.source===made.source||file.id==='twist'||
  file.id==='init'&&unsealed(file.source)===unsealed(made.source)||file.id==='draw'&&file.source===dressed(file.source,made.source))
/** A short sum of the files that nobody but the base writes. */
function sum(files:File[]){
  let a=0x811c9dc5,b=0x1b873593
  for(const {id,source} of files){
    if(id==='twist')continue
    const text=id+'\n'+(id==='init'?unsealed(source):id==='draw'?source.replace(above,'').replace(below,''):source)+'\n'
    for(let k=0;k<text.length;k++){const code=text.charCodeAt(k);a=Math.imul(a^code,0x01000193);b=Math.imul(b^code,0x5bd1e995);b^=b>>>15}
  }
  return (a>>>0).toString(36)+(b>>>0).toString(36)
}
/**
 * Notes in the first line of a game how its files looked when the base made them. A later version
 * of the base makes other files of the same description. The game can still be changed then, as
 * long as nobody has edited it.
 */
export function sealed(project:CreativeProject):CreativeProject{
  const [init,...rest]=project.scripts,note=(mixing.byBrowser?'B':'A')+sum(project.scripts)
  return {...project,scripts:[{...init,source:init.source.replace(marker+'{',marker+'{"seal":"'+note+'",')},...rest]}
}
/** The files without the things that were placed with the visual editor, and a way to put those back. */
function lifted(project:CreativeProject):{bare:CreativeProject;back:(files:File[])=>File[]}{
  const layer=project.scripts.find(file=>file.id===layoutId)
  if(!layer)return {bare:project,back:files=>files}
  const old=(id:string)=>project.scripts.find(file=>file.id===id)?.source??'',live=old('init').endsWith(initHook)
  const drawn=old('draw'),at=drawn.lastIndexOf(hook),after=drawn.slice(at+hook.length)
  const bare=project.scripts.filter(file=>file!==layer).map(({id,source})=>({id,source:
    id==='draw'&&at>=0?drawn.slice(0,at)+after:
    id==='init'&&live?source.slice(0,-initHook.length):
    id==='update'&&live&&source.startsWith(updateStart)&&source.endsWith(updateEnd)?source.slice(updateStart.length,-updateEnd.length):source}))
  return {bare:{...project,scripts:bare},back:files=>[...files.map(({id,source})=>({id,source:
    id==='draw'&&at>=0?source.slice(0,source.length-after.length)+hook+after:
    id==='init'&&live?source+initHook:id==='update'&&live?updateStart+source+updateEnd:source})),layer]}
}
/** Builds with lists mixed in the fixed way, or as the browser or server did it for older games. */
function mixed<T>(byBrowser:boolean,make:()=>T){
  mixing.byBrowser=byBrowser
  try{return make()}finally{mixing.byBrowser=false}
}
/** How the lists of this game were mixed, or nothing when it is not what the base makes of this description. */
const mixedBy=<T>(project:CreativeProject,spec:T,build:(spec:T)=>CreativeProject)=>[false,true].find(byBrowser=>{
  const made=mixed(byBrowser,()=>build(spec)).scripts
  return made.length===project.scripts.length&&made.every((file,k)=>same(project.scripts[k],file))
})
/**
 * The description of a project that its base still understands. The file of the
 * own mechanic may be edited by hand, every other file must be as it was made.
 */
export function readSpec<T>(project:CreativeProject|undefined,clean:(value:unknown)=>T,build:(spec:T)=>CreativeProject):T|undefined{
  const line=project?.scripts[0]?.source.split('\n',1)[0],note=line&&seal.exec(line)?.[2]
  if(!project||!line?.startsWith(marker)||line.length>32_000)return
  try{
    const spec=clean(JSON.parse(line.slice(marker.length)))
    const {bare}=lifted(project)
    if(note?.slice(1)===sum(bare.scripts)||mixedBy(bare,spec,build)!==undefined)return spec
  }catch{/* An edited header only means that the quick settings are not available. */}
}
/**
 * Applies new choices. A hand-written own mechanic, the keys, the colours, the light and the music stay.
 * `crew` makes the version for the players of a room.
 */
export function changeSpec<T extends {title:string;objective:string;twist:object}>(project:CreativeProject,spec:T,
  read:(project:CreativeProject)=>T|undefined,build:(spec:T,crew?:number)=>CreativeProject,twist:(spec:T)=>string,crew=0):CreativeProject{
  const before=read(project),{bare,back}=lifted(project),note=seal.exec(project.scripts[0]?.source??'')?.[2]
  const next=mixed(!!before&&(note?note[0]==='B':!!mixedBy(bare,before,build)),()=>build(spec,crew))
  if(!before)return next
  const own=bare.scripts.find(file=>file.id==='twist')!
  const kept=own.source!==twist(before)&&JSON.stringify(before.twist)===JSON.stringify(spec.twist)
  return {...project,...(before.title===spec.title?{}:{title:next.title}),...(before.objective===spec.objective?{}:{objective:next.objective}),
    scripts:back(next.scripts.map(file=>file.id==='twist'&&kept?own:file.id==='draw'?{...file,source:dressed(bare.scripts[2].source,file.source)}:file))}
}
