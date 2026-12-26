import type {CreativeProject} from '../types'

// Every system below is ordinary editable project code. It uses the same
// interpreter and entity API available to generated games and their replays.
export const skyforge:CreativeProject={
  version:1,format:'2d',title:'Skyforge Station',
  objective:'Bring blue and gold crystals to the forge to build three shields. Move with arrows or hold the track. Use Space or tap to pulse nearby drones.',
  memory:'A sky rail under siege. The forge needs one blue and one gold crystal per shield. Each courier carries one crystal. Two players can divide the route. Pulse drones before they damage the forge.',
  scenes:[],scripts:[
    {id:'init',source:`ecsSpawn('core',{position:{x:480,y:330},health:{hp:4,max:4},inventory:{},forge:{target:3}});
ecsSpawn('west',{position:{x:100,y:330},mine:{ore:'blue',color:'#51ecff'}});
ecsSpawn('east',{position:{x:860,y:330},mine:{ore:'gold',color:'#ffce63'}});
ecsSpawn('pilot',{position:{x:480,y:330},motion:{speed:300},inventory:{},cooldown:{},courier:{color:'#65ffce',points:0,pulse:-1}});
if(i.paired)ecsSpawn('wing',{position:{x:480,y:330},motion:{speed:300},inventory:{},cooldown:{},courier:{color:'#ff91ea',points:0,pulse:-1}});
s.wave=0; s.flash=-1; s.hit=-1;`},
    {id:'update',source:`if(tick%84===30)launchDrone();
ecsStep();
courierTurn('pilot',i);
if(i.paired) courierTurn('wing',i.partner);
for(let bot of ecsQuery('drone')){
  if(ecsNear(bot,'core',36)){
    ecsDamage('core',1); ecsDestroy(bot); s.hit=time;
  }
}
for(let delivery of ecsEvents('deposit'))reward(delivery.id,100);
for(let blast of ecsEvents('stopped'))reward(blast.id,50);
if(ecsCraft('core',{blue:1,gold:1},{shield:1})){
  ecsHeal('core',1); s.flash=time;
}
let one=ecsGet('pilot','courier','points');
let two=i.paired?ecsGet('wing','courier','points'):0;
if(i.customDuo){emitEvent('duoP1',one);emitEvent('duoP2',two);}
score(one+two);
if(ecsGet('core','health','hp')===0)lose();
else if(ecsStock('core','shield')>=ecsGet('core','forge','target'))win();`},
    {id:'draw',source:`skyline();
let core=ecsGet('core','position');
let hp=ecsGet('core','health');
let shields=ecsStock('core','shield');
let target=ecsGet('core','forge','target');
let tint=time-s.hit<.35?'#ff526f':'#72ffcb';
for(let j=0;j<3;j++)tower(100+380*j,j===1?tint: j===0?'#51ecff':'#ffce63');
rect(56,365,848,16,'#14152e',8);
rect(63,365,834,3,'#afd9ff');
for(let k=0;k<17;k++)rect(78+49*k,372,24,3,'#4b6081');
for(let id of ecsQuery('mine')){
  let p=ecsGet(id,'position'); let mine=ecsGet(id,'mine');
  let high=p.y-68+5*sin(3*time+p.x);
  circle(p.x,high,42,'#090e2944');
  circle(p.x,high,34,mine.color+'22');
  sprite('gem',p.x,high,42,mine.color);
  text(mine.ore==='blue'?'AZURE':'SOLAR',p.x,p.y-124,15,mine.color);
}
circle(core.x,236,60,'#060e23aa');
circle(core.x,236,50,tint+'22');
for(let j=0;j<10;j++){
  let a=j*PI/5+time*.25;
  line(core.x+54*cos(a),236+54*sin(a),core.x+60*cos(a),236+60*sin(a),tint,3);
}
sprite('star',core.x,236,55,tint,time*.28);
burst(core.x,236,time-s.flash,tint,110,18);
burst(core.x,296,time-s.hit,'#ff695d',76,14);
text('FORGE',core.x,155,17,'#ffffff');
for(let bot of ecsQuery('drone')){
  let x=ecsGet(bot,'position','x');
  let y=307+5*sin(time*5+x);
  circle(x,y,27,'#ff285533');
  sprite('enemy',x,y,40,'#ff557c');
}
for(let id of ecsQuery('courier'))showPilot(id);
rect(24,19,912,68,'#07122ddb',18);
text('SKYFORGE',47,52,20,'#f4ffff','left');
text('Hull',246,52,17,'#9eafd1','right');
for(let k=0;k<hp.max;k++)rect(258+k*18,42,13,20,k<hp.hp?tint:'#415279',4);
sprite('gem',411,52,24,'#51ecff');text(ecsStock('core','blue'),438,52,22,'#ffffff');
text('+',466,52,18,'#95abd5');
sprite('gem',492,52,24,'#ffce63');text(ecsStock('core','gold'),518,52,22,'#ffffff');
text('Shields   '+shields+' / '+target,683,52,20,tint);
text(score()+' pts',911,52,19,'#f8ffff','right');
rect(89,436,782,82,'#0a1131ed',18);
text('Return one of each crystal to the forge for a shield',480,460,22,'#f8fafb');
text('Move   ←  →  or hold the track      •      Pulse nearby drones   Space or tap',480,492,17,'#aec5f5');`},
    {id:'couriers',source:`function courierTurn(id,keys){
  let x=ecsGet(id,'position','x');
  let dx=keys.click?clamp((keys.x-x)/10,-1,1):keys.right-keys.left;
  ecsDrive(id,dx,0);
  ecsSet(id,'position','x',clamp(ecsGet(id,'position','x'),100,860));
  for(let station of ecsQuery('mine')){
    if(ecsNear(id,station,28)&&ecsStock(id,'blue')+ecsStock(id,'gold')===0){
      ecsGive(id,ecsGet(station,'mine','ore'),1);
    }
  }
  if(ecsNear(id,'core',38)){
    for(let ore of ['blue','gold']){
      if(ecsTransfer(id,'core',ore,1))ecsEmit('deposit',id,ore);
    }
  }
  if((keys.a||keys.tap)&&ecsUse(id,'pulse',.7)){
    ecsSet(id,'courier','pulse',time);
    for(let bot of ecsQuery('drone')){
      if(ecsNear(id,bot,130)&&ecsDamage(bot,1)===0){
        ecsDestroy(bot); ecsEmit('stopped',id,bot);
      }
    }
  }
}
function reward(id,points){
  ecsSet(id,'courier','points',ecsGet(id,'courier','points')+points);
}
function launchDrone(){
  let dir=s.wave%2===0?1:-1;
  let speed=84+min(90,s.wave*6);
  s.wave++;
  ecsSpawn('bot'+s.wave,{position:{x:480-450*dir,y:307},motion:{vx:speed*dir},health:{hp:1,max:1},drone:{}});
}`},
    {id:'backdrop',source:`function skyline(){
  gradient('#111839','#b45176');
  for(let j=0;j<65;j++)circle(rand()*960,rand()*270,rand()*1.4+.4,'#dbefffab');
  circle(704,209,135,'#ffb77f19');
  circle(704,209,109,'#ffc49920');
  circle(704,209,92,'#ffd192');
  circle(676,186,83,'#452e5e');
  for(let j=0;j<22;j++){
    let x=j*51-70; let y=220+rand()*125;
    triangle(x-134,375,x,y,x+122,375,'#603c68');
    triangle(x-134,375,x,y,x-21,375,'#41345d');
  }
  for(let j=0;j<18;j++){
    let x=j*58-23;let y=295+rand()*146;
    rect(x,y,57,540-y,'#222344');
    rect(x+15,y-16,23,17,'#222344');
    rect(x+6,y+12,7,18,'#fcaa8b66');
  }
  rect(0,425,960,120,'#101733');
}
function tower(x,tint){
  line(x-65,382,x+36,542,'#111329',20);
  line(x+65,382,x-36,542,'#111329',20);
  rect(x-24,381,48,162,'#1d2140');
  rect(x-8,383,16,159,tint+'66');
  rect(x-72,372,144,26,'#11172c',6);
  rect(x-55,381,110,4,tint,2);
}
function showPilot(id){
  let player=ecsGet(id,'courier');
  let x=ecsGet(id,'position','x');
  let y=338+4*sin(time*6)-(id==='wing'?41:0);
  let age=time-player.pulse;
  if(age<.38){
    for(let j=0;j<30;j++){
      let a=j*PI/15; let r=age*330;
      line(x+r*cos(a),y+r*sin(a),x+r*cos(a+.14),y+r*sin(a+.14),player.color,2);
    }
  }
  sprite('robot',x,y,45,player.color);
  if(ecsReady(id,'pulse'))rect(x-12,y+23,24,3,player.color,2);
  if(ecsStock(id,'blue'))sprite('gem',x,y-35,22,'#51ecff');
  if(ecsStock(id,'gold'))sprite('gem',x,y-35,22,'#ffce63');
  if(i.paired)text(id==='pilot'?'P1':'P2',x+30,y-8,14,player.color);
}`},
  ],
}
