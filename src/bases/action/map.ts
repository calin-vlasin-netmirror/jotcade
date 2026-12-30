import {blend,type Raw} from '../common'
import {decorFigures,sceneryChoices} from '../kit'
import {addRow,between,deepLens,flatLens,idOf,intakeRows,itemsOf,numbers,ownMap,pick,plainName,swapRow,tidy,withMap,type Choice,type Done,type MapDesk,type OwnMap,type Row,type Shelf} from '../place'
import {fieldOf,type Field} from './field'
import {sceneryRole} from './figures'
import {flatCamera,type ActionSpec} from './types'

// What a person can move, add and take away on the field of an action game.
export type FieldMap=OwnMap&{shelves:Row[];rocks:Row[];pools:Row[];decor:Row[]}
const most={shelves:12,rocks:12,pools:10,decor:34}
const kindOf=({camera,rhythm}:ActionSpec)=>[camera.startsWith('scroll')?'scroll':camera==='side2d'?'side':rhythm==='duel'?'small':'wide',flatCamera(camera)?'2d':'3d'].join(' ')
export function cleanFieldMap(spec:ActionSpec,raw:Raw,on:number):FieldMap|undefined{
  if(raw.of!==kindOf(spec))return
  const own=spec.figures.map(item=>item.id),side=spec.camera==='side2d'
  return {on,of:kindOf(spec),
    shelves:intakeRows(raw.shelves,most.shelves,b=>side&&numbers(b,0,3)&&+b[2]>=40?b:undefined),
    rocks:intakeRows(raw.rocks,most.rocks,b=>spec.field==='pillars'&&numbers(b,0,3)&&+b[2]>=10&&+b[2]<=80?b:undefined),
    pools:intakeRows(raw.pools,most.pools,b=>spec.field==='pools'&&numbers(b,0,3)&&+b[2]>=10&&+b[2]<=120?b:undefined),
    decor:intakeRows(raw.decor,most.decor,d=>(d.length===5||d.length===6)&&[...own,...decorFigures].includes(String(d[0]))&&[1,2,3].every(k=>typeof d[k]==='number')&&+d[3]>=10&&+d[3]<=220&&
      /^#[0-9a-f]{6}$/.test(String(d[4]))&&(d.length===5||typeof d[5]==='number')?d:undefined)}
}
/** Puts what a person changed over the field that the base laid out. */
export const ownField=(field:Field,map:FieldMap):Field=>({...field,shelves:map.shelves.map(([x,y,w])=>({x:+x,y:+y,w:+w})),rocks:map.rocks.map(([x,y,r])=>({x:+x,y:+y,r:+r})),
  pools:map.pools.map(([x,y,r])=>({k:'pool',x:+x,y:+y,r:+r,n:0,t:0,d:0})),decor:map.decor.map(([k,x,y,z,c,a])=>({k:String(k),x:+x,y:+y,z:+z,c:String(c),...(a===undefined?{}:{a:+a})}))})
export function openField(spec:ActionSpec,on:number):FieldMap{
  const own=ownMap(spec,on)
  if(own)return own
  const {shelves,rocks,pools,decor}=fieldOf(spec)
  return {on,of:kindOf(spec),shelves:shelves.map(({x,y,w})=>[x,y,w]),rocks:rocks.map(({x,y,r})=>[x,y,r]),pools:pools.map(({x,y,r})=>[x,y,r]),decor:decor.map(({k,x,y,z,c,a})=>a===undefined?[k,x,y,z,c]:[k,x,y,z,c,a])}
}
const round=(key:string,kind:string,limit:number):Shelf=>({key,kind:()=>kind,at:b=>[+b[0],+b[1]],put:(b,x,y)=>[x,y,b[2]],box:b=>[-b[2],-b[2],+b[2],+b[2]],most:limit})
function shelvesOf({camera}:ActionSpec,fh:number):Shelf[]{
  const side=camera==='side2d',deep=camera==='arena3d'
  return [
    {key:'decor',kind:()=>'decor',at:d=>[+d[1],side?fh-62-+d[3]*.42:+d[2]],put:(d,x,y)=>[d[0],x,side?d[2]:y,...d.slice(3)],box:d=>{const z=+d[3];return deep?[-z*.6,-z*1.2,z*.6,z*.25]:[-z/2,-z/2,z/2,z/2]},most:most.decor},
    round('pools','pool',most.pools),round('rocks','rock',most.rocks),
    {key:'shelves',kind:()=>'ledge',at:b=>[+b[0],+b[1]],put:(b,x,y)=>[x,y,b[2]],box:b=>[0,0,+b[2],26],hidden:b=>+b[1]>fh-90,wide:b=>({now:+b[2],from:80,to:480,by:10}),most:most.shelves},
  ]
}
function fit(spec:ActionSpec,{fw,fh,start,home}:Field,map:FieldMap,key:string,row:Row,x:number,y:number,k=-1):Row|string{
  const {put}=shelvesOf(spec,fh).find(item=>item.key===key)!,deep=spec.camera==='arena3d'
  if(key==='shelves')return put(row,tidy(between(x,20,fw-20-+row[2])),tidy(between(y,150,fh-125)))
  if(key==='decor'){const out=deep?150:0;return put(row,tidy(between(x,20-out,fw-20+out)),tidy(between(y,20-out,fh-20+(deep?80:0))))}
  const r=+row[2],free=key==='rocks'?120:150,near=(px:number,py:number)=>Math.hypot(px-start[0],py-start[1])<free+r*.5||!!home&&Math.hypot(px-home.x,py-home.y)<home.r+r+40||
    key==='rocks'&&map.rocks.some((b,n)=>n!==k&&Math.hypot(px-+b[0],py-+b[1])<+b[2]+r+8)
  x=between(x,r+20,fw-r-20);y=between(y,r+20,fh-r-20)
  for(let ring=0;ring<=14;ring++)for(let n=0,count=ring?ring*6:1;n<count;n++){
    const a=n/count*6.2832,px=tidy(x+Math.cos(a)*ring*16),py=tidy(y+Math.sin(a)*ring*16)
    if(px>=r+20&&px<=fw-r-20&&py>=r+20&&py<=fh-r-20&&!near(px,py))return put(row,px,py)
  }
  return 'There is no room here.'
}
const kindsOf=({look,camera}:ActionSpec)=>sceneryChoices(look.decor,camera!=='arena3d')
const words:Record<string,string>={rock:'Pillar',pool:'Hot pool',ledge:'Platform'}
function lay(spec:ActionSpec,map:FieldMap,key:string,row:Row,x:number,y:number):Done<ActionSpec>|string{
  const field=fieldOf(spec),list=map[key] as Row[]
  if(list.length>=shelvesOf(spec,field.fh).find(item=>item.key===key)!.most)return 'There is no room for more of these on the field.'
  const next=fit(spec,field,map,key,row,x,y)
  return typeof next==='string'?next:{spec:withMap(spec,addRow(map,key,next)),id:idOf(key,list.length)}
}
export const actionDesk:MapDesk<ActionSpec>={
  // The rain of enemies comes over a field without an end.
  names:({camera})=>camera.startsWith('scroll')?[]:['The field'],
  sheet(spec,on){
    const {fw,fh}=fieldOf(spec),out=spec.camera==='arena3d'?170:spec.camera==='side2d'?0:40
    return {x0:-out,y0:-out,x1:fw+out,y1:fh+out,step:8,items:itemsOf(shelvesOf(spec,fh),openField(spec,on),(kind,row)=>words[kind]??plainName(String(row[0])))}
  },
  choices(spec){
    return [...spec.camera==='side2d'?[{kind:'ledge',label:words.ledge}]:[],...spec.field==='pillars'&&spec.camera!=='side2d'?[{kind:'rock',label:words.rock}]:[],...spec.field==='pools'&&spec.camera!=='side2d'?[{kind:'pool',label:words.pool}]:[],
      ...kindsOf(spec).map(({kind,more},k):Choice=>({kind:'decor'+k,label:plainName(kind),more}))]
  },
  move(spec,on,id,x,y){
    const field=fieldOf(spec),map=openField(spec,on),found=pick(shelvesOf(spec,field.fh),map,id)
    if(!found)return 'This is no longer on the map.'
    const {shelf:{key},row,k}=found,next=fit(spec,field,map,key,row,x,y,k)
    return typeof next==='string'?next:{spec:withMap(spec,swapRow(map,key,k,next)),id}
  },
  add(spec,on,kind,x,y){
    const map=openField(spec,on),{look,camera}=spec
    if(kind==='ledge'&&camera==='side2d')return lay(spec,map,'shelves',[0,0,190],x-95,y)
    if(kind==='rock'&&spec.field==='pillars')return lay(spec,map,'rocks',[0,0,38],x,y)
    if(kind==='pool'&&spec.field==='pools')return lay(spec,map,'pools',[0,0,60],x,y)
    const n=+kind.slice(5),figure=kind.startsWith('decor')?kindsOf(spec)[n]?.kind:undefined
    if(!figure)return 'This game has no such thing.'
    const role=sceneryRole(figure),deep=camera==='arena3d',tint=blend(look.pattern,n%2?look.accent:look.good,.5)
    return lay(spec,map,'decor',deep?[figure,0,0,role.once?150:role.building?110:54,role.own?'#ffffff':role.green?blend('#5b9550',look.accent,.15):tint,3.14]:[figure,0,0,camera==='side2d'?62:46,tint],x,y)
  },
  copy(spec,on,id,x,y){
    const map=openField(spec,on),found=pick(shelvesOf(spec,fieldOf(spec).fh),map,id)
    return found?lay(spec,map,found.shelf.key,found.row,x,y):'This is no longer on the map.'
  },
  stretch(spec,on,id,wide){
    const {fw,fh}=fieldOf(spec),map=openField(spec,on),found=pick(shelvesOf(spec,fh),map,id)
    if(found?.shelf.key!=='shelves')return 'This always has the same size.'
    const [x,y]=found.row
    return {spec:withMap(spec,swapRow(map,'shelves',found.k,[x,y,tidy(between(wide,80,Math.min(480,fw-20-+x)))])),id}
  },
  remove(spec,on,id){
    const map=openField(spec,on),found=pick(shelvesOf(spec,fieldOf(spec).fh),map,id)
    return found?{spec:withMap(spec,swapRow(map,found.shelf.key,found.k))}:'This is no longer on the map.'
  },
  still:()=>'s.phase=1;s.ex=0;s.ey=0;',
  // In 3D the camera follows the player, who stays at the start here.
  shape:source=>source.replace("let l=s.look,p=s.p;\n  backdrop(","let l=s.look,p={x:s.ex,y:s.ey};\n  backdrop("),
  look(spec,_,x,y){
    const {fw,fh}=fieldOf(spec),u=(x-fw/2)*.025,v=(y-fh/2)*.025
    return spec.camera==='arena3d'?{state:{ex:x,ey:y,jx:0,jy:0},lens:deepLens([u,13.6,v+10.9,u,.3,v-2.2,37],'floor',.025,fw/2,fh/2)}:
      {state:{cx:x-480,cy:y-270,jx:0,jy:0},lens:flatLens(x,y,1)}
  },
}
