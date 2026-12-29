import {toolSource} from '../kit'
import {forces,lane,upright,type AimSpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
/** How much of its speed something keeps when it bounces. */
export const bounces={topple:.2,hoop:.62,targets:0,golf:.72,slide:.6,pins:.5,pocket:.82}
/** How far from the middle a rival may land, in units. */
export const misses={easy:2.6,normal:1.8,hard:1.1}
export const shoves={bomb:3.2}

export function worldModule(spec:AimSpec){
  const {goal}=spec,solid=goal==='topple'
  return `${toolSource}
// Builds a stage from its numbers.
function enter(n){
  let q=s.stages[n];
  s.level=n;s.got=0;s.had=0;s.need=q.need;s.shots=q.shots;s.theirs=q.shots;s.left=q.time;s.wind=q.wind;
  s.mode=0;s.beat=0;s.awake=0;s.turn=0;s.edge=99;s.stuck=[];s.spot={x:q.ball[0],y:q.ball[1]};s.decor=q.decor;
  s.walls=[];s.zones=[];s.marks=[];s.things=[];s.balls=[];
  for(let b of q.walls){
    let w=${solid?'rigidBody(b[1],b[2],b[3]*2,b[4]*2,0)':'{x:b[1],y:b[2],w:b[3],h:b[4],vx:0,vy:0}'};
    w.k=b[0];w.x0=b[1];w.y0=b[2];w.ax=b[5];w.ay=b[6];w.f=b[7];w.q=b[8];s.walls.push(w);
  }
  for(let b of q.zones)s.zones.push({k:b[0],x:b[1],y:b[2],w:b[3],h:b[4],ax:b[5],ay:b[6]});
  for(let b of q.marks)s.marks.push({n:b[0],x:b[1],y:b[2],r:b[3],x0:b[1],y0:b[2],ax:b[4],ay:b[5],f:b[6],q:b[7],on:1});
  for(let b of q.balls)s.balls.push({x:b[1],y:b[2],vx:0,vy:0,r:b[3],m:1,k:b[0],n:b[4],on:1,fall:0,gut:0,land:0,act:'none'});${when(solid,`
  for(let b of q.things){
    let t=rigidBody(b[1],b[2],b[3],b[4],[0.8,1.2,2.4,0.9][b[0]]*b[3]*b[4]);
    t.k=b[0];t.n=b[5];t.on=1;t.hp=[2.6,13,34,2.2][b[0]];t.friction=0.75;t.bounce=0.04;t.ox=0;t.oy=0;
    s.edge=min(s.edge,b[1]-b[3]/2);s.things.push(t);
  }`)}
  stir();
  ready();
  s.aim=${goal==='golf'||goal==='pocket'?'atan2(s.marks[0].y-s.ball.y,s.marks[0].x-s.ball.x)':upright(spec)?'-0.72':'0'};s.force=${upright(spec)?'0.62':'0.5'};${when(goal==='pocket',`
  s.aim=0;`)}
}
// The next ball on its place.
function ready(){
  let b=s.kit[s.turn%s.kit.length];
  s.mode=0;s.fly=0;s.used=0;s.drag=0;s.far=0;s.hot=0;s.had=s.got;
  ${goal==='golf'||goal==='pocket'?`let q=0;for(let a of s.balls)if(a.k===0)q=a;
  if(!q){q=fresh(s.spot.x,s.spot.y);s.balls.push(q);}
  if(!q.on){q.x=s.spot.x;q.y=s.spot.y;q.on=1;}
  q.vx=0;q.vy=0;q.gut=0;s.spot={x:q.x,y:q.y};s.ball=q;`:
  `s.balls=s.balls.filter(q=>q.on&&${goal==='slide'?'1':'q.k>0&&!q.fall'});
  s.ball=fresh(s.spot.x,s.spot.y);s.balls.push(s.ball);`}
  s.ball.act=b.act;s.ball.n=s.turn%s.kit.length;s.ball.m=${goal==='pins'?"b.act==='heavy'?6:3.4":"b.act==='heavy'?2:1"};${when(solid,`
  s.ball.mass=b.act==='heavy'?5:2.4;`)}
}
function fresh(x,y){
  ${solid?`let q=rigidBody(x,y,${forces(spec).r*2},${forces(spec).r*2},2.4);q.friction=0.6;q.bounce=0.25;`:'let q={x:x,y:y,vx:0,vy:0};'}
  q.r=${forces(spec).r};q.k=0;q.n=0;q.on=1;q.fall=0;q.gut=0;q.land=0;q.act='none';q.m=1;
  return q;
}
// Things that move by themselves.
function stir(){
  s.beat+=s.slow>0?0.4:1;
  if(s.slow>0)s.slow--;if(s.pull>0)s.pull--;if(s.grow>0)s.grow--;if(s.see>0)s.see--;
  for(let b of s.walls)if(b.f){let a=sin(s.beat*b.f+b.q),x=b.x0+a*b.ax,y=b.y0+a*b.ay;b.vx=x-b.x;b.vy=y-b.y;b.x=x;b.y=y;}
  for(let m of s.marks)if(m.f){let a=sin(s.beat*m.f+m.q);m.x=m.x0+a*m.ax;m.y=m.y0+a*m.ay;}
}
function reach(m){return m.r*(s.grow>0?1.4:1);}
function moreShots(n){s.shots+=n;}
function sight(ticks){s.see=max(s.see,ticks);}
function slowDown(ticks){s.slow=max(s.slow,ticks);}
function magnet(ticks){s.pull=max(s.pull,ticks);}
function grow(ticks){s.grow=max(s.grow,ticks);}
function moreTime(n){s.left+=n*30;}`
}

/** The rules of movement. mirror.ts has the same rules for the test player. */
export function physicsModule(spec:AimSpec){
  const {goal}=spec,{pull,drag}=forces(spec),up=upright(spec),bounce=bounces[goal]
  if(goal==='topple')return `// Falling and toppling. Buildings sleep until a ball comes near.
function roll(){
  let list=[s.land],near=0;
  for(let b of s.walls)list.push(b);
  for(let q of s.balls)if(q.on){q.vx+=s.wind*0.1;list.push(q);if(q.x>s.edge-2.2)s.awake=1;}
  if(s.awake)for(let b of s.things)if(b.on){b.ox=b.vx;b.oy=b.vy;list.push(b);}
  stepBodies(list,${pull});
  if(s.awake)for(let b of s.things)if(b.on){
    let hurt=hypot(b.vx-b.ox,b.vy-b.oy-0.6)-2.2;
    if(hurt>0)b.hp-=hurt;
    if(b.hp<=0||b.x>25||b.x<-1||b.y>1)smash(b);
  }
  for(let q of s.balls)if(q.on&&(q.x>26||q.x<-1||q.y>2))q.on=0;
}
function smash(b){
  b.on=0;
  if(b.k===0){s.got++;gain(100,b.x,b.y-0.6);s.did.score++;s.shake=8;spark(0,b.x,b.y,1.4,s.look.accent,20);sound('coin');}
  else{gain(b.k===3?10:15);spark(0,b.x,b.y,0.9,b.k===3?s.look.glass:s.look.dust,16);sound(b.k===3?'glass':'hit');}
}
function boom(x,y,range){
  s.awake=1;s.shake=12;spark(1,x,y,range,s.look.danger,14);spark(0,x,y,range*0.8,s.look.accent,28);sound('boom');
  for(let b of s.things)if(b.on){
    let dx=b.x-x,dy=b.y-y,d=max(0.4,hypot(dx,dy));
    if(d<range){
      let v=13*(1.15-d/range);
      b.vx+=dx/d*v;b.vy+=dy/d*v-1.5;b.hp-=v*(b.k===2?0.4:0.7);
      if(b.hp<=0)smash(b);
    }
  }
}
function still(){
  let live=0,fast=0;
  for(let q of s.balls)if(q.on){live=1;if(hypot(q.vx,q.vy)>0.7)fast=1;}
  if(s.awake)for(let b of s.things)if(b.on&&hypot(b.vx,b.vy)>0.7)fast=1;
  if(s.fly>210||s.fly>20&&!fast||!live&&!s.awake){
    s.awake=0;for(let b of s.things){b.vx=0;b.vy=0;b.spin=0;}
    return 1;
  }
  return 0;
}`
  return `// Balls, walls and places. Every tick has two half steps, so nothing jumps through a wall.
function roll(){
  let n=s.balls.length;
  for(let h=0;h<2;h++){
    for(let q of s.balls){
      if(!q.on)continue;${when(up,`
      let from=q.y;
      q.vy+=${pull/2};q.vx+=s.wind/2;`)}
      q.x+=q.vx/2;q.y+=q.vy/2;
      for(let b of s.walls)bump(q,b);${when(goal==='hoop',`
      let m=s.marks[0];
      if(q.on&&q.k===0&&q.fall===0&&q.vy>0&&from<=m.y&&q.y>m.y&&abs(q.x-m.x)<reach(m)){q.fall=1;hit(m,q);}`)}${when(goal==='targets',`
      if(q.on)for(let m of s.marks)if(m.on&&q.on&&hypot(q.x-m.x,q.y-m.y)<reach(m)){m.on=0;q.on=0;hit(m,q);}`)}
    }${when(!up,`
    for(let k=0;k<n;k++)for(let j=k+1;j<n;j++)knock(s.balls[k],s.balls[j]);`)}
  }
  for(let q of s.balls)if(q.on)settle(q);${when(goal==='targets',`
  let left=0;for(let m of s.marks)left+=m.on;
  if(!left)for(let m of s.marks)m.on=1;`)}
}
function bump(q,b){
  let dx=q.x-b.x,dy=q.y-b.y,nx=0,ny=0,deep=0;
  if(b.k===2){
    let d=hypot(dx,dy);
    if(d>=q.r+b.w)return;
    if(d<0.001){dx=1;d=1;}
    nx=dx/d;ny=dy/d;deep=q.r+b.w-d;
  }else{
    let ex=dx-clamp(dx,-b.w,b.w),ey=dy-clamp(dy,-b.h,b.h),d=hypot(ex,ey);
    if(d>=q.r)return;
    if(d>0.001){nx=ex/d;ny=ey/d;deep=q.r-d;}
    else if(b.w-abs(dx)<b.h-abs(dy)){nx=dx<0?-1:1;deep=q.r+b.w-abs(dx);}
    else{ny=dy<0?-1:1;deep=q.r+b.h-abs(dy);}
  }
  q.x+=nx*deep;q.y+=ny*deep;${goal==='targets'?`
  // What is thrown at targets stays where it hits.
  if(s.stuck.length>8)s.stuck.shift();
  s.stuck.push({x:q.x,y:q.y,a:atan2(q.vy,q.vx),n:q.n});q.on=0;sound('hit');`:`
  let v=(q.vx-b.vx)*nx+(q.vy-b.vy)*ny;
  if(v<0){
    let e=b.k===2?1.15:${bounce};
    q.vx-=(1+e)*v*nx;q.vy-=(1+e)*v*ny;
    if(v<-0.06){sound(b.k===2?'spark':'step');if(b.k===2)spark(1,b.x,b.y,1,s.look.accent,10);}${when(up,`
    if(ny<-0.5){q.vx*=0.9;q.land=max(1,q.land);}`)}
  }`}
}${when(!up,`
function knock(a,b){
  if(!a.on||!b.on||a.gut||b.gut)return;
  let dx=b.x-a.x,dy=b.y-a.y,r=a.r+b.r;
  if(abs(dx)>=r||abs(dy)>=r)return;
  let d=hypot(dx,dy);
  if(d>=r||d<0.001)return;
  let nx=dx/d,ny=dy/d,push=(r-d)/(a.m+b.m);
  a.x-=nx*push*b.m;a.y-=ny*push*b.m;b.x+=nx*push*a.m;b.y+=ny*push*a.m;
  let v=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
  if(v<=0)return;
  let j=1.9*v/(a.m+b.m);
  a.vx-=j*b.m*nx;a.vy-=j*b.m*ny;b.vx+=j*a.m*nx;b.vy+=j*a.m*ny;
  if(v>0.04)sound(${goal==='pins'?"'hit'":"'click'"});
}`)}
// Friction, zones and what the places do with a ball.
function settle(q){${up?`
  if(s.pull>0&&q.k===0&&!q.land)lure(q,0.016);
  if(q.land&&++q.land>18||q.x>25||q.x<-1)q.on=0;`:`
  let f=${goal==='pins'?`q.k?0.008:${drag}`:drag};
  for(let z of s.zones)if(abs(q.x-z.x)<z.w&&abs(q.y-z.y)<z.h){
    if(z.k===1)f*=4;else if(z.k===3)f*=0.25;
    else if(z.k===4){if(q.vx||q.vy){q.vx+=z.ax;q.vy+=z.ay;}}
    else if(z.k===2&&abs(q.x-z.x)<z.w-0.15&&abs(q.y-z.y)<z.h-0.15){q.on=0;spark(0,q.x,q.y,1.2,s.look.water,18);note(s.w.again,s.look.danger);sound('alarm');return;}
  }
  if(s.pull>0&&q.k===0&&(q.vx||q.vy))lure(q,0.007);
  let v=hypot(q.vx,q.vy);
  if(v<=f){q.vx=0;q.vy=0;}else{let g=(v-f)/v;q.vx*=g;q.vy*=g;}${{golf:`
  let m=s.marks[0],dx=m.x-q.x,dy=m.y-q.y,d=hypot(dx,dy);
  if(d<reach(m)&&v<0.3){q.on=0;hit(m,q);}
  else if(d<reach(m)*1.7&&v>0&&d>0.01){q.vx+=dx/d*0.012;q.vy+=dy/d*0.012;}`,
  pocket:`
  for(let m of s.marks)if(hypot(q.x-m.x,q.y-m.y)<reach(m)){
    q.on=0;
    if(q.k)hit(m,q);else{s.shots=max(0,s.shots-1);note(s.w.again,s.look.danger);sound('alarm');}
    return;
  }`,
  pins:`
  if(q.k===0){
    if(!q.gut&&abs(q.y-7.2)>2.75){q.gut=1;sound('step');}
    if(q.gut){q.y=7.2+(q.y<7.2?-3.05:3.05);q.vy=0;}
    if(q.x>22.6)q.on=0;
  }else if(q.fall){if(++q.fall>26)q.on=0;}
  else if(hypot(q.vx,q.vy)>0.03){q.fall=1;hit(q,q);}`,
  slide:`
  if(q.x>23.2||q.x<0.6||q.y<1.9||q.y>12.5){q.on=0;spark(4,q.x,q.y,0.7,s.look.dust,14);}`,
  }[goal as 'golf'|'pocket'|'pins'|'slide']}`}
}
// Pulls a ball to the nearest thing that it should hit.
function lure(q,strong){
  let best=7,to=0;
  for(let m of ${goal==='pins'||goal==='pocket'?'s.balls':'s.marks'})if(m.on${goal==='pins'||goal==='pocket'?'&&m.k===1&&!m.fall':''}){let d=hypot(m.x-q.x,m.y-q.y);if(d<best&&d>0.1){best=d;to=m;}}
  if(to){q.vx+=(to.x-q.x)/best*strong;q.vy+=(to.y-q.y)/best*strong;}
}
function hit(m,q){
  s.got${goal==='golf'?'=1':'++'};s.did.score++;
  ${goal==='targets'?'let mid=abs(q.y-m.y)<m.r*0.35;gain(mid?50:20,m.x,m.y-0.8);':goal==='pins'?'gain(10,m.x,m.y-0.5);':`gain(${goal==='golf'?'50+s.shots*20':'30'},m.x,m.y-0.8);`}
  spark(1,m.x,m.y,1.3,s.look.good,14);spark(0,m.x,m.y,1.1,s.look.accent,${goal==='pins'?'10':'20'});${goal==='pins'?'':'note(s.w.hit,s.look.good);'}sound(${goal==='targets'?"'glass'":"'coin'"});
}
function boom(x,y,range){
  s.shake=10;spark(1,x,y,range,s.look.danger,14);spark(0,x,y,range*0.8,s.look.accent,26);sound('boom');${goal==='targets'?`
  for(let m of s.marks)if(m.on&&hypot(m.x-x,m.y-y)<range){m.on=0;hit(m,m);}`:up?'':`
  for(let q of s.balls)if(q.on&&q.k&&!q.gut){
    let dx=q.x-x,dy=q.y-y,d=max(0.3,hypot(dx,dy));
    if(d<range){q.vx+=dx/d*0.3*(1.1-d/range);q.vy+=dy/d*0.3*(1.1-d/range);}
  }`}
}
function still(){${up?`
  for(let q of s.balls)if(q.on&&s.fly<190)return 0;
  return 1;`:`
  if(s.fly>420){for(let q of s.balls){q.vx=0;q.vy=0;}return 1;}
  for(let q of s.balls)if(q.on&&(q.vx||q.vy||q.fall))return 0;
  return 1;`}
}`
}

export function flowModule(spec:AimSpec){
  const {goal,rival,level}=spec,up=upright(spec),ahead=lane(spec),{drag,speed}=forces(spec),used=[...new Set(spec.balls.map(item=>item.act))],has=(act:string)=>used.includes(act as never)
  return `// Aiming, flying and what a stage asks for.
function opening(){
  stir();
  if(s.clock>10&&(i.pressA||i.pressUp||i.tap)){s.phase=1;s.drag=0;note(s.w.level+' 1 / '+s.stages.length);sound('power');}
}
function playing(){
  music('${spec.look.music}',0.45+0.35*s.level/max(1,s.stages.length));
  if(i.pressC||i.tap&&i.x<250&&i.y>58&&i.y<104)s.push=1;
  if(s.gate>0){
    s.gate--;
    if(s.gate===20)enter(s.level+s.skip);
    return;
  }
  stir();
  if(s.mode===0)aiming();
  else if(s.mode===1)moving();${when(rival,`
  else theirTurn();`)}
}
function aiming(){
  if(--s.left<=0){again(s.w.late);return;}
  let turn=${up?'(i.down?1:0)-(i.up?1:0)':'(i.right?1:0)-(i.left?1:0)'},more=${up?'(i.right?1:0)-(i.left?1:0)':'(i.up?1:0)-(i.down?1:0)'},go=i.pressA;
  s.hot=turn||more?s.hot+1:0;
  s.aim+=turn*min(0.04,0.006+s.hot*0.001);
  s.force=clamp(s.force+more*0.014,0.08,1);
  // Pull back anywhere on the screen and let go.
  if(i.tap&&i.y>60){s.drag=1;s.far=0;s.gx=i.x;s.gy=i.y;}
  if(s.drag){
    let u=s.gx-i.x,v=s.gy-i.y;
    if(i.click){
      s.far=hypot(u,v);
      if(s.far>16){s.force=clamp(s.far/190,0.08,1);s.aim=${ahead?'atan2(u,-v)':'atan2(v,u)'};}
    }else{s.drag=0;if(s.far>16)go=1;}
  }
  ${up?'if(s.aim>1.6||s.aim<-3)s.aim=-0.3;s.aim=clamp(s.aim,-1.5,0.4);':ahead?'s.aim=clamp(s.aim,-0.5,0.5);':''}
  if(go)launch(s.ball,s.aim,s.force*${speed});
}
function launch(q,aim,v){
  q.vx=cos(aim)*v;q.vy=sin(aim)*v;
  s.shots--;s.turn++;s.mode=1;s.fly=0;s.did.shot++;
  spark(4,q.x,q.y,0.6,s.look.dust,12);sound(${goal==='topple'||goal==='hoop'?"'jump'":"'shot'"});
}
function moving(){
  let q=s.ball;
  s.fly++;
  if(!s.used&&q.on&&q.k===0&&s.fly>3&&(i.pressB||i.tap&&i.y>104)){${when(has('dash'),`
    if(q.act==='dash'){s.used=1;q.vx*=1.6;q.vy*=${up?'1.2':'1.6'};spark(1,q.x,q.y,1,s.look.accent,12);sound('power');}`)}${when(has('brake'),`
    if(q.act==='brake'){s.used=1;q.vx*=0.3;q.vy*=${up?'0.8':'0.3'};spark(1,q.x,q.y,1,s.look.good,12);sound('swing');}`)}${when(has('bomb'),`
    if(q.act==='bomb'){s.used=1;q.on=0;boom(q.x,q.y,${shoves.bomb});}`)}${when(has('split'),`
    if(q.act==='split'){s.used=1;twins(q);}`)}
  }${when(has('curve'),`
  if(q.act==='curve'&&q.on&&q.k===0){
    let w=((i.right?1:0)-(i.left?1:0))*0.022,vx=q.vx;
    q.vx=vx*cos(w)-q.vy*sin(w);q.vy=vx*sin(w)+q.vy*cos(w);
  }`)}
  roll();
  if(still())rest();
}${when(has('split'),`
function twins(q){
  for(let k=-1;k<2;k+=2){
    let a=fresh(q.x,q.y+k*${forces(spec).r*2.1}),w=k*0.16;
    a.vx=q.vx*cos(w)-q.vy*sin(w);a.vy=q.vx*sin(w)+q.vy*cos(w);a.n=q.n;a.m=q.m;s.balls.push(a);
  }
  spark(1,q.x,q.y,1.2,s.look.accent,12);sound('spark');
}`)}
// Everything has come to rest.
function rest(){${when(goal==='slide',`
  tally();`)}
  if(${goal==='slide'?rival?'s.got>=s.need&&s.shots<=0&&s.theirs<=0':'s.got>=s.need':'s.got>=s.need'}){cleared();return;}
  if(s.got<=s.had&&s.ball.k===0){s.did.miss++;}${when(rival,`
  if(s.ball.k===0&&s.theirs>0){s.mode=2;s.fly=0;note(s.w.rival,s.look.soft);return;}`)}
  if(s.shots<=0){again(s.w.again);return;}
  ready();
}
function cleared(){
  let more=max(0,s.shots)*25;
  s.did.level++;gain(50+more);sound('win');spark(1,s.ball.x,s.ball.y,3,s.look.good,20);
  if(s.level+1>=s.stages.length){finish(1);return;}
  s.gate=44;s.skip=1;note(s.w.next,s.look.good);
}
// The stage was not done. It starts anew while there are tries left.
function again(words){
  s.hp--;s.shake=10;
  if(s.hp<=0){finish(0);return;}
  s.gate=44;s.skip=0;note(words,s.look.danger);sound('alarm');
}${when(goal==='slide',`
// Points for stones in the circle: three in the middle, two and one around it.
function tally(){
  let m=s.marks[0],mine=0,yours=0;
  for(let q of s.balls)if(q.on){
    let d=hypot(q.x-m.x,q.y-m.y)/reach(m),p=d<0.36?3:d<0.7?2:d<1.1?1:0;
    if(q.k===2)yours+=p;else mine+=p;
  }
  if(mine>s.got){s.did.score++;gain((mine-s.got)*10,s.ball.x,s.ball.y-0.8);sound('coin');}
  s.got=mine;${rival?'s.need=yours+1;':''}
}`)}${when(rival,`
function theirTurn(){
  if(++s.fly<36)return;
  let m=s.marks[0],q=fresh(s.spot.x,s.spot.y),x=m.x+(luck()-0.5)*${misses[level]},y=m.y+(luck()-0.5)*${misses[level]};
  q.k=2;s.balls.push(q);s.ball=q;s.theirs--;s.mode=1;s.fly=0;
  let v=sqrt(2*${drag}*hypot(x-q.x,y-q.y)),a=atan2(y-q.y,x-q.x);
  q.vx=cos(a)*v;q.vy=sin(a)*v;sound('swing');
}`)}
function heal(n){s.hp=min(s.most,s.hp+n);}`
}
