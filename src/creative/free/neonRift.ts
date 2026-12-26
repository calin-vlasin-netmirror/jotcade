import type {CreativeProject} from '../types'

// This starter runs entirely in Creative. The race uses track-relative metres,
// so the same collision volumes work around bends and on the straightaways.
export const neonRift:CreativeProject={
  version:1,format:'3d',title:'Neon Rift',
  objective:'Dodge rocks and beat the clock. Hold Up to race or drag to drive. Steer left or right, Down to brake, Space (A) to boost and E (B) to change cameras.',
  memory:'A single 1,200 m hovercar time trial at sunset. Four hull segments, three checkpoints worth one second each and a rechargeable boost. Touch players can hold and drag to drive. The stripe on each rock warns of a blocked lane.',
  scenes:[],scripts:[
    {id:'init',source:`s.finish=1200; s.clock=1200; s.started=false;
s.d=0; s.x=0; s.speed=0; s.slide=0; s.height=0.72; s.lift=0;
s.hull=4; s.cooldown=0; s.boost=0; s.bump=0; s.view=false;
s.gates=[300,600,900]; s.passed=0; s.flash=0;
s.rocks=[];
for(let row of [
  [65,0], [135,-1], [200,0,1], [265,-1,1],
  [350,-1,0], [414,1], [478,0,1], [540,-1,1],
  [635,0], [696,-1,0], [758,-1,1], [821,0,1],
  [872,0], [957,-1,0], [1015,-1,1], [1070,0,1], [1130,-1,0]
]){
  for(let j=1;j<row.length;j++)s.rocks.push({d:row[0],x:row[j]*3.6,hit:false});
}`},
    {id:'update',source:`if(i.pressB)s.view=!s.view;
let throttle=i.up||i.click||i.a;
if(!s.started){
  if(!throttle||i.down)return;
  s.started=true; sound('engine');
}
s.clock--;
s.bump=max(0,s.bump-1);
s.flash=max(0,s.flash-1);
s.cooldown=max(0,s.cooldown-1);
s.boost=max(0,s.boost-1);
if(i.pressA&&!i.down&&s.cooldown===0){
  s.boost=45; s.cooldown=150; sound('power');
}
if(i.down)s.boost=0;
let top=s.boost>0?48:32;
if(i.down)s.speed=max(0,s.speed-36*dt);
else if(s.speed>top)s.speed=max(top,s.speed-21*dt);
else s.speed=clamp(s.speed+dt*(s.boost>0?42:throttle?15:-8),0,top);

let steer=i.click?clamp(((i.x-480)/92-s.x)*0.8,-1,1):i.right-i.left;
s.slide+=(steer*min(10,s.speed*1.4)-s.slide)*(i.down?0.36:0.22);
s.x+=s.slide*dt;
if(abs(s.x)>4.95){
  s.x=clamp(s.x,-4.95,4.95);
  s.speed*=0.93; s.slide*=-0.3;
}
let previous=s.d;
s.d=min(s.finish,s.d+s.speed*dt);
s.lift+=(0.72+sin(time*5)*0.06-s.height)*0.14-s.lift*0.22;
s.height+=s.lift;
if(overlap3D(s.x,s.height,s.d,1.8,0.7,3,0,-0.5,s.finish/2,12,1,s.finish)){
  s.height=0.35; s.lift=abs(s.lift)*0.55;
}
if(s.bump===0)for(let rock of s.rocks){
  if(rock.hit||rock.d<previous-3||rock.d>s.d+3)continue;
  if(overlap3D(s.x,s.height,(previous+s.d)*0.5,1.8,0.7,3+s.d-previous,rock.x,1,rock.d,2.6,2,2)){
    rock.hit=true; s.speed*=0.31; s.boost=0; s.bump=14; s.hull--;
    s.lift=-0.24; sound('hit'); break;
  }
}
if(s.passed<s.gates.length&&s.d>=s.gates[s.passed]&&s.clock>0){
  s.passed++; s.clock+=30; s.flash=30; sound('coin');
}
score(floor(s.d)+s.passed*100);
if(s.hull<=0||s.clock<=0){sound('alarm'); lose();}
else if(s.d>=s.finish){
  score(s.finish+s.passed*100+s.clock+100*s.hull); sound('win'); win();
}`},
    {id:'draw',source:`let shake=sin(tick*2)*s.bump*0.018;
let turn=bend(s.d);
let eye=s.view?10:7.6;
let lean=s.slide*0.014;
camera(s.x*0.78-turn*eye+shake,(s.view?6.4:3.55)+shake,eye,
  s.x*0.52+turn*9,0.65,-9,55+s.speed*0.15+s.boost*0.06);
sky('#612590','#ff936d');
canyon();
course();
hovercar(-atan2(turn,1)-lean);
if(s.boost>0){
  for(let j=1;j<=16;j++){
    let a=j*2.4;
    let r=1+(j*13+tick*5)%17/10;
    line(480+cos(a)*r*250,270+sin(a)*r*190,480+cos(a)*r*335,270+sin(a)*r*249,'rgba(255,239,168,0.65)',2);
  }
}

let ink='rgba(11,9,39,0.9)';
let blue='#68faff';
let pink='#ff688c';
let white='#fff9ff';
rect(22,21,192,66,ink,14);
text('NEON RIFT',38,41,16,blue,'left');
text(round(s.speed*3.6)+' km/h',38,65,23,white,'left');
rect(402,21,156,66,ink,14);
text('TIME LEFT',480,39,14,s.clock<240?pink:blue);
let tenths=ceil(s.clock/3);
text(floor(tenths/10)+'.'+tenths%10+' s',480,64,28,s.clock<240?pink:white);
rect(746,21,192,66,ink,14);
text('HULL',762,41,16,white,'left');
for(let j=0;j<4;j++)rect(762+j*41,58,36,11,j<s.hull?pink:'#534967',3);

rect(22,465,200,54,ink,12);
text(s.boost>0?'BOOST ACTIVE':s.cooldown>0?'RECHARGING':'BOOST READY',38,483,15,white,'left');
rect(38,498,168,7,'#403356',4);
rect(38,498,168*(s.boost>0?s.boost/45:1-s.cooldown/150),7,blue,4);
rect(738,465,200,54,ink,12);
text(floor(s.d)+' / '+s.finish+' m',754,483,16,white,'left');
rect(754,498,168,7,'#403356',4);
rect(754,498,168*s.d/s.finish,7,pink,4);
for(let g of s.gates)circle(754+168*g/s.finish,501,5,s.d>=g?blue:white);
if(!s.started){
  rect(236,451,488,68,ink,13);
  text('Hold ↑ or drag to drive',480,472,21,white);
  text('← → Steer    ↓ Brake    Space Boost    E Camera',480,498,16,blue);
}else{
  let banner=s.hull<=0?'Hull destroyed':s.clock<=0?'Time out':s.d>=s.finish?'Finish!':s.bump>0?'Impact!':s.flash>0?'Gate '+s.passed+'   +1 s':'';
  if(banner){
    rect(352,103,256,44,ink,12);
    text(banner,480,125,23,s.hull<=0||s.clock<=0||s.bump>0?pink:blue);
  }
}`},
    {id:'canyon',source:`function road(d){
  return 3.6*sin(d*0.041)+1.85*sin(d*0.082);
}
function bend(d){
  return (road(d+7)-road(d-3))*0.1;
}
function canyon(){
  let sun=9-road(s.d);
  sphere(sun,10,-102,10,'#fff69c');
  for(let j=0;j<5;j++)box(sun,9-j*1.6,-91,19-j*0.9,0.22+j*0.12,0.18,'#ff8065');
  for(let j=0;j<12;j++){
    let x=sin(j*1.4)*36-road(s.d);
    let y=sin(j*2)*8+15;
    box(x,y,-114,11+j%3*3,0.55,1,'#ff817f');
    box(x+3,y-0.58,-114,16+j%3*4,0.42,1,'#ffae85');
  }
  box(0,-1.2,-54,240,1,150,'#70365d');
  for(let side of [-1,1]){
    for(let j=0;j<7;j++){
      let z=10-j*21+s.d%21;
      let phase=j+floor(s.d/21);
      let x=side*(27+5*cos(phase));
      let h=15+8*sin(phase*2.3+side);
      cone(x*1.5-road(s.d),3,z,16,h*2,'#ab4265');
      cylinder(x-road(s.d),1,z,9,h,'#943362',0,0,side*0.15);
    }
  }
}
function course(){
  let base=road(s.d);
  for(let k=-2;k<28;k++){
    let d=(floor(s.d/5)+k)*5;
    let z=s.d-d-2.5;
    let x=(road(d)+road(d+5))/2-base;
    let dx=road(d+5)-road(d);
    let yaw=-atan2(dx,5);
    let len=hypot(dx,5);
    box(x,-0.31,z,12.5,0.62,len+0.75,'#282447',yaw);
    if(k<6)box(x,0.002,z,12,0.005,0.055,'#141332',yaw);
    for(let side of [-1,1]){
      let paint=side===1?'#ff398a':'#35efff';
      let rail=x+side*6;
      if(k<11){
        box(rail,0.18,z,0.46,0.52,len+0.68,'#101336',yaw);
        box(rail-side*0.54,0.016,z,0.08,0.03,len+0.7,paint,yaw);
        box(x+side*1.8,0.016,z,0.08,0.03,2.2,'#c1abdc',yaw);
      }
      if(k<20)box(rail,0.46,z,0.32,0.06,len+0.66,paint,yaw);
      if(k<8)box(x+side*4.94,0.007,z,0.31,0.01,len+0.75,'#161632',yaw);
      let peak=sin(d*0.24+side*1.7);
      let cliff=x+side*(10.8+1.2*peak);
      let h=7+5*peak;
      let angle=side*(0.15+0.08*sin(d));
      cylinder(cliff,0,z,3.14,2*h,d%10===0?'#873751':'#602045',0.4,0,-angle);
      if(k<15){
        cylinder(cliff+angle*h*0.8,h*0.8,z,3.22,0.3,'#ec614b',0.4,0,-angle);
        cylinder(cliff+angle*h*0.48,h*0.48,z,3.43,0.78,'#ae3d46',0.4,0,-angle);
      }
      if(k<7)model('rock',cliff,0.32,z,6,'#452344',d);
      if(k<14&&d%20===0){
        box(rail,1.15,z,0.38,2.1,0.4,'#1e143a');
        box(rail,1.84,z,0.41,0.58,0.43,paint);
      }
    }
  }
  for(let r of s.rocks){
    let z=s.d-r.d;
    if(r.hit||z>2||z<-91)continue;
    let x=road(r.d)-base+r.x;
    model('rock',x,1.02,z,3.1,'#9d4943');
    box(x,0.84,z+1.1,2.62,0.55,0.19,'#351829');
    for(let j=-1;j<=1;j++)box(x+0.74*j,0.84,z+1.23,0.43,0.56,0.08,'#ffb42f',0,0,-0.55);
    box(x-0.3,2.55,z,0.76,0.18,0.18,'#ff8027',0,0,-0.6);
    box(x+0.3,2.55,z,0.76,0.18,0.18,'#ff8027',0,0,0.6);
  }
  for(let gate of [26,s.gates[0],s.gates[1],s.gates[2],s.finish]){
    let z=s.d-gate;
    if(z>3||z<-96)continue;
    let x=road(gate)-base;
    let col=gate===s.finish?'#ffcf43':gate===26?'#ff398a':'#36ffcb';
    for(let side of [-1,1]){
      box(x+6*side,3,z,0.82,6,0.86,'#171536');
      box(x+5.65*side,3,z+0.45,0.18,6,0.08,col);
    }
    box(x,5.8,z,12.8,0.97,0.9,'#181035');
    box(x,5.29,z,12.8,0.16,1,col);
    box(x,0.04,z,12,0.06,0.36,col);
    for(let j=-10;j<=10;j++){
      if(gate===s.finish)box(x+j*0.56,5.83+(j%2===0?0.2:-0.2),z+0.46,0.56,0.4,0.04,'#ffffff');
      else box(x+j*0.56,5.8,z+0.46,0.24,0.58,0.04,col,0,0,j<0?-0.62:0.62);
    }
  }
}`},
    {id:'vehicle',source:`function hovercar(yaw){
  let x=s.x;
  let y=s.height;
  let roll=-s.slide*0.022;
  let hot=s.boost>0?'#ffd44a':'#27ebff';
  let shell=s.bump>0?'#ff683b':'#f2e9ff';
  let trail=0.25+s.speed*0.025+(s.boost>0?1.6:0)+sin(time*35)*0.08;
  box(x,0.027,0,1.94,0.05,3.1,'#12102b',yaw);
  box(x,y,0,1.48,0.46,3.12,'#231436',yaw,0,roll);
  box(x,y+0.27,0,1.4,0.23,2.91,shell,yaw,0,roll);
  box(x,y+0.46,0,0.94,0.34,1.82,'#11607e',yaw,0,roll);
  box(x,y+0.66,0,0.75,0.16,1.12,'#111833',yaw,0,roll);
  box(x,y+0.78,0,0.12,0.08,1.13,hot,yaw,0,roll);
  for(let j=0;j<3;j++){
    let z=1.1+j*0.15;
    box(x+z*sin(yaw),y+0.405,z*cos(yaw),0.89,0.05,0.08,'#1d1338',yaw,0,roll);
  }
  for(let side of [-1,1]){
    let wx=x+side*0.87*cos(yaw);
    let wz=-side*0.87*sin(yaw);
    let wy=y+side*roll;
    box(wx,wy,wz,0.54,0.51,2.9,'#fc316c',yaw,0,roll);
    box(wx,wy+0.29,wz,0.28,0.13,2.73,shell,yaw,0,roll);
    box(wx,wy+0.58,wz,0.12,0.6,1.57,'#e41962',yaw,-0.46,-side*0.32+roll);
    box(wx+side*0.14,wy+0.89,wz+0.12,0.1,0.07,1.5,'#ffbb69',yaw,-0.46,roll);
    let sx=wx+1.42*sin(yaw);
    let sz=wz+1.42*cos(yaw);
    box(sx,wy,sz,0.61,0.56,0.45,'#141333',yaw,0,roll);
    cylinder(sx+0.22*sin(yaw),wy,sz+0.23*cos(yaw),0.224,0.2,hot,yaw,1.57,roll);
    cone(sx+0.28*sin(yaw),wy,sz+0.31+trail*0.5,0.19,trail,hot,0,1.57,0);
    cone(sx+0.28*sin(yaw),wy,sz+0.31+trail*0.6,0.125,trail*1.2,'#fffff9',0,1.57,0);
  }
  box(x+1.6*sin(yaw),y+0.21,1.6*cos(yaw),1.18,0.12,0.12,'#ff2159',yaw,0,roll);
}`},
  ],
}
