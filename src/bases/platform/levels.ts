import {blend} from '../common'
import {decorAt,round,seeded} from '../kit'
import {jumbled} from '../mix'
import {ownMap} from '../place'
import {deep,ownLevel} from './route'
import {motion,type PlatformSpec} from './types'

// Levels from tested pieces. x goes right and y goes down, in units; a body
// stands with its feet at y. Every piece can be crossed with a single jump.
/** Solid: kind (0 block, 1 ledge, 2 crumbling, 3 moving), x, y, w, h, path x, path y, speed, phase. */
export type Level={
  solids:number[][];traps:(number|string)[][];prizes:number[][];foes:number[][];flags:number[][];decor:(number|string)[][]
  door:number[];start:number[];low:number;time:number;arena:number[]
  /** The way to the exit: x, y, what (0 a place, 1 on a solid, 2 a thing to collect), number. */
  way:number[][]
}
export function levelOf(spec:PlatformSpec,n:number):Level{
  const own=ownMap(spec,n)
  if(own)return ownLevel(spec,own,n)
  // Easier dangers also draw a new way, so a hard spot never stays.
  const random=seeded(spec.title+'level'+n+(spec.tune.dangers===100?'':spec.tune.dangers)),{goal,hazards,foes,world,boss}=spec,run=goal==='run',last=n===spec.levels-1
  const hard=Math.min(1,(spec.levels>1?n/(spec.levels-1)*.55:.25)+{easy:0,normal:.18,hard:.42}[spec.level])*Math.min(1.25,spec.tune.dangers/100)
  const level:Level={solids:[],traps:[],prizes:[],foes:[],flags:[],decor:[],door:[0,0],start:[2.6,0],low:0,time:0,arena:[],way:[]}
  const {solids,traps,prizes,flags,way}=level,between=(a:number,b:number)=>a+(b-a)*random(),{speed,jump,fall}=motion(spec),reach=speed*2*jump/fall
  const solid=(k:number,x:number,y:number,w:number,h:number,ax=0,ay=0,f=0,q=0)=>solids.push([k,x,y,w,h,ax,ay,f,q].map(v=>round(v,3)))-1
  const spot=(x:number,y:number,k=0,i=0)=>{way.push([round(x),round(y),k,i])}
  const prize=(x:number,y:number,onWay=true)=>{prizes.push([round(x),round(y)]);if(goal==='collect'&&onWay)spot(x,y,2,prizes.length-1)}
  const foe=(x:number,y:number,range:number,only?:(kind:string)=>boolean)=>{
    const fit=foes.map((item,k)=>[item.kind,k] as const).filter(([kind])=>!only||only(kind))
    if(!fit.length||random()>.55+hard*.45)return
    const [kind,k]=fit[Math.floor(random()*fit.length)]
    level.foes.push([k,round(x),round(kind==='flyer'?y-2.1:y),round(range)])
  }
  let x=0,y=0,flagged=0
  const tints=[spec.look.good,spec.look.accent,world.top]
  const block=(w:number)=>{
    solid(0,x,y,w,deep)
    for(let at=x+1.2;at<x+w-1;at+=3.6)if(random()<.6){
      const chosen=world.decor[Math.floor(random()*3)],place=round(at+random()),scale=round(1.5+random()*1.5,1),[kind,turn]=decorAt(chosen,spec.view==='2d',scale)
      level.decor.push([kind,place,round(y),scale,blend(world.pattern,tints[level.decor.length%3],.3+random()*.45),turn])
    }
    const from=x
    x+=w
    return from
  }
  /** An arc of things above a gap, where a jump passes. */
  const arc=(a:number,b:number,top:number)=>{for(const f of [.2,.5,.8])prize(a+(b-a)*f,top-1.9-Math.sin(f*Math.PI)*.8)}
  const flag=()=>{if(way.length-flagged>5){flagged=way.length;flags.push([round(x-1.4),y]);}}

  if(goal==='climb'){
    const lines=9+n*3,wide=20
    solid(0,-6,0,wide+12,deep)
    level.start=[4,0]
    x=3;let w=5,moving=false
    for(let k=1;k<=lines;k++){
      const wideLine=k%4===0||k===lines,rise=between(2.1,2.45),before=x,old=w
      y-=rise
      w=wideLine?k===lines?wide:9:between(4.6,5.6)-hard*1.3
      const gap=between(.2,1.5)*(moving?.4:1),right=random()<.5
      x=right?before+old+gap:before-gap-w
      if(x<.4||x+w>wide-.4)x=right?before-gap-w:before+old+gap
      x=wideLine&&k===lines?0:Math.max(.4,Math.min(wide-.4-w,x))
      // A ledge right above the last one is reached from its middle.
      const kind:number=wideLine?1:hazards.includes('mover')&&random()<.3&&!moving?3:hazards.includes('crumble')&&random()<.3?2:1
      const reachX=Math.min(2,(wide-1-w)/2,x-.4,wide-.4-w-x)
      moving=kind===3&&reachX>.8
      const at=solid(moving?3:kind===3?1:kind,x,y,w,.5,moving?reachX:0,0,moving?.028:0,moving?random()*6:0)
      spot(x+w/2,y,moving?1:0,at)
      if(k<lines){
        if(random()<.75)prize(x+w*(random()<.5?.25:.75),y-.9)
        if(kind===1&&w>3.8&&k>1&&!(wideLine&&random()<.4))foe(x+w/2,y,w/2-.7,name=>name!=='shooter'||w>6)
        if(wideLine)flags.push([round(x+w/2),round(y)])
        if(hazards.includes('saw')&&k%3===2&&random()<.3+hard*.5)traps.push(['saw',round(random()<.5?2.5:wide-2.5),round(y-1.3),.7,0,round(between(1,1.8)),.05,round(random()*6)])
      }
    }
    solid(0,-6,y-deep,6,deep*3-y);solid(0,wide,y-deep,6,deep*3-y)
    level.low=30
    level.arena=[0,wide,round(y)]
    level.door=[round(boss&&last?wide-2.5:wide/2),round(y)]
    spot(level.door[0],y)
    level.time=30*Math.round((50+lines*7)*spec.tune.time/100)
  }else{
    const pieces:Record<string,()=>void>={
      gap(){
        const from=x,old=y,gap=Math.min(reach-1.5,between(1.8,2.3)+hard*1.1),step=between(-1.3,1.3)
        x+=gap;y=round(y+step,1);arc(from,x,Math.min(old,y));const at=block(between(5,8));spot(at+1.3,y);foe(at+3.4,y,1.4)
      },
      stairs(){
        const up=y>-4
        for(let k=0;k<2+Math.round(hard+random()*.6);k++){y=round(y+(up?-between(1.2,2):between(1.4,2.4)),1);const at=block(3.6);prize(at+1.9,y-.9);spot(at+1.8,y)}
      },
      islands(){
        const count=2+Math.round(random()+hard),from=y
        for(let k=0;k<count;k++){
          x+=Math.min(reach-1.6,between(1.7,2.1)+hard*.8);y=round(Math.max(from-3,Math.min(from+2,y+between(-1.4,1.4))),1)
          const w=between(2.8,3.5)-hard*.5;solid(hazards.includes('crumble')&&random()<.3?2:1,x,y,w,.5);spot(x+w/2,y);prize(x+w/2,y-1);x+=w
        }
        x+=between(1.7,2.2);block(5.5);spot(x-3.4,y)
      },
      tiers(){
        const at=block(12)
        solid(1,at+2,y-2.3,3.6,.5);solid(1,at+6.4,y-4.4,3.8,.5)
        prize(at+3.8,y-3.2);prize(at+7.6,y-5.3,false);prize(at+9,y-5.3,false);foe(at+7,y,3);spot(at+3.8,y);spot(at+11,y)
      },
      foes(){const at=block(13);foe(at+5,y,2);if(hard>.35)foe(at+9.6,y,2);prize(at+5,y-2.6);prize(at+6.5,y-2.6);spot(at+7.3,y);spot(at+12,y)},
      spikes(){
        const at=block(12.5),w=1.4+hard*.8
        traps.push(['spikes',round(at+3.4),y,round(w)]);traps.push(['spikes',round(at+8.2),y,round(w)])
        prize(at+3.4+w/2,y-2.5);prize(at+8.2+w/2,y-2.5);spot(at+6.6,y);spot(at+11.6,y)
      },
      saw(){
        const at=block(12.5),flat=random()<.5
        traps.push(flat?['saw',round(at+6.2),round(y-.2),.75,2.6,0,.035,round(random()*6)]:['saw',round(at+6.2),round(y-1.9),.8,0,1.9,.05,round(random()*6)])
        prize(at+4,y-.9);prize(at+8.6,y-.9);spot(at+2,y);spot(at+11.4,y)
      },
      crumble(){
        for(let k=0;k<3+Math.round(hard);k++){x+=between(1.2,1.7);solid(2,x,y,2.5,.5);prize(x+1.25,y-1);spot(x+1.25,y);x+=2.5}
        x+=1.5;block(5);spot(x-3.6,y)
      },
      mover(){
        const at=solid(3,x+3.3,y,3.4,.5,2.1,0,.03,random()*6)
        spot(x+5,y,1,at);prize(x+5,y-2.4);x+=10;block(5.5);spot(x-4,y)
      },
      lift(){
        const at=solid(3,x+.3,y-2.4,3.2,.5,0,2.5,.026,random()*6)
        spot(x+1.9,y,1,at);prize(x+1.9,y-6);x+=3.8;y=round(y-4.8,1);block(6);spot(x-4.4,y)
      },
      spring(){
        const at=block(6);traps.push(['spring',round(at+4.9),y,.6]);prize(at+4.9,y-3.4);prize(at+4.9,y-5.2);spot(at+3.4,y);y=round(y-4.6,1);block(6.5);spot(x-5,y)
      },
      down(){x+=.8;y=round(y+between(2.2,3.6),1);const at=block(5.5);prize(at+1.5,y-2.6);spot(at+2,y)},
    }
    block(9);spot(6,0)
    const names=['gap','islands','tiers','stairs',...foes.length?['foes','foes']:[],...hazards.filter(name=>!run||name!=='mover'&&name!=='lift')]
    const wanted=goal==='collect'?Math.ceil(spec.count*1.3):0,most=Math.min(15,(run?9:7)+n*2)
    let bag:string[]=[],before=''
    for(let k=0;k<most||prizes.length<wanted&&k<19;k++){
      if(!bag.length)bag=jumbled(names,random)
      let name=y<-7?'down':bag.pop()!
      if(name===before&&bag.length){bag.unshift(name);name=bag.pop()!}
      before=name;pieces[name]();flag()
    }
    while(prizes.length<wanted){const at=block(3);prize(at+1.5,y-.9)}
    if(boss&&last){
      x+=.01;flags.push([round(x-1.4),y])
      const at=block(24);level.arena=[round(at+1.5),round(at+22.5),y];level.door=[round(at+20.5),y];spot(at+5,y)
    }else{const at=block(10);level.door=[round(at+5.5),y]}
    spot(level.door[0],y)
    solid(0,x,y-deep,8,deep*2);solid(0,-8,-deep,8,deep*2)
    level.low=round(Math.max(...solids.filter(b=>b[0]<3).map(b=>b[2]))+6.5,1)
    level.time=30*Math.round((45+x*.75)*spec.tune.time/100)
  }
  // Decorations never hide a trap, a flag, the exit or a thing to collect.
  const clear=(x:number,y:number)=>![...traps.map(q=>[+q[1]+(q[0]==='spikes'?+q[3]/2:0),+q[2],q[0]==='spikes'?+q[3]/2+1.1:+q[4]+1.6]),...flags.map(q=>[...q,1]),[...level.door,2.2],...prizes.map(q=>[...q,.9])]
    .some(([a,b,far])=>Math.abs(a-x)<far&&Math.abs(b-y)<3)
  level.decor=level.decor.filter(item=>clear(+item[1],+item[2]))
  return level
}
