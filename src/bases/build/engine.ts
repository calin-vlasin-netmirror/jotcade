import {cols,lines} from './maps'
import {foeStats,trades,type BuildSpec,type Role} from './types'

// The rules of the base, as files of the creator's own game. Places are in
// fields: the map is 15 wide and 9 high, the middle of the first field is 0.5, 0.5.
const when=(test:unknown,text:string)=>test?text:''
const has=(spec:BuildSpec,...roles:Role[])=>spec.buildings.some(item=>roles.includes(item.role))
const foeKind=(spec:BuildSpec,kind:string)=>spec.foes.some(foe=>foe.kind===kind)
export const fights=(spec:BuildSpec)=>spec.waves>0&&spec.foes.length>0

export function toolsModule(spec:BuildSpec){
  const fight=fights(spec),open=spec.map.shape==='open'
  return `// Shared tools. s.built holds the buildings, s.foes the enemies, s.have what is in store.
function luck(){
  s.seed=s.seed*16807%2147483647;
  return s.seed/2147483647;
}
function dice(n){return min(n-1,floor(luck()*n));}
function note(words,color){s.note=words;s.noteAt=s.clock;s.noteColor=color||s.look.accent;}
// k: 0 burst, 1 ring, 2 text, 3 bolt to (r,q), 4 a dot that flies to (r,q)
function spark(k,x,y,r,c,n,q){
  if(s.fx.length>30)s.fx.shift();
  s.fx.push({k:k,x:x,y:y,r:r,c:c,n:n,t:0,q:q||0});
}
function earn(n,x,y){
  let v=max(1,round(n*(s.rich>0?1.5:1)));
  s.have[0]+=v;s.points+=v;score(floor(s.points));
  if(x!==undefined)spark(2,x,y,'+'+v,s.goods[0].c,26);
}
// Puts n of one good into the store.
function gain(k,n,x,y){
  if(k===0){earn(n,x,y);return;}
  s.have[k]+=n;s.points+=n*3;score(floor(s.points));
  if(x!==undefined)spark(2,x,y,'+'+n,s.goods[k].c,26);
}
function atX(c){return c%${cols}+0.5;}
function atY(c){return floor(c/${cols})+0.5;}
function cellAt(x,y){return x<0||y<0||x>=${cols}||y>=${lines}?-1:floor(y)*${cols}+floor(x);}
function priceOf(k){return max(5,round(s.kinds[k].cost*(s.sale>0?0.6:1)/5)*5);}
function risePrice(b){return round(s.kinds[b.k].cost*(b.l===1?0.9:1.5)/5)*5;}
// Buildings help their neighbours. Runs after every change on the map.
function settle(){
  for(let k=0;k<${cols*lines};k++)s.at[k]=-1;
  for(let k=0;k<s.built.length;k++)s.at[s.built[k].c]=k;
  for(let b of s.built){
    let q=s.kinds[b.k],c=b.c%${cols},r=floor(b.c/${cols}),more=0,near=0;
    for(let y=max(0,r-1);y<=min(${lines-1},r+1);y++)for(let x=max(0,c-1);x<=min(${cols-1},c+1);x++){
      let n=s.at[y*${cols}+x];
      if(n<0||s.built[n]===b)continue;
      if(s.built[n].k===q.near)near=1;${when(has(spec,'booster'),`
      if(s.kinds[s.built[n].k].role==='booster')more=max(more,0.2+0.15*s.built[n].l);`)}
    }
    b.near=near;b.more=1+more+near*0.4;
  }
}
${when(open,`// Enemies walk around buildings, so a building may never close the last way.
function routes(extra){
  let list=[];
  for(let r=0;r<${lines};r++){
    let row='';
    for(let c=0;c<${cols};c++){let k=r*${cols}+c;row+=k===extra||s.grid[k]===2||s.at[k]>=0&&s.kinds[s.built[s.at[k]].k].role!=='trap'?'#':'.';}
    list.push(row);
  }
  let field=navField(list,s.core%${cols},floor(s.core/${cols}));
  for(let g of s.gates)if(!followField(field,g%${cols},floor(g/${cols})).found)return null;
  for(let f of s.foes)if(!f.fly&&f.x1>=0&&!followField(field,f.x1,f.y1).found)return null;
  return field;
}
`)}// Says whether a building may stand on a field.
function fits(k,c){
  if(c<0||s.at[c]>=0)return false;
  let g=s.grid[c],trap=s.kinds[k].role==='trap';
  if(g===2||g===4)return false;
  ${open?'return !s.gates.includes(c);':'return trap?g===1:g!==1;'}
}
function place(k,c){
  let cost=priceOf(k);
  if(!fits(k,c)){note(s.w.taken,s.look.danger);sound('glass');return false;}
  if(s.have[0]<cost){note(s.w.dear,s.look.danger);sound('glass');return false;}
  if(s.built.length>=s.room){note(s.w.taken,s.look.danger);sound('glass');return false;}
${when(open,`  if(s.kinds[k].role!=='trap'){
    let field=routes(c);
    for(let f of s.foes)if(!f.fly&&f.x1===c%${cols}&&f.y1===floor(c/${cols}))field=null;
    if(!field){note(s.w.taken,s.look.danger);sound('glass');return false;}
    s.flow=field;
  }
`)}  s.have[0]-=cost;
  s.built.push({c:c,k:k,l:1,x:atX(c),y:atY(c),a:-1.571,cd:10+dice(12),t:12,spent:cost,near:0,more:1,heat:0,aim:-1,out:0,folk:0,fed:1,jam:0,ray:0,rx:0,ry:0});
  settle();s.did.build++;s.count++;
  spark(1,atX(c),atY(c),0.8,s.look.good,14);sound('step');
  return true;
}
function rise(n){
  let b=s.built[n];
  if(!b)return false;
  if(b.l>2){note(s.w.top);return false;}
  let cost=risePrice(b);
  if(s.have[0]<cost){note(s.w.dear,s.look.danger);sound('glass');return false;}
  s.have[0]-=cost;b.spent+=cost;b.l++;b.t=12;
  settle();s.did.upgrade++;
  spark(1,b.x,b.y,0.9,s.look.accent,16);spark(0,b.x,b.y,0.7,s.look.accent,18);sound('power');
  return true;
}
function sell(n){
  let b=s.built[n];
  if(!b)return;
  s.have[0]+=round(b.spent*0.7);spark(2,b.x,b.y,'+'+round(b.spent*0.7),s.goods[0].c,26);
  s.built.splice(n,1);s.sel=-1;settle();${when(open,`
  s.flow=routes(-1)||s.flow;`)}
  sound('coin');
}
// Effects of the game's own mechanic.
function haste(ticks){s.boost=max(s.boost,ticks);}
function slowAll(ticks){${when(fight,'for(let f of s.foes)f.slow=max(f.slow,ticks);')}}
function freezeAll(ticks){${when(fight,'for(let f of s.foes)f.ice=max(f.ice,f.boss?floor(ticks/3):ticks);')}}
function repair(n){if(s.life<s.most){s.life=min(s.most,s.life+n);spark(1,atX(s.core),atY(s.core),1.1,s.look.good,18);sound('heal');}else earn(n*10,atX(s.core),atY(s.core));}
function hurtAll(n){${when(fight,'for(let f of s.foes)hit(f,n);')}}
function finish(won){
  if(s.phase===2)return;
  s.phase=2;s.won=won;s.hold=won?70:90;s.sel=-1;
  if(won)s.points+=200+s.life*20;
  score(floor(s.points));
  if(won)for(let k=0;k<6;k++)spark(0,1.5+k*2.4,2+dice(5),1.6,s.goods[k%s.goods.length].c,34);
  sound(won?'win':'alarm');
}`
}

/** Enemies: where they come from, how they walk and what happens when they fall. */
export function foesModule(spec:BuildSpec){
  if(!fights(spec))return ''
  const open=spec.map.shape==='open',{boss}=spec
  return `// Enemies. f.p goes from 0 to 1 between two fields, f.d counts the whole way.
function enter(k,way,back){
  let q=k<0?s.chief:s.breeds[k],grow=1+(s.wave-1)*0.17+(s.wave-1)*(s.wave-1)*0.017,g=s.gates[way%s.gates.length];
  let f={k:k,id:s.ids++,w:way%s.gates.length,i:0,p:0,d:0,x:0,y:0,x0:0,y0:0,x1:0,y1:0,span:1,
    hp:q.hp*grow*s.foeHealth,max:0,sp:q.speed*s.foeSpeed/30,size:q.size,bite:q.bite,pay:q.pay,fly:q.kind==='flyer'?1:0,boss:k<0?1:0,
    slow:0,ice:0,rot:0,flash:0,veil:0,cd:60+dice(60),guard:0,face:1};
  f.max=f.hp;
  let gx=g%${cols},gy=floor(g/${cols}),ox=gx===0?-1:gx===${cols-1}?${cols}:gx,oy=ox===gx?(gy===0?-1:gy===${lines-1}?${lines}:gy):gy;
  f.x0=ox;f.y0=oy;f.x1=gx;f.y1=gy;
  if(f.fly){f.x1=s.core%${cols};f.y1=floor(s.core/${cols});f.span=max(1,hypot(f.x1-ox,f.y1-oy));}
  f.p=-(back||0);
  s.foes.push(f);
  return f;
}
// The next field of the way. Returns false at the end of it.
function onward(f){
  if(f.fly||f.x1===s.core%${cols}&&f.y1===floor(s.core/${cols}))return false;
  f.x0=f.x1;f.y0=f.y1;
  ${open?`let q=followField(s.flow,f.x1,f.y1);
  if(!q.found)return false;
  f.x1=q.x;f.y1=q.y;`:`let way=s.ways[f.w];
  if(!f.i){while(f.i<way.length&&(way[f.i]!==f.x1||way[f.i+1]!==f.y1))f.i+=2;}
  f.i+=2;
  if(f.i>=way.length)return false;
  f.x1=way[f.i];f.y1=way[f.i+1];`}
  if(f.x1!==f.x0)f.face=f.x1>f.x0?1:-1;
  return true;
}
function hit(f,damage,pierce){
  if(!f||f.hp<=0||f.veil>0)return false;
  let d=damage*s.damage;
  if(f.guard>0)d*=0.25;${when(foeKind(spec,'shield'),`
  if(!pierce&&f.k>=0&&s.breeds[f.k].kind==='shield')d=max(d*0.2,d-7);`)}
  f.hp-=d;f.flash=3;
  if(f.hp<=0){s.fallen.push(f);return true;}
  return false;
}
function blast(x,y,range,damage,color){
  spark(1,x,y,range,color||s.look.accent,14);spark(0,x,y,range*0.8,color||s.look.accent,20);
  for(let f of s.foes){let dx=f.x-x,dy=f.y-y;if(dx*dx+dy*dy<range*range)hit(f,damage,1);}
}
function buryFallen(){
  let list=s.fallen;
  s.fallen=[];
  for(let f of list){
    s.kills++;s.did.kill++;s.lastX=f.x;s.lastY=f.y;
    earn(f.pay*s.income*(s.bounty>0?2:1),f.x,f.y);
    spark(0,f.x,f.y,f.size*2.2,f.boss?s.look.accent:s.breeds[f.k].a,f.boss?30:16);sound(f.boss?'boom':'pop');${when(foeKind(spec,'splitter'),`
    if(f.k>=0&&s.breeds[f.k].kind==='splitter'&&f.size>0.3&&s.foes.length<24)for(let k=0;k<2;k++){
      let c=enter(f.k,f.w,0);
      c.x0=f.x0;c.y0=f.y0;c.x1=f.x1;c.y1=f.y1;c.i=f.i;c.p=max(0,f.p-k*0.3);c.d=f.d-k*0.3;c.hp*=0.35;c.max=c.hp;c.size=0.22;c.pay=2;c.bite=1;c.sp*=1.35;
    }`)}
  }
}
function march(){
  for(let f of s.foes){
    if(f.flash>0)f.flash--;
    if(f.guard>0)f.guard--;
    if(f.rot>0){f.rot--;if(f.rot%10===0)hit(f,f.rotBy,1);}
    if(f.hp<=0)continue;${when(foeKind(spec,'ghost'),`
    if(f.k>=0&&s.breeds[f.k].kind==='ghost'){if(f.veil>0)f.veil--;else if(--f.cd<=0){f.cd=110;f.veil=38;}}`)}${when(foeKind(spec,'healer'),`
    if(f.k>=0&&s.breeds[f.k].kind==='healer'&&--f.cd<=0){
      f.cd=70;spark(1,f.x,f.y,1.5,s.look.good,16);
      for(let q of s.foes)if(q!==f&&q.hp>0&&q.hp<q.max&&hypot(q.x-f.x,q.y-f.y)<1.6)q.hp=min(q.max,q.hp+q.max*0.16);
    }`)}${when(boss,`
    if(f.boss)bossTurn(f);`)}
    let v=f.sp*(f.slow>0?0.5:1)/f.span;
    if(f.slow>0)f.slow--;
    if(f.ice>0){f.ice--;v=0;}
    f.p+=v;f.d+=v*f.span;
    if(f.p>=1){
      f.p-=1;
      if(!onward(f)){f.hp=0;f.out=1;f.x=f.x1+0.5;f.y=f.y1+0.5;bitten(f);continue;}
    }
    let p=max(0,f.p);
    f.x=f.x0+(f.x1-f.x0)*p+0.5;f.y=f.y0+(f.y1-f.y0)*p+0.5;
    if(f.fly)f.y-=0.12*sin(s.clock*0.2+f.id);
  }
  if(s.fallen.length)buryFallen();
  if(s.clock%5===0||s.foes.some(f=>f.out))s.foes=s.foes.filter(f=>f.hp>0);
}
function bitten(f){
  s.life-=f.bite;s.did.leak++;s.shake=10;
  spark(1,atX(s.core),atY(s.core),1.2,s.look.danger,16);sound('hit');
  if(s.life<=0){s.life=0;finish(0);}
}${boss?`
function bossTurn(f){
  if(--f.cd>0)return;
  ${{charge:"f.cd=170;f.slow=0;f.ice=0;f.p+=0.6;spark(1,f.x,f.y,1.1,s.look.danger,16);sound('dash');",
    summon:"f.cd=190;if(s.foes.length<22)for(let k=0;k<3;k++){let c=enter(0,f.w,0);c.x0=f.x0;c.y0=f.y0;c.x1=f.x1;c.y1=f.y1;c.i=f.i;c.p=max(0,f.p-k*0.25);c.d=f.d-k*0.25;c.hp*=0.6;c.max=c.hp;c.pay=2;}spark(1,f.x,f.y,1.4,s.look.danger,18);sound('alarm');",
    shield:"f.cd=200;f.guard=70;spark(1,f.x,f.y,1.2,s.look.accent,20);sound('glass');",
    mend:"f.cd=180;f.hp=min(f.max,f.hp+f.max*0.07);spark(1,f.x,f.y,1.3,s.look.good,20);sound('heal');",
    jam:"f.cd=190;for(let b of s.built)if(hypot(b.x-f.x,b.y-f.y)<2.6)b.jam=80;spark(1,f.x,f.y,2.6,s.look.danger,20);sound('alarm');"}[boss.act]}
}`:''}
// What the next wave brings. The panel shows it before it starts.
function plan(n){
  let list=[],known=min(s.breeds.length,1+floor(n*0.7)),size=(4.6+n*1.15)*s.foeCount;
  let first=(n-1)%known,second=n>1?(first+1+floor(n/2)%max(1,known-1))%known:-1;
  if(n===s.waves&&s.chief)list.push({k:-1,n:1});
  let part=second>=0&&second!==first?0.6:1;
  list.push({k:first,n:max(1,round(size*s.breeds[first].many*part))});
  if(part<1)list.push({k:second,n:max(1,round(size*s.breeds[second].many*0.45))});
  return list;
}
function send(){
  s.wave++;s.queue=[];
  for(let g of s.coming){
    let q=g.k<0?s.chief:s.breeds[g.k];
    for(let k=0;k<g.n;k++)s.queue.push({k:g.k,t:q.kind==='swarm'?9:q.kind==='runner'?14:q.kind==='brute'?42:21});
  }
  s.coming=s.wave<s.waves?plan(s.wave+1):[];
  s.hush=60;s.did.wave++;
  note(s.w.wave+' '+s.wave+' / '+s.waves,s.look.danger);sound('alarm');music('${spec.look.music}',min(1,0.4+s.wave/s.waves*0.5));
}
function waves(){
  if(s.queue.length){
    if(--s.hush<=0&&s.foes.length<26){let q=s.queue.shift();enter(q.k,s.ids);s.hush=q.t;}
    return;
  }
  if(s.wave>=s.waves){${spec.goal==='waves'?'if(!s.foes.length)finish(1);':''}return;}
  if(s.break>0){
    s.break--;
    if(!s.foes.length&&s.wave>0&&s.break>240)s.break-=2;
    return;
  }
  send();
  s.break=${spec.goal==='waves'?'330+min(220,s.queue.length*20)':`floor(${spec.minutes*1800}/${spec.waves+1})`};
  if(s.wave>1){let n=round((26+s.wave*7)*s.income);earn(n,atX(s.core),atY(s.core));}
}
function early(){
  if(s.queue.length||s.wave>=s.waves)return;
  earn(ceil(s.break/30)*s.income,atX(s.core),atY(s.core));
  s.break=0;
}`
}

const shots:Partial<Record<Role,string>>={
  gun:"spark(4,b.x,b.y,f.x,q.a,6,f.y);hit(f,power);b.cd=q.rest/pace;if(s.clock%3===0)sound('pew');",
  cannon:"s.shells.push({x:b.x,y:b.y,x1:f.x,y1:f.y,t:0,n:12,r:0.85+0.12*b.l,d:power,c:q.a});b.cd=q.rest/pace;sound('boom');",
  frost:"f.slow=max(f.slow,34+b.l*10);spark(3,b.x,b.y,f.x,q.a,5,f.y);hit(f,power);b.cd=q.rest/pace;",
  sniper:"spark(3,b.x,b.y,f.x,q.a,9,f.y);hit(f,power,1);b.cd=q.rest/pace;sound('zap');",
  beam:"b.heat=b.aim===f.id?min(3.6,b.heat+0.09):0.6;b.aim=f.id;b.ray=4;b.rx=f.x;b.ry=f.y;hit(f,power*b.heat*3);b.cd=3/pace;",
  chain:`let from=b,last=f,far=power;
      for(let n=0;n<2+b.l&&last;n++){
        spark(3,from.x,from.y,last.x,q.a,7,last.y);last.zap=s.clock;hit(last,far);far*=0.75;from=last;last=null;
        for(let g of s.foes)if(g.hp>0&&g.zap!==s.clock&&hypot(g.x-from.x,g.y-from.y)<1.7){last=g;break;}
      }
      b.cd=q.rest/pace;sound('zap');`,
  poison:"f.rot=100;f.rotBy=max(f.rotBy||0,power*1.6);spark(4,b.x,b.y,f.x,q.a,8,f.y);hit(f,power);b.cd=q.rest/pace;",
  trap:"for(let g of s.foes)if(!g.fly&&g.hp>0&&abs(g.x-b.x)<0.6&&abs(g.y-b.y)<0.6)hit(g,power);spark(0,b.x,b.y,0.6,q.a,12);b.t=8;b.cd=q.rest/pace;sound('hit');",
}
/** Towers and everything that produces. */
export function worksModule(spec:BuildSpec){
  const fight=fights(spec),used=[...new Set(spec.buildings.map(item=>item.role))]
  const poison=used.includes('poison'),prefer=poison||used.includes('frost')
  return `// What each building does.
function buildings(){
  for(let b of s.built){
    let q=s.kinds[b.k];
    if(b.t>0)b.t--;
    if(b.ray>0)b.ray--;
    if(b.jam>0){b.jam--;continue;}
    let pace=b.more*(s.boost>0?1.5:1);
    ${when(spec.buildings.some(item=>trades(item.role)),'if(q.trade){produce(b,q,pace);continue;}')}
    ${when(fight,'if(!q.power||--b.cd>0)continue;\n    shoot(b,q,pace);')}
  }
}
${when(fight&&used.some(role=>shots[role]),`// The enemy that has come furthest within reach.
function seek(b,range,fresh){
  let best=-9,found=null,far=range*range;
  for(let f of s.foes){
    if(f.hp<=0||f.veil>0||f.p<0)continue;
    let dx=f.x-b.x,dy=f.y-b.y;
    if(dx*dx+dy*dy>far)continue;
    let v=f.d-(fresh===1&&f.slow>6||fresh===2&&f.rot>20?50:0);
    if(v>best){best=v;found=f;}
  }
  return found;
}
function shoot(b,q,pace){
  let f=seek(b,q.range+(b.l-1)*0.25,${prefer?"q.role==='frost'?1:q.role==='poison'?2:0":'0'});
  if(!f){b.cd=4;b.aim=-1;return;}
  let power=q.power*(b.l===1?1:b.l===2?1.75:2.9);
  if(q.role!=='trap')b.a=atan2(f.y-b.y,f.x-b.x);
  ${used.filter(role=>shots[role]).map((role,k)=>`${k?'else ':''}if(q.role==='${role}'){${role==='trap'?"if(f.fly){b.cd=4;return;}":''}${shots[role]}}`).join('\n  ')}
}
function shellsFly(){
  for(let q of s.shells){
    q.t++;
    if(q.t===q.n){spark(1,q.x1,q.y1,q.r,q.c,12);spark(0,q.x1,q.y1,q.r*0.7,q.c,16);for(let f of s.foes){let dx=f.x-q.x1,dy=f.y-q.y1;if(!f.fly&&dx*dx+dy*dy<q.r*q.r||dx*dx+dy*dy<0.16)hit(f,q.d);}}
  }
  if(s.shells.length&&s.clock%4===0)s.shells=s.shells.filter(q=>q.t<q.n);
}`)}
${when(spec.buildings.some(item=>trades(item.role)),`// Producers work in turns. out is how far the turn has come, fed whether it got what it needs.
function produce(b,q,pace){
  if(b.fed)b.out+=pace*s.income/q.rest;
  else if(s.clock%10===b.c%10&&s.have[q.needs]>=1){s.have[q.needs]--;b.fed=1;}
  if(b.out<1)return;
  b.out-=1;b.t=8;
  let n=b.l===1?1:b.l===2?1.8:3;
  if(q.role==='maker'){
    if(s.grid[b.c]===3)n*=q.makes?2:1.5;
    gain(q.makes,q.makes?ceil(n):round(n*${fight?3:5}),b.x,b.y-0.3);
  }else if(q.role==='works')gain(q.makes,q.makes?ceil(n):round(n*${fight?15:24}),b.x,b.y-0.3);
  else{
    let top=b.l*4;
    if(b.folk<top){b.folk++;s.folk++;spark(2,b.x,b.y-0.3,'+1',s.look.good,26);}
    earn(3+b.folk,b.x+0.3,b.y);
  }
  s.did.make++;
  if(q.needs>=0){
    if(s.have[q.needs]>=1){s.have[q.needs]--;b.fed=1;}
    else{b.fed=0;if(q.role==='home'&&b.folk>0){b.folk--;s.folk--;}}
  }
  if(s.clock%2===0)sound('coin');
}`)}`
}

export function flowModule(spec:BuildSpec){
  const {goal}=spec,fight=fights(spec),flat=spec.view==='2d',button=spec.twist.rule.on==='button'||!!spec.twist.code?.step.some(line=>line.includes('s.push'))
  return `// Choosing, building and the end of the game.
// Where the pointer is on the map, in fields.
function pointed(){
  ${flat?'s.px=(i.x-8)/49;s.py=(i.y-46)/49;':`// A line from the camera through the pointer, down to the ground.
  let u=(i.x-480)/270*0.32492,v=(270-i.y)/270*0.32492,dy=-0.89101+v*0.45399,dz=-0.45399-v*0.89101,far=-s.eye.y/dy;
  s.px=s.eye.x+u*far+7.5;s.py=s.eye.z+dz*far+4.5;`}
}
function choose(k){if(k>=0&&k<s.kinds.length){s.card=k;s.sel=-1;sound('step');}}
function onField(c){
  if(s.at[c]>=0){s.sel=s.sel===s.at[c]?-1:s.at[c];sound('step');return;}
  if(s.sel>=0&&!fits(s.card,c)){s.sel=-1;return;}
  s.sel=-1;
  place(s.card,c);
}
function hands(){
  pointed();
  let dx=i.pressRight-i.pressLeft,dy=i.pressDown-i.pressUp,held=i.right-i.left||i.down-i.up;
  if(held)s.push9++;else s.push9=0;
  if(s.push9>9&&s.push9%4===0){dx=i.right-i.left;dy=i.down-i.up;}
  if(dx||dy){
    if(s.keys){let c=clamp(s.cur%${cols}+dx,0,${cols-1}),r=clamp(floor(s.cur/${cols})+dy,0,${lines-1});s.cur=r*${cols}+c;}
    s.keys=1;
  }
  if(i.pressB)choose((s.card+1)%s.kinds.length);
  if(i.pressA){if(s.keys)onField(s.cur);else s.keys=1;}
  if(i.pressC&&s.keys){if(s.at[s.cur]>=0){s.sel=s.at[s.cur];rise(s.sel);}else if(s.sel>=0)rise(s.sel);}
  if(!i.tap)return;
  s.keys=0;
  if(i.x>752){
    let k=floor((i.y-46)/s.step);
    if(i.y>=46&&k<s.kinds.length){choose(k);return;}
    if(i.y>${goal==='waves'||fight?'424&&i.y<466':'9999'}){${when(fight,'early();')}return;}
    ${when(button,'if(i.y>470)s.push=1;')}
    return;
  }
  if(i.y>490&&s.sel>=0){
    if(i.x>430&&i.x<590)rise(s.sel);
    else if(i.x>=596)sell(s.sel);
    return;
  }
  let c=cellAt(s.px,s.py);
  if(c>=0)onField(c);else s.sel=-1;
}
function opening(){
  if(!i.pressA&&!i.tap)return;
  s.phase=1;s.seed=1+tick*48271%2147483646;
  sound('power');music('${spec.look.music}',0.4);note(s.w.pick);
}
function playing(){
  hands();
  ${when(goal!=='waves',`s.left--;
  ${goal==='people'?'if(s.folk>=s.target)finish(1);':`if(s.have[${spec.goods.length-1}]>=s.target)finish(1);`}
  else if(s.left<=0)finish(0);`)}
  ${when(fight,'waves();')}
}
function ending(){
  if(--s.hold>0)return;
  if(s.won)win();else lose();
}`
}
export const foeRow=(kind:keyof typeof foeStats)=>foeStats[kind]
