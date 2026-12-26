import type {CreativeProject} from '../types'

// A regular editable Free program. The third leg returns to the same version
// of the coast. A saved cell stays gone even if the camera revisits the chunk.
export const tide:CreativeProject={
  version:1,format:'2d',title:'Tide Runner',
  objective:'Drive right. A boosts. Deliver three beacons.[[ro]]Dreapta. A accelerează. Livrează 3 balize.[[es]]Derecha. A acelera.[[fr]]Droite. A accélère.[[de]]Rechts. A beschleunigt.',
  memory:'Drive a solar crawler along the coast, pass through a flooded canyon and return with a beacon before sunset. Hold Right or touch the screen, A for boost. Each sector stores collected solar cells. The return route shares the first scene revision. Tide pools are passable by motor. The cargo crate floats.',
  scenes:[],
  scripts:[
    {id:'init',source:`s.total=0; s.flash=-1; s.cool=0; s.pulse=false
depart()`},
    {id:'update',source:`if(time>38){lose();return}
const car=s.car
const throttle=(i.right||i.up||i.click?1:0)-(i.left?1:0)
const lx=roadAt(car.x-34), rx=roadAt(car.x+34)
s.cool=max(0,s.cool-dt)
if((i.a||i.tap)&&s.cool<=0){
  s.cool=1.6; car.vx+=175;car.vy-=92;sound('power')
}
s.pulse=s.cool>1.25
const old=car.wet
const wheels=suspension(car,lx,rx,throttle,28)
if(old>.02)car.vx+=throttle*460*old*dt
car.spin-=car.angle*dt*18+car.spin*dt*3
car.vx=clamp(car.vx,-165,s.pulse?460:320)
stepBodies(s.fleet,840,360,55,1.8)
if(old<.08&&car.wet>=.08)sound('glass')
car.angle=clamp(car.angle,-.55,.55)
car.x=max(46,car.x)
if(car.y>roadAt(car.x)-12){
  car.vy=min(-20,car.vy);car.y=roadAt(car.x)-12
}
const col=floor(car.x/320)
if(col>=1&&col<=6&&abs(car.x-col*320-120)<40){
  const sector=chunkState(col,0,1)
  if(!sector.collected){
    sector.collected=true; sceneState().cells++
    s.total+=10; score(s.total);sound('coin');s.flash=time
  }
}
music(stage()===3?'battle':car.wet>.05?'calm':'drive',clamp(abs(car.vx)/380,0,1))
if(car.x>=2280){
  s.total+=100;score(s.total)
  if(stage()===3){win();return}
  stage(stage()+1);sound('heal');depart()
}`},
    {id:'draw',source:`const car=s.car
const offset=timeline(sceneTime(),[[0,136],[1.4,0]])
const cam=car.x-246-offset
skyline(cam)
for(let j=-1;j<=2;j++){
  const item=floor(car.x/320)+j
  const data=peekChunk(item,0,1)
  if(item>0&&item<=6&&(!data||!data.collected)){
    const px=item*320+120
    const py=min(roadAt(px)-67,327)+6*sin(3*time+item)
    circle(px-cam,py,23,'#ffeb9455')
    sprite('star',px-cam,py,31,'#ffdc62',time)
  }
}
const gate=2280-cam
rect(gate-5,154,10,260,'#15233d',4)
triangle(gate,153,gate+80,176,gate,201,'#caff68')
const box=s.crate
rect(box.x-cam-21,box.y-21,42,42,'#6d3845',5)
rect(box.x-cam-16,box.y-16,32,32,'#d88a4b',3)
line(box.x-cam-16,box.y+16,box.x-cam+16,box.y-16,'#874846',5)
truck(car.x-cam,car.y,car.angle,car.x)
shore(cam)
if(car.wet>.02&&abs(car.vx)>35){
  for(let k=0;k<12;k++){
    const age=(time*2+k/12)%1
    const d=age*age*66
    circle(car.x-cam-29-d,360-83*age*(1-age),4-age*3,'#e7ffff')
  }
}
burst(car.x-cam,car.y-26,time-s.flash,'#ffec72',84,15)
const top=timeline(sceneTime(),[[0,30],[.28,68],[1.52,68],[1.8,30]])
rect(34,top,154,45,'#16233e',14)
text(stage()+' / 3',111,top+23,24,'#defbff')
meter(210,top+15,514,car.x,2280,'#84f4c4')
rect(746,top,175,45,'#16233e',14)
text(ceil(38-time)+'s  ·  '+sceneState().cells+'/6',833,top+23,22,'#ffdf94')
if(sceneTime()>1.8)tutorial('Hold Right or touch · A boost[[ro]]Ține dreapta sau atinge · A turbo[[es]]Derecha o toca · A turbo[[fr]]Droite ou toucher · A turbo[[de]]Rechts oder tippen · A Turbo',5)
cinematic(sceneTime(),1.8,stage()===1?'01    /    Coral Reach':stage()===2?'02    /    Glass Inlet':'03    /    The return[[ro]]03    /    Întoarcerea[[fr]]03    /    Le retour[[es]]03    /    El regreso[[de]]03    /    Rückkehr',.28)`},
    {id:'coast',source:`function depart(){
  const map=enterScene(stage()===2?'inlet':'coast',1)
  if(!map.visits){map.cells=0;map.visits=0}
  map.visits++
  s.car=rigidBody(68,roadAt(68)-38,90,26,4)
  s.crate=rigidBody(1100,354,42,42,1)
  s.fleet=[s.car,s.crate]
  s.cool=0
  music('calm',.3)
}
function roadAt(x){
  const bay=sceneId()==='inlet'
  const dx=(x-1100)/(bay?550:360)
  return 310+16*sin(x/138)+10*cos(x/96)+max(0,1-dx*dx)*160
}`},
    {id:'horizon',source:`function skyline(cam){
  const night=stage()===2
  gradient(night?'#242750':stage()===3?'#704791':'#2e9fbb',night?'#ab88cd':'#ffcf87')
  circle(713,170,92,'#ffe4bc2e')
  circle(713,170,65,night?'#fdfdee':'#fff0ae')
  for(let j=0;j<14;j++){
    const x=(j*115+1980-cam*.095)%1610-175
    const y=118+66*cos(j*3.5)
    rect(x,y,24+j*4,5,'#fff3cf66',3)
    rect(x+28,y+8,62,4,'#fff3cf45',2)
  }
  for(let k=0;k<2;k++){
    for(let j=0;j<12;j++){
      const x=(j*148+2120-cam*(.12+k*.14))%1776-360
      const y=141+70*k+58*cos(j*2)
      triangle(x-195,358,x,y,x+250,358,k?'#235570':'#547697')
      triangle(x,358,x,y,x+251,358,k?'#1d425f':'#426183')
      if(k===0){
        triangle(x-28,y+(358-y)*.145,x,y,x+35,y+(358-y)*.14,'#d3ebe4')
        triangle(x-18,y+(358-y)*.128,x-7,y+(358-y)*.21,x+14,y+(358-y)*.12,'#d3ebe4')
      }
    }
  }
  rect(0,343,960,210,'#26728b')
  for(let k=0;k<4;k++){
    const x=(1280+cam*.08+time*18+k*36)%1140-50
    const y=144+12*sin(k*2+time*.8)
    const wing=5*cos(time*6+k*1.3)
    line(x-10,y+wing,x,y+3,'#183554',2)
    line(x,y+3,x+10,y+wing,'#183554',2)
  }
  const beacon=1180-cam*.54
  triangle(beacon-100,344,beacon-10,313,beacon+70,344,'#173750')
  rect(beacon-12,235,24,90,'#e7cfac',3)
  rect(beacon-12,291,24,18,'#d26356')
  rect(beacon-12,252,24,18,'#d26356')
  rect(beacon-16,212,32,26,'#102c40',4)
  triangle(beacon-20,213,beacon,197,beacon+20,213,'#e47956')
  circle(beacon,224,7,'#ffe898')
  circle(beacon,224,15+5*sin(time*3),'#ffe89844')
}
function shore(cam){
  rect(0,360,960,180,'#35cee799')
  for(let j=0;j<45;j++){
    const px=j*22
    const y=360+3*sin(j*.6-time*4)
    rect(px,y,22,4,'#94f4f4',2)
    const g=roadAt(cam+px),h=roadAt(cam+px+22)
    rect(px,max(g,h),23,541-max(g,h),'#102944')
    triangle(px,g,px+22,h,g<h?px:px+22,max(g,h)+1,'#102944')
    line(px,g+18,px+23,h+18,'#265367',19)
    line(px,g,px+23,h,'#70dfbe',7)
    const chunk=floor((cam+px)/22)
    if(chunk%2===0){
      const y=g+59+19*sin(chunk*.7)
      rect(chunk*22-cam,y,14,5,'#284862',2)
      rect(chunk*22-cam+12,y+28,26,8,'#1c3956',4)
      rect(chunk*22-cam-15,y+83,36,9,'#1c3956',4)
    }
  }
}`},
    {id:'crawler',source:`function truck(x,y,r,worldX){
  const tilt=sin(r)
  if(s.pulse)triangle(x-34,y+2,x-114,y+6,x-34,y+15,'#7bffe4')
  for(let k=-1;k<2;k+=2){
    const ax=x+k*34,ay=min(y+26+k*34*tilt,roadAt(worldX+k*34)-13)
    line(x+k*20,y,ax,ay,'#303450',9)
    circle(ax,ay,17,'#0a172e')
    circle(ax,ay,10,'#8a9fb7')
    circle(ax,ay,6,'#16213b')
    circle(ax+cos(worldX/17)*7,ay+sin(worldX/17)*7,2,'#e4fdca')
  }
  rect(x-25,y-35,51,32,'#0e2547',9)
  rect(x-20,y-30,42,16,'#84e3e6',5)
  rect(x-6,y-30,5,16,'#1d355a')
  line(x-44,y-44*tilt,x+45,y+45*tilt,'#17223a',29)
  line(x-42,y-42*tilt-3,x+43,y+43*tilt-3,'#ffa637',20)
  rect(x+31,y+36*tilt-9,14,8,'#ffffce',2)
  rect(x-46,y-40*tilt-9,12,8,'#f34358',3)
  line(x-38,y-40*tilt-10,x-42,y-39,'#152946',3)
  circle(x-42,y-39,5,s.cool>0?'#ff6759':'#caff78')
}`},
  ],
}
