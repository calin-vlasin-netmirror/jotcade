import {flatCamera,type ActionSpec,type Hooks,type Rule} from './types'

// The mechanic that belongs to one game only. The creator's idea arrives as
// code for a few moments of the round. When that code does not run, the same
// idea still works as a rule made of a cause and an effect.
const count=(field:string,every:number)=>`if(s.${field}){s.${field}=0;t.n++;}
  t.fill=min(1,t.n/${every});
  if(t.n>=${every}){t.n=0;go=1;}`
function cause({on,every}:Rule){
  const ticks=(on==='still'?Math.min(3,every):every)*30
  switch(on){
    case 'kills':return `t.fill=min(1,t.n/${every});
  if(t.n>=${every}){t.n=0;go=1;}`
    case 'gather':return count('gathered',every)
    case 'graze':return count('grazed',every)
    case 'time':return `t.n++;t.fill=t.n/${ticks};
  if(t.n>=${ticks}){t.n=0;go=1;}`
    case 'button':return `if(t.n<${ticks})t.n++;
  t.fill=t.n/${ticks};
  if(i.pressB&&t.n>=${ticks}){t.n=0;go=1;}`
    case 'hurt':return `if(t.n>0)t.n--;
  t.fill=1-t.n/60;
  if(s.ouch&&t.n===0){t.n=60;go=1;}`
    case 'still':return `t.fill=min(1,s.stillFor/${ticks});
  if(s.stillFor>=${ticks}){s.stillFor=0;go=1;}`
    case 'moving':return `t.fill=min(1,s.walked/${every*150});
  if(s.walked>=${every*150}){s.walked=0;go=1;}`
    case 'lowhp':return `if(t.n>0)t.n--;
  t.fill=1-t.n/420;
  if(p.hp<=max(1,p.max*0.34)&&t.n===0){t.n=420;go=1;}`
    case 'wave':return `t.fill=t.n?1:0;
  if(t.n){t.n=0;go=1;}`
    case 'combo':return `t.fill=min(1,s.streak/${every});
  if(s.streak>=${every}){s.streak=0;go=1;}`
  }
}
const results:Record<Rule['effect'],{start:string;step?:string;draw?:string}>={
  nova:{start:"blast(p.x,p.y,140+25*t.lv,(16+10*t.lv)*s.power.dmg,s.look.accent);s.shake=6;sound('alarm');"},
  freeze:{start:"s.slow=70+30*t.lv;spark(1,p.x,p.y,460,s.look.accent,22);sound('glass');"},
  shield:{start:"p.ward=min(3+t.lv,p.ward+1);spark(1,p.x,p.y,60,s.look.good,16);sound('power');"},
  turret:{start:"zone('turret',p.x,p.y,17,240+60*t.lv,8*s.power.dmg);sound('power');"},
  heal:{start:"if(!mend(1))give(30);"},
  pull:{start:"let at=s.mark||p;zone('well',at.x,at.y,170+20*t.lv,80,5+2*t.lv);sound('engine');"},
  storm:{start:"let from=p;for(let k=0;k<3+t.lv;k++){let f=s.foes[floor(luck()*s.foes.length)];if(f&&f.born<=0){spark(3,from.x,from.y,f.x,s.look.accent,9,f.y);hit(f,(14+8*t.lv)*s.power.dmg,3);from=f;}}sound('spark');"},
  convert:{start:"for(let k=0;k<1+t.lv;k++){let f=s.foes[floor(luck()*s.foes.length)];if(f&&!f.boss){f.mate=210;spark(1,f.x,f.y,50,s.look.good,16);}}sound('heal');",
    step:"if(s.clock%8===0)for(let f of s.foes)if(f.mate>0){let o=near(f.x,f.y,f.r+44,f);if(o)hit(o,9+4*t.lv,4);}",
    draw:'for(let f of s.foes)if(f.mate>0)glow(f.x,f.y,f.r+10,s.look.good);'},
  rage:{start:"if(!t.on)s.power.rate*=1.8;t.on=120+30*t.lv;sound('power');",step:'if(t.on){t.on--;if(!t.on)s.power.rate/=1.8;}',draw:'if(s.tw.on)mark(s.p.x,s.p.y,32+4*sin(time*12),s.look.accent);'},
  grow:{start:"if(!t.on){s.power.dmg*=1.6;p.r+=9;}t.on=130+30*t.lv;sound('power');",step:'if(t.on){t.on--;p.dash=max(p.dash,0);if(!t.on){s.power.dmg/=1.6;p.r-=9;}}',draw:'if(s.tw.on)mark(s.p.x,s.p.y,s.p.r+14,s.look.accent);'},
  trail:{start:"t.on=110+40*t.lv;sound('spark');",step:"if(t.on){t.on--;if(t.on%6===0)zone('fire',p.x,p.y,26,75,4+2*t.lv);}"},
  clone:{start:"t.on=180+60*t.lv;t.x=p.x;t.y=p.y;sound('power');",
    step:"if(t.on){t.on--;t.x+=(p.x-cos(p.ang)*70-t.x)*0.09;t.y+=(p.y-sin(p.ang)*70-t.y)*0.09;if(t.on%10===0){let f=near(t.x,t.y,380);if(f)shoot(t.x,t.y,atan2(f.y-t.y,f.x-t.x),9*s.power.dmg,13,6,'b');}}",
    draw:'if(s.tw.on)actor(s.forms[0],s.tw.x,s.tw.y,s.p.r,s.look.accent,s.look.ink,s.p.face,s.p.ang,0);'},
  swap:{start:"let f=s.mark;if(f&&!f.boss&&f.hp>0){let x=p.x,y=p.y;p.x=clamp(f.x,40,s.fw-40);p.y=clamp(f.y,40,s.fh-40);f.x=x;f.y=y;p.safe=max(p.safe,18);blast(x,y,95,(18+8*t.lv)*s.power.dmg,s.look.accent);}sound('spark');"},
}
const indent=(lines:string[])=>lines.map(line=>'  '+line).join('\n')
export function twistModule({twist:{name,hint,rule,code}}:ActionSpec){
  const head='// '+(name+'. '+hint).replace(/[\r\n]+/g,' ')+'\n// s.tw is its own memory. s.tw.fill (0 to 1) shows on the meter.\n'
  if(code)return head+`function twistStart(){
  s.tw={lv:1,fill:0,n:0,on:0};
${indent(code.init)}
}
function twistStep(){
  let p=s.p,t=s.tw;
${indent(code.step)}
}
function twistKill(f){
  let p=s.p,t=s.tw;
${indent(code.kill)}
}
function twistHurt(){
  let p=s.p,t=s.tw;
${indent(code.hurt)}
}
function twistWave(){
  let p=s.p,t=s.tw;
${indent(code.wave)}
}
function twistDraw(){
  let p=s.p,t=s.tw;
${indent(code.draw)}
}`
  const effect=results[rule.effect]
  return head+`function twistStart(){
  s.tw={lv:1,fill:0,n:0,on:0,x:0,y:0};
}
function twistStep(){
  let p=s.p,t=s.tw,go=0;
  ${cause(rule)}
  if(go){
    note(${JSON.stringify(name)},s.look.accent);
    ${effect.start}
  }
  ${effect.step??''}
}
function twistKill(f){${rule.on==='kills'?'\n  s.tw.n++;\n':''}}
function twistHurt(){}
function twistWave(){${rule.on==='wave'?'\n  s.tw.n=1;\n':''}}
function twistDraw(){
  ${effect.draw??''}
}`
}
/** What a game's own code can use. The same text guides the model and a person. */
export const twistApi=[
  'State: s.p {x,y,vx,vy,r,hp,max,ang,aim,face,safe,ward,dash,cool}, s.foes [{x,y,r,hp,max,v,kx,ky,slow,mate,boss,born,t,id}], s.shots, s.darts [{x,y,vx,vy,r}] (enemy fire), s.drops, s.zones, s.clock (ticks, 30 per second), s.wave, s.streak, s.xp, s.relics, s.home (defended core or null), s.power {dmg,rate,speed,size,pull,crit,more,pierce}, s.fw and s.fh (field size), s.look {accent,danger,good,ink,shot}.',
  's.tw is the memory of your mechanic: add your own fields in init. s.tw.lv starts at 1 and grows with the upgrade twist. Set s.tw.fill from 0 to 1 to show the meter.',
  'Actions: hit(foe,damage,push), blast(x,y,radius,damage,color), near(x,y,range) nearest foe or null, shoot(x,y,angle,damage,speed,radius,"b"), dart(x,y,angle,speed,radius), zone(kind,x,y,radius,ticks,damage) with kind "mine","fire","well","turret","mark", spawn(-1,x,y,12) helper enemy, mend(hp), hurt(1), give(points), note(text,color), spark(kind,x,y,radius,color,ticks) with kind 0 burst or 1 ring, luck() random 0 to 1, sound(name). i.pressB is the free button (E).',
  'Draw only with mark(x,y,radius,color) ring on the ground, glow(x,y,radius,color) disc on the ground, orb(x,y,radius,color,lift) ball, tether(x1,y1,x2,y2,color,width), tag(text,x,y,size,color). They work in 2D and 3D and take field coordinates. draw never changes s.',
].join('\n')
export const emptyHooks=():Hooks=>({init:[],step:[],kill:[],hurt:[],wave:[],draw:[]})
export const drawsFlat=(spec:ActionSpec)=>flatCamera(spec.camera)
