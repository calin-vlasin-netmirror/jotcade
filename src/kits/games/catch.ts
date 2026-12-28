import {scenery,tint} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

export const catchKit:Kit={
  id:'catch',name:'Catch',pitch:'Move under the good things. Let the bad ones fall.',
  objective:say('Catch the good items and dodge the bad ones. Move or drag.',
    'Prinde obiectele bune și ferește-te de cele rele. Mișcă sau trage.'),
  controls:'Left and Right, or drag',seconds:60,
  goal:(level,seconds)=>Math.round(seconds*pick(level,4,5,6)/10)*10,
  roles:{
    hero:{label:'Catcher',choices:['hero','robot','rabbit','wolf','car','boat']},
    good:{label:'Catch these',choices:['coin','gem','star','heart','flower','fish','potion','mushroom']},
    bad:{label:'Avoid these',choices:['rock','enemy','cloud','ball']},
  },
  begin:'i.tap||i.pressLeft||i.pressRight',
  build(spec){
    const level=spec.level
    return {init:`${setup(spec,spec.goal)}
s.x=480; s.items=[]; s.next=6;`,
    update:`let run=kitRun();
if(run){
  if(i.click)s.x+=clamp(i.x-s.x,-30,30);
  else s.x+=(i.right-i.left)*17;
  s.x=clamp(s.x,64,896);
  let pace=1-s.clock/s.full;
  s.next--;
  if(s.next<=0){
    s.next=round(${pick(level,20,16,13)}-pace*${pick(level,6,6,5)});
    let r=kitRand();
    s.items.push({x:70+kitRand()*820,y:84,v:${pick(level,5.4,6.6,7.8)}+pace*3+kitRand()*1.8,
      k:r<${pick(level,.2,.27,.34)}?2:r>0.94?1:0,t:kitRand()*6});
  }
  for(let k=s.items.length-1;k>=0;k--){
    let o=s.items[k];
    o.y+=o.v;
    if(o.y>404&&o.y<486&&abs(o.x-s.x)<68){
      s.items.splice(k,1);
      if(o.k===2){
        s.streak=0; s.shake=10;
        kitAward(-20,o.x,400,s.look.bad); sound('hit');
      }else{
        s.streak++;
        kitAward((o.k?50:10)+min(10,floor(s.streak/5)*2),o.x,400,o.k?'#ffd54a':s.look.good);
        sound(o.k?'spark':'coin');
      }
    }else if(o.y>570){
      if(o.k<2)s.streak=0;
      s.items.splice(k,1);
    }
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
rect(0,492,960,48,c.panel);
rect(0,490,960,4,c.accent);
for(let o of s.items){
  if(o.k===1)circle(o.x,o.y,33,'rgba(255,213,74,0.3)');
  if(o.k===2)sprite(${quote(spec.bad)},o.x,o.y,54,c.bad,sin(time*3+o.t)*0.3);
  else sprite(${quote(spec.good)},o.x,o.y,o.k?60:50,o.k?'#ffd54a':${quote(tint(spec.good))},sin(time*3+o.t)*0.2);
}
let sway=s.shake>0?sin(tick*2)*5:0;
circle(s.x+sway,489,38,'rgba(0,0,0,0.22)');
sprite(${quote(spec.hero)},s.x+sway,452,78,c.accent);
rect(s.x-66+sway,404,132,14,c.accent,7);
rect(s.x-66+sway,404,132,5,'rgba(255,255,255,0.4)',3);
if(s.streak>4)text('x'+s.streak,s.x,516,22,c.ink);
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Move or drag. Catch the good, dodge the bad.','Mișcă sau trage. Prinde ce e bun, ferește-te de rest.'))});`,helpers:''}
  },
}
