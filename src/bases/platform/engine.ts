import {crewSource,everyone} from '../crew'
import {toolSource} from '../kit'
import type {PlatformSpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
export const hasKind=(spec:PlatformSpec,...kinds:string[])=>spec.foes.some(item=>kinds.includes(item.kind))
const shooting=(spec:PlatformSpec)=>hasKind(spec,'shooter')||!!spec.boss&&spec.boss.act!=='charge'&&spec.boss.act!=='summon'

/** What a level is made of, and how it moves. */
export function worldModule(spec:PlatformSpec,crew=0){
  const {goal,hazards,boss}=spec,climb=goal==='climb'
  return `${toolSource}
// Puts everything of level n in its place.
function enter(n){
  let q=s.levels[n],p=s.p;
  s.level=n;s.solids=[];s.traps=[];s.prizes=[];s.foes=[];s.flags=[];s.shots=[];s.balls=[];s.near=[];
  for(let b of q.solids)s.solids.push({k:b[0],x:b[1],y:b[2],w:b[3],h:b[4],x0:b[1],y0:b[2],ax:b[5],ay:b[6],f:b[7],q:b[8],dx:0,dy:0,t:0,off:0});
  for(let b of q.traps)s.traps.push(b[0]==='saw'?{k:b[0],x:b[1],y:b[2],r:b[3],x0:b[1],y0:b[2],ax:b[4],ay:b[5],f:b[6],q:b[7]}:{k:b[0],x:b[1],y:b[2],r:b[3],t:0});
  for(let b of q.prizes)s.prizes.push({x:b[0],y:b[1],on:1});
  for(let b of q.foes)s.foes.push({n:b[0],x:b[1],y:b[2],x0:b[1],y0:b[2],r:b[3],vy:0,face:-1,t:dice(50),act:0,off:0});
  for(let b of q.flags)s.flags.push({x:b[0],y:b[1],on:0});
  let last=n===s.levels.length-1;
  s.door={x:q.door[0],y:q.door[1],open:${goal==='collect'?'0':boss?'last?0:1':'1'}};
  s.got=0;s.left=q.time;s.low=q.low;s.back=[q.start[0],q.start[1]];s.way=0;s.rise=q.start[1]+8;s.decor=q.decor;${when(boss,`
  s.chief=null;s.arena=q.arena;
  if(last){let a=q.arena;s.chief={x:a[1]-5,y:a[2],vx:0,vy:0,hp:s.bossHp,t:0,act:0,face:-1,safe:0,on:0};}`)}
  ${crew?everyone('place9(q.start[0]+k9*0.6,q.start[1]);p=s.p;p.out=0;s.hp=max(1,s.hp);s.cx=p.x+3;s.cy=p.y-2.4;'):`place9(q.start[0],q.start[1]);
  s.cx=p.x+3;s.cy=p.y-2.4;`}
}
function place9(x,y){
  let p=s.p;
  p.x=x;p.y=y;p.vx=0;p.vy=0;p.on=1;p.ride=-1;p.stun=0;p.dash=0;p.wall=0;p.sprung=0;p.buffer=0;p.coyote=0;s.near=[];
}
function solids(){
  let p=s.p;
  for(let b of s.solids){
    if(b.k===3){
      let a=sin(s.clock*b.f+b.q),x=b.x0+a*b.ax,y=b.y0+a*b.ay;
      b.dx=x-b.x;b.dy=y-b.y;b.x=x;b.y=y;
    }else if(b.k===2){
      if(b.t>0){
        b.t++;
        if(b.t===26){b.off=1;spark(0,b.x+b.w/2,b.y,1.4,s.look.top,18);sound('glass');}
        if(b.t>120){b.t=0;b.off=0;}
      }
    }else if(b.k===4&&!b.off&&--b.t<=0)b.off=1;
  }${crew?`
}
// What this hero can stand on or run into.
function around9(){
  let p=s.p;`:''}
  if(s.clock%5===0||!s.near.length){
    s.near=[];
    for(let k=0;k<s.solids.length;k++){let b=s.solids[k];if(!b.off&&abs(b.x+b.w/2-p.x)<b.w/2+5&&p.y+7>b.y&&p.y-7<b.y+b.h)s.near.push(k);}
  }
}
// Sharp and useful things.
function traps(){
  let p=s.p;${when(hazards.includes('saw')||hazards.includes('spikes')||hazards.includes('spring'),`
  for(let t of s.traps){
    if(t.k==='saw'){
      let a=sin(s.clock*t.f+t.q);
      t.x=t.x0+a*t.ax;t.y=t.y0+a*t.ay;
      if(hypot(p.x-t.x,p.y-0.6-t.y)<t.r+0.4)harm(1);
    }else if(t.k==='spikes'){
      if(p.x>t.x&&p.x<t.x+t.r&&p.y>t.y-0.3&&p.y<=t.y+0.1)harm(1);
    }else{
      if(t.t>0)t.t--;
      if(abs(p.x-t.x)<0.75&&p.y>=t.y-0.15&&p.y<=t.y+0.1&&p.vy>=0){hop(0.76);t.t=12;}
    }
  }`)}
  for(let q of s.prizes){
    let dx=p.x-q.x,dy=p.y-0.6-q.y;
    if(!q.on||abs(dx)>6)continue;
    if(s.pull>0&&hypot(dx,dy)<5){q.x+=dx*0.14;q.y+=dy*0.14;}
    if(abs(dx)<0.8&&abs(dy)<1){
      q.on=0;s.got++;s.all++;s.did.prize++;gain(10,q.x,q.y);sound('coin');${when(goal==='collect',`
      if(s.got===s.count){s.door.open=${boss?'s.chief?0:1':'1'};if(s.door.open){note(s.w.open,s.look.good);sound('power');}}`)}
    }
  }
  if(s.pull>0)s.pull--;
  for(let f of s.flags)if(!f.on&&abs(p.x-f.x)<0.8&&abs(p.y-f.y)<2.6){
    f.on=1;s.back=[f.x,f.y];s.did.check++;note(s.w.check,s.look.good);sound('power');spark(1,f.x,f.y-1,2,s.look.good,18);
  }${climb?`${crew?'':`
  s.rise-=s.surge*(s.p.y<s.rise-13?2.2:1);`}
  if(p.y>s.rise)fall();`:`
  if(p.y>s.low)fall();`}
}
// A platform for a short time.
function bridge(x,y,w,ticks){
  for(let b of s.solids)if(b.k===4&&b.off){b.x=x-w/2;b.y=y;b.w=w;b.t=ticks;b.off=0;s.near=[];return;}
  if(s.solids.length<90)s.solids.push({k:4,x:x-w/2,y:y,w:w,h:0.5,x0:x,y0:y,ax:0,ay:0,f:0,q:0,dx:0,dy:0,t:ticks,off:0});
  s.near=[];
}${crew?`
${crewSource({reach:2.5,back:`s.hp=max(s.hp,max(1,ceil(s.most/2)));
  if(s.chief&&s.chief.on&&s.chief.hp>0)place9(s.arena[0]+2+p.id*0.6,s.arena[2]);else place9(s.back[0],s.back[1]);
  p.safe=75;spark(1,p.x,p.y-0.6,2,s.look.good,20);sound('heal');`})}`:''}`
}

/** The hero: running, jumping, getting hurt, and the action on E. */
export function heroModule(spec:PlatformSpec,crew=0){
  const {goal,leap,act:{act}}=spec,run=goal==='run'
  const ticks={none:0,dash:32,shoot:11,swing:15,shield:260,bomb:200}[act]
  return `// Running and jumping. y is where the feet are. The test player knows the same rules.
function hero(){
  let p=s.p,want=${run?'1':'(i.right?1:0)-(i.left?1:0)'},air=p.on?0.035:0.022,top=s.speed*(p.fast>0?1.4:1);
  if(p.stun>0){p.stun--;want=0;}
  if(want)p.face=want;
  p.vx+=clamp(want*top-p.vx,-air,air);
  let press=i.pressA||i.pressUp,hold=i.a||i.up;
  p.buffer=press?5:max(0,p.buffer-1);p.coyote=p.on?5:max(0,p.coyote-1);
  if(p.dash>0){p.dash--;p.vx=p.face*0.5;p.vy=0;}
  else{
    if(p.buffer>0&&p.coyote>0)leap(s.jump);${when(leap==='wall',`
    else if(press&&p.wall&&!p.on){p.vx=-p.wall*s.speed*1.3;p.face=-p.wall;p.stun=6;leap(s.jump*0.95);}`)}${when(leap==='double',`
    else if(press&&p.more>0){p.more--;leap(s.jump*0.9);spark(1,p.x,p.y,1,s.look.pale,12);}`)}
    if(!hold&&p.vy<-0.2&&!p.sprung)p.vy+=0.045;
    p.vy=min(p.vy+s.fall,${leap==='glide'?'hold&&p.vy>0?0.09:':leap==='wall'?'p.wall&&p.vy>0?0.14:':''}0.6);
    if(p.vy>=0)p.sprung=0;
  }
  if(p.ride>=0){let b=s.solids[p.ride];if(b.k===3){p.x+=b.dx;p.y+=b.dy;}}
  p.x+=p.vx;p.wall=0;
  for(let k of s.near){
    let b=s.solids[k];
    if(b.k===0&&p.y>b.y+0.06&&p.y-1.2<b.y+b.h&&p.x+0.3>b.x&&p.x-0.3<b.x+b.w){
      if(p.x<b.x+b.w/2){p.x=b.x-0.3;p.wall=1;}else{p.x=b.x+b.w+0.3;p.wall=-1;}
      p.vx=0;
    }
  }
  let before=p.y,speed=p.vy,stood=p.on;
  p.y+=p.vy;p.on=0;p.ride=-1;
  for(let k of s.near){
    let b=s.solids[k];
    if(b.off||p.x+0.28<=b.x||p.x-0.28>=b.x+b.w)continue;
    if(p.vy>=0&&before<=b.y+(b.k===3?0.2:0.05)&&p.y>=b.y){
      p.y=b.y;p.vy=0;p.on=1;p.ride=k;p.more=${leap==='double'?1:0};
      if(b.k===2&&!b.t){b.t=1;sound('step');}
    }else if(b.k===0&&p.vy<0&&before-1.2>=b.y+b.h-0.1&&p.y-1.2<b.y+b.h){p.y=b.y+b.h+1.2;p.vy=0;}
  }
  if(p.on&&!stood&&speed>0.3)spark(4,p.x,p.y,0.35,s.look.dust,10);
  if(p.fast>0)p.fast--;if(p.safe>0)p.safe--;if(p.ward>0)p.ward--;if(s.slow>0)s.slow--;
  p.run+=abs(p.vx);
  skill();
}
function leap(v){
  let p=s.p;
  p.vy=-v;p.buffer=0;p.coyote=0;p.on=0;p.ride=-1;p.sprung=0;s.did.jump++;sound('jump');
}
function hop(v){
  let p=s.p;
  p.vy=-v;p.sprung=1;p.on=0;p.ride=-1;p.coyote=0;p.dash=0;sound('jump');spark(1,p.x,p.y,1.4,s.look.accent,14);
}
// The action on E.
function skill(){
  let p=s.p;${act==='none'?'':`
  s.fuel=min(1,s.fuel+s.quick/${ticks});${when(act==='swing',`
  if(p.swing>0){
    p.swing--;
    for(let f of s.foes)if(!f.off&&abs(f.x-p.x-p.face*1)<1.4&&abs(f.y-p.y)<1.6)beat(f);
    for(let b of s.balls)if(hypot(b.x-p.x-p.face,b.y-p.y+0.6)<1.5)b.t=0;
    ${spec.boss?'if(s.chief&&s.chief.on&&abs(s.chief.x-p.x-p.face)<2.4&&abs(s.chief.y-p.y)<2.6)wound(1);':''}
  }`)}
  if(s.fuel>=1&&(i.pressB||i.b)){
    s.fuel=0;${{none:'',dash:"p.dash=9;p.safe=max(p.safe,12);sound('swing');spark(4,p.x,p.y-0.5,0.5,s.look.accent,12);",
    shoot:"s.shots.push({x:p.x+p.face*0.6,y:p.y-0.7,v:p.face*0.55,t:30"+when(crew,',by:p.id')+"});sound('shot');",swing:"p.swing=8;sound('swing');",shield:"guard(100);",bomb:"pulse(5);"}[act]}
  }`}
}
function harm(n){
  let p=s.p;
  if(p.safe>0||p.ward>0||s.phase!==1${when(crew,'||p.out')})return;
  s.hp-=n;p.safe=52;p.stun=7;p.vy=-0.3;p.vx=-p.face*0.2;s.shake=10;s.did.hit++;
  spark(0,p.x,p.y-0.6,1.4,s.look.danger,20);sound('hit');
  if(s.hp<=0)${crew?'{s.hp=0;knocked();}':'finish(0);'}
}
// Into the depth: back to the last flag.
function fall(){
  let p=s.p;
  if(s.phase!==1${when(crew,'||p.out')})return;
  s.hp--;s.shake=12;s.did.hit++;sound('hit');spark(0,p.x,min(p.y,s.cy+6),1.6,s.look.danger,20);
  if(s.hp<=0){${crew?'s.hp=0;knocked();place9(s.back[0],s.back[1]);':'finish(0);'}return;}
  place9(s.back[0],s.back[1]);p.safe=60;s.rise=max(s.rise,s.back[1]+9);
  for(let b of s.solids)if(b.k===2){b.t=0;b.off=0;}
}
function heal(n){if(s.hp<s.most){s.hp=min(s.most,s.hp+n);spark(2,s.p.x,s.p.y-1.5,'♥',s.look.good,28);sound('heal');}else gain(30,s.p.x,s.p.y-1);}
function guard(ticks){s.p.ward=max(s.p.ward,ticks);sound('power');}
function rush(ticks){s.p.fast=max(s.p.fast,ticks);sound('power');}
function slowFoes(ticks){s.slow=max(s.slow,ticks);sound('power');}
function magnet(ticks){s.pull=max(s.pull,ticks);sound('power');}
function moreTime(seconds){s.left+=seconds*30;spark(2,s.p.x,s.p.y-1.5,'+'+seconds+' s',s.look.good,28);}`
}

/** Enemies, what they throw, and the boss. */
export function foesModule(spec:PlatformSpec,crew=0){
  const {foes,boss,act:{act},goal}=spec,balls=shooting(spec),any=foes.length>0||boss?.act==='summon'
  return `// Enemies. A jump on the head beats them, except the ones with spikes.
function beat(f){
  if(f.off)return;
  f.off=1;s.did.kill++;gain(20,f.x,f.y-1);spark(0,f.x,f.y-0.6,1.6,s.kinds[f.n].a,20);sound('boom');
}
function pulse(range){
  let p=s.p;
  spark(1,p.x,p.y-0.6,range,s.look.accent,18);sound('boom');s.shake=6;
  for(let f of s.foes)if(!f.off&&hypot(f.x-p.x,f.y-p.y)<range)beat(f);
  s.balls=[];${when(boss,`
  if(s.chief&&s.chief.on&&hypot(s.chief.x-p.x,s.chief.y-p.y)<range+1)wound(1);`)}
}
function foes(){
  let p=s.p,slow=s.slow>0?0.4:1;${when(any,`
  for(let f of s.foes){${when(crew,'\n    p=nearest(f.x,f.y);')}
    let d=p.x-f.x;
    if(f.off||abs(d)>17||abs(p.y-f.y)>11)continue;
    let z=s.kinds[f.n],kind=z.kind,v=s.pace*slow;
    f.t++;
    ${[hasKind(spec,'flyer')&&"if(kind==='flyer'){f.x=f.x0+sin(f.t*0.03*v)*max(1.6,f.r);f.y=f.y0+sin(f.t*0.07)*0.6;f.face=d>0?1:-1;}",
    hasKind(spec,'shooter')&&"if(kind==='shooter'){f.face=d>0?1:-1;if(f.t>=100/v&&abs(d)<12){f.t=0;s.balls.push({x:f.x+f.face*0.7,y:f.y-0.65,vx:f.face*0.15,vy:0,t:100});sound('shot');}}",
    hasKind(spec,'hopper')&&`if(kind==='hopper'){
      if(f.y>=f.y0&&f.vy>=0){f.vy=0;if(f.t>44/v){f.t=0;f.vy=-0.42;f.face=d>0?1:-1;if(abs(d)<9)sound('step');}}
      else{f.vy+=0.035;f.x=clamp(f.x+f.face*0.07*v,f.x0-f.r,f.x0+f.r);}
      f.y=min(f.y0,f.y+f.vy);
    }`,hasKind(spec,'charger')&&`if(kind==='charger'){
      if(f.act>0){f.act--;if(f.act<34)f.x=clamp(f.x+f.face*0.15*v,f.x0-f.r-1,f.x0+f.r+1);}
      else{f.x+=f.face*0.03*v;if(f.t>70&&abs(d)<7&&abs(p.y-f.y)<1.5){f.t=0;f.act=50;f.face=d>0?1:-1;}}
      if(f.x>f.x0+f.r)f.face=-1;if(f.x<f.x0-f.r)f.face=1;
    }`].filter(Boolean).join('\n    else ')}
    ${hasKind(spec,'flyer','shooter','hopper','charger')?'else{':'{'}f.x+=f.face*(kind==='spiky'?0.034:0.045)*v;if(f.x>f.x0+f.r)f.face=-1;if(f.x<f.x0-f.r)f.face=1;}
    if(abs(d)<0.75&&p.y>f.y-1.15&&p.y-1.2<f.y){
      if(p.dash>0)beat(f);
      else if(p.vy>0&&p.y<f.y-0.35&&kind!=='spiky'){beat(f);p.vy=i.a||i.up?-0.5:-0.36;p.on=0;p.more=${spec.leap==='double'?1:0};p.sprung=1;}
      else harm(1);
    }
  }`)}${when(act==='shoot',`
  for(let q of s.shots){${when(crew,'\n    seat(q.by);')}
    q.x+=q.v;q.t--;
    for(let f of s.foes)if(q.t>0&&!f.off&&abs(f.x-q.x)<0.8&&abs(f.y-0.6-q.y)<0.9){beat(f);q.t=0;}${when(boss,`
    if(q.t>0&&s.chief&&s.chief.on&&abs(s.chief.x-q.x)<1.4&&abs(s.chief.y-1.3-q.y)<1.5){q.t=0;wound(0.4);}`)}
    for(let k of s.near){let b=s.solids[k];if(b.k===0&&q.x>b.x&&q.x<b.x+b.w&&q.y>b.y&&q.y<b.y+b.h)q.t=0;}
  }
  if(s.shots.length)s.shots=s.shots.filter(q=>q.t>0);`)}${when(balls,`
  for(let q of s.balls){
    q.x+=q.vx*slow;q.y+=q.vy*slow;q.t--;${when(crew,'\n    p=nearest(q.x,q.y+0.6);')}
    if(q.t>0&&hypot(q.x-p.x,q.y-p.y+0.6)<0.6){q.t=0;harm(1);}
  }
  if(s.balls.length)s.balls=s.balls.filter(q=>q.t>0);`)}${when(boss,`
  if(s.chief)chief();`)}
}${boss?`
function wound(n){
  let c=s.chief;
  if(c.safe>0||c.hp<=0)return;
  c.hp-=n;c.safe=n<1?6:42;s.shake=8;gain(30,c.x,c.y-2.8);spark(0,c.x,c.y-1.3,2.4,s.chiefBody.a,22);sound('hit');
  if(c.hp<=0){
    c.on=0;s.balls=[];s.did.kill++;gain(200,c.x,c.y-2);spark(1,c.x,c.y-1.3,5,s.look.accent,26);sound('boom');
    ${goal==='collect'?'if(s.got>=s.count)':''}s.door.open=1;note(s.w.open,s.look.good);
    for(let f of s.foes)f.off=1;
  }
}
// The boss of the last level: it waits, warns and attacks.
function chief(){
  let c=s.chief,p=${crew?'nearest(c.x,c.y)':'s.p'},a=s.arena,slow=s.slow>0?0.5:1,d=p.x-c.x;
  if(c.hp<=0)return;
  if(!c.on){if(p.x>a[0]+1.5&&abs(p.y-a[2])<4){c.on=1;note(s.chiefBody.name,s.look.danger);sound('alarm');music('battle',1);${when(crew,'\n    // The whole team meets the boss together.\n    '+everyone('if(!s.p.out&&s.p.x<a[0]+1)place9(a[0]+1+k9*0.6,a[2]);'))}}return;}
  ${crew?'for(let q of s.team)if(!q.out)q.x=clamp(q.x,a[0],a[1]);':'p.x=clamp(p.x,a[0],a[1]);'}
  c.t+=slow;if(c.safe>0)c.safe--;
  ${{charge:`if(c.act===0){c.face=d>0?1:-1;if(c.t>52){c.t=0;c.act=1;sound('engine');}}
  else if(c.act===1){if(c.t>18){c.t=0;c.act=2;}}
  else if(c.act===2){c.x+=c.face*0.2*s.pace*slow;if(c.x<a[0]+1.4||c.x>a[1]-1.4||c.t>90){c.x=clamp(c.x,a[0]+1.4,a[1]-1.4);c.t=0;c.act=3;s.shake=8;sound('boom');}}
  else if(c.t>44){c.t=0;c.act=0;}`,
  jump:`if(c.act===0){c.face=d>0?1:-1;if(c.t>46){c.t=0;c.act=1;c.vy=-0.56;c.vx=clamp(d/32,-0.16,0.16)*s.pace;sound('jump');}}
  else{
    c.vy+=0.035;c.y+=c.vy;c.x=clamp(c.x+c.vx*slow,a[0]+1.4,a[1]-1.4);
    if(c.y>=a[2]&&c.vy>0){c.y=a[2];c.act=0;c.t=0;s.shake=10;sound('boom');for(let k=-1;k<2;k+=2)s.balls.push({x:c.x+k*1.6,y:c.y-0.35,vx:k*0.14,vy:0,t:46});}
  }`,
  shoot:`c.face=d>0?1:-1;c.x=clamp(c.x+sin(s.clock*0.02)*0.05,a[0]+1.4,a[1]-1.4);c.act=c.t>50?1:0;
  if(c.t>72){c.t=0;for(let k=0;k<(c.hp<=s.bossHp/2?3:2);k++)s.balls.push({x:c.x+c.face*1.5,y:c.y-0.5-k*1.15,vx:c.face*(0.13+k*0.02),vy:0,t:130});sound('shot');}`,
  summon:`c.face=d>0?1:-1;c.x=clamp(c.x+c.face*0.03*s.pace*slow,a[0]+1.4,a[1]-1.4);c.act=c.t>90?1:0;
  if(c.t>120){c.t=0;let n=0;for(let f of s.foes)if(!f.off&&f.x>a[0])n++;if(n<3&&s.kinds.length){s.foes.push({n:0,x:c.x+c.face*2,y:a[2],x0:(a[0]+a[1])/2,y0:a[2],r:(a[1]-a[0])/2-1,vy:0,face:c.face,t:0,act:0,off:0});sound('power');}}`}[boss.act]}
  if(abs(p.x-c.x)<1.55&&p.y>c.y-2.7&&p.y-1.2<c.y){
    if(p.dash>0){wound(1);}
    else if(p.vy>0&&p.y<c.y-1.5){if(c.safe<=0)wound(1);p.vy=-0.5;p.vx=(p.x<c.x?-1:1)*0.18;p.sprung=1;p.on=0;p.safe=max(p.safe,10);p.more=${spec.leap==='double'?1:0};}
    else if(c.safe<=0)harm(1);
  }
}`:''}`
}

export function flowModule(spec:PlatformSpec,crew=0){
  const {goal,look,boss}=spec
  return `// The start, the levels and the end.
function opening(){
  s.hand=0;
  if(s.clock>8&&(i.pressA||i.tap||i.pressUp||i.pressLeft||i.pressRight)){s.phase=1;s.clock=1;s.hand=150;sound('click');music('${look.music}',0.45);note(s.w.level+' 1 / '+s.levels.length);}
}
function playing(){
  let p=s.p,q=s.levels[s.level];
  if(s.gate>0){
    s.gate--;
    if(s.gate===20){enter(s.level+1);note(s.w.level+' '+(s.level+1)+' / '+s.levels.length);music('${look.music}',min(1,0.45+s.level/s.levels.length*0.5));}
    return;
  }
  s.ticks++;
  ${crew?`solids();${when(goal==='climb',`
  let top=s.rise;
  for(let u of s.team)if(!u.out)top=min(top,u.y);
  s.rise-=s.surge*(top<s.rise-13?2.2:1);`)}
  for(let k9=0;k9<s.team.length;k9++){
  seat(k9);p=s.p;
  if(s.shake>0)s.shake--;
  if(resting())continue;
  if(i.pressC||i.tap&&i.y<150&&i.x<330)s.push=1;
  around9();hero();traps();
  if(s.phase!==1)return;
  if(p.out)continue;`:`if(i.pressC||i.tap&&i.y<150&&i.x<330)s.push=1;
  solids();hero();traps();foes();
  if(s.phase!==1)return;`}
  for(let k=s.way;k<min(q.way.length,s.way+4);k++){let w=q.way[k];if(abs(w[0]-p.x)<2&&abs(w[1]-p.y)<2.6)s.way=k+1;}
  if(abs(p.x-s.door.x)<0.8&&abs(p.y-s.door.y)<1.6&&(p.on||s.door.open)){
    if(s.door.open){
      s.points+=floor(s.left/30)*2+s.hp*10;
      if(s.level>=s.levels.length-1){finish(1);return;}
      s.gate=40;note(s.w.next,s.look.good);sound('win');spark(1,p.x,p.y-1,4,s.look.good,26);${when(crew,'return;')}
    }else if(s.clock-s.noteAt>50)note(${goal==='collect'?"s.got<s.count?s.w.need+': '+s.got+' / '+s.count:s.w.need":boss?'s.chiefBody.name':"s.w.need"},s.look.danger);
  }${when(crew,`
  }
  foes();
  if(s.phase!==1)return;`)}
  if(--s.left<=0){note(s.w.late,s.look.danger);finish(0);return;}
  if(s.left<450&&s.left%30===0)sound('alarm');
}`
}
