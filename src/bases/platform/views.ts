import {quote} from '../common'
import {matesSource} from '../crew'
import {bodySource,cardSource} from '../kit'
import type {PlatformSpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
/** Pixels for one unit in the flat view. */
export const zoom=40
type Floor=PlatformSpec['world']['floor']
const materials:Record<Floor,string>={grass:'moss',sand:'sand',snow:'ice',stone:'stone',wood:'wood',metal:'metal',candy:'glass',cloud:'ice',crystal:'glass'}
const pitMaterial:Record<PlatformSpec['world']['pit'],string>={void:'',lava:'lava',water:'water',thorns:'stone',acid:'water'}
// Marks inside a block, one for each cell of 2 units. x,y is on the screen, h a fixed number for the cell.
const marks:Record<Floor,string>={
  grass:"circle(x+20,y+20,5+h%4,l.pattern);if(h%3===0)circle(x+52,y+48,4,l.pattern);",
  sand:"line(x+6,y+24,x+26+h,y+20,l.pattern,4);line(x+40,y+50,x+62,y+47,l.pattern,4);",
  snow:"circle(x+22,y+24,9+h%5,l.pattern);circle(x+56,y+52,6,l.pattern);",
  stone:"rect(x+3,y+4,44+h%3*8,30,l.pattern,6);rect(x+22,y+44,48,28,l.pattern,6);",
  wood:"line(x+4,y+10,x+4,y+74,l.pattern,5);line(x+44,y+6,x+44,y+70,l.pattern,5);circle(x+24,y+20+h,4,l.pattern);",
  metal:"rect(x+4,y+4,72,72,l.pattern,8);circle(x+14,y+14,4,l.ground);circle(x+66,y+66,4,l.ground);",
  candy:"circle(x+22,y+26,11,l.pattern);circle(x+60,y+58,8,l.pattern);",
  cloud:"circle(x+26,y+20,16,l.pattern);circle(x+60,y+44,12,l.pattern);",
  crystal:"triangle(x+10,y+60,x+34,y+60,x+20+h,y+10,l.pattern);triangle(x+44,y+74,x+70,y+74,x+58,y+34,l.pattern);",
}
// What grows on the upper edge, for each unit. x,y is on the screen.
const edges:Record<Floor,string>={
  grass:"triangle(x+4,y+2,x+14,y+2,x+7,y-9,l.top);triangle(x+16,y+2,x+26,y+2,x+24,y-11,l.top);circle(x+20,y+15,6,l.top);",
  sand:"if(k%3===0)circle(x+18,y+3,9,l.top);",
  snow:"circle(x+20,y+7+k%2*4,12,l.top);",
  stone:"line(x+38,y+1,x+38,y+13,l.ground,3);",
  wood:"line(x+38,y+1,x+38,y+13,l.ground,3);",
  metal:"if(k%2)line(x+6,y+12,x+20,y+2,l.ground,7);",
  candy:"circle(x+20,y+14+k%2*7,10,l.top);",
  cloud:"circle(x+20,y+4,18+k%2*5,l.top);",
  crystal:"if(k%2)triangle(x+4,y+3,x+26,y+3,x+18,y-13,l.top);",
}

function placesModule(spec:PlatformSpec,crew:number){
  const flat=spec.view==='2d',{goal}=spec,climb=goal==='climb'
  return `// The camera and the drawing tools. Places are in units, y goes down.
function watch(){
  let p=${crew?'eyes9()':'s.p'},tx=${climb?'10':`p.x+(s.phase?${goal==='run'?'4.5':'p.face*2.4'}:5.5)`},ty=p.y-${climb?'1.2':'2.1'};${when(spec.boss,`
  if(s.chief&&s.chief.on&&s.gate<=0)tx=(p.x+s.chief.x)/2;`)}
  s.cx+=(tx-s.cx)*(s.gate>0&&s.gate<20?1:${goal==='run'?'0.16':'0.09'});
  s.cy+=(ty-s.cy)*(s.gate>0&&s.gate<20?1:p.on?0.12:0.07);
  s.mid+=((s.phase?290:225)-s.mid)*0.2;${flat?'s.jolt=s.shake>0?sin(s.clock*2.3)*s.shake*0.5:0;':''}
}
${flat?`function seenX(x,y){return 480+(x-s.cx)*${zoom};}
function seenY(x,y){return s.mid+s.jolt+(y-s.cy)*${zoom};}
function seenA(a){return a;}
`:''}${bodySource({flat,plane:'wall',zoom:flat?zoom:1,finish:spec.look.finish,room:flat?16:14})}`
}

function groundModule(spec:PlatformSpec){
  const flat=spec.view==='2d',{world:{floor,pit},goal,hazards,look}=spec,climb=goal==='climb',moving=hazards.includes('mover')||hazards.includes('lift')
  if(flat)return `// What stands behind, the depth, and the solid ground.
function ground(){
  let l=s.look;
  backdrop('${look.backdrop}');
  for(let k=0;k<9;k++){let x=((k*197-s.cx*13)%1240+1240)%1240-140,r=90+k*37%70;circle(x,560+r*0.35-(s.cy-s.low+9)*-6,r,l.far);}
  ${climb?'':depth(spec,true)}
  for(let b of s.solids){
    let x=seenX(b.x,0),y=seenY(0,b.y),w=b.w*${zoom};
    if(b.off||x>980||x+w<-20||y>560||y+b.h*${zoom}<-20)continue;
    if(b.k===0)slab(b,x,y,w);else ledge9(b,x,y,w);
  }
}
// A block of ground.
function slab(b,x,y,w){
  let l=s.look,h=b.h*${zoom},a=max(x,-10),e=min(x+w,970),top=max(y,-10);
  rect(a,top,e-a,min(y+h,560)-top,l.ground,${floor==='cloud'||floor==='candy'?16:7});
  for(let c=max(0,floor(-x/80));c*80<w-40&&x+c*80<960;c++)for(let r=max(0,floor((-y-10)/80));r<max(0,floor((-y-10)/80))+4&&r*80+80<h;r++){
    let u=x+c*80,v=y+22+r*80,h=abs(floor(b.x)*7+c*73+r*151)%17;
    if(v<550&&(h%4||r<2)){let x=u,y=v;${marks[floor]}}
  }
  if(y>-20){
    rect(a,y,e-a,14,l.top,${floor==='metal'||floor==='stone'||floor==='wood'?3:7});
    for(let k=max(0,floor(-x/40));k*40<w-20&&x+k*40<960;k++){let u=x+k*40;{let x=u;${edges[floor]}}}
  }
}
// A thin platform: fixed, crumbling, moving or only there for a while.
function ledge9(b,x,y,w){
  let l=s.look;
  if(b.k===4){if(b.t<50&&s.clock%8<4)return;rect(x,y,w,16,l.good,8);rect(x+4,y+3,w-8,5,l.pale,3);return;}
  let m=b.k===2&&b.t>0?sin(s.clock*3)*3:0;x+=m;
  rect(x,y+5,w,20,l.under,8);rect(x,y,w,20,b.k===3?l.steel:l.ground,8);rect(x,y,w,9,b.k===3?l.accent:l.top,6);
  if(b.k===2)for(let k=0;k<w/34-0.6;k++)line(x+20+k*34,y+3,x+12+k*34+k%2*14,y+18,l.under,3);${when(moving,`
  if(b.k===3){circle(x+13,y+14,3,l.pale);circle(x+w-13,y+14,3,l.pale);}`)}${floor==='grass'?`
  if(b.k===1)for(let k=0;k<w/40-0.4;k++)circle(x+18+k*40,y+11,6,l.top);`:floor==='snow'||floor==='cloud'?`
  if(b.k===1)for(let k=0;k<w/40-0.4;k++)circle(x+18+k*40,y+3,9,l.top);`:''}
}
function rear(){
  for(let d of s.decor){
    let x=seenX(d[1],0),y=seenY(0,d[2]),z=d[3]*${zoom};
    if(x>-60&&x<1020&&y>-20&&y<640)sprite(d[0],x,y-z*0.44,z,d[4]);
  }
}${climb?`
function flood(){${depth(spec,true).trim()}}`:''}`
  return `// The camera, the depth, and the solid ground.
function ground(){
  let l=s.look,j=s.shake>0?sin(s.clock*2.3)*s.shake*0.02:0,u=(s.mid-270)/${zoom}*0.8;
  backdrop('${look.backdrop}');
  camera(s.cx+j,-s.cy+2.2+u,14.6,s.cx+j*0.5,-s.cy+u,0,51);${climb?'':depth(spec,false)}
  for(let b of s.solids){
    if(b.off||b.x>s.cx+17||b.x+b.w<s.cx-17||b.y>s.cy+10||b.y+b.h<s.cy-10)continue;
    let x=b.x+b.w/2,y=-b.y;
    if(b.k===0){
      surface('${materials[floor]}',x,y-b.h/2-0.1,-0.6,b.w,b.h,4.6,l.ground);
      box(x,y-0.13,-0.6,b.w+0.12,0.26,4.8,l.top);${{grass:`
      for(let k=0;k<b.w;k+=1.3)if(abs(b.x+k-s.cx)<15)cone(b.x+k+0.4,y+0.12,1.7,0.09,0.36,l.top);`,snow:`
      for(let k=0.6;k<b.w;k+=1.6)if(abs(b.x+k-s.cx)<15)sphere(b.x+k,y-0.12,1.7,0.42,l.top);`,cloud:`
      for(let k=0.6;k<b.w;k+=1.7)if(abs(b.x+k-s.cx)<15)sphere(b.x+k,y-0.35,1.5,0.75,l.top);`,candy:`
      for(let k=0.6;k<b.w;k+=1.2)if(abs(b.x+k-s.cx)<15)sphere(b.x+k,y-0.3,1.75,0.3,k%2.4<1.2?l.top:l.pattern);`,crystal:`
      for(let k=0.8;k<b.w;k+=2.7)if(abs(b.x+k-s.cx)<15)cone(b.x+k,y+0.2,-2.2,0.35,1.3,l.pattern);`,stone:'',sand:'',wood:'',metal:''}[floor]}
    }else{
      let m=b.k===2&&b.t>0?sin(s.clock*3)*0.06:0;
      if(b.k===4){if(b.t<50&&s.clock%8<4)continue;box(x,y-0.15,0,b.w,0.3,2,l.good);continue;}
      ${floor==='cloud'||floor==='grass'?`box(x+m,y-0.3,0,b.w-0.3,0.4,2.2,b.k===3?l.steel:l.ground);box(x+m,y-0.09,0,b.w,0.18,2.5,b.k===3?l.accent:l.top);`:`surface('${materials[floor]}',x+m,y-0.32,0,b.w-0.1,0.44,2.3,b.k===3?l.steel:l.ground);box(x+m,y-0.07,0,b.w,0.14,2.5,b.k===3?l.accent:l.top);`}
      if(b.k===2)for(let k=0;k<b.w-0.6;k++)box(x+m-b.w/2+0.6+k,y+0.01,0,0.08,0.05,2.5,l.under,0.3-k%2*0.6);
    }
  }
}
function rear(){
  for(let d of s.decor)if(abs(d[1]-s.cx)<17&&abs(d[2]-s.cy)<11)model(d[0],d[1],-d[2]+d[3]*0.62,-1.7,d[3]*1.3,d[4],d[5]);
}${climb?`
function flood(){${depth(spec,false).trim()}}`:''}`
}
/** What waits below, or rises. */
function depth({world:{pit},goal}:PlatformSpec,flat:boolean){
  const climb=goal==='climb',level=climb?'s.rise':'s.low-1.6',mood=climb&&pit==='void'?'lava':pit
  if(mood==='void')return ''
  if(flat)return `
  {let l=s.look,y=seenY(0,${level});
  if(y<560){${mood==='thorns'?`rect(0,y+16,960,560-y,l.under);for(let k=0;k<26;k++){let x=((k*40-s.cx*${zoom})%1040+1040)%1040-40;triangle(x,y+22,x+34,y+22,x+17,y-14,l.pit);}`:
    `rect(0,y,960,560-y,l.pit${climb?"+'e0'":''});for(let k=0;k<13;k++){let x=((k*80-s.cx*${zoom})%1040+1040)%1040-40,w=sin(time*2+k)*5;circle(x+20,y+6+w,22,l.pit);circle(x+30,y+26+w,${mood==='water'?'5':'8'},l.glow);}`}}}`
  return `
  if(${level}<s.cy+13){let l=s.look;${mood==='thorns'?`box(s.cx,-(${level})-0.6,0,60,1,9,l.under);for(let k=0;k<20;k++)cone(floor(s.cx/2)*2-20+k*2,-(${level})+0.2,0,0.5,1.4,l.pit);`:
    `surface('${pitMaterial[mood]}',s.cx,-(${level})-1+sin(time*1.5)*0.08,${climb?'0':'-2'},70,2,${climb?'6':'16'},l.pit);`}}`
}

function sceneModule(spec:PlatformSpec,crew:number){
  const flat=spec.view==='2d',{boss,act:{act},hazards,goal}=spec
  const near='abs(q.x-s.cx)<14&&abs(q.y-s.cy)<9'
  return `// Everything in the level, back to front.
function scene(){
  let l=s.look,p=s.p,room=${flat?14:12};
  rear();
  for(let q of s.flags)if(${near}){${flat?
    `let x=seenX(q.x,0),y=seenY(0,q.y);line(x,y,x,y-78,l.dark,6);triangle(x+3,y-78,x+3,y-48,x+40+sin(time*5)*4,y-62,q.on?l.good:l.soft);`:
    `cylinder(q.x,-q.y+1,-0.7,0.07,2,l.dark);for(let k=0;k<3;k++)box(q.x+0.25+k*0.28,-q.y+1.65+sin(time*5+k)*0.05,-0.7,0.28,0.6-k*0.12,0.07,q.on?l.good:l.soft);`}}
  {let q=s.door,z=s.exit;if(${near}){if(q.open)for(let k=0;k<2;k++)ring(q.x,q.y-1,1.3+k*0.4+0.15*sin(time*4+k*2),k?l.accent:l.good);stand(s.forms[z.form],q.x,q.y-1.15,1.15,q.open?z.a:l.soft,z.b,1,-PI/2,0,room${flat?'':',-0.5'});}}${when(hazards.some(name=>name==='saw'||name==='spikes'||name==='spring'),`
  for(let q of s.traps)if(${near}){${when(hazards.includes('spikes'),`
    if(q.k==='spikes'){for(let k=0;k<q.r/0.45-0.2;k++){${flat?`let x=seenX(q.x+k*0.45,0),y=seenY(0,q.y);triangle(x,y+1,x+18,y+1,x+9,y-24,l.steel);triangle(x+5,y-10,x+13,y-10,x+9,y-24,l.pale);`:'cone(q.x+k*0.45+0.2,-q.y+0.3,0,0.2,0.65,l.steel);cone(q.x+k*0.45+0.2,-q.y+0.3,0.9,0.2,0.65,l.steel);cone(q.x+k*0.45+0.2,-q.y+0.3,-0.9,0.2,0.65,l.steel);'}}}`)}${when(hazards.includes('saw'),`
    if(q.k==='saw'){${flat?`let x=seenX(q.x,0),y=seenY(0,q.y),r=q.r*${zoom};for(let k=0;k<8;k++){let a=time*9+k*0.785;triangle(x+cos(a-0.3)*r*0.8,y+sin(a-0.3)*r*0.8,x+cos(a+0.3)*r*0.8,y+sin(a+0.3)*r*0.8,x+cos(a+0.25)*r*1.25,y+sin(a+0.25)*r*1.25,l.steel);}circle(x,y,r*0.9,l.steel);circle(x,y,r*0.55,l.danger);circle(x,y,r*0.2,l.dark);`:
      'cylinder(q.x,-q.y,0,q.r*0.95,0.2,l.steel,0,PI/2);for(let k=0;k<8;k++){let a=time*9+k*0.785;box(q.x+cos(a)*q.r,-q.y+sin(a)*q.r,0,0.3,0.3,0.16,l.steel,0,0,a);}cylinder(q.x,-q.y,0,q.r*0.5,0.3,l.danger,0,PI/2);'}}`)}${when(hazards.includes('spring'),`
    if(q.k==='spring'){${flat?`let x=seenX(q.x,0),y=seenY(0,q.y),h=q.t>0?26:14;for(let k=0;k<3;k++)line(x-14,y-k*h/3,x+14,y-(k+1)*h/3,l.steel,4);rect(x-24,y-h-8,48,10,l.accent,5);`:
      'let h=q.t>0?0.7:0.35;cylinder(q.x,-q.y+h/2,0,0.3,h,l.steel);box(q.x,-q.y+h+0.06,0,1.2,0.14,1.4,l.accent);'}}`)}
  }`)}
  for(let q of s.prizes)if(q.on&&${near})stand(s.forms[s.prize.form],q.x,q.y+0.08*sin(time*4+q.x),0.44,s.prize.a,s.prize.b,1,-PI/2,0,${flat?9:7});${when(spec.foes.length,`
  for(let q of s.foes)if(!q.off&&${near}){
    let z=s.kinds[q.n],warn=z.kind==='charger'&&q.act>33||z.kind==='shooter'&&q.t>78;
    stand(s.forms[z.form],q.x,q.y-0.7,0.7,z.a,z.b,q.face,-PI/2,warn&&s.clock%6<3?1:0,room);${when(spec.foes.some(item=>item.kind==='spiky'),flat?`
    if(z.kind==='spiky'){let x=seenX(q.x,0),y=seenY(0,q.y-1.3);for(let k=-1;k<2;k++)triangle(x+k*15-8,y+10,x+k*15+8,y+10,x+k*15,y-12,l.steel);}`:`
    if(z.kind==='spiky')for(let k=-1;k<2;k++)cone(q.x+k*0.4,-q.y+1.55,0,0.14,0.5,l.steel);`)}
  }`)}${when(boss,`
  let c=s.chief;
  if(c&&c.hp>0){
    let warn=${boss?.act==='charge'?'c.act===1':boss?.act==='jump'?'c.act===0&&c.t>30':'c.act===1'};
    stand(s.forms[s.chiefBody.form],c.x+(warn?sin(s.clock*2)*0.08:0),c.y-1.45,1.4,s.chiefBody.a,s.chiefBody.b,c.face,-PI/2,c.safe>0&&s.clock%6<3||warn&&s.clock%8<3?1:0,20);
    if(c.act===3)tag('✶ ✶ ✶',c.x,c.y-3.3,22,l.accent);
  }`)}
  for(let q of s.shots)orb(q.x,q.y,0.24,l.accent);
  for(let q of s.balls){orb(q.x,q.y,0.3,l.danger);}${when(crew,`
  for(let p of s.team){
  if(p.out||abs(p.x-s.cx)>14||abs(p.y-s.cy)>9)continue;
  if(s.phase===1)tag(p.id===s.p.id?'▼':'P'+(p.id+1),p.x,p.y-1.75,p.id===s.p.id?15:17,s.hues[p.id]);`)}
  if(p.safe%8<5||s.phase!==1){
    let lean=p.on?0.05*abs(sin(p.run*3)):0;
    stand(s.forms[s.hero.form],p.x,p.y-0.7-lean,0.7,${crew?'p.a9,p.b9':'s.hero.a,s.hero.b'},p.face,-PI/2,p.stun>0?1:0,20);
  }
  if(p.ward>0&&(p.ward>40||s.clock%8<4))ring(p.x,p.y-0.65,1.15+0.05*sin(time*9),l.good);
  if(p.fast>0&&abs(p.vx)>0.1)for(let k=1;k<4;k++)beam(p.x-p.face*(0.5+k*0.3),p.y-0.3*k,p.x-p.face*(0.9+k*0.4),p.y-0.3*k,l.accent,4);${when(act==='swing',`
  if(p.swing>0){let a=(8-p.swing)*0.3-1.2;for(let k=0;k<4;k++)beam(p.x+p.face*cos(a-k*0.2)*0.7,p.y-0.7+sin(a-k*0.2)*0.7,p.x+p.face*cos(a-k*0.2)*1.8,p.y-0.7+sin(a-k*0.2)*1.8,k?l.accent:l.pale,9-k*2);}`)}${when(crew,'\n  }')}
  ownDraw();
  sparks();${when(goal==='climb',`
  flood();`)}
}`
}

function panelModule(spec:PlatformSpec,crew:number){
  const {goal,twist,act:{act},boss}=spec,collect=goal==='collect'
  const button=twist.rule.on==='button'||!!twist.code?.step.some(line=>line.includes('s.push'))
  const how=`${goal==='run'?"''":"'← → '+s.w.move+' · '"}+'Space '+s.w.jump${act==='none'?'':"+' · E '+s.actName"}${button?"+' · '+s.w.own":''}`
  return `// Readouts, the title and the end.
function panel(){
  let l=s.look;
  if(s.phase===0){titleCard();return;}
  rect(14,12,232,${act==='none'?108:146},l.panel,18);
  text('♥ '+s.hp,28,42,26,s.hp>1?l.good:l.danger,'left');
  text(${collect?"s.got+' / '+s.count":"'✦ '+s.all"},232,42,24,l.accent,'right');
  ${act==='none'?'':"gauge(28,78,204,s.fuel,s.actName,l.accent,s.fuel>=1);"}
  gauge(28,${act==='none'?84:118},204,s.tw.fill,${quote(twist.name)},l.good,s.tw.fill>=1);
  let c=floor(s.left/30);
  rect(412,12,136,44,l.panel,16);text(floor(c/60)+':'+(c%60<10?'0':'')+c%60,480,36,26,s.left<450&&s.clock%30<15?l.danger:l.ink);
  // How far the exit is.
  let n=s.levels[s.level].way.length;
  rect(752,12,196,56,l.panel,18);
  text(s.w.level+' '+(s.level+1)+' / '+s.levels.length,850,32,18,l.ink);
  rect(768,48,164,8,l.dark,4);rect(768,48,max(8,164*s.way/n),8,l.accent,4);${when(boss,`
  let q=s.chief;
  if(q&&q.on&&q.hp>0){text(s.chiefBody.name,480,498,18,l.ink);rect(300,512,360,14,l.panel,7);rect(303,515,max(6,354*q.hp/s.bossHp),8,l.danger,4);}`)}
  toast(92);${when(crew,'\n  mates();')}
  if(s.gate>0){let a=s.gate>20?(40-s.gate)/20:s.gate/20;rect(0,0,960,540*a*0.52,l.deep);rect(0,540-540*a*0.52,960,540*a*0.52,l.deep);}
  if(s.phase===2)endCard(s.w.level+' '+(s.level+1)+' / '+s.levels.length);
}
${cardSource(spec,how)}${when(crew,'\n'+matesSource("'♥'+q.mine.hp"))}`
}
export const viewModules=(spec:PlatformSpec,crew=0)=>[
  {id:'places',source:placesModule(spec,crew)},{id:'ground',source:groundModule(spec)},
  {id:'scene',source:sceneModule(spec,crew)},{id:'panel',source:panelModule(spec,crew)}]
