import {crewSource,everyone} from '../crew'
import {flatCamera,type Act,type ActionSpec,type Weapon} from './types'

// The rules of the base, as files of the creator's own game. Only the parts a
// game uses are written into it, so the code stays short enough to read and edit.
// `crew` is the number of players of a room, and 0 for the ordinary game.
export type Plan={spec:ActionSpec;acts:Act[];arms:Weapon[];crew:number}
export const awayFrom=(spec:ActionSpec)=>spec.goal==='defend'?'q.out||q.down>0':'q.out'
const when=(test:unknown,text:string)=>test?text:''
const side=(spec:ActionSpec)=>spec.camera==='side2d'
const scroll=(spec:ActionSpec)=>spec.camera.startsWith('scroll')

export function stageModule({spec,crew}:Plan){
  const flat=flatCamera(spec.camera)
  return `// Shared tools. s.p is the player, s.foes the enemies, s.fx the short effects.
function luck(){
  s.seed=s.seed*16807%2147483647;
  return s.seed/2147483647;
}
function note(words,color){
  s.note=words;s.noteAt=s.clock;s.noteColor=color||s.look.accent;
}
// k: 0 burst, 1 ring, 2 number, 3 bolt to (r,q), 4 smoke
function spark(k,x,y,r,c,n,q){
  if(s.fx.length>24)s.fx.shift();
  if(k===1){let n=0;for(let q of s.fx)if(q.k===1&&q.t<q.n)n++;if(n>4)k=4;}
  s.fx.push({k:k,x:x,y:y,r:r,c:c,n:n,t:0,q:q||0});
}
function near(x,y,range,skip){
  let best=range*range,found=null;
  for(let f of s.foes){
    if(f.hp<=0||f.born>0||f===skip)continue;
    let dx=f.x-x,dy=f.y-y,d=dx*dx+dy*dy;
    if(d<best){best=d;found=f;}
  }
  return found;
}
// Damages one enemy. Returns true when this hit defeats it.
function hit(f,damage,push){
  if(!f||f.hp<=0||f.born>0||f.veil)return false;
  let d=damage;
  if(s.power.crit&&luck()<s.power.crit){d*=2.5;spark(2,f.x,f.y-f.r,round(d),s.look.accent,22);}
  f.hp-=d;f.flash=4;
  if(push&&!f.boss){
    let a=atan2(f.y-s.p.y,f.x-s.p.x);
    f.kx+=cos(a)*push/f.mass;${side(spec)?'if(f.fly)':''}f.ky+=sin(a)*push/f.mass;
  }
  if(f.hp<=0){${when(crew,'f.by=s.p.id;')}s.fallen.push(f);return true;}
  return false;
}
function blast(x,y,range,damage,color){
  spark(1,x,y,range,color,14);spark(0,x,y,range*0.8,color,20);
  for(let f of s.foes){
    let dx=f.x-x,dy=f.y-y,d=range+f.r;
    if(dx*dx+dy*dy<d*d)hit(f,damage,7);
  }
}
function mend(n){
  let p=s.p;
  if(p.hp>=p.max)return false;
  p.hp=min(p.max,p.hp+n);spark(1,p.x,p.y,46,s.look.good,16);sound('heal');
  return true;
}
function give(points){s.points+=points;score(s.points);}
function hurt(n){
  let p=s.p;
  if(p.safe>0||p.down>0||s.phase!==1${when(crew,'||p.out')})return false;
  if(p.ward>0){p.ward--;p.safe=30;spark(1,p.x,p.y,60,s.look.accent,14);sound('glass');return false;}
  p.hp-=n;p.safe=42;s.shake=11;s.streak=0;s.ouch=1;s.stillFor=0;
  spark(0,p.x,p.y,60,s.look.danger,18);sound('hit');
  if(p.hp<=0)${spec.goal==='defend'?`{p.hp=0;p.down=100;note(s.w.lost,s.look.danger);wound(4);}`:crew?'{p.hp=0;knocked();}':'finish(0);'}
  return true;
}
function finish(won){
  if(s.phase===3)return;
  s.phase=3;s.won=won;s.hold=won?64:50;s.shake=won?0:16;
  for(let k=0;k<4;k++)spark(k%2,s.p.x+(luck()-0.5)*120,s.p.y+(luck()-0.5)*100,80,won?s.look.good:s.look.danger,26);
  if(won){give(500+100*s.p.hp);sound('win');}else sound('alarm');
}
function dart(x,y,a,v,r){
  if(s.darts.length<60)s.darts.push({x:x,y:y,vx:cos(a)*v,vy:sin(a)*v,r:r||7,t:0});
}
function zone(k,x,y,r,n,d){
  if(s.zones.length<26)s.zones.push({k:k,x:x,y:y,r:r,n:n,t:0,d:d||0${when(crew,',by:s.p.id')}});
}
function follow(){
  if(s.shake>0)s.shake--;
  let p=${crew?'eyes9()':'s.p'};
  s.jx=s.shake?(luck()-0.5)*s.shake*1.4:0;s.jy=s.shake?(luck()-0.5)*s.shake*1.4:0;
  s.cx+=(clamp(p.x${side(spec)?'+p.face*70':''}-480,0,max(0,s.fw-960))-s.cx)*0.12;
  s.cy+=(clamp(p.y-270,0,max(0,s.fh-540))-s.cy)*0.12;
}
function seenX(x){return x-s.cx+s.jx;}
function seenY(y){return y-s.cy+s.jy;}${when(crew,'\n'+crewSource({reach:90,away:awayFrom(spec),back:"p.hp=max(1,ceil(p.max/2));p.safe=75;spark(1,p.x,p.y,90,s.look.good,20);sound('heal');"}))}${flat?'':`
// The rules run on a flat field. These place it in the 3D world.
function landX(x){return (x-s.fw/2)*0.025;}
function landZ(y){return ${scroll(spec)?'(y-470)*0.055':'(y-s.fh/2)*0.025'};}`}`
}

const skillCode:Record<ActionSpec['hero']['skill'],string>={
  dash:"p.dash=9;p.safe=max(p.safe,14);p.vx=cos(p.ang)*17;p.vy=sin(p.ang)*17;sound('jump');spark(4,p.x,p.y,30,s.look.accent,14);",
  nova:"blast(p.x,p.y,175,26*s.power.dmg,s.look.accent);s.shake=6;sound('alarm');",
  shield:"p.safe=80;p.shell=80;sound('power');",
  slow:"s.slow=110;spark(1,p.x,p.y,420,s.look.accent,20);sound('glass');",
  blink:"blast(p.x,p.y,80,18*s.power.dmg,s.look.accent);p.x=clamp(p.x+cos(p.ang)*210,40,s.fw-40);p.y=clamp(p.y+sin(p.ang)*210,40,s.fh-40);p.safe=max(p.safe,16);sound('spark');",
  decoy:"s.lure={x:p.x,y:p.y,r:18,t:170};p.safe=max(p.safe,24);sound('power');",
  rocket:"shoot(p.x,p.y,p.aim,60*s.power.dmg,11,14,'r');s.shake=5;sound('alarm');",
}
const skillTicks:Record<ActionSpec['hero']['skill'],number>={dash:48,nova:210,shield:270,slow:330,blink:110,decoy:300,rocket:150}

export function heroModule({spec,crew}:Plan){
  const {hero,goal}=spec
  return `// The player: movement, aim and the skill on Space.
function steer(){
  let p=s.p,v=s.tuneHeroSpeed*s.power.speed;
  if(p.safe>0)p.safe--;
  if(p.shell>0)p.shell--;
  if(p.cool>0)p.cool--;${when(!crew,'\n  if(s.slow>0)s.slow--;')}
  if(s.lure&&--s.lure.t<=0){blast(s.lure.x,s.lure.y,90,20*s.power.dmg,s.look.accent);s.lure=null;}${goal==='defend'?`
  if(p.down>0){
    p.down--;
    if(p.down===0){p.hp=p.max;p.x=s.home.x;p.y=s.home.y${side(spec)?'-60':'+70'};p.safe=60;sound('heal');}
    return;
  }`:''}
  let dx=i.right-i.left,dy=i.down-i.up;
  s.stillFor=dx||dy?0:s.stillFor+1;
  // Standing in one place for long draws fire from above.
  s.camp=dx||dy?0:s.camp+1;
  if(s.camp>170){s.camp=100;zone('mark',p.x,p.y,64,38,0);sound('alarm');}
  ${side(spec)?`p.vx+=(dx*v-p.vx)*(p.ground?${hero.glide?'0.09':'0.3'}:0.14);
  if(dx)p.face=dx;
  p.ang=i.up?-PI/2:p.face>0?0:PI;
  if(p.dash>0){p.dash--;p.vy=0;}else p.vy=min(13,p.vy+0.62);
  if(i.pressUp&&p.jumps>0){p.vy=-11.8;p.jumps--;p.ground=false;sound('jump');spark(4,p.x,p.y+p.r,22,s.look.ink,10);}
  if(!i.up&&p.vy<-4)p.vy*=0.82;
  p.x=clamp(p.x+p.vx,30,s.fw-30);
  if(settle(p)){p.jumps=2;}`:
`if(dx&&dy){dx*=0.707;dy*=0.707;}
  if(p.dash>0)p.dash--;
  else{p.vx+=(dx*v-p.vx)*${hero.glide?'0.075':'0.34'};p.vy+=(dy*v-p.vy)*${hero.glide?'0.075':'0.34'};}
  p.x=clamp(p.x+p.vx,30,s.fw-30);p.y=clamp(p.y+p.vy,${scroll(spec)?'170':'30'},s.fh-34);
  if(dx||dy){p.ang=atan2(dy,dx);if(dx)p.face=dx>0?1:-1;}${when(spec.field==='pillars','\n  bump(p);')}`}
  s.walked+=abs(p.vx)+abs(p.vy);
  ${scroll(spec)?`p.aim=-PI/2;s.open=1;
  if(s.clock%4===0||!s.mark||s.mark.hp<=0)s.mark=near(p.x,p.y-60,520);
  if(s.mark&&s.mark.y<p.y-20)p.aim=clamp(atan2(s.mark.y-p.y,s.mark.x-p.x),-2.3,-0.84);`:`if(s.clock%4===0||!s.mark||s.mark.hp<=0)s.mark=near(p.x,p.y,430);
  s.open=s.mark?1:0;
  p.aim=s.mark?atan2(s.mark.y-p.y,s.mark.x-p.x):p.ang;`}${when(flatCamera(spec.camera),`
  if(i.click){p.aim=atan2(i.y+s.cy-p.y,i.x+s.cx-p.x);s.open=1;}`)}
  if(i.pressA&&p.cool<=0){
    p.cool=${skillTicks[hero.skill]}*s.power.skill;p.full=p.cool;
    ${skillCode[hero.skill]}
  }
  if(s.power.regen&&s.clock%(540-120*min(3,s.power.regen))===0)mend(1);
}${when(side(spec),`
// Shelves are solid from above only.
function settle(o){
  let feet=o.y+o.r;
  o.y+=o.vy;o.ground=false;
  if(o.vy<0&&o.y+o.r<s.fh-60)return false;
  for(let b of s.shelves){
    if(o.x>b.x-8&&o.x<b.x+b.w+8&&feet<=b.y+2&&o.y+o.r>=b.y){
      o.y=b.y-o.r;o.vy=0;o.ground=true;
      return true;
    }
  }
  // Nothing falls through the ground, however it got there.
  if(o.y+o.r>s.fh-60){o.y=s.fh-60-o.r;o.vy=0;o.ground=true;return true;}
  return false;
}`)}${when(spec.field==='pillars'&&!side(spec),`
function bump(o){
  for(let b of s.rocks){
    let dx=o.x-b.x,dy=o.y-b.y,d=b.r+o.r;
    if(dx*dx+dy*dy<d*d){
      let n=max(1,hypot(dx,dy));
      o.x=b.x+dx/n*d;o.y=b.y+dy/n*d;
    }
  }
}`)}`
}

export const armStats:Record<Weapon,{every:number;damage:number}>={
  blaster:{every:9,damage:10},spread:{every:21,damage:8},beam:{every:3,damage:3.2},blades:{every:5,damage:8},
  swing:{every:20,damage:24},mines:{every:30,damage:34},boomerang:{every:21,damage:22},chain:{every:22,damage:14},
  seeker:{every:27,damage:19},pulse:{every:33,damage:25},
}
// Every weapon is a different way to play, so none is only a stronger other one.
const fire:Record<Weapon,(spec:ActionSpec)=>string>={
  blaster:()=>`    if(a.t<=0&&s.open){
      let n=1+w.more+(a.lv>2?1:0);
      for(let j=0;j<n;j++)shoot(p.x,p.y,p.aim+(j-(n-1)/2)*0.13,d,13,6*w.size,'b');
      ready=1;sound('shot');
    }`,
  spread:()=>`    if(a.t<=0&&s.open){
      let n=4+a.lv+w.more;
      for(let j=0;j<n;j++)shoot(p.x,p.y,p.aim+(j-(n-1)/2)*0.16,d,12+j%2*2,6*w.size,'s');
      ready=1;sound('shot');
    }`,
  beam:spec=>`    s.ray=0;
    if(s.open){
      let reach=300+40*a.lv,ex=cos(p.aim),ey=sin(p.aim);
      s.ray=reach;
      if(a.t<=0){
        ready=1;
        let wide=9*w.size+4*w.more;
        for(let f of s.foes){
          let along=(f.x-p.x)*ex+(f.y-p.y)*ey;
          if(along>0&&along<reach&&abs((f.x-p.x)*ey-(f.y-p.y)*ex)<f.r+wide)hit(f,d,1);
        }
        if(s.clock%12===0)sound('${spec.look.music==='calm'?'engine':'spark'}');
      }
    }`,
  blades:()=>`    s.spin+=0.085*(0.7+0.3*w.rate);
    if(a.t<=0){
      ready=1;
      let n=2+a.lv+w.more;
      for(let j=0;j<n;j++){
        let bx=p.x+cos(s.spin+j*6.283/n)*84,by=p.y+sin(s.spin+j*6.283/n)*84;
        for(let f of s.foes)if(abs(f.x-bx)<f.r+20*w.size&&abs(f.y-by)<f.r+20*w.size)hit(f,d,4);
      }
    }`,
  swing:()=>`    if(a.t<=0&&s.open&&s.mark){
      let reach=(118+10*a.lv+14*w.more)*w.size;
      if(hypot(s.mark.x-p.x,s.mark.y-p.y)<reach+40){
        ready=1;s.slash=7;s.slashAt=p.aim;s.slashFar=reach;
        for(let f of s.foes){
          let dx=f.x-p.x,dy=f.y-p.y,far=hypot(dx,dy);
          if(far<reach+f.r&&(dx*cos(p.aim)+dy*sin(p.aim))>far*0.3)hit(f,d,15);
        }
        for(let k=s.darts.length-1;k>=0;k--)if(hypot(s.darts[k].x-p.x,s.darts[k].y-p.y)<reach*0.8)s.darts.splice(k,1);
        sound('step');
      }
    }`,
  mines:()=>`    if(a.t<=0&&s.open){
      ready=1;
      let far=s.mark?min(210,hypot(s.mark.x-p.x,s.mark.y-p.y)):0;
      for(let j=0;j<=w.more;j++)zone('mine',p.x+cos(p.aim)*far+(luck()-0.5)*60*j,p.y+sin(p.aim)*far+(luck()-0.5)*60*j,72*w.size,240,d);
      sound('step');
    }`,
  boomerang:()=>`    if(a.t<=0&&s.open){
      let n=1+w.more+(a.lv>2?1:0);
      for(let j=0;j<n;j++)shoot(p.x,p.y,p.aim+(j-(n-1)/2)*0.4,d,15,13*w.size,'o');
      ready=1;sound('jump');
    }`,
  chain:()=>`    if(a.t<=0&&s.open&&s.mark){
      ready=1;
      let from=p,to=s.mark;
      for(let j=0;j<2+a.lv+w.more&&to;j++){
        spark(3,from.x,from.y,to.x,s.look.shot,7,to.y);
        hit(to,d,2);
        from=to;to=near(from.x,from.y,150*w.size,from);
        if(to&&to.flash===4)to=null;
      }
      sound('spark');
    }`,
  seeker:()=>`    if(a.t<=0&&s.open){
      let n=1+w.more+(a.lv>1?1:0);
      for(let j=0;j<n;j++)shoot(p.x,p.y,p.aim+(j-(n-1)/2)*0.7+(luck()-0.5)*0.3,d,7,8*w.size,'h');
      ready=1;sound('shot');
    }`,
  pulse:()=>`    if(a.t<=0&&s.open){
      ready=1;
      let reach=(125+16*a.lv+18*w.more)*w.size;
      spark(1,p.x,p.y,reach,s.look.shot,12);
      for(let f of s.foes){
        let dx=f.x-p.x,dy=f.y-p.y,far=reach+f.r;
        if(dx*dx+dy*dy<far*far)hit(f,d,9);
      }
      sound('engine');
    }`,
}
export function armsModule({spec,arms,crew}:Plan){
  return `// Weapons, shots and pickups. s.arms lists what the player carries.
function shoot(x,y,a,d,v,r,k){
  if(s.shots.length<${46+crew*10})s.shots.push({x:x,y:y,a:a,v:v,d:d,r:r,k:k,t:0,left:k==='o'?9:s.power.pierce,last:null${when(crew,',by:s.p.id')}});
}
function arms(){
  let p=s.p,w=s.power;
  if(p.down>0)return;
  if(s.slash>0)s.slash--;
  for(let a of s.arms){
    let d=a.d*w.dmg*(0.72+0.28*a.lv)*s.tuneDamage/100,ready=0;
    a.t--;
${arms.map((arm,k)=>`    ${k?'else ':''}if(a.k==='${arm}'){\n${fire[arm](spec)}\n    }`).join('\n')}
    if(ready)a.t=a.n/w.rate;
  }
}
function flyShots(){
  let p=s.p;
  for(let k=s.shots.length-1;k>=0;k--){
    let o=s.shots[k],gone=false;
    o.t++;${when(crew,'\n    if(s.p.id!==o.by)seat(o.by);\n    p=s.p;')}
    if(o.k==='h'&&o.t>4){
      if(o.t%3===0||!o.to)o.to=near(o.x,o.y,460);
      if(o.to){let turn=atan2(o.to.y-o.y,o.to.x-o.x)-o.a;o.a+=clamp(atan2(sin(turn),cos(turn)),-0.22,0.22);}
      o.v=min(13,o.v+0.4);
    }
    if(o.k==='o'){
      if(o.t>13){o.a=atan2(p.y-o.y,p.x-o.x);o.v=min(17,o.v+0.8);o.last=null;}else o.v-=1;
      if(o.t>16&&hypot(p.x-o.x,p.y-o.y)<30)gone=true;
    }
    o.x+=cos(o.a)*o.v;o.y+=sin(o.a)*o.v;
    let col=clamp(floor(o.x/s.cell),0,s.cols.length-1);
    for(let f of s.cols[col]){
      if(gone)break;
      let dx=f.x-o.x,far=f.r+o.r;
      if(dx>far||dx<-far)continue;
      let dy=f.y-o.y;
      if(dy>far||dy<-far||f===o.last||f.hp<=0||f.veil||f.born>0)continue;
      o.last=f;
      if(o.k==='r'){blast(o.x,o.y,120,o.d,s.look.accent);gone=true;}
      else{
        hit(f,o.d,o.k==='s'?5:2);
        if(o.k==='h')spark(1,o.x,o.y,30,s.look.shot,8);
        if(o.left<=0)gone=true;
        o.left--;
      }
    }${when(spec.field==='pillars'&&!side(spec),`
    if(!gone&&o.k!=='o')for(let b of s.rocks)if(abs(b.x-o.x)<b.r&&abs(b.y-o.y)<b.r)gone=true;`)}
    let life=o.k==='s'?17:o.k==='h'?75:o.k==='o'?80:48;
    if(gone||o.t>life||o.x<-40||o.y<-60||o.x>s.fw+40||o.y>s.fh+40)s.shots.splice(k,1);
  }
}
function flyDarts(){
  let p=s.p,flow=s.slow>0?0.35:1;${when(spec.goal==='defend','\n  s.guard--;')}
  for(let k=s.darts.length-1;k>=0;k--){
    let o=s.darts[k],gone=false;
    o.t+=flow;o.x+=o.vx*flow;o.y+=o.vy*flow;${when(crew,'\n    p=nearest(o.x,o.y);')}
    let dx=o.x-p.x,dy=o.y-p.y,far=o.r+p.r*0.62;
    if(dx*dx+dy*dy<far*far&&p.down<=0){
      if(p.shell>0){o.vx*=-1;o.vy*=-1;gone=true;spark(0,o.x,o.y,20,s.look.accent,8);}
      else if(p.safe<=0||p.ward>0){hurt(1);gone=true;}
    }else if(p.safe<=0&&dx*dx+dy*dy<2100&&!o.near){o.near=1;s.grazed=1;}${when(spec.goal==='defend',`
    if(abs(o.x-s.home.x)<s.home.r&&abs(o.y-s.home.y)<s.home.r){if(s.guard<=0){wound(1);s.guard=25;}gone=true;}`)}${when(spec.field==='pillars'&&!side(spec),`
    for(let b of s.rocks)if(abs(b.x-o.x)<b.r&&abs(b.y-o.y)<b.r)gone=true;`)}
    if(gone||o.t>170||o.x<-60||o.y<-60||o.x>s.fw+60||o.y>s.fh+60)s.darts.splice(k,1);
  }
}
// Zones: mine, mark (a warned impact), fire, well (pulls), turret, pool.
function zones(){
  let p=s.p;
  for(let k=s.zones.length-1;k>=0;k--){
    let z=s.zones[k],gone=false;
    z.t++;${when(crew,'\n    if(z.by>=0&&z.by!==s.p.id)seat(z.by);')}
    if(z.k==='mine'){
      if(z.t>8&&(z.t+k)%3===0&&near(z.x,z.y,z.r*0.62)){blast(z.x,z.y,z.r,z.d,s.look.shot);sound('hit');gone=true;}
    }else if(z.k==='mark'){
      if(z.t>=z.n){
        spark(0,z.x,z.y,z.r,s.look.danger,16);s.shake=max(s.shake,4);
        ${crew?everyone('p=s.p;if(hypot(p.x-z.x,p.y-z.y)<z.r+p.r*0.4)hurt(1);'):'if(hypot(p.x-z.x,p.y-z.y)<z.r+p.r*0.4)hurt(1);'}
      }
    }else if(z.k==='fire'){
      if((z.t+k)%6===0)for(let f of s.foes)if(abs(f.x-z.x)<z.r+f.r&&abs(f.y-z.y)<z.r+f.r)hit(f,z.d,0);
    }else if(z.k==='well'){
      for(let f of s.foes){
        let dx=z.x-f.x,dy=z.y-f.y;
        if(!f.boss&&dx*dx+dy*dy<z.r*z.r){f.x+=dx*0.07;f.y+=dy*0.07;if(z.t%8===0)hit(f,z.d,0);}
      }
    }else if(z.k==='turret'){
      if(z.t%11===0){let f=near(z.x,z.y,330);if(f){shoot(z.x,z.y,atan2(f.y-z.y,f.x-z.x),z.d,13,6,'b');}}
    }else ${crew?`if(z.k==='pool'){
${everyone('p=s.p;if(p.dash<=0&&hypot(p.x-z.x,p.y-z.y)<z.r)hurt(1);')}
    }`:"if(z.k==='pool'&&p.dash<=0&&hypot(p.x-z.x,p.y-z.y)<z.r)hurt(1);"}
    if(gone||z.n&&z.t>=z.n)s.zones.splice(k,1);
  }
}
// Drops: 0 spark for points, 1 heart, 2 relic.
function drops(){
  let p=s.p;
  for(let k=s.drops.length-1;k>=0;k--){
    let o=s.drops[k]${crew?';p=nearest(o.x,o.y);let ':','}dx=p.x-o.x,dy=p.y-o.y,d=max(1,hypot(dx,dy));
    o.t++;${side(spec)?`
    if(d>s.power.pull){o.vy=min(9,o.vy+0.5);settle(o);}`:when(scroll(spec),'\n    if(d>s.power.pull)o.y+=2.2;')}
    if(d<s.power.pull&&p.down<=0){o.x+=dx/d*min(d,9);o.y+=dy/d*min(d,9);}
    if(d<p.r+16&&p.down<=0){
      if(o.k===0){give(5);s.xp++;s.gathered=1;sound('coin');}
      else if(o.k===1){if(!mend(1))give(50);}
      else{s.relics++;s.gathered=1;give(100);sound('power');spark(1,p.x,p.y,70,s.look.good,16);}
      s.drops.splice(k,1);
    }else if(o.t>(o.k===2?520:400)||o.y>s.fh+40)s.drops.splice(k,1);
  }
}`
}
