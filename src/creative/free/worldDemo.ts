import type {CreativeProject} from '../types'

// A complete, editable example. Only game state is recorded. Network completion
// order cannot change the route, score or replay.
export const worldDemo:CreativeProject={
  version:1,format:'3d',title:'Sky Courier',
  objective:'Fly through 12 gold gates over 1,800 m. Steer left or right by key or touch. Hold A to boost.',
  memory:'An alpine air race above a streamed forest. The blue courier flies forward automatically. Collect at least 12 of 18 gates before reaching the finish line. A boosts. The path extends through negative Z, across many terrain sectors. Keep streamWorld and worldHeight in sync.',
  scenes:[],
  scripts:[
    {id:'init',source:`s.x=0; s.z=0; s.turn=0; s.gate=1; s.hits=0; s.flash=-2; s.color='#65fce5'
s.boost=false; s.alt=height(0,0)`},
    {id:'update',source:`const steer=i.click?clamp((i.x-480)/120,-1,1):(i.right?1:0)-(i.left?1:0)
s.turn+=(steer-s.turn)*0.22
s.x=clamp(s.x+s.turn*21*dt,-39,39)
s.boost=i.a||i.up
s.z-=dt*(s.boost?52:32)
s.alt+=(height(s.x,s.z)-s.alt)*0.18
if(s.gate<=18&&-s.z>=s.gate*100-50){
  const hit=abs(s.x-route(s.gate))<8
  s.flash=time
  if(hit){s.hits++;score(s.hits*100);s.color='#5effc9'}
  else s.color='#ff7378'
  s.gate++
}
if(-s.z>=1800){if(s.hits>=12)win();else lose()}`},
    {id:'draw',source:`sky('#85c9ec','#cdeee6')
streamWorld(631,23,'alpine')
camera(s.x,s.alt+4.4,s.z+10,s.x,s.alt-2,s.z-12,60)
const x=s.x,y=s.alt,z=s.z
for(let k=s.gate;k<=min(s.gate+1,18);k++){
  const gx=route(k),gz=50-k*100
  if(z-gz>110)continue
  const gy=height(gx,gz)
  for(let side=-1;side<=1;side+=2){
    const px=gx+side*8
    cylinder(px,gy-9,gz,0.42,30,'#202e50')
    cylinder(px,gy,gz,0.56,10,'#ffb329')
    sphere(px,gy+5,gz,0.85,'#fff5a0')
  }
  box(gx,gy+5,gz,16,0.63,0.67,'#ffab16')
  model('gem',gx,gy+sin(time*4)*0.5,gz,2.4,'#ffbc23',time*2)
}
const tilt=-s.turn*0.32
box(x,y,z,5.6,0.18,1.2,'#1266ad',0,0,tilt)
for(let d=-1;d<=1;d+=2){
  box(x+d*2.4,y+d*2.4*tilt,z,0.75,0.22,1.3,'#ff7354',0,0,tilt)
  box(x+d*0.95,y+d*0.95*tilt,z+0.6,0.29,0.24,s.boost?4:1.5,'#5cefff')
}
box(x,y+0.1,z,0.88,0.66,3.3,'#f1faff',0,0,tilt)
sphere(x,y+0.43,z-0.35,0.44,'#163258')
box(x,y+0.57,z+1.16,0.22,1.14,1,'#ff7044',0,0,tilt)
rect(30,26,266,64,'#162742',13)
text('GATES   '+s.hits+' / 12',48,49,22,'#ffdc79','left')
rect(48,68,226,6,'#364764',3)
rect(48,68,max(1,-226*z/1800),6,'#72f2de',3)
rect(738,26,192,50,'#162742',12)
text(round(1800+z)+' m left',834,51,21,'#effcff')
if(s.gate<=18){
  const gap=route(s.gate)-s.x
  rect(390,26,180,50,'#162742',12)
  text(abs(gap)<8?'ON COURSE':gap<0?'◀  LEFT':'RIGHT  ▶',480,51,22,abs(gap)<8?'#72f2de':'#ffdc79')
}
if(time-s.flash<0.65)text(s.color==='#5effc9'?'+100':'Miss',480,181,32,s.color)`},
    {id:'course',source:`function route(n){return 16*sin((n-1)*1.25)}
function height(x,z){return 18+0.65*worldHeight(631,23,'alpine',x,z)}`},
  ],
}
