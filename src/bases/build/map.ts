import {blend,type Raw} from '../common'
import {libraryNature,spriteFigures} from '../action/figures'
import {decorAt,sceneryChoices} from '../kit'
import {addRow,deepLens,flatLens,idOf,intakeRows,itemsOf,namedIn,numbers,ownMap,pick,plainName,swapRow,withMap,type Choice,type Done,type MapDesk,type OwnMap,type Row,type Shelf} from '../place'
import {cols,diceOf,layout,lines} from './maps'
import type {BuildSpec} from './types'
import {eye,plane} from './views'

// What a person can move, add and take away on the field of a strategy game:
// scenery, where nothing can be built, and rich ground. The ways stay, because
// their shape is a choice in the chat.
export type GroundMap=OwnMap&{
  /** [figure, x, y, size, color], in the middle of a field */
  decor:Row[];
  /** [x, y] */
  rich:Row[]}
/** The most that a person can add. A field may come with a little more. */
const most={decor:20,rich:18},scenery=[...spriteFigures,...libraryNature]
const makers=(spec:BuildSpec)=>spec.buildings.some(({role})=>role==='maker')
const inside=(x:unknown,y:unknown)=>typeof x==='number'&&typeof y==='number'&&x%1===.5&&y%1===.5&&x>0&&y>0&&x<cols&&y<lines
const cell=(x:number,y:number)=>Math.floor(y)*cols+Math.floor(x)
/** The field before anything lies on it: ways and the core. */
const bare=(spec:BuildSpec,named=ownMap(spec,0)?.named??diceOf(spec))=>layout({...spec,maps:[{on:0,of:'',named,decor:[],rich:[]}]})
export function cleanGroundMap(spec:BuildSpec,raw:Raw,on:number):GroundMap|undefined{
  const named=namedIn(raw),{cells}=bare(spec,named),taken=new Set<number>(),lone=(x:number,y:number)=>{const c=cell(x,y);if(cells[c]||taken.has(c))return false;taken.add(c);return true}
  const map:GroundMap={on,of:'field',named,decor:intakeRows(raw.decor,30,d=>d.length===5&&scenery.includes(String(d[0]))&&inside(d[1],d[2])&&+d[3]>=20&&+d[3]<=70&&/^#[0-9a-f]{6}$/.test(String(d[4]))&&lone(+d[1],+d[2])?d:undefined),
    rich:intakeRows(raw.rich,40,b=>makers(spec)&&numbers(b,0,2)&&inside(b[0],b[1])&&lone(+b[0],+b[1])?b:undefined)}
  return reaches(spec,map)?map:undefined
}
export function openGround(spec:BuildSpec):GroundMap{
  const own=ownMap(spec,0)
  if(own)return own
  const {decor,cells}=layout(spec)
  return {on:0,of:'field',named:diceOf(spec),decor:decor.map(({k,x,y,z,c})=>[k,x,y,z,c]),rich:cells.flatMap((kind,k)=>kind===3?[[k%cols+.5,Math.floor(k/cols)+.5]]:[])}
}
/** On an open field the enemies look for their own way, so one must be left. */
function reaches(spec:BuildSpec,map:GroundMap){
  if(spec.map.shape!=='open')return true
  const {gates,core}=bare(spec,map.named),shut=new Set(map.decor.map(d=>cell(+d[1],+d[2]))),seen=new Set([core]),list=[core]
  for(const c of list){
    const x=c%cols
    for(const n of [x?c-1:-1,x<cols-1?c+1:-1,c-cols,c+cols])if(n>=0&&n<cols*lines&&!seen.has(n)&&!shut.has(n)){seen.add(n);list.push(n)}
  }
  return gates.every(gate=>seen.has(gate))
}
const shelves:Shelf[]=[
  {key:'rich',kind:()=>'rich',at:b=>[+b[0],+b[1]],put:(_,x,y)=>[x,y],box:()=>[-.45,-.45,.45,.45],most:most.rich},
  {key:'decor',kind:()=>'decor',at:d=>[+d[1],+d[2]],put:(d,x,y)=>[d[0],x,y,...d.slice(3)],box:()=>[-.45,-.6,.45,.45],most:most.decor},
]
/** The nearest free field. */
function fit(spec:BuildSpec,map:GroundMap,key:'decor'|'rich',row:Row,x:number,y:number,k=-1):Row|string{
  const {cells}=bare(spec),taken=new Set<number>()
  for(const name of ['decor','rich'] as const)map[name].forEach((item,n)=>{if(name!==key||n!==k){const [a,b]=name==='decor'?[item[1],item[2]]:item;taken.add(cell(+a,+b))}})
  const spots=cells.flatMap((kind,c)=>kind||taken.has(c)?[]:[[c%cols+.5,Math.floor(c/cols)+.5]]).map(([a,b])=>({a,b,far:Math.hypot(a-x,b-y)})).sort((p,q)=>p.far-q.far||p.b-q.b||p.a-q.a)
  for(const {a,b} of spots.slice(0,12)){
    const next=shelves.find(item=>item.key===key)!.put(row,a,b)
    if(key==='rich'||reaches(spec,k<0?addRow(map,key,next):swapRow(map,key,k,next)))return next
  }
  return spots.length?'The enemies need a way to the middle.':'There is no room here.'
}
const kindsOf=(spec:BuildSpec)=>sceneryChoices(spec.map.decor,spec.view==='2d').filter(({kind})=>scenery.includes(kind))
function lay(spec:BuildSpec,map:GroundMap,key:'decor'|'rich',row:Row,x:number,y:number):Done<BuildSpec>|string{
  if(map[key].length>=most[key])return 'There is no room for more of these on the field.'
  const next=fit(spec,map,key,row,x,y)
  return typeof next==='string'?next:{spec:withMap(spec,addRow(map,key,next)),id:idOf(key,map[key].length)}
}
const gone='This is no longer on the map.'
export const buildDesk:MapDesk<BuildSpec>={
  names:()=>['The field'],
  sheet:spec=>({x0:0,y0:0,x1:cols,y1:lines,step:1,whole:true,items:itemsOf(shelves,openGround(spec),(kind,row)=>kind==='rich'?spec.map.richName:plainName(String(row[0])))}),
  choices:spec=>[...makers(spec)?[{kind:'rich',label:spec.map.richName}]:[],...kindsOf(spec).map(({kind,more},k):Choice=>({kind:'decor'+k,label:plainName(kind),more}))],
  move(spec,_,id,x,y){
    const map=openGround(spec),found=pick(shelves,map,id)
    if(!found)return gone
    const key=found.shelf.key as 'decor',next=fit(spec,map,key,found.row,x,y,found.k)
    return typeof next==='string'?next:{spec:withMap(spec,swapRow(map,key,found.k,next)),id}
  },
  add(spec,_,kind,x,y){
    const map=openGround(spec),n=+kind.slice(5),figure=kind.startsWith('decor')?kindsOf(spec)[n]?.kind:undefined
    if(kind==='rich'&&makers(spec))return lay(spec,map,'rich',[0,0],x,y)
    if(!figure)return 'This game has no such thing.'
    return lay(spec,map,'decor',[decorAt(figure,spec.view==='2d',0)[0],0,0,46,blend(spec.map.pattern,n%2?spec.look.accent:spec.look.good,.35)],x,y)
  },
  copy(spec,_,id,x,y){
    const map=openGround(spec),found=pick(shelves,map,id)
    return found?lay(spec,map,found.shelf.key as 'decor',found.row,x,y):gone
  },
  remove(spec,_,id){
    const map=openGround(spec),found=pick(shelves,map,id)
    return found?{spec:withMap(spec,swapRow(map,found.shelf.key,found.k))}:gone
  },
  still:()=>'s.phase=1;s.cur=-9;s.px=-1;s.py=-1;',
  look:({view})=>({state:{},lens:view==='2d'?flatLens(0,0,plane.size,plane.x,plane.y):deepLens([...eye,eye[0],0,eye[2]-eye[1]*.45399/.89101,36],'floor',1,7.5,4.5)}),
}
