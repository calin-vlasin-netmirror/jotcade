import {blend} from '../common'
import {decorAt,decorFigures,round,sceneryChoices} from '../kit'
import {addRow,between,deepLens,flatLens,idOf,intakeRows,itemsOf,numbers,ownMap,pick,plainName,swapRow,tidy,withMap,type Choice,type Done,type MapDesk,type OwnMap,type Row,type Shelf,type Spot} from '../place'
import type {Raw} from '../common'
import type {StorySpec} from './types'
import {zoom} from './views'
import {body,demand,kindOf,roleOf,sites,sizes,type Site} from './world'

// What a person can move, add and take away in the places of a story.
export type StoryMap=OwnMap&{
  /** Where the gates are. What lies behind them follows from the story. */
  gates:Row[];props:Row[];folk:Row[];things:Row[];wells:Row[];dens:Row[]}
export const most={props:46,folk:8,things:22,wells:14,dens:14}
const on2=(row:Row)=>numbers(row,0,3)?row:undefined
/** Reads a place that was changed by hand. A place that lacks somebody the story needs is laid out anew. */
export function cleanStoryMap(spec:StorySpec,raw:Raw,on:number):StoryMap|undefined{
  if(raw.of!==kindOf(spec,on))return
  const {places,people,items,foes,boss}=spec,[w,h]=sizes[places[on].kind],own=spec.figures.map(item=>item.id)
  const inside=(row:Row|undefined,at=1)=>row&&+row[at]>=0&&+row[at]<=w&&+row[at+1]>=0&&+row[at+1]<=h?row:undefined
  const found=(item:number,from:string)=>items[item]?.place===on&&items[item].from===from
  const map:StoryMap={on,of:kindOf(spec,on),
    gates:intakeRows(raw.gates,4,row=>numbers(row,0,2)?inside(row,0):undefined),
    props:intakeRows(raw.props,most.props,d=>d.length===7&&[...own,...decorFigures].includes(String(d[0]))&&[1,2,3,4,6].every(k=>typeof d[k]==='number')&&+d[3]<=4&&+d[4]<=6&&/^#[0-9a-f]{6}$/.test(String(d[5]))?inside(d):undefined),
    folk:intakeRows(raw.folk,most.folk,row=>people[+row[0]]?.place===on?inside(on2(row)):undefined),
    things:intakeRows(raw.things,most.things,row=>found(+row[0],'ground')?inside(on2(row)):undefined),
    wells:intakeRows(raw.wells,most.wells,row=>found(+row[0],'work')?inside(on2(row)):undefined),
    dens:intakeRows(raw.dens,most.dens,row=>(row[0]===-1?boss?.place===on:foes[+row[0]]?.place===on)?inside(on2(row)):undefined)}
  const has=(list:Row[],k:number)=>list.some(row=>row[0]===k)
  const whole=people.every((person,k)=>(person.place===on)===has(map.folk,k))&&map.folk.length===new Set(map.folk.map(row=>row[0])).size&&
    items.every((item,k)=>item.place!==on||(item.from==='ground'?has(map.things,k):item.from!=='work'||has(map.wells,k)))&&
    foes.every((foe,k)=>foe.place!==on||has(map.dens,k))&&(boss?.place===on?map.dens.filter(row=>row[0]===-1).length===1:true)
  return whole?map:undefined
}
/** Puts a changed place over the one that the base laid out. */
export function ownSite(site:Site,map:StoryMap):Site{
  const copy=<T>(list:Row[])=>list.map(row=>[...row]) as T
  return {...site,gates:map.gates.length===site.gates.length?site.gates.map((gate,k)=>[+map.gates[k][0],+map.gates[k][1],...gate.slice(2)] as Site['gates'][number]):site.gates,
    // Drawn from back to front.
    props:copy<Site['props']>(map.props).sort((p,q)=>+p[2]- +q[2]),folk:copy(map.folk),things:copy(map.things),wells:copy(map.wells),dens:copy(map.dens)}
}

const third=(key:string,kind:string,box:Shelf['box'],limit:number,fixed?:Shelf['fixed']):Shelf=>({key,kind:row=>kind+row[0],at:row=>[+row[1],+row[2]],put:(row,x,y)=>[row[0],x,y],box,most:limit,fixed})
const shelves:Shelf[]=[
  {key:'props',kind:()=>'prop',at:d=>[+d[1],+d[2]],put:(d,x,y)=>[d[0],x,y,...d.slice(3)],box:d=>{const r=Math.max(.45,+d[4]*.75);return [-r,-r*1.7,r,r*.4]},most:most.props},
  third('things','item',()=>[-.45,-.5,.45,.45],most.things),
  third('wells','item',()=>[-.75,-1.1,.75,.5],most.wells),
  third('dens','foe',row=>row[0]===-1?[-1.2,-1.9,1.2,.5]:[-.65,-1,.65,.4],most.dens,row=>row[0]===-1),
  third('folk','person',()=>[-.6,-1.1,.6,.4],most.folk,()=>true),
]
/** The place as a map of its own, the same as before until something is changed. */
export function openPlace(spec:StorySpec,on:number):StoryMap{
  const own=ownMap(spec as {maps?:StoryMap[]},on)
  if(own)return own
  const {gates,props,folk,things,wells,dens}=sites(spec)[on]
  return {on,of:kindOf(spec,on),gates:gates.map(([x,y])=>[x,y]),props,folk,things,wells,dens}
}
/** Things that stop a body, as circles. */
const solids=(map:StoryMap):[number,number,number][]=>[...map.props.filter(d=>+d[3]>0).map((d):[number,number,number]=>[+d[1],+d[2],+d[3]]),
  ...map.wells.map((q):[number,number,number]=>[+q[1],+q[2],.5]),...map.folk.map((q):[number,number,number]=>[+q[1],+q[2],.4])]
const step=.4
/** Where one comes out of the gates. */
const arrivals=(map:StoryMap,w:number,h:number)=>map.gates.map((gate):Spot=>[between(+gate[0],1.4,w-1.4),between(+gate[1],1.4,h-1.4)])
/** The first thing that the hero could not walk to, or nothing when everything can be reached. */
export function shut(spec:StorySpec,map:StoryMap,spare=.2):string|undefined{
  const [w,h]=sizes[spec.places[map.on].kind],walls=solids(map),cols=Math.floor((w-.8)/step)+1,rows=Math.floor((h-.8)/step)+1
  const at=(c:number,r:number):Spot=>[.4+c*step,.4+r*step],free=new Uint8Array(cols*rows).fill(1)
  for(const [x,y,r] of walls){
    const far=r+body+spare
    for(let c=Math.max(0,Math.floor((x-far-.4)/step));c<=Math.min(cols-1,Math.ceil((x+far-.4)/step));c++)for(let l=Math.max(0,Math.floor((y-far-.4)/step));l<=Math.min(rows-1,Math.ceil((y+far-.4)/step));l++){
      const [px,py]=at(c,l);if(Math.hypot(px-x,py-y)<far)free[l*cols+c]=0
    }
  }
  const middle:Spot=[w/2,h/2],doors=arrivals(map,w,h)
  const near=(x:number,y:number,far:number)=>{let best=-1,least=far;for(let k=0;k<free.length;k++)if(free[k]){const [px,py]=at(k%cols,Math.floor(k/cols)),d=Math.hypot(px-x,py-y);if(d<least){least=d;best=k}}return best}
  const first=near(...(map.on?doors[0]??middle:middle),1.1)
  if(first<0)return map.on?'the gate':'the middle, where the story starts'
  const seen=new Uint8Array(free.length),line=[first]
  seen[first]=1
  while(line.length){
    const k=line.pop()!,c=k%cols
    for(const n of [c?k-1:-1,c<cols-1?k+1:-1,k-cols,k+cols])if(n>=0&&n<free.length&&free[n]&&!seen[n]){seen[n]=1;line.push(n)}
  }
  const reach=(x:number,y:number,far:number)=>{for(let k=0;k<free.length;k++)if(seen[k]){const [px,py]=at(k%cols,Math.floor(k/cols));if(Math.hypot(px-x,py-y)<far)return true}return false}
  const {people,items,foes,boss}=spec
  if(doors.some(([x,y])=>!reach(x,y,.9)))return 'a gate'
  return map.folk.filter(q=>!reach(+q[1],+q[2],1.35)).map(q=>people[+q[0]].name)[0]??map.things.filter(q=>!reach(+q[1],+q[2],.8)).map(q=>items[+q[0]].name)[0]??
    map.wells.filter(q=>!reach(+q[1],+q[2],1.35)).map(q=>items[+q[0]].name)[0]??map.dens.filter(q=>!reach(+q[1],+q[2],1)).map(q=>+q[0]<0?boss!.name:foes[+q[0]].name)[0]
}
const footOf=(key:string,row:Row)=>key==='props'?+row[3]:key==='wells'?.5:key==='folk'?.4:key==='dens'?.4:.2
/** The nearest place without anything in the way, and never one that shuts somebody in. */
function fit(spec:StorySpec,map:StoryMap,key:string,row:Row,x:number,y:number,k=-1):Row|string{
  const [w,h]=sizes[spec.places[map.on].kind],shelf=shelves.find(item=>item.key===key)!,r=footOf(key,row),edge=Math.max(.5,r+.1),{put}=shelf
  x=between(x,edge,w-edge);y=between(y,edge,h-edge)
  // Scenery may touch scenery, so that woods and walls can grow. People and things keep their room.
  const others=shelves.flatMap(one=>(map[one.key] as Row[]).flatMap((item,n):[number,number,number][]=>one.key===key&&n===k||key==='props'&&(one.key==='props'||!r)||one.key==='props'&&!item[3]?[]:[[...one.at(item),footOf(one.key,item)]]))
  // Nobody is pushed back through a gate by what stands behind it, and the story starts on free ground.
  const kept:Spot[]=[...arrivals(map,w,h),...map.on?[]:[[w/2,h/2] as Spot]]
  const apart=(px:number,py:number)=>others.every(([a,b,far])=>Math.hypot(a-px,b-py)>=far+r+.12)&&
    (!r||map.gates.every(gate=>Math.hypot(+gate[0]-px,+gate[1]-py)>=r+1.25)&&kept.every(([a,b])=>Math.hypot(a-px,b-py)>=r+body+.5))
  for(let ring=0;ring<=12;ring++)for(let n=0,count=ring?ring*7:1;n<count;n++){
    const a=n/count*6.2832,px=tidy(x+Math.cos(a)*ring*.25),py=tidy(y+Math.sin(a)*ring*.25)
    if(px<edge||px>w-edge||py<edge||py>h-edge||!apart(px,py))continue
    return put(row,px,py)
  }
  return 'There is no room here.'
}
const placed=(spec:StorySpec,map:StoryMap):string|undefined=>{const lost=shut(spec,map);return lost&&'This would close the way to '+lost+'.'}
/** Scenery that the story uses, this place first. */
const sceneryOf=(spec:StorySpec,on:number)=>{
  const flat=spec.view==='2d',own=spec.figures.map(item=>item.id)
  return sceneryChoices([...spec.places[on].decor,...spec.places.flatMap(place=>place.decor)],flat,kind=>!flat||own.includes(kind)?kind:roleOf(spec,kind).big?'house':decorAt(kind,true,0)[0])
}
function model(spec:StorySpec,on:number,kind:string,count:number):[key:string,row:Row]|undefined{
  const n=+kind.replace(/^\D+/,''),flat=spec.view==='2d',place=spec.places[on]
  if(kind.startsWith('prop')){
    const figure=sceneryOf(spec,on)[n]?.kind
    if(!figure)return
    const role=roleOf(spec,figure),[shown,turn]=role.own?[figure,0]:decorAt(figure,flat&&figure!=='house',round(count*2.4%6.2,1)),scale=1+(count%3-1)*.1
    return ['props',[flat&&role.big?'house':shown,0,0,round(role.foot*scale),round(role.size*scale),role.big||flat?blend(place.pattern,['#4f9d4a','#d8c07a','#7fb7d6'][count%3],role.big?.25:.45):role.own?place.border:'#ffffff',turn]]
  }
  if(kind.startsWith('item')&&spec.items[n]?.place===on)return spec.items[n].from==='ground'?['things',[n,0,0]]:spec.items[n].from==='work'?['wells',[n,0,0]]:undefined
  if(kind.startsWith('foe')&&spec.foes[n]?.place===on)return ['dens',[n,0,0]]
}
const label=(spec:StorySpec)=>(kind:string,row:Row)=>{
  const n=+row[0]
  return kind.startsWith('person')?spec.people[n].name:kind.startsWith('item')?spec.items[n].name:kind.startsWith('foe')?n<0?spec.boss!.name:spec.foes[n].name:plainName(String(row[0]))
}

/** One more thing in the place. */
function lay(spec:StorySpec,map:StoryMap,key:string,row:Row,x:number,y:number):Done<StorySpec>|string{
  const list=map[key] as Row[]
  if(list.length>=shelves.find(item=>item.key===key)!.most)return 'There is no room for more of these in one place.'
  const next=fit(spec,map,key,row,x,y)
  if(typeof next==='string')return next
  const grown=addRow(map,key,next)
  return placed(spec,grown)??{spec:withMap(spec,grown),id:idOf(key,list.length)}
}
export const storyDesk:MapDesk<StorySpec>={
  names:spec=>spec.places.map(place=>place.name),
  sheet(spec,on){const [w,h]=sizes[spec.places[on].kind];return {x0:-2,y0:-2,x1:w+2,y1:h+2,step:.3,items:itemsOf(shelves,openPlace(spec,on),label(spec))}},
  choices(spec,on){
    const {items,foes}=spec
    return [...sceneryOf(spec,on).map(({kind,more},k):Choice=>({kind:'prop'+k,label:plainName(kind),more})),...items.flatMap((item,k):Choice[]=>item.place===on&&(item.from==='ground'||item.from==='work')?[{kind:'item'+k,label:item.name}]:[]),
      ...foes.flatMap((foe,k):Choice[]=>foe.place===on?[{kind:'foe'+k,label:foe.name}]:[])]
  },
  move(spec,on,id,x,y){
    const map=openPlace(spec,on),found=pick(shelves,map,id)
    if(!found)return 'This is no longer on the map.'
    const {shelf:{key},row,k}=found,next=fit(spec,map,key,row,x,y,k)
    if(typeof next==='string')return next
    const moved=swapRow(map,key,k,next)
    return placed(spec,moved)??{spec:withMap(spec,moved),id}
  },
  add(spec,on,kind,x,y){
    const map=openPlace(spec,on),made=model(spec,on,kind,map.props.length)
    if(!made)return 'This place has no such thing.'
    return lay(spec,map,made[0],made[1],x,y)
  },
  copy(spec,on,id,x,y){
    const map=openPlace(spec,on),found=pick(shelves,map,id)
    if(!found)return 'This is no longer on the map.'
    return found.shelf.fixed?.(found.row)?'There is only one of them.':lay(spec,map,found.shelf.key,found.row,x,y)
  },
  remove(spec,on,id){
    const map=openPlace(spec,on),found=pick(shelves,map,id)
    if(!found)return 'This is no longer on the map.'
    const {shelf:{key,fixed},row,k}=found,list=map[key] as Row[],same=list.filter(item=>item[0]===row[0]).length
    if(fixed?.(row))return 'The story needs '+label(spec)(key==='folk'?'person':'foe',row)+'. You can move them.'
    // What does not grow back must stay often enough for the quests.
    if(key==='things'&&same<=Math.max(1,demand(spec,+row[0])>1?2:1)||key!=='props'&&same<=1)return 'The story needs this one. You can move it.'
    return {spec:withMap(spec,swapRow(map,key,k))}
  },
  flaw(spec,on){const lost=shut(spec,openPlace(spec,on));return lost&&'Nothing leads to '+lost+'.'},
  still(spec,on){
    const boss=spec.boss?.place===on
    return `s.phase=1;enter(${on},-1);s.p.safe=90;s.goal.on=0;${spec.pal?'s.pal.x=-90;s.pal.y=-90;':''}${boss?'for(let d of s.at.dens)if(d[0]<0)s.foes.push({n:-1,den:0,x:d[1],y:d[2],x0:d[1],y0:d[2],r:1.15,hp:1,max:1,face:-1,a:3.14,t:0,act:0,kx:0,ky:0,flash:0,born:0,late:0});':''}`
  },
  look(spec,_,x,y){
    return {state:{cx:x,cy:y,shake:0},lens:spec.view==='2d'?flatLens(x,y,zoom,480,280):deepLens([x,11.3,y+9.7,x,.3,y-1,37],'floor')}
  },
}
