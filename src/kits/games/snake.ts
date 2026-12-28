import {scenery,tint} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

export const snakeKit:Kit={
  id:'snake',name:'Long trail',pitch:'Eat, grow, and keep out of your own way.',
  objective:say('Turn with the arrows or taps. Eat to grow. Avoid the walls and your trail.',
    'Virează cu săgeți sau atingeri. Mănâncă și crește. Evită pereții și coada.'),
  controls:'Arrows, or tap a direction',seconds:75,
  goal:(level,seconds)=>Math.round(seconds*pick(level,3,4,5)/10)*10,
  roles:{good:{label:'Food',choices:['mushroom','coin','gem','flower','heart','star','fish','potion']}},
  begin:'i.tap||i.pressLeft||i.pressRight||i.pressUp||i.pressDown',
  build(spec){
    const level=spec.level
    return {init:`${setup(spec,spec.goal,3)}
s.body=[]; s.dx=1; s.dy=0; s.turns=[]; s.step=0; s.food={x:17,y:5}; s.gold={x:0,y:0,left:0}; s.eaten=0; s.grow=0;
reset_trail();`,
    update:`let run=kitRun();
if(run){
  let x=i.pressRight-i.pressLeft,y=i.pressDown-i.pressUp;
  if(i.tap){
    let head=s.body[0];
    let ax=i.x-(24+head.x*38+19),ay=i.y-(88+head.y*38+19);
    let last=s.turns.length?s.turns[s.turns.length-1]:{x:s.dx,y:s.dy};
    // A tap turns across the current heading, so it can never reverse.
    if(last.x!==0){x=0;y=ay<0?-1:1;}else{x=ax<0?-1:1;y=0;}
  }
  if(x!==0)y=0;
  if((x!==0||y!==0)&&s.turns.length<3)s.turns.push({x:x,y:y});
  if(s.gold.left>0)s.gold.left--;
  s.step++;
  if(s.step>=max(${pick(level,4,3,3)},${pick(level,7,6,5)}-floor(s.eaten/6))){
    s.step=0;
    while(s.turns.length){
      let t=s.turns.shift();
      if(t.x*s.dx+t.y*s.dy===0){s.dx=t.x;s.dy=t.y;break;}
    }
    let head=s.body[0],nx=head.x+s.dx,ny=head.y+s.dy;
    let crash=nx<0||ny<0||nx>23||ny>10;
    for(let k=0;k<s.body.length-1;k++)if(s.body[k].x===nx&&s.body[k].y===ny)crash=true;
    if(crash){
      kitCrash(43+head.x*38,107+head.y*38);
      reset_trail();
    }else{
      s.body.unshift({x:nx,y:ny});
      if(s.grow>0)s.grow--;else s.body.pop();
      if(nx===s.food.x&&ny===s.food.y){
        s.eaten++; s.streak++; if(s.body.length<90)s.grow+=2;
        kitAward(10+min(20,s.streak*2),43+nx*38,107+ny*38,s.look.good); sound('coin');
        s.food=empty_cell();
        if(s.eaten%4===0){let g=empty_cell();s.gold={x:g.x,y:g.y,left:210};}
      }
      if(s.gold.left>0&&nx===s.gold.x&&ny===s.gold.y){
        kitAward(20+round(s.gold.left/7),43+nx*38,107+ny*38,'#ffd54a'); sound('spark');
        s.gold.left=0;
      }
    }
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
rect(14,78,932,438,c.tile,18);
rect(18,82,924,430,c.panel,16);
rect(24,88,912,418,c.panel);
for(let y=0;y<11;y++)for(let x=y%2;x<24;x+=2)rect(24+x*38,88+y*38,38,38,'rgba(132,146,190,0.10)');
let beat=sin(time*6)*3;
sprite(${quote(spec.good)},43+s.food.x*38,107+s.food.y*38,36+beat,${quote(tint(spec.good))});
if(s.gold.left>0&&(s.gold.left>60||tick%8<5)){
  circle(43+s.gold.x*38,107+s.gold.y*38,24,'rgba(255,213,74,0.35)');
  sprite('star',43+s.gold.x*38,107+s.gold.y*38,38+beat,'#ffd54a',time);
}
for(let k=s.body.length-1;k>0;k--){
  let b=s.body[k],a=s.body[k-1];
  rect(min(a.x,b.x)*38+28,min(a.y,b.y)*38+92,30+abs(a.x-b.x)*38,30+abs(a.y-b.y)*38,c.accent,12);
}
let h=s.body[0],hx=43+h.x*38,hy=107+h.y*38;
circle(hx,hy,18,c.accent);
circle(hx+s.dx*6-s.dy*7,hy+s.dy*6+s.dx*7,4.5,c.onAccent);
circle(hx+s.dx*6+s.dy*7,hy+s.dy*6-s.dx*7,4.5,c.onAccent);
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Arrows or taps to turn. Eat, grow, survive.','Săgeți sau atingeri pentru viraj. Mănâncă și crește.'))});`,
    helpers:`function reset_trail(){
  s.body=[];
  for(let k=0;k<4;k++)s.body.push({x:7-k,y:5});
  s.dx=1; s.dy=0; s.turns=[]; s.grow=0; s.step=-12;
  if(s.food.y===5&&s.food.x<8)s.food={x:17,y:5};
}
function empty_cell(){
  for(let tries=0;tries<40;tries++){
    let x=1+floor(kitRand()*22),y=1+floor(kitRand()*9);
    if(!s.body.some(b=>b.x===x&&b.y===y)&&(x!==s.food.x||y!==s.food.y))return {x:x,y:y};
  }
  return {x:0,y:0};
}`}
  },
}
