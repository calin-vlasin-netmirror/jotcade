import type {CreativeProject} from '../types'

// These are normal editable projects, using only calls available to the generator.
export const orbit:CreativeProject={
  version:1,format:'2d',title:'Orbit Patrol',
  objective:'Steer with arrows or drag your ship. Blasters fire automatically. Clear the drone formation before it reaches the station.',
  memory:'A single wave of 18 drones. The ship can move on both axes inside the lower half. Every fourth hit fires a wider shot.',
  scenes:[],scripts:[{id:'init',source:`s.x=480; s.y=452; s.aliens=[]; s.stars=[]; s.shots=[]; s.hits=0; s.flash=0;
for(let k=0;k<120;k++)s.stars.push({x:rand()*960,y:rand()*540,z:1+rand()*2});
for(let k=0;k<18;k++)s.aliens.push({x:190+k%6*116,y:96+floor(k/6)*65,r:k%2});`},
    {id:'update',source:`s.x=clamp(i.click?i.x:s.x+8*(i.right-i.left),36,924);
s.y=clamp(i.click?i.y:s.y+6*(i.down-i.up),320,490);
if(tick%8===1)s.shots.push({x:s.x,y:s.y-22,r:s.hits%4===3?15:5});
for(let k=s.shots.length-1;k>=0;k--){
  let b=s.shots[k]; b.y-=14;
  if(b.y<0){s.shots.splice(k,1);continue;}
  for(let j=s.aliens.length-1;j>=0;j--){
    let a=s.aliens[j];
    if(hypot(a.x+sin(time*1.6)*105-b.x,a.y+time*6-b.y)<b.r+25){
      s.hits++; score(s.hits*100); sound('coin');
      s.flash=7; s.fx=b.x; s.fy=b.y;
      s.shots.splice(k,1); s.aliens.splice(j,1); break;
    }
  }
}
if(s.flash>0)s.flash--;
if(s.aliens.length===0)win();
for(let a of s.aliens)if(a.y+time*6>475||hypot(a.x+sin(time*1.6)*105-s.x,a.y+time*6-s.y)<40)lose();`},
    {id:'draw',source:`gradient('#0b1036','#472684');
circle(794,392,141,'#613c9c');
circle(816,416,134,'#493080');
circle(735,370,20,'#583994');
circle(785,333,11,'#583994');
for(let t of s.stars)circle(t.x,(t.y+time*15*t.z)%540,t.z*0.67,t.z>2?'#afddff':'#7064aa');
for(let a of s.aliens){
  let x=a.x+sin(time*1.6)*105;let y=a.y+time*6;
  sprite('enemy',x,y,52,a.r===1?'#ff7596':'#ffbb4f');
}
for(let b of s.shots)rect(b.x-b.r,b.y-12,b.r*2,24,b.r>5?'#ffb84a':'#6bfffe',5);
if(s.flash>0)sprite('star',s.fx,s.fy,s.flash*10,'#fff990',time*3);
triangle(s.x-9,s.y+21,s.x+9,s.y+21,s.x,s.y+46+sin(tick)*7,'#72faff');
sprite('ship',s.x,s.y,72,'#35e8fc');
rect(19,17,182,36,'#25294c',18);
text('SECTOR   /   01',110,35,17,'#91fcff');
text(s.hits+'  /  18',927,35,22,'#ffffff','right');
text('DRAG  OR  USE  ARROWS',480,515,16,'#d7d5ff');`}]
}
export const rally:CreativeProject={
  version:1,format:'3d',title:'Sunset Rally',
  objective:'Accelerate with Up and steer with Left and Right. Finish 600 m in 45 seconds. Collect gems and dodge the striped barriers.',
  memory:'Three lanes, a chase camera, one sunset course. The clock starts with the first acceleration. Hitting barriers costs speed.',
  scenes:[],scripts:[{id:'init',source:`s.x=0; s.d=0; s.speed=0; s.clock=45; s.gems=0; s.bump=0; s.objects=[];
for(let k=0;k<28;k++){
  s.objects.push({x:((k*2+1+floor(k/3))%3-1)*3.5,z:18+k*20,t:k%3===1});
}`},
    {id:'update',source:`let go=i.up||i.a||i.click;
s.speed=clamp(s.speed+(go?0.57:i.down?-1.2:-0.22),0,24);
s.d+=s.speed*dt;
s.x=clamp(s.x+(i.click?clamp((i.x-480)/60-s.x,-0.26,0.26):(i.right-i.left)*0.26),-4.55,4.55);
if(s.d>0)s.clock-=dt;
if(s.bump>0)s.bump--;
for(let k=s.objects.length-1;k>=0;k--){
  let o=s.objects[k];
  if(abs(o.z-s.d)<1.45&&abs(o.x-s.x)<1.48){
    if(o.t){s.speed*=0.22; s.bump=10; sound('alarm');}
    else{s.gems++; sound('coin');}
    s.objects.splice(k,1);
  }
}
score(floor(s.d)+s.gems*100);
if(s.d>=600)win();else if(s.clock<=0)lose();`},
    {id:'draw',source:`sky('#ff9271','#ffe5b6');
camera(s.x*0.65,4.1+s.bump*0.02,7.6,s.x*0.5,0.65,-7,58);
sphere(10,13,-70,8,'#ffef99');
box(0,-0.32,-50,200,0.5,140,'#6ac6ad');
box(0,-0.1,-50,11,0.2,132,'#464262');
for(let k=0;k<14;k++){
  let z=8-k*7+s.d%7;
  for(let side of [-1,1]){
    box(1.76*side,0.01,z,0.1,0.02,3,'#fff3d4');
    box(5.36*side,0.055,z,0.3,0.11,7,'#fff5cc');
    model('tree',side*(7+k%3),2.25,z,4.5,'#307e76');
    if(k>5)cone(side*(23+k%4*5),3,z,11,13+k%3*4,'#a77eae');
  }
}
for(let o of s.objects){
  let z=s.d-o.z;
  if(z>7||z< -74)continue;
  if(o.t){
    box(o.x,0.55,z,2.35,1.1,0.45,'#f25549');
    box(o.x,0.65,z+0.24,2.3,0.18,0.05,'#fff7db');
  }else model('gem',o.x,1+sin(time*5)*0.16,z,1.38,'#37f6ff',time*3);
}
if(s.d>525){
  for(let x of [-5,5])box(x,2,s.d-600,0.34,4,0.34,'#3b3355');
  for(let k=0;k<20;k++)box(k*0.5-4.75,4,s.d-600,0.5,0.7,0.4,k%2?'#ffffff':'#27243b');
}
model('car',s.x,0.51,0,2.85,s.bump>0?'#ff5533':'#fcce33',(i.left-i.right)*0.09);
rect(26,22,220,46,'#241f42',14);
text(floor(s.d)+' m  /  600',136,45,22,'#ffffff');
rect(723,22,210,46,'#241f42',14);
text(s.gems+' gems    '+ceil(s.clock)+' s',828,45,22,'#74f3ff');
if(s.d===0){rect(284,445,392,48,'#241f42',16);text('HOLD UP  OR  TOUCH TO DRIVE',480,469,20,'#fff4da');}`}]
}
