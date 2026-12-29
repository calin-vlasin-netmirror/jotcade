import {flatFigure,solidFigure} from '../action/views'
import {quote} from '../common'
import {fights} from './engine'
import {cols,lines} from './maps'
import type {BuildSpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
// Where the map stands: corner and size of one field in 2D, the eye in 3D.
export const plane={x:8,y:46,size:49}
export const eye=[2.15,17.02,9.87] as const
const patterns:Record<BuildSpec['map']['floor'],string>={
  grass:'for(let k=0;k<13;k++){let x=30+k*197%690,y=66+k*151%400;line(x,y,x-4,y-11,l.pattern,3);line(x+5,y,x+9,y-13,l.pattern,3);}',
  sand:'for(let k=0;k<24;k++)circle(24+k*173%700,62+k*97%408,2+k%3,l.pattern);',
  snow:'for(let k=0;k<18;k++)circle(24+k*211%700,62+k*89%408,3+k%4*2,l.pattern);',
  stone:'for(let k=0;k<20;k++)rect(16+k*157%670,54+k*113%390,26+k%3*12,16+k%2*9,l.pattern,5);',
  metal:'for(let k=0;k<20;k++){let x=8+(k%5)*147,y=46+floor(k/5)*110;rect(x+6,y+6,135,98,l.pattern,4);}',
  water:'for(let k=0;k<20;k++){let x=20+k*181%660,y=64+k*103%396,w=sin(time*1.4+k)*5;line(x+w,y,x+26+w,y-6,l.pattern,4);line(x+26+w,y-6,x+52+w,y,l.pattern,4);}',
  wood:'for(let k=0;k<9;k++){line(8,46+k*49,743,46+k*49,l.pattern,3);line(8+(k*211+90)%690,46+k*49,8+(k*211+90)%690,95+k*49,l.pattern,3);}',
  soil:'for(let k=0;k<22;k++){let x=20+k*167%670,y=62+k*109%404;line(x,y,x+22,y+3,l.pattern,5);}',
}
const materials:Record<BuildSpec['map']['floor'],string>={grass:'moss',sand:'sand',snow:'ice',stone:'stone',metal:'metal',water:'water',wood:'wood',soil:'sand'}

/** The same small set of tools in 2D and in 3D. Places and sizes are in fields. */
function shapesModule(spec:BuildSpec){
  const glow=spec.look.finish==='neon',outline=spec.look.finish==='paper'
  if(spec.view==='2d')return `${flatFigure}
function seenX(x){return ${plane.x}+x*${plane.size};}
function seenY(y){return ${plane.y}+y*${plane.size};}
// room is how many parts may be drawn, so a full map stays fast.
function stand(form,x,y,r,a,b,face,head,flash,room,lift){
  let u=seenX(x),v=seenY(y-(lift||0)),e=r*${plane.size};
  ${glow?"circle(u,v,e*1.7,a+'22');":"circle(u,seenY(y)+e*0.86,e*0.8,'#00000033');"}
  if(form.k){sprite(form.k,u,v,e*2.7,flash?'#ffffff':a,0);return;}
  ${when(outline,'if(room>5)figure(form.rows,u,v,e*1.2,a,b,face,head,form.turn,0,2.5,room);')}figure(form.rows,u,v,e*1.2,a,b,face,head,form.turn,flash,0,room);
}
function disc(x,y,r,color){circle(seenX(x),seenY(y),r*${plane.size},color);}
function ring(x,y,r,color){
  let u=seenX(x),v=seenY(y),e=r*${plane.size},n=r>1.4?18:9;
  for(let k=0;k<n;k++)line(u+cos(k*6.283/n)*e,v+sin(k*6.283/n)*e,u+cos((k+0.72)*6.283/n)*e,v+sin((k+0.72)*6.283/n)*e,color,3);
}
function beam(x1,y1,x2,y2,color,width){line(seenX(x1),seenY(y1),seenX(x2),seenY(y2),color,width||4);}
function tag(words,x,y,size,color){text(words,clamp(seenX(x),40,720),clamp(seenY(y),62,478),size||20,color||s.look.ink);}
function splash(x,y,age,color,r,n){burst(seenX(x),seenY(y),age,color,r*${plane.size},n);}
function health(x,y,w,part){let u=seenX(x),v=seenY(y),e=w*${plane.size};rect(u-e,v,e*2,5,s.look.deep,2);rect(u-e,v,max(2,e*2*part),5,part>0.4?s.look.good:s.look.danger,2);}
function mark(c,color){let x=${plane.x}+c%${cols}*${plane.size},y=${plane.y}+floor(c/${cols})*${plane.size};line(x+2,y+2,x+47,y+2,color,3);line(x+2,y+47,x+47,y+47,color,3);line(x+2,y+2,x+2,y+47,color,3);line(x+47,y+2,x+47,y+47,color,3);}`
  return `${solidFigure}${flatFigure.replace('function figure(','function picture(').replace('// Bodies in s.forms','// The same bodies, flat, for the list')}
function stand(form,x,y,r,a,b,face,head,flash,room,lift){
  let u=x-7.5,v=y-4.5,h=lift||0;
  cylinder(u,0.03,v,r*0.9,0.02,s.look.deep);
  if(form.lib){model(form.k,u,h+r*1.3,v,r*2.6,a,form.lib===2?PI:-(head+PI/2),flash?'hit':'');return;}
  if(form.k){model(form.k,u,h+r,v,r*2.1,flash?'#ffffff':a,-(head+PI/2));return;}
  figure(form.rows,u,v,r*1.1,a,b,face,head,form.turn,flash,form.turn?h+r*0.7:h+0.04,room);
}
function disc(x,y,r,color){cylinder(x-7.5,0.07,y-4.5,r,0.03,color);}
function ring(x,y,r,color){
  let u=x-7.5,v=y-4.5,n=r>1.4?18:9;
  for(let k=0;k<n;k++)line(u+cos(k*6.283/n)*r,0.12,v+sin(k*6.283/n)*r,u+cos((k+0.72)*6.283/n)*r,0.12,v+sin((k+0.72)*6.283/n)*r,color,0.07);
}
function beam(x1,y1,x2,y2,color,width){if(abs(x1-x2)+abs(y1-y2)>0.05)line(x1-7.5,0.7,y1-4.5,x2-7.5,0.45,y2-4.5,color,(width||4)*0.018);}
function tag(words,x,y,size,color){worldLabel(words,x-7.5,1.15,y-4.5,size||20,color||s.look.ink);}
function splash(x,y,age,color,r,n){burst3D(x-7.5,0.4,y-4.5,age,color,r,n);}
function health(x,y,w,part){let u=x-7.5-w,v=y-4.5;line(u,0.95,v,u+w*2,0.95,v,s.look.deep,0.12);line(u,0.97,v+0.02,u+max(0.04,w*2*part),0.97,v+0.02,part>0.4?s.look.good:s.look.danger,0.1);}
function mark(c,color){let x=c%${cols}-7.5,z=floor(c/${cols})-4.5;line(x+0.04,0.1,z+0.04,x+0.96,0.1,z+0.04,color,0.07);line(x+0.04,0.1,z+0.96,x+0.96,0.1,z+0.96,color,0.07);line(x+0.04,0.1,z+0.04,x+0.04,0.1,z+0.96,color,0.07);line(x+0.96,0.1,z+0.04,x+0.96,0.1,z+0.96,color,0.07);}`
}

function groundModule(spec:BuildSpec){
  const {map,look}=spec,rich=spec.buildings.some(item=>item.role==='maker'),x0=plane.x,y0=plane.y,z=plane.size,w=cols*z,h=lines*z
  if(spec.view==='2d')return `// The map: ground, ways, rich ground and scenery.
function ground(){
  let l=s.look;
  clear(l.deep);
  rect(${x0-4},${y0-4},${w+8},${h+8},l.edge,6);rect(${x0},${y0},${w},${h},l.ground,3);
  ${patterns[map.floor]}
  for(let k=1;k<${cols};k++)line(${x0}+k*${z},${y0},${x0}+k*${z},${y0+h},l.grid,1);
  for(let k=1;k<${lines};k++)line(${x0},${y0}+k*${z},${x0+w},${y0}+k*${z},l.grid,1);
  for(let q of s.roads){line(seenX(q[0]),seenY(q[1]),seenX(q[2]),seenY(q[3]),l.edge,46);circle(seenX(q[2]),seenY(q[3]),23,l.edge);}
  for(let q of s.roads){line(seenX(q[0]),seenY(q[1]),seenX(q[2]),seenY(q[3]),l.path,38);circle(seenX(q[2]),seenY(q[3]),19,l.path);}
  ${when(rich,`for(let q of s.lodes){let x=seenX(q[0]),y=seenY(q[1]);rect(x-22,y-22,44,44,l.rich+'4a',9);circle(x-8,y+6,7,l.rich);circle(x+8,y+3,5,l.rich);circle(x+1,y-9,6,l.rich);}`)}
  for(let q of s.decor){let x=seenX(q.x),y=seenY(q.y);circle(x+3,y+14,17,'#00000030');sprite(q.k,x,y,q.z,q.c);}
  rect(${x0+w},0,960,540,l.deep,0);rect(0,${y0+h+4},960,60,l.deep,0);rect(0,0,960,${y0-4},l.deep,0);rect(0,0,${x0-4},540,l.deep,0);
}`
  return `// The map: camera, ground, ways, rich ground and scenery.
function ground(){
  let l=s.look,j=s.shake>0?sin(s.clock*2.1)*s.shake*0.008:0;
  backdrop('${look.backdrop}');
  camera(${eye[0]}+j,${eye[1]},${eye[2]},${eye[0]}+j,0,${(eye[2]-eye[1]*.45399/.89101).toFixed(3)},36);
  box(0,-0.42,0,15.7,0.3,9.7,l.edge);
  surface('${materials[map.floor]}',0,-0.26,0,15.3,0.5,9.3,l.ground);
  for(let k=1;k<${cols};k++)box(k-7.5,0,0,0.03,0.03,9,l.grid);
  for(let k=1;k<${lines};k++)box(0,0,k-4.5,15,0.03,0.03,l.grid);
  for(let q of s.roads){
    let u=(q[0]+q[2])/2-7.5,v=(q[1]+q[3])/2-4.5,a=abs(q[2]-q[0]),b=abs(q[3]-q[1]);
    box(u,0.01,v,a+0.94,0.06,b+0.94,l.edge);box(u,0.025,v,a+0.78,0.06,b+0.78,l.path);
  }
  ${when(rich,`for(let q of s.lodes){let u=q[0]-7.5,v=q[1]-4.5;box(u,0.02,v,0.9,0.05,0.9,l.richDark);sphere(u-0.22,0.1,v+0.12,0.15,l.rich);sphere(u+0.2,0.08,v+0.06,0.12,l.rich);sphere(u,0.09,v-0.22,0.13,l.rich);}`)}
  for(let q of s.decor)model(q.k,q.x-7.5,q.z*0.011,q.y-4.5,q.z*0.022,q.c,PI);
}`
}

function sceneModule(spec:BuildSpec){
  const fight=fights(spec),flat=spec.view==='2d'
  return `// Everything that stands and moves on the map.
function scene(){
  let l=s.look,cost=0;
  for(let q of s.fx)cost+=q.k===0?q.n:q.k===1?(q.r>1.4?18:9):1;
  // The more there is to see, the fewer parts each body gets.
  let free=clamp(320-cost-s.built.length*3-s.foes.length*3,60,${spec.look.finish==='paper'?95:150}),some=s.built.length+s.foes.length,room=clamp(floor(free/max(1,some)),3,14);
  let h=s.home,x=atX(s.core),y=atY(s.core);
  ${when(fight,"ring(x,y,0.62+0.03*sin(s.clock*0.1),s.life>s.most*0.35?l.good:l.danger);")}
  stand(s.forms[h.form],x,y,${flat?0.46:0.62},h.a,h.b,1,-1.571,s.shake>6?1:0,16,0.1);
  for(let b of s.built){
    let q=s.kinds[b.k],hop=b.t>0?0.05*sin(b.t*0.6):0,trap=q.role==='trap';
    ${flat?`if(!trap){rect(seenX(b.x)-20,seenY(b.y)-20,40,40,l.plate,9);if(b.l>1)rect(seenX(b.x)-20,seenY(b.y)+16,b.l*13,4,l.accent,2);}`:
      `if(!trap){box(b.x-7.5,0.09,b.y-4.5,0.84,0.16,0.84,l.plate);if(s.forms[q.form].turn)cylinder(b.x-7.5,0.34,b.y-4.5,0.2,0.4,l.plate);if(b.l>1)box(b.x-7.5,0.1,b.y-4.08,b.l*0.26,0.15,0.06,l.accent);}`}
    stand(s.forms[q.form],b.x,b.y,${flat?'(trap?0.32:0.3)+b.l*0.025':'(trap?0.36:0.4)+b.l*0.03'},b.jam>0||q.trade&&!b.fed?l.off:q.a,q.b,1,b.a,0,room,(trap?0:${flat?'0.06':"s.forms[q.form].turn?0.42:0.17"})+hop);
    if(b.ray>0){beam(b.x,b.y,b.rx,b.ry,q.a,3+b.heat*2.4);beam(b.x,b.y,b.rx,b.ry,l.pale,2);}
    if(q.trade&&!b.fed)tag('!',b.x+0.3,b.y-0.3,24,l.danger);
  }${when(fight,`
  for(let f of s.foes){
    if(f.p<0)continue;
    let q=f.k<0?s.chief:s.breeds[f.k];
    if(f.veil>0){disc(f.x,f.y,0.1,q.a);continue;}
    if(f.ice>0||f.slow>0)disc(f.x,f.y,f.size*1.1,${flat?"'#9be4ff66'":"'#9be4ff'"});
    if(f.guard>0)ring(f.x,f.y,f.size+0.15,l.accent);
    let head=f.fly||f.x1===f.x0&&f.y1===f.y0?0:atan2(f.y1-f.y0,f.x1-f.x0);
    stand(s.forms[q.form],f.x,f.y,f.size${flat?'':'*1.15'},f.rot>0&&f.rot%8<3?'#8fe04a':q.a,q.b,f.face,head,f.flash>1?1:0,f.boss?14:room,f.fly?0.4:0);
    if(f.hp<f.max)health(f.x,f.y-f.size-(f.fly?0.55:0.2),f.boss?0.7:0.32,max(0,f.hp/f.max));
  }
  for(let q of s.shells){let p=q.t/q.n;if(p<1){let y=q.y+(q.y1-q.y)*p-sin(p*PI)*0.9;disc(q.x+(q.x1-q.x)*p,${flat?'y':'q.y+(q.y1-q.y)*p'},0.13,l.pale);}}`)}
  ownDraw();
  let c=s.keys?s.cur:cellAt(s.px,s.py),b=s.sel>=0?s.built[s.sel]:null;
  if(b){mark(b.c,l.accent);if(s.kinds[b.k].range>1)ring(b.x,b.y,s.kinds[b.k].range+(b.l-1)*0.25,l.accent);}
  else if(s.phase===1&&c>=0&&s.at[c]<0){
    let q=s.kinds[s.card],ok=fits(s.card,c)&&s.have[0]>=priceOf(s.card);
    mark(c,ok?l.good:l.danger);
    if(ok&&q.range>1)ring(atX(c),atY(c),q.range,l.soft);
  }else if(s.keys&&c>=0)mark(c,l.ink);
  for(let q of s.fx){
    let a=q.t/q.n;
    if(a>=1)continue;
    if(q.k===1)ring(q.x,q.y,q.r*(0.3+0.7*a),q.c);
    else if(q.k===2)tag(q.r,q.x,q.y-0.2-a*0.7,19,q.c);
    else if(q.k===3)beam(q.x,q.y,q.r,q.q,q.c,7*(1-a)+1);
    else if(q.k===4)disc(q.x+(q.r-q.x)*a,q.y+(q.q-q.y)*a,0.09,q.c);
    else splash(q.x,q.y,a,q.c,q.r,min(9,q.n));
  }
}`
}

function panelModule(spec:BuildSpec){
  const fight=fights(spec),{goal,twist}=spec,n=spec.buildings.length,last=spec.goods.length-1
  const short=(text:string,room:number,most:number)=>Math.min(most,Math.floor(room/Math.max(1,text.length)/.56))
  const button=twist.rule.on==='button'||!!twist.code?.step.some(line=>line.includes('s.push'))
  const step=Math.min(62,Math.floor(372/n))
  return `// Readouts, the list of buildings, the title and the end.
function panel(){
  let l=s.look;
  if(s.phase===0){titleCard();return;}
  rect(0,0,960,40,l.panel,0);
  for(let k=0;k<s.goods.length;k++){let x=22+k*${last>1?94:112};circle(x,20,9,s.goods[k].c);text(floor(s.have[k])+'',x+16,21,20,l.ink,'left');}
  ${fight?`text('♥ '+s.life,460,21,20,s.life>s.most*0.35?l.good:l.danger);text(s.w.wave+' '+s.wave+' / '+s.waves,${goal==='waves'?610:590},21,18,l.ink);`:''}
  ${goal==='waves'?'':`rect(${fight?'664,13,84':'470,13,240'},14,l.dark,7);rect(${fight?'664,13':'470,13'},max(6,${fight?84:240}*clamp(${goal==='people'?'s.folk':`s.have[${last}]`}/s.target,0,1)),14,${goal==='people'?'l.good':`s.goods[${last}].c`},7);
  text(${goal==='people'?'s.folk':`floor(s.have[${last}])`}+' / '+s.target,${fight?706:590},${fight?35:21},${fight?12:15},l.ink);
  text(floor(s.left/1800)+':'+(floor(s.left/30)%60<10?'0':'')+floor(s.left/30)%60,${fight?800:770},21,19,s.left<900&&s.clock%30<15?l.danger:l.ink);`}
  text(floor(s.points)+'',944,21,20,l.accent,'right');
  // The buildings to choose from.
  for(let k=0;k<s.kinds.length;k++){
    let q=s.kinds[k],y=46+k*s.step,on=k===s.card,rich=s.have[0]>=priceOf(k);
    rect(756,y,196,s.step-4,on?l.accent:l.panel,10);if(on)rect(759,y+3,190,s.step-10,l.deep,8);
    icon(q,782,y+s.step/2-2,${Math.min(16,Math.floor(step*.29))},7);
    text(q.name,808,y+${step>=44?'s.step/2-10':'s.step/2-2'},s.sizes[k],rich?l.ink:l.soft,'left');
    ${step>=44?"text(priceOf(k)+'',820,y+s.step/2+9,15,rich?s.goods[0].c:l.danger,'left');circle(812,y+s.step/2+8,4,s.goods[0].c);":"text(priceOf(k)+'',944,y+s.step/2-2,15,rich?s.goods[0].c:l.danger,'right');"}
  }${when(fight,`
  // The next wave.
  if(s.wave<s.waves){
    let calm=!s.queue.length;
    rect(756,424,196,42,calm?l.accent:l.panel,12);if(calm)rect(758,426,192,38,l.deep,10);
    text(calm?s.w.next:s.w.wave+' '+s.wave,${spec.goal==='waves'?'766':'766'},436,14,calm?l.accent:l.soft,'left');
    if(calm)text(ceil(s.break/30)+'',944,436,16,l.ink,'right');
    for(let k=0;k<s.coming.length;k++){let g=s.coming[k],q=g.k<0?s.chief:s.breeds[g.k];icon(q,776+k*62,453,8,9);text('×'+g.n,788+k*62,454,13,l.ink,'left');}
  }`)}
  rect(756,472,196,58,${button?'s.tw.fill>=1?l.good:l.panel':'l.panel'},12);${when(button,'if(s.tw.fill>=1)rect(759,475,190,52,l.deep,10);')}
  text(${quote(twist.name)},854,490,${short(twist.name,180,17)},l.ink);
  rect(770,506,168,12,l.dark,6);rect(770,506,max(8,168*clamp(s.tw.fill,0,1)),12,s.tw.fill>=1&&s.clock%16<8?l.ink:l.good,6);
  about();
  let age=s.clock-s.noteAt;
  if(age<56&&s.note){let w=min(420,s.note.length*12+40),y=age<5?46+age*5:72;rect(376-w/2,y-18,w,36,l.deep,14);text(s.note,376,y+1,min(20,(w-20)/(s.note.length*0.56)),s.noteColor);}
  if(s.phase===2){rect(166,190,428,136,s.won?l.good:l.danger,26);rect(170,194,420,128,l.deep,23);text(s.won?s.w.won:s.w.lost,380,236,38,s.won?l.good:l.danger);text(floor(s.points)+'',380,288,32,l.accent);}
}
function icon(q,x,y,r,room){
  let form=s.forms[q.form];
  ${spec.view==='2d'?"if(form.k)sprite(form.k,x,y,r*2.4,q.a);else figure(form.rows,x,y,r,q.a,q.b,1,-1.571,form.turn,0,0,room);":
    "if(s.flat[q.form])sprite(s.flat[q.form],x,y,r*2.4,q.a);else if(!form.rows.length)circle(x,y,r,q.a);else picture(form.rows,x,y,r,q.a,q.b,1,-1.571,form.turn,0,0,room);"}
}
// The line at the bottom: what is chosen, what it does and what it can become.
function about(){
  let l=s.look,b=s.sel>=0?s.built[s.sel]:null,q=s.kinds[b?b.k:s.card];
  rect(8,494,736,40,l.panel,12);
  text(q.name,22,506,17,l.ink,'left');
  if(b)for(let k=0;k<3;k++)circle(28+k*15,524,5,k<b.l?l.accent:l.dark);
  let x=b?82:22;
  for(let k=0;k<q.info.length;k++){let v=q.info[k];text(v[0],x,524,14,v[1]||l.soft,'left');x+=v[0].length*7.6+12;}
  if(b){
    let top=b.l>2,cost=risePrice(b);
    rect(430,498,160,32,top?l.dark:s.have[0]>=cost?l.good:l.dark,10);
    text(top?s.w.top:s.w.upgrade+' '+cost,510,515,s.riseSize,top?l.soft:s.have[0]>=cost?l.onGood:l.soft);
    rect(596,498,142,32,l.dark,10);text(s.w.sell+' '+round(b.spent*0.7),667,515,15,l.ink);
  }
}
function titleCard(){
  let l=s.look;
  rect(110,74,740,384,l.accent,33);rect(114,78,732,376,l.deep,30);
  text(s.title,480,126,${short(spec.title,680,44)},l.accent);
  for(let k=0;k<min(8,s.kinds.length);k++)icon(s.kinds[k],480+(k-(min(8,s.kinds.length)-1)/2)*70,186+sin(time*2+k)*3,23,12);
  lines(s.goalLine,240,19,l.ink);
  text(${quote(twist.name)},480,290,21,l.good);
  lines(s.hint,320,16,l.ink);
  rect(330,352,300,50,l.accent,24);text(s.w.start,480,378,24,l.onAccent);
  text(s.w.how,480,428,${short('x'.repeat(100),700,15)},l.soft);
}
function lines(rows,y,size,color){
  for(let k=0;k<rows.length;k++)text(rows[k],480,y+(k-(rows.length-1)/2)*(size+5),size,color);
}`
}
export const nameSizes=(spec:BuildSpec)=>spec.buildings.map(({name})=>Math.min(17,Math.floor((Math.min(62,Math.floor(372/spec.buildings.length))>=44?136:104)/Math.max(1,name.length)/.56)))
export const cardStep=(spec:BuildSpec)=>Math.min(62,Math.floor(372/spec.buildings.length))
export const viewModules=(spec:BuildSpec)=>[
  {id:'bodies',source:shapesModule(spec)},{id:'ground',source:groundModule(spec)},
  {id:'scene',source:sceneModule(spec)},{id:'panel',source:panelModule(spec)}]
