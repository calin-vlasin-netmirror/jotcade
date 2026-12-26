import type {CreativeProject} from '../types'

// Ordinary editable module files. No game logic is hidden in the player.
export const relay:CreativeProject={
  version:1,format:'2d',title:'Pulse Relay',
  objective:'Cross three districts in 90 seconds. Hold Up to drive, steer with Left / Right and hold A to break barriers. Or hold the road to steer and blast. Either driver can finish.',
  memory:'Three night courier routes with shared barriers. Each first arrival advances both drivers. Collect optional power cells. The garage module controls each car, district builds the route, harbor draws the level.',
  scenes:[],
  scripts:[
    {id:'init',source:`s.points=0; s.flash=-2; s.bx=0; s.by=0;
s.colors=['#47edd6','#ff99bf','#ffca59'];
s.names=['Tidal docks','Glass market','Solar bridge'];
openDistrict();`},
    {id:'update',source:`if(time>=90){lose();return;}
pilot(s.first,i);
if(i.paired)pilot(s.second,i.partner);
if(eventValue('arrival')){
  s.points+=250; sound('power');
  if(stage()===3){s.points+=floor(90-time)*5;win()}
  else {stage(stage()+1);openDistrict()}
}
score(s.points);`},
    {id:'draw',source:`let color=s.colors[stage()-1];
paintHarbor(color);
for(let wall of s.walls)if(wall.solid)paintBlock(wall);
for(let cell of s.cells)if(cell.on)sprite('gem',cell.x,cell.y+sin(time*5+cell.x)*4,30,'#ffe45e');
paintCar(s.first,'#45f4e5','P1');
if(i.paired)paintCar(s.second,'#ff8cbf','P2');
burst(s.bx,s.by,time-s.flash,'#ffd867',65,18);
text('0'+stage()+' / 03',45,39,21,color,'left');
text(s.names[stage()-1],159,39,21,'#eef4ff','left');
meter(406,32,207,90-time,90,color);
text(ceil(90-time)+' s',631,39,21,'#fbf8ff','left');
text(score()+' pts',911,39,22,'#ffffff','right');
tutorial(stage()===1?'Hold Up + A to drive and blast, or hold the road':stage()===2?'Collect the yellow cells for bonus points':'Final run · Cross before the timer expires',4);`},
    {id:'district',source:`function openDistrict(){
  s.first=body(74,240,48,27); s.first.yaw=PI/2;
  s.second=body(74,297,48,27); s.second.yaw=PI/2;
  s.walls=[]; s.cells=[];
  for(let k=0;k<stage();k++){
    let x=327+k*175;
    let y=(k+stage())%2===0?197:234;
    s.walls.push(body(x,y,30,104));
    s.cells.push({x:x+64,y:y===197?346:201,on:true})
  }
}
function impact(x,y){
  s.flash=time; s.bx=x; s.by=y
}`},
    {id:'garage',source:`function pilot(car,keys){
  let steer=keys.right-keys.left;
  let throttle=keys.up-keys.down;
  if(keys.click){
    let dx=keys.x-car.x-24; let dy=keys.y-car.y-13;
    let target=atan2(dx,-dy);
    steer=clamp(atan2(sin(target-car.yaw),cos(target-car.yaw))*2,-1,1);
    throttle=hypot(dx,dy)>20?1:0
  }
  drive(car,throttle,steer,370,275,1.1);
  if(keys.a||keys.click)for(let w of s.walls){
    if(w.solid&&hypot(w.x+15-car.x-24,w.y+52-car.y-13)<100){
      if(damageBody(w,1)){sound('glass');impact(w.x+15,w.y+52);s.points+=30}
    }
  }
  if(moveBody(car,s.walls,0,0))car.speed=0;
  car.x=clamp(car.x,31,887); car.y=clamp(car.y,157,366);
  for(let c of s.cells){
    if(c.on&&hypot(car.x+24-c.x,car.y+13-c.y)<34){
      c.on=false; impact(c.x,c.y); sound('coin'); s.points+=100
    }
  }
  if(car.x>816)emitEvent('arrival',true)
}`},
    {id:'harbor',source:`function paintHarbor(accent){
  gradient('#171937','#38365a');
  for(let k=0;k<32;k++){
    let x=k*31;
    let height=30+rand()*80;
    rect(x,145-height,28,height,'#131732');
    rect(x+2,145-height,23,3,accent);
    rect(x+4,152-height,4,9,'#ffb785');
    rect(x+12,152-height,4,9,'#767aac');
    rect(x,411,25,23+height*.8,'#1b2040');
    rect(x+3,422,18,4,'#6c689b');
    rect(x+9,434+sin(k*3+time)*6,8,2,accent);
    rect(x+5,444+sin(k*3+time)*5,14,2,'#535173')
  }
  rect(0,0,960,73,'#0d1226');
  rect(0,72,960,2,'#4a4a6a');
  rect(0,135,960,277,'#0b1224');
  rect(0,145,960,257,'#26314c');
  rect(0,157,960,10,'#17223d');rect(0,380,960,10,'#17223d');
  rect(0,167,960,3,'#31415c');rect(0,375,960,3,'#31415c');
  for(let k=0;k<25;k++){
    let x=k*40;
    rect(x,149,32,4,accent);
    rect(x,393,32,4,accent);
    if(k%4===1){circle(x,164,4,accent);circle(x,383,4,accent)}
    for(let j=0;j<2;j++)rect(x,230+j*82,23,3,'#546481')
  }
  for(let k=0;k<8;k++){
    let x=161+k*89;
    line(x,259,x+13,273,'#435676',6);line(x+13,273,x,287,'#435676',6)
  }
  rect(843,156,92,235,'#111e35');
  for(let k=0;k<14;k++){
    rect(843+k%2*16,160+k*16,16,16,accent)
  }
  rect(927,154,5,238,accent);
  text('GO',900,275,23,accent);
  if(stageTime()>=4)text('UP   Drive      LEFT / RIGHT   Steer      A   Pulse',480,492,19,'#e7efff')
}
function paintBlock(w){
  rect(w.x+6,w.y+8,w.w,w.h,'#111932',6);
  rect(w.x,w.y,w.w,w.h,'#ee694a',5);
  for(let j=0;j<4;j++)line(w.x+4,w.y+20+j*24,w.x+25,w.y+7+j*24,'#482d42',7)
}
function paintCar(car,color,label){
  let x=car.x+24;let y=car.y+13;
  let c=cos(car.yaw);let u=sin(car.yaw);
  triangle(x+20*u,y-20*c,x+112*u+29*c,y-112*c+29*u,x+112*u-29*c,y-112*c-29*u,'#fff9b421');
  circle(x,y,29,'#0d192696');
  line(x,y,x-sin(car.yaw)*car.speed*.22,y+cos(car.yaw)*car.speed*.22,color,6);
  sprite('car',x,y,58,color,car.yaw);
  text(label,x,y-28,15,'#ffffff')
}`},
  ],
}
