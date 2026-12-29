import {dynamicCall} from '../../creative/free/dynamics'
import {bounces} from './engine'
import {forces,upright,type AimSpec} from './types'

// The rules of movement of engine.ts once more, so the test player can throw
// in its head. A test compares both.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
type Goal=AimSpec['goal']
export type Throw={got:number;ticks:number;ball:State;balls:State[];things:State[];near:number;lost:boolean}
const copy=(list:State[])=>list.map(item=>({...item}))
/** Throws the ball of a state. `rest` ends early when nothing more can happen. */
export function throwBall(s:State,goal:Goal,aim:number,force:number,most=420):Throw{
  const {pull,drag,speed}=forces({goal}),up=upright({goal}),walls=copy(s.walls),balls=copy(s.balls),things=copy(s.things),marks=copy(s.marks),zones=s.zones as State[]
  const at=(s.balls as State[]).indexOf(s.ball),ball=balls[at<0?balls.length-1:at],land={...s.land},spend=()=>{}
  let beat=s.beat,got=s.got,awake=s.awake,near=1e9,lost=false,t=0,slow=s.slow,pulled=s.pull,grow=s.grow
  ball.vx=Math.cos(aim)*force*speed;ball.vy=Math.sin(aim)*force*speed
  const reach=(m:State)=>m.r*(grow>0?1.4:1)
  const stir=()=>{
    beat+=slow>0?.4:1;if(slow>0)slow--;if(pulled>0)pulled--;if(grow>0)grow--
    for(const b of walls)if(b.f){const a=Math.sin(beat*b.f+b.q),x=b.x0+a*b.ax,y=b.y0+a*b.ay;b.vx=x-b.x;b.vy=y-b.y;b.x=x;b.y=y}
    for(const m of marks)if(m.f){const a=Math.sin(beat*m.f+m.q);m.x=m.x0+a*m.ax;m.y=m.y0+a*m.ay}
  }
  const hit=()=>{got=goal==='golf'?1:got+1}
  if(goal==='topple'){
    for(t=1;t<=Math.min(most,215);t++){
      stir()
      const list=[land,...walls]
      for(const q of balls)if(q.on){q.vx+=s.wind*.1;list.push(q);if(q.x>s.edge-2.2)awake=1}
      if(awake)for(const b of things)if(b.on){b.ox=b.vx;b.oy=b.vy;list.push(b)}
      dynamicCall('stepBodies',[list,pull],spend)
      let fast=0,live=0
      for(const b of things){
        if(!b.on)continue
        if(awake){
          const hurt=Math.hypot(b.vx-b.ox,b.vy-b.oy-.6)-2.2
          if(hurt>0)b.hp-=hurt
          if(b.hp<=0||b.x>25||b.x<-1||b.y>1){b.on=0;if(!b.k)got++;continue}
          if(Math.hypot(b.vx,b.vy)>.7)fast=1
        }
        if(!b.k&&ball.on)near=Math.min(near,Math.hypot(b.x-ball.x,b.y-ball.y))
      }
      for(const q of balls)if(q.on){if(q.x>26||q.x<-1||q.y>2)q.on=0;else{live=1;if(Math.hypot(q.vx,q.vy)>.7)fast=1}}
      if(t>210||t>20&&!fast||!live&&!awake)break
    }
    return {got,ticks:t,ball,balls,things,near,lost}
  }
  const bounce=bounces[goal]
  const bump=(q:State,b:State)=>{
    let dx=q.x-b.x,nx=0,ny=0,deep=0
    const dy=q.y-b.y
    if(b.k===2){
      let d=Math.hypot(dx,dy)
      if(d>=q.r+b.w)return
      if(d<.001){dx=1;d=1}
      nx=dx/d;ny=dy/d;deep=q.r+b.w-d
    }else{
      const ex=dx-Math.max(-b.w,Math.min(b.w,dx)),ey=dy-Math.max(-b.h,Math.min(b.h,dy)),d=Math.hypot(ex,ey)
      if(d>=q.r)return
      if(d>.001){nx=ex/d;ny=ey/d;deep=q.r-d}
      else if(b.w-Math.abs(dx)<b.h-Math.abs(dy)){nx=dx<0?-1:1;deep=q.r+b.w-Math.abs(dx)}
      else{ny=dy<0?-1:1;deep=q.r+b.h-Math.abs(dy)}
    }
    q.x+=nx*deep;q.y+=ny*deep
    if(goal==='targets'){q.on=0;return}
    const v=(q.vx-b.vx)*nx+(q.vy-b.vy)*ny
    if(v<0){
      const e=b.k===2?1.15:bounce
      q.vx-=(1+e)*v*nx;q.vy-=(1+e)*v*ny
      if(up&&ny<-.5){q.vx*=.9;q.land=Math.max(1,q.land)}
    }
  }
  const knock=(a:State,b:State)=>{
    if(!a.on||!b.on||a.gut||b.gut)return
    const dx=b.x-a.x,dy=b.y-a.y,r=a.r+b.r
    if(Math.abs(dx)>=r||Math.abs(dy)>=r)return
    const d=Math.hypot(dx,dy)
    if(d>=r||d<.001)return
    const nx=dx/d,ny=dy/d,push=(r-d)/(a.m+b.m)
    a.x-=nx*push*b.m;a.y-=ny*push*b.m;b.x+=nx*push*a.m;b.y+=ny*push*a.m
    const v=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny
    if(v<=0)return
    const j=1.9*v/(a.m+b.m)
    a.vx-=j*b.m*nx;a.vy-=j*b.m*ny;b.vx+=j*a.m*nx;b.vy+=j*a.m*ny
  }
  const lure=(q:State,strong:number)=>{
    let best=7,to:State
    for(const m of goal==='pins'||goal==='pocket'?balls:marks)if(m.on&&(goal!=='pins'&&goal!=='pocket'||m.k===1&&!m.fall)){const d=Math.hypot(m.x-q.x,m.y-q.y);if(d<best&&d>.1){best=d;to=m}}
    if(to){q.vx+=(to.x-q.x)/best*strong;q.vy+=(to.y-q.y)/best*strong}
  }
  const settle=(q:State)=>{
    if(up){
      if(pulled>0&&q.k===0&&!q.land)lure(q,.016)
      if(q.land&&++q.land>18||q.x>25||q.x<-1)q.on=0
      return
    }
    let f=goal==='pins'?q.k?.008:drag:drag
    for(const z of zones)if(Math.abs(q.x-z.x)<z.w&&Math.abs(q.y-z.y)<z.h){
      if(z.k===1)f*=4
      else if(z.k===3)f*=.25
      else if(z.k===4){if(q.vx||q.vy){q.vx+=z.ax;q.vy+=z.ay}}
      else if(z.k===2&&Math.abs(q.x-z.x)<z.w-.15&&Math.abs(q.y-z.y)<z.h-.15){q.on=0;lost=true;return}
    }
    if(pulled>0&&q.k===0&&(q.vx||q.vy))lure(q,.007)
    const v=Math.hypot(q.vx,q.vy)
    if(v<=f){q.vx=0;q.vy=0}else{const g=(v-f)/v;q.vx*=g;q.vy*=g}
    if(goal==='golf'){
      const m=marks[0],dx=m.x-q.x,dy=m.y-q.y,d=Math.hypot(dx,dy)
      near=Math.min(near,d)
      if(d<reach(m)&&v<.3){q.on=0;hit()}
      else if(d<reach(m)*1.7&&v>0&&d>.01){q.vx+=dx/d*.012;q.vy+=dy/d*.012}
    }else if(goal==='pocket'){
      for(const m of marks)if(Math.hypot(q.x-m.x,q.y-m.y)<reach(m)){q.on=0;if(q.k)hit();else lost=true;return}
    }else if(goal==='pins'){
      if(q.k===0){
        if(!q.gut&&Math.abs(q.y-7.2)>2.75)q.gut=1
        if(q.gut){q.y=7.2+(q.y<7.2?-3.05:3.05);q.vy=0}
        if(q.x>22.6)q.on=0
      }else if(q.fall){if(++q.fall>26)q.on=0}
      else if(Math.hypot(q.vx,q.vy)>.03){q.fall=1;hit()}
    }else if(q.x>23.2||q.x<.6||q.y<1.9||q.y>12.5)q.on=0
  }
  for(t=1;t<=most;t++){
    stir()
    for(let h=0;h<2;h++){
      for(const q of balls){
        if(!q.on)continue
        const from=q.y
        if(up){q.vy+=pull/2;q.vx+=s.wind/2}
        q.x+=q.vx/2;q.y+=q.vy/2
        for(const b of walls)bump(q,b)
        if(goal==='hoop'){
          const m=marks[0]
          if(q.k===0&&!q.fall)near=Math.min(near,Math.hypot(q.x-m.x,q.y-m.y+.5))
          if(q.on&&q.k===0&&q.fall===0&&q.vy>0&&from<=m.y&&q.y>m.y&&Math.abs(q.x-m.x)<reach(m)){q.fall=1;hit()}
        }
        if(goal==='targets'&&q.on)for(const m of marks)if(m.on&&q.on){const d=Math.hypot(q.x-m.x,q.y-m.y);near=Math.min(near,d);if(d<reach(m)){m.on=0;q.on=0;hit()}}
      }
      if(!up)for(let k=0;k<balls.length;k++)for(let j=k+1;j<balls.length;j++)knock(balls[k],balls[j])
    }
    for(const q of balls)if(q.on)settle(q)
    if(goal==='targets'&&marks.every(m=>!m.on))for(const m of marks)m.on=1
    if(up?balls.every(q=>!q.on)||t>=190:t>420||balls.every(q=>!q.on||!q.vx&&!q.vy&&!q.fall))break
  }
  return {got,ticks:t,ball,balls,things,near,lost}
}
/** Points for stones in the circle, as the game counts them. */
export function stones(balls:State[],m:State,grow:number){
  let mine=0,yours=0
  for(const q of balls)if(q.on){
    const d=Math.hypot(q.x-m.x,q.y-m.y)/(m.r*(grow>0?1.4:1)),p=d<.36?3:d<.7?2:d<1.1?1:0
    if(q.k===2)yours+=p;else mine+=p
  }
  return [mine,yours]
}
