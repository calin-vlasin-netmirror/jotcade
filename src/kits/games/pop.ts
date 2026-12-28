import {scenery,tint} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

export const popKit:Kit={
  id:'pop',name:'Quick tap',pitch:'Targets pop up for a moment. Hit the right ones first.',
  objective:say('Hit the good targets before they hide. Tap, or arrows and Space.',
    'Lovește țintele bune înainte să dispară. Atinge sau folosește săgeți și Spațiu.'),
  controls:'Tap, or arrows and Space',seconds:45,
  goal:(level,seconds)=>Math.round(seconds*pick(level,9,11,12)/10)*10,
  roles:{
    good:{label:'Tap these',choices:['rabbit','star','coin','gem','heart','fish','mushroom','robot']},
    bad:{label:'Avoid these',choices:['enemy','rock','wolf','cloud']},
  },
  begin:'i.tap||i.pressA||i.pressLeft||i.pressRight||i.pressUp||i.pressDown',
  build(spec){
    const level=spec.level
    return {init:`${setup(spec,spec.goal)}
s.spots=[]; s.next=10; s.at=5; s.keys=false;
for(let k=0;k<12;k++)s.spots.push({x:168+k%4*208,y:176+floor(k/4)*132,k:-1,left:0,up:0,full:1});`,
    update:`let run=kitRun();
if(run){
  let col=s.at%4,row=floor(s.at/4);
  if(i.pressLeft||i.pressRight||i.pressUp||i.pressDown)s.keys=true;
  if(i.tap)s.keys=false;
  col=clamp(col+i.pressRight-i.pressLeft,0,3);
  row=clamp(row+i.pressDown-i.pressUp,0,2);
  s.at=row*4+col;
  let pace=1-s.clock/s.full;
  s.next--;
  if(s.next<=0){
    s.next=round(${pick(level,19,16,13)}-pace*6);
    let free=s.spots.filter(p=>p.k<0&&p.up===0);
    if(free.length){
      let p=free[floor(kitRand()*free.length)];
      let r=kitRand();
      p.k=r<${pick(level,.2,.28,.35)}?1:r>0.93?2:0;
      p.full=round((${pick(level,46,38,31)}-pace*10)*(p.k===2?0.75:1));
      p.left=p.full;
    }
  }
  let hit=-1;
  if(run===1&&i.tap){
    for(let k=0;k<12;k++)if(hypot(i.x-s.spots[k].x,i.y-s.spots[k].y)<72)hit=k;
    if(hit>=0)s.at=hit;
  }else if(run===1&&i.pressA)hit=s.at;
  if(hit>=0){
    let p=s.spots[hit];
    if(p.k<0)s.streak=0;
    else{
      if(p.k===1){
        s.streak=0; s.shake=10;
        kitAward(-30,p.x,p.y,s.look.bad); sound('hit');
      }else{
        s.streak++;
        // Fast reactions earn up to 10 extra points.
        kitAward((p.k===2?40:10)+round(10*p.left/p.full)+min(10,floor(s.streak/5)*2),p.x,p.y,p.k?'#ffd54a':s.look.good);
        sound(p.k===2?'spark':'coin');
      }
      p.k=-1; p.up=0;
    }
  }
  for(let p of s.spots){
    if(p.k>=0){
      p.left--;
      p.up=min(1,p.up+0.25);
      if(p.left<=0){if(p.k!==1)s.streak=0;p.k=-1;}
    }else p.up=max(0,p.up-0.25);
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
for(let k=0;k<12;k++){
  let p=s.spots[k];
  rect(p.x-84,p.y-50,168,108,c.panel,30);
  circle(p.x,p.y+4,46,c.tile);
  if(s.keys&&k===s.at)rect(p.x-84,p.y+52,168,6,c.accent,3);
  if(p.k>=0){
    let size=24+56*p.up;
    if(p.k===2)circle(p.x,p.y+2,46,'rgba(255,213,74,0.4)');
    if(p.k===1)sprite(${quote(spec.bad)},p.x,p.y+4,size,c.bad);
    else sprite(${quote(spec.good)},p.x,p.y+4,size,p.k===2?'#ffd54a':${quote(tint(spec.good))});
    rect(p.x-34,p.y+44,68*p.left/p.full,5,p.k===1?c.bad:c.good,2);
  }
}
if(s.streak>4)text(${quote('Streak ')}+s.streak+'[[ro]]Serie '+s.streak,480,520,22,c.ink);
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Tap fast. Leave the bad ones alone.','Atinge repede. Pe cele rele lasă-le în pace.'))});`,helpers:''}
  },
}
