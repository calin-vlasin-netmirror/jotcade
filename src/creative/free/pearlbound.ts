import type {CreativeProject} from '../types'

// Self-contained Studio source. All gameplay, scenery and feedback travel in
// the exported game. Tests run from the same spawn as the public player.
const systems=[
  {
    id:'course',label:'Swim towards a tap or steer with arrows',dependsOn:[],
    source:`s.dx=i.right-i.left;
s.dy=i.down-i.up;
s.boostTap=i.tap&&i.x>=727&&i.y>=452;
if(s.dx||s.dy)s.auto=false;
else if(i.tap&&!s.boostTap){
  s.tx=clamp(i.x,47,913);
  s.ty=clamp(i.y,99,431);
  if(abs(i.x-480)<114&&i.y<142){s.tx=480;s.ty=105;}
  for(let p of s.beds){
    if(!p.empty&&hypot(i.x-p.x,i.y-p.y)<67){s.tx=p.x;s.ty=p.y;}
  }
  s.auto=true;
}
if(s.auto){
  s.dx=s.tx-s.x;s.dy=s.ty-s.y;
  if(hypot(s.dx,s.dy)<8){s.auto=false;s.dx=0;s.dy=0;}
}
if(s.dx||s.dy)s.active=true;`,
  },
  {
    id:'boost',label:'Boost',dependsOn:['course'],
    source:`if(i.pressA||s.boostTap){
  if(cooldown(s.clock,'dash',s.boostRechargeTicks)){
    s.rush=tick+24;
    sound('spark');
  }else message('Boost recharging',24);
}`,
  },
  {
    id:'tide',label:'Ride the changing current between the coral shelves',dependsOn:['boost'],
    source:`if(s.active){
  s.dive++;
  s.air=max(0,s.air-1);
}
let drift=s.currentSpeed*cos(s.dive*.025);
s.drift=drift;
let factor=clamp(1-abs(s.y-278)/64,0,1);
let speed=tick<s.rush?11.5:s.swimSpeed;
let m=max(s.auto?37:1,hypot(s.dx,s.dy));
s.vx=.54*s.vx+.46*(s.dx*speed/m+drift*factor);
s.vy=.54*s.vy+.46*s.dy*speed/m;
s.x=clamp(s.x+s.vx,47,913);
s.y=clamp(s.y+s.vy,99,431);
s.roll=.72*s.roll+.28*clamp(s.vx/9,-1,1);
if(tick%2===0){
  s.trail.unshift({x:s.x,y:s.y});
  if(s.trail.length>14)s.trail.pop();
}`,
  },
  {
    id:'bloom',label:'Boost through jellyfish to avoid losing four seconds of air',dependsOn:['tide'],
    source:`for(let j of s.jellies){
  let q=s.dive*.038+j.phase;
  j.x=j.h+sin(q)*80;j.y=262-52*cos(2*q);
  if(tick<j.hide||tick<s.guard||hypot(s.x-j.x,s.y-j.y)>42)continue;
  j.hide=tick+48;
  if(tick<s.rush){
    s.points+=60;
    message('Clean pass!   +60',27);
    spray(j.x,j.y,'#7efffa');
    sound('glass');
  }else{
    s.air=max(0,s.air-120);
    s.guard=tick+53;
    message('Sting!   -4s air',33);
    spray(s.x,s.y,'#ff5c96');
    sound('hit');
  }
}`,
  },
  {
    id:'strand',label:'Carry up to three pearls in a chain',dependsOn:['bloom'],
    source:`for(let p of s.beds){
  if(p.empty||hypot(p.x-s.x,p.y-s.y)>43)continue;
  if(!exchange(s.bag,{slot:1},{pearl:1})){message('Full chain!  Return to the boat',23);continue;}
  p.empty=true;p.taken=tick;
  s.points+=s.pearlPoints;
  spray(p.x,p.y,'#ffed96');
  s.tipUntil=0;
  sound('coin');
}`,
  },
  {
    id:'landing',label:'Deliver to the boat for a chain bonus and fresh air',dependsOn:['strand'],
    source:`let n=s.bag.pearl;
if(n>0&&hypot(s.x-480,s.y-98)<60&&exchange(s.bag,{pearl:n},{slot:n})){
  let prize=s.deliveryPoints*n+50*n*(n-1);
  s.points+=prize;
  s.home+=n;
  s.air=min(s.capacity,s.air+90*n);
  s.arrival=tick;
  message((n===3?'Triple chain! ':n===2?'Double chain! ':'Delivered! ')+'  +'+prize,41);
  spray(480,106,'#a2f8ff');
  sound('power');
}`,
  },
  {
    id:'surfacing',label:'Bring back five pearls before air runs out',dependsOn:['landing'],
    source:`if(s.home===5){
  s.points+=floor(s.air/5)+floor(max(0,s.capacity-s.dive)/3);
  sound('win');win();
}else if(s.air===0){
  sound('alarm');lose();
}
score(s.points);`,
  },
]

const tests=[
  {actions:'wait 90',field:'s.air',op:'eq',value:900},
  {actions:'a;wait;a',field:'s.rush',op:'eq',value:25},
  {actions:'down 29;up 43',field:'s.home',op:'eq',value:1},
  {actions:'tap 160 155;wait 48;tap 216 389;wait 40;tap 480 401;wait 42;tap 480 100;wait 48;tap 744 389;wait 59;tap 800 155;wait 40;tap 480 100;wait 51',field:'won',op:'eq',value:1},
]
const graph={systems:systems.map(({id,label,dependsOn})=>({id,label,dependsOn})),tests}

export const pearlbound:CreativeProject={
  version:1,format:'2d',audio:'no-music',title:'Pearlbound',
  objective:'Tap a pearl or steer with arrows. Bring all five to the boat before air runs out. Carry up to three for a bonus. Tap Boost or press Space to dash through jellyfish.',
  memory:'A diver in a luminous coral bay with an old brass trawler. Carry up to three pearls at once. Five deliveries win. Air drains from the first move, jellyfish steal 4s and each pearl returned restores 3s. Boost grants 0.8s of speed and protection, then recharges. Tide flows across the middle.',
  scenes:[],scripts:[
    {id:'init',source:`s.active=false;s.auto=false;s.dx=0;s.dy=0;
// @tune swimSpeed 4 10 0.1
// @tune currentSpeed 0 3 0.05
// @tune boostRechargeTicks 30 150 6
// @tune pearlPoints 0 250 10
// @tune deliveryPoints 0 500 25
s.swimSpeed=7.6;s.currentSpeed=1.25;s.boostRechargeTicks=72;
s.pearlPoints=50;s.deliveryPoints=150;
s.x=480;s.y=198;s.vx=0;s.vy=0;s.roll=0;s.tx=480;s.ty=198;
s.capacity=900;s.air=s.capacity;s.points=0;s.dive=0;s.drift=1.25;
s.home=0;s.bag={slot:3,pearl:0};s.clock={};
s.boostTap=false;s.rush=0;s.guard=0;s.arrival=-100;
s.tip='';s.tipUntil=0;s.bx=0;s.by=0;s.color='#ffca71';s.pop=-90;
s.trail=[];s.beds=[];s.jellies=[];
for(let side of [-1,1]){
  s.beds.push({x:480+side*320,y:155,empty:false,taken:-100});
  s.beds.push({x:480+side*264,y:389,empty:false,taken:-100});
  s.jellies.push({h:480+side*173,x:480+side*173,y:210,phase:side<0?-.59:.93,hide:0});
}
s.beds.push({x:480,y:401,empty:false,taken:-100});
for(let n=0;n<14;n++)s.trail.push({x:480,y:198});`},
    {id:'update',source:['// @jotcade-composition-v1 '+JSON.stringify(graph),...systems.map(v=>'step_'+v.id+'();')].join('\n')},
    {id:'draw',source:`backdrop('reef');
currents();
reefEdge();
trawler();
for(let p of s.beds)clam(p);
for(let j of s.jellies)if(j.hide<=tick)jelly(j);
if(s.auto)destination();
diver();
foam();
panel();`},
    ...systems.map(({id,source})=>({id,source:'function step_'+id+'(){\n'+source+'\n}'})),
    {id:'signals',source:`function message(lineText,ticks){s.tip=lineText;s.tipUntil=tick+ticks;}
function spray(x,y,tint){s.bx=x;s.by=y;s.color=tint;s.pop=tick;}`},
    {id:'seascape',source:`function glitter(x,y,r){
  circle(x,y,r*1.4,'#fff6991e');
  line(x,y-r,x,y+r,'#fff7c5',2.3);
  line(x-r*.68,y,x+r*.68,y,'#ffffff',2);
  circle(x,y,r*.32,'#ffffff');
}
function currents(){
  let a=24*sin(time*.45);
  triangle(352+a,0,402+a,0,675,412,'#a3fff10c');
  triangle(511-a,0,533-a,0,247,506,'#a3fff110');
  triangle(318+a,0,322+a,0,625,499,'#a3fff10d');
  for(let k=0;k<7;k++){
    let u=(70*k+time*21)%548;
    circle(60+k*137+17*sin(u*.043+k),523-u,1+k%3,'#dafffa80');
  }
  for(let k=0;k<3;k++){
    let dx=(time*35+47*k)%1150;
    sprite('fish',1020-dx,336+18*sin(k+time*1.46),k===1?36:25,k===1?'#ff863c':'#ffe664',-1.57+.18*cos(time+k));
  }
  for(let n=0;n<9;n++){
    let x=n*119-28+75*sin(s.dive*.025);
    let y=275+8*sin(n*2+time*2);
    let d=s.drift*9;
    line(x-d,y,x+d,y,'#85f5ef72',2);
    line(x+d*.36,y-5,x+d,y,'#85f5ef72',2);
    line(x+d*.36,y+5,x+d,y,'#85f5ef72',2);
  }
}
function reefEdge(){
  for(let side of [-1,1]){
    let x=480+464*side;
    sprite('coral',x,365,165,'#d54174',-side*.22);
    sprite('coral',x-side*42,419,147,'#ff905e',side*.28);
    sprite('coral',x-side*95,466,128,'#bc40b1',-side*.27);
    sprite('coral',x-side*205,519,128,'#417ad0',side*.12);
    sprite('coral',x-side*262,505,77,'#ff5577',-side*.19);
    for(let k=0;k<4;k++){
      let r=30+k*3;
      let u=x-side*58*k;
      let v=479+r*.45+22*sin(2*k);
      circle(u,v,r+5,'#1b5a78');
      circle(u-5,v+8,r+8,'#0c284d');
      circle(u,v+25,r+7,'#081838');
    }
  }
}
function foam(){
  let q=(tick-s.pop)/24;
  if(q>=1)return;
  for(let k=0;k<14;k++){
    let t=2.4*k;
    let dist=(47+8*(k%6))*(2*q-q*q);
    let x=s.bx+cos(t)*dist;
    let y=s.by+sin(t)*dist-20*q;
    circle(x,y,(k%3+3)*(1-q),s.color);
  }
}
function destination(){
  let r=14+28*(tick%24)/24;
  for(let j=0;j<4;j++){
    let a=j*PI/2;
    line(s.tx+cos(a)*r,s.ty+sin(a)*r,s.tx+cos(a)*(r+7),s.ty+sin(a)*(r+7),'#cefffcaa',4);
  }
}`},
    {id:'vessel',source:`function trawler(){
  let y=82+3*sin(time*2.16);
  let bow=438+sin(time*1.3)*3;
  let lit=s.bag.pearl>0;
  // A searchlight below the winch, bright while returning.
  triangle(466,y,495,y,577,229,lit?'#ffc84327':'#8bffe917');
  triangle(466,y,577,229,390,229,lit?'#ffc84320':'#8bffe911');
  circle(480,y,105,lit?'#ffe86918':'#b2f7ff10');
  circle(480,y,78,lit?'#ffe86920':'#b2f7ff15');
  for(let k=0;k<4;k++){
    let x=480+10*sin(time*2.3+k*2.4);
    let d=60-10*k;
    line(x-d,y+15+7*k,x+d,y+15+7*k,'#d9fff66c',k===0?4:2);
  }
  // Radio mast, rigging, pennant and striped stack.
  line(433,y-64,404,y-10,'#233a52',2);
  line(433,y-64,500,y-29,'#233a52',2);
  line(433,y,433,y-69,'#0f3045',5);
  line(433,y-4,433,y-68,'#ffda73',2.5);
  triangle(433,y-66,433,y-49,bow-37,y-55+4*sin(time*6),'#ff3955');
  circle(433,y-68,4,'#fff1a4');
  rect(508,y-56,21,46,'#162848',3);
  rect(511,y-52,15,36,'#ff7956',2);
  rect(511,y-36,15,7,'#ffe0b2');
  rect(506,y-58,25,8,'#18273b',3);
  for(let n=0;n<3;n++){
    let k=(time*12+n*14)%42;
    circle(518+k*.68,y-59-k,3+k*.19,'#e0fff24e');
  }
  // Wheelhouse and amber windows.
  rect(448,y-42,61,34,'#1c2d46',5);
  rect(451,y-39,55,31,'#ffe6ae',4);
  rect(445,y-47,68,10,'#192744',5);
  rect(448,y-47,62,5,'#f25241',3);
  for(let k=0;k<3;k++){
    rect(455+16*k,y-35,14,15,'#1c3e51',3);
    rect(457+16*k,y-33,10,11,lit?'#ffad1f':'#5cc7db',2);
    rect(457+16*k,y-33,10,5,lit?'#ffe987':'#a9fbff',2);
  }
  // Curved red hull.
  triangle(389,y-25,570,y-17,435,y+13,'#152645');
  triangle(570,y-17,541,y+12,434,y+13,'#152645');
  rect(421,y-15,125,27,'#152645',6);
  triangle(397,y-20,561,y-14,436,y+10,'#e94238');
  triangle(561,y-14,538,y+8,434,y+10,'#b93240');
  rect(429,y-12,111,16,'#ec553b');
  line(401,y-19,563,y-15,'#ffe3a2',5);
  line(433,y+6,538,y+6,'#1f4162',4);
  for(let k=0;k<3;k++){
    circle(440+42*k,y-6,8,'#1a2639');
    circle(440+42*k,y-6,4.5,'#82dcdd');
  }
  circle(500,y-7,10,'#fdf3dd');
  circle(500,y-7,6,'#ff442d');
  circle(500,y-7,3,'#192b44');
  for(let k=0;k<7;k++){
    let x=401+k*26;
    circle(x,y+11+3*cos(time*3.4+k),3+2*(k%2),'#befffaba');
  }
  if(lit){
    let yy=y+50+5*sin(time*6);
    line(470,yy,480,yy-10,'#ffea68',6);
    line(490,yy,480,yy-10,'#ffea68',6);
  }
  if(tick-s.arrival<30)glitter(480,y-52,10+sin(time*21)*3);
}`},
    {id:'nacre',source:`function pearl(x,y,z){
  circle(x,y,z*1.85,'#ffe99622');
  circle(x,y,z*1.33,'#fffac445');
  circle(x,y,z+2,'#4e345f');
  circle(x,y,z,'#ffc373');
  circle(x,y-z*.14,z*.86,'#ffeab0');
  circle(x+z*.12,y+z*.04,z*.73,'#fffdf7');
  circle(x-z*.32,y-z*.42,z*.27,'#ffffff');
}
function clam(p){
  let x=p.x;let y=p.y;
  if(p.empty){
    sprite('rock',x,y+20,68,'#385983');
    line(x-13,y+8,x-6,y+15,'#92fff0',5);
    line(x-6,y+15,x+10,y-1,'#92fff0',5);
    return;
  }
  let t=x*.01+time*2.1;
  circle(x,y+6,61,'#ffb1ed0e');
  circle(x,y+6,50,'#ffaaef18');
  // Fluted violet scallop, open for collection.
  triangle(x-48,y+2,x+48,y+2,x,y+40,'#28204e');
  for(let n=-2;n<=2;n++){
    let u=x+n*16;
    let v=y-11+n*n*3;
    line(x,y+21,u,v,'#321f4f',30);
    circle(u,v,13,'#f4a3e5');
    line(x,y+21,u,v+4,'#b35ed3',22);
    line(x,y+21,u,v+2,'#ffbfdf',4);
  }
  line(x-40,y+15,x+40,y+15,'#271d50',18);
  line(x-38,y+15,x+38,y+15,'#722c80',12);
  line(x-31,y+15,x+31,y+15,'#3b204c',7);
  let b=y-4+3*cos(t);
  pearl(x,b,19);
  line(x-36,y+21,x+36,y+21,'#2c1d4c',10);
  line(x-27,y+27,x+27,y+27,'#281944',10);
  line(x-14,y+33,x+14,y+33,'#281944',10);
  line(x-20,y+29,x+20,y+29,'#8a50ad',8);
  line(x-32,y+25,x+32,y+25,'#e883bb',8);
  line(x-38,y+20,x+38,y+20,'#ffdcdf',6);
  glitter(x+18+4*sin(t),b-28,7+3*sin(1.9*t));
}`},
    {id:'stingers',source:`function jelly(j){
  let x=j.x;let y=j.y;
  let t=5*time+j.phase;
  let r=26+2*cos(t);
  circle(x,y,r+22,'#ff559920');
  circle(x,y,r+11,'#ff5e9342');
  for(let n=-1;n<=1;n++){
    let u=x+n*17;
    let d=8*sin(t+n);
    let e=11*cos(t+n);
    let v=y+42-8*abs(n)+5*cos(t+n);
    line(u,y,u+d,y+19,'#371f55',8);
    line(u+d,y+19,u+e,v,'#371f55',7);
    line(u,y,u+d,y+19,'#fa68b7',5);
    line(u+d,y+19,u+e,v,'#ff91a0',4);
    circle(u+e,v,4,'#ffe29d');
  }
  circle(x,y-4,r+3,'#301947');
  circle(x,y-5,r,'#d32365');
  circle(x,y-10,r-5,'#fb5167');
  circle(x-8,y-18,7,'#ffb5a6');
  circle(x-10,y-19,3,'#fff4b2');
  for(let k=-2;k<=2;k++){
    let u=x+k*11;
    let v=y+11-abs(k)*2+cos(t+k)*1.65;
    circle(u,v,8.4,'#341c51');
  }
  for(let k=-2;k<=2;k++){
    let u=x+k*11;
    let v=y+11-abs(k)*2+cos(t+k)*1.65;
    circle(u,v-2,6.5,'#ff7695');
    circle(u+1,v+1,2.5,'#ffe5b0');
  }
  for(let side of [-1,1]){
    let u=x+side*10;
    circle(u,y-5,6,'#421733');
    circle(u+side*1,y-6,2.5,'#fffdd0');
    line(u-4*side,y-10,u+6*side,y-14,'#531d39',3);
  }
}`},
    {id:'suit',source:`function diver(){
  let x=s.x;let y=s.y+3*sin(time*3.1);
  let powered=tick<s.rush;
  if(s.guard>tick)circle(x,y,56,'#ff305544');
  if(powered){
    circle(x,y,58,'#a4f8ff30');
    circle(x,y,50,'#aaffea48');
    for(let n=1;n<s.trail.length;n+=2){
      let dot=s.trail[n];
      circle(dot.x,dot.y,24-n,'#74e4f43d');
    }
  }
  // A visible pearl strand follows the dive and fans out at rest.
  for(let k=s.bag.pearl-1;k>=0;k--){
    let a=s.trail[5+k*4];
    let t=time*2.2+k*.5;
    let q=(k-1)*.59+sin(t)*.06;
    let u=a.x+sin(q)*54;
    let v=a.y+cos(q)*51+4*cos(t);
    line(x,y+8,u,v,'#fee1a9ad',2.3);
    pearl(u,v,11);
  }
  circle(x,y,52,'#4bd6f415');
  circle(x,y,43,'#5adfff21');
  sprite('diver',x,y,tick<s.rush?104:94,s.guard>tick&&tick%6<3?'#ffa393':'#ff9c19',s.roll*.91+.08*sin(time*2.25));
  for(let n=0;n<4;n++){
    let d=(time*34+n*22)%88;
    let u=x-25+20*s.roll+10*sin(time*3+d*.12);
    let v=y-18-d;
    let r=2+n*.84;
    circle(u,v,r,'#adfafb66');
    circle(u-1,v-1,r*.44,'#d3fdfd');
  }
}`},
    {id:'instruments',source:`function panel(){
  let air=s.air/s.capacity;
  let warning=air<.25;
  let tint=warning?'#ff796f':'#69f8ef';
  let full=s.bag.pearl===3;
  // Compact top gauges, clear of the surface boat.
  rect(17,16,263,61,'#041432e8',25);
  circle(49,46,19,'#183e5c');
  circle(49,46,13,tint);
  circle(45,42,5,'#ffffffff');
  let sec=ceil(s.air/30);
  text(sec+'s',101,45,26,'#f4fffb');
  rect(143,37,119,17,'#1f4058',8);
  if(s.air>0)rect(143,37,119*air,17,tint,8);
  for(let k=1;k<4;k++)line(143+k*29,38,143+k*29,53,'#0828448c',2);
  rect(686,16,256,61,'#041432e8',25);
  for(let k=0;k<5;k++){
    let x=714+31*k;
    circle(x,46,12,'#4a7186');
    circle(x,46,9,'#102e4a');
    if(k<s.home)pearl(x,46,10);
    else if(k<s.home+s.bag.pearl)circle(x,46,6,'#ffe791');
  }
  text(s.home+' / 5',894,46,25,'#fff7d1');
  let lineText='Tap a pearl or use arrows to dive';
  if(s.active){
    lineText='Collect up to 3 pearls per dive';
    if(s.bag.pearl>0)lineText=full?'Full chain!   Return to the boat':s.bag.pearl+' aboard    •    Swim back to the boat';
    if(s.bag.pearl+s.home===5)lineText='Last pearls!   Return to the boat';
    if(tick<s.tipUntil)lineText=s.tip;
    if(warning)lineText='Low air!   Deliver pearls for more';
    if(s.air===0)lineText='Out of air';
    if(s.home===5)lineText='All pearls safely aboard!';
  }
  rect(17,466,597,57,'#03132ceb',20);
  text(lineText,315,494,24,warning?'#ffbd8c':'#f8feff');
  let wait=ticksLeft(s.clock,'dash');
  rect(735,461,207,64,'#081737',22);
  rect(738,463,201,57,wait?'#174460':'#82ffdf',20);
  if(wait)rect(756,508,162*(1-wait/s.boostRechargeTicks),4,'#97faeb',2);
  let color=wait?'#b4fff3':'#103351';
  for(let n=0;n<2;n++){
    let u=768+n*13;
    line(u,480,u+10,490,color,4.5);
    line(u+10,490,u,500,color,4.5);
  }
  text(tick<s.rush?'Dash!':wait?'Wait '+ceil(wait/30):'Boost',859,490,26,color);
}`},
  ],
}
