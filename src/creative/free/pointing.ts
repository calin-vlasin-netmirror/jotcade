import type {CreativeProject} from '../types'
import {HZ} from '../tape'
import type {FreeSnapshot} from './game'
import {localEdit,paintSelection} from './canvasEdits'
import {anchor,around,cropped,hit,members,midpoint,pickScene,round,type Opening,type Point,type Region} from './pickScene'
import {paintSlot} from './palette'
import {pinMark} from '../../pin'

// The creator points at something in the running game and says what to change.
// The picture alone is not enough for that: a character can be ten shapes, and
// a mine is one row of a list. Find the whole object, the line that drew it and
// the state that moves it, so that an edit changes that object and nothing else.

export type Place={at:Point;where?:number[]}
export type Target={
  parts:number[]
  /** The shape under the finger. Colors apply to this one. */
  tapped:number
  label:string
  bounds:Region
  code?:{file:string;text:string}
  state?:{path:string;fields:Record<string,unknown>}
}
type Fields=Record<string,unknown>
/** A row with one coordinate, such as a patch somewhere down a straight road, has only that axis. */
type Actor={path:string;fields:Fields;at:number[];axis?:number}

/** Everything in the state that has a position, with its path. */
export function actors(snapshot:FreeSnapshot):Actor[]{
  const found:Actor[]=[]
  const scalars=(row:Fields)=>Object.fromEntries(Object.entries(row).filter(([,value])=>value===null||typeof value!=='object').slice(0,10)
    .map(([name,value])=>[name,typeof value==='number'?round(value):typeof value==='string'?value.slice(0,40):value]))
  const link=(value:unknown)=>Array.isArray(value)&&typeof value[0]==='number'?value[0] as number:undefined
  function search(rows:FreeSnapshot['rows'],root:number,start:string){
    const seen=new Set<number>()
    function walk(id:number,path:string,depth:number){
      const row=rows[id] as Fields|undefined
      if(!row||depth>5||seen.has(id)||found.length>=600)return
      seen.add(id)
      const list=Array.isArray(row)
      const plain=(key:string)=>typeof row[key]==='number'?row[key] as number:undefined
      if(!list)for(const key of Object.keys(row)){
        if(!/x$/i.test(key))continue
        const lead=key.slice(0,-1),upper=key.at(-1)==='X',y=lead+(upper?'Y':'y'),z=lead+(upper?'Z':'z')
        // A speed is no position, and neither is a target.
        if(plain(key)===undefined||plain(y)===undefined&&plain(z)===undefined||/^(?:v|d|vel|speed|target|goal|last|old|prev|start|spawn|cam|camera|offset|origin|shake|scroll|view|grid|map|min|max|aim|dir|mouse|pointer)$/i.test(lead))continue
        const at=[plain(key)!,plain(y)??0,plain(z)??0]
        found.push(depth?{path,fields:scalars(row),at}:
          {path:[key,y,z].filter(name=>plain(name)!==undefined).map(name=>path+'.'+name).join(', '),fields:{},at})
      }
      const lone=(['x','y','z'] as const).filter(key=>plain(key)!==undefined)
      if(!list&&path.endsWith(']')&&lone.length===1){
        const axis='xyz'.indexOf(lone[0])
        found.push({path,fields:scalars(row),at:[0,1,2].map(i=>i===axis?plain(lone[0])!:0),axis})
      }
      for(const [key,value] of Object.entries(row)){
        const next=link(value)
        if(next!==undefined)walk(next,list?path+'['+key+']':path+'.'+key,depth+1)
      }
    }
    walk(root,start,0)
  }
  const top=snapshot.hasWorld?link((snapshot.rows[0] as Fields).game):0
  if(top!==undefined)search(snapshot.rows,top,'s')
  if(snapshot.ecs)search(snapshot.ecs,0,'entities')
  return found
}
function nearest(scene:Opening,item:Opening['items'][number],all:Actor[]){
  const call=scene.origins[item.index]?.at(-1)?.call??''
  const spread=item.model?1.2:Math.max(18,Math.min(70,Math.max(item.bounds.w,item.bounds.h)*.75))
  let best:Actor|undefined,least=Infinity,named=false
  for(const actor of all){
    if(actor.axis!==undefined)continue
    // On the ground the state often has x and z, and the drawing adds the height.
    const [x,y,z]=actor.at
    const far=item.model?Math.min(Math.hypot(item.at[0]-x,item.at[2]-z),Math.hypot(item.at[0]-x,item.at[2]-y)):
      Math.hypot(item.at[0]-x,item.at[1]-y)
    // The code can say whose position it reads. That beats the distance.
    const says=actor.path.split(', ').every(path=>call.includes(path))
    if(far<=spread&&(says&&!named||says===named&&far<least)){best=actor;least=far;named=says}
  }
  if(best)return best
  // One coordinate is weak proof. The code must read it, and no second row may fit.
  const lone=all.filter(({axis,at})=>axis!==undefined&&RegExp('[\\w\\])]\\.'+'xyz'[axis]+'\\b').test(call)&&
    Math.abs(item.at[axis]-at[axis])<=(item.model?.6:6))
  return lone.length===1?lone[0]:undefined
}
// Fixed numbers belong to the scenery, whoever happens to stand there.
function fixed(call:string,solid:boolean){
  const number='\\s*-?(?:\\d+\\.?\\d*|\\.\\d+)\\s*'
  return RegExp('^\\w+\\((?:\\s*([\'"`])[^\'"`]*\\1\\s*,)?'+Array(solid?3:2).fill(number).join(',')+'[,)]').test(call)
}
const spoken=(name:string)=>name.replace(/^(?:draw|render|paint|show|sprite)(?=[A-Z_])/,'').replace(/[_-]+/g,' ')
  .replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().trim()
// "s.heroX, s.heroY" belongs to the hero, but the x of "s.fox" is part of its name.
const owner=(path:string)=>{
  const name=path.match(/([A-Za-z_]\w*)(?:\[\w+\])*$/)![1]
  return path.includes(', ')?name.slice(0,-1).replace(/^.$/,''):name.replace(/^.$/,'')
}
/** A shape without a better name. */
export const shapes=new Set(['rect','circle','triangle','line','box','sphere','cone','cylinder','surface','text','worldLabel','ring','glow','burst','trail'])

// "g" in circle(g.x,g.y,26): parts that follow the same thing are one object.
const follows=(call:string)=>[...call.matchAll(/\b([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\.(?:x|y|z)\b/g)].map(m=>m[1])
const touching=(a:Region,b:Region,gap:number)=>a.x<=b.x+b.w+gap&&b.x<=a.x+a.w+gap&&a.y<=b.y+b.h+gap&&b.y<=a.y+a.h+gap
export function momentScene(project:CreativeProject,snapshot?:FreeSnapshot){return pickScene(project,snapshot,true)}
export function pointAt(scene:Opening,point:Point):Target|undefined{
  const tapped=hit(scene,point)
  if(tapped===undefined)return
  const item=scene.items.find(p=>p.index===tapped)!
  const all=scene.snapshot?actors(scene.snapshot):[]
  const chain=scene.origins[tapped]??[]
  const still=(p:typeof item)=>p.op==='text'||fixed(scene.origins[p.index]?.at(-1)?.call??'',!!p.model)
  const code=(p:typeof item)=>scene.origins[p.index]?.at(-1)?.call??''
  const near=new Map<number,Actor|undefined>()
  const closest=(p:typeof item)=>{
    if(!near.has(p.index))near.set(p.index,still(p)?undefined:nearest(scene,p,all))
    return near.get(p.index)
  }
  const joined=(a:typeof item,b:typeof item)=>!still(a)&&!still(b)&&touching(a.bounds,b.bounds,8)&&follows(code(a)).some(name=>follows(code(b)).includes(name))
  // A hat is too far from the middle of its owner, but it follows the same thing.
  let actor=closest(item)
  for(const i of [tapped-1,tapped+1,tapped-2,tapped+2])if(!actor){
    const next=scene.items.find(p=>p.index===i)
    if(next&&joined(item,next))actor=closest(next)
  }
  const within=(parts:number[])=>around(members(scene,{group:parts}).map(p=>cropped(p.bounds)))
  // One call of a helper draws one object, unless the helper draws the whole level.
  let parts:number[]|undefined,name=''
  for(const link of chain.slice(0,-1)){
    const same=scene.items.filter(p=>scene.origins[p.index]?.includes(link)).map(p=>p.index)
    const box=within(same)
    if(!box||box.w*box.h>960*540*.3||box.w>620)continue
    // A helper such as rounded(x,y) draws a part, not an object.
    if(same.length>1){parts=same;name=/^[\w$]+/.exec(link.call)?.[0]??''}
    break
  }
  if(!parts){
    parts=[tapped]
    // Shapes drawn one after another around the same actor belong to it.
    if(actor)for(const step of [-1,1])for(let i=tapped+step,last=item;;i+=step){
      const next=scene.items.find(p=>p.index===i)
      if(!next||(closest(next)??(joined(last,next)?actor:undefined))!==actor)break
      parts.push(i);last=next
    }
  }
  parts.sort((a,b)=>a-b)
  const call=chain[0]?.call.length>240&&chain.length>1?chain.at(-1)!.call:chain[0]?.call
  const model=parts.map(i=>scene.items.find(p=>p.index===i)!).find(p=>p.op==='model'||p.op==='sprite')
  const title=item.op==='text'?String(scene.frame.commands[tapped].args[0]).slice(0,40):
    model&&!shapes.has(model.name)?model.name:name&&spoken(name)||actor&&spoken(owner(actor.path))||''
  const file=call&&scene.project.scripts.find(s=>s.source.includes(call))
  // Most games keep the player's own place at the top of the state.
  const own=actor&&/^s\.x, s\.[yz]/.test(actor.path)&&shapes.has(item.name)&&!name?'player':undefined
  return {parts,tapped,bounds:within(parts)??item.bounds,label:own??(title&&!/^(?:x|y|z|px|py|pos|position)$/i.test(title)?title:item.name),
    ...(file&&call?{code:{file:file.id,text:call.replace(/\s+/g,' ').slice(0,200)}}:{}),
    ...(actor?{state:{path:actor.path,fields:actor.fields}}:{})}
}

/** What the AI needs to find the object again. It never contains more than the state and one line of the game. */
export function pointBrief(scene:Opening,target:Target|undefined,point:Point){
  const moment=scene.frame.tick?'after '+(scene.frame.tick/HZ).toFixed(1)+' s of play':'at the start'
  if(!target){
    const spot=anchor(scene,point)
    return pinMark+'Pointed at the place “'+(spot?spot.join(', '):round(point.x)+', '+round(point.y))+'” '+moment+' ('+(spot&&scene.camera?'world x,y,z on the ground':'screen x,y of 960×540')+'). Keep the rest of the game unchanged.'
  }
  const item=scene.items.find(p=>p.index===target.tapped)!
  const color=paintSlot(scene.frame.commands[item.index])?.color
  const fields=target.state&&Object.keys(target.state.fields).length?' '+JSON.stringify(target.state.fields).slice(0,260):''
  return pinMark+'Pointed at “'+target.label+'” '+moment+' ('+(item.model?'world x,y,z ':'screen x,y ')+item.at.map(round).join(', ')+(color?', '+color:'')+').'+
    (target.code?' Drawn in '+target.code.file+' by '+target.code.text+'.':'')+(target.state?' State '+target.state.path+fields+'.':'')+
    ' Change this object and keep the rest of the game unchanged.'
}

export type Quick={scene:Opening;shared:number}
const sameRule=(scene:Opening,index:number)=>{
  const key=paintSlot(scene.raw.commands[index])?.key
  return key?scene.raw.commands.flatMap((c,i)=>paintSlot(c)?.key===key?[i]:[]):[]
}
/** A free change of the tapped shape. Things that share one rule, such as all mines, change together. */
export function quickPaint(scene:Opening,target:Target,color:string):Quick{
  const alike=sameRule(scene,target.tapped).filter(i=>target.parts.includes(i))
  const group=alike.length?alike:[target.tapped]
  try{return {scene:paintSelection(scene,{group},color),shared:0}}
  catch(error){
    const all=sameRule(scene,target.tapped)
    if(all.length<=group.length)throw error
    return {scene:paintSelection(scene,{group},color,undefined,true),shared:all.length}
  }
}
/** Understands a few short wishes without AI: a color, a material, a small move, a little scenery. */
export function quickWords(scene:Opening,target:Target|undefined,point:Point,text:string):Quick|undefined{
  const center=target?midpoint(target.bounds):point
  const spot={x:Math.max(0,center.x-40),y:Math.max(0,center.y-30),w:80,h:60}
  for(const [selection,shared] of target?[[{group:sameRule(scene,target.tapped).filter(i=>target.parts.includes(i))},false],
      [{index:target.tapped},false],[{index:target.tapped},true]] as const:[[{area:spot},false]] as const){
    try{
      const next=localEdit(scene,selection as {index:number},text,shared)
      if(!next)return
      return {scene:next,shared:shared?sameRule(scene,target!.tapped).length:0}
    }catch{/* A shared rule or a value from the game. Try the next reading, then ask the AI. */}
  }
}
