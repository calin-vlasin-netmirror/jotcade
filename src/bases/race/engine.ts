import {crewSource,everyone} from '../crew'
import {toolSource} from '../kit'
import {flatCamera,fragile,timed,type Act,type RaceSpec} from './types'

// The rules of the base, as files of the creator's own game. One unit is about
// a metre and a half, angles are radians, 0 looks to the right, down is +y.
const when=(test:unknown,text:string)=>test?text:''
export const has=(spec:RaceSpec,act:Act)=>spec.powers.some(item=>item.act===act)
/** Friends race each other, or drive for the same goal. */
export const versus=({goal}:RaceSpec)=>goal==='race'||goal==='trial'

export function trackModule(spec:RaceSpec,crew=0){
  return `${toolSource}
// The track: s.track holds [x, y, angle, bend] every s.gap units. d is the way along it, o is to its right.
function turnTo(a,b){
  let d=(b-a)%6.2832;
  return d>PI?d-6.2832:d<-PI?d+6.2832:d;
}
function apart(v){
  let d=v%s.long;
  return d>s.long/2?d-s.long:d<-s.long/2?d+s.long:d;
}
function spot(d,o){
  let n=s.track.length,f=((d/s.gap)%n+n)%n,k=min(n-1,floor(f)),t=f-k,p=s.track[k],q=s.track[(k+1)%n],a=p[2]+turnTo(p[2],q[2])*t;
  return {x:p[0]+(q[0]-p[0])*t-sin(a)*o,y:p[1]+(q[1]-p[1])*t+cos(a)*o,a:a,k:k};
}
// Where the player is on the track. Looks only near the last place, so a shortcut across the middle does not count.
function locate(p){
  let n=s.track.length,best=1000000,at=p.k,part=0,side=0;
  for(let j=-2;j<4;j++){
    let k=(p.k+j+n)%n,a=s.track[k],b=s.track[(k+1)%n],ux=b[0]-a[0],uy=b[1]-a[1],w=ux*ux+uy*uy;
    let t=clamp(((p.x-a[0])*ux+(p.y-a[1])*uy)/w,0,1),ex=p.x-a[0]-ux*t,ey=p.y-a[1]-uy*t,d=ex*ex+ey*ey;
    if(d<best){best=d;at=k;part=t;side=(ux*ey-uy*ex)/sqrt(w);}
  }
  let d=(at+part)*s.gap,move=apart(d-p.d);
  p.k=at;p.o=side;p.d=d;p.run+=move;
  if(move<-0.05&&p.v>0.2)p.back++;else p.back=0;
  if(p.back===40)note(s.w.back,s.look.danger);
}
function place(p,d,o){
  let q=spot(d,o);
  p.x=q.x;p.y=q.y;p.k=q.k;p.a=q.a;p.o=o;p.d=((d%s.long)+s.long)%s.long;p.v=0;p.vx=0;p.vy=0;
}
// Back on the track after a fall or a long way off it.
function rescue(){
  let p=s.p,run=p.run;
  place(p,p.d-4,0);p.run=run-4;p.safe=60;p.fall=0;p.lost=0;p.v=0.25;
  spark(1,p.x,p.y,4,s.look.good,18);sound('heal');
}
function laps(){return floor(s.p.run/s.long);}
${crew?`// Who is further: those who finished in their order, then the others by the way they have done.
function ahead9(a,b){return a.end?!b.end||a.end<b.end:!b.end&&a.run>b.run;}
function rank9(x){
  let n=1;
  for(let r of s.rivals)if(r!==x&&ahead9(r,x))n++;
  for(let q of s.team)if(q!==x&&ahead9(q,x))n++;
  return n;
}
function rank(){return rank9(s.p);}
// The line-up: two next to each other.
function lineup(first){
  for(let k=0;k<s.team.length;k++){
    let run=first-floor(k/2)*5.5;
    seat(k);place(s.p,run,(k%2?1:-1)*s.wide*0.22);s.p.run=run;s.p.end=0;s.eye=s.p.a;s.cx=s.p.x;s.cy=s.p.y;
  }
}
${crewSource({reach:9,away:'q.out||q.end',idle:'s.p.out||s.p.end',back:"p.fall=0;p.safe=90;p.v=0.25;s.hp=max(s.hp,max(1,ceil(s.most/2)));spark(1,p.x,p.y,4,s.look.good,18);sound('heal');"})}`:'function rank(){let n=1+s.done;for(let r of s.rivals)if(!r.end&&r.run>s.p.run)n++;return n;}'}`
}

export function driveModule(spec:RaceSpec,crew=0){
  const {hero,track,goal,cup}=spec,flat=flatCamera(spec.camera)
  const [turn,grip,pull]={grip:[.056,.24,.017],slide:[.056,.085,.016],heavy:[.047,.3,.013],swift:[.064,.18,.021]}[hero.ride]
  const crash=track.edge==='wall'
  return `// How the player drives. Gas is on by itself while somebody plays.
function steer(){
  let p=s.p,st=0,half=s.wide/2;
  if(p.fall>0){p.fall--;if(p.fall<=0)rescue();return;}
  if(i.left)st-=1;
  if(i.right)st+=1;
  if(i.click&&i.y>90){
    ${flat?'st=clamp(turnTo(p.a,atan2(i.y-seenY(p.x,p.y),i.x-seenX(p.x,p.y))-s.rot)*2.2,-1,1);':spec.camera==='high3d'?'st=clamp(turnTo(p.a,atan2((i.y-300)*1.25,i.x-480))*2.2,-1,1);':'st=clamp((i.x-480)/230,-1,1);'}
  }
  if(st||i.up||i.down||i.a||i.click)${cup?'{s.hand=120;s.drove=1;}':'s.hand=120;'}
  else if(s.hand>0)s.hand--;
  let off=abs(p.o)>half&&p.air<=0,top=s.top*(p.boost>0?1.38:1)*(off&&p.boost<=0?0.5:1)*(p.spin>0?0.4:1);
  if(p.air<=0){
    if(i.down)p.v=max(-0.18,p.v-0.032);
    else if(s.hand>0&&p.v<top)p.v+=${pull}*(1.25-p.v/top)*(p.boost>0?2.4:1);
    else p.v-=(p.v>top?(p.v-top)*0.09:0)+0.004*min(1,abs(p.v)*9)*(p.v>0?1:-1);
  }
  if(p.boost>0)p.boost--;
  if(p.safe>0)p.safe--;
  if(p.ward>0)p.ward--;
  if(p.bump>0)p.bump--;
  let pace=min(1,abs(p.v)/(s.top*0.32)),hold=${grip}${when(cup,'*s.grip')};${when(has(spec,'drift'),`
  if(p.slide>0){hold=0.06;st*=1.42;}`)}
  if(p.slick>0){p.slick--;hold=0.025;st*=0.5;}
  if(p.spin>0){p.spin--;hold=0.05;st=0;p.whirl+=0.42;}else p.whirl=0;
  if(p.air>0){p.air--;p.up=sin(p.air/p.full*PI)*p.full*0.11;hold=0.02;st*=0.25;if(p.air<=0){p.up=0;spark(4,p.x,p.y,1.6,s.look.dust,12);sound('step');}}
  p.st=st;
  p.a+=st*${turn}${when(cup,'*(0.5+0.5*s.grip)')}*pace*(p.v<0?-1:1)*(1-0.22*min(1,p.v/s.top));
  if(p.a>PI)p.a-=6.2832;if(p.a<-PI)p.a+=6.2832;
  p.vx+=(cos(p.a)*p.v-p.vx)*hold;p.vy+=(sin(p.a)*p.v-p.vy)*hold;
  let was=hypot(p.vx,p.vy);
  if(p.v>was+0.1&&hold<0.2)p.v-=0.006;
  p.x+=p.vx;p.y+=p.vy;
  locate(p);
  off=abs(p.o)>half&&p.air<=0;
  if(off&&p.v>0.3&&s.clock%5===0)spark(4,p.x-cos(p.a)*1.5,p.y-sin(p.a)*1.5,1,s.look.dust,14);${crash?`
  // Walls: slide along them, and lose speed when hitting them straight on.
  if(abs(p.o)>half-0.8){
    let side=p.o>0?1:-1,q=spot(p.d,side*(half-0.82)),into=(p.vx*-sin(q.a)+p.vy*cos(q.a))*side;
    p.x=q.x;p.y=q.y;p.o=side*(half-0.82);
    if(into>0){p.vx+=sin(q.a)*into*side*1.3;p.vy-=cos(q.a)*into*side*1.3;p.v*=1-min(0.5,into*1.1);p.a+=turnTo(p.a,cos(turnTo(p.a,q.a))>0?q.a:q.a+PI)*0.16;}
    if(into>0.3&&p.bump<=0){p.bump=24;s.shake=5;spark(0,p.x,p.y,1.6,s.look.pale,14);sound('hit');}
  }`:track.edge==='fall'?`
  // Past the edge there is nothing.
  if(abs(p.o)>half+0.9&&p.air<=0&&p.fall<=0){p.fall=34;p.v=0;p.vx*=0.4;p.vy*=0.4;sound('alarm');${fragile(spec)?'harm(1);':''}}`:`
  if(abs(p.o)>half+13){p.lost++;if(p.lost>24)rescue();}else p.lost=0;`}
}
// A hit. Costs a heart where hearts count, and always speed.
function harm(n){
  let p=s.p;
  s.did.hit++;s.shake=9;p.bump=30;spark(0,p.x,p.y,2.6,s.look.danger,18);sound('boom');${when(fragile(spec),`
  s.hp-=n;p.safe=max(p.safe,75);spark(2,p.x,p.y,'-'+n,s.look.danger,28);
  if(s.hp<=0){s.hp=0;${crew?'knocked()':'finish(0)'};}`)}
}
function crash(){
  let p=s.p;
  if(p.safe>0||p.ward>0||p.bump>0)return false;
  p.v*=0.3;p.vx*=0.3;p.vy*=0.3;p.spin=${goal==='race'?16:10};
  harm(1);
  return true;
}
function hop(n){
  let p=s.p;
  if(p.air>0)return;
  p.air=n;p.full=n;s.did.jump++;sound('jump');
}
function turbo(n){let p=s.p;p.boost=max(p.boost,n${when(cup,'*s.force')});p.v=max(p.v,s.top*0.8);spark(1,p.x,p.y,2.4,s.look.accent,12);sound('engine');}
function guard(n){s.p.ward=max(s.p.ward,n);sound('power');}
function heal(n){${fragile(spec)?"s.hp=min(s.most,s.hp+n);spark(2,s.p.x,s.p.y,'+'+n,s.look.good,28);sound('heal');":'gain(30*n,s.p.x,s.p.y);'}}
function moreTime(n){${timed(spec)?"s.left+=n*30;spark(2,s.p.x,s.p.y,'+'+n+' s',s.look.good,34);":'turbo(20*n);'}}
// Everything near the player spins out.
function pulse(range){
  spark(1,s.p.x,s.p.y,range,s.look.accent,18);sound('boom');s.shake=6;
  for(let r of s.rivals)if(abs(apart(r.d-s.p.d))<range)spin(r,45);
  for(let c of s.cars)if(abs(apart(c.d-s.p.d))<range)c.off=60;
}
function slowRivals(n){for(let r of s.rivals)r.slow=max(r.slow,n);}`
}

const actCode:Record<Act,string>={
  turbo:'turbo(42);',jump:'hop(24);',shield:'guard(110);',drift:'',
  shot:"s.shots.push({d:p.d+2,o:p.o,v:max(p.v,0.3)+0.75,t:50,x:p.x,y:p.y});sound('shot');",
  mine:"s.mines.push({d:p.d-3.4,o:p.o,x:p.x-cos(p.a)*3.4,y:p.y-sin(p.a)*3.4,t:900,by:0});sound('click');",
  pulse:'pulse(17);',
}
export function powerModule(spec:RaceSpec,crew=0){
  const {powers,fuel,rivals}=spec,box=fuel==='box',drift=powers[0].act==='drift'&&!box
  const shots=has(spec,'shot'),mines=has(spec,'mine')||rivals.some(item=>item.style==='tricky')
  const use=box?powers.map(({act},k)=>`${k?'else ':''}if(s.hold9===${k}){${actCode[act==='drift'?'turbo':act]}}`).join('\n  '):actCode[powers[0].act]
  const mark=when(crew,',by9:p.id'),others=(range:string,q='q')=>when(crew&&versus(spec),`
    for(let u of s.team)if(${q}.t>0&&u.id!==${q}.by9&&!u.out&&!u.end&&u.air<=0&&${range}){${q}.t=0;seat(u.id);crash();}`)
  return `// What Space does. s.fuel from 0 to 1 says how full it is.
function powers(){
  let p=s.p;${drift?`
  // Hold Space in a bend: the back slides out and fills the boost.
  if(i.a&&abs(p.st)>0.3&&p.v>s.top*0.45&&p.air<=0&&p.spin<=0){
    if(p.slide<=0)sound('swing');
    p.slide=4;s.fuel=min(1,s.fuel+0.026*s.quick);
    if(s.clock%4===0)spark(4,p.x-cos(p.a)*1.3,p.y-sin(p.a)*1.3,0.9,s.fuel>=0.99?s.look.accent:s.look.dust,16);
  }else{
    if(p.slide>0)p.slide--;
    if(p.slide<=0&&s.fuel>0.22){turbo(floor(12+s.fuel*42));gain(floor(s.fuel*20),p.x,p.y);s.fuel=0;}
    else if(p.slide<=0)s.fuel=0;
  }`:`${when(fuel==='time',`
  s.fuel=min(1,s.fuel+s.quick/210);`)}
  if(i.pressA&&s.fuel>=1&&p.fall<=0){
    s.fuel=0;
    ${use.replaceAll(',t:50,',`,t:50${mark},`).replaceAll(',by:0}',`,by:0${mark}}`)}${when(box,'\n    s.hold9=-1;')}
  }`}${when(crew&&(shots||mines),`
}
// What was fired or dropped, whoever did it.
function flying9(){
  let p=s.p;`)}${when(shots,`
  for(let q of s.shots){${when(crew,'\n    seat(q.by9);')}
    q.t--;q.d+=q.v;
    let a=spot(q.d,q.o);
    q.x=a.x;q.y=a.y;${others('abs(apart(u.d-q.d))<1.8&&abs(u.o-q.o)<2.2')}
    for(let r of s.rivals)if(q.t>0&&abs(apart(r.d-q.d))<1.8&&abs(r.o-q.o)<2.2){q.t=0;spin(r,60);gain(15,r.x,r.y);}
    for(let c of s.cars)if(q.t>0&&abs(apart(c.d-q.d))<1.8&&abs(c.o-q.o)<2){q.t=0;c.off=90;gain(10,c.x,c.y);spark(0,c.x,c.y,2.4,s.look.accent,20);}
    for(let b of s.things)if(q.t>0&&b.k==='block'&&b.on<=0&&abs(apart(b.d-q.d))<1.6&&abs(b.o-q.o)<1.8){q.t=0;b.on=500;gain(5,b.x,b.y);spark(0,b.x,b.y,2.2,s.look.accent,18);}
  }
  if(s.clock%5===0)s.shots=s.shots.filter(q=>q.t>0);`)}${when(mines,`
  for(let q of s.mines){
    q.t--;
    ${crew?`if(q.by){p=nearest(q.x,q.y);if(hypot(q.x-p.x,q.y-p.y)<1.9&&p.air<=0){q.t=0;crash();}}
    else seat(q.by9);${others('hypot(q.x-u.x,q.y-u.y)<1.9')}`:'if(q.by&&q.t<890&&hypot(q.x-p.x,q.y-p.y)<1.9&&p.air<=0){q.t=0;crash();}'}
    if(!q.by)for(let r of s.rivals)if(q.t>0&&abs(apart(r.d-q.d))<1.6&&abs(r.o-q.o)<1.8){q.t=0;spin(r,60);gain(15,r.x,r.y);}
  }
  if(s.clock%5===0)s.mines=s.mines.filter(q=>q.t>0);`)}
}`
}

/** Rivals, traffic and the things that lie on the track. */
export function othersModule(spec:RaceSpec,crew=0){
  const {rivals,traffic,goal,fuel,cup}=spec,hunt=fragile(spec),tricky=rivals.some(item=>item.style==='tricky')
  return `// ${hunt?'Hunters: they follow the player along the track.':'Rivals: they follow the track, each in its own way.'}
function spin(r,n){
  if(r.spin>0)return;
  r.spin=n;spark(0,r.x,r.y,2.2,s.look.accent,18);sound('hit');
}
function others(){${when(rivals.length,`
  let p=s.p;
  for(let r of s.rivals){
    if(r.end)continue;${when(crew,'\n    p=nearest(r.x,r.y);')}
    let q=s.racers[r.n],k=floor((((r.d+r.v*9)%s.long)+s.long)%s.long/s.gap)%s.track.length;
    let bend=max(abs(s.track[k][3]),abs(s.track[(k+1)%s.track.length][3])),ahead=r.run-p.run;
    ${hunt?`let want=s.top*s.pace*q.fast*(ahead<0?1+clamp(-ahead/70,0,0.3):0.82);`:`let want=s.${cup?'field':'top'}*s.pace*q.fast*(1-clamp(ahead/150,-0.13,0.17));`}
    want*=clamp(1.24-bend*q.care,0.56,1);
    if(r.slow>0){r.slow--;want*=0.6;}
    if(r.boost>0){r.boost--;want*=1.25;}
    if(r.spin>0){r.spin--;want=0;r.whirl+=0.4;r.v*=0.93;}else r.whirl=0;
    r.v+=clamp(want-r.v,-0.03,0.017);
    r.d+=r.v;r.run+=r.v;
    // Around what lies ahead.
    if((s.clock+r.n*3)%9===0){
      r.to=q.lane*s.wide*0.3+sin(s.clock*0.01+r.n*2)*s.wide*0.1;
      ${hunt?"if(abs(ahead)<26)r.to=clamp(p.o,-s.wide*0.42,s.wide*0.42);":"if(q.style==='rammer'&&abs(ahead)<11)r.to=clamp(p.o,-s.wide*0.4,s.wide*0.4);"}
      for(let b of s.things)if(b.on<=0&&(b.k==='block'||b.k==='slick')){
        let far=apart(b.d-r.d);
        if(far>0&&far<20&&abs(b.o-r.to)<2.6)r.to=b.o+(b.o>0?-3.4:3.4);
      }
    }
    r.o+=clamp(r.to-r.o,-0.09,0.09)*(r.spin>0?0:1);
    let a=spot(r.d,r.o);
    r.x=a.x;r.y=a.y;r.a=a.a+clamp(r.to-r.o,-1,1)*0.12;
    if(--r.wait<=0){
      r.wait=230+dice(200);
      if(q.style==='sprinter')r.boost=60;${when(tricky,`
      if(q.style==='tricky'&&ahead>0&&ahead<45&&s.mines.length<8){let b=spot(r.d-2.5,r.o);s.mines.push({d:r.d-2.5,o:r.o,x:b.x,y:b.y,t:600,by:1});}`)}
    }
    // Side by side.
    let far=apart(r.d-p.d),gap=r.o-p.o;
    if(abs(far)<2.5&&abs(gap)<1.9&&p.air<=0&&p.fall<=0&&r.spin<=0){
      let push=gap>0?1:-1;
      r.o=clamp(r.o+push*0.3,-s.wide*0.48,s.wide*0.48);
      p.vx+=sin(a.a)*push*0.1;p.vy-=cos(a.a)*push*0.1;
      if(p.boost>0||p.ward>0){spin(r,50);gain(20,r.x,r.y);}
      ${hunt?'else if(crash())spin(r,75);':"else if(p.bump<=0){p.bump=18;if(far>0)p.v*=0.86;else r.v*=0.8;s.did.hit++;s.shake=4;sound('hit');}"}
    }
    ${hunt?'':`if(ahead>1)r.lead=1;
    else if(r.lead&&ahead<-1){r.lead=0;s.did.pass++;gain(15,r.x,r.y);sound('spark');}
    ${crew?`if(r.run>=s.long*s.laps){s.done++;r.end=s.done;r.v=0;if(s.done>=${cup?'s.rivals.length':'max(s.least,s.rivals.length)'}&&!s.grace)s.grace=600;}`:cup?'if(r.run>=s.long*s.laps){s.done++;r.end=s.done;r.v=0;if(s.done>=s.rivals.length){over();return;}}':'if(r.run>=s.long*s.laps){r.end=1;s.done++;r.v=0;if(s.done>=s.least){s.at9=rank();finish(0);}}'}`}
  }`)}${when(traffic.length,`
  for(let c of s.cars){
    let q=s.drivers[c.n];
    if(c.off>0){c.off--;continue;}
    if(q.move==='cross')c.o=sin(s.clock*0.028*q.fast+c.t)*s.wide*0.46;
    else c.d+=(q.move==='against'?-0.24:0.36)*q.fast;
    let a=spot(c.d,c.o)${crew?';nearest(a.x,a.y);let ':','}far=apart(c.d-s.p.d);
    c.x=a.x;c.y=a.y;
    c.a=q.move==='against'?a.a+PI:q.move==='cross'?a.a+(cos(s.clock*0.028*q.fast+c.t)>0?PI/2:-PI/2):a.a;
    if(abs(far)<2.4&&hypot(c.x-s.p.x,c.y-s.p.y)<2.2&&s.p.air<=0&&s.p.fall<=0&&s.p.safe<=0){
      if(s.p.boost>0||s.p.ward>0){c.off=120;gain(10,c.x,c.y);spark(0,c.x,c.y,2.4,s.look.accent,20);sound('hit');}
      else if(crash())c.off=80;
    }
  }`)}
}
// Boosts, oil, ramps, obstacles, prizes and boxes.
function things(){
${crew?`  for(let b of s.things)if(b.on>0)b.on--;else for(let p of s.team){
    if(b.on>0||p.out||p.end||p.fall>0||abs(apart(b.d-p.d))>4)continue;
    seat(p.id);
`:`  let p=s.p;
  for(let b of s.things){
    if(b.on>0){b.on--;continue;}
    if(p.fall>0||abs(apart(b.d-p.d))>4)continue;
`}    let near=hypot(b.x-p.x,b.y-p.y);
    if(b.k==='prize'){if(near<2.5+(p.air>0?0.6:0)){b.on=s.back;took(b);}continue;}
    if(p.air>0)continue;
    if(b.k==='boost'){if(near<2.1&&p.boost<20){turbo(30);b.on=20;}}
    else if(b.k==='slick'){if(near<1.9&&p.slick<=0&&p.ward<=0){p.slick=26;b.on=30;sound('swing');}}
    else if(b.k==='ramp'){if(near<2.2&&p.v>0.25){hop(floor(16+p.v*16));b.on=30;}}
    else if(b.k==='box'){if(near<2.4){b.on=260;fill();}}
    else if(near<1.9&&p.safe<=0){
      b.on=420;spark(0,b.x,b.y,2.2,s.look.pale,18);
      if(p.boost>0||p.ward>0){gain(5,b.x,b.y);sound('glass');}else crash();
    }
  }
}
function fill(){${fuel==='box'?`
  if(s.fuel<1){s.fuel=1;s.hold9=dice(s.powers.length);note(s.powers[s.hold9]);sound('power');}`:`
  s.fuel=1;`}
}
function took(b){
  s.got++;s.did.prize++;gain(10,b.x,b.y);sound('coin');spark(0,b.x,b.y,1.8,s.look.accent,16);${when(fuel==='prize',`
  s.fuel=min(1,s.fuel+0.34*s.quick);`)}
}${when(goal==='deliver',`
// The next address, a good part of the track away.
function nextStop(){
  let d=s.p.d+s.long*(0.2+luck()*0.5),o=(luck()<0.5?-1:1)*s.wide*0.28,a=spot(d,o);
  s.stop={d:((d%s.long)+s.long)%s.long,o:o,x:a.x,y:a.y};
}`)}`
}

export function flowModule(spec:RaceSpec,crew=0){
  if(crew)return crewFlow(spec)
  const {goal,look}=spec,run=goal==='race'||goal==='trial'||goal==='survive'
  return `// The start, the laps and the end.
function opening(){
  s.hand=0;
  if(s.clock>8&&(i.pressA||i.tap||i.pressUp||i.pressLeft||i.pressRight)){s.phase=1;s.go=75;s.clock=1;sound('click');music('${look.music}',0.4);}
}
function racing(){
  let p=s.p;
  if(s.go>0){s.go--;if(s.go%25===0)sound(s.go?'click':'power');if(s.go<=0){note(s.w.go,s.look.good);s.hand=90;}return;}
  s.ticks++;
  if(i.pressB||i.tap&&i.y<150&&i.x<330)s.push=1;
  steer();powers();
  ${run?`let n=laps();
  if(n>s.lap){
    s.lap=n;s.did.lap++;gain(50,p.x,p.y);
    if(s.lap>=s.laps){${spec.cup?'over();':goal==='race'?'s.at9=rank();s.points+=(s.racers.length+1-s.at9)*100;finish(s.at9<=s.least?1:0);':goal==='trial'?'s.points+=floor(s.left/3);finish(1);':'s.points+=s.hp*50;finish(1);'}return;}
    note(s.lap===s.laps-1?s.w.last:s.w.lap+' '+(s.lap+1)+' / '+s.laps);sound('power');music('${look.music}',min(1,0.4+s.lap/s.laps*0.6));
  }`:goal==='collect'?`if(s.got>=s.count){s.points+=floor(s.left/3);finish(1);return;}`:`let q=s.stop;
  if(hypot(q.x-p.x,q.y-p.y)<3.2&&p.fall<=0){
    s.got++;s.did.prize++;s.left+=s.extra;gain(40,q.x,q.y);spark(1,q.x,q.y,5,s.look.good,20);sound('coin');
    note(s.got+' / '+s.count,s.look.good);
    if(s.got>=s.count){s.points+=floor(s.left/3);finish(1);return;}
    nextStop();
  }`}${when(timed(spec),`
  if(--s.left<=0){s.left=0;finish(0);return;}
  if(s.left<300&&s.left%30===0)sound('alarm');`)}
}`
}

/** The laps and the end for several players. Whoever finishes looks on, and the round ends when all have. */
function crewFlow(spec:RaceSpec){
  const {goal,look,cup}=spec,run=goal==='race'||goal==='trial'||goal==='survive',missiles=has(spec,'shot')||has(spec,'mine')||spec.rivals.some(item=>item.style==='tricky')
  return `// The start, the laps and the end.
function opening(){
  for(let q of s.team)q.gone=0;
  if(s.clock>8&&(i.pressA||i.tap||i.pressUp||i.pressLeft||i.pressRight)){s.phase=1;s.go=75;s.clock=1;s.grace=0;sound('click');music('${look.music}',0.4);}
}
function racing(){
  if(s.go>0){
    s.go--;
    if(s.go%25===0)sound(s.go?'click':'power');
    if(s.go<=0){note(s.w.go,s.look.good);${everyone('s.hand=90;')}}
    return;
  }
  s.ticks++;
  ${everyone(`let p=s.p;
  if(s.shake>0)s.shake--;
  if(p.end||resting())continue;
  if(i.pressB||i.tap&&i.y<150&&i.x<330)s.push=1;
  steer();powers();
  ${run?`let n=laps();
  if(n>s.lap){
    s.lap=n;s.did.lap++;gain(50,p.x,p.y);
    if(s.lap>=s.laps){arrive();continue;}
    if(n>s.ahead){s.ahead=n;note(s.lap===s.laps-1?s.w.last:s.w.lap+' '+(s.lap+1)+' / '+s.laps);sound('power');music('${look.music}',min(1,0.4+s.lap/s.laps*0.6));}
  }`:goal==='deliver'?`let q=s.stop;
  if(hypot(q.x-p.x,q.y-p.y)<3.2&&p.fall<=0){
    s.got++;s.did.prize++;s.left+=s.extra;gain(40,q.x,q.y);spark(1,q.x,q.y,5,s.look.good,20);sound('coin');
    note(s.got+' / '+s.count,s.look.good);
    if(s.got<s.count)nextStop();
  }`:''}`)}
  if(s.phase!==1)return;
  bumps();${when(missiles,'\n  flying9();')}
  if(s.phase!==1)return;
  ${run?`let driving=0;
  for(let q of s.team)if(!q.end&&q.gone<90)driving++;
  if(!driving||s.grace>0&&--s.grace<=0){close9();return;}`:'if(s.got>=s.count){s.points+=floor(s.left/3);finish(1);return;}'}${when(timed(spec),`
  if(--s.left<=0){s.left=0;${run?'close9();':'finish(0);'}return;}
  if(s.left<300&&s.left%30===0)sound('alarm');`)}
}
// Friends push each other aside. Nobody gets hurt.
function bumps(){
  for(let k=1;k<s.team.length;k++)for(let j=0;j<k;j++){
    let a=s.team[j],b=s.team[k],x=b.x-a.x,y=b.y-a.y,d=hypot(x,y);
    if(d>2.2||d<0.01||a.out||b.out||a.end||b.end||a.air>0||b.air>0||a.fall>0||b.fall>0)continue;
    let push=(2.2-d)*0.5/d;
    a.x-=x*push;a.y-=y*push;b.x+=x*push;b.y+=y*push;
    let speed=((b.vx-a.vx)*x+(b.vy-a.vy)*y)/d;
    if(speed<0){a.vx+=x/d*speed*0.6;a.vy+=y/d*speed*0.6;b.vx-=x/d*speed*0.6;b.vy-=y/d*speed*0.6;}
    if(speed<-0.12)sound('hit');
  }
}${when(run,`
function arrive(){
  let p=s.p;
  s.done++;p.end=s.done;p.v=0;s.at9=rank();
  emitEvent('first',p.id);
  note('P'+(p.id+1)+' · '+s.w.place+' '+s.at9,s.hues[p.id]);sound('win');spark(1,p.x,p.y,5,s.look.good,24);
  s.grace=s.grace>0?min(s.grace,900):900;
}
function close9(){
  let won=0;
  ${everyone(`s.at9=rank();
  if(s.p.end${goal==='race'?'&&s.at9<=s.least':''}){won=1;s.points+=${goal==='race'?'(s.racers.length+s.team.length+1-s.at9)*100':goal==='trial'?'floor(s.left/3)':'s.hp*50'};}`)}
  ${cup?'over();':'finish(won);'}
}`)}`
}
