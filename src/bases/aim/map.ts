import {blend,type Raw} from '../common'
import {decorAt,decorFigures,round,sceneryChoices} from '../kit'
import {addRow,between,deepLens,flatLens,idOf,intakeRows,itemsOf,numbers,ownMap,pick,plainName,swapRow,withMap,type Box,type Choice,type Done,type Item,type MapDesk,type OwnMap,type Row,type Shelf} from '../place'
import {field,laidOut} from './stages'
import {forces,lane,upright,type AimSpec} from './types'

// What a person can move, add and take away in one stage: walls, sand and
// water, targets, buildings, balls, and where the throws start.
export type StageMap=OwnMap&{
  /** One row: where the throws start. */
  ball:Row[]
  /** The rest is as in `Stage`. */
  walls:Row[];zones:Row[];marks:Row[];things:Row[];balls:Row[];decor:Row[]}
type Key='ball'|'walls'|'zones'|'marks'|'things'|'balls'|'decor'
const keys:Key[]=['ball','walls','zones','marks','things','balls','decor']
/** So many that every moment of the game can still be worked out in time. */
const mostOf=({goal}:AimSpec):Record<Key,number>=>({ball:1,marks:6,decor:14,things:18,walls:({topple:4,golf:16,pocket:8,pins:5,slide:6} as Record<string,number>)[goal]??9,zones:goal==='golf'?8:4,balls:goal==='pocket'?10:goal==='pins'?14:5})
const counts:Record<Exclude<Key,'decor'>,number>={ball:2,walls:9,zones:7,marks:8,things:6,balls:5}
export const openStage=(spec:AimSpec,on:number):StageMap=>{
  const own=ownMap(spec,on)
  if(own)return own
  const {ball,walls,zones,marks,things,balls,decor}=laidOut(spec,on)
  return {on,of:spec.goal,ball:[ball],walls,zones,marks,things,balls,decor}
}
export function cleanStageMap(spec:AimSpec,raw:Raw,on:number):StageMap|undefined{
  const {goal}=spec,known=[...spec.figures.map(item=>item.id),...decorFigures],open=goal==='topple'||goal==='hoop'||goal==='targets',whole=(v:unknown,a:number,b:number)=>Number.isInteger(v)&&+(v as number)>=a&&+(v as number)<=b
  const good=(key:Exclude<Key,'decor'>,row:Row)=>{
    if(!numbers(row,0,counts[key]))return false
    if(key==='ball')return true
    if(key==='walls')return whole(row[0],0,3)&&+row[3]>0&&+row[4]>0
    if(key==='zones')return !open&&whole(row[0],1,4)&&+row[3]>0&&+row[4]>0
    if(key==='marks')return goal!=='topple'&&goal!=='pins'&&whole(row[0],0,spec.marks.length-1)&&+row[3]>0
    if(key==='things')return goal==='topple'&&whole(row[0],0,3)&&whole(row[5],0,spec.marks.length-1)&&+row[3]>0&&+row[4]>0
    return ((goal==='pins'||goal==='pocket')&&row[0]===1||goal==='slide'&&!!spec.rival&&row[0]===2)&&whole(row[4],0,spec.marks.length-1)&&+row[3]>0
  }
  if(raw.of!==goal)return
  const map={on,of:goal} as StageMap
  for(const key of keys)map[key]=intakeRows(raw[key],22,row=>key==='decor'?open&&row.length===6&&known.includes(String(row[0]))&&[1,2,3,5].every(k=>typeof row[k]==='number')&&+row[3]>=.5&&+row[3]<=4&&/^#[0-9a-f]{6}$/.test(String(row[4]))?row:undefined:good(key,row)?row:undefined)
  // Without a start or a goal nobody can play the stage, so the base lays it out again.
  const enough=goal==='topple'?map.things.some(b=>b[0]===0):goal==='pins'||goal==='pocket'?map.balls.length>0:map.marks.length===1||goal==='targets'&&map.marks.length>0
  return map.ball.length&&enough&&(goal!=='pocket'||map.marks.length>0)?map:undefined
}

const names:Record<string,string>={start:'Starting point',wall:'Wall',bar:'Long wall',mover:'Moving wall',bumper:'Bumper',sand:'Sand',water:'Water',ice:'Ice',slope:'Slope',wood:'Wooden post',beam:'Wooden beam',stone:'Stone block',glass:'Glass pane',hole:'Hole',circle:'Circle',basket:'Basket'}
const zoneNames=['','sand','water','ice','slope']
/** The frame of a table and the ground of a side view are not for people. */
const frame=({goal}:AimSpec,b:Row)=>b[0]===3||(goal==='hoop'||goal==='targets')&&+b[2]>0||(goal==='golf'||goal==='pocket')&&(Math.abs(Math.abs(+b[1]-field.x)-field.w)<.01||Math.abs(Math.abs(+b[2]-field.y)-field.h)<.01)
const half=(w:unknown,h:unknown=w):Box=>[-w!,-h!,+w!,+h!]
function shelvesOf(spec:AimSpec):Shelf[]{
  const {goal}=spec,most=mostOf(spec),moved=(b:Row,x:number,y:number)=>[b[0],x,y,...b.slice(3)],at=(b:Row):[number,number]=>[+b[1],+b[2]],large=(b:Row)=>Math.max(+b[3],+b[4])*2,r=forces(spec).r
  return [
    {key:'decor',kind:()=>'decor',at:d=>[+d[1],0],put:(d,x)=>[d[0],x,...d.slice(2)],box:d=>[-d[3]/2,-d[3]*.94,+d[3]/2,0],most:most.decor},
    {key:'zones',kind:b=>zoneNames[+b[0]],at,put:moved,box:b=>half(b[3],b[4]),wide:b=>({now:+b[3]*2,from:1.2,to:5,by:.2}),most:most.zones},
    {key:'walls',kind:b=>b[0]===2?'bumper':b[0]===1?'mover':+b[3]>+b[4]?'bar':'wall',at,put:moved,box:b=>half(b[3],b[4]),hidden:b=>frame(spec,b),path:b=>b[5]||b[6]?[+b[5],+b[6]]:undefined,
      wide:b=>b[0]?undefined:{now:large(b),from:1,to:goal==='golf'||goal==='pocket'?8:6,by:.2},most:most.walls},
    {key:'marks',kind:b=>goal==='golf'?'hole':goal==='slide'?'circle':goal==='hoop'?'basket':'mark'+b[0],at,put:moved,box:b=>half(b[3]),hidden:()=>goal==='pocket',path:b=>b[4]||b[5]?[+b[4],+b[5]]:undefined,most:most.marks},
    {key:'things',kind:b=>b[0]===0?'mark'+b[5]:b[0]===2?'stone':b[0]===3?'glass':+b[3]>+b[4]?'beam':'wood',at,put:moved,box:b=>half(+b[3]/2,+b[4]/2),most:most.things},
    {key:'balls',kind:b=>b[0]===2?'rival':'mark'+b[4],at,put:moved,box:b=>half(b[3]),most:most.balls},
    {key:'ball',kind:()=>'start',at:b=>[+b[0],+b[1]],put:(_,x,y)=>[x,y],box:()=>half(Math.max(.4,r)),fixed:()=>true,most:1},
  ]
}

/** How much of the field from above belongs to the game. */
const deep=({goal}:AimSpec)=>goal==='pins'?2.75:goal==='slide'?5:field.h-.45
const eps=.004
/** What stands on nothing falls down, and nothing stands inside something else. */
function settle(things:Row[]):Row[]{
  const order=things.map((b,k)=>({b,k,low:+b[2]+ +b[4]/2})).sort((p,q)=>q.low-p.low||p.k-q.k),out=[...things],done:Row[]=[]
  for(const {b,k} of order){
    let floor=0
    for(const q of done)if(Math.abs(+q[1]-+b[1])<(+q[3]+ +b[3])/2-.02)floor=Math.min(floor,+q[2]-+q[4]/2)
    const next=[b[0],b[1],round(floor-+b[4]/2,3),...b.slice(3)]
    out[k]=next;done.push(next)
  }
  return out
}
type Solid={x:number;y:number;w:number;h:number}
const solidsOf=(list:Row[],skip=-1):Solid[]=>list.flatMap((b,k)=>k===skip?[]:[{x:+b[1],y:+b[2],w:+b[3]+Math.abs(+b[5]),h:+b[4]+Math.abs(+b[6])}])
/** Puts one row of a list where it can be. The answer is the whole stage, because buildings fall and a basket takes its rim along. */
function put(spec:AimSpec,map:StageMap,key:Key,k:number,x:number,y:number):StageMap|string{
  const {goal}=spec,{r}=forces(spec),shelf=shelvesOf(spec).find(item=>item.key===key)!,row=map[key][k],to=(nx:number,ny:number)=>swapRow(map,key,k,shelf.put(row,round(nx,2),round(ny,3))),[sx,sy]=map.ball[0].map(Number)
  if(upright(spec)){
    if(key==='decor')return to(between(x,.6,23.4),0)
    if(key==='ball')return to(between(x,1.8,5.4),between(y,-4.4,-1.4))
    if(key==='walls'){
      const h=+row[4],w=+row[3],clear=(at:number)=>map.things.every(b=>Math.abs(+b[1]-at)>+b[3]/2+w+.1)&&map.walls.every((b,n)=>n===k||frame(spec,b)||Math.abs(+b[1]-at)>+b[3]+w)&&map.marks.every(m=>+m[2]+ +m[3]+Math.abs(+m[5])<-h*2||Math.abs(+m[1]-at)>+m[3]+Math.abs(+m[4])+w+.2)
      for(let n=0;n<70;n++)for(const side of [1,-1]){const at=between(x,6.4,22.4)+n*.25*side;if(at>=6.4&&at<=22.6&&clear(at))return to(at,-h)}
      return 'There is no room here.'
    }
    if(key==='marks'){
      const e=+row[3],ax=Math.abs(+row[4]),ay=Math.abs(+row[5]),hoop=goal==='hoop'
      const left=hoop?9:7,at=(px:number,py:number)=>map.marks.every((m,n)=>n===k||Math.hypot(+m[1]-px,+m[2]-py)>+m[3]+e+.1)&&map.walls.every(b=>frame(spec,b)||Math.abs(+b[1]-px)>+b[3]+e+ax+.1||-b[4]*2>py+e+ay+.1)
      for(let ring=0;ring<=16;ring++)for(let n=0,count=ring?ring*6:1;n<count;n++){
        const a=n/count*6.2832,px=round(between(x,left+ax,22.2-ax)+Math.cos(a)*ring*.3,2),py=round(between(y,(hoop?-7.8:-9.6)+ay,(hoop?-2.6:-1.2)-ay)+Math.sin(a)*ring*.3,2)
        if(px<left+ax-.01||px>22.21-ax||py<(hoop?-7.8:-9.6)+ay-.01||py>(hoop?-2.6:-1.2)-ay+.01||!at(px,py))continue
        const next=to(px,py)
        // The rim and the board belong to the basket.
        return hoop?{...next,walls:next.walls.map(b=>b[0]===3?[b[0],round(+b[1]+px-+row[1],3),round(+b[2]+py-+row[2],3),...b.slice(3)]:b)}:next
      }
      return 'There is no room here.'
    }
    // A part of a building lies on what is below it.
    const w=+row[3],h=+row[4],px=round(between(x,sx+4.6,23-w/2),2),others=map.things.filter((_,n)=>n!==k)
    if(map.walls.some(b=>Math.abs(+b[1]-px)<+b[3]+w/2+.05))return 'A wall stands here.'
    const floors=[0,...others.filter(b=>Math.abs(+b[1]-px)<(+b[3]+w)/2-.02).map(b=>+b[2]-+b[4]/2)].filter(low=>low-h>=-9.5&&others.every(b=>Math.abs(+b[1]-px)>=(+b[3]+w)/2-.02||low<=+b[2]-+b[4]/2+eps||low-h>=+b[2]+ +b[4]/2-eps))
    if(!floors.length)return 'There is no room here.'
    const low=floors.sort((a,b)=>Math.abs(a-h/2-y)-Math.abs(b-h/2-y))[0],next=to(px,low-h/2)
    return {...next,things:settle(next.things)}
  }
  // From above: everything stays inside the frame and off what it must not cover.
  const size=key==='ball'?r:key==='marks'||key==='balls'?+row[3]:0,w=size||+row[3],h=size||+row[4],ax=key==='walls'?Math.abs(+row[5]):0,ay=key==='walls'?Math.abs(+row[6]):0,tall=deep(spec)
  const spots:[number,number,number][]=[]
  const walls=solidsOf(map.walls,key==='walls'?k:-1),zones=map.zones.filter((_,n)=>key!=='zones'||n!==k)
  if(key==='walls'||key==='zones'&&row[0]===2)spots.push([sx,sy,r+.35],...(goal==='golf'?map.marks.map((m):[number,number,number]=>[+m[1],+m[2],+m[3]+.4]):[]))
  if(key==='walls')spots.push(...map.balls.map((q):[number,number,number]=>[+q[1],+q[2],+q[3]+.06]))
  if(key==='ball'&&goal==='golf'||key==='marks')spots.push(key==='ball'?[+map.marks[0][1],+map.marks[0][2],2.4]:[sx,sy,2.4])
  if(key==='ball'||key==='balls')spots.push(...map.balls.flatMap((q,n):[number,number,number][]=>key==='balls'&&n===k?[]:[[+q[1],+q[2],+q[3]+.03]]))
  if(key==='balls')spots.push([sx,sy,r+1],...(goal==='pocket'?map.marks.map((m):[number,number,number]=>[+m[1],+m[2],+m[3]+.2]):[]))
  const x0=lane(spec)?key==='ball'?2.6:key==='marks'?11:6:field.x-field.w+.5,x1=lane(spec)?key==='ball'?2.6:23:field.x+field.w-.5
  const fits=(px:number,py:number)=>px-w-ax>=Math.min(x0,px)-.001&&px>=x0-.001&&px+w+ax<=x1+.6&&py-h-ay>=field.y-tall-.001&&py+h+ay<=field.y+tall+.001&&(lane(spec)||px-w-ax>=x0-.06)&&
    spots.every(([u,v,far])=>size?Math.hypot(px-u,py-v)>=far+size:Math.max(Math.abs(px-u)-w-ax,0)**2+Math.max(Math.abs(py-v)-h-ay,0)**2>=far*far)&&
    (!size||walls.every(b=>Math.max(Math.abs(px-b.x)-b.w,0)**2+Math.max(Math.abs(py-b.y)-b.h,0)**2>=(size+.04)**2)&&(key==='balls'||zones.every(z=>z[0]!==2||Math.abs(px-+z[1])>+z[3]+size||Math.abs(py-+z[2])>+z[4]+size)))
  const bx=between(x,x0,x1),by=between(y,field.y-tall,field.y+tall)
  for(let ring=0;ring<=34;ring++)for(let n=0,count=ring?ring*8:1;n<count;n++){
    const a=n/count*6.2832,px=round(bx+Math.cos(a)*ring*.2,2),py=round(by+Math.sin(a)*ring*.2,2)
    if(fits(px,py))return to(px,py)
  }
  return 'There is no room here.'
}
/** Whether a rolling ball can get from the start to the hole. */
function open(spec:AimSpec,map:StageMap){
  const cell=.3,cols=Math.floor(field.w*2/cell),rows=Math.floor(field.h*2/cell),left=field.x-field.w,top=field.y-field.h,{r}=forces(spec),walls=solidsOf(map.walls.filter(b=>b[0]!==1))
  const at=(x:number,y:number)=>between(Math.floor((y-top)/cell),0,rows-1)*cols+between(Math.floor((x-left)/cell),0,cols-1)
  const shut=(k:number)=>{const x=left+(k%cols+.5)*cell,y=top+(Math.floor(k/cols)+.5)*cell;return walls.some(b=>Math.abs(x-b.x)<b.w+r&&Math.abs(y-b.y)<b.h+r)||map.zones.some(z=>z[0]===2&&Math.abs(x-+z[1])<+z[3]&&Math.abs(y-+z[2])<+z[4])}
  const first=at(+map.ball[0][0],+map.ball[0][1]),goal=at(+map.marks[0][1],+map.marks[0][2]),seen=new Set([first])
  for(const k of seen){
    if(k===goal)return true
    const x=k%cols
    for(const n of [x?k-1:-1,x<cols-1?k+1:-1,k-cols,k+cols])if(n>=0&&n<cols*rows&&(n===goal||!shut(n)))seen.add(n)
  }
  return false
}

const scenery=(spec:AimSpec)=>upright(spec)?sceneryChoices(spec.world.decor,spec.view==='2d'):[]
const label=(spec:AimSpec,kind:string,row?:Row)=>names[kind]??(kind==='rival'?spec.rival!.name:kind.startsWith('mark')?spec.marks[+kind.slice(4)].name:plainName(String(row?.[0]??kind)))
/** The last thing that a stage asks for has to stay. */
const last=({goal}:AimSpec,map:StageMap,key:string,row:Row)=>key==='marks'?map.marks.length<2||goal!=='targets':key==='things'?row[0]===0&&map.things.filter(b=>b[0]===0).length<2:key==='balls'&&row[0]===1&&map.balls.length<2
function fresh(spec:AimSpec,map:StageMap,kind:string):[Key,Row]|undefined{
  const {goal,tune,view,world,look}=spec,flat=view==='2d',up=upright(spec),pace=tune.moves/100,{r}=forces(spec),mark=/^mark(\d)$/.exec(kind)?.[1],n=Number(mark)
  if(kind.startsWith('decor')){
    const k=+kind.slice(5),figure=scenery(spec)[k]?.kind
    if(!figure)return
    const [name,turn]=decorAt(figure,flat,2)
    return ['decor',[name,0,0,2,blend(world.pattern,[world.top,look.good,look.accent][k%3],.5),turn]]
  }
  if(mark!==undefined&&spec.marks[n]){
    if(goal==='topple')return ['things',[0,0,0,.95,.95,n]]
    if(goal==='targets')return ['marks',[n,0,0,round(.85*tune.size/100,3),0,0,0,0]]
    if(goal==='pins')return ['balls',[1,0,0,.3,n]]
    if(goal==='pocket')return ['balls',[1,0,0,r,n]]
    return
  }
  if(!offered(spec).includes(kind))return
  if(kind==='rider')return ['marks',[map.marks.length%spec.marks.length,0,0,round(.85*tune.size/100,3),0,1.1,round(.03*pace,4),1]]
  if(kind==='rival')return ['balls',[2,0,0,r,0]]
  if(kind==='wood')return ['things',[1,0,0,.42,1.7,0]]
  if(kind==='beam')return ['things',[1,0,0,3,.4,0]]
  if(kind==='stone')return ['things',[2,0,0,1.3,1.15,0]]
  if(kind==='glass')return ['things',[3,0,0,.32,1.9,0]]
  if(kind==='wall')return ['walls',up?[0,0,0,.4,1.3,0,0,0,0]:[0,0,0,.35,1.6,0,0,0,0]]
  if(kind==='bar')return ['walls',[0,0,0,1.6,.35,0,0,0,0]]
  if(kind==='mover')return ['walls',goal==='pins'?[1,0,0,.3,.6,0,1.5,round(.04*pace,4),0]:[1,0,0,.3,.95,0,1.6,round(.05*pace,4),0]]
  if(kind==='bumper')return ['walls',goal==='golf'||goal==='pocket'?[2,0,0,.6,.6,0,0,0,0]:[2,0,0,.45,.45,0,0,0,0]]
  const k=zoneNames.indexOf(kind)
  return k>0?['zones',[k,0,0,1.3,1,0,k===4?goal==='golf'?.0036:.002:0]]:undefined
}
const offered=({goal,rival}:AimSpec):string[]=>({topple:['wood','beam','stone','glass','wall'],hoop:['wall'],targets:['rider','wall'],golf:['wall','bar','mover','bumper','sand','water','ice','slope'],
  slide:['bumper','sand','slope',...rival?['rival']:[]],pins:['mover','bumper','slope'],pocket:['bumper','sand','ice']})[goal]
function lay(spec:AimSpec,map:StageMap,key:Key,row:Row,x:number,y:number):Done<AimSpec>|string{
  if(map[key].length>=mostOf(spec)[key]||spec.goal==='topple'&&key!=='decor'&&map.things.length+map.walls.length>18)return 'There is no room for more of these in this stage.'
  const next=put(spec,addRow(map,key,row),key,map[key].length,x,y)
  return typeof next==='string'?next:{spec:withMap(spec,next),id:idOf(key,map[key].length)}
}
const gone='This is no longer on the map.'
export const aimDesk:MapDesk<AimSpec>={
  names:({levels})=>Array.from({length:levels},(_,k)=>'Stage '+(k+1)),
  sheet(spec,on){
    const up=upright(spec),map=openStage(spec,on)
    return {x0:0,y0:up?-11.4:field.y-field.h-.6,x1:24,y1:up?1:field.y+field.h+.6,step:.2,whole:true,items:itemsOf(shelvesOf(spec),map,(kind,row)=>label(spec,kind,row)).map((item):Item=>{
      const [key,k]=item.id.split(':')
      return last(spec,map,key,(map[key] as Row[])[+k])?{...item,fixed:true}:item
    })}
  },
  choices(spec){
    const {goal,marks}=spec,targets=goal==='topple'||goal==='targets'||goal==='pins'||goal==='pocket'
    return [...targets?marks.map(({name},k):Choice=>({kind:'mark'+k,label:name})):[],...offered(spec).map((kind):Choice=>({kind,label:kind==='rider'?'Moving target':label(spec,kind)})),
      ...scenery(spec).map(({kind,more},k):Choice=>({kind:'decor'+k,label:plainName(kind),more}))]
  },
  move(spec,on,id,x,y){
    const map=openStage(spec,on),found=pick(shelvesOf(spec),map,id)
    if(!found)return gone
    const next=put(spec,map,found.shelf.key as Key,found.k,x,y)
    return typeof next==='string'?next:{spec:withMap(spec,next),id}
  },
  add(spec,on,kind,x,y){
    const map=openStage(spec,on),made=fresh(spec,map,kind)
    return made?lay(spec,map,made[0],made[1],x,y):'This game has no such thing.'
  },
  copy(spec,on,id,x,y){
    const map=openStage(spec,on),found=pick(shelvesOf(spec),map,id)
    return !found?gone:found.shelf.key==='ball'||found.shelf.key==='marks'&&spec.goal!=='targets'?'A stage has only one of these.':lay(spec,map,found.shelf.key as Key,found.row,x,y)
  },
  stretch(spec,on,id,wide){
    const map=openStage(spec,on),found=pick(shelvesOf(spec),map,id),span=found?.shelf.wide?.(found.row)
    if(!found||!span)return 'This always has the same size.'
    const {row,k}=found,key=found.shelf.key as Key,size=round(between(wide,span.from,span.to)/2,2),tall=key==='walls'&&+row[4]>=+row[3],next=[...row]
    if(key==='zones'){next[3]=size;next[4]=round(Math.min(deep(spec)*.8,size*+row[4]/+row[3]),2)}
    else next[tall?4:3]=size
    const done=put(spec,swapRow(map,key,k,next),key,k,+row[1],+row[2])
    return typeof done==='string'?done:{spec:withMap(spec,done),id}
  },
  remove(spec,on,id){
    const map=openStage(spec,on),found=pick(shelvesOf(spec),map,id)
    if(!found)return gone
    const key=found.shelf.key as Key
    if(key==='ball'||last(spec,map,key,found.row))return 'The stage needs this. It can be moved.'
    const next=swapRow(map,key,found.k)
    return {spec:withMap(spec,key==='things'?{...next,things:settle(next.things)}:next)}
  },
  flaw:(spec,on)=>spec.goal==='golf'&&ownMap(spec,on)&&!open(spec,openStage(spec,on))?'Walls or water close the way from the start to the hole.':undefined,
  still:(_,on)=>`enter(${on});s.phase=1;s.mid=458;s.gate=1;for(let q of s.walls){q.x=q.x0;q.y=q.y0;}for(let q of s.marks){q.x=q.x0;q.y=q.y0;}`,
  // A lane is easier to see from above than from the place of the player.
  shape:source=>source.replace(/ {2}s9\(-[\d.,-]+\);/,'  camera(12+s.jolt,16,18.6,12,0,7.3,43);'),
  look(spec){
    const flat=spec.view==='2d'
    return upright(spec)?{state:{},lens:flat?flatLens(0,0,40,0,458):deepLens([12,5.4,17.4,12,4.4,0,46],'wall')}:{state:{yaw:0},lens:flat?flatLens(0,0,36,48,57):deepLens([12,16,18.6,12,0,7.3,43],'floor')}
  },
}
