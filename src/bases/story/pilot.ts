import {createFree,packFree} from '../../creative/free/game'
import type {CreativeProject} from '../../creative/types'
import {readState} from '../action/pilot'
import {buildStory,cleanStory,type StorySpec} from './index'

// A test player for the adventure base. It follows the marked way through the
// main quests like a careful person: walks around things, talks, gathers,
// makes what is missing, and fights when it has to.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
export type StoryResult={status:'running'|'won'|'lost';tick:number;score:number;done:number;falls:number;hits:number;wrong:number
  update:number;draw:number;commands:number;tape:number[]}
const L=1,R=2,U=4,D=8,A=16,B=32,C=64,cell=.5
const directions=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]

/** The way to a spot around everything solid, as points. `fear` keeps away from enemies. */
export function walk(s:State,tx:number,ty:number,fear:{x:number;y:number;r:number}[]=[]):number[][]{
  const {w,h,props,wells,folk}=s.at,cols=Math.floor(w/cell),lines=Math.floor(h/cell),block=new Uint8Array(cols*lines),middle=(c:number)=>(c+.5)*cell
  const fill=(x:number,y:number,r:number)=>{
    for(let c=Math.max(0,Math.floor((x-r)/cell));c<=Math.min(cols-1,Math.floor((x+r)/cell));c++)for(let l=Math.max(0,Math.floor((y-r)/cell));l<=Math.min(lines-1,Math.floor((y+r)/cell));l++)
      if(Math.hypot(middle(c)-x,middle(l)-y)<r)block[l*cols+c]=1
  }
  for(const p of props)if(p[3])fill(p[1],p[2],p[3]+.4)
  for(const p of wells)if(p[4]>0)fill(p[1],p[2],.9)
  for(const p of folk)fill(p[1],p[2],.82)
  const at=(x:number,y:number)=>Math.min(lines-1,Math.max(0,Math.floor(y/cell)))*cols+Math.min(cols-1,Math.max(0,Math.floor(x/cell)))
  const from=at(s.p.x,s.p.y),goal=at(tx,ty),cost=new Float32Array(cols*lines).fill(1e9),back=new Int32Array(cols*lines).fill(-1),heap:[number,number][]=[[0,from]]
  const near=(k:number)=>Math.hypot(middle(k%cols)-tx,middle(Math.floor(k/cols))-ty)
  cost[from]=0
  let best=from
  while(heap.length){
    let low=0
    for(let k=1;k<heap.length;k++)if(heap[k][0]<heap[low][0])low=k
    const [,k]=heap.splice(low,1)[0]
    if(near(k)<near(best))best=k
    if(k===goal||near(k)<.4)break
    const c=k%cols,l=Math.floor(k/cols)
    for(const [dx,dy] of directions){
      const x=c+dx,y=l+dy,next=y*cols+x
      if(x<0||y<0||x>=cols||y>=lines||block[next]&&next!==goal||dx&&dy&&(block[l*cols+x]||block[y*cols+c]))continue
      const danger=fear.reduce((n,f)=>n+Math.max(0,f.r-Math.hypot(middle(x)-f.x,middle(y)-f.y))*5,0),price=cost[k]+Math.hypot(dx,dy)+danger
      if(price<cost[next]-1e-4){cost[next]=price;back[next]=k;heap.push([price+near(next)/cell,next])}
    }
  }
  const way:number[][]=[]
  for(let k=best;k>=0&&k!==from;k=back[k])way.unshift([middle(k%cols),middle(Math.floor(k/cols))])
  return way
}
const steer=(dx:number,dy:number)=>(dx>.09?R:dx<-.09?L:0)|(dy>.09?D:dy<-.09?U:0)

/** `skill` 0 does nothing, 1 is a beginner, 2 a good player. */
export function flyStory(project:CreativeProject,{skill=2,limit=30_000,look=0,start=12}={}):StoryResult{
  const sim=createFree(project),out={update:0,draw:0,commands:0},tape:number[]=[],pace=skill>1?5:4
  const weapon=/"weapon":"(\w+)"/.exec(project.scripts[0].source)?.[1]??'none',far=weapon==='bow'||weapon==='magic'
  let s:State={},hits=0,safe=0,bits=0,tap=0,way:number[][]=[],aim='',made=-99,still=0,lastX=0,lastY=0,shy=0,beat=0
  for(let t=1;t<=limit&&sim.state.status==='running';t++){
    let now=0
    if(t===start)now=A
    else if(skill&&t>start){
      if((t-start)%pace===1){
        s=readState(sim.snapshot());bits=0;tap=0
        const p=s.p,g=s.goal
        if(p.safe>safe+20)hits++
        safe=p.safe
        if(s.phase===0)tap=A
        else if(s.talk){
          const talk=s.talk,last=talk.at>=talk.pages.length-1
          if(talk.ask>=0&&last){const options=s.quests[talk.ask].opts;tap=options[talk.opt].good?A:D}else tap=A
        }else if(s.menu){
          const wanted=g.make>=0?100+g.make:-1,at=s.menu.list.indexOf(wanted)
          tap=wanted<0?B:s.menu.at===at?A:s.menu.at<at?R:L
        }else if(s.phase===1&&s.gate<=0){
          const moved=Math.hypot(p.x-lastX,p.y-lastY)
          still=moved<.05?still+1:0;lastX=p.x;lastY=p.y
          const foes=(s.foes as State[]).filter(f=>f.hp>0),closest=foes.reduce<State>((best,f)=>!best||Math.hypot(f.x-p.x,f.y-p.y)<Math.hypot(best.x-p.x,best.y-p.y)?f:best,undefined)
          const d=closest?Math.hypot(closest.x-p.x,closest.y-p.y):99,armed=weapon!=='none'
          const hunt=armed&&closest&&(d<(far?7:3.6)||s.goal.place===s.here&&s.quests[s.line[s.done]]?.task===1&&s.q[s.line[s.done]]===1&&d<9)
          const dart=skill>1&&(s.darts as State[]).find(b=>{const dx=p.x-b.x,dy=p.y-b.y,along=(dx*b.vx+dy*b.vy)/Math.hypot(b.vx,b.vy);return along>0&&along<3&&Math.abs(dx*b.vy-dy*b.vx)/Math.hypot(b.vx,b.vy)<.8})
          if(g.make>=0)tap=B
          else if(dart){const n=Math.hypot(dart.vx,dart.vy),cross=(p.x-dart.x)*dart.vy-(p.y-dart.y)*dart.vx,side=cross>0?1:-1;bits=steer(side*dart.vy/n,-side*dart.vx/n)}
          else if(hunt){
            const dx=closest.x-p.x,dy=closest.y-p.y,charging=closest.n<0&&closest.act>0,reach=(far?6.5:1.75)+closest.r
            if(charging&&d<7&&skill>1){const a=closest.a+Math.PI/2,side=Math.sign((p.x-closest.x)*Math.cos(a)+(p.y-closest.y)*Math.sin(a))||1;bits=steer(side*Math.cos(a),side*Math.sin(a));if(d<reach&&p.cool<=0)tap=A}
            else if(d>reach){if(!way.length||t-made>24||aim!=='foe'){way=walk(s,closest.x,closest.y);made=t;aim='foe'}while(way.length&&Math.hypot(way[0][0]-p.x,way[0][1]-p.y)<.3)way.shift();if(way.length)bits=steer(way[0][0]-p.x,way[0][1]-p.y)}
            else{
              if(p.cool<=2&&s.by<0&&(skill>1||beat++%3===0))tap=A
              // Steps back between two strokes, but not into a corner.
              if(d<(far?3.6:closest.r+.95)&&(p.cool>4||far)&&skill>1)bits=steer(-dx,-dy)
              else if(s.by>=0)bits=steer(dy,-dx)
              if(p.x<1.5&&bits&L||p.x>s.at.w-1.5&&bits&R)bits=(bits&~(L|R))|(p.y<s.at.h/2?D:U)
              if(p.y<1.5&&bits&U||p.y>s.at.h-1.5&&bits&D)bits=(bits&~(U|D))|(p.x<s.at.w/2?R:L)
            }
          }else if(g.on){
            const gate=g.place!==s.here,c=s.line[s.done],q=s.quests[c],who=s.q[c]===0||q.task===3||q.task===0&&s.bag[q.to]>=q.need||q.task===1&&s.qn[c]>=q.need?q.who:q.task===2?q.to:-1
            const door=gate?(s.at.gates as number[][]).find(b=>b[0]===g.ax&&b[1]===g.ay):undefined,near=Math.hypot(g.ax-p.x,g.ay-p.y)
            const well=who<0&&!gate&&(s.at.wells as number[][]).find(b=>b[1]===g.ax&&b[2]===g.ay&&b[4]>0)
            if(door&&near<1.3){const out=[[1,0],[0,-1],[-1,0],[0,1]][door[5]];bits=steer(out[0]?out[0]:Math.abs(door[0]-p.x)>.3?door[0]-p.x:0,out[1]?out[1]:Math.abs(door[1]-p.y)>.3?door[1]-p.y:0)}
            else if(who>=0&&!gate&&s.by===who)tap=A
            else if(well&&near<1.75){if(p.cool<=2)tap=A}
            else{
              const key=[s.here,g.ax,g.ay].join()
              if(key!==aim||t-made>(armed||!foes.length?90:20)||still>5||!way.length){way=walk(s,g.ax,g.ay,armed?[]:foes.map(f=>({x:f.x+Math.cos(f.a)*1.4,y:f.y+Math.sin(f.a)*1.4,r:4.2})));aim=key;made=t}
              while(way.length&&Math.hypot(way[0][0]-p.x,way[0][1]-p.y)<.3)way.shift()
              const to=way[0]??[g.ax,g.ay]
              bits=steer(to[0]-p.x,to[1]-p.y)
              if(still>8){bits=[R,D,L,U][(shy++)%4];still=0}
            }
          }
          if(s.tw.fill>=1&&t%4===0)tap|=C
        }
      }
      now=bits|((t-start)%pace===1?tap:0)
    }
    const pack=packFree(now,480,270)
    tape.push(pack)
    out.update=Math.max(out.update,sim.step(pack))
    if(look&&t%look===0){const frame=sim.frame();out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)}
  }
  s=readState(sim.snapshot())
  return {...sim.state,...out,done:s.done,falls:s.falls,hits,wrong:s.wrong,tape}
}
export type FairStory={spec:StorySpec;project:CreativeProject;tries:number;fair:boolean;win?:StoryResult}
/** Plays the whole story and makes it easier in small steps until it can be finished. */
export function balanceStory(input:StorySpec,most=5,budget=80_000,make=buildStory):FairStory{
  let spec=cleanStory(input),project=make(spec),left=budget
  for(let tries=1;;tries++){
    let win:StoryResult|undefined
    for(const skill of [2,1]){
      const run=flyStory(project,{skill,look:skill>1?25:0,limit:Math.min(30_000,left)})
      left-=run.tick
      if(run.status==='won'){win=run;break}
      if(left<=3000)break
    }
    if(win||tries>=most||left<=4000)return {spec,project,tries,fair:!!win,win}
    const {tune}=spec
    spec={...spec,hearts:Math.min(9,spec.hearts+1),lives:Math.min(9,spec.lives+1),tune:{...tune,foes:Math.max(30,Math.round(tune.foes*.8)),power:Math.min(300,Math.round(tune.power*1.2))}}
    project=make(spec)
  }
}
