import {scenery,tint} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

export const stackKit:Kit={
  id:'stack',name:'Stack tower',pitch:'Drop each floor at the right moment. Perfect drops grow it back.',
  objective:say('Drop each block on the tower. Perfect drops are worth more.',
    'Lasă fiecare bloc pe turn. Potrivirile perfecte valorează mai mult.'),
  controls:'Tap or Space',seconds:60,
  goal:(level,seconds)=>Math.round(seconds*pick(level,7,9,10)/10)*10,
  roles:{good:{label:'Tower topper',choices:['star','flower','heart','gem','rabbit','tree','lantern','lighthouse']}},
  begin:'i.tap||i.pressA',
  build(spec){
    const level=spec.level
    return {init:`${setup(spec,spec.goal,3)}
s.tower=[{x:480,w:260,c:0}]; s.bits=[]; s.floor=0; s.cam=0; s.dir=1; s.bx=160; s.bw=260; s.wait=0;`,
    update:`let run=kitRun();
if(run){
  let speed=${pick(level,8,10,12)}+min(${pick(level,6,7,8)},s.floor*0.22);
  let top=s.tower[s.tower.length-1];
  if(s.wait>0)s.wait--;
  s.bx+=s.dir*speed;
  if(s.bx>870){s.bx=870;s.dir=-1;}
  if(s.bx<90){s.bx=90;s.dir=1;}
  if(run===1&&!s.wait&&(i.tap||i.pressA)){
    let off=s.bx-top.x;
    let left=s.bw-abs(off);
    if(left<=6){
      s.bits.push({x:s.bx,y:0,w:s.bw,v:0,c:(s.floor+1)%6});
      kitCrash(s.bx,300);
      // A lost block gives the next one some room back.
      s.bw=min(260,s.bw+50); top.w=max(top.w,s.bw);
      s.wait=12;
    }else{
      s.floor++;
      let perfect=abs(off)<=${pick(level,11,9,8)};
      if(perfect){
        s.streak++;
        s.bw=min(260,s.bw+(s.streak>1?16:6));
        s.tower.push({x:top.x,w:s.bw,c:s.floor%6});
        kitAward(20+min(20,s.streak*4),top.x,300,'#ffd54a'); sound('spark');
      }else{
        s.streak=0;
        let x=top.x+off/2;
        s.bits.push({x:off>0?x+left/2+abs(off)/2:x-left/2-abs(off)/2,y:0,w:abs(off),v:0,c:s.floor%6});
        s.bw=left;
        s.tower.push({x:x,w:left,c:s.floor%6});
        kitAward(10,x,300,s.look.good); sound('step');
      }
      if(s.tower.length>16)s.tower.shift();
      s.dir=kitRand()<0.5?1:-1;
      s.bx=s.dir>0?90:870;
      s.wait=5;
    }
  }
  for(let b of s.bits){b.v+=1.1;b.y+=b.v;}
  if(s.bits.length&&s.bits[0].y>460)s.bits.shift();
  s.cam+=(s.floor-s.cam)*0.22;
}`,
    draw:`${scenery(spec)}
let c=s.look;
let base=378,step=36,slide=(s.floor-s.cam)*step;
let n=s.tower.length;
for(let k=0;k<n;k++){
  let b=s.tower[n-1-k],y=base+k*step-slide;
  if(y>560)break;
  rect(b.x-b.w/2,y,b.w,step-3,c.mix[b.c],6);
  rect(b.x-b.w/2+4,y+4,max(4,b.w-8),6,'rgba(255,255,255,0.35)',3);
}
let ground=base+(s.floor+1)*step-slide;
if(ground<540)rect(0,ground,960,540-ground,c.panel);
for(let b of s.bits)rect(b.x-b.w/2,base-step+b.y,b.w,step-3,c.mix[b.c],6);
if(!s.wait){
  let y=base-step-slide;
  rect(s.bx-s.bw/2,y,s.bw,step-3,c.mix[(s.floor+1)%6],6);
  rect(s.bx-s.bw/2+4,y+4,max(4,s.bw-8),6,'rgba(255,255,255,0.35)',3);
  sprite(${quote(spec.good)},s.bx,y-20,36,${quote(tint(spec.good))});
}
text(${quote('Floor ')}+s.floor+'[[ro]]Etaj '+s.floor,924,96,24,c.ink,'right');
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Drop the block on the tower. Aim for perfect.','Lasă blocul pe turn. Țintește potrivirea perfectă.'))});`,helpers:''}
  },
}
