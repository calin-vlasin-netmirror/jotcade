import {scenery,tint} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

export const lanesKit:Kit={
  id:'lanes',name:'Lane dash',pitch:'Three lanes, growing speed, one free path.',
  objective:say('Change lanes, collect items and dodge obstacles. Three crashes end the run.',
    'Schimbă banda, adună obiecte, evită obstacolele. Trei ciocniri încheie cursa.'),
  controls:'Left and Right, or tap a lane',seconds:60,
  goal:(level,seconds)=>Math.round(seconds*pick(level,16,19,22)/10)*10,
  roles:{
    hero:{label:'Runner',choices:['car','ship','hero','robot','rabbit','wolf','boat','fish']},
    good:{label:'Collect these',choices:['coin','gem','star','heart','flower','potion','key']},
    bad:{label:'Dodge these',choices:['rock','tree','enemy','cloud','ball']},
  },
  begin:'i.tap||i.pressLeft||i.pressRight',
  build(spec){
    const level=spec.level
    return {init:`${setup(spec,spec.goal,3)}
s.lane=1; s.x=1; s.road=0; s.items=[]; s.next=12; s.path=1; s.safe=0;`,
    update:`let run=kitRun();
if(run){
  if(run===1&&i.tap)s.lane=i.x<330?0:i.x>630?2:1;
  s.lane=clamp(s.lane+i.pressRight-i.pressLeft,0,2);
  s.x+=clamp(s.lane-s.x,-0.25,0.25);
  if(s.safe>0)s.safe--;
  let pace=1-s.clock/s.full;
  let speed=${pick(level,.017,.021,.025)}+pace*0.012;
  s.road+=speed;
  s.next--;
  if(s.next<=0){
    s.next=round(${pick(level,.42,.4,.38)}/speed);
    // The free lane never moves more than one step, so a route always exists.
    s.path=clamp(s.path+floor(kitRand()*3)-1,0,2);
    let twin=kitRand()<${pick(level,.25,.45,.65)};
    let side=kitRand()<0.5?1:2;
    for(let k=0;k<3;k++){
      if(k===s.path){
        for(let n=0;n<3;n++)s.items.push({l:k,p:0-n*0.075,k:kitRand()>0.95?1:0});
      }else if(twin||(k-s.path+3)%3===side)s.items.push({l:k,p:0,k:2});
    }
  }
  for(let k=s.items.length-1;k>=0;k--){
    let o=s.items[k];
    o.p+=speed;
    if(o.p>0.82&&o.p<0.93&&abs(o.l-s.x)<0.55){
      if(o.k===2){
        if(!s.safe){
          s.items.splice(k,1);
          s.safe=40;
          kitCrash(480+(s.x-1)*200,430);
        }
      }else{
        s.items.splice(k,1);
        s.streak++;
        kitAward((o.k?40:10)+min(5,floor(s.streak/10)),480+(s.x-1)*200,400,o.k?'#ffd54a':s.look.good);
        sound(o.k?'spark':'coin');
      }
    }else if(o.p>1.12)s.items.splice(k,1);
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
triangle(410,118,550,118,960,540,c.tile);
triangle(410,118,0,540,960,540,c.tile);
line(410,118,0,540,c.accent,5);
line(550,118,960,540,c.accent,5);
for(let k=0;k<9;k++){
  let a=(k/9+s.road*0.9)%1;
  let b=min(1,a+0.05);
  let y=roadY(a),z=roadY(b);
  for(let e of [-0.5,0.5])line(roadX(e,a),y,roadX(e,b),z,c.ink,1+a*5);
}
for(let k=s.items.length-1;k>=0;k--){
  let o=s.items[k];
  if(o.p<0)continue;
  let x=roadX(o.l-1,o.p),y=roadY(o.p),size=16+o.p*o.p*76;
  if(o.k===2){
    circle(x,y+size*0.3,size*0.55,'rgba(0,0,0,0.25)');
    sprite(${quote(spec.bad)},x,y,size*1.25,c.bad);
  }else sprite(${quote(spec.good)},x,y-size*0.1,size*0.8,o.k?'#ffd54a':${quote(tint(spec.good))},sin(time*4+o.p*9)*0.2);
}
let x=roadX(s.x-1,0.88);
if(s.safe%8<5){
  circle(x,474,40,'rgba(0,0,0,0.25)');
  sprite(${quote(spec.hero)},x,446,88,c.accent,clamp(s.lane-s.x,-1,1)*0.3);
}
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Left, Right or tap a lane. Three crashes end the run.','Stânga, Dreapta sau atinge banda. Trei ciocniri și gata.'))});`,
    helpers:`function roadY(p){return 118+422*p*p;}
function roadX(lane,p){return 480+lane*(48+220*p*p);}`}
  },
}
