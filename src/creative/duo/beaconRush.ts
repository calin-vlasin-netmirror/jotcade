import type {CreativeProject} from '../types'

// The same project runs in the solo preview and in the two-seat room.
// Both players act on the same beacon. Simultaneous occupancy blocks a capture.
export const beaconRush:CreativeProject={
  version:1,format:'3d',title:'Beacon Rush',
  objective:'Move with WASD or arrows. Hold the glowing pad alone for half a second. Capture four beacons first, or lead when time runs out.',
  memory:'A 3D capture duel with separate controls and a shared arena. The second robot plays automatically in solo mode.',
  scenes:[],scripts:[
    {id:'init',source:`s.pilots=[{x:-8,z:0,n:0,hold:0},{x:8,z:0,n:0,hold:0}];
s.pads=[{x:0,z:0},{x:-7,z:4},{x:7,z:4},{x:7,z:-4},{x:-7,z:-4}];
s.pad=0;s.flash=-1;s.fx=0;s.fz=0;s.contested=false;s.standoff=0;`},
    {id:'update',source:`let target=s.pads[s.pad];
let count=0;
for(let k=0;k<2;k++){
  let p=s.pilots[k];let keys=k===0?i:i.partner;
  let dx=keys.right-keys.left;let dz=keys.down-keys.up;
  let bot=k===1&&!i.customDuo;
  if(bot){dx=target.x-p.x;dz=target.z-p.z;}
  let pace=(bot?0.13:0.23)/max(1,hypot(dx,dz));
  p.x=clamp(p.x+dx*pace,-10.6,10.6);
  p.z=clamp(p.z+dz*pace,-5.7,5.7);
  if(hypot(p.x-target.x,p.z-target.z)<1.8)count++;
}
s.contested=count===2;
s.standoff=s.contested?s.standoff+1:0;
if(s.standoff>=36){s.pad=(s.pad+1+floor(rand()*4))%5;s.standoff=0;}
for(let k=0;k<2;k++){
  let p=s.pilots[k];
  p.hold=count===1&&hypot(p.x-target.x,p.z-target.z)<1.8?p.hold+1:0;
  if(p.hold>=15){
    p.n++;p.hold=0;
    s.fx=target.x;s.fz=target.z;s.flash=time;
    s.pad=(s.pad+1+floor(rand()*4))%5;
  }
}
let a=s.pilots[0].n;let b=s.pilots[1].n;
score(a);
if(i.customDuo){
  emitEvent('duoP1',a);emitEvent('duoP2',b);
}
if(a>=4||b>=4||time>=60){
  if(i.customDuo)emitEvent('duoWinner',a===b?0:a>b?1:2);
  else if(a>b)win();else lose();
}`},
    {id:'draw',source:`sky('#3d497a','#111933');
camera(0,21,12,0,0,0,43);
box(0,-0.5,0,23,1,13,'#182746');
for(let x=-10;x<=10;x+=2)box(x,0.01,0,0.025,0.01,13,'#30486e');
for(let z=-6;z<=6;z+=2)box(0,0.01,z,23,0.01,0.025,'#30486e');
for(let d of [-1,1]){
  box(0,0.04,d*6.5,23,0.08,0.1,'#5a84ce');
  box(d*11.5,0.1,0,0.15,0.2,13,d===1?'#ff82a9':'#68f4ff');
  for(let r=0;r<7;r++){
    let tall=2+sin(r*5)*1.3;
    box(d*15,tall/2-1,3*r-10,1.8,tall,1.8,'#27365f');
    box(d*15,tall-1,3*r-10,1.9,0.15,1.9,'#608dde');
  }
}
for(let j=0;j<5;j++){
  let pad=s.pads[j];let active=s.pad===j;
  cylinder(pad.x,0.05,pad.z,1.8,0.05,active?s.contested?'#ff5f7e':'#ffcf4d':'#3c537e');
  cylinder(pad.x,0.09,pad.z,1.58,0.05,active?'#805d37':'#223457');
  if(active)model('gem',pad.x,1.1+sin(time*5)*0.2,pad.z,1.4,'#fff287',time*2);
}
burst3D(s.fx,1,s.fz,time-s.flash,'#fff6aa',2,18);
let seat=i.viewer===2?1:0;
for(let j=0;j<2;j++){
  let p=s.pilots[j];let col=j===0?'#42ecff':'#ff71a5';
  cylinder(p.x,0.18,p.z,0.6,0.12,col);
  model('robot',p.x,1,p.z,1.6,col,PI);
  if(j===seat)cone(p.x,2.4,p.z,0.37,0.55,'#ffffff',0,PI);
  let pos=j===0?120:840;
  rect(pos-102,16,204,64,'#101935',13);
  text((j===seat?'YOU':i.customDuo?'RIVAL':'BOT')+'   '+p.n+' / 4',pos,43,24,col);
  meter(pos-80,62,160,p.hold,15,col);
}
rect(412,18,136,40,'#101935',16);
text(ceil(60-time)+' s',480,38,21,'#ffffff');
rect(266,484,428,40,'#101935',16);
text(s.contested?'CONTESTED  /  PAD MOVING':'HOLD THE GOLD PAD   •   ARROWS OR WASD',480,504,16,'#fff4b2');`},
  ],
}
