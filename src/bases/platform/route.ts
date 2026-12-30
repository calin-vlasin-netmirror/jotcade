import {decorFigures,round} from '../kit'
import type {Raw} from '../common'
import {intakeRows,numbers,type OwnMap,type Row} from '../place'
import type {Level} from './levels'
import {motion,type PlatformSpec} from './types'

// A level that a person changed by hand: how it is read, and the way through it.
export const deep=16
/** The walls at both ends of a level are higher than any block. */
export const isWall=(b:Row)=>b[0]===0&&+b[4]>deep
export type PlatformMap=OwnMap&{solids:Row[];traps:Row[];prizes:Row[];foes:Row[];flags:Row[];decor:Row[];door:Row[];start:Row[];arena:Row[]
  /** The way as the base laid it out, as long as nothing on it was moved. */
  way?:Row[]}
export const most={solids:90,traps:30,prizes:70,foes:24,flags:14,decor:60}
const placed=(row:Row)=>numbers(row,0,2)?row:undefined
export const kindOf=({goal}:PlatformSpec)=>goal==='climb'||goal==='run'?goal:'walk'
export function cleanPlatformMap(spec:PlatformSpec,raw:Raw,on:number):PlatformMap|undefined{
  if(raw.of!==kindOf(spec))return
  const {hazards,foes}=spec
  const map:PlatformMap={on,of:kindOf(spec),
    solids:intakeRows(raw.solids,most.solids,b=>numbers(b,0,9)&&[0,1,2,3].includes(+b[0])&&+b[3]>=1&&+b[4]>0?b:undefined),
    traps:intakeRows(raw.traps,most.traps,q=>hazards.some(name=>name===q[0])&&(q[0]==='saw'?numbers(q,1,8):['spikes','spring'].includes(String(q[0]))&&numbers(q,1,4))?q:undefined),
    prizes:intakeRows(raw.prizes,most.prizes,placed),
    foes:intakeRows(raw.foes,most.foes,f=>numbers(f,0,4)&&Number.isInteger(f[0])&&!!foes[+f[0]]?f:undefined),
    flags:intakeRows(raw.flags,most.flags,placed),
    decor:intakeRows(raw.decor,most.decor,d=>d.length===6&&decorFigures.includes(String(d[0]))&&[1,2,3,5].every(k=>typeof d[k]==='number')&&/^#[0-9a-f]{6}$/.test(String(d[4]))?d:undefined),
    door:intakeRows(raw.door,1,placed),start:intakeRows(raw.start,1,placed),arena:intakeRows(raw.arena,1,row=>numbers(row,0,3)?row:undefined)}
  if(!map.door.length||!map.start.length||!map.solids.some(b=>!isWall(b)))throw Error('A level needs ground, a start and an exit')
  if(raw.way===undefined)return map
  const whole=(raw.way as Row[]).length
  const way=intakeRows(raw.way,160,w=>numbers(w,0,4)&&(w[2]===0||w[2]===1&&!!map.solids[+w[3]]||w[2]===2&&!!map.prizes[+w[3]])?w:undefined)
  return way.length===whole&&whole?{...map,way}:map
}
/** The complete level of a map that was changed by hand. */
export function ownLevel(spec:PlatformSpec,map:PlatformMap,n:number):Level{
  const copy=(list:Row[])=>list.map(row=>[...row]) as number[][],climb=spec.goal==='climb',[start]=copy(map.start),[door]=copy(map.door)
  const level:Level={solids:copy(map.solids),traps:map.traps.map(row=>[...row]),prizes:copy(map.prizes),foes:copy(map.foes),flags:copy(map.flags),decor:map.decor.map(row=>[...row]),
    door,start,low:0,time:0,arena:map.arena.length?copy(map.arena)[0]:[],way:[]}
  const ground=level.solids.filter(b=>!isWall(b)),high=Math.max(...ground.map(b=>b[2]))-Math.min(...ground.map(b=>b[2]))
  if(spec.boss&&n===spec.levels-1&&!level.arena.length)level.arena=[round(door[0]-19),round(door[0]+2),door[1]]
  level.low=climb?30:round(Math.max(...level.solids.filter(b=>b[0]<3).map(b=>b[2]))+6.5,1)
  level.time=30*Math.round((climb?50+Math.max(9+n*3,Math.floor(high/2.3))*7:45+Math.max(...ground.map(b=>b[1]+b[3]))*.75)*spec.tune.time/100)
  // The exit opens only when enough was collected, so there are always enough things.
  const spare=()=>{const b=ground[level.prizes.length%ground.length];return [round(b[1]+b[3]*(.3+level.prizes.length%5*.1)),round(b[2]-.9)]}
  if(spec.goal==='collect')while(level.prizes.length<spec.count)level.prizes.push(spare())
  level.way=map.way?copy(map.way):route(spec,level).way
  return level
}

type Node={k:number;x0:number;x1:number;hi:number;lo:number;b:number[];spring:boolean}
/**
 * The way from the start to the exit over everything that can be stood on, as far as one jump
 * reaches. `open` says whether there is one, `left` how many things to collect lie off every way.
 */
export function route(spec:PlatformSpec,{solids,traps,prizes,start,door}:Pick<Level,'solids'|'traps'|'prizes'|'start'|'door'>):{way:number[][];open:boolean;left:number}{
  const {speed,jump,fall}=motion(spec),twice=spec.leap==='double',climb=spec.goal==='climb',run=spec.goal==='run'
  const stand=(x:number,y:number,b:number[])=>x>=b[1]-.3&&x<=b[1]+b[3]+.3&&Math.abs(b[2]-y)<.35
  const nodes=solids.flatMap((b,k):Node[]=>isWall(b)?[]:[{k,b,x0:b[1]-Math.abs(b[5]),x1:b[1]+b[3]+Math.abs(b[5]),hi:b[2]-Math.abs(b[6]),lo:b[2]+Math.abs(b[6]),
    spring:traps.some(q=>q[0]==='spring'&&stand(+q[1],+q[2],b))}])
  const limit=.82*jump*jump/2/fall
  const link=(a:Node,c:Node)=>{
    const up=a.hi-c.lo,v=a.spring?.76:jump,top=a.spring?5.2:limit+(twice?1.9:0)
    if(up>top)return false
    // Whoever runs by themselves never comes back for a place they have passed.
    if(run&&(c.x1<a.x1+.5||c.x0<a.x0+1))return false
    const gap=Math.max(0,c.x0-a.x1,a.x0-c.x1),air=(v+Math.sqrt(Math.max(0,v*v-2*fall*Math.min(up,limit))))/fall+(twice?jump*.9/fall:0)
    if(gap>Math.min(10,speed*air*.8))return false
    // Ground cannot be entered from below, and nobody falls through what they stand on.
    if(up>.2&&c.b[0]===0&&!(a.x0<c.x0-.3||a.x1>c.x1+.3))return false
    if(up<-.3&&!(c.x0<a.x0-.3||c.x1>a.x1+.3))return false
    const from=Math.min(a.x1,c.x1),to=Math.max(a.x0,c.x0),wall=Math.min(a.hi,c.lo)-top
    return !(gap>0&&nodes.some(q=>q!==a&&q!==c&&q.b[0]===0&&q.x0<to&&q.x1>from&&q.hi<wall))
  }
  const near=nodes.map(a=>nodes.filter(c=>c!==a&&link(a,c)).map(c=>nodes.indexOf(c)))
  const path=(from:number,to:number)=>{
    const cost=nodes.map((_,k)=>k===from?0:Infinity),back=nodes.map(()=>-1),done=new Set<number>()
    for(;;){
      let at=-1
      for(let k=0;k<nodes.length;k++)if(!done.has(k)&&cost[k]<Infinity&&(at<0||cost[k]<cost[at]))at=k
      if(at<0)return
      if(at===to)break
      done.add(at)
      const a=nodes[at]
      for(const k of near[at]){
        const c=nodes[k],far=cost[at]+(run?.1:3)+Math.abs((a.x0+a.x1-c.x0-c.x1)/2)*.6+Math.abs(a.b[2]-c.b[2])
        if(far<cost[k]){cost[k]=far;back[k]=at}
      }
    }
    const list:number[]=[]
    for(let at=to;at!==from;at=back[at])list.unshift(at)
    return list
  }
  const under=(x:number,y:number)=>nodes.findIndex(({b})=>stand(x,y,b))
  const way:number[][]=[],end=under(door[0],door[1]);let at=under(start[0],start[1]),x=start[0],left=0
  const go=(to:number)=>{
    const steps=at<0||to<0?undefined:path(at,to)
    if(!steps)return false
    for(const step of steps){
      const {b,k}=nodes[step],edge=Math.min(1.3,b[3]/2)
      x=Math.max(b[1]+edge,Math.min(b[1]+b[3]-edge,x))
      if(b[0]===3)x=b[1]+b[3]/2
      way.push([round(x),b[2],b[0]===3?1:0,b[0]===3?k:0]);at=step
    }
    return true
  }
  if(spec.goal==='collect'){
    const order=prizes.map((_,k)=>k).sort((a,b)=>climb?prizes[b][1]-prizes[a][1]:prizes[a][0]-prizes[b][0]||a-b)
    for(const k of order){
      const [px,py]=prizes[k],fit=nodes.map((q,n)=>({n,d:q.b[2]-py,off:Math.max(0,q.b[1]-px,px-q.b[1]-q.b[3])})).filter(({d,off})=>d>-.4&&d<jump*jump/2/fall+1.1&&off<1.8).sort((a,b)=>a.d+a.off*2-b.d-b.off*2)
      if(way.length<130&&fit.some(({n})=>go(n)))way.push([round(px),round(py),2,k])
      else left++
    }
  }
  const open=go(end)
  way.push([door[0],door[1],0,0])
  return {way,open,left}
}
