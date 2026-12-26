import type {CreativeProject} from '../types'
import {backdropKinds} from './api'

export const shipPaints={Amber:'#ffb025',Lagoon:'#16e8c2',Rose:'#ff5483',Lilac:'#a379ff',Pearl:'#f8fdff'} as const
export const timeLimits=[30,45,60,90] as const
export const recharges=[2,4,6] as const
export type Flight={
  theme:typeof backdropKinds[number]; paint:keyof typeof shipPaints
  duration:typeof timeLimits[number]; recharge:typeof recharges[number]
}
export const standardFlight:Flight={theme:'aurora',paint:'Amber',duration:60,recharge:4}

export function validFlight(data:unknown):data is Flight{
  if(!data||typeof data!=='object')return false
  const options=data as Flight
  return backdropKinds.includes(options.theme)&&typeof options.paint==='string'&&Object.hasOwn(shipPaints,options.paint)&&
    timeLimits.includes(options.duration)&&recharges.includes(options.recharge)
}

export function northlight(flight:Flight):CreativeProject{
  if(!validFlight(flight))throw Error('Unknown flight settings')
  const {theme,paint,duration,recharge}=flight

// All rules live in editable project modules. The serialized graph is the
// same one that Studio's composition editor reads back from AI projects.
const systems=[
  {
    id:'helm',label:'Steer the airship or tap a destination',dependsOn:[],
    source:`let dx=i.right-i.left;
let dz=i.down-i.up;
s.shieldTap=i.tap&&i.x>=741&&i.y>=453;
if(dx||dz)s.autopilot=false;
else if(i.tap&&!s.shieldTap){
  // Invert the perspective projection at flight height, then snap to
  // nearby lamps so a tap on their flames or on the tower also works.
  let v=i.y-270;
  let z=25*v/(.6*s.lens+.8*v);
  s.tx=clamp((i.x-480)*(25-.8*z)/s.lens,-7.5,7.5);
  s.tz=clamp(z,-5.7,5);
  if(abs(i.x-480)<85&&i.y>45&&i.y<314){s.tx=0;s.tz=0;}
  for(let p of s.islets){
    let k=s.lens/(25-.8*p.z);
    if(hypot(i.x-480-k*p.x,i.y-270-k*.6*p.z)<55){s.tx=p.x;s.tz=p.z;}
  }
  // The rear of the tower is impassable. Store the waypoints on tap,
  // so movement around a corner cannot flip the route on the next tick.
  if(abs(s.tx)<2.45)s.tz=max(0,s.tz);
  let from=s.x<0?-1:1;let to=s.tx<0?-1:1;
  s.route=[];
  if(s.z<-.24&&from*s.tx<2.45)s.route.push({x:from*2.88,z:0});
  if(s.tz<-.24&&to*s.x<2.45)s.route.push({x:to*2.88,z:0});
  s.route.push({x:s.tx,z:s.tz});
  s.autopilot=true;
}
if(s.autopilot){
  dx=s.route[0].x-s.x;dz=s.route[0].z-s.z;
  if(hypot(dx,dz)<.27){
    s.route.shift();
    s.autopilot=s.route.length>0;dx=0;dz=0;
  }
}
let m=max(.42,hypot(dx,dz));
if(!s.flying&&(dx||dz)){s.flying=true;startTimer(s.clock,'night',s.duration);}
s.vx=.63*s.vx+.37*dx*s.flightSpeed/m;
s.vz=.63*s.vz+.37*dz*s.flightSpeed/m;
s.x=clamp(s.x+s.vx,-7.5,7.5);
s.z=clamp(s.z+s.vz,-5.7,5);
if(abs(s.x)<2.45&&s.z<-.55){
  if(abs(s.x-s.vx)>=2.45){s.x=s.x<0?-2.45:2.45;s.vx=0;}
  else {s.z=-.55;s.vz=0;}
}
if(dx||dz){
  let turn=atan2(-dx,-dz)-s.yaw;
  s.bank=clamp(atan2(sin(turn),cos(turn)),-1,1);
  s.yaw+=s.bank*.34;
}else s.bank*=.8;
if(tick%2===0){
  s.wake.unshift({x:s.x,z:s.z});
  if(s.wake.length>6)s.wake.pop();
}`,
  },
  {
    id:'ward',label:'Shield',dependsOn:['helm'],
    source:`if(i.pressA||s.shieldTap){
  if(cooldown(s.clock,'shield',s.recharge)){
    s.ward=tick+42;
    sound('spark');
  }else{notice('Shield recharging',25);}
}`,
  },
  {
    id:'squalls',label:'Sweep the skyways and deflect mines while shielded',dependsOn:['ward'],
    source:`if(s.flying)s.flight++;
for(let mine of s.mines){
  let t=s.flight/30;
  let phase=mine.side<0?0:PI*.83;
  mine.z=4.45*sin(t*1.48+phase)-.45;
  mine.x=mine.side*(3.82+.98*cos(t*2.96+phase));
  if(tick<mine.clear||tick<s.recover||hypot(s.x-mine.x,s.z-mine.z)>.99)continue;
  mine.clear=tick+55;
  if(tick<s.ward){
    s.deflected++;s.blast=time;s.bx=mine.x;s.bz=mine.z;
    sound('glass');
  }else{
    s.hearts--;
    s.recover=tick+55;
    notice('Storm hit!  Use your shield',35);
    sound('hit');
  }
}`,
  },
  {
    id:'salvage',label:'Collect one sunstone per island with space for two aboard',dependsOn:['squalls'],
    source:`if(s.hearts>0)for(let p of s.islets){
  if(p.empty||hypot(s.x-p.x,s.z-p.z)>1.05)continue;
  if(!exchange(s.bag,{slot:1},{stone:1})){notice('Hold full!  Fly to the lighthouse',24);continue;}
  p.empty=true;p.lit=time;
  s.tipUntil=0;
  sound('coin');
}`,
  },
  {
    id:'beacon',label:'Unload at the pier and light the tower one lens at a time',dependsOn:['salvage'],
    source:`if(s.hearts>0&&hypot(s.x,s.z)<1.28){
  let amount=s.bag.stone;
  if(amount>0&&exchange(s.bag,{stone:amount},{slot:amount})){
    s.lights+=amount;s.deposit=time;
    notice('Beacon charged!  '+s.lights+' / 4',30);
    sound('power');
  }
}`,
  },
  {
    id:'rescue',label:'Relight all four lenses before nightfall with an intact ship',dependsOn:['beacon'],
    source:`let points=s.lights*250+s.bag.stone*50+s.deflected*s.deflectionPoints;
s.remaining=s.flying?ticksLeft(s.clock,'night'):s.duration;
if(s.lights===4){
  points+=s.hearts*s.heartPoints+floor(s.remaining/3);
  sound('win');win();
}else if(s.hearts===0||timerExpired(s.clock,'night'))lose();
score(points);`,
  },
]

const tests=[
  {actions:'right 42',field:'s.bag.stone',op:'eq',value:1},
  {actions:'a;wait;a',field:'s.ward',op:'eq',value:43},
  {actions:'right 42;up 64;down 64;left 82',field:'s.islets[0].empty',op:'eq',value:0},
  {actions:'right 42;up 64;down 34;left 42;left 42;up 34;down 64;up 30;right 42',field:'won',op:'eq',value:1},
]
const graph={systems:systems.map(({id,label,dependsOn})=>({id,label,dependsOn})),tests}

return {
  version:1,format:'3d',audio:'no-music',title:'Northlight Keeper',
  objective:'Fly with arrows or tap a destination. Carry two gold crystals at a time to the lighthouse. Press Space or tap Shield to deflect mines. Deliver all four before nightfall.',
  memory:`A tiny ${paint.toLowerCase()} airship supplies a floating lighthouse. The backdrop is ${theme}. One sunstone per island, two slots, three lives, ${duration}s from first movement. The shield lasts 1.4s and recharges in ${recharge}s. Win by delivering all four. Award bonuses for deflecting storms and a quick, clean flight.`,
  scenes:[],scripts:[
    {id:'init',source:`s.x=0;s.z=4.35;s.vx=0;s.vz=0;s.yaw=.48;s.bank=0;
// @tune flightSpeed 0.1 0.22 0.01
// @tune heartPoints 0 300 10
// @tune deflectionPoints 0 200 10
s.flightSpeed=0.15;s.heartPoints=100;s.deflectionPoints=30;
s.lens=270/tan(PI/12);
s.autopilot=false;s.route=[];s.tx=0;s.tz=0;s.flying=false;s.flight=0;
s.clock={};s.duration=${duration*30};s.remaining=s.duration;s.recharge=${recharge*30};s.paint='${shipPaints[paint]}';s.hearts=3;s.recover=0;s.ward=0;s.deflected=0;s.shieldTap=false;
s.bag={slot:2,stone:0};s.lights=0;s.deposit=-2;s.blast=-2;s.bx=0;s.bz=0;
s.wake=[];s.tip='';s.tipUntil=0;
s.islets=[];s.mines=[];
for(let side of [-1,1]){
  s.islets.push({x:6.3*side,z:4.35,empty:false,lit:-2});
  s.islets.push({x:6.9*side,z:-5.1,empty:false,lit:-2});
  s.mines.push({x:side*(side<0?4.8:2.98),z:side<0?-.45:1.815,side:side,clear:0});
}`},
    {id:'update',source:['// @jotcade-composition-v1 '+JSON.stringify(graph),...systems.map(s=>'step_'+s.id+'();')].join('\n')},
    {id:'draw',source:`backdrop('${theme}');
camera(0,16.2,20,0,1.2,0,30);
skyways();
station();
for(let p of s.islets)outpost(p);
for(let mine of s.mines)storm(mine);
if(time-s.blast<1)burst3D(s.bx,1.05,s.bz,time-s.blast,'#ff856b',1.32,9);
skiff();
panel();`},
    ...systems.map(({id,source})=>({id,source:'function step_'+id+'(){\n'+source+'\n}'})),
    {id:'signals',source:`function notice(label,span){
  s.tip=label;s.tipUntil=tick+span;
}`},
    {id:'archipelago',source:`function reef(x,z,r,seed){
  // Cliffs flare out above a column of blue quartz.
  cone(x,-1.33*r,z,.86*r,2.32*r,'#333b78',.31,PI);
  cylinder(x,-.47*r,z,.98*r,.57*r,'#455396');
  for(let j=0;j<8;j++){
    let a=j*PI/4+seed;
    let h=r*(.58+.67*rand());
    surface(j%3===1?'ice':'stone',x+r*.72*cos(a),-.16*r-h/2,z+r*.72*sin(a),.51*r,h,.54*r,
      j%3===1?'#3099bc':j%2?'#596d9a':'#3b5280',a,0,.09*sin(a));
  }
  cylinder(x,-.15*r,z,r,.26*r,'#5998bb');
  cylinder(x,-.035*r,z,r*1.02,.17*r,'#d1f6ff');
  cylinder(x,.055*r,z,r*.84,.043*r,'#9be4ea');
}
function fir(x,z,h){
  cylinder(x,h*.21,z,.065*h,h*.42,'#323457');
  cone(x,h*.41,z,.35*h,.54*h,'#174a6c');
  cone(x,h*.55,z,.305*h,.55*h,'#2c8391');
  cone(x,h*.63,z,.267*h,.56*h,'#e6faff');
  cone(x,h*.79,z,.172*h,.5*h,'#bcf4ff');
}
function falls(x,z,w){
  surface('water',x,-.86,z,w,1.93,.23,'#19cfe6');
  for(let n=0;n<4;n++){
    let f=(2.16*time+n*.913)%3.45;
    let cx=x+w*(n-1.5)/4;
    let tail=2.98+.33*sin(time*2.16+n*5)-.66*abs(n-1.5);
    line(cx,-1.74,z,cx,-tail,z,n%2?'#39c7dc':'#57e6ef',w*.24);
    line(cx,-f,z+.126,cx,-f-.32,z+.13,'#a1ffff',.045);
    sphere(cx,-tail-.53-f*.48,z+.034,.065,'#78fcff');
  }
}
function skyways(){
  for(let sign of [-1,1]){
    let x=sign<0?-13.57:14.98;
    let z=sign<0?-7.25:-8.42;
    let r=sign<0?1.96:2.48;
    cone(x,-2.5,z,r,4.86,'#293771',.52,PI);
    cylinder(x,-.32,z,r,.46,'#4d6a9c');
    cylinder(x,-.04,z,r,.14,'#b1ddee');
    falls(x+.4*sign,z+r,.74);
    fir(x+sign,z,1.62);
    fir(x+.17*sign,z+.7,1.15);
    fir(x-sign,z-.3,1.62);
    for(let n=0;n<3;n++){
      let a=n+time*.4;
      model('rock',x-sign*(1.9+n*.22),-.58-n*.48+.19*cos(a),z+1,.67-n*.14,'#5a6c92');
    }
    for(let iBird=0;iBird<3;iBird++){
      let a=time*.45+.52*iBird+sign;
      let bx=sign*(4.1+1.22*cos(a)+1.05*iBird);
      let by=1.23+.7*sin(a)-.43*iBird;
      let bz=-11+1.22*sin(a);
      let tip=by+.21*sin(a*17);
      line(bx-.34,tip,bz+.15,bx,by,bz,'#fff6df',.062);
      line(bx+.34,tip,bz+.15,bx,by,bz,'#e5f9ff',.062);
    }
    let px=sign*1.92;let py=-.68;let pz=-2.37;
    for(let j=1;j<=8;j++){
      let nextX=sign*(1.92+j*.608);
      let nextY=-.68-1.35*sin(PI*j/8);
      let nextZ=-2.37-j*.29;
      line(px,py,pz,nextX,nextY,nextZ,'#17294d',.068);
      if(j%2===0&&j<8){
        cylinder(nextX,nextY-.097,nextZ,.138,.135,'#9a4a27');
        sphere(nextX,nextY-.22,nextZ,.123,s.lights?'#fff4a3':'#ffad45');
      }
      px=nextX;py=nextY;pz=nextZ;
    }
  }
}
function outpost(p){
  let x=p.x;let z=p.z;let side=x<0?-1:1;
  let back=z<0;
  let r=back?1.92:1.49;
  let c=x+side*r*.49;
  reef(c,z,r,z);
  fir(c+side*.34*r,z-.38*r,back?2.05:1.27);
  fir(c+side*.65*r,z+.15*r,back?1.23:.81);
  if(back)falls(c,z+r,.49);
  let glow=p.empty?'#70f8fc':'#ffbc41';
  cylinder(x,.18,z,.81,.21,'#263459');
  cylinder(x,.3,z,.76,.075,glow);
  cylinder(x,.36,z,.73,.075,'#425479');
  cylinder(x,.42,z,.48,.06,'#1b2d51');
  if(!p.empty){
    let y=1.17+.14*sin(time*3.2+z);
    let a=time*1.3;
    cone(x,y-.21,z,.39,.52,'#ff940d',a,PI);
    cone(x,y+.26,z,.39,.47,'#ffe85e',a);
    surface('neon',x,y,z,.565,.072,.565,'#fffbb9',a);
    for(let j=0;j<4;j++){
      let angle=a+j*1.57;
      sphere(x+cos(angle)*.63,y+.23*sin(angle*2),z+sin(angle)*.63,.058,'#fff09d');
    }
    halo(x,y,z,46,'#ffbc3a09','#fff3941c');
    let spark=.15+.09*sin(time*4+z+x);
    line(x+.27-spark,y+.18,z+.28,x+.27+spark,y+.18,z+.28,'#ffffff',.041);
    line(x+.27,y+.18-spark*1.4,z+.28,x+.27,y+.18+spark*1.4,z+.28,'#ffffff',.041);
  }else{
    cylinder(x,.44,z,.29,.05,'#8ffaff');
    burst3D(x,1,z,time-p.lit,'#ffdb58',1.38,10);
  }
}`},
    {id:'lantern',source:`function station(){
  let z=-3.46;
  let color=s.lights>0?'#fff59a':'#76e1fa';
  reef(0,z,2.84,.14);
  falls(-1.18,z+2.65,.62);
  fir(-1.81,z-.4,2.38);
  fir(-1.93,z+.63,1.47);
  fir(-1.27,z+.49,1.22);
  fir(1.54,z-1.4,1.97);
  // Keeper's cottage and chimney.
  let x=1.54;
  surface('wood',x,.68,z,1.38,1.06,1.35,'#ae5c34');
  for(let side of [-1,1]){
    surface('metal',x+side*.42,1.35,z,1.06,.2,1.73,'#254478',0,0,-side*.57);
    box(x+side*.42,1.48,z,1.05,.105,1.66,'#e6faff',0,0,-side*.57);
    surface('neon',x+side*.35,.74,z+.68,.27,.36,.05,'#ffc34e');
  }
  surface('stone',x+.47,1.64,z,.28,.92,.32,'#433657');
  for(let n=0;n<3;n++){
    let u=(time*.38+n/3)%1;
    sphere(x+.47+.5*u,2.13+u,z,.17-.095*u,'#eef7ff');
  }
  cylinder(0,.4,z,1.17,.42,'#2b4167');
  cylinder(0,.68,z,1.05,.18,'#d8a155');
  cylinder(0,.95,z,.93,.4,'#26375c');
  for(let n=0;n<4;n++){
    cylinder(0,1.35+n*.47,z,.81-n*.054,.48,n%2?'#f8f1db':'#da343e');
  }
  surface('wood',0,.94,z+.91,.53,.94,.16,'#683e44');
  surface('neon',0,1.67,z+.77,.21,.3,.055,'#ffc854');
  cylinder(0,2.99,z,1.07,.16,'#223554');
  cylinder(0,3.11,z,1.01,.08,'#f9af55');
  for(let n=0;n<8;n++){
    let a=n*PI/4;
    let dx=.94*cos(a);let dz=.94*sin(a);
    cylinder(dx,3.31,z+dz,.033,.45,'#243c61');
    line(dx,3.52,z+dz,.94*cos(a+PI/4),3.52,z+.94*sin(a+PI/4),'#f2c469',.034);
  }
  cylinder(0,3.28,z,.66,.28,'#213559');
  cylinder(0,3.83,z,.53,.88,s.lights?'#ff9d27':'#2c829d');
  sphere(0,3.85,z,.56,color);
  for(let n=0;n<4;n++){
    let a=n*PI/2+.78;
    cylinder(.56*cos(a),3.9,z+.56*sin(a),.061,1,'#243752');
  }
  cylinder(0,4.38,z,.81,.14,'#273052');
  cone(0,4.73,z,.91,.67,'#e34438');
  sphere(0,5.09,z,.14,'#ffc348');
  line(0,5.1,z,0,5.68,z,'#d39550',.038);
  for(let j=0;j<4;j++)box(.086+j*.161,5.54+.046*sin(j-time*4),z,.18,.22-j*.031,.053,'#ff5a3c');
  if(s.lights>0){
    let angle=1.72*time;
    for(let n=0;n<s.lights;n++){
      let a=angle+n*PI/2;
      line(0,3.86,z,1.74*cos(a),3.86,z+1.74*sin(a),'#fff391',.068);
    }
    halo(0,3.85,z,124,'#ffcc480c','#fff78925');
  }else halo(0,3.85,z,46,'#54ceff05','#96faff0a');
  burst3D(0,3.9,z,time-s.deposit,'#fff59a',2.3,12);
  // The open dock with four signal lenses.
  surface('wood',0,.16,-1,1.31,.16,2.16,'#ad6238');
  cylinder(0,.16,0,1.27,.29,'#1f3456');
  cylinder(0,.34,0,1.22,.09,'#74fafa');
  cylinder(0,.4,0,1.11,.13,'#2d5472');
  for(let j=0;j<4;j++){
    let a=.78+j*PI/2;
    let x=cos(a);let z=sin(a);
    cylinder(x,.47,z,.122,.49,'#1c3050');
    sphere(x,.78,z,.127,j<s.lights?'#ffbf46':'#8afffd');
  }
  for(let side of [-1,1]){
    line(side*.55,.49,.27,0,.49,-.2,'#83fcff',.107);
    if(s.bag.stone>0)line(side*.45,.58,1.45,0,.58,.98,'#ffce51',.14);
  }
  if(s.bag.stone>0)halo(0,.7,0,72,'#ffe4570b','#ffec7c12');
}`},
    {id:'flightdeck',source:`function skiff(){
  let x=s.x;let z=s.z;let y=1.16+.07*sin(time*3);
  let a=s.yaw;let sn=sin(a);let cs=cos(a);
  let speed=hypot(s.vx,s.vz)*6.6;
  let painted=tick<s.recover&&tick%8<4?'#ff7465':s.paint;
  let roll=s.bank*.2;
  if(s.autopilot)for(let j=0;j<4;j++){
    let angle=1.57*j+time;
    box(s.tx+.52*cos(angle),1.08,s.tz+.52*sin(angle),.12,.12,.12,'#cbfff7',angle);
  }
  for(let j=0;j<s.wake.length;j++){
    let w=s.wake[j];
    if(speed>.36&&j>0)sphere(w.x+.04*cos(j),y-.18,w.z,.106-j*.011,j%2?'#77faf7':'#d7fcff');
  }
  // Copper cowling, white nose and glass cockpit.
  cylinder(x,y,z,.31,1.24,painted,a,PI/2);
  sphere(x-sn*.62,y,z-cs*.62,.307,'#ffeecc');
  cylinder(x+sn*.59,y,z+cs*.59,.32,.15,'#264566',a,PI/2);
  cone(x+sn*.865,y,z+cs*.865,.3,.42,painted,a,PI/2);
  sphere(x-sn*.17,y+.229,z-cs*.17,.333,'#175675');
  sphere(x-sn*.24,y+.301,z-cs*.24,.267,'#4ab2c9');
  sphere(x-sn*.29+.1*cs,y+.46,z-cs*.29-.1*sn,.093,'#b6f7ff');
  box(x+sn*.81,y+.26,z+cs*.81,.103,.45,.32,'#b83332',a,.37);
  box(x+sn*.86,y+.45,z+cs*.86,.11,.09,.33,'#fff6cc',a,.37);
  for(let side of [-1,1]){
    let h=y+roll*side;
    let dx=cs*side;let dz=-sn*side;
    box(x+dx*.66+sn*.081,y+roll*side*.66,z+dz*.66+cs*.081,1.05,.145,.5,painted,a-side*.32,0,roll);
    box(x+dx*.68+sn*.092,y+roll*side*.66,z+dz*.68+cs*.092,.136,.155,.513,'#fff7de',a-side*.32,0,roll);
    let ex=x+dx*.99+sn*.24;let ez=z+dz*.99+cs*.24;
    cylinder(ex,h,ez,.186,.787,'#ee5337',a,PI/2);
    cylinder(ex-sn*.37,h,ez-cs*.37,.19,.166,'#fff1c7',a,PI/2);
    cylinder(ex+sn*.37,h,ez+cs*.37,.166,.166,'#273950',a,PI/2);
    cone(ex+sn*.59,h,ez+cs*.59,.115,.27+speed*.29,'#63fffa',a,PI/2);
    let r=time*20;
    box(ex-sn*.5,h,ez-cs*.5,.73,.061,.055,'#303651',a,0,r);
    sphere(ex-sn*.54,h,ez-cs*.54,.105,'#ffc92b');
    if(s.bag.stone>(side<0?0:1))sphere(x+dx*.31+sn*.45,y+.32,z+dz*.31+cs*.45,.181,'#fff161');
  }
  if(tick<s.ward||tick<s.recover){
    let tint=tick<s.ward?'#63fffa':'#ff9a84';
    for(let n=0;n<16;n++){
      let a=n*PI/8+time;
      line(x+1.43*cos(a),y,z+1.43*sin(a),x+1.43*cos(a+.29),y,z+1.43*sin(a+.29),tint,.065);
    }
    halo(x,y,z,56,'#2fffe505','#84fff508');
  }
}
function storm(p){
  if(tick<p.clear)return;
  let x=p.x;let z=p.z;let y=1.08+.14*cos(time*4+x);
  sphere(x,y,z,.49,'#471d50');
  for(let j=0;j<7;j++){
    let a=j*2*PI/7-time*1.62;
    cone(x+.56*cos(a),y+.26*sin(a),z+.52*sin(a),.155,.51,'#fb3b59',-a,0,-1.57+sin(a)*.42);
  }
  cone(x,y+.545,z,.153,.51,'#ff505e');
  box(x,y+.15,z+.393,.7,.197,.15,'#170c39');
  for(let side of [-1,1])surface('neon',x+side*.15,y+.15,z+.473,.18,.081,.12,'#ff3529',0,0,side*.36);
  halo(x,y,z,47,'#ff295a09','#ff51770b');
}`},
    {id:'instruments',source:`function halo(x,y,z,size,tint,core){
  let k=s.lens/(25-.8*z-.6*(y-1.2));
  let px=480+k*x;let py=270+k*(.6*z-.8*(y-1.2));
  for(let n=1;n<=8;n++)circle(px,py,size*k*n/320,n>3?tint:core);
}
function panel(){
  rect(23,19,229,53,'#09162de6',22);
  for(let n=0;n<3;n++)sprite('heart',52+37*n,46,31,s.hearts>n?'#ff5564':'#495778');
  let sec=ceil(s.remaining/30);
  text(floor(sec/60)+':'+(sec%60<10?'0':'')+(sec%60),196,45,26,sec<10?'#ff9075':'#ffffff');
  rect(676,19,260,53,'#09162de6',22);
  text('Beacon  '+s.lights+' / 4',761,45,23,'#fff3c0');
  for(let j=0;j<2;j++)sprite('gem',860+j*42,45,31,s.bag.stone>j?'#ffd839':'#465377');
  let msg='Tap a gold crystal or fly with arrows';
  if(s.flying)msg=s.bag.stone===2||s.bag.stone+s.lights===4?'Return to the lighthouse':s.bag.stone===1?'Collect one more or return to dock':'Fly to the gold crystals';
  if(s.flying&&s.flight<80&&s.ward===0)msg='Press Space or tap Shield near mines';
  if(tick<s.tipUntil)msg=s.tip;
  if(s.hearts===0)msg='Your ship was lost in the storm';
  else if(s.lights===4)msg='Beacon lit!  The fleet is safe';
  else if(s.remaining===0)msg='Night fell over the islands';
  rect(153,468,562,52,'#09162de6',24);
  text(msg,434,494,24,'#ffffff');
  let charging=!ready(s.clock,'shield');
  let active=tick<s.ward;
  rect(741,462,195,62,active?'#ffe694':charging?'#102447':'#8cfaf2',22);
  let ink=charging&&!active?'#ffffff':'#082644';
  let cd=ceil(ticksLeft(s.clock,'shield')/30);
  text(active?'Guarded':charging?'Ready in '+cd:'Shield',850,493,23,ink);
  if(charging)rect(760,513,150*(active?(s.ward-tick)/42:1-ticksLeft(s.clock,'shield')/s.recharge),4,active?ink:'#8cfaf2',2);
  line(761,483,774,478,ink,3);line(774,478,787,483,ink,3);
  line(761,483,764,499,ink,3);line(787,483,784,499,ink,3);
  line(764,499,774,507,ink,3);line(784,499,774,507,ink,3);
}`},
  ],
}
}

export const lighthouse=northlight(standardFlight)
