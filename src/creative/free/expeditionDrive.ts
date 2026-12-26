import type {CreativeProject} from '../types'

// One continuous, editable Creative program. No renderer-only objectives
// or host-side game rules. The same modules are playable after export.
export const expeditionDrive:CreativeProject={
  version:1,format:'3d',audio:'no-music',title:'Duskline Outpost',
  objective:'E to board or exit. Drive north to the beacon. Hold Space to mine three crystals on foot. Q builds the outpost. Defend it with Space. Arrows or WASD move.',
  memory:'Rescue a solar outpost in a sunset canyon. Drive the rover across the relay line, exit and gather three charged crystals. Power the beacon and defend it from two waves of night raiders. The turret assists but cannot clear both waves alone. Maintain travel, gathering, build and combat as linked goals.',
  scenes:[],scripts:[
    {id:'init',source:`s.p={id:'pip',x:-2,y:0,z:4.5,w:.55,d:.55,hp:6}
s.van={id:'rider',x:-.6,y:0,z:4.4,w:1.2,d:1.85,hp:6,yaw:0}
s.beacon={x:-1.7,y:0,z:-3,hp:0,maxHp:8}
s.mine={x:1.4,y:0,z:-3,stock:6}
s.walls=[{x:-10,z:-7,w:20,d:1},{x:-10,z:7,w:20,d:1},{x:-10,z:-7,w:1,d:15},{x:9,z:-7,w:1,d:15}]
s.bag={};s.foes=[];s.night=0;s.kills=0;s.link=false;s.points=0
s.last=-100;s.tx=0;s.tz=0;s.effect=-100;s.hint='E / B  •  Board your rover'
s.roverSpeed=10;s.range=4.8;s.wave2=false;s.hit=-100`},
    {id:'update',source:`const p=s.p
const v=s.van
if(i.pressB&&!s.night){
  if(p.vehicle)leaveVehicle(p,v,s.walls)
  else if(boardVehicle(p,v,2.6))sound('engine')
}
if(p.vehicle){
  pilotVehicle(p,v,i.up-i.down,i.right-i.left,s.roverSpeed,s.walls)
  if(v.z<=-1&&!s.link){s.link=true;s.points+=100;sound('power')}
}else{
  roam(p,i)
  if(s.link&&!s.night&&i.a&&harvestNode(p,s.mine,s.bag,'ore',1,3.5,13)){
    s.points+=30;s.effect=tick;sound('coin')
  }
  if(s.link&&!s.night&&i.pressC&&fortify(p,s.beacon,s.bag,{ore:3},8,4.5)){
    s.night=tick;s.points+=200;sound('alarm')
    raid(0)
  }
}
if(s.night)defend(p,s.beacon,i.a)
score(s.points)
if(s.night&&!s.beacon.hp){lose();return}
if(s.kills===6){win();return}
s.hint=orders(p,v)`},
    {id:'draw',source:`const p=s.p
const v=s.van
const dark=!!s.night
sky(dark?'#131a45':'#d86b46',dark?'#414a9f':'#ffb35e')
camera(0,13.5,14.7,0,0,.3,51)
canyon(dark)
relay(s.beacon,s.mine)
model('car',v.x+.6,.44,v.z+.925,2.15,'#ffb01d',-v.yaw)
if(!p.vehicle){
  cylinder(p.x,.025,p.z,.62,.04,'#5fffea')
  model('hero',p.x,.68,p.z,1.33,'#28dbd1')
}
if(tick-s.effect<12)sphere(s.mine.x,.9+(tick-s.effect)*.08,s.mine.z,.13,'#fdfdb2')
for(let foe of s.foes){
  if(!foe.hp)continue
  model('enemy',foe.x,.64+.1*sin(time*7+foe.x),foe.z,1.15,'#ff4660')
  cylinder(foe.x,.02,foe.z,.46,.03,'#e4487d')
}
if(tick-s.last<4)line(p.x,.9,p.z,s.tx,.72,s.tz,'#98ffda',.06)
rect(200,14,560,52,'#14132e',14)
text(s.hint,480,40,22,'#fff4cb','center')
rect(272,480,416,44,'#14132e',14)
text(dark?'BEACON  '+s.beacon.hp+'/8       RAIDERS  '+s.kills+'/6':'RELAY  '+(s.link?'ONLINE':'OFFLINE')+'       CRYSTALS  '+resource(s.bag,'ore')+'/3',480,502,19,'#9efdea','center')`},
    {id:'pilot',source:`function roam(p,keys){
  const x=keys.right-keys.left
  const z=keys.down-keys.up
  const speed=dt*5/max(1,hypot(x,z))
  p.x=clamp(p.x+x*speed,-8.4,8.4)
  p.z=clamp(p.z+z*speed,-5.4,6.4)
}
function orders(p,v){
  if(s.night)return s.wave2?'Last wave  •  Hold Space / A':'Hold Space / A near the beacon'
  if(p.vehicle)return !s.link?'Drive north  •  Cross the mint line':v.z<0?'E / B  •  Exit by the crystals':'Drive north to the beacon'
  if(!s.link)return hypot(p.x-v.x,p.z-v.z)>2.6?'Walk back to the rover':'E / B  •  Board your rover'
  if(resource(s.bag,'ore')<3)return hypot(p.x-1.4,p.z+3)>3.5?'Walk to the blue crystals':'Hold Space / A  •  Gather crystals'
  return hypot(p.x+1.7,p.z+3)>4.5?'Move closer to the beacon':'Q / C  •  Build the beacon'
}`},
    {id:'defense',source:`function raid(mode){
  const hp=mode?4:3
  s.foes.push({x:-8,y:0,z:0,hp:hp})
  s.foes.push({x:7,y:0,z:-5,hp:hp})
  s.foes.push({x:mode?-3:3,y:0,z:6,hp:hp})
}
function defend(p,base,fire){
  if(!s.wave2&&tick-s.night>=192){s.wave2=true;raid(1);sound('alarm')}
  for(let foe of s.foes){
    if(!foe.hp)continue
    seekPoint(foe,base.x,base.y,s.wave2?2.6:2,.95,base.z)
    if(strike(foe,base,1,1.1,28)){sound('hit');s.hit=tick}
    if(base.hp<=0)return
    if(fire&&strike(p,foe,2,s.range,12)){
      s.last=tick;s.tx=foe.x;s.tz=foe.z;sound('shot')
    }
    if(foe.hp)strike(base,foe,1,3.5,45)
    if(foe.hp===0){s.kills++;s.points+=100}
  }
}`},
    {id:'horizon',source:`function canyon(dark){
  surface('sand',0,-.24,.5,30,.45,24,dark?'#43386b':'#ca7052')
  surface('stone',0,-.04,.4,5,.07,15,dark?'#27274a':'#794458')
  for(let k=0;k<11;k++){
    const z=k*1.35-6
    box(0,.015,z,.09,.03,.62,dark?'#f5a557':'#ffcc78')
    for(let signX of [-1,1]){
      const x=signX*(9.7+abs(sin(k*1.91))*1.3)
      const h=1.2+abs(cos(k*.48))*2.6
      cylinder(x,h*.42,z,1.44,h,dark?'#272244':'#a2443f')
      cylinder(x,h*.96,z,1.2,.38,dark?'#573660':'#ff9954')
      if(k%3===0)model('rock',signX*7.45,.34,z,1.2,dark?'#52335a':'#8c3d40')
      box(signX*2.42,.035,z,.15,.06,1.15,k%2===0?'#fed66a':'#261f4d')
    }
  }
  for(let k=0;k<16;k++){
    const x=k*1.75-13
    cylinder(x,1,-9,.91,2.6+sin(k)*1.3,dark?'#201d44':'#95373a')
    if(dark)sphere(x,2.8+.6*sin(time+k),-6,.05,'#ffdf87')
  }
  for(let side of [-1,1]){
    cylinder(2.95*side,.85,-1,.2,1.7,'#291f44')
    cylinder(2.95*side,1.65,-1,.24,.5,'#6cffd2')
    for(let n=0;n<4;n++)box(side*4.9,.04,2+n*.48,.62,.07,.18,'#ffbd64')
  }
  if(!s.link)box(0,.06,-1,5.8,.08,.12,'#6cffd2')
}
function relay(base,ore){
  cylinder(base.x,.15,base.z,1.1,.3,'#151f42')
  cylinder(base.x,.32,base.z,.92,.1,tick-s.hit<5?'#ff5c6c':'#ffdb68')
  cylinder(base.x,.6,base.z,.58,.6,'#233159')
  if(base.hp){
    cylinder(base.x,1.36,base.z,.34,1.6,'#6afddd')
    sphere(base.x,2.21,base.z,.47,'#fff5d1')
    for(let k=0;k<10;k++)sphere(base.x+.85*cos(time*2+k*.63),1.8,base.z+.85*sin(time*2+k*.63),.08,'#ffb55f')
  }else{
    model('tower',base.x,1.13,base.z,1.65,'#f89d33')
  }
  for(let k=0;k<ore.stock;k++){
    model('gem',ore.x+.6*cos(k),.55+.13*sin(k+time*3),ore.z+.6*sin(k),.72,'#62f5fe',time+k)
  }
}`},
  ],
}
