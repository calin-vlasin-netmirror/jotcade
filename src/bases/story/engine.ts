import {crewSource,everyone} from '../crew'
import {toolSource} from '../kit'
import type {StorySpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
export const fights=(spec:StorySpec)=>spec.foes.length>0||!!spec.boss
export const armed=(spec:StorySpec)=>spec.hero.weapon!=='none'

/** Places, gates, and everything that lies or grows there. */
export function worldModule(spec:StorySpec,crew=0){
  const fight=fights(spec)
  return `${toolSource}
${crew?`${crewSource({reach:2.2,lost:'again()',back:"p.hp=max(1,ceil(p.max/2));p.safe=90;spark(1,p.x,p.y,1.6,s.look.good,18);sound('heal');"})}
// Everybody is out: the team wakes up at the last gate, as long as there are chances left.
function again(){
  s.falls++;
  if(s.falls>s.lives){finish(0);return;}
  for(let q of s.team){q.out=0;q.hp=q.max;q.safe=90;}
  enter(s.here,s.door);note(s.w.fell,s.look.danger);sound('alarm');
}
// The team goes to place n together. g is the gate it comes through, -1 starts in the middle.
function enter(n,g){
  let q=s.sites[n],b=g>=0?q.gates[g]:null,across=!b||b[5]%2;
  s.here=n;s.at=q;s.foes=[];s.shots=[];s.darts=[];s.loose=[];s.door=g;s.calm=70;
  ${everyone(`let p=s.p,off=(k9%2?1:-1)*ceil(k9/2)*0.95;
  p.x=clamp((b?b[0]:q.w/2)+(across?off:0),1.4,q.w-1.4);p.y=clamp((b?b[1]:q.h/2)+(across?0:off),1.4,q.h-1.4);p.vx=0;p.vy=0;
  bump(p,0.38);
  s.by=-1;s.cx=viewX();s.cy=viewY();`)}
  if(s.pal){s.pal.x=s.team[0].x-0.6;s.pal.y=s.team[0].y+0.4;}${when(fight,'\n  for(let d of q.dens)d[4]=0;\n  muster(1);')}
  guide();
}`:`// Goes to place n. g is the gate one comes through, -1 starts in the middle.
function enter(n,g){
  let q=s.sites[n],p=s.p;
  s.here=n;s.at=q;s.foes=[];s.shots=[];s.darts=[];s.loose=[];s.by=-1;
  if(g>=0){let b=q.gates[g];p.x=clamp(b[0],1.4,q.w-1.4);p.y=clamp(b[1],1.4,q.h-1.4);}
  else{p.x=q.w/2;p.y=q.h/2;}
  p.vx=0;p.vy=0;s.door=g;s.calm=70;
  if(s.pal){s.pal.x=p.x-0.6;s.pal.y=p.y+0.4;}
  s.cx=viewX();s.cy=viewY();${when(fight,'\n  for(let d of q.dens)d[4]=0;\n  muster(1);')}
  guide();
}`}
${spec.view==='2d'?`function viewX(){let q=s.at;return clamp(s.p.x,9.2,q.w-9.2);}
function viewY(){let q=s.at;return q.h<9.6?q.h/2-0.35:clamp(s.p.y,4.4,q.h-4.7);}`:`function viewX(){let q=s.at;return q.w<=24?q.w/2:clamp(s.p.x,11,q.w-11);}
function viewY(){let q=s.at;return q.h<=13.5?q.h/2+(s.p.y-q.h/2)*0.35:clamp(s.p.y,5.2,q.h-4.6);}`}
// Solid things push a body out. Every gap between them is wide enough to pass.
function bump(p,r){
  let q=s.at;
  for(let o of q.props)if(o[3]){
    let dx=p.x-o[1],dy=p.y-o[2],d=o[3]+r;
    if(abs(dx)<d&&abs(dy)<d){let far=hypot(dx,dy);if(far<d){far=max(far,0.01);p.x=o[1]+dx/far*d;p.y=o[2]+dy/far*d;}}
  }
  for(let o of q.wells)if(o[4]>0){
    let dx=p.x-o[1],dy=p.y-o[2],d=0.5+r,far=hypot(dx,dy);
    if(far<d){far=max(far,0.01);p.x=o[1]+dx/far*d;p.y=o[2]+dy/far*d;}
  }
  for(let o of q.folk){
    let dx=p.x-o[1],dy=p.y-o[2],d=0.4+r,far=hypot(dx,dy);
    if(far<d){far=max(far,0.01);p.x=o[1]+dx/far*d;p.y=o[2]+dy/far*d;}
  }
  p.x=clamp(p.x,r,q.w-r);p.y=clamp(p.y,r,q.h-r);
}
// A gate leads on when the story has come far enough.
function gates(){
  let p=s.p,q=s.at;
  for(let k=0;k<q.gates.length;k++){
    let g=q.gates[k];
    if(abs(p.x-g[0])>1.1||abs(p.y-g[1])>1.1)continue;
    let out=g[5]===0?p.vx>0.03:g[5]===1?p.vy<-0.03:g[5]===2?p.vx<-0.03:p.vy>0.03;
    if(!out||hypot(p.x-g[0],p.y-g[1])>0.95)continue;
    if(s.done>=g[3]){s.gate=18;s.to=g[2];s.toGate=g[4];sound('step');return;}
    if(s.clock-s.noteAt>50){let m=s.line[s.done];note(s.w.closed+' '+s.quests[m].n,s.look.danger);sound('click');}
  }
}
function travel(){
  s.gate--;
  if(s.gate===9){enter(s.to,s.toGate);${crew?"together('place');":'s.did.place++;'}note(s.at.n);}
}
// Things to pick up, and what grows back.
function things(){
  let p=s.p,pull=s.pull>0?3.4:0;
  if(s.pull>0)s.pull--;
  for(let q of s.at.things){
    if(q[3]!==0){if(q[3]>0&&s.clock>=q[3])q[3]=0;continue;}${when(crew,'\n    p=nearest(q[1],q[2]);')}
    let d=hypot(p.x-q[1],p.y-q[2]);
    if(d<0.85||pull&&d<pull||s.pal&&hypot(s.pal.x-q[1],s.pal.y-q[2])<0.6){q[3]=s.items[q[0]].many?s.clock+1100:-1;pick(q[0],q[1],q[2]);}
  }
  for(let q of s.at.wells)if(q[4]<=0&&s.clock>=q[5])q[4]=3;
  for(let k=s.loose.length-1;k>=0;k--){
    let q=s.loose[k]${crew?';p=nearest(q.x,q.y);let ':','}d=hypot(p.x-q.x,p.y-q.y);
    if(d<0.95||d<4&&q.t>30){pick(q.i,q.x,q.y);s.loose.splice(k,1);}else q.t++;
  }
}
function pick(k,x,y){
  let q=s.items[k];
  give(k,1);
  s.did.item++;gain(10,x,y-0.6);sound(q.many?'coin':'power');spark(1,x,y,0.9,q.a,14);
  if(q.line.length&&!s.read[k]){s.read[k]=1;s.talk={w:-1,i:k,pages:[q.line],at:0,ask:-1,opt:0,then:0,k:0,age:0};}
  else note(q.n+'  '+s.bag[k],s.look.good);
}
function give(k,n){s.bag[k]=max(0,min(99,s.bag[k]+n));if(n>0)s.know[k]=1;}
// A hit with the tool. After a few hits the source gives one piece.
function work(q){
  q[3]++;s.shake=2;
  spark(0,q[1],q[2]-0.3,0.7,s.items[q[0]].a,10);
  if(q[3]<s.toil){sound('hit');return;}
  q[3]=0;q[4]--;q[5]=s.clock+900;
  pick(q[0],q[1],q[2]-0.4);
}`
}

export function heroModule(spec:StorySpec,crew=0){
  const {hero:{weapon},pal}=spec,fight=fights(spec)
  return `// The hero: walking, the tool on Space, getting hurt.
function hero(){
  let p=s.p,dx=(i.right?1:0)-(i.left?1:0),dy=(i.down?1:0)-(i.up?1:0),v=s.speed*s.fleet*(p.fast>0?1.4:1);
  if(dx&&dy){dx*=0.707;dy*=0.707;}
  p.vx+=(dx*v-p.vx)*0.35;p.vy+=(dy*v-p.vy)*0.35;
  if(dx||dy){p.ang=atan2(dy,dx);if(dx)p.face=dx>0?1:-1;p.walk++;}
  if(p.fast>0)p.fast--;if(p.guard>0)p.guard--;if(p.safe>0)p.safe--;if(p.cool>0)p.cool--;if(p.swing>0)p.swing--;if(p.might>0)p.might--;
  p.x+=p.vx;p.y+=p.vy;
  ${when(crew,`// Friends make room for each other.
  for(let q of s.team)if(q!==p&&!q.out){let ax=p.x-q.x+(p.id-q.id)*0.01,ay=p.y-q.y,d=hypot(ax,ay);if(d<0.75&&d>0){p.x+=ax/d*0.05;p.y+=ay/d*0.05;}}
  `)}bump(p,0.38);
  s.by=-1;
  let best=1.75;
  for(let q of s.at.folk){
    let ax=p.x-q[1],ay=p.y-q[2],d=hypot(ax,ay);
    if(d<0.8){d=max(d,0.01);p.x=q[1]+ax/d*0.8;p.y=q[2]+ay/d*0.8;}
    if(d<best){best=d;s.by=q[0];}
  }
  if(i.pressA||i.tap&&i.y>120&&i.y<430&&p.cool<=0){
    if(s.by>=0)meet(s.by);
    else strike();
  }
  s.cx+=(viewX()-s.cx)*0.14;s.cy+=(viewY()-s.cy)*0.14;
}
function strike(){
  let p=s.p,best=2,w=null;
  if(p.cool>0)return;
  p.cool=${{none:13,blade:13,bow:16,magic:26}[weapon]};p.swing=9;
  for(let q of s.at.wells)if(q[4]>0){let d=hypot(p.x-q[1],p.y-q[2]);if(d<best){best=d;w=q;}}
  if(w){p.ang=atan2(w[2]-p.y,w[1]-p.x);p.face=w[1]>p.x?1:-1;work(w);return;}
  sound('${{none:'click',blade:'swing',bow:'shot',magic:'spark'}[weapon]}');${when(fight&&weapon==='blade',`
  let f=closest(p.x,p.y,2.7);
  if(f){p.ang=atan2(f.y-p.y,f.x-p.x);p.face=f.x>p.x?1:-1;}
  spark(4,p.x+cos(p.ang)*1.1,p.y+sin(p.ang)*1.1,0.8,s.look.pale+'66',8);
  for(let f of s.foes){
    let d=hypot(f.x-p.x,f.y-p.y);
    if(d<1.9+f.r&&cos(atan2(f.y-p.y,f.x-p.x)-p.ang)>0.25)wound(f,1,0.32);
  }`)}${when(fight&&(weapon==='bow'||weapon==='magic'),`
  let f=closest(p.x,p.y,${weapon==='bow'?9:7.5});
  if(f){p.ang=atan2(f.y-p.y,f.x-p.x);p.face=f.x>p.x?1:-1;}
  if(s.shots.length<12)s.shots.push({x:p.x+cos(p.ang)*0.6,y:p.y+sin(p.ang)*0.6,vx:cos(p.ang)*${weapon==='bow'?.42:.3},vy:sin(p.ang)*${weapon==='bow'?.42:.3},t:0${crew?',by:p.id':''}});`)}
}
function heal(n){
  let p=s.p;
  if(p.hp>=p.max)return false;
  p.hp=min(p.max,p.hp+n);spark(1,p.x,p.y,1.3,s.look.good,16);sound('heal');
  return true;
}
function harm(n){
  let p=s.p;
  if(p.safe>0||p.guard>0||s.calm>0||s.phase!==1${when(crew,'||p.out||s.menu')})return false;
  p.hp-=n;p.safe=45;s.shake=9;s.did.hit++;sound('hit');spark(0,p.x,p.y,1.2,s.look.danger,18);
  return true;
}
${crew?`// Out of hearts: the hero lies down for a while, and a friend close by helps.
function wake(){if(s.p.hp<=0&&!s.p.out){s.p.hp=0;knocked();}}`:`// Out of hearts: the hero wakes up at the last gate, as long as there are chances left.
function wake(){
  let p=s.p;
  if(p.hp>0)return;
  s.falls++;
  if(s.falls>s.lives){p.hp=0;finish(0);return;}
  p.hp=p.max;enter(s.here,s.door);p.safe=90;note(s.w.fell,s.look.danger);sound('alarm');
}`}
function shield(ticks){s.p.guard=max(s.p.guard,ticks);}
function rush(ticks){s.p.fast=max(s.p.fast,ticks);}
function might(ticks){s.p.might=max(s.p.might,ticks);}
function magnet(ticks){s.pull=max(s.pull,ticks);}
function slowFoes(ticks){s.slow=max(s.slow,ticks);}${when(pal,`
// The companion runs after the hero and fetches what lies near.
function friend(){
  let q=s.pal,p=${crew?'nearest(q.x,q.y)':'s.p'},x=p.x-p.face*0.9,y=p.y+0.5,best=3.2;
  for(let t of s.at.things)if(t[3]===0){let d=hypot(t[1]-p.x,t[2]-p.y);if(d<best){best=d;x=t[1];y=t[2];}}
  let dx=x-q.x,dy=y-q.y,d=hypot(dx,dy);
  if(d>0.25){let v=min(d*0.12,0.17);q.x+=dx/d*v;q.y+=dy/d*v;if(abs(dx)>0.1)q.face=dx>0?1:-1;}
}`)}`
}

/** Enemies, the boss and everything that flies. */
export function foesModule(spec:StorySpec,crew=0){
  const {foes,boss,hero:{weapon}}=spec,has=(kind:string)=>foes.some(item=>item.kind===kind)
  return `// Enemies live at their den and come back after a while.
function muster(all){
  let q=s.at,p=s.p;
  for(let k=0;k<q.dens.length;k++){
    let d=q.dens[k];
    if(d[3]>s.clock||d[4])continue;${when(crew,'\n    p=nearest(d[1],d[2]);')}
    let big=d[0]<0;
    if(big?!hunted(-1):!all&&${/* on a map of one's own a single den must do */when(spec.maps,'s.clock<d[3]+150&&')}hypot(d[1]-p.x,d[2]-p.y)<(asked(d[0])?4.5:9))continue;
    let hp=big?s.bossHp:s.foeHp;
    d[4]=1;
    s.foes.push({n:d[0],den:k,x:d[1],y:d[2],x0:d[1],y0:d[2],r:big?1.15:0.55,hp:hp,max:hp,face:-1,a:3.14,t:dice(60),act:0,kx:0,ky:0,flash:0,born:big?40:0,late:0});
    if(big){note(s.chief.n,s.look.danger);sound('alarm');}
  }
}
// Is this enemy needed right now, for a quest or for what it drops? Then it comes back sooner.
function asked(n){
  if(hunted(n))return true;
  for(let k=0;k<s.items.length;k++)if(s.items[k].from===2&&s.items[k].of===n&&s.goal.on&&s.goal.want===k)return true;
  return false;
}
// Is this enemy the task of a quest?
function hunted(n){
  for(let k=0;k<s.quests.length;k++)if(s.q[k]===1&&s.quests[k].task===1&&s.quests[k].to===n)return true;
  return false;
}
function closest(x,y,range){
  let best=range,found=null;
  for(let f of s.foes){let d=hypot(f.x-x,f.y-y)-f.r;if(f.hp>0&&d<best){best=d;found=f;}}
  return found;
}
function wound(f,n,push){
  if(f.hp<=0||f.born>0)return;
  let p=s.p;
  f.hp-=n*s.force*(p.might>0?2:1);${when(crew,'f.by=p.id;')}f.flash=5;sound('hit');
  if(push&&f.n>=0){let a=atan2(f.y-p.y,f.x-p.x);f.kx+=cos(a)*push;f.ky+=sin(a)*push;}
  spark(0,f.x,f.y,0.6,f.n<0?s.chief.a:s.kinds[f.n].a,9);
}
function pulse(range){
  let p=s.p;
  spark(1,p.x,p.y,range,s.look.accent,20);
  for(let f of s.foes)if(hypot(f.x-p.x,f.y-p.y)<range+f.r)wound(f,2,0.4);
}
function dart(x,y,a,v){if(s.darts.length<40)s.darts.push({x:x,y:y,vx:cos(a)*v,vy:sin(a)*v,t:0});}
function fell(f){
  let big=f.n<0,d=s.at.dens[f.den];${when(crew,'\n  seat(f.by||0);')}
  if(!f.late){d[3]=big?999999:s.clock+(asked(f.n)?240:1000);d[4]=0;}
  gain(big?300:20,f.x,f.y-0.8);sound(big?'boom':'glass');s.did.kill++;
  spark(0,f.x,f.y,big?3:1.3,big?s.chief.a:s.kinds[f.n].a,big?30:20);
  for(let k=0;k<s.quests.length;k++){let q=s.quests[k];if(s.q[k]===1&&q.task===1&&q.to===f.n){s.qn[k]++;if(s.qn[k]===q.need)note(s.w.ready+' '+s.people[q.who].n,s.look.good);}}
  if(!big)for(let k=0;k<s.items.length;k++)if(s.items[k].from===2&&s.items[k].of===f.n)s.loose.push({i:k,x:f.x,y:f.y,t:0});
}
function foes(){
  let p=s.p,rate=s.pace*(s.slow>0?0.45:1);
  if(s.slow>0)s.slow--;
  if(s.clock%45===0)muster(0);
  for(let k=s.foes.length-1;k>=0;k--){
    let f=s.foes[k];
    if(f.hp<=0){fell(f);s.foes.splice(k,1);continue;}
    f.t++;if(f.flash>0)f.flash--;
    if(f.born>0){f.born--;continue;}${when(crew,'\n    p=nearest(f.x,f.y);')}
    let dx=p.x-f.x,dy=p.y-f.y,d=max(0.01,hypot(dx,dy)),v=0,a=f.a,home=hypot(f.x0-f.x,f.y0-f.y);${when(boss,`
    if(f.n<0){lord(f,dx,dy,d,rate);}
    else{`)}
    let kind=s.kinds[f.n].kind;
    if(s.calm>0){}${when(has('chase'),`
    else if(kind===1){if(d<6.5&&home<11){a=atan2(dy,dx);v=0.083;f.act=1;}else if(home>0.6){a=atan2(f.y0-f.y,f.x0-f.x);v=0.06;f.act=0;}}`)}${when(has('shoot'),`
    else if(kind===2){
      a=atan2(dy,dx);
      if(d<8){v=d<4.4?-0.05:d>6.2&&home<8?0.05:0;if(f.t>${{easy:95,normal:75,hard:58}[spec.level]}){f.t=0;dart(f.x,f.y,a,0.13*s.pace);sound('shot');}}
      else if(home>0.6){a=atan2(f.y0-f.y,f.x0-f.x);v=0.05;}
    }`)}${when(has('guard'),`
    else if(kind===3){
      // Walks up and down and sees only what is in front.
      let sees=d<4.6&&cos(atan2(dy,dx)-f.a)>0.6;
      if(sees&&f.act<=0){sound('alarm');spark(2,f.x,f.y-1.2,'!',s.look.danger,24);}
      if(sees)f.act=75;
      if(f.act>0){f.act--;a=atan2(dy,dx);v=0.102;}
      else if(home>4){a=atan2(f.y0-f.y,f.x0-f.x);v=0.055;f.t=0;}
      else{if(f.t>110){f.t=0;f.a+=PI;}a=f.a;v=f.t<80?0.05:0;}
    }`)}
    else{if(f.t>70){f.t=0;f.a=home>3?atan2(f.y0-f.y,f.x0-f.x):luck()*6.28;}a=f.a;v=f.t<44?0.042:0;}
    if(v){f.a=v<0?a+PI:a;f.x+=cos(a)*v*rate;f.y+=sin(a)*v*rate;if(abs(cos(a))>0.2)f.face=cos(a)*v>0?1:-1;}${when(boss,'\n    }')}
    f.x+=f.kx;f.y+=f.ky;f.kx*=0.7;f.ky*=0.7;
    bump(f,f.r*0.7);
    if(d<f.r+0.34&&f.hp>0)harm(1);
  }${when(foes.length>1||foes.length&&foes.length<3,`
  for(let k=1;k<s.foes.length;k++){let a=s.foes[k],b=s.foes[k-1],dx=a.x-b.x,dy=a.y-b.y,d=hypot(dx,dy);if(d<0.9&&d>0.01){a.x+=dx/d*0.03;a.y+=dy/d*0.03;}}`)}
}
function flying(){
  let p=s.p,q=s.at;${when(weapon==='bow'||weapon==='magic',`
  for(let k=s.shots.length-1;k>=0;k--){
    let b=s.shots[k],off=0;${when(crew,'\n    seat(b.by);')}
    b.x+=b.vx;b.y+=b.vy;b.t++;
    for(let f of s.foes)if(!off&&hypot(f.x-b.x,f.y-b.y)<f.r+0.3){off=1;${weapon==='bow'?'wound(f,1,0.2);':'spark(1,b.x,b.y,1.7,s.look.accent,14);for(let g of s.foes)if(hypot(g.x-b.x,g.y-b.y)<1.6+g.r)wound(g,1.6,0.25);'}}
    if(off||b.t>${weapon==='bow'?26:30}||b.x<0||b.y<0||b.x>q.w||b.y>q.h)s.shots.splice(k,1);
  }`)}
  for(let k=s.darts.length-1;k>=0;k--){
    let b=s.darts[k];
    b.x+=b.vx;b.y+=b.vy;b.t++;${when(crew,'\n    p=nearest(b.x,b.y);')}
    let hit=hypot(p.x-b.x,p.y-b.y)<0.5;
    if(hit)harm(1);
    if(hit||b.t>80||b.x<0||b.y<0||b.x>q.w||b.y>q.h)s.darts.splice(k,1);
  }
}${when(boss,`
// The boss. act 1 warns, act 2 does it.
function lord(f,dx,dy,d,rate){
  let part=1-f.hp/f.max,wait=f.act===0?${{easy:80,normal:62,hard:48}[spec.level]}-part*22:f.act===1?24:${boss?.act==='charge'?26:16};
  if(s.calm>0)return;
  if(f.act===0){f.a=atan2(dy,dx);if(d>3.2){f.x+=cos(f.a)*0.05*rate;f.y+=sin(f.a)*0.05*rate;}f.face=dx>0?1:-1;}${when(boss?.act==='charge',`
  if(f.act===2){f.x+=cos(f.a)*0.25*rate;f.y+=sin(f.a)*0.25*rate;}`)}
  if(f.t<wait)return;
  f.t=0;f.act=(f.act+1)%3;
  if(f.act===1){spark(1,f.x,f.y,2.2,s.look.danger,22);sound('alarm');}
  if(f.act===2){${{charge:"sound('engine');",
    shoot:"let n=part>0.5?12:8,b=luck()*6;sound('shot');for(let k=0;k<n;k++)dart(f.x,f.y,b+k*6.283/n,0.1*s.pace);",
    summon:"let n=0;sound('power');for(let q of s.foes)if(q.n>=0)n++;if(n<4)for(let k=0;k<2;k++){let a=luck()*6.28;s.foes.push({n:dice(s.kinds.length),den:f.den,x:f.x+cos(a)*2,y:f.y+sin(a)*2,x0:f.x,y0:f.y,r:0.55,hp:s.foeHp,max:s.foeHp,face:1,a:a,t:0,act:0,kx:0,ky:0,flash:0,born:20,late:1});}else for(let k=0;k<6;k++)dart(f.x,f.y,k*1.047,0.09*s.pace);",
  }[boss!.act]}}
}`)}`
}

/** Conversations, quests, the bag and what can be made. */
export function questModule(spec:StorySpec,crew=0){
  const {recipes}=spec
  return `// A page is a list of lines. then: 0 nothing, 1 the next quest may follow.
function say(who,pages,ask,then){
  s.talk={w:who,i:-1,pages:pages,at:0,ask:ask,opt:0,then:then||0,k:0,age:0};
  s.push=0;
}
// Which main quest is next, or -1 when the story is told.
function current(){return s.done<s.line.length?s.line[s.done]:-1;}
function full(k){
  let q=s.quests[k];
  return q.task===0?s.bag[q.to]>=q.need:q.task===1?s.qn[k]>=q.need:false;
}
// Talking to somebody: first what is finished, then what is new, then a chat.
function meet(w){
  let c=current(),n=s.quests.length;
  sound('click');s.did.talk++;s.met[w]=1;
  for(let j=-1;j<n;j++){
    let k=j<0?c:j;
    if(k<0||s.q[k]!==1||j>=0&&k===c)continue;
    let q=s.quests[k];
    if(q.who===w&&full(k)||q.task===2&&q.to===w){finishQuest(k,w,null);return;}
  }
  for(let j=-1;j<n;j++){
    let k=j<0?c:j;
    if(k<0||s.quests[k].who!==w||s.quests[k].main&&k!==c)continue;
    if(s.q[k]===0){startQuest(k);return;}
    if(s.q[k]===1&&j<0){say(w,s.quests[k].ask,s.quests[k].task===3?k:-1);return;}
  }
  for(let k=0;k<n;k++)if(s.q[k]===1&&s.quests[k].who===w){say(w,s.quests[k].ask,s.quests[k].task===3?k:-1);return;}
  say(w,[s.people[w].says],-1);
}
function startQuest(k){
  let q=s.quests[k];
  s.q[k]=1;s.qn[k]=0;
  say(q.who,q.ask,q.task===3?k:-1);
  note(s.w.task,s.look.accent);sound('power');guide();
}
function finishQuest(k,w,first){
  let q=s.quests[k],p=s.p,pages=[];
  if(q.task===0)give(q.to,-q.need);
  s.q[k]=2;${crew?"together('quest');seat(p.id);":'s.did.quest++;'}
  if(first)pages.push(first);
  for(let page of q.done)pages.push(page);
  if(q.main)s.done++;
  gain(q.main?200:120,p.x,p.y-1);sound('win');spark(1,p.x,p.y,2.4,s.look.good,24);
  ${crew?'for(let v of s.team){if(q.gift===1)v.max++;v.hp=v.max;if(v.gone<90)v.out=0;}':'p.hp=p.max;\n  if(q.gift===1){p.max++;p.hp=p.max;}'}
  if(q.gift===2)s.force*=1.35;
  if(q.gift===3)s.fleet+=0.12;
  if(q.gift===4){give(q.item,1);note(s.w.got+' '+s.items[q.item].n,s.look.good);}
  say(w,pages,-1,1);
  guide();
}
// The open conversation. Space or a tap goes on, arrows choose an answer.
function chat(){
  let t=s.talk,last=t.at>=t.pages.length-1,go=i.pressA||i.pressB,n=0;
${when(!crew,'  t.age++;\n')}  if(t.ask>=0&&last){
    n=s.quests[t.ask].opts.length;
    if(i.pressUp||i.pressLeft){t.opt=(t.opt+n-1)%n;sound('click');}
    if(i.pressDown||i.pressRight){t.opt=(t.opt+1)%n;sound('click');}
    if(i.tap)for(let k=0;k<n;k++)if(i.x>180&&i.x<850&&abs(i.y-optY(k,n))<24){t.opt=k;go=true;}
  }else if(i.tap)go=true;
  if(!go||t.age<7)return;
  t.age=0;
  if(!last){t.at++;sound('click');return;}
  if(n){
    let k=t.ask,q=s.quests[k],o=q.opts[t.opt];
    if(o.good){s.path=t.opt;finishQuest(k,q.who,o.reply);}
    else{s.wrong++;s.points=max(0,s.points-30);sound('alarm');say(q.who,[o.reply],-1);note(s.w.wrong,s.look.danger);}
    return;
  }
  s.talk=null;${crew?'for(let v of s.team)v.cool=8;':'s.p.cool=8;'}sound('click');
  if(t.then){
    let c=current();
    if(c<0){finish(1);return;}
    if(s.quests[c].who===t.w&&s.q[c]===0)startQuest(c);
  }
}
function optY(k,n){return 322-(n-1-k)*50;}
// The bag: things first, then what can be made of them.
function openBag(){
  let list=[];
  for(let k=0;k<s.items.length;k++)if(s.know[k])list.push(k);
  for(let k=0;k<s.recipes.length;k++)list.push(100+k);
  s.menu={list:list,at:0,age:0};sound('click');
}
function bagX(v,k){return v>=100?728:150+k%5*92;}
function bagY(v,k){return v>=100?160+(v-100)*66:166+floor(k/5)*92;}
function bagStep(){
  let m=s.menu,n=m.list.length,go=i.pressA;
  m.age++;
  if(i.pressB&&m.age>3){s.menu=null;sound('click');return;}
  if(n){
    if(i.pressRight)m.at=(m.at+1)%n;
    if(i.pressLeft)m.at=(m.at+n-1)%n;
    if(i.pressDown)m.at=m.list[m.at]>=100?(m.at+1)%n:min(n-1,m.at+5);
    if(i.pressUp)m.at=max(0,m.at-(m.list[m.at]>=100?1:5));
  }
  if(i.tap){
    let hit=-1;
    for(let k=0;k<n;k++){let v=m.list[k];if(abs(i.x-bagX(v,k))<(v>=100?120:42)&&abs(i.y-bagY(v,k))<(v>=100?30:42))hit=k;}
    if(hit<0){if(i.y>400||i.y<90||i.x<70||i.x>890){s.menu=null;return;}}
    else if(hit===m.at)go=true;
    else m.at=hit;
  }
  if(!go||!n||m.age<4)return;
  let v=m.list[m.at];
  if(v>=100)make(v-100);else useItem(v);
}
function useItem(k){
  let q=s.items[k];
  if(!q.use||s.bag[k]<1)return;
  if(q.use===1&&!heal(2))return;
  if(q.use===2)shield(300);
  if(q.use===3)rush(420);
  give(k,-1);note(q.n,s.look.good);sound('power');
}
function canMake(k){
  for(let q of s.recipes[k].needs)if(s.bag[q[0]]<q[1])return false;
  return true;
}
function make(k){
  let r=s.recipes[k];
  if(!canMake(k)){sound('click');return;}
  for(let q of r.needs)give(q[0],-q[1]);
  give(r.makes,1);s.did.make++;gain(30);sound('win');note(s.w.made+' '+s.items[r.makes].n,s.look.good);guide();
  for(let v=0;v<s.menu.list.length;v++)if(s.menu.list[v]===r.makes)return;
  s.menu.list.splice(0,0,r.makes);s.menu.at++;
}
// Where the story goes on: a place, a spot in it, and one line for the readout.
function guide(){
  let k=current(),g=s.goal;
  g.on=0;g.make=-1;g.want=-1;
  if(k<0)return;
  let q=s.quests[k],w=s.q[k]===0||q.task===3||full(k)?q.who:q.task===2?q.to:-1;
  g.on=1;
  if(w>=0){
    g.text=(full(k)&&s.q[k]===1?s.w.ready:s.w.talk)+' '+s.people[w].n;
    toPerson(w);return;
  }
  if(q.task===1){let f=q.to<0?s.chief:s.kinds[q.to];g.text=f.n+'  '+min(q.need,s.qn[k])+' / '+q.need;toDen(q.to);return;}
  let item=q.to;
  g.text=s.items[item].n+'  '+s.bag[item]+' / '+q.need;${when(recipes.length,`
  for(let d=0;d<4&&s.items[item].from===4;d++){
    let miss=-1,r=-1;
    for(let j=0;j<s.recipes.length;j++)if(r<0&&s.recipes[j].makes===item)r=j;
    if(r<0)break;
    for(let v of s.recipes[r].needs)if(miss<0&&s.bag[v[0]]<v[1])miss=v[0];
    if(miss<0){g.make=r;g.place=s.here;g.x=s.p.x;g.y=s.p.y;g.text=s.w.make+': '+s.items[item].n+'  (E)';return;}
    let left=0;
    for(let v of s.recipes[r].needs)if(v[0]===miss)left=v[1];
    g.text=s.items[item].n+': '+s.items[miss].n+'  '+s.bag[miss]+' / '+left;
    item=miss;
  }`)}
  let v=s.items[item];g.want=item;
  if(v.from===2){
    toDen(v.of);
    for(let o of s.loose)if(o.i===item){g.place=s.here;g.x=o.x;g.y=o.y;}
    return;
  }
  let site=s.sites[v.place],list=v.from===1?site.wells:site.things,best=999;
  g.place=v.place;g.x=site.w/2;g.y=site.h/2;
  for(let o of list)if(o[0]===item&&(v.from===1?o[4]>0:o[3]===0)){let d=v.place===s.here?hypot(o[1]-s.p.x,o[2]-s.p.y):0;if(d<best){best=d;g.x=o[1];g.y=o[2];}}
}
function toPerson(w){let g=s.goal;for(let k=0;k<s.sites.length;k++)for(let q of s.sites[k].folk)if(q[0]===w){g.place=k;g.x=q[1];g.y=q[2];}}
function toDen(n){
  let g=s.goal,best=999,soon=9999999;
  for(let k=0;k<s.sites.length;k++)for(let q of s.sites[k].dens)if(q[0]===n&&q[3]<soon){soon=q[3];g.place=k;g.x=q[1];g.y=q[2];}
  if(g.place===s.here)for(let f of s.foes)if(f.n===n){let d=hypot(f.x-s.p.x,f.y-s.p.y);if(d<best){best=d;g.x=f.x;g.y=f.y;}}
}
// The point to walk to now: the goal itself or the gate that leads there.
function lead(){
  let g=s.goal,to=s.way[s.here][g.place];
  g.ax=g.x;g.ay=g.y;
  if(to!==s.here)for(let b of s.at.gates)if(b[2]===to){g.ax=b[0];g.ay=b[1];}
}`
}

export function flowModule(spec:StorySpec,crew=0){
  const fight=fights(spec),shoots=spec.hero.weapon==='bow'||spec.hero.weapon==='magic'||spec.foes.some(item=>item.kind==='shoot')||!!spec.boss&&spec.boss.act!=='charge'
  return `function opening(){
  if(s.clock>8&&(i.pressA||i.tap)){s.phase=1;s.clock=1;${crew?'for(let v of s.team){v.cool=10;v.gone=0;}':'s.p.cool=10;'}sound('click');music('${spec.look.music}',0.4);note(s.at.n);guide();}
}
${crew?`// Everybody plays at the same time. A conversation belongs to all, a bag only to the one who opened it.
function playing(){
  if(s.talk){s.talk.age++;${everyone('if(s.talk)chat();')}return;}
  if(s.gate>0){travel();return;}
  s.ticks++;
  if(s.calm>0)s.calm--;
  ${everyone(`if(s.shake>0)s.shake--;
  if(s.talk||resting())continue;
  if(s.menu){bagStep();continue;}
  if(i.pressB||i.tap&&i.y<84&&i.x>770){openBag();continue;}
  if(i.pressC||i.tap&&i.y>60&&i.y<130&&i.x<250)s.push=1;
  hero();`)}${when(spec.pal,'\n  friend();')}
  if(s.talk||s.phase!==1)return;
  things();${when(fight,`
  foes();`)}${when(fight&&shoots,`
  flying();`)}
  ${everyone('if(s.phase===1)wake();')}
  if(s.phase!==1)return;
  ${everyone('if(!s.p.out&&!s.menu&&s.gate<=0)gates();')}
  if(s.clock%12===0){nearest(s.goal.ax,s.goal.ay);guide();}
  lead();
}
function watch(){
  if(s.phase===0){${everyone('s.cx=viewX();s.cy=viewY();')}}
}`:`function playing(){
  if(s.talk){chat();return;}
  if(s.menu){bagStep();return;}
  if(s.gate>0){travel();return;}
  s.ticks++;
  if(s.calm>0)s.calm--;
  if(i.pressB||i.tap&&i.y<84&&i.x>770){openBag();return;}
  if(i.pressC||i.tap&&i.y>60&&i.y<130&&i.x<250)s.push=1;
  hero();${when(spec.pal,'\n  friend();')}
  if(s.talk||s.phase!==1)return;
  things();${when(fight,`
  foes();`)}${when(fight&&shoots,`
  flying();`)}
  wake();
  if(s.phase!==1)return;
  gates();
  if(s.clock%12===0)guide();
  lead();
}
function watch(){
  if(s.phase===0){s.cx=viewX();s.cy=viewY();}
}`}`
}
