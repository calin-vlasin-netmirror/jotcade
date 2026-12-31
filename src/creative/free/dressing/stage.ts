import {library} from '../../../models3d/library'
import type {CreativeProject} from '../../types'
import {kits,type Hint,type Kit,type Theme} from './kits'
import {rgb,tone} from './paint'

/** One thing that stands still. Its scale is per side, so a round rock can fill a round pillar. */
export type Thing={kind:string;x:number;y:number;z:number;sx:number;sy:number;sz:number;yaw:number;color?:string
  /** Its own colour of leaves or stone, such as grass that has the colour of its ground. */
  leaf?:string
  /** Drawn with fewer triangles. */
  far?:boolean
  /** How much of it the air hides, from 0 to 1. */
  air?:number}
/** Things that appear and leave together. */
export type Chunk={key:string;things:Thing[];x:number;z:number;reach:number;shadow:boolean
  /** Where it lies on a way that moves towards the camera. */
  along?:number}

export function random(text:string){
  let seed=[...text].reduce((n,c)=>(n*31+c.codePointAt(0)!)%2147483647,7)||7
  return ()=>(seed=seed*16807%2147483647)/2147483647
}
export type Random=ReturnType<typeof random>

// What a base wrote into the first line of its game. The picture reads it, never changes it.
const mark='// @jotcade-base '
type Place={floor?:string;edge?:string;ground?:string;border?:string;kind?:string;decor?:string[]}
export type Note={base:string;title:string;theme:Theme;goal:string;floor:string;ground:string;view:string;decor:string[];places:Place[];names:Set<string>;tracks:number[][][];wide:number}
const text=(v:unknown)=>typeof v==='string'?v:''
const texts=(v:unknown)=>Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'):[]
export function readNote(project:Pick<CreativeProject,'format'|'scripts'>|undefined):Note|undefined{
  const source=project?.format==='3d'?project.scripts[0]?.source:undefined
  if(!source?.startsWith(mark))return
  try{
    const line=source.slice(mark.length,source.indexOf('\n')),spec=JSON.parse(line) as Record<string,never>
    const look=(spec.look??{}) as Record<string,unknown>
    // The sky may have been changed by hand since.
    const skies=project!.scripts.flatMap(s=>[...s.source.matchAll(/\bbackdrop\(\s*['"](\w+)['"]/g)].map(m=>m[1]))
    const theme=(skies.length&&!skies.includes(text(look.backdrop))?skies[0]:text(look.backdrop)) as Theme
    if(!Object.hasOwn(kits,theme))return
    const own=(spec.world??spec.map??spec.track??look) as Record<string,unknown>
    const tracks=spec.base==='race'?[...source.matchAll(/\btrack"?[=:](\[\[[-\d.,[\]e]+\]\])/g)].map(m=>JSON.parse(m[1]) as number[][]):[]
    return {base:text(spec.base),title:text(spec.title),theme,goal:text(spec.goal),floor:text(own.floor)||text(look.floor),ground:text(own.ground)||text(look.ground)||'#7fae5c',
      view:text(spec.camera)||text(spec.view),decor:texts(own.decor).concat(texts(look.decor)),places:Array.isArray(spec.places)?spec.places as Place[]:[],
      names:new Set([...line.matchAll(/"(?:figure|decor)":(?:"(\w+)"|\[([^\]]*)\])/g)].flatMap(m=>m[1]?[m[1]]:(m[2].match(/\w+/g)??[]))),
      tracks,wide:+(/\bs\.wide=([\d.]+)/.exec(source)?.[1]??10)}
  }catch{/* An edited first line only means a plainer picture. */}
}
export function hintOf(note:Note,ground:string):Hint{
  return {...tone(rgb(ground)),has:(...names)=>names.some(name=>note.names.has(name)||note.decor.includes(name))}
}
/** The same title always gives the same place. */
export function chooseKit(theme:Theme,hint:Hint,seed:string):Kit{
  const list=kits[theme],odds=list.map(kit=>kit.suits?.(hint)??1),next=random(seed)
  next();next()
  let at=next()*odds.reduce((a,b)=>a+b,0)
  return list[Math.max(0,odds.findIndex(odd=>(at-=odd)<0))]
}
export const boxOf=(kind:string)=>library[kind]?.box??[1,1,1]
/** Half the ground that a thing of this size covers. */
export const girth=(kind:string,size:number)=>{const [x,,z]=boxOf(kind);return Math.max(x,z)*size/2}
