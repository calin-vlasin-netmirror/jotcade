import {createFree,packFree} from '../../creative/free/game'
import type {CreativeProject} from '../../creative/types'
import {readState} from '../action/pilot'
import {buildRace,cleanRace,type RaceSpec} from './index'

// A test player for the race base. It reads the state, thinks a few times a
// second and uses the arrow keys and Space like a person.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
export type RaceResult={status:'running'|'won'|'lost';tick:number;score:number;lap:number;got:number;hp:number;hits:number;place:number
  update:number;draw:number;commands:number;tape:number[]}
const L=1,R=2,D=8,A=16,B=32
const turn=(a:number,b:number)=>{const d=(b-a)%(2*Math.PI);return d>Math.PI?d-2*Math.PI:d<-Math.PI?d+2*Math.PI:d}
/** `skill` 0 does nothing, 1 is a beginner, 2 a good driver. */
export function flyRace(project:CreativeProject,{skill=2,limit=0,look=0,start=12}={}):RaceResult{
  // A cup has up to four races.
  limit||=project.scripts.some(file=>file.id==='cup')?30_000:12_000
  const sim=createFree(project),out={update:0,draw:0,commands:0},tape:number[]=[]
  let keys=0,hits=0,bumped=0,s:State={}
  const pace=skill>1?3:7,act=/"powers":\[\{"act":"(\w+)"/.exec(project.scripts[0].source)?.[1]
  for(let t=1;t<=limit&&sim.state.status==='running';t++){
    let bits=keys&~(A|B)
    if(t===start)bits=A
    else if(skill&&t>start&&t%pace===0){
      s=readState(sim.snapshot())
      const p=s.p,n=s.track.length,row=(k:number)=>s.track[((k%n)+n)%n]
      if(p.bump>0&&!bumped)hits++
      bumped=p.bump
      const apart=(v:number)=>{const d=v%s.long;return d>s.long/2?d-s.long:d<-s.long/2?d+s.long:d}
      const spot=(d:number,o:number)=>{const f=((d/s.gap)%n+n)%n,k=Math.floor(f),q=row(k),r=row(k+1),w=f-k;return [q[0]+(r[0]-q[0])*w-Math.sin(q[2])*o,q[1]+(r[1]-q[1])*w+Math.cos(q[2])*o]}
      const speed=Math.hypot(p.vx,p.vy),ahead=6+speed*11,half=s.wide/2-1.3
      // Where on the road to be: near the middle, toward prizes, away from trouble.
      let want=Math.max(-half,Math.min(half,p.o*.55)),pull=0
      const wish=(o:number,d:number,force:number)=>{if(d>1&&d<30&&force/d>pull){pull=force/d;want=o}}
      if(skill>1)for(const b of s.things){
        if(b.on>0)continue
        const d=apart(b.d-p.d)
        if(b.k==='prize')wish(b.o,d,s.count&&!s.rivals.length?14:7);else if(b.k==='box'&&s.fuel<1)wish(b.o,d,8);else if(b.k==='boost')wish(b.o,d,6)
      }
      if(s.stop)wish(s.stop.o,apart(s.stop.d-p.d),40)
      const avoid=(o:number,d:number,room:number,far=1)=>{if(d>-1&&d<(skill>1?20:12)*far&&Math.abs(o-want)<room){const left=o-room,right=o+room;want=left<-half?right:right>half?left:Math.abs(left-p.o)<Math.abs(right-p.o)?left:right}}
      for(const b of s.things)if(b.on<=0&&(b.k==='block'||b.k==='slick'))avoid(b.o,apart(b.d-p.d),2.7)
      for(const c of s.cars)if(c.off<=0){const kind=s.drivers[c.n],cross=kind.move==='cross';avoid(cross?Math.sin((s.clock+apart(c.d-p.d)/Math.max(.3,speed))*.028*kind.fast+c.t)*s.wide*.46:c.o,apart(c.d-p.d),3.2,kind.move==='against'?1.9:1)}
      for(const m of s.mines)if(m.by)avoid(m.o,apart(m.d-p.d),2.7)
      want=Math.max(-half,Math.min(half,want))
      const goal=spot(p.d+ahead*(s.stop&&Math.abs(apart(s.stop.d-p.d))<ahead?.5:1),want),off=turn(p.a,Math.atan2(goal[1]-p.y,goal[0]-p.x))
      bits=off<-.05?L:off>.05?R:0
      const k=Math.floor(p.d/s.gap),bend=Math.max(...[1,2,3,4].map(j=>Math.abs(row(k+j)[3])))
      if((Math.abs(off)>.55&&speed>s.top*.55)||(skill>1&&bend*speed>.27&&speed>s.top*.75&&p.boost<=0&&Math.abs(p.o)>s.wide*.3))bits|=D
      if(s.phase===0)bits=A
      // In the garage: the first improvement with enough money, or the next race.
      else if(s.phase===3){
        const open=s.shop.findIndex((q:State)=>q.got<s.levels&&s.money>=Math.round(q.price*(1+.75*q.got))),to=open<0||skill<2?s.shop.length:open
        bits=keys?0:s.sel===to?A:R
      }
      else if(act==='drift'&&!s.powers[1]){if(Math.abs(off)>.12&&bend>.13&&skill>1&&s.fuel<.95)bits|=A}
      else if(s.fuel>=1&&t%(pace*3)===0){
        const danger=[...s.cars,...s.rivals].some((c:State)=>Math.hypot(c.x-p.x,c.y-p.y)<9)
        if(act!=='turbo'||bend<.12)if(!(act==='shield'||act==='jump')||danger||t%90<9)bits|=A
      }
      if(s.tw.fill>=1&&t%(pace*4)===0)bits|=B
      keys=bits
    }
    const pack=packFree(bits,480,270)
    tape.push(pack)
    out.update=Math.max(out.update,sim.step(pack))
    if(look&&t%look===0){const frame=sim.frame();out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)}
  }
  s=readState(sim.snapshot())
  return {...sim.state,...out,lap:s.lap,got:s.got,hp:s.hp,hits,place:s.at9,tape}
}
export type FairRace={spec:RaceSpec;project:CreativeProject;tries:number;fair:boolean;win?:RaceResult}
/** Drives the whole game and makes it easier in small steps until it can be won. */
export function balanceRace(input:RaceSpec,most=6,budget=60_000,make=buildRace):FairRace{
  const {cup}=input
  let spec=cleanRace(input),project=make(spec),left=cup?budget*1.6:budget
  for(let tries=1;;tries++){
    let win:RaceResult|undefined
    for(const skill of [2,1]){
      const run=flyRace(project,{skill,look:skill>1?25:0,limit:Math.min(cup?30_000:12_000,left)})
      left-=run.tick
      if(run.status==='won'){win=run;break}
      if(left<=2000)break
    }
    if(win||tries>=most||left<=3000)return {spec,project,tries,fair:!!win,win}
    const {tune}=spec
    spec={...spec,tune:{...tune,rivals:Math.max(40,Math.round(tune.rivals*(cup?.9:.93))),time:Math.min(400,Math.round(tune.time*1.18)),dangers:Math.round(tune.dangers*.82)}}
    project=make(spec)
  }
}
