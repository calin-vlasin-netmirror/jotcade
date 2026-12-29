import {createFree,packFree} from '../../creative/free/game'
import type {CreativeProject} from '../../creative/types'
import {readState} from '../action/pilot'
import {buildPlatform,cleanPlatform,type PlatformSpec} from './index'

// A test player for the platform base. A few times a second it tries the next
// second and a half of several plans in its head, with the same rules of
// movement as engine.ts, and takes the plan that brings it further.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
export type PlatformResult={status:'running'|'won'|'lost';tick:number;score:number;level:number;got:number;hp:number;hits:number
  update:number;draw:number;commands:number;tape:number[]}
const L=1,R=2,A=16,B=32,C=64
type Plan={dir:number;jump:number;hold:number;again:number;stop?:number}
type Rules={leap:string;run:boolean;collect:boolean}

/** The next place on the way. A jump may pass one or two of them. */
function arrived(s:State,rules:Rules,way:number[][],from:number,x:number,y:number,ride:number,on:boolean,taken?:Set<number>){
  let next=from
  for(let k=from;k<Math.min(way.length,from+5);k++){
    const [wx,wy,kind,i]=way[k]
    if(kind===2){if(k===next&&(!rules.collect||s.got+(taken?.size??0)>=s.count||!s.prizes[i].on||taken?.has(i)))next=k+1}
    else if(on&&(kind===1?ride===i:Math.abs(wx-x)<(k===way.length-1?.6:1.5)&&Math.abs(wy-y)<.5))next=k+1
  }
  return next
}
/** What would happen with a plan. Higher is better. */
function dream(s:State,rules:Rules,plan:Plan,held:boolean,from:number,ticks:number){
  const p=s.p,solids=s.solids,way=s.levels[s.level].way as number[][],wide=rules.leap==='double'?1:0,near=s.around.solids as number[],traps=s.around.traps as State[],prizes=s.around.prizes as [number,State][]
  const foes=(s.around.foes as State[]).map(f=>({x:f.x,y:f.y,x0:f.x0,y0:f.y0,r:f.r,vy:f.vy,face:f.face,t:f.t,act:f.act,off:0,kind:f.kind}))
  const chief=s.chief&&s.chief.on&&s.chief.hp>0?{...s.chief}:undefined,taken=new Set<number>()
  let {x,y,vx,vy,on,ride,stun,dash,wall,sprung,buffer,coyote,more,safe,ward}=p,prev=held,next=from,bonus=0,hurt=0,safeAt:number[]|undefined
  const place=(k:number,t:number)=>{const b=solids[k];if(b.k!==3)return [b.x,b.y,0,0];const a=Math.sin((s.clock+t)*b.f+b.q),c=Math.sin((s.clock+t-1)*b.f+b.q);return [b.x0+a*b.ax,b.y0+a*b.ay,(a-c)*b.ax,(a-c)*b.ay]}
  const reached=()=>{
    const to=arrived(s,rules,way,next,x,y,on?ride:-1,!!on,taken)
    for(;next<to;next++)if(way[next][2]!==2)bonus+=60
  }
  let t=1
  for(;t<=ticks;t++){
    let want=rules.run?1:plan.stop&&t>plan.stop?0:plan.dir
    const hold=t>plan.jump&&t<=plan.jump+plan.hold||plan.again>=0&&t>plan.again&&t<=plan.again+12,press=hold&&!prev
    prev=hold
    if(stun>0){stun--;want=0}
    const air=on?.035:.022,top=s.speed*(p.fast>t?1.4:1)
    vx+=Math.max(-air,Math.min(air,want*top-vx))
    buffer=press?5:Math.max(0,buffer-1);coyote=on?5:Math.max(0,coyote-1)
    const leap=(v:number)=>{vy=-v;buffer=0;coyote=0;on=0;ride=-1;sprung=0}
    if(dash>0){dash--;vx=p.face*.5;vy=0}
    else{
      if(buffer>0&&coyote>0)leap(s.jump)
      else if(rules.leap==='wall'&&press&&wall&&!on){vx=-wall*s.speed*1.3;stun=6;leap(s.jump*.95)}
      else if(wide&&press&&more>0){more--;leap(s.jump*.9)}
      if(!hold&&vy<-.2&&!sprung)vy+=.045
      vy=Math.min(vy+s.fall,rules.leap==='glide'&&hold&&vy>0?.09:rules.leap==='wall'&&wall&&vy>0?.14:.6)
      if(vy>=0)sprung=0
    }
    if(ride>=0){const b=place(ride,t);x+=b[2];y+=b[3]}
    x+=vx;wall=0
    for(const k of near){
      const b=solids[k]
      if(b.k===0&&y>b.y+.06&&y-1.2<b.y+b.h&&x+.3>b.x&&x-.3<b.x+b.w){if(x<b.x+b.w/2){x=b.x-.3;wall=1}else{x=b.x+b.w+.3;wall=-1}vx=0}
    }
    const before=y
    y+=vy;on=0;ride=-1
    for(const k of near){
      const b=solids[k],[bx,by]=place(k,t)
      if(b.k===2&&b.t>0&&b.t+t>25||b.k===4&&b.t<t||x+.28<=bx||x-.28>=bx+b.w)continue
      if(vy>=0&&before<=by+(b.k===3?.2:.05)&&y>=by){y=by;vy=0;on=1;ride=k;more=wide}
      else if(b.k===0&&vy<0&&before-1.2>=by+b.h-.1&&y-1.2<by+b.h){y=by+b.h+1.2;vy=0}
    }
    if(safe>0)safe--;if(ward>0)ward--
    const harm=()=>{if(safe<=0&&ward<=0)hurt=t}
    for(const q of traps){
      if(q.k==='saw'){const a=Math.sin((s.clock+t)*q.f+q.q);if(Math.hypot(x-q.x0-a*q.ax,y-.6-q.y0-a*q.ay)<q.r+.55)harm()}
      else if(q.k==='spikes'){if(x>q.x-.12&&x<q.x+q.r+.12&&y>q.y-.35&&y<=q.y+.1)harm()}
      else if(Math.abs(x-q.x)<.75&&y>=q.y-.15&&y<=q.y+.1&&vy>=0){vy=-.76;sprung=1;on=0;ride=-1;coyote=0}
    }
    for(const f of foes){
      if(f.off)continue
      const v=s.pace*(s.slow>0?.4:1)
      if(f.kind==='flyer'){f.t++;f.x=f.x0+Math.sin(f.t*.03*v)*Math.max(1.6,f.r);f.y=f.y0+Math.sin(f.t*.07)*.6}
      else if(f.kind==='hopper'){f.t++;if(f.y>=f.y0&&f.vy>=0){f.vy=0;if(f.t>44/v){f.t=0;f.vy=-.42;f.face=x>f.x?1:-1}}else{f.vy+=.035;f.x=Math.max(f.x0-f.r,Math.min(f.x0+f.r,f.x+f.face*.07*v))}f.y=Math.min(f.y0,f.y+f.vy)}
      else if(f.kind!=='shooter'){
        if(f.act>0){f.act--;if(f.act<34)f.x=Math.max(f.x0-f.r-1,Math.min(f.x0+f.r+1,f.x+f.face*.15*v))}else f.x+=f.face*(f.kind==='charger'?.03:f.kind==='spiky'?.034:.045)*v
        if(f.x>f.x0+f.r)f.face=-1;if(f.x<f.x0-f.r)f.face=1
      }
      if(Math.abs(x-f.x)<.85&&y>f.y-1.2&&y-1.2<f.y){
        if(dash>0)f.off=1
        else if(vy>0&&y<f.y-.4&&f.kind!=='spiky'){f.off=1;vy=hold?-.5:-.36;on=0;sprung=1;bonus+=6;more=wide}
        else harm()
      }
    }
    for(const b of s.balls)if(b.t>t&&Math.hypot(b.x+b.vx*t-x,b.y+b.vy*t-y+.6)<.7)harm()
    if(chief){
      const [a0,a1,floor]=s.arena,act=/** what the boss is about to do */chief.act
      x=Math.max(a0,Math.min(a1,x));chief.t++;if(chief.safe>0)chief.safe--
      if(s.bossAct==='charge'){
        if(act===2)chief.x=Math.max(a0+1.4,Math.min(a1-1.4,chief.x+chief.face*.2*s.pace));else if(act===1&&chief.t>18){chief.act=2;chief.t=0}
      }else if(s.bossAct==='jump'){
        if(act===1){chief.vy+=.035;chief.y=Math.min(floor,chief.y+chief.vy);chief.x=Math.max(a0+1.4,Math.min(a1-1.4,chief.x+chief.vx));if(chief.y>=floor&&chief.vy>0){chief.act=0;chief.t=0}}
        else if(chief.t>46){chief.act=1;chief.vy=-.56;chief.vx=Math.max(-.16,Math.min(.16,(x-chief.x)/32))*s.pace}
      }
      if(Math.abs(x-chief.x)<1.65&&y>chief.y-2.75&&y-1.2<chief.y){
        if(vy>0&&y<chief.y-1.6){if(chief.safe<=0)bonus+=90-t*.5;chief.safe=42;vy=-.5;vx=(x<chief.x?-1:1)*.18;sprung=1;on=0;safe=Math.max(safe,10);more=wide}
        else if(chief.safe<=0)harm()
      }
    }
    for(const [k,q] of prizes)if(!taken.has(k)&&Math.abs(x-q.x)<.75&&Math.abs(y-.6-q.y)<.95){taken.add(k);bonus+=rules.collect&&s.got+taken.size<=s.count?60:2}
    if(y>s.low||s.climbs&&y>s.rise-s.surge*t-.6){if(safeAt&&!s.climbs){[x,y,next,bonus]=safeAt;bonus-=7;on=1}else{hurt=t;bonus-=140}break}
    // Trouble after a moment on the ground can still be avoided by a later plan.
    if(hurt){if(safeAt){[x,y,next,bonus]=safeAt;hurt=0;bonus-=7;on=1}break}
    const old=next
    reached()
    if(next>old)bonus-=t*.4
    if(on&&t>4)safeAt=[x,y,next,bonus]
  }
  const [wx,wy,k,i]=way[Math.min(next,way.length-1)],spot=k===1?place(i,t):undefined,tx=spot?spot[0]+solids[i].w/2:wx,ty=spot?spot[1]:wy
  let far=chief?Math.abs(Math.abs(chief.x-x)-4.5)*1.4:Math.abs(tx-x)+Math.abs(ty-y)*1.5
  if(!on&&vy>.3&&!hurt)far+=4
  return bonus-far-(hurt?130-hurt:0)
}

/** What a plan of the next second and a half can touch. */
function around(s:State){
  const p=s.p,close=(q:State,far:number,high:number)=>Math.abs((q.x0??q.x)-p.x)<far&&Math.abs((q.y0??q.y)-p.y)<high,solids:number[]=[]
  for(const [k,b] of s.solids.entries())if(!b.off&&Math.abs(b.x+b.w/2-p.x)<b.w/2+Math.abs(b.ax)+11&&p.y+9>b.y-Math.abs(b.ay)&&p.y-8<b.y+b.h+Math.abs(b.ay))solids.push(k)
  return {solids,traps:(s.traps as State[]).filter(q=>close(q,13,9)),prizes:[...(s.prizes as State[]).entries()].filter(([,q])=>q.on&&close(q,11,8)),
    foes:(s.foes as State[]).filter(f=>!f.off&&close(f,14,8)).map(f=>({...f,kind:s.kinds[f.n].kind}))}
}
/** `skill` 0 does nothing, 1 is a beginner, 2 a good player. */
export function flyPlatform(project:CreativeProject,{skill=2,limit=16_000,look=0,start=12}={}):PlatformResult{
  const sim=createFree(project),out={update:0,draw:0,commands:0},tape:number[]=[]
  const source=project.scripts[0].source,said=(key:string)=>new RegExp('"'+key+'":"(\\w+)"').exec(source)?.[1]??''
  const goal=said('goal'),rules:Rules={leap:said('leap'),run:goal==='run',collect:goal==='collect'},act=/"act":\{"act":"(\w+)"/.exec(source)?.[1]??'none',bossAct=/"boss":\{[^}]*"act":"(\w+)"/.exec(source)?.[1]
  const pace=skill>1?4:7,horizon=skill>1?46:40
  let plan:Plan={dir:0,jump:-1,hold:0,again:-1},made=0,next=0,level=0,since=0,far=0,last=0,hits=0,extra=0,s:State={},held=false,seen=0
  for(let t=1;t<=limit&&sim.state.status==='running';t++){
    let bits=0
    if(t===start)bits=A
    else if(skill&&t>start){
      if((t-start)%pace===1){
        s=readState(sim.snapshot())
        const p=s.p,way=s.levels[s.level].way as number[][]
        if(s.phase===0){tape.push(packFree(A,480,270));sim.step(tape[tape.length-1]);continue}
        s.bossAct=bossAct;s.climbs=goal==='climb';s.around=around(s)
        if(s.level!==level){level=s.level;next=0}
        if(p.safe>last+20){hits++;if(p.safe>54){let best=1e9;for(let k=0;k<way.length&&k<=next;k++){const d=Math.abs(way[k][0]-p.x)+Math.abs(way[k][1]-p.y);if(d<best){best=d;next=k}}}}
        last=p.safe
        next=Math.min(way.length-1,arrived(s,rules,way,next,p.x,p.y,p.ride,!!p.on))
        // A run never turns back for a place it has jumped over.
        if(rules.run)while(next<way.length-1&&way[next][0]<p.x-.3)next++
        // Too few things for the exit: go back for the nearest ones that are left.
        if(rules.collect&&next>=way.length-1&&s.got<s.count){const k=way.findIndex(w=>w[2]===2&&s.prizes[w[3]].on);if(k>=0)next=k}
        if(next!==far){far=next;since=t}
        // Nothing new for ten seconds: take a few steps back and try again.
        const lost=t-since>300&&!(s.chief&&s.chief.on&&s.chief.hp>0)&&(t-since)%300<24
        let best=-1e9,pick=plan
        // The way there first. Fewer jumps are tried the other way and on the spot.
        const to=Math.sign(way[next][0]-p.x)||1,dirs=rules.run?[1]:[to,-to,0],delays=p.on||p.coyote>0?skill>1?[0,3,7,12,18,25]:[0,8]:[],offer=(value:Plan,liked=0)=>{
          const score=dream(s,rules,value,held,next,horizon)+liked
          if(score>best+1e-6){best=score;pick=value}
        }
        // Going on with a jump that was planned a moment ago, or it would be put off for ever.
        const gone=t-made
        if(plan.jump+plan.hold>gone||plan.again+12>gone&&plan.again>=0)offer({...plan,jump:plan.jump-gone,again:plan.again<0?-1:Math.max(0,plan.again-gone),stop:plan.stop&&Math.max(1,plan.stop-gone)},9)
        for(const dir of dirs){
          offer({dir,jump:-1,hold:0,again:-1})
          if(dir&&!rules.run)for(const stop of [4,14])offer({dir,jump:-1,hold:0,again:-1,stop})
          for(const jump of dir===dirs[0]?delays:dir?delays.slice(0,2):delays.slice(0,1))for(const hold of skill>1?[5,16]:[16])offer({dir,jump:held&&!jump?1:jump,hold,again:-1})
          if(!p.on){
            if(held)for(const hold of [5,rules.leap==='glide'?46:14])offer({dir,jump:0,hold,again:-1})
            if(rules.leap==='double'&&p.more>0||rules.leap==='wall')for(const again of [1,6,12])offer({dir,jump:-1,hold:0,again})
            if(rules.leap==='glide'&&!held)offer({dir,jump:0,hold:46,again:-1})
          }
        }
        plan=lost&&!rules.run?{dir:-to,jump:-1,hold:0,again:-1,stop:12}:pick;made=t;extra=0
        const front=(q:State,far:number,high=1.6)=>(q.x-p.x)*p.face>-.3&&(q.x-p.x)*p.face<far&&Math.abs(q.y-p.y)<high,ahead=(far:number,high?:number)=>s.foes.some((f:State)=>!f.off&&front(f,far,high))||!!s.chief&&s.chief.on&&s.chief.hp>0&&front(s.chief,far+1,3)
        if(s.fuel>=1&&(act==='shoot'&&ahead(9,.8)||act==='swing'&&ahead(2.4)||act==='bomb'&&ahead(4.2,4)||act==='shield'&&ahead(3.5,3)))extra=B
        if(s.tw.fill>=1&&p.on&&t-seen>9){seen=t;extra|=C}
      }
      const k=t-made+1,dir=rules.run||plan.stop&&k>plan.stop?0:plan.dir
      const jump=k>plan.jump&&plan.hold>0&&k<=plan.jump+plan.hold||plan.again>=0&&k>plan.again&&k<=plan.again+12
      bits=(dir>0?R:dir<0?L:0)|(jump?A:0)|(k===1?extra:0)
      held=jump
    }
    const pack=packFree(bits,480,270)
    tape.push(pack)
    out.update=Math.max(out.update,sim.step(pack))
    if(look&&t%look===0){const frame=sim.frame();out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)}
  }
  s=readState(sim.snapshot())
  return {...sim.state,...out,level:s.level,got:s.all,hp:s.hp,hits,tape}
}
export type FairPlatform={spec:PlatformSpec;project:CreativeProject;tries:number;fair:boolean;win?:PlatformResult}
/** Plays the whole game and makes it easier in small steps until it can be won. */
export function balancePlatform(input:PlatformSpec,most=6,budget=60_000,make=buildPlatform):FairPlatform{
  let spec=cleanPlatform(input),project=make(spec),left=budget
  for(let tries=1;;tries++){
    let win:PlatformResult|undefined
    for(const skill of [2,1]){
      const run=flyPlatform(project,{skill,look:skill>1?25:0,limit:Math.min(16_000,left)})
      left-=run.tick
      if(run.status==='won'){win=run;break}
      if(left<=2000)break
    }
    if(win||tries>=most||left<=3000)return {spec,project,tries,fair:!!win,win}
    const {tune}=spec
    spec={...spec,hearts:Math.min(9,spec.hearts+1),tune:{...tune,foes:Math.max(40,Math.round(tune.foes*.9)),rise:Math.max(25,Math.round(tune.rise*.82)),time:Math.min(400,Math.round(tune.time*1.2)),dangers:Math.round(tune.dangers*.7)}}
    project=make(spec)
  }
}
