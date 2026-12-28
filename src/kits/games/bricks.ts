import {scenery,tint} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

export const bricksKit:Kit={
  id:'bricks',name:'Brick breaker',pitch:'Angle the ball and clear wall after wall.',
  objective:say('Keep the ball in play and break every brick. Move or drag the paddle.',
    'Ține mingea în joc și sparge toate cărămizile. Mișcă sau trage paleta.'),
  controls:'Left and Right, or drag',seconds:75,
  goal:(level,seconds)=>Math.round(seconds*pick(level,4,5,6)/10)*10,
  roles:{good:{label:'Bonus item',choices:['star','gem','heart','coin','flower','potion']}},
  begin:'i.tap||i.pressLeft||i.pressRight',
  build(spec){
    const level=spec.level
    return {init:`${setup(spec,spec.goal,3)}
s.x=480; s.w=${pick(level,170,146,124)}; s.wall=0; s.bricks=[]; s.balls=[]; s.drops=[]; s.wide=0;
buildWall();
serve();`,
    update:`let run=kitRun();
if(run){
  if(i.click)s.x+=clamp(i.x-s.x,-34,34);
  else s.x+=(i.right-i.left)*19;
  let half=(s.w+(s.wide>0?56:0))/2;
  if(s.wide>0)s.wide--;
  s.x=clamp(s.x,half+8,952-half);
  for(let n=s.balls.length-1;n>=0;n--){
    let b=s.balls[n];
    if(b.wait>0){b.wait--;b.x=s.x;b.y=466;continue;}
    for(let step=0;step<3;step++){
      b.x+=b.vx/3; b.y+=b.vy/3;
      if(b.x<11){b.x=11;b.vx=abs(b.vx);}
      if(b.x>949){b.x=949;b.vx=-abs(b.vx);}
      if(b.y<84){b.y=84;b.vy=abs(b.vy);}
      if(b.vy>0&&b.y>468&&b.y<492&&abs(b.x-s.x)<half+10){
        let turn=clamp((b.x-s.x)/half,-1,1)*1.02;
        let speed=min(${pick(level,14,15.5,17)},hypot(b.vx,b.vy)+0.12);
        b.vx=sin(turn)*speed; b.vy=-cos(turn)*speed; b.y=468;
        s.streak=0;
        sound('step');
      }
      if(b.y<340)strike(b);
    }
    if(b.y>560)s.balls.splice(n,1);
  }
  if(!s.balls.length){
    kitCrash(s.x,470);
    if(s.lives>0)serve();
  }
  for(let k=s.drops.length-1;k>=0;k--){
    let d=s.drops[k];
    d.y+=5;
    if(d.y>456&&d.y<500&&abs(d.x-s.x)<half+20){
      s.drops.splice(k,1);
      s.wide=240;
      kitAward(20,d.x,440,s.look.good); sound('power');
      if(s.balls.length<3)s.balls.push({x:s.x,y:466,vx:4,vy:-9,wait:0});
    }else if(d.y>560)s.drops.splice(k,1);
  }
  if(!s.bricks.length){
    s.wall++;
    kitAward(100,480,300,s.look.accent); sound('win');
    buildWall();
    for(let b of s.balls){if(b.y<340){b.y=360;b.vy=abs(b.vy);}}
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
rect(0,74,960,466,'rgba(8,10,24,0.28)');
for(let b of s.bricks){
  rect(b.x-43,b.y-14,86,28,c.mix[b.c],7);
  rect(b.x-39,b.y-11,78,6,'rgba(255,255,255,0.35)',3);
  if(b.hp>1)rect(b.x-43,b.y+8,86,6,c.ink,3);
  if(b.gift)sprite(${quote(spec.good)},b.x,b.y,24,c.ink);
}
for(let d of s.drops)sprite(${quote(spec.good)},d.x,d.y,40,${quote(tint(spec.good))},sin(time*4)*0.3);
let half=(s.w+(s.wide>0?56:0))/2;
rect(s.x-half,476,half*2,18,s.wide>0?c.good:c.accent,9);
rect(s.x-half+6,478,half*2-12,5,'rgba(255,255,255,0.45)',3);
for(let b of s.balls){
  circle(b.x-b.vx*0.8,b.y-b.vy*0.8,7,'rgba(255,255,255,0.35)');
  circle(b.x,b.y,11,c.ink);
}
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Move or drag the paddle. Keep the ball in play.','Mișcă sau trage paleta. Nu lăsa mingea să cadă.'))});`,
    helpers:`function buildWall(){
  s.bricks=[];
  let rows=${pick(level,4,5,6)};
  for(let r=0;r<rows;r++)for(let k=0;k<10;k++){
    // Every wall has a different outline, never a repeated blank rectangle.
    let gap=s.wall%4===1&&(k+r)%5===2||s.wall%4===2&&(k===4||k===5)&&r>0||s.wall%4===3&&(k+r)%2===0&&r%2===1;
    if(gap)continue;
    s.bricks.push({x:62+k*93,y:112+r*34,c:(r+s.wall)%6,hp:r===0&&(s.wall>0||${level==='hard'})?2:1,gift:(k*7+r*3+s.wall*5)%13===4});
  }
}
function serve(){
  s.balls.push({x:s.x,y:466,vx:s.lives%2?3.4:-3.4,vy:${pick(level,-9,-10.4,-12)},wait:18});
}
function strike(b){
  for(let k=0;k<s.bricks.length;k++){
    let q=s.bricks[k];
    let dx=b.x-q.x,dy=b.y-q.y;
    if(abs(dx)>53||abs(dy)>24)continue;
    if(53-abs(dx)<24-abs(dy))b.vx=dx<0?-abs(b.vx):abs(b.vx);
    else b.vy=dy<0?-abs(b.vy):abs(b.vy);
    q.hp--;
    if(q.hp>0){sound('step');return;}
    s.streak++;
    kitAward(10+min(20,(s.streak-1)*2),q.x,q.y,s.look.mix[q.c]);
    sound('glass');
    if(q.gift)s.drops.push({x:q.x,y:q.y});
    s.bricks.splice(k,1);
    return;
  }
}`}
  },
}
