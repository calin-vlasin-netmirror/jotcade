import {scenery} from '../looks'
import {pick,quote,say,setup} from '../shared'
import type {Kit} from '../types'

export const memoryKit:Kit={
  id:'memory',name:'Pairs',pitch:'Flip two cards, remember, match. Clear the board for a new one.',
  objective:say('Flip two cards at a time and find the pairs. Streaks are worth more.',
    'Întoarce câte două cărți și găsește perechile. Seriile valorează mai mult.'),
  controls:'Tap, or arrows and Space',seconds:75,
  goal:(level,seconds)=>Math.round(seconds*pick(level,7,8,8)/10)*10,
  roles:{},
  begin:'i.tap||i.pressA||i.pressLeft||i.pressRight||i.pressUp||i.pressDown',
  build(spec){
    const [cols,rows]=pick(spec.level,[4,3],[5,4],[6,4])
    const w=pick(spec.level,168,142,126),h=pick(spec.level,136,102,102)
    return {init:`${setup(spec,spec.goal)}
s.cards=[]; s.open=[]; s.turn=[]; s.first=-1; s.second=-1; s.wait=0; s.at=0; s.keys=false; s.found=0;
for(let k=0;k<${cols*rows};k++){s.cards.push(floor(k/2));s.open.push(0);s.turn.push(0);}`,
    update:`let run=kitRun();
if(run===2)deal();
if(run){
  let col=s.at%${cols},row=floor(s.at/${cols});
  if(i.pressLeft||i.pressRight||i.pressUp||i.pressDown)s.keys=true;
  if(i.tap)s.keys=false;
  col=clamp(col+i.pressRight-i.pressLeft,0,${cols-1});
  row=clamp(row+i.pressDown-i.pressUp,0,${rows-1});
  s.at=row*${cols}+col;
  for(let k=0;k<s.turn.length;k++)if(s.turn[k]>0)s.turn[k]--;
  if(s.wait>0){
    s.wait--;
    if(s.wait===0)settle();
  }
  let hit=-1;
  if(run===1&&i.tap){
    for(let k=0;k<s.cards.length;k++)
      if(abs(i.x-cardX(k))<${w/2}&&abs(i.y-cardY(k))<${h/2})hit=k;
    if(hit>=0)s.at=hit;
  }else if(run===1&&i.pressA)hit=s.at;
  if(hit>=0){
    // A quick player does not have to wait for the last pair to close.
    if(s.wait>0&&s.second>=0){s.wait=0;settle();}
    if(!s.wait&&s.open[hit]===0){
      s.open[hit]=1; s.turn[hit]=6;
      if(s.first<0){s.first=hit;sound('step');}
      else if(s.cards[s.first]===s.cards[hit]){
        s.open[hit]=2; s.open[s.first]=2;
        s.first=-1; s.found++; s.streak++;
        kitAward(30+min(30,(s.streak-1)*10),cardX(hit),cardY(hit),s.look.good);
        sound('coin');
        if(s.found===${cols*rows/2}){
          kitAward(${pick(spec.level,60,100,120)},480,300,'#ffd54a');
          sound('win'); s.wait=24;
        }
      }else{
        s.second=hit; s.streak=0; s.wait=${pick(spec.level,20,18,15)};
        sound('jump');
      }
    }
  }
}`,
    draw:`${scenery(spec)}
let c=s.look;
let kinds=['star','gem','heart','coin','flower','key','fish','mushroom','lantern','ball','potion','ship'];
for(let k=0;k<s.cards.length;k++){
  let x=cardX(k),y=cardY(k),t=s.turn[k];
  let wide=t>0?max(0.12,abs(t-3)/3):1;
  let up=s.open[k]>0&&t<=3;
  if(s.keys&&k===s.at)rect(x-${w/2+1},y-${h/2+1},${w+2},${h+2},c.accent,20);
  let half=${w/2-6}*wide;
  if(up){
    rect(x-half,y-${h/2-6},half*2,${h-12},s.open[k]===2?c.good:c.ink,16);
    rect(x-half+4,y-${h/2-10},max(4,half*2-8),${h-20},'#fbfcff',13);
    if(wide>0.6)sprite(kinds[s.cards[k]],x,y,${Math.round(h*.62)},c.mix[s.cards[k]%6]);
  }else{
    rect(x-half,y-${h/2-6},half*2,${h-12},c.panel,16);
    rect(x-half+7,y-${h/2-13},max(3,half*2-14),${h-26},c.tile,11);
    if(wide>0.6)circle(x,y,15,c.accent);
  }
}
kitPops();
kitHud();
kitIntro(${quote(spec.title)},${quote(say('Find the pairs. Streaks are worth more.','Găsește perechile. Seriile valorează mai mult.'))});`,
    helpers:`function cardX(k){return 480+(k%${cols}-${(cols-1)/2})*${w};}
function cardY(k){return 306+(floor(k/${cols})-${(rows-1)/2})*${h};}
function deal(){
  s.first=-1; s.second=-1; s.found=0; s.wait=0;
  for(let k=s.cards.length-1;k>0;k--){
    let j=floor(kitRand()*(k+1)),old=s.cards[k];
    s.cards[k]=s.cards[j]; s.cards[j]=old;
  }
  for(let k=0;k<s.cards.length;k++){s.open[k]=0;s.turn[k]=0;}
}
function settle(){
  if(s.found===${cols*rows/2}){deal();return;}
  if(s.second>=0){
    s.open[s.first]=0; s.open[s.second]=0;
    s.turn[s.first]=6; s.turn[s.second]=6;
    s.first=-1; s.second=-1;
  }
}`}
  },
}
