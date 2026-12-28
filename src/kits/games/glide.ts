import {scenery,tint} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

export const glideKit:Kit={
  id:'glide',name:'Glide',pitch:'One button. Stay in the air and thread the gaps.',
  objective:say('Tap or press Space to rise. Fly through the gaps and collect items.',
    'Atinge sau apasă Spațiu ca să urci. Treci printre porți și adună obiecte.'),
  controls:'Tap or Space',seconds:60,
  goal:(level,seconds)=>Math.round(seconds*pick(level,5,6,7)/10)*10,
  roles:{
    hero:{label:'Flyer',choices:['ship','cloud','fish','rabbit','robot','ball','star']},
    good:{label:'Collect these',choices:['coin','gem','star','heart','flower','potion','key']},
  },
  begin:'i.tap||i.pressA',
  build(spec){
    const level=spec.level
    return {init:`${setup(spec,spec.goal,3)}
s.y=250; s.v=0; s.gates=[]; s.next=0; s.safe=0; s.gap=270; s.run=0;`,
    update:`let run=kitRun();
if(run){
  let pace=1-s.clock/s.full;
  let speed=${pick(level,6.4,7.4,8.4)}+pace*2;
  if(i.tap||i.pressA){s.v=-8.6;sound('jump');}
  s.v=min(11,s.v+0.68);
  s.y+=s.v;
  s.run+=speed;
  if(s.y<96){s.y=96;s.v=0;}
  if(s.y>506){s.y=506;s.v=-9;}
  if(s.safe>0)s.safe--;
  s.next-=speed;
  if(s.next<=0){
    s.next=${pick(level,320,300,285)};
    // Consecutive gaps stay within reach of the climb and the fall.
    s.gap=clamp(s.gap+(kitRand()-0.5)*${pick(level,190,230,260)},190,410);
    s.gates.push({x:1010,y:s.gap,h:${pick(level,216,190,168)},done:false,got:false,gold:kitRand()>0.86});
  }
  for(let k=s.gates.length-1;k>=0;k--){
    let g=s.gates[k];
    g.x-=speed;
    if(!g.got&&hypot(g.x-230,g.y-s.y)<52){
      g.got=true;
      kitAward(g.gold?30:10,230,s.y,g.gold?'#ffd54a':s.look.good);
      sound(g.gold?'spark':'coin');
    }
    if(!s.safe&&abs(g.x-230)<56&&abs(s.y-g.y)>g.h/2-19){
      s.safe=48; g.done=true;
      kitCrash(230,s.y);
    }
    if(!g.done&&g.x<174){
      g.done=true; s.streak++;
      kitAward(10+min(10,floor(s.streak/4)*2),230,s.y,s.look.accent);
    }
    if(g.x<-70)s.gates.splice(k,1);
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
for(let g of s.gates){
  let top=g.y-g.h/2,low=g.y+g.h/2;
  rect(g.x-34,70,68,top-70,c.tile);
  rect(g.x-44,top-26,88,26,c.accent,8);
  rect(g.x-34,low,68,540-low,c.tile);
  rect(g.x-44,low,88,26,c.accent,8);
  rect(g.x-26,70,8,top-96,'rgba(255,255,255,0.18)');
  rect(g.x-26,low+26,8,540-low,'rgba(255,255,255,0.18)');
  if(!g.got)sprite(${quote(spec.good)},g.x,g.y+sin(time*4)*5,g.gold?50:40,g.gold?'#ffd54a':${quote(tint(spec.good))});
}
for(let k=0;k<4;k++)circle(196-k*20-s.run%9,s.y+6+sin(time*9+k)*4,7-k*1.4,c.ink);
if(s.safe%8<5)sprite(${quote(spec.hero)},230,s.on?s.y:s.y+sin(time*3)*9,66,c.accent,clamp(s.v*0.05,-0.4,0.6));
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Tap or press Space to rise through the gaps.','Atinge sau apasă Spațiu ca să urci printre porți.'))});`,helpers:''}
  },
}
