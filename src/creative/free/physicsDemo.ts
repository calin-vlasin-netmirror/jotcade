import type {CreativeProject} from '../types'

// Editable like a generated project. Scores use physical displacement and
// rotation, never the aim guide. Missing a tower consumes a real throw.
export const physicsDemo:CreativeProject={
  version:1,format:'3d',title:'Lantern Strike',
  objective:'Break all lanterns on three sky bridges. Aim with Left / Right and press A to roll. Or tap a lantern to aim and launch. Time the last bridge to slip past its moving gate.',
  memory:'A twilight festival in a mountain city. Three bowling lanes with one, two and three lantern towers. The last has a sliding gate. Each box earns points once after real rigid-body displacement or tipping. Preview the shot with the dotted guide. After each throw, clear the fallen boxes, keep remaining obstacles and reset the ball.',
  scenes:[],
  scripts:[
    {id:'init',source:`s.points=0;s.flash=-5;s.mx=0;s.my=0;s.mz=0;s.aim=0
openLane()`},
    {id:'update',source:`const b=s.ball
if(!s.fired){
  s.aim=clamp(s.aim+(i.right-i.left)*.125,-3.5,3.5)
  if(i.tap)s.aim=clamp((i.x-480)/40,-3.5,3.5)
  b.x=s.aim
  if(i.pressA||i.tap||i.pressUp){
    s.fired=true;s.at=time;s.left--
    impulse3D(b,0,0,-57)
  }
}
if(stage()===3){
  const gate=s.bodies[4]
  gate.vx=(2.85*cos(stageTime()*2.4)-gate.x)*30
}
stepBodies3D(s.bodies,-18)
for(let k=0;k<s.towers.length;k++){
  const target=s.towers[k]
  if(!target.fallen&&s.fired&&(abs(target.x-target.ox)>.7||abs(target.z+6)>.7||abs(target.y-target.oy)>.55||abs(target.pitch)>.75||abs(target.roll)>.75)){
    target.fallen=true;s.down++;s.points+=100
    s.mx=target.x;s.my=target.y;s.mz=target.z;s.flash=time
    score(s.points)
  }
}
if(s.fired&&time-s.at>1.55){
  if(s.down===s.total){
    s.points+=s.left*25;score(s.points)
    if(stage()===3){win();return}
    stage(stage()+1)
    openLane()
  }else if(s.left===0){lose()}
  else{resetBall()}
}`},
    {id:'draw',source:`const b=s.ball
const t=s.fired?time-s.at:0
const dolly=timeline(t,[[0,0],[.6,4.1],[1.26,4.1],[1.55,0]])
sky(stage()===2?'#26235c':'#514b9b',stage()===2?'#c39be9':'#ffb07f')
camera(0,4+.07*dolly,9.8-dolly,0,.6,-3.6-.65*dolly,46)
festival()
bridge()
if(!s.fired){
  const r=raycast3D(s.bodies,s.aim,.62,3,0,0,-1,9,0)
  for(let j=1;j<15;j++){
    if(j*.59<r.distance)sphere(s.aim,.09,3-j*.59,.062,stage()===3&&r.index===4?'#ff956b':'#bafaf4')
  }
}
for(let k=0;k<s.towers.length;k++){
  const q=s.towers[k]
  if(!q.cleared&&q.y>-4)lantern(q)
}
if(stage()===3){
  const gate=s.bodies[4]
  drawBody3D(gate,'#2084b1')
  box(gate.x,1.24,gate.z,1.26,.1,.59,'#8dfaff')
  box(gate.x,.66,gate.z+.29,.54,.54,.06,'#1d3458',0,0,.785)
  box(gate.x,.66,gate.z+.35,.31,.31,.05,'#8dfaff',0,0,.785)
}
if(b.y>-3){
  drawBody3D(b,'#46ddd9')
  const thumb=localPoint3D(b,0,.21,.5)
  const left=localPoint3D(b,-.19,.36,.35)
  const right=localPoint3D(b,.19,.36,.35)
  sphere(thumb.x,thumb.y,thumb.z,.134,'#1b325c')
  sphere(left.x,left.y,left.z,.127,'#1b325c')
  sphere(right.x,right.y,right.z,.127,'#1b325c')
}
burst3D(s.mx,s.my,s.mz,time-s.flash,'#ffe884',2,14)
scoreboard()`},
    {id:'lane',source:`function openLane(){
  s.down=0;s.total=stage()*2;s.aim=0
  s.left=stage()+2
  s.bodies=[sphereBody3D(0,.62,3,.62,3),boxBody3D(0,-.3,-3.5,9,.6,16,0),
    boxBody3D(-4.55,.2,-3.5,.3,.7,16,0),boxBody3D(4.55,.2,-3.5,.3,.7,16,0)]
  if(stage()===3){
    const gate=boxBody3D(2.85,.63,-2,1.2,1.26,.56,0)
    gate.kinematic=true;s.bodies.push(gate)
  }
  s.towers=[]
  for(let j=0;j<stage();j++){
    const x=stage()===1?0:stage()===2?-1.75+3.5*j:-2.5+2.5*j
    for(let h=0;h<2;h++){
      const q=boxBody3D(x,.5+h,-6,1,1,1,.85)
      q.ox=x;q.oy=.5+h;q.fallen=false;q.cleared=false
      s.towers.push(q)
    }
  }
  resetBall()
}
function resetBall(){
  s.fired=false;s.at=-1
  s.ball=sphereBody3D(s.aim,.62,3,.62,3)
  s.bodies=s.bodies.slice(0,stage()===3?5:4)
  s.bodies[0]=s.ball
  for(let q of s.towers){
    if(!q.fallen)s.bodies.push(q)
    else q.cleared=true
  }
}`},
    {id:'lanterns',source:`function lantern(q){
  drawBody3D(q,q.fallen?'#9b455f':q.oy>1?'#ff7042':'#e22e58')
  box(q.x,q.y,q.z,1.018,.12,1.018,'#ffdc78',q.yaw,q.pitch,q.roll)
  box(q.x,q.y,q.z,.12,1.018,1.024,'#ffe79c',q.yaw,q.pitch,q.roll)
  if(!q.fallen){
    const badge=localPoint3D(q,0,0,.515)
    const wick=localPoint3D(q,0,0,.555)
    box(badge.x,badge.y,badge.z,.39,.39,.04,'#72274f',q.yaw,q.pitch,q.roll+.785)
    box(wick.x,wick.y,wick.z,.25,.25,.04,'#ffed8b',q.yaw,q.pitch,q.roll+.785)
  }
}
function bridge(){
  drawBody3D(s.bodies[1],'#453766')
  for(let j=0;j<17;j++){
    box(-4.16+.52*j,.003,-3.5,.512,.012,16,j%2===0?'#423d6b':'#484273')
  }
  for(let side=-1;side<=1;side+=2){
    box(side*4.55,.2,-3.5,.3,.7,16,'#a23753')
    box(side*4.55,.57,-3.5,.36,.065,16,'#ffd279')
    box(side*4.1,.019,-3.5,.08,.025,16,'#ffc37e')
    for(let j=0;j<5;j++){
      const z=2.5-3*j
      cylinder(side*4.57,.55,z,.18,1.6,'#602449')
      cylinder(side*4.57,1.32,z,.23,.12,'#ffd573')
      sphere(side*4.57,1.59,z,.25,'#ffb052')
      cone(side*4.57,1.92,z,.34,.27,'#382552')
    }
  }
  for(let k=0;k<4;k++){
    const z=1.2-2*k
    box(-3.39,.028,z,.55,.022,.065,'#a497c4',-.72)
    box(-3.02,.028,z,.55,.022,.065,'#a497c4',.72)
    box(3.02,.028,z,.55,.022,.065,'#a497c4',-.72)
    box(3.39,.028,z,.55,.022,.065,'#a497c4',.72)
  }
}`},
    {id:'festival',source:`function festival(){
  sphere(8,3,-34,4,'#ffe198')
  for(let j=0;j<18;j++){
    const x=-34+j*4
    cone(x,-9,-31+sin(j*4)*3,8,15+8*cos(j*3.7),'#6c558d')
  }
  for(let side=-1;side<=1;side+=2){
    for(let j=0;j<4;j++){
      const x=side*(6.8+j*3.8)
      const z=-18+4*j
      const height=2+sin(j*4.6+side)*1.4
      cylinder(x,height-9.3,z,1.6,10,'#443459')
      for(let k=0;k<3;k++){
        const y=height-1.85*k
        box(x,y,z,1.6+k*.33,1.35,1.6+k*.33,'#9a3b57')
        box(x,y,z,1.65+k*.33,.49,1.65+k*.33,'#ffd480')
        for(let col=-1;col<2;col++)box(x+col*(.41+.08*k),y,z,.09,.6,1.69+k*.33,'#762a52')
        cone(x,y+.96,z,2.05+k*.34,1.18,'#26325c')
      }
      cone(x,height+2,z,.11,1.7,'#ffbf70')
    }
  }
  for(let k=0;k<29;k++){
    const x=18*sin(k*7.44)+.18*sin(time+k)
    const y=-1+8*((k*.37+.033*time)%1)
    const z=-14-13*((k*.79)%1)
    cylinder(x,y,z,.16,.43,k%2?'#ff8c53':'#ffca64')
    cylinder(x,y+.22,z,.17,.06,'#6c2843')
  }
}
function scoreboard(){
  rect(24,20,218,54,'#171637e6',16)
  text('BRIDGE   '+stage()+' / 3',133,47,24,'#fff0c5')
  rect(718,20,218,54,'#171637e6',16)
  text('DOWN   '+s.down+' / '+s.total,827,47,24,'#ffe78a')
  rect(376,20,208,54,'#171637e6',16)
  text(s.left===0?'FINAL ROLL':s.left===1?'1   THROW':s.left+'   THROWS',480,47,24,'#b1f7e5')
  if(!s.fired){
    rect(182,482,596,42,'#171637eb',17)
    text(stage()===3?'Time the sliding gate   ·   A or tap to roll':'Aim with ← → and press A   ·   Or tap a lantern',480,503,22,'#f2f7ff')
  }
}`},
  ],
}
