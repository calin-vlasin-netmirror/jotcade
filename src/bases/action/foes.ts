import type {Act,ActionSpec} from './types'
import {bossMoves,weapons} from './types'
import {everyone} from '../crew'
import type {Plan} from './engine'

const when=(test:unknown,text:string)=>test?text:''
/** Health, speed, radius, mass and points before the creator's own numbers. */
export const actStats:Record<Act|'mini',{hp:number;v:number;r:number;mass:number;points:number;fly?:boolean}>={
  chaser:{hp:20,v:2.5,r:19,mass:1,points:10},weaver:{hp:16,v:3.1,r:17,mass:.9,points:15,fly:true},
  shooter:{hp:24,v:2,r:19,mass:1,points:20,fly:true},charger:{hp:34,v:2.2,r:22,mass:1.6,points:25},
  splitter:{hp:38,v:1.9,r:25,mass:1.5,points:20},brute:{hp:95,v:1.35,r:32,mass:4,points:45},
  bomber:{hp:18,v:2.9,r:18,mass:1,points:20},orbiter:{hp:22,v:3.4,r:17,mass:.9,points:20,fly:true},
  ghost:{hp:24,v:2.3,r:20,mass:1,points:25,fly:true},nest:{hp:85,v:0,r:30,mass:9,points:50},
  mini:{hp:8,v:3,r:12,mass:.6,points:5},
}
export const flies=(spec:ActionSpec,act:Act|'mini')=>spec.camera!=='side2d'||!!actStats[act].fly
// `dx,dy` point at the target, `n` is the distance and `v` the speed.
function minds(spec:ActionSpec):Record<Act,string>{
  const walk=spec.camera==='side2d',rain=spec.camera.startsWith('scroll')
  const chase=walk?'f.vx+=(dx*v-f.vx)*0.12;':'f.vx+=(dx*v-f.vx)*0.12;f.vy+=(dy*v-f.vy)*0.12;'
  return {
    chaser:chase,brute:chase,splitter:chase,
    weaver:`let w=sin(f.t*0.13+f.id)*1.15;f.vx=(dx-dy*w)*v;f.vy=(dy+dx*w)*v;`,
    shooter:`let k=${rain?'f.y<70+f.id%3*48?1:0':'n>270?1:n<170?-1:0'};
      f.vx+=(${rain?'sin(f.t*0.035+f.id)*v':'(dx*k-dy*(f.id%2?0.6:-0.6))*v'}-f.vx)*0.1;f.vy+=(${rain?'k*v':walk?'(130+f.id%3*46-f.y)*0.05':'(dy*k+dx*(f.id%2?0.6:-0.6))*v'}-f.vy)*0.1;
      f.wind=f.t%96>80?1:0;
      if(f.t%96===95&&n<620){dart(f.x,f.y,atan2(g.y-f.y,g.x-f.x),4.6,7);sound('shot');}`,
    charger:`if(f.m===0){${chase}if(n<250&&f.t>40){f.m=1;f.t=0;}}
      else if(f.m===1){f.vx*=0.7;f.vy*=0.7;f.wind=1;f.ang=atan2(g.y-f.y,g.x-f.x);if(f.t>22){f.m=2;f.t=0;f.wind=0;sound('step');}}
      else if(f.m===2){f.vx=cos(f.ang)*v*4.4;${walk?'':'f.vy=sin(f.ang)*v*4.4;'}if(f.t>17){f.m=3;f.t=0;}}
      else{f.vx*=0.85;f.vy*=0.85;if(f.t>26)f.m=0;}`,
    bomber:`if(f.m===0){${chase}if(n<74){f.m=1;f.t=0;sound('alarm');}}
      else{
        f.vx*=0.6;f.vy*=0.6;f.wind=1;
        if(f.t>25){
          spark(0,f.x,f.y,92,s.look.danger,18);s.shake=max(s.shake,5);
          if(hypot(p.x-f.x,p.y-f.y)<92)hurt(1);
          for(let o of s.foes)if(o!==f&&abs(o.x-f.x)<92&&abs(o.y-f.y)<92)hit(o,30,8);
          f.hp=0;f.gone=1;
        }
      }`,
    orbiter:`let far=165+40*sin(f.t*0.03+f.id),k=clamp((n-far)/60,-1,1),d=f.id%2?1:-1;
      f.vx+=((dx*k-dy*d)*v-f.vx)*0.14;f.vy+=((dy*k+dx*d)*v-f.vy)*0.14;
      if(f.t%130===110&&n<400){for(let j=-1;j<2;j++)dart(f.x,f.y,atan2(g.y-f.y,g.x-f.x)+j*0.3,3.8,6);}`,
    ghost:`f.veil=f.t%130>85?1:0;f.vx+=(dx*v*(f.veil?1.5:1)-f.vx)*0.08;f.vy+=(dy*v*(f.veil?1.5:1)-f.vy)*0.08;`,
    nest:`${walk?'f.vx=0;':rain?'f.vx=sin(f.t*0.03)*0.8;f.vy=f.y<110?1:0;':'f.vx=0;f.vy=0;'}
      if(f.t%140===139&&s.foes.length<16){spawn(-1,f.x+(luck()-0.5)*40,f.y+20,10);sound('glass');}`,
  }
}
export function foesModule({spec,acts,crew}:Plan){
  const walk=spec.camera==='side2d',rain=spec.camera.startsWith('scroll')
  const code=minds(spec),groups=new Map<string,Act[]>()
  for(const act of acts)groups.set(code[act],[...groups.get(code[act])??[],act])
  const branches=[...groups].map(([body,names],k)=>`    ${k?'else ':''}if(${names.map(n=>`f.k==='${n}'`).join('||')}${names.includes('chaser')?"||f.k==='mini'":''}){
      ${body}
    }`)
  if(!acts.includes('chaser'))branches.push(`    ${acts.length?'else ':''}if(f.k==='mini'){\n      ${code.chaser}\n    }`)
  return `// Enemies. s.kinds describes each type, k -1 is a small helper.
function spawn(k,x,y,born){
  if(s.foes.length>33)return null;
  let q=k<0?s.mini:s.kinds[k],hp=q.hp*s.tough;
  let f={k:q.k,at:k,x:clamp(x,-60,s.fw+60),y:y,vx:0,vy:0,kx:0,ky:0,r:q.r,hp:hp,max:hp,v:q.v,mass:q.mass,points:q.points,
    id:s.born,t:floor(luck()*30),m:0,ang:0,face:1,flash:0,slow:0,wind:0,veil:0,born:born||16,fly:q.fly,mate:0};
  s.born++;s.foes.push(f);
  return f;
}
function think(){
  let p=s.p,flow=s.slow>0?0.35:1,late=s.wait>540;
  for(let col of s.cols)while(col.length)col.pop();
  for(let f of s.foes){
    if(f.hp<=0)continue;
    if(f.flash>0)f.flash--;
    if(f.born>0){f.born--;continue;}${when(crew,'\n    p=nearest(f.x,f.y);')}
    if(f.boss){chief(f);drop(f);continue;}
    f.t++;
    let g=${spec.goal==='defend'?'(s.lure||(f.id%3&&s.home.hp>0||p.down>0?s.home:p))':'(s.lure||p)'};
    if(f.mate>0){f.mate--;g=near(f.x,f.y,600,f)||p;}
    let dx=g.x-f.x,dy=${rain?'max(60,g.y-f.y)':'g.y-f.y'},n=max(1,hypot(dx,dy));
    let v=f.v*flow*(f.slow>0?0.4:1);
    if(f.slow>0)f.slow--;
    dx/=n;dy/=n;f.wind=0;
    if(late){
      // The last ones of a round stop hiding.
      if(f.k==='nest')f.hp-=0.5;
      f.veil=0;f.vx+=(dx*max(2.6,v*1.4)-f.vx)*0.1;${walk?'if(f.fly)':''}f.vy+=(dy*max(2.6,v*1.4)-f.vy)*0.1;
      if(f.hp<=0){s.fallen.push(f);continue;}
    }else
${branches.join('\n')}${when(walk,`
    if(!f.fly){
      f.vy=min(12,f.vy+0.6);
      if(f.ground&&f.t%50===0&&g.y<f.y-50&&n<320)f.vy=-11.5;
    }`)}
    f.x+=f.vx+f.kx;${walk?'if(f.fly)f.y+=f.vy+f.ky;else settle(f);':'f.y+=f.vy+f.ky;'}
    f.kx*=0.78;f.ky*=0.78;
    if(abs(f.vx)>0.3)f.face=f.vx>0?1:-1;
    if(abs(f.vx)+abs(f.vy)>0.4&&f.m!==1)f.head=atan2(f.vy,f.vx);${when(spec.field==='pillars'&&!walk,'\n    if(f.t%2)bump(f);')}${rain?`
    f.x=clamp(f.x,20,s.fw-20);
    if(f.y>s.fh+36){${spec.goal==='defend'?'wound(f.mass>3?3:1);f.hp=0;f.gone=1;s.fallen.push(f);':'f.y=-30;f.x=60+luck()*(s.fw-120);'}}`:walk?`
    f.x=clamp(f.x,-50,s.fw+50);if(f.fly)f.y=clamp(f.y,40,s.fh-60);`:''}
    drop(f);
  }
}
// Sorts an enemy into its column for the shots, and lets it touch the player.
function drop(f){
  let p=s.p,c=clamp(floor(f.x/s.cell),0,s.cols.length-1);
  if(c>0)s.cols[c-1].push(f);
  if(c<s.cols.length-1)s.cols[c+1].push(f);
  // Neighbours keep a little distance instead of standing in one spot.
  let list=s.cols[c];
  if(list.length&&!f.boss){
    let o=list[list.length-1],ox=f.x-o.x,oy=f.y-o.y,near2=(f.r+o.r)*0.8;
    if(ox*ox+oy*oy<near2*near2&&!o.boss){let push=ox>0?1.1:-1.1;f.x+=push;o.x-=push;${walk?'':'if(oy>0)f.y+=1;else f.y-=1;'}}
  }
  list.push(f);
  if(f.veil||f.mate>0)return;
  let dx=f.x-p.x,dy=f.y-p.y,far=f.r+p.r*0.7;
  if(dx*dx+dy*dy<far*far){
    if(p.dash>0||p.shell>0){if(f.flash<=0)hit(f,14*s.power.dmg,14);}
    else if(p.safe<=0&&hurt(1)&&!f.boss){f.kx=(dx>0?9:-9)/f.mass;${walk?'':'f.ky=(dy>0?9:-9)/f.mass;'}}
  }${when(spec.goal==='defend',`
  let h=s.home,hx=f.x-h.x,hy=f.y-h.y,edge=f.r+h.r;
  if(!f.boss&&hx*hx+hy*hy<edge*edge){wound(f.mass>3?3:1);f.hp=0;f.gone=1;s.fallen.push(f);spark(4,f.x,f.y,40,s.look.danger,14);}`)}
}${when(spec.goal==='defend',`
function wound(n){
  let h=s.home;
  if(s.phase!==1||h.hp<=0)return;
  h.hp=max(0,h.hp-n);h.flash=6;s.shake=max(s.shake,4);sound('hit');
  if(h.hp<=0){spark(1,h.x,h.y,220,s.look.danger,24);finish(0);}
}`)}
// Defeated enemies leave together, after every weapon and mind has run.
function fallen(){
${when(spec.goal==='defend','  if(s.home.flash>0)s.home.flash--;\n')}  for(let f of s.fallen){
    if(f.gone)continue;
    f.gone=1;
    s.streak=s.clock-s.lastKill<50?s.streak+1:1;s.lastKill=s.clock;s.defeated++;
    give(f.points+min(10,s.streak)*2);
    spark(0,f.x,f.y,f.r*2.6,f.boss?s.look.accent:s.colors[f.at<0?0:f.at],18);
    if(f.boss){s.shake=20;spark(1,f.x,f.y,260,s.look.accent,26);sound('alarm');}else sound(f.r>26?'alarm':'glass');
    if(s.drops.length<30){
      let relic=${spec.goal==='harvest'?'luck()<0.34':'false'};
      s.drops.push({k:relic?2:luck()<0.045||f.boss?1:0,x:clamp(f.x,40,s.fw-40),y:f.y,r:9,vy:-3,t:0});
    }${when(acts.includes('splitter'),`
    if(f.k==='splitter')for(let j=0;j<3;j++){let o=spawn(-1,f.x+j*22-22,f.y-4,6);if(o)o.kx=j*5-5;}`)}
  }
  s.foes=s.foes.filter(f=>f.hp>0);
}`
}

const moves:Record<typeof bossMoves[number],string>={
  ring:`if(q===30||q===62||hot&&q===94){let n=hot?16:12;for(let j=0;j<n;j++)dart(f.x,f.y,j*6.283/n+q,3.6,8);sound('shot');}`,
  spiral:`if(q>24&&q<112&&q%(hot?4:6)===0){f.a+=0.42;dart(f.x,f.y,f.a,3.7,7);dart(f.x,f.y,f.a+3.142,3.7,7);if(q%12===0)sound('shot');}`,
  charge:`let u=q%68;
    if(u===20)f.a=atan2(p.y-f.y,p.x-f.x);
    f.wind=u>20&&u<40?1:0;
    if(u>=40&&u<58){f.vx=cos(f.a)*(hot?15:12);f.vy=sin(f.a)*(hot?15:12);still=1;}
    if(u===40)sound('step');`,
  summon:`if(q===34||hot&&q===80){for(let j=0;j<4;j++)spawn(-1,f.x+cos(j*1.571)*90,f.y+sin(j*1.571)*60,14);sound('glass');}`,
  sweep:`if(q===1)f.a=atan2(p.y-f.y,p.x-f.x)+1.1;
    f.beam=q>16&&q<128?1:0;still=1;f.vx*=0.8;f.vy*=0.8;
    if(q>40&&q<128){
      f.beam=2;f.a+=hot?0.03:0.022;
      for(let j=0;j<2;j++){
        let a=f.a+j*3.142,ex=cos(a),ey=sin(a),along=(p.x-f.x)*ex+(p.y-f.y)*ey;
        if(along>0&&along<460&&abs((p.x-f.x)*ey-(p.y-f.y)*ex)<p.r*0.7+7)hurt(1);
      }
      if(q%20===0)sound('engine');
    }`,
  rain:`if(q>14&&q<124&&q%(hot?10:14)===0)zone('mark',clamp(p.x+p.vx*12+(luck()-0.5)*150,40,s.fw-40),clamp(p.y+(luck()-0.5)*120,40,s.fh-20),56,30,0);`,
  wall:`if(q===36||q===84||hot&&q===120){
      let gap=floor(luck()*8)+1,flip=luck()<0.5;
      for(let j=0;j<11;j++)if(j!==gap&&j!==gap+1)dart(WALLX,WALLY,WALLA,3.4,9);
      sound('alarm');
    }`,
  fan:`if(q>20&&q<120&&q%(hot?20:28)===0){let a=atan2(p.y-f.y,p.x-f.x),n=hot?7:5;for(let j=0;j<n;j++)dart(f.x,f.y,a+(j-(n-1)/2)*0.2,4.4,7);sound('shot');}`,
}
export function chiefModule({spec,crew}:Plan){
  const {boss}=spec,far=['swing','spread','pulse','blades','mines'].includes(spec.hero.weapon)?150:240,walk=spec.camera==='side2d',rain=spec.camera.startsWith('scroll')
  if(!boss)return 'function chief(f){f.hp=0;}'
  const swept=moves.sweep.replace('if(along>0','if(!p.out&&along>0')
  const deeds:typeof moves=crew?{...moves,sweep:swept.replace(/for\(let j=0;j<2;j\+\+\)\{[\s\S]*?hurt\(1\);\n {6}\}/,all=>everyone('p=s.p;\n  '+all))+'\n    p=nearest(f.x,f.y);'}:moves
  const wall=(code:string)=>rain?code.replace('WALLX','60+j*84').replace('WALLY','-20').replace('WALLA','1.571').replace(',flip=luck()<0.5',''):
    walk?code.replace('WALLX','flip?s.cx-20:s.cx+980').replace('WALLY','s.fh-90-j*38').replace('WALLA','flip?0:3.142'):
    code.replace('WALLX','flip?s.cx-20:s.cx+980').replace('WALLY','s.cy+30+j*48').replace('WALLA','flip?0:3.142')
  return `// The boss repeats its moves in order, and hurries below half health.
function chief(f){
  let p=s.p,hot=f.hp<f.max*0.5?1:0,flow=s.slow>0?0.4:1,still=0;
  f.t+=flow;f.beam=0;f.wind=0;
  let turn=hot?118:142,q=floor(f.t%turn),move=floor(f.t/turn)%${boss.moves.length};
  if(q===f.q)q=-1;else f.q=q;
${boss.moves.map((move,k)=>`  ${k?'else ':''}if(move===${k}){\n    ${wall(deeds[move])}\n  }`).join('\n')}
  if(!still){
    let hx=${rain?'480+sin(f.t*0.02)*300':`p.x+cos(f.t*0.013)*${far}`},hy=${rain?'118+sin(f.t*0.03)*34':walk?'170+sin(f.t*0.03)*46':`p.y+sin(f.t*0.013)*${far-20}`};
    f.vx+=(clamp((hx-f.x)*0.03,-3.4,3.4)-f.vx)*0.1;f.vy+=(clamp((hy-f.y)*0.03,-3.2,3.2)-f.vy)*0.1;
  }
  f.x=clamp(f.x+f.vx*flow,60,s.fw-60);f.y=clamp(f.y+f.vy*flow,${rain?'70':'60'},s.fh-70);
  if(abs(f.vx)>0.4)f.face=f.vx>0?1:-1;
  f.head=atan2(p.y-f.y,p.x-f.x);
}`
}

export function roundsModule({spec,crew}:Plan){
  const {rhythm,goal,camera}=spec,walk=camera==='side2d',rain=camera.startsWith('scroll')
  const pace={steady:[2,34],swarm:[4,50],duel:[1,50],ambush:[7,170],march:[6,100]}[rhythm]
  const place=rain?rhythm==='march'?`{x:130+j%6*140,y:-30-abs(j%6-2.5)*34}`:rhythm==='ambush'?`{x:j%2?70+j*16:890-j*16,y:-30-j*30}`:`{x:70+luck()*820,y:-30-luck()*50}`:
    walk?rhythm==='ambush'?`{x:clamp(p.x+(j%2?-1:1)*(300+j*34),30,s.fw-30),y:k.fly?120+luck()*120:s.fh-110}`:
      `{x:luck()<0.5?max(-30,s.cx-50):min(s.fw+30,s.cx+1010),y:k.fly?110+luck()*150:s.fh-110}`:
    rhythm==='ambush'?`{x:clamp(p.x+cos(j*0.9+s.wave)*290,30,s.fw-30),y:clamp(p.y+sin(j*0.9+s.wave)*250,30,s.fh-30)}`:
    rhythm==='march'?`(s.wave+s.sent)%2?{x:s.sent%4<2?-20-j*8:s.fw+20+j*8,y:s.fh*(0.15+j*0.14)}:{x:s.fw*(0.12+j*0.15),y:s.sent%4<2?-20:s.fh+20}`:
    `luck()<0.5?{x:luck()<0.5?-24:s.fw+24,y:luck()*s.fh}:{x:luck()*s.fw,y:luck()<0.5?-24:s.fh+24}`
  const born=rhythm==='ambush'?30:rain||walk?4:12
  const endless=goal==='survive'||goal==='harvest'
  return `// Rounds: s.phase 0 title, 1 play, 2 upgrade choice, 3 ending.
function opening(){
  s.clock=0;
  if(!(i.pressA||i.pressB||i.pressLeft||i.pressRight||i.pressUp||i.pressDown||i.tap))return;
  s.seed=1+tick*48271%2147483646;luck();luck();
  s.phase=1;s.rest=36;sound('power');music(${JSON.stringify(spec.look.music)},0.4);
  note(${JSON.stringify(spec.twist.name)},s.look.accent);
}
function openWave(){
  s.wave++;stage(min(250,s.wave));
  s.tough=s.tuneFoeHealth/100*(1+0.17*(s.wave-1))${when(crew,'*'+(.85+.15*crew).toFixed(2))};
  s.queue=round((${spec.rhythm==='duel'?'2.4+0.8*s.wave':spec.rhythm==='swarm'?'12+4*s.wave':'6+2.3*s.wave'})*s.tuneFoeCount/100${when(crew,'*'+(goal==='defend'?.8+.2*crew:.65+.35*crew).toFixed(2))});s.gap=8;
  let last=${goal==='clear'||goal==='defend'?'s.wave===s.waves':'s.wave%4===0'};
  s.bossDue=last&&s.chief?1:0;
  if(s.bossDue)s.queue=round(s.queue*0.35);
  note(s.bossDue?s.w.boss+': '+s.chief.name:s.w.wave+' '+s.wave,s.bossDue?s.look.danger:s.look.accent);
  if(s.bossDue)music('battle',0.8);
  sound(s.bossDue?'alarm':'power');
}
function rounds(){${goal==='survive'?`
  s.left--;
  if(s.left===300||s.left===90)sound('step');
  if(s.left<=0){finish(1);return;}`:goal==='harvest'?`
  if(s.relics>=s.want){finish(1);return;}`:''}
  if(s.rest>0){s.rest--;if(s.rest===0)openWave();return;}
  let p=${crew?'s.team[s.sent%s.team.length];\n  p=nearest(p.x,p.y)':'s.p'};
  s.wait=s.queue>0||s.bossDue?0:s.wait+1;
  if(s.queue>0){
    s.gap--;
    if(s.gap<=0||!s.foes.length&&s.gap>12){
      s.gap=${Math.round(pace[1]*(goal==='defend'?1.35:1))}-min(12,s.wave);s.sent++;
      let types=min(s.kinds.length,max(2,1+floor(s.wave*s.kinds.length*0.9/s.waves)));
      for(let j=0;j<${pace[0]}&&s.queue>0;j++){
        s.queue--;
        let at=j%3===0?types-1:floor(luck()*types),k=s.kinds[at];
        if(k.k==='nest'&&s.foes.filter(f=>f.k==='nest').length>1){at=0;k=s.kinds[0];}
        let spot=${place};
        spawn(at,spot.x,spot.y,${born});
      }
    }
  }else if(s.bossDue){
    s.bossDue=0;
    let c=s.chief,hp=c.hp*s.tuneBossHealth/100${when(crew,'*'+(.4+.6*crew).toFixed(1))};
    s.foes.push({k:'boss',at:-2,boss:1,x:${rain?'480,y:-60':walk?'clamp(p.x+360,80,s.fw-80),y:150':'clamp(p.x+(p.x<s.fw/2?380:-380),80,s.fw-80),y:clamp(p.y-120,80,s.fh-80)'},vx:0,vy:0,kx:0,ky:0,r:${rain?48:54},hp:hp,max:hp,
      v:2,mass:99,points:300,id:s.born,t:0,m:0,a:0,q:-1,ang:0,head:1.57,face:-1,flash:0,slow:0,wind:0,beam:0,veil:0,born:30,fly:true,mate:0});
    s.born++;s.shake=14;
  }else if(!s.foes.length${endless?'||s.gap--<-420':''}){
    ${endless?'s.rest=24;':`if(s.wave>=s.waves){finish(1);return;}
    s.rest=30;${crew?everyone('if(s.p.out)s.p.out=1;mend(1);'):'mend(1);'}${goal==='defend'?'s.home.hp=min(s.home.max,s.home.hp+2);':''}deal();`}
  }${when(endless,`
  if(s.xp>=s.need){s.xp-=s.need;s.need=round(s.need*1.35+3);s.level++;deal();}`)}
}
function ending(){
  s.hold--;
  if(s.hold>0)return;
  if(s.won)win();else lose();
}
// The cards between rounds. A level below four can be offered again.
function deal(){${when(crew,`
  let open=0;
  for(let k9=0;k9<s.team.length;k9++){seat(k9);offer9();open+=s.offer.length;}
  if(open){s.phase=2;s.hold=10;s.late=600;sound('coin');}
}
function offer9(){`)}
  let bag=[];
  for(let k=0;k<s.deck.length;k++)if(s.deck[k].lv<s.deck[k].top)bag.push(k);
  s.offer=[];
  while(bag.length&&s.offer.length<3)s.offer.push(bag.splice(floor(luck()*bag.length),1)[0]);
  if(!s.offer.length)return;
  ${crew?'':'s.phase=2;'}s.pick=min(1,s.offer.length-1);${crew?'':"s.hold=10;sound('coin');"}
}
function choosing(){
  if(s.hold>0){s.hold--;return;}${when(crew,`
  // Every player takes an own card. The game goes on when all have one.
  s.late--;
  let open=0;
  for(let k9=0;k9<s.team.length;k9++){seat(k9);if(s.offer.length)open+=choose9();}
  if(!open)s.phase=1;
}
function choose9(){
  s.p.gone=i.here?0:s.p.gone+1;`)}
  let n=s.offer.length;
  if(i.pressLeft)s.pick=(s.pick+n-1)%n;
  if(i.pressRight)s.pick=(s.pick+1)%n;
  if(i.pressLeft||i.pressRight)sound('step');
  let took=i.pressA||i.pressB${when(crew,'||s.late<=0||s.p.gone>=60')};
  if(i.tap&&i.y>150&&i.y<430){
    let k=floor((i.x-480+n*130)/260);
    if(k>=0&&k<n){s.pick=k;took=true;}
  }
  if(!took)return${when(crew,' 1')};
  let c=s.deck[s.offer[s.pick]];
  c.lv++;grant(c.id);${crew?'s.offer=[];':'s.phase=1;'}s.p.safe=max(s.p.safe,30);
  note(c.name,s.look.good);sound('power');spark(1,s.p.x,s.p.y,120,s.look.good,18);${when(crew,'\n  return 0;')}
}
function grant(id){
  let w=s.power,p=s.p;
  if(id==='dmg')w.dmg*=1.24;
  else if(id==='rate')w.rate*=1.2;
  else if(id==='speed')w.speed*=1.12;
  else if(id==='hp'){p.max++;p.hp=min(p.max,p.hp+2);}
  else if(id==='heal')p.hp=p.max;
  else if(id==='more')w.more++;
  else if(id==='pierce')w.pierce++;
  else if(id==='size')w.size*=1.25;
  else if(id==='crit')w.crit+=0.12;
  else if(id==='pull')w.pull+=70;
  else if(id==='ward')p.ward+=2;
  else if(id==='regen')w.regen++;
  else if(id==='skill')w.skill*=0.75;
  else if(id==='twist')s.tw.lv++;
  else{
    let arm=null;
    for(let a of s.arms)if(a.k===id)arm=a;
    if(arm)arm.lv++;
    else s.arms.push({k:id,lv:1,t:5,d:s.stats[id].d,n:s.stats[id].n});
  }
}`
}
export const isWeapon=(id:string)=>(weapons as readonly string[]).includes(id)
