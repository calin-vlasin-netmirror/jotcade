import {flatFigure} from '../action/views'
import {quote} from '../common'
import {matesSource} from '../crew'
import {bodySource,cardSource} from '../kit'
import {armed,fights} from './engine'
import {floors,type StorySpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
export const zoom=48
/** Patterns inside a field, by floor. c and r count cells, x and y are their corners, h is a steady chance. */
const cells=(w:number,h:number,body:string)=>`for(let c=max(0,floor((s.cx-11)*${zoom}/${w}));c*${w}<min(q.w*${zoom}-20,(s.cx+11)*${zoom});c++)for(let r=max(0,floor((s.cy-7)*${zoom}/${h}));r*${h}<min(q.h*${zoom}-20,(s.cy+7)*${zoom});r++){let x=x0+c*${w},y=y0+r*${h},h=(c*73+r*151+c*r*7)%17;${body}}`
const patterns:Record<typeof floors[number],string>={
  grass:cells(124,104,"if(h<12){let u=x+16+h*6,v=y+30+h*4;line(u,v,u-5,v-12,q.p,4);line(u+6,v,u+9,v-15,q.p,4);}"),
  sand:cells(108,86,"circle(x+24+h*4,y+22+h*3,h<5?4:2.5,q.p);if(h>12)line(x+20,y+60,x+66,y+54,q.p,3);"),
  snow:cells(130,96,"circle(x+30+h*4,y+30+h*3,3+h%4*2,q.p);circle(x+52+h*3,y+38+h*2,3,q.p);"),
  stone:cells(150,120,"if(h<11){let u=x+20+h*5,v=y+24+h*4;line(u,v,u+30,v+18,q.p,4);line(u+30,v+18,u+24,v+44,q.p,4);}"),
  wood:cells(240,60,`line(x,y,min(x+240,x0+q.w*${zoom}),y,q.p,3);line(x+r%2*120+60,y,x+r%2*120+60,min(y+60,y0+q.h*${zoom}),q.p,3);`),
  metal:cells(120,100,`rect(x+5,y+5,min(110,q.w*${zoom}-c*120-10),min(90,q.h*${zoom}-r*100-10),q.p,5);rect(x+9,y+9,min(102,q.w*${zoom}-c*120-18),min(82,q.h*${zoom}-r*100-18),q.g,4);`),
  carpet:cells(80,80,`if((c+r)%2===0)rect(x,y,min(80,q.w*${zoom}-c*80),min(80,q.h*${zoom}-r*80),q.p);`),
  soil:cells(130,70,"line(x+10+h*3,y+30,x+44+h*3,y+33,q.p,5);if(h<5)circle(x+80,y+50,4,q.p);"),
}
const materials:Record<typeof floors[number],string>={grass:'moss',sand:'sand',snow:'ice',stone:'stone',wood:'wood',metal:'metal',carpet:'sand',soil:'sand'}
const solidPatterns:Record<typeof floors[number],string>={
  grass:'for(let k=0;k<34;k++){let x=(k*37%100)/100*q.w,z=(k*61%100)/100*q.h;if(abs(x-s.cx)<15){cone(x,0.16,z,0.08,0.36,q.p);cone(x+0.15,0.11,z+0.06,0.07,0.26,q.p);}}',
  sand:`for(let k=0;k<20;k++){let x=(k*37%100)/100*q.w,z=(k*61%100)/100*q.h;if(abs(x-s.cx)<15)surface('sand',x,0.012,z,1+k%3*0.4,0.05,0.7,q.p,k);}`,
  snow:'for(let k=0;k<20;k++){let x=(k*37%100)/100*q.w,z=(k*61%100)/100*q.h;if(abs(x-s.cx)<15)sphere(x,-0.12,z,0.35+k%3*0.1,q.p);}',
  stone:'for(let k=0;k<26;k++){let x=(k*37%100)/100*q.w,z=(k*61%100)/100*q.h;if(abs(x-s.cx)<15)box(x,0.01,z,1.3+k%3*0.4,0.04,1,q.p,0.1*(k%4));}',
  wood:'for(let k=1;k<q.h;k++)box(q.w/2,0.01,k,q.w,0.03,0.05,q.p);',
  metal:'for(let k=2;k<q.w;k+=2)if(abs(k-s.cx)<16)box(k,0.01,q.h/2,0.06,0.03,q.h,q.p);for(let k=2;k<q.h;k+=2)box(q.w/2,0.01,k,q.w,0.03,0.06,q.p);',
  carpet:'for(let c=0;c<q.w/2;c++)if(abs(c*2-s.cx)<16)for(let r=0;r<q.h/2;r++)if((c+r)%2===0)box(min(c*2+1,q.w-1),0.01,min(r*2+1,q.h-1),1.96,0.03,1.96,q.p);',
  soil:'for(let k=0;k<26;k++){let x=(k*37%100)/100*q.w,z=(k*61%100)/100*q.h;if(abs(x-s.cx)<15)box(x,0.01,z,1.2,0.04,0.2,q.p,0.1*(k%5));}',
}
/** One branch for every floor that the story uses. */
const byFloor=(spec:StorySpec,table:Record<typeof floors[number],string>)=>{
  const used=[...new Set(spec.places.map(place=>place.floor))]
  return used.map((floor,k)=>`${k?'  else ':'  '}${used.length>1?`if(q.f===${floors.indexOf(floor)})`:''}{${table[floor]}}`).join('\n')
}

function placesModule(spec:StorySpec){
  const flat=spec.view==='2d'
  return `// From places in the world to places on the screen. y points down.
${flat?`function seenX(x,y){return 480+(x-s.cx)*${zoom}+(s.shake>0?sin(s.clock*2.3)*s.shake*0.5:0);}
function seenY(x,y){return 280+(y-s.cy)*${zoom};}
function seenA(a){return a;}
`:`${flatFigure.replace('function figure(','function picture(').replace('// Bodies in s.forms','// The same bodies, flat, for faces and things in the readouts')}`}${bodySource({flat,plane:'floor',zoom,finish:spec.look.finish,room:flat?14:12}).replace('cylinder(x,0.09,y,r*0.95,0.02,s.look.deep);','cylinder(x,0.09,y,min(0.75,r*0.72),0.02,s.at.o);')}
function seen(x,y,more){return abs(x-s.cx)<${flat?'10.8':'14'}+more&&y-s.cy<${flat?'6.3':'6.4'}+more&&s.cy-y<${flat?'6.6':'12'}+more;}
// A body with its feet at x, y.
function put(n,x,y,r,a,b,face,head,flash,room,lift){stand(s.forms[n],x,${flat?'y-r*0.72':'y'},r,a,b,face,head,flash,room,lift);}
// A face or a thing in the readouts.
function icon(n,x,y,r,a,b,room){
  let f=${flat?'s.forms':'s.icons'}[n];
  if(f.k)sprite(f.k,x,y,r*2.3,a);
  else ${flat?'figure':'picture'}(f.rows,x,y,r,a,b,1,-1.571,f.turn,0,0,room||12);
}`
}

function groundModule(spec:StorySpec){
  const flat=spec.view==='2d',edges=new Set(spec.places.map(place=>place.edge))
  if(flat)return `// The ground of a place, the ways, the gates and what lies outside.
function ground(){
  let l=s.look,q=s.at,x0=seenX(0,0),y0=seenY(0,0),w=q.w*${zoom},h=q.h*${zoom};
  clear(q.b);${when(edges.has('water'),`
  if(q.e===3)for(let k=0;k<26;k++){let x=((k*157-s.cx*${zoom})%1060+1060)%1060-50,y=((k*97-s.cy*${zoom})%600+600)%600-30,u=sin(time*1.5+k)*6;line(x+u,y,x+24+u,y-7,q.c,4);line(x+24+u,y-7,x+48+u,y,q.c,4);}`)}${when(edges.has('void'),`
  if(q.e===4)for(let k=0;k<50;k++)circle(((k*197-s.cx*14)%980+980)%980,((k*k*31-s.cy*14)%560+560)%560,1+k%3*0.8,q.c);`)}
  rim(-0.7,1);
  rect(x0-10,y0-(q.e===2?58:10),w+20,h+(q.e===2?68:20),q.d,q.e===2?4:16);${when(edges.has('wall'),`
  if(q.e===2)for(let k=0;k*92<w;k++){let x=x0+k*92;if(x>-90&&x<960)rect(x+10,y0-48,72,34,q.c,4);}`)}
  rect(x0,y0,w,h,q.g,q.e===2?0:8);
${byFloor(spec,patterns)}
  for(let g of q.gates)line(seenX(g[0],0),seenY(0,g[1]),seenX(q.w/2,0),seenY(0,q.h/2),q.l,q.k?44:52);
  if(q.gates.length>1||!q.k)circle(seenX(q.w/2,0),seenY(0,q.h/2),q.k?22:46,q.l);
  for(let g of q.gates){
    let x=seenX(g[0],0),y=seenY(0,g[1]),up=g[5]%2,open=s.done>=g[3],m=g[5]===1||g[5]===2?-1:1;
    if(x<-90||x>1050||y<-90||y>630)continue;
    rect(x-(up?46:g[5]===2?20:8),y-(up?(g[5]===1?(q.e===2?58:20):8):46),up?92:28,up?(g[5]===1&&q.e===2?66:28):92,open?q.l:l.dark,6);
    if(open){let a=m*(8+sin(time*5)*4);if(up)triangle(x-15,y-a+m*8,x+15,y-a+m*8,x,y+a+m*14,l.accent);else triangle(x-a+m*8,y-15,x-a+m*8,y+15,x+a+m*14,y,l.accent);}
    else for(let k=-1;k<2;k++){if(up)line(x+k*28,y-16,x+k*28,y+12,l.danger,7);else line(x-8,y+k*28,x+8,y+k*28,l.danger,7);}
  }
}
// Trees, rocks and the like stand around the place.
function rim(y,rear){
  let q=s.at;
  if(q.rim<0)return;
  let from=floor((s.cx-14)/2.3);
  for(let k=from;k<from+13;k++){
    let x=k*2.3+(k%2)*0.5;
    if(x<-3||x>q.w+3)continue;
    let near=0;
    for(let g of q.gates)if(abs(g[0]-x)<1.7&&abs(g[1]-y)<2)near=1;
    if(!near&&seen(x,y,2))put(q.rim,x,y,1.05+k%3*0.12,k%2?q.c:q.d,q.d,1,0,0,8);
  }
  if(rear)for(let k=0;k<q.h/2.6;k++)for(let v=0;v<2;v++){
    let z=k*2.6+0.8,x=v?q.w+1.1:-1.1,near=0;
    for(let g of q.gates)if(abs(g[0]-x)<2&&abs(g[1]-z)<1.8)near=1;
    if(!near&&seen(x,z,2))put(q.rim,x,z,1.05+k%3*0.12,k%2?q.c:q.d,q.d,1,0,0,8);
  }
}`
  return `// The camera, the ground of a place, the ways, the gates and what lies outside.
function ground(){
  let l=s.look,q=s.at,j=s.shake>0?sin(s.clock*2.3)*s.shake*0.012:0;
  backdrop('${spec.look.backdrop}');
  camera(s.cx+j,11.3,s.cy+9.7,s.cx+j,0.3,s.cy-1,37);
  if(q.e===3)surface('water',q.w/2,-0.75,q.h/2,q.w+90,0.6,q.h+70,q.b);
  else if(q.e!==4)box(q.w/2,-0.72,q.h/2,q.w+90,0.6,q.h+70,q.b);
  surface(q.m,q.w/2,-0.25,q.h/2,q.w,0.5,q.h,q.g);
${byFloor(spec,solidPatterns)}
  for(let g of q.gates){let dx=q.w/2-g[0],dy=q.h/2-g[1],d=hypot(dx,dy);surface(q.m,g[0]+dx/2,0.02,g[1]+dy/2,d,0.05,q.k?1.2:1.5,q.l,-atan2(dy,dx));}
  if(q.gates.length>1||!q.k)for(let k=0;k<5;k++)surface(q.m,q.w/2,0.021+k*0.001,q.h/2,q.k?1.3:2.4,0.05,q.k?1.3:2.4,q.l,k*0.314);
  for(let b of q.walls)if(abs(b[0]-s.cx)<b[2]/2+17)box(b[0],b[4]/2-0.05,b[1],b[2],b[4],b[3],q.d);
  for(let g of q.gates){
    let up=g[5]%2,open=s.done>=g[3],m=open?l.accent:l.danger;
    for(let k=-1;k<2;k+=2)cylinder(g[0]+(up?k*1.3:0),0.9,g[1]+(up?0:k*1.3),0.16,1.9,q.d);
    if(open)cylinder(g[0],0.06+sin(time*4)*0.03,g[1],0.85,0.05,m);
    else for(let k=0;k<2;k++)box(g[0],0.45+k*0.6,g[1],up?2.5:0.14,0.16,up?0.14:2.5,m);
  }
  rim(-0.9,1);
}
// Trees, rocks and the like stand around the place. Only low things stand in front.
function rim(y,rear){
  let q=s.at;
  if(q.rim<0)return;
  for(let row=0;row<2;row++){
    let from=floor((s.cx-17)/2.6);
    for(let k=from;k<from+14;k++){
      let x=k*2.6+(k%2)*0.5+row*1.2,z=y-row*2.1,near=0;
      for(let g of q.gates)if(abs(g[0]-x)<1.9&&abs(g[1]-z)<4)near=1;
      if(!near&&seen(x,z,2))put(q.rim,x,z,1.25+k%3*0.2,${"'#ffffff'"},q.d,1,k*1.7,0,8);
    }
  }
  if(rear)for(let k=0;k<q.h/2.9;k++)for(let v=0;v<2;v++){
    let z=k*2.9+1,x=v?q.w+1.2:-1.2,near=0;
    for(let g of q.gates)if(abs(g[0]-x)<2&&abs(g[1]-z)<2)near=1;
    if(!near&&seen(x,z,2))put(q.rim,x,z,1.2+k%3*0.2,${"'#ffffff'"},q.d,1,k*1.7,0,8);
  }
}`
}

function sceneModule(spec:StorySpec,crew:number){
  const flat=spec.view==='2d',fight=fights(spec),{weapon}=spec.hero
  return `// Everything in the place, back to front.
function scene(){
  let l=s.look,p=s.p,q=s.at,live=[],n=0,g=s.goal;
  for(let t of q.things)if(t[3]===0&&seen(t[1],t[2],0)){
    let v=s.items[t[0]];
    ring(t[1],t[2],0.5+0.08*sin(time*4+t[1]),l.accent${flat?"+'99'":''});
    put(v.form,t[1],t[2]+0.1,0.4,v.a,v.b,1,0,0,8,0.08+0.06*sin(time*3+t[2]));
  }
  for(let t of s.loose){let v=s.items[t.i];put(v.form,t.x,t.y,0.36,v.a,v.b,1,0,0,8,0.15);}
  if(s.phase===1&&g.on&&g.place===s.here&&g.make<0)ring(g.x,g.y,0.95+0.12*sin(time*5),l.good);
  for(let t of q.folk)if(seen(t[1],t[2],1))live.push({y:t[2],t:0,q:t});
  for(let t of q.wells)if(t[4]>0&&seen(t[1],t[2],1))live.push({y:t[2],t:1,q:t});${when(fight,`
  for(let f of s.foes)if(seen(f.x,f.y,1))live.push({y:f.y,t:2,q:f});`)}
  ${crew?'for(let v of s.team)if(v.gone<90)live.push({y:v.y,t:3,q:v});':'live.push({y:p.y,t:3,q:p});'}${when(spec.pal,`
  live.push({y:s.pal.y,t:4,q:s.pal});`)}
  for(let a=1;a<live.length;a++){
    let v=live[a],b=a-1;
    for(let k=0;k<24&&b>=0&&live[b].y>v.y;k++){live[b+1]=live[b];b--;}
    live[b+1]=v;
  }
  for(let d of q.props){
    if(!seen(d[1],d[2],1.6))continue;
    if(d[3])for(let k=0;k<24&&n<live.length&&live[n].y<d[2];k++){one(live[n]);n++;}
    put(d[0],d[1],d[2],d[4],d[5],q.d,1,d[6],0,${flat?'9':'8'});
  }
  for(;n<live.length;n++)one(live[n]);${flat?`
  rim(q.h+1.1,0);`:''}
  for(let b of s.shots){${weapon==='magic'?`orb(b.x,b.y,0.2+0.04*sin(time*20),l.accent,0.3);`:`beam(b.x-b.vx*1.6,b.y-b.vy*1.6,b.x,b.y,l.pale,4);`}}
  for(let b of s.darts)orb(b.x,b.y,0.2,l.danger,0.3);
  ownDraw();
  sparks();
  if(s.phase===1)names();
}
function one(v){
  let l=s.look,q=v.q,p=s.p;
  if(v.t===0){let w=s.people[q[0]];put(w.form,q[1],q[2],0.66,w.a,w.b,p.x<q[1]?-1:1,p.x<q[1]?PI:0,0,14,0.03*sin(time*2.4+q[1]));}
  else if(v.t===1){let w=s.items[q[0]];put(w.src,q[1],q[2],0.95,w.sa,w.b,1,q[1],0,10);}
  else if(v.t===2){${when(fight,`
    let w=q.n<0?s.chief:s.kinds[q.n];
    if(q.born>0){ring(q.x,q.y,q.r*(1.6-q.born/40),l.danger);return;}
    if(s.slow>0)disc(q.x,q.y,q.r,${flat?"'#9be4ff66'":"'#9be4ff'"});${when(spec.foes.some(item=>item.kind==='guard'),`
    if(q.n>=0&&w.kind===3&&q.act<=0)for(let k=-1;k<2;k++)beam(q.x,q.y,q.x+cos(q.a+k*0.5)*3.4,q.y+sin(q.a+k*0.5)*3.4,l.danger${flat?"+'44'":''},${flat?'10':'2'});`)}
    put(w.form,q.x,q.y,q.r*1.12,w.a,w.b,q.face,q.a,q.flash>2?1:0,14,q.act===1&&q.n<0?0.1:0);
    if(q.hp<q.max&&q.n>=0){beam(q.x-0.45,q.y-1.15,q.x+0.45,q.y-1.15,l.deep,6);beam(q.x-0.45,q.y-1.15,q.x-0.45+0.9*max(0,q.hp/q.max),q.y-1.15,l.danger,4);}`)}
  }else if(v.t===3){${when(crew,`
    let p=q;
    tag(p.id===s.p.id?'▼':'P'+(p.id+1),p.x,p.y-${flat?'1.6':'0.1'},15,s.hues[p.id]);
    if(p.out){ring(p.x,p.y,1.1+0.08*sin(time*6),s.hues[p.id]);tag(ceil(p.out/30)+'',p.x,p.y${flat?'-0.9':'-0.9'},22,l.danger);put(s.hero.form,p.x,p.y,0.6,l.dark,l.soft,p.face,p.ang,0,8,0);return;}`)}
    if(p.guard>0)ring(p.x,p.y-${flat?'0.3':'0'},0.95+0.06*sin(time*8),l.accent);
    if(p.might>0)ring(p.x,p.y,0.7,l.danger);
    if(p.safe>0&&s.clock%8<3)return;
    let step=hypot(p.vx,p.vy)>0.03?abs(sin(p.walk*0.32))*0.1:0;
    put(s.hero.form,p.x,p.y,0.66,${crew?'p.a9,p.b9':'s.hero.a,s.hero.b'},p.face,p.ang,0,14,step);
    if(p.swing>0){let a=p.ang+(p.swing-4.5)*0.24;beam(p.x+cos(a)*0.55,p.y-${flat?'0.35':'0'}+sin(a)*0.55,p.x+cos(a)*1.5,p.y-${flat?'0.35':'0'}+sin(a)*1.5,l.pale,7);}
  }else put(s.palBody.form,q.x,q.y,0.46,s.palBody.a,s.palBody.b,q.face,q.face>0?0:PI,0,10,abs(sin(time*6))*0.08);
}
// Marks over people, and an arrow that shows where the story goes on.
function names(){
  let l=s.look,p=s.p,q=s.at,g=s.goal,c=current();
  for(let t of q.folk){
    if(!seen(t[1],t[2],-0.5))continue;
    let mark='';
    for(let k=0;k<s.quests.length;k++){
      let v=s.quests[k];
      if(s.q[k]===0&&v.who===t[0]&&(!v.main||k===c))mark='!';
      if(s.q[k]===1&&(v.who===t[0]&&full(k)||v.task===2&&v.to===t[0]||v.task===3&&v.who===t[0])){mark='?';break;}
    }
    tag(s.people[t[0]].n,t[1],t[2]-${flat?'1.55':'0'},15,s.by===t[0]?l.accent:l.ink);
    if(mark)tag(mark,t[1],t[2]-${flat?'2.05+0.08*sin(time*5)':'0.9'},30,mark==='!'?l.accent:l.good);
  }
  if(s.by>=0)tag('Space',p.x,p.y+${flat?'0.75':'0.9'},14,l.accent);
  if(g.on&&g.make<0){
    let dx=g.ax-p.x,dy=g.ay-p.y,d=hypot(dx,dy);
    if(d>2.6){let a=atan2(dy,dx),r=1.45+0.12*sin(time*6),x=p.x+cos(a)*r,y=p.y-${flat?'0.3':'0'}+sin(a)*r;
      beam(x-cos(a-0.6)*0.4,y-sin(a-0.6)*0.4,x,y,l.good,7);beam(x-cos(a+0.6)*0.4,y-sin(a+0.6)*0.4,x,y,l.good,7);}
  }
}`
}

const fit=(length:number,room:number,most:number)=>Math.min(most,Math.floor(room/Math.max(1,length)/.56))
function panelModule(spec:StorySpec,crew:number){
  const {twist,boss,hero}=spec,button=twist.rule.on==='button'||!!twist.code?.step.some(line=>line.includes('s.push'))
  const how=`'← ↑ ↓ → '+s.w.move+' · Space '+${armed(spec)?quote(hero.act):'s.w.act'}+' · E '+s.w.bag${button?"+' · '+s.w.own":''}`
  return `// Readouts, conversations, the bag, the title and the end.
function panel(){
  let l=s.look,p=s.p,g=s.goal,c=current();
  if(s.phase===0){titleCard();return;}
  rect(14,12,232,${button||twist.code||twist.rule.on!=='button'?'108':'60'},l.panel,18);
  for(let k=0;k<min(9,p.max);k++)text('♥',30+k*23,38,24,k<p.hp?l.danger:l.dark,'left');
  for(let k=0;k<s.lives-s.falls;k++)circle(34+k*14,60,4,l.good);
  gauge(28,82,204,s.tw.fill,${quote(twist.name)},l.good,s.tw.fill>=1);
  if(g.on&&c>=0&&!s.menu){
    let q=s.quests[c];
    rect(262,12,480,58,l.panel,18);
    text(q.n,502,31,q.z,l.accent);
    text(g.text,502,54,min(17,460/(g.text.length*0.55)),l.ink);
    for(let k=0;k<s.line.length;k++)rect(502-s.line.length*9+k*18,72,14,5,k<s.done?l.good:l.dark,2);
  }
  rect(758,12,188,58,l.panel,18);
  text('E',782,41,18,l.soft);rect(796,24,34,34,l.accent,9);rect(804,18,18,10,l.accent,5);rect(800,38,26,4,l.deep,2);
  text(floor(s.points)+'',932,42,24,l.ink,'right');${when(boss,`
  for(let f of s.foes)if(f.n<0&&!s.talk&&!s.menu){text(s.chief.n,480,496,18,l.ink);rect(300,510,360,14,l.panel,7);rect(303,513,max(6,354*max(0,f.hp/f.max)),8,l.danger,4);}`)}
  if(!s.talk&&!s.menu)${crew?'{toast(108);mates();}':'toast(108);'}
  if(s.gate>0){let a=s.gate>9?(18-s.gate)/9:s.gate/9;rect(0,0,960,540*a*0.52,l.deep);rect(0,540-540*a*0.52,960,540*a*0.52,l.deep);}
  if(s.talk&&s.phase===1)speech();
  if(s.menu&&s.phase===1${when(crew,'&&!s.talk')})bag();
  if(s.phase===2)endCard(s.won?s.ending:s.quests[max(0,c)].n);
}
function speech(){
  let l=s.look,t=s.talk,page=t.pages[t.at],last=t.at>=t.pages.length-1,who=t.w>=0?s.people[t.w]:null,thing=t.i>=0?s.items[t.i]:null,v=who||thing;
  rect(56,360,848,164,v?v.c:l.accent,28);rect(60,364,840,156,l.deep,25);
  if(v){circle(122,430,46,l.dark);icon(v.i,122,${spec.view==='2d'?'432':'432'},36,v.a,v.b,14);text(v.n,190,388,20,v.c,'left');}
  for(let k=0;k<page.length;k++)text(page[k],190,420+k*28,20,l.ink,'left');
  if(t.ask>=0&&last){
    let q=s.quests[t.ask],n=q.opts.length;
    for(let k=0;k<n;k++){let y=optY(k,n),on=k===t.opt;rect(180,y-22,670,44,on?l.accent:l.panel,14);if(!on)rect(183,y-19,664,38,l.deep,12);text(q.opts[k].t,515,y+1,min(20,640/(q.opts[k].t.length*0.56)),on?l.onAccent:l.ink);}
  }else if(s.clock%30<20)text('▼  Space',868,502,15,l.soft,'right');
}
function bag(){
  let l=s.look,m=s.menu,v=m.list.length?m.list[m.at]:-1;
  rect(64,84,832,430,l.accent,28);rect(68,88,824,422,l.deep,25);
  text(s.bagName,102,112,20,l.accent,'left');
  if(!m.list.length)text(s.w.empty,480,290,24,l.soft);
  for(let k=0;k<m.list.length;k++){
    let e=m.list[k],x=bagX(e,k),y=bagY(e,k),on=k===m.at;
    if(e<100){
      let q=s.items[e];
      rect(x-41,y-39,82,82,on?l.accent:l.dark,14);if(on)rect(x-38,y-36,76,76,l.dark,12);
      icon(q.i,x,y-2,s.bag[e]?25:18,s.bag[e]?q.a:l.soft,q.b,8);
      text(s.bag[e]+'',x+34,y+31,17,s.bag[e]?l.ink:l.soft,'right');
    }else{
      let r=s.recipes[e-100],q=s.items[r.makes],ok=canMake(e-100);
      rect(x-122,y-29,250,58,on?l.accent:l.dark,14);if(on)rect(x-119,y-26,244,52,l.dark,12);
      icon(q.i,x-92,y,20,q.a,q.b,8);text('=',x-62,y,20,l.soft);
      for(let j=0;j<r.needs.length;j++){let d=r.needs[j],w=s.items[d[0]];icon(w.i,x-36+j*54,y-4,14,w.a,w.b,6);text(s.bag[d[0]]+'/'+d[1],x-36+j*54,y+19,13,s.bag[d[0]]>=d[1]?l.good:l.danger);}
      if(ok)circle(x+116,y-20,6,l.good);
    }
  }
  rect(84,414,792,82,l.dark,16);
  if(v>=0){
    let q=v<100?s.items[v]:s.items[s.recipes[v-100].makes],go=v>=100?s.w.make:q.use&&s.bag[v]?s.w.use:'';
    text(q.n,104,436,19,l.accent,'left');
    for(let k=0;k<min(2,q.line.length);k++)text(q.line[k],104,461+k*21,15,l.ink,'left');
    if(go)text('Space: '+go,858,436,16,v<100||canMake(v-100)?l.good:l.soft,'right');
  }
  text('E ✕',866,112,18,l.soft,'right');
}
${cardSource(spec,how).replace('text(more,480,270,22,l.ink)','text(more,480,270,min(22,420/(more.length*0.55)),l.ink)')}${when(crew,'\n'+matesSource("'♥'+q.hp",4))}`
}
export const nameSize=(name:string)=>fit(name.length,460,20)
export const viewModules=(spec:StorySpec,crew=0)=>[
  {id:'places',source:placesModule(spec)},{id:'ground',source:groundModule(spec)},
  {id:'scene',source:sceneModule(spec,crew)},{id:'panel',source:panelModule(spec,crew)}]
export {materials}
