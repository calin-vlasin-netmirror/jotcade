import {createFree,packFree} from '../../creative/free/game'
import type {CreativeProject} from '../../creative/types'
import {readState} from '../action/pilot'
import {buildAim,cleanAim,type AimSpec,type Goal} from './index'
import {stones,throwBall,type Throw} from './mirror'
import {field} from './stages'
import {lane,upright} from './types'

// A test player for the aim base. It throws many balls in its head, with the
// same rules as the game, and then pulls back and lets go like a person.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
export type AimResult={status:'running'|'won'|'lost';tick:number;score:number;level:number;got:number;hp:number;thrown:number
  update:number;draw:number;commands:number;tape:number[]}
const B=32,C=64,held=128
const grid=(x:number,y:number)=>{const code=packFree(0,x,y);return [((code>>8)&255)*960/255,(code>>16)*540/255]}
type Pull={from:number[];to:number[];aim:number;force:number}

/** How a finger has to move for a throw. Screens have whole steps, so the throw is what the steps give. */
function pull(goal:Goal,aim:number,force:number):Pull{
  const ahead=lane({goal}),far=force>=1?230:force*190,u=ahead?Math.sin(aim)*far:Math.cos(aim)*far,v=ahead?-Math.cos(aim)*far:Math.sin(aim)*far
  const from=grid(480,ahead?240:upright({goal})?250:270),to=grid(from[0]-u,from[1]-v),x=from[0]-to[0],y=from[1]-to[1]
  let real=ahead?Math.atan2(x,-y):Math.atan2(y,x)
  if(upright({goal})){if(real>1.6||real<-3)real=-.3;real=Math.max(-1.5,Math.min(.4,real))}
  else if(ahead)real=Math.max(-.5,Math.min(.5,real))
  return {from,to,aim:real,force:Math.max(.08,Math.min(1,Math.hypot(x,y)/190))}
}
/** Steps from every place of a minigolf field to the hole, around walls and water. */
function wayHome(s:State){
  const cell=.4,cols=Math.ceil(field.w*2/cell),rows=Math.ceil(field.h*2/cell),left=field.x-field.w,top=field.y-field.h,far=new Float64Array(cols*rows).fill(1e6)
  const at=(x:number,y:number)=>Math.max(0,Math.min(rows-1,Math.floor((y-top)/cell)))*cols+Math.max(0,Math.min(cols-1,Math.floor((x-left)/cell)))
  const shut=(k:number)=>{
    const x=left+(k%cols+.5)*cell,y=top+(Math.floor(k/cols)+.5)*cell
    return (s.walls as State[]).some(b=>b.k!==1&&Math.abs(x-b.x)<b.w+.25&&Math.abs(y-b.y)<b.h+.25)||(s.zones as State[]).some(z=>z.k===2&&Math.abs(x-z.x)<z.w&&Math.abs(y-z.y)<z.h)
  }
  const list=[at(s.marks[0].x,s.marks[0].y)];far[list[0]]=0
  for(let k=0;k<list.length;k++){
    const c=list[k],x=c%cols
    for(const n of [x?c-1:-1,x<cols-1?c+1:-1,c-cols,c+cols])if(n>=0&&n<far.length&&far[n]===1e6&&!shut(n)){far[n]=far[c]+cell;list.push(n)}
  }
  return (x:number,y:number)=>Math.min(Math.hypot(x-s.marks[0].x,y-s.marks[0].y)*(far[at(x,y)]<4?1:1.5),far[at(x,y)])
}
const spans:Record<Goal,{aims:[number,number,number];forces:number[]}>={
  topple:{aims:[-1.25,.1,15],forces:[1,.85,.7]},hoop:{aims:[-1.32,-.5,14],forces:[1,.94,.88,.82,.76,.7,.64,.58,.52,.46]},targets:{aims:[-1.25,.15,21],forces:[1,.82,.64,.5,.4]},
  golf:{aims:[0,Math.PI*2,48],forces:[1,.7,.48,.32,.2]},slide:{aims:[-.3,.3,15],forces:[1,.96,.92,.88,.84,.8,.76,.72,.66]},pins:{aims:[-.24,.24,25],forces:[1,.75]},pocket:{aims:[0,Math.PI*2,64],forces:[1,.55]},
}
function plan(s:State,goal:Goal,skill:number,home?:(x:number,y:number)=>number){
  const {aims:[from,to,count],forces:list}=spans[goal],ring=to-from>6,step=(to-from)/(ring?count:count-1),sharp=skill>1
  const worth=(r:Throw)=>{
    const got=r.got-s.got
    if(goal==='topple')return got*100-Math.min(20,r.near)*2+(s.things.length-r.things.filter(b=>b.on).length)*2
    if(goal==='golf')return got?1000:r.lost?-60:-home!(r.ball.x,r.ball.y)
    if(goal==='pocket')return got*100-(r.lost?160:0)-r.balls.reduce((sum,q)=>sum+(q.on&&q.k?Math.min(...s.marks.map((m:State)=>Math.hypot(m.x-q.x,m.y-q.y))):0),0)
    if(goal==='slide'){const [mine,yours]=stones(r.balls,s.marks[0],s.grow);return (mine-yours)*10-(r.ball.on?Math.hypot(r.ball.x-s.marks[0].x,r.ball.y-s.marks[0].y):20)}
    return got*100-(r.near<1e8?r.near*10:0)
  }
  let best=-1e9,pick=pull(goal,(from+to)/2,.7)
  // Three ticks pass between the thought and the throw.
  const now={...s,beat:s.beat+3*(s.slow>0?.4:1)}
  const offer=(aim:number,force:number)=>{
    const hand=pull(goal,aim,force),value=worth(throwBall(now,goal,hand.aim,hand.force))-Math.abs(force-.8)*.01
    if(value>best){best=value;pick=hand}
  }
  for(let k=0;k<count;k+=sharp?1:2)for(const [j,force] of list.entries())if(sharp||j%2===0)offer(from+k*step,force)
  const enough=goal==='golf'?1000:goal==='pins'?90:goal==='slide'?25:99
  if(best<enough)for(let round=0,wide=.5;round<(sharp?3:1);round++,wide/=2){
    const {aim,force}=pick
    for(const [a,f] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]])offer(aim+a*step*wide,Math.max(.1,Math.min(1,force+f*.09*wide*2)))
  }
  return {pick,best,sure:best>=(goal==='golf'?900:goal==='pins'?30:goal==='slide'?-1e9:goal==='pocket'?0:60)}
}
/** `skill` 0 does nothing, 1 is a beginner, 2 a good player. */
export function flyAim(project:CreativeProject,{skill=2,limit=16_000,look=0,start=12,unsteady=.025,seed=0}={}):AimResult{
  const sim=createFree(project),out={update:0,draw:0,commands:0},tape:number[]=[],goal=/"goal":"(\w+)"/.exec(project.scripts[0].source)![1] as Goal
  let queue:number[]=[],home:ReturnType<typeof wayHome>|undefined,level='',waits=0,thrown=0,s:State={}
  const send=(pack:number)=>{
    tape.push(pack);out.update=Math.max(out.update,sim.step(pack))
    const t=tape.length
    if(look&&t%look===0){const frame=sim.frame();out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)}
  }
  while(tape.length<limit&&sim.state.status==='running'){
    const t=tape.length+1
    if(t===start){send(packFree(16));continue}
    if(!skill||t<start){send(packFree(0));continue}
    if(queue.length){send(queue.shift()!);continue}
    if(t%4){send(packFree(0));continue}
    s=readState(sim.snapshot())
    let bits=s.tw.fill>=1&&s.mode===0&&t%8===0?C:0
    if(s.phase===0)bits=16
    else if(s.phase===1&&s.gate<=0&&s.mode===0&&!bits){
      const key=s.level+' '+s.hp
      if(key!==level){level=key;waits=0;home=goal==='golf'?wayHome(s):undefined}
      const found=plan(s,goal,skill,home),{sure}=found
      let {pick}=found
      if(sure||++waits>7||!s.walls.some((b:State)=>b.f)&&!s.marks.some((m:State)=>m.f)){
        waits=0;thrown++
        // A beginner knows where to throw, but the hand is not that steady.
        if(skill<2)pick=pull(goal,pick.aim+Math.sin((thrown+seed*3.3)*7.13)*unsteady,Math.max(.1,Math.min(1,pick.force+Math.sin((thrown+seed*5.9)*4.7)*unsteady)))
        queue=[packFree(held,...pick.from as [number,number]),packFree(held,...pick.to as [number,number]),packFree(0,...pick.to as [number,number])]
        send(queue.shift()!);continue
      }
      queue=Array.from({length:7},()=>packFree(0))
    }else if(s.phase===1&&s.mode===1&&!s.used&&s.ball.on&&s.ball.act==='bomb'&&s.fly>4){
      const things=goal==='topple'?s.things.filter((b:State)=>!b.k):s.balls.filter((q:State)=>q.k===1)
      if(things.some((b:State)=>b.on&&!b.fall&&Math.hypot(b.x-s.ball.x,b.y-s.ball.y)<1.7))bits=B
    }
    send(packFree(bits))
  }
  s=readState(sim.snapshot())
  return {...sim.state,...out,level:s.level,got:s.got,hp:s.hp,thrown,tape}
}
export type FairAim={spec:AimSpec;project:CreativeProject;tries:number;fair:boolean;win?:AimResult}
/** Plays the whole game and makes it easier in small steps, until someone with an unsteady hand can win it too. */
export function balanceAim(input:AimSpec,most=6,budget=60_000,make=buildAim):FairAim{
  let spec=cleanAim(input),left=budget,best:FairAim|undefined
  const unsteady={easy:.035,normal:.025,hard:.015}[spec.level]
  for(let tries=1;;tries++){
    const project=make(spec),fly=(skill:number)=>{const run=flyAim(project,{skill,unsteady,look:skill>1?25:0,limit:Math.min(16_000,left)});left-=run.tick;return run}
    const good=fly(2),beginner=left>2000?fly(1):undefined,win=good.status==='won'?good:beginner?.status==='won'?beginner:undefined,easy=beginner?.status==='won'
    if(win)best={spec,project,tries,fair:true,win}
    if(easy||tries>=most||left<=3000)return best??{spec,project,tries,fair:false}
    const {tune}=spec
    spec={...spec,shots:Math.min(20,spec.shots+Math.ceil(spec.shots*.25)),tune:{size:Math.min(180,Math.round(tune.size*1.1)),moves:Math.round(tune.moves*.7),time:Math.min(400,Math.round(tune.time*1.05)),sight:Math.min(300,Math.round(tune.sight*1.1))}}
  }
}
