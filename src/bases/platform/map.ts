import {blend} from '../common'
import {decorAt,round,sceneryChoices} from '../kit'
import {addRow,between,crowded,deepLens,flatLens,idOf,itemsOf,ownMap,pick,plainName,swapRow,tidy,withMap,type Choice,type Done,type MapDesk,type Row,type Shelf} from '../place'
import {levelOf} from './levels'
import {deep,isWall,kindOf,most,ownLevel,route,type PlatformMap} from './route'
import type {PlatformSpec} from './types'
import {zoom} from './views'

// What a person can move, add and take away in a level.
const kinds=['block','ledge','crumble','mover']
const spanOf=(row:Row):[number,number]=>[+row[1],+row[1]+ +row[3]]
const shelves:Shelf[]=[
  {key:'solids',kind:b=>b[0]===3&&+b[6]?'lift':kinds[+b[0]],at:b=>[+b[1],+b[2]],put:(b,x,y)=>[b[0],x,y,...b.slice(3)],box:b=>[0,0,+b[3],Math.max(.5,+b[4])],hidden:isWall,
    path:b=>b[0]===3?[+b[5],+b[6]]:undefined,wide:b=>({now:+b[3],from:1.5,to:Math.max(20,Math.ceil(+b[3])),by:.5}),most:most.solids},
  {key:'decor',kind:()=>'decor',at:d=>[+d[1],+d[2]],put:(d,x,y)=>[d[0],x,y,...d.slice(3)],box:d=>[-d[3]/2,-d[3],+d[3]/2,0],most:most.decor},
  {key:'flags',kind:()=>'flag',at:q=>[+q[0],+q[1]],put:(_,x,y)=>[x,y],box:()=>[-.2,-2,1,0],most:most.flags},
  {key:'traps',kind:q=>String(q[0]),at:q=>[+q[1],+q[2]],put:(q,x,y)=>[q[0],x,y,...q.slice(3)],box:q=>q[0]==='saw'?[-q[3],-q[3],+q[3],+q[3]]:q[0]==='spikes'?[0,-.7,+q[3],0]:[-.6,-.6,.6,0],
    path:q=>q[0]==='saw'?[+q[4],+q[5]]:undefined,most:most.traps},
  {key:'prizes',kind:()=>'prize',at:q=>[+q[0],+q[1]],put:(_,x,y)=>[x,y],box:()=>[-.45,-.45,.45,.45],most:most.prizes},
  {key:'foes',kind:f=>'foe'+f[0],at:f=>[+f[1],+f[2]],put:(f,x,y)=>[f[0],x,y,f[3]],box:()=>[-.7,-1.4,.7,0],most:most.foes},
  {key:'door',kind:()=>'door',at:q=>[+q[0],+q[1]],put:(_,x,y)=>[x,y],box:()=>[-1,-2.3,1,0],fixed:()=>true,most:1},
  {key:'start',kind:()=>'start',at:q=>[+q[0],+q[1]],put:(_,x,y)=>[x,y],box:()=>[-.7,-1.4,.7,0],fixed:()=>true,most:1},
]
/** The level as a map of its own, the same as before until something is changed. */
export function openLevel(spec:PlatformSpec,on:number):PlatformMap{
  const own=ownMap(spec as {maps?:PlatformMap[]},on)
  if(own)return own
  const {solids,traps,prizes,foes,flags,decor,door,start,arena,way}=levelOf(spec,on)
  return {on,of:kindOf(spec),solids,traps,prizes,foes,flags,decor,door:[door],start:[start],arena:arena.length?[arena]:[],way}
}
const flyer=(spec:PlatformSpec,row:Row)=>spec.foes[+row[0]]?.kind==='flyer'
const stands=(spec:PlatformSpec,key:string,row:Row)=>key==='decor'||key==='flags'||key==='door'||key==='start'||key==='traps'&&row[0]!=='saw'||key==='foes'&&!flyer(spec,row)
/** What stands on a piece of ground goes with it. */
const rides=(spec:PlatformSpec,b:Row,key:string,row:Row)=>{
  const {at}=shelves.find(item=>item.key===key)!,[x,y]=at(row),[a,e]=spanOf(b),top=+b[2]
  return x>=a-.05&&x<=e+.05&&(stands(spec,key,row)?Math.abs(y-top)<.12:y<top&&y>top-3.6)
}
const riders=['decor','flags','traps','prizes','foes','door','start'] as const
/** The end of a level is where its last ground ends. */
function settle(spec:PlatformSpec,map:PlatformMap):PlatformMap{
  if(spec.goal==='climb')return map
  const end=tidy(Math.max(...map.solids.filter(b=>!isWall(b)).map(b=>spanOf(b)[1]+Math.abs(+b[5]))))
  return {...map,solids:map.solids.map(b=>isWall(b)&&+b[1]>0?[b[0],end,...b.slice(2)]:b)}
}
const off=({way:_,...map}:PlatformMap):PlatformMap=>map as PlatformMap
/** The ground nearest to a place, for things that stand. */
function ground(map:PlatformMap,x:number,y:number,half=.35){
  let best:{b:Row;x:number}|undefined,least=9
  for(const b of map.solids){
    const [a,e]=spanOf(b)
    if(isWall(b)||b[0]===3||e-a<half*2)continue
    const to=between(x,a+half,e-half),down=+b[2]-y,cost=Math.abs(to-x)*1.5+(down>=-.4?Math.abs(down):-down*1.6)
    // Ground that lies under other ground is not a place to stand.
    if(cost<least&&!map.solids.some(q=>q!==b&&q[0]===0&&+q[2]<+b[2]-.1&&+q[2]+ +q[4]>+b[2]&&to>=+q[1]&&to<=+q[1]+ +q[3])){least=cost;best={b,x:to}}
  }
  return best
}
const width=20,safe=3.2
function fit(spec:PlatformSpec,map:PlatformMap,key:string,row:Row,x:number,y:number):Row|string{
  const {put}=shelves.find(item=>item.key===key)!,climb=spec.goal==='climb',grid=(v:number)=>Math.round(v*4)/4
  y=between(y,-120,24);x=between(x,0,climb?width:420)
  const {start:[[sx,sy]]}=map,close=(px:number,py:number)=>Math.abs(px-+sx)<safe&&Math.abs(py-+sy)<2.5
  if(key==='solids'){
    const w=+row[3],ax=Math.abs(+row[5])
    return put(row,round(climb&&w<width?between(grid(x),.4+ax,width-.4-w-ax):w>width?+row[1]:Math.max(ax,grid(x))),grid(y))
  }
  if(!stands(spec,key,row)){
    if((key==='traps'||key==='foes')&&close(x,y))return 'This is too close to the start.'
    // Things to take hang in the air, not in the ground.
    const inside=map.solids.find(b=>b[0]===0&&x>+b[1]-.3&&x<+b[1]+ +b[3]+.3&&y>+b[2]-.5&&y<+b[2]+ +b[4])
    return put(row,tidy(x),tidy(inside?+inside[2]-.9:y))
  }
  const spikes=key==='traps'&&row[0]==='spikes',half=spikes?+row[3]/2+.2:key==='door'?1:key==='foes'?1.1:.5,found=ground(map,spikes?x+ +row[3]/2:x,y,half)
  if(!found)return 'Put this on the ground.'
  const at=spikes?found.x- +row[3]/2:found.x,top=+found.b[2]
  if((key==='traps'||key==='foes')&&close(found.x,top))return 'This is too close to the start.'
  if(key==='door'&&map.arena.length){const [a,e,floor]=map.arena[0];if(top!==+floor||at<+a+4||at>+e)return 'The exit stays behind the boss.'}
  if(key==='foes'){const [a,e]=spanOf(found.b);return [row[0],tidy(at),top,tidy(Math.max(.4,Math.min(3,at-a-.6,e-at-.6)))]}
  return put(row,tidy(at),top)
}
const sceneryOf=(spec:PlatformSpec)=>sceneryChoices(spec.world.decor,spec.view==='2d')
const model=(spec:PlatformSpec,kind:string):[key:string,row:Row]|undefined=>{
  if(kind==='block')return ['solids',[0,0,0,5,deep,0,0,0,0]]
  if(kind==='ledge')return ['solids',[1,0,0,3.5,.5,0,0,0,0]]
  if(kind==='crumble')return ['solids',[2,0,0,2.5,.5,0,0,0,0]]
  if(kind==='mover')return ['solids',[3,0,0,3.4,.5,2.1,0,.03,0]]
  if(kind==='lift')return ['solids',[3,0,0,3.2,.5,0,2.4,.026,0]]
  if(kind==='spikes')return ['traps',['spikes',0,0,1.8]]
  if(kind==='saw')return ['traps',['saw',0,0,.75,2,0,.035,0]]
  if(kind==='spring')return ['traps',['spring',0,0,.6]]
  if(kind==='prize')return ['prizes',[0,0]]
  if(kind==='flag')return ['flags',[0,0]]
  if(kind.startsWith('foe')&&spec.foes[+kind.slice(3)])return ['foes',[+kind.slice(3),0,0,2]]
  const n=+kind.slice(5),{world,look}=spec,extra=kind.startsWith('decor')?sceneryOf(spec)[n]:undefined
  if(extra){
    const [figure,turn]=decorAt(extra.kind,spec.view==='2d',2)
    return ['decor',[figure,0,0,2.2,blend(world.pattern,[look.good,look.accent,world.top][n%3],.45),turn]]
  }
}
const words:Record<string,string>={block:'Ground',ledge:'Platform',crumble:'Crumbling platform',mover:'Moving platform',lift:'Elevator',spikes:'Spikes',saw:'Saw',spring:'Spring',flag:'Checkpoint',start:'Starting point'}
const label=(spec:PlatformSpec)=>(kind:string,row?:Row)=>words[kind]??(kind==='prize'?spec.prize.name:kind==='door'?spec.door.name+' (exit)':kind.startsWith('foe')?spec.foes[+kind.slice(3)].name:plainName(String(row?.[0]??kind)))

/** The most that a person can add to one level, so that a game with many levels still fits. */
const added:Record<string,number>={solids:60,traps:18,prizes:55,foes:16,flags:10,decor:40}
const full=(map:PlatformMap,key:string,row:Row,k=-1)=>crowded(shelves,map,key,k,shelves.find(item=>item.key===key)!.at(row),13,45)
/** One more thing on the map. */
function lay(spec:PlatformSpec,map:PlatformMap,key:string,row:Row,x:number,y:number):Done<PlatformSpec>|string{
  const list=map[key] as Row[]
  if(list.length>=added[key])return 'There is no room for more of these on one level.'
  const next=fit(spec,map,key,row,x,y)
  if(typeof next==='string')return next
  if(full(map,key,next))return 'There is too much here already.'
  const grown=addRow(['solids','prizes'].includes(key)?off(map):map,key,next)
  return {spec:withMap(spec,key==='solids'?settle(spec,grown):grown),id:idOf(key,list.length)}
}
export const platformDesk:MapDesk<PlatformSpec>={
  names:spec=>Array.from({length:spec.levels},(_,k)=>'Level '+(k+1)),
  sheet(spec,on){
    const map=openLevel(spec,on),blocks=map.solids.filter(b=>!isWall(b)),tops=blocks.map(b=>+b[2]),climb=spec.goal==='climb'
    return {x0:-2,y0:Math.min(...tops)-7,x1:climb?width+2:Math.max(...blocks.map(b=>spanOf(b)[1]))+10,y1:Math.max(...tops)+6,step:.5,items:itemsOf(shelves,map,label(spec))}
  },
  choices(spec){
    const run=spec.goal==='run',name=label(spec)
    return [...['block','ledge','crumble',...run?[]:['mover','lift'],...(['spikes','saw','spring'] as const).filter(kind=>spec.hazards.includes(kind)),'prize',...spec.foes.map((_,k)=>'foe'+k),'flag'].map((kind):Choice=>({kind,label:name(kind)})),
      ...sceneryOf(spec).map(({kind,more},k):Choice=>({kind:'decor'+k,label:plainName(kind),more}))]
  },
  move(spec,on,id,x,y){
    const map=openLevel(spec,on),found=pick(shelves,map,id)
    if(!found)return 'This is no longer on the map.'
    const {shelf:{key,at},row,k}=found,next=fit(spec,map,key,row,x,y)
    if(typeof next==='string')return next
    if(full(map,key,next,k))return 'There is too much here already.'
    let moved=swapRow(['solids','prizes','door','start'].includes(key)?off(map):map,key,k,next)
    if(key==='solids'){
      const [a,b]=at(row),[c,d]=at(next),dx=c-a,dy=d-b
      for(const name of riders)moved={...moved,[name]:(moved[name] as Row[]).map(item=>{
        const shelf=shelves.find(one=>one.key===name)!,[u,v]=shelf.at(item)
        return rides(spec,row,name,item)?shelf.put(item,tidy(u+dx),tidy(v+dy)):item
      })}
      const [arena]=map.arena
      if(arena&&rides(spec,row,'flags',[+arena[0]+1,arena[2]]))moved={...moved,arena:[[tidy(+arena[0]+dx),tidy(+arena[1]+dx),tidy(+arena[2]+dy)]]}
      moved=settle(spec,moved)
    }
    return {spec:withMap(spec,moved),id}
  },
  add(spec,on,kind,x,y){
    const map=openLevel(spec,on),made=model(spec,kind)
    if(!made)return 'This game has no such thing.'
    const [key,row]=made
    return lay(spec,map,key,row,key==='solids'?x-+row[3]/2:x,y)
  },
  copy(spec,on,id,x,y){
    const map=openLevel(spec,on),found=pick(shelves,map,id)
    if(!found)return 'This is no longer on the map.'
    return found.shelf.most===1?'A level has one of these.':lay(spec,map,found.shelf.key,found.row,x,y)
  },
  stretch(spec,on,id,wide){
    const map=openLevel(spec,on),found=pick(shelves,map,id)
    if(!found||found.shelf.key!=='solids')return 'This always has the same size.'
    const {row,k}=found,left=+row[1],most=spec.goal==='climb'?width-left-Math.abs(+row[5]):40
    if(+row[3]>=width&&spec.goal==='climb')return 'This floor goes from wall to wall.'
    const w=round(between(Math.round(wide*2)/2,1.5,Math.max(1.5,most))),end=left+w
    let next=swapRow(off(map),'solids',k,[...row.slice(0,3),w,...row.slice(4)])
    // What stood on the part that is gone steps back.
    for(const name of riders){
      if(name==='prizes')continue
      const {at,put,box}=shelves.find(item=>item.key===name)!
      next={...next,[name]:(next[name] as Row[]).map(item=>{
        const [x,y]=at(item),far=name==='traps'?box(item)[2]:.4
        return stands(spec,name,item)&&rides(spec,row,name,item)&&x+far>end?put(item,tidy(Math.max(left+.2,end-far-.1)),y):item
      })}
    }
    return {spec:withMap(spec,settle(spec,next)),id}
  },
  remove(spec,on,id){
    const map=openLevel(spec,on),found=pick(shelves,map,id)
    if(!found)return 'This is no longer on the map.'
    const {shelf:{key,fixed},row,k}=found
    if(fixed?.(row))return 'A level needs this. It can be moved.'
    if(key==='prizes'&&spec.goal==='collect'&&map.prizes.length<=spec.count)return 'The exit opens after '+spec.count+'. Lower that number in Balance first.'
    let left=swapRow(['solids','prizes'].includes(key)?off(map):map,key,k)
    if(key==='solids'){
      if(rides(spec,row,'start',map.start[0]))return 'The player starts here. Move the start first.'
      if(rides(spec,row,'door',map.door[0]))return 'The exit stands here. Move the exit first.'
      for(const name of riders)if(name!=='prizes')left={...left,[name]:(left[name] as Row[]).filter(item=>!stands(spec,name,item)||!rides(spec,row,name,item))}
      left=settle(spec,left)
    }
    return {spec:withMap(spec,left)}
  },
  flaw(spec,on){
    const level=ownLevel(spec,openLevel(spec,on),on),{open,left}=route(spec,level)
    if(!open)return 'No jump reaches the exit. Put a platform where the gap is too wide or too high.'
    if(spec.goal==='collect'&&level.prizes.length-left<spec.count)return 'Only '+(level.prizes.length-left)+' of '+spec.count+' things can be reached.'
  },
  still:(_,on)=>`s.phase=1;enter(${on});`,
  look(spec,_,x,y){
    return {state:{cx:x,cy:y,mid:270,jolt:0,shake:0},lens:spec.view==='2d'?flatLens(x,y,zoom):deepLens([x,-y+2.2,14.6,x,-y,0,51],'wall')}
  },
}
