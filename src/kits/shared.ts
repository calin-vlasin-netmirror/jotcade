import {colors} from './looks'
import type {Kit,KitSpec} from './types'

export const say=(en:string,ro:string)=>en+'[[ro]]'+ro
// Text only ever enters a script as a quoted literal.
export const quote=(value:string)=>JSON.stringify(value).replace(/[\u2028\u2029]/g,' ')

/** Clock, score, seeded shuffle and HUD used by every format. */
export function sharedModule(kit:Kit){
  return `function kitSetup(seconds,goal,same){
  s.on=0;s.full=seconds*30;s.clock=s.full;s.goal=goal;s.same=same;
  s.seed=4711;s.pops=[];s.streak=0;s.shake=0;s.lives=0;
}
function kitRand(){
  s.seed=s.seed*16807%2147483647;
  return s.seed/2147483647;
}
// 0 waits for the first input, 2 on the tick the round begins, then 1.
function kitRun(){
  for(let p of s.pops)p.age++;
  if(s.pops.length&&s.pops[0].age>26)s.pops.shift();
  if(s.shake>0)s.shake--;
  if(!s.on){
    if(!(${kit.begin}))return 0;
    s.on=1;
    if(!s.same)s.seed=1+tick*48271%2147483646;
    kitRand();kitRand();kitRand();
    sound('power');music('drive',0.4);
    return 2;
  }
  s.clock--;
  if(s.clock<=0){kitEnd();return 0;}
  if(s.clock<=150&&s.clock%30===0)sound('step');
  return 1;
}
function kitEnd(){
  if(score()>=s.goal){sound('win');win();}else lose();
}
function kitAward(points,x,y,color){
  score(score()+points);
  if(s.pops.length>9)s.pops.shift();
  s.pops.push({x:clamp(x,50,910),y:max(120,y),n:points,age:0,c:color});
}
// A crash costs a life. The third one ends the round.
function kitCrash(x,y){
  s.streak=0;s.shake=12;s.lives--;
  sound('hit');
  if(s.pops.length>9)s.pops.shift();
  s.pops.push({x:clamp(x,50,910),y:max(120,y),n:0,age:0,c:s.look.bad});
  if(s.lives<=0)kitEnd();
}
function kitPops(){
  for(let p of s.pops){
    burst(p.x,p.y,p.age/30,p.c,p.n>0?46:64,8);
    if(p.n)text((p.n>0?'+':'')+p.n,p.x,p.y-16-p.age*1.5,28,p.c);
  }
}
function kitHud(){
  let c=s.look;
  rect(16,12,928,50,c.panel,16);
  text(s.brand,38,37,22,c.accent,'left');
  text(score()+' / '+s.goal,480,37,26,c.ink);
  text(ceil(s.clock/30)+' s',922,37,24,s.on&&s.clock<300?c.bad:c.ink,'right');
  for(let k=0;k<s.lives;k++)sprite('heart',826-k*30,37,24,c.bad);
  rect(16,66,max(6,928*s.clock/s.full),5,c.accent,2);
}
function kitIntro(title,how){
  if(s.on)return;
  let c=s.look;
  rect(160,172,640,200,c.panel,28);
  text(title,480,218,40,c.accent);
  text(how,480,270,21,c.ink);
  rect(330,304,300,48,c.accent,24);
  text('Tap or press to start[[ro]]Atinge sau apasă ca să începi[[es]]Toca o pulsa para empezar[[fr]]Touchez ou appuyez[[de]]Tippen oder drücken',480,328,20,c.onAccent);
}`
}
export function setup(spec:KitSpec,goal:number,lives=0){
  return `s.look=${JSON.stringify(colors(spec))};
s.brand=${quote(spec.brand)};
kitSetup(${spec.seconds},${goal},${spec.same});${lives?`\ns.lives=${lives};`:''}`
}
export const pick=<T>(level:KitSpec['level'],easy:T,normal:T,hard:T)=>level==='easy'?easy:level==='hard'?hard:normal
