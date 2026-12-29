import type {Kind} from './kinds'

// Puzzles without words. Rooms, tubes and number grids come from levels.ts,
// where every one was solved. Mirroring and new colours make each look new.
const push:Kind={
  direct:true,tools:['undo','again','hint'],toolsAt:186,
  rules:()=>`// Push everything to its place. b.way is a solution, b.done how far it was followed.
function deal(n){
  let q=s.rooms[level(s.rooms.length)],f=dice(4),b={w:Array(63).fill(0),g:[],o:[],p:0,face:1,way:[],done:0,off:0,old:[],walk:[],held:0,from:0,at:-9,best:0,last:-1};
  s.b=b;s.spots=[];frame(9,7,64,386,298);
  for(let k=0;k<63;k++){
    let c=q.m[k],j=flipped(k,f);
    if(c==='#'){b.w[j]=1;continue;}
    spot(atX(j),atY(j),64,64,'',j);
    if(c==='+')b.g.push(j);
    if(c==='o')b.o.push(j);
    if(c==='@')b.p=j;
  }
  for(let v of q.w){let d=v%4;if(d%2?f%2:f>1)d=(d+2)%4;b.way.push(flipped(floor(v/4),f)*4+d);}
  b.from=b.p;b.first={p:b.p,o:b.o.slice()};
  return true;
}
function flipped(k,f){
  let c=k%9,r=floor(k/9);
  return (f>1?6-r:r)*9+(f%2?8-c:c);
}
function play(at){
  let b=s.b,d=i.pressUp?0:i.pressRight?1:i.pressDown?2:i.pressLeft?3:-1,h=i.up?0:i.right?1:i.down?2:i.left?3:-1;
  if(d>=0){b.walk=[];b.held=0;go(d);return;}
  if(h>=0){if(++b.held>8&&b.held%4===0)go(h);return;}
  if(at&&at.n>=0){
    b.walk=[];
    for(let e=0;e<4;e++)if(beside(b.p,e)===at.n){go(e);return;}
    b.walk=route(b.p,at.n);
    return;
  }
  if(b.walk.length&&s.clock%3===0)go(b.walk.shift());
}
function route(from,to){
  let b=s.b,back=Array(63).fill(-1),line=[from],way=[];
  back[from]=9;
  for(let j=0;j<line.length&&back[to]<0;j++)for(let d=0;d<4;d++){
    let q=beside(line[j],d);
    if(q>=0&&back[q]<0&&!b.w[q]&&!b.o.includes(q)){back[q]=d;line.push(q);}
  }
  if(back[to]<0)return way;
  for(let k=to;k!==from;k=beside(k,(back[k]+2)%4))way.unshift(back[k]);
  return way;
}
function go(d){
  let b=s.b,q=beside(b.p,d);
  if(d===1)b.face=1;if(d===3)b.face=-1;
  if(q<0||b.w[q]||!touch(q))return;
  let n=b.o.indexOf(q),z=n<0?-1:beside(q,d);
  if(n>=0){
    if(z<0||b.w[z]||b.o.includes(z)){sound('glass');b.walk=[];return;}
    keep();b.o[n]=z;
    if(!b.off&&b.way[b.done]===q*4+d)b.done++;else b.off=1;
    spent();sound('hit');
  }
  b.last=n;b.from=b.p;b.p=q;b.at=s.clock;
  if(n>=0)settle(z);
}
function settle(z){
  let b=s.b,full=b.o.filter(o=>b.g.includes(o)).length;
  if(full===b.g.length)solve();
  else if(full>b.best){b.best=full;good(atX(z),atY(z),20);}
}
function keep(){
  let b=s.b;
  b.old.push({p:b.p,o:b.o.slice(),d:b.done,f:b.off});
  if(b.old.length>80)b.old.shift();
}
function back(){
  let b=s.b,q=b.old.pop();
  if(!q)return;
  b.p=q.p;b.from=q.p;b.o=q.o;b.done=q.d;b.off=q.f;b.last=-1;b.walk=[];
}
function again(){
  let b=s.b;
  b.p=b.first.p;b.from=b.p;b.o=b.first.o.slice();b.done=0;b.off=0;b.old=[];b.last=-1;b.walk=[];
}
// Goes back to the last good position, then makes the next right push.
function aid(){
  let b=s.b;
  while(b.off&&b.old.length)back();
  if(b.off)again();
  if(b.done>=b.way.length)return false;
  let v=b.way[b.done],q=floor(v/4),z=beside(q,v%4);
  keep();b.o[b.o.indexOf(q)]=z;b.p=q;b.from=q;b.done++;b.last=-1;
  showField(z);settle(z);
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,z=s.cell,t=min(1,(s.clock-b.at)/4);
  slab(386,298,z*9+12,z*7+12);
  for(let k=0;k<63;k++){
    let x=atX(k),y=atY(k);
    if(b.w[k])tile(x,y,z-2,z-2,s.face.dim,8,'',1);
    else if((k%9+floor(k/9))%2===0)rect(x-z/2,y-z/2,z,z,s.face.dim.f+'33',4);
  }
  for(let k of b.g){circle(atX(k),atY(k),z*0.42,s.look.good+'44');piece(2,atX(k),atY(k),z*0.3,0);}
  let fx=atX(b.from)+(atX(b.p)-atX(b.from))*t,fy=atY(b.from)+(atY(b.p)-atY(b.from))*t;
  for(let n=0;n<b.o.length;n++){
    let k=b.o[n],mx=n===b.last?(atX(b.p)-atX(b.from))*(1-t):0,my=n===b.last?(atY(b.p)-atY(b.from))*(1-t):0;
    if(b.g.includes(k))circle(atX(k)-mx,atY(k)-my,z*0.46,s.look.good);
    piece(1,atX(k)-mx,atY(k)-my,z*0.4,0);
  }
  piece(0,fx,fy-abs(sin(t*3.14))*5,z*0.42,0,b.face);
}`,
}

const sort:Kind={
  tools:['undo','again','hint'],toolsAt:186,
  rules:()=>`// Move the top things until every tube holds one sort. b.way is a solution.
function deal(n){
  let q=s.stands[level(s.stands.length)],p=mixed([0,1,2,3,4,5,6]),b={t:[],sel:-1,way:q.w,done:0,off:0,old:[],best:0,at:-9,to:-1};
  for(let t of q.t){let one=[];for(let k=0;k<t.length;k++)one.push(p[s.abc.indexOf(t[k])]);b.t.push(one);}
  b.t.push([]);b.t.push([]);
  s.b=b;s.spots=[];b.first=copied(b.t);
  for(let k=0;k<b.t.length;k++)spot(386+(k-(b.t.length-1)/2)*min(96,724/b.t.length),300,min(90,720/b.t.length),390,'',k);
  return true;
}
function copied(list){
  let out=[];
  for(let t of list)out.push(t.slice());
  return out;
}
function play(at){
  let b=s.b;
  if(!at||at.n<0)return;
  if(b.sel===at.n){b.sel=-1;return;}
  if(b.sel>=0&&pour(b.sel,at.n)){b.sel=-1;return;}
  if(b.sel>=0)sound('glass');
  b.sel=b.t[at.n].length?at.n:-1;
  if(b.sel>=0)sound('step');
}
function sorted(t){return t.length===4&&t.every(v=>v===t[0]);}
function pour(a,z){
  let b=s.b,from=b.t[a],to=b.t[z],top=from[from.length-1],n=0;
  if(!from.length||to.length>3||to.length&&to[to.length-1]!==top)return false;
  keep();
  while(from.length&&from[from.length-1]===top&&to.length<4){to.push(from.pop());n++;}
  if(!b.off&&b.way[b.done]===a*10+z)b.done++;else b.off=1;
  b.at=s.clock;b.to=z;b.moved=n;spent();sound('coin');
  let ready=b.t.filter(t=>sorted(t)).length;
  if(b.t.every(t=>!t.length||sorted(t)))solve();
  else if(ready>b.best){b.best=ready;let q=fieldOf(z);good(q.x,q.y,20);}
  return true;
}
function keep(){
  let b=s.b;
  b.old.push({t:copied(b.t),d:b.done,f:b.off});
  if(b.old.length>40)b.old.shift();
}
function back(){
  let b=s.b,q=b.old.pop();
  if(!q)return;
  b.t=q.t;b.done=q.d;b.off=q.f;b.sel=-1;
}
function again(){let b=s.b;b.t=copied(b.first);b.done=0;b.off=0;b.old=[];b.sel=-1;}
function aid(){
  let b=s.b;
  while(b.off&&b.old.length)back();
  if(b.off)again();
  if(b.done>=b.way.length)return false;
  let v=b.way[b.done];
  b.sel=-1;pour(floor(v/10),v%10);showField(v%10);
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,l=s.look,e=s.clock-b.at;
  for(let k=0;k<b.t.length;k++){
    let q=s.spots[k],t=b.t[k],w=min(78,q.w-4),on=b.sel===k,full=sorted(t);
    rect(q.x-w/2-4,142,w+8,344,full?l.good:on?l.accent:l.off,22);rect(q.x-w/2,142,w,340,l.panel,19);
    rect(q.x-w/2-9,134,w+18,14,full?l.good:s.face.dim.f,7);
    for(let j=0;j<t.length;j++){
      let up=on&&j===t.length-1?26+4*sin(s.clock*0.2):0,fall=k===b.to&&j>=t.length-b.moved&&e<8?(8-e)*14:0;
      piece(t[j],q.x,440-j*80-up-fall,min(35,w*0.45),0);
    }
  }
}`,
}

const merge:Kind={
  direct:true,tools:['undo','hint'],toolsAt:214,
  rules:()=>`// Slide everything one way. Two equal things become the next one.
function deal(n){
  let b={g:Array(16).fill(0),mv:[],at:-9,old:[],hold:0,px:0,py:0,pop:[]};
  s.goal=min(s.chain,round(4+(s.chain-4)*s.round/s.rounds));
  s.b=b;s.spots=[];grid(4,4,108,386,298);
  if(s.round>1&&s.keep)b.g=s.keep;else{drop();drop();}
  s.keep=null;
  return true;
}
function drop(){
  let b=s.b,open=[];
  for(let k=0;k<16;k++)if(!b.g[k])open.push(k);
  if(open.length){let k=open[dice(open.length)];b.g[k]=dice(10)?1:2;b.pop=[k];}
}
function play(at){
  let b=s.b,d=i.pressUp?0:i.pressRight?1:i.pressDown?2:i.pressLeft?3:-1;
  if(i.tap&&(!at||at.n>=0)){b.hold=1;b.px=i.x;b.py=i.y;}
  if(b.hold){
    let dx=i.x-b.px,dy=i.y-b.py,far=max(abs(dx),abs(dy));
    if(far>34){d=abs(dx)>abs(dy)?dx>0?1:3:dy>0?2:0;b.hold=0;}
    else if(!i.click){
      // A tap slides towards the side of the board that was touched.
      b.hold=0;dx=i.x-386;dy=i.y-298;
      if(max(abs(dx),abs(dy))>50)d=abs(dx)>abs(dy)?dx>0?1:3:dy>0?2:0;
    }
  }
  if(d>=0)slide(d);
}
function lineCell(r,k,d){return d===3?r*4+k:d===1?r*4+3-k:d===0?k*4+r:(3-k)*4+r;}
function slide(d){
  let b=s.b,g=Array(16).fill(0),mv=[],moved=false,sum=0,hits=[];
  for(let r=0;r<4;r++){
    let n=0,last=0;
    for(let k=0;k<4;k++){
      let a=lineCell(r,k,d),v=b.g[a];
      if(!v)continue;
      if(last===v&&v<s.chain){let z=lineCell(r,n-1,d);g[z]=v+1;last=0;sum+=v*4;hits.push(z);mv.push({v:v,a:a,z:z});moved=true;}
      else{let z=lineCell(r,n,d);g[z]=v;last=v;n++;mv.push({v:v,a:a,z:z});if(z!==a)moved=true;}
    }
  }
  if(!moved){sound('glass');return;}
  b.old.push(b.g);if(b.old.length>8)b.old.shift();
  b.g=g;b.mv=mv;b.at=s.clock;b.hits=hits;spent();
  if(hits.length){s.streak++;s.did.good++;award(sum,atX(hits[0]),atY(hits[0]));sound('coin');for(let z of hits)touch(z);}
  else{s.streak=0;sound('step');}
  drop();
  if(s.phase!==1)return;
  if(b.g.some(v=>v>=s.goal)){s.keep=b.g;solve();return;}
  if(!b.g.some(v=>!v)&&stuck())finish(0);
}
function stuck(){
  let g=s.b.g;
  for(let k=0;k<16;k++){
    if(k%4<3&&g[k]===g[k+1]&&g[k]<s.chain)return false;
    if(k<12&&g[k]===g[k+4]&&g[k]<s.chain)return false;
  }
  return true;
}
function back(){let b=s.b;if(b.old.length){b.g=b.old.pop();b.mv=[];b.pop=[];}}
// Takes the two smallest things away.
function aid(){
  let b=s.b,done=0;
  for(let n=0;n<2;n++){
    let low=99,at=-1;
    for(let k=0;k<16;k++)if(b.g[k]&&b.g[k]<low){low=b.g[k];at=k;}
    if(at<0||b.g.filter(v=>v).length<3)break;
    showField(at);b.g[at]=0;done=1;
  }
  return done>0;
}`,
  board:()=>`function board(){
  let b=s.b,t=(s.clock-b.at)/4;
  slab(386,298,448,448);
  for(let k=0;k<16;k++)rect(atX(k)-49,atY(k)-49,98,98,s.face.dim.f+'55',14);
  if(t<1){for(let q of b.mv)stone(q.v,atX(q.a)+(atX(q.z)-atX(q.a))*t,atY(q.a)+(atY(q.z)-atY(q.a))*t,1);}
  else for(let k=0;k<16;k++)if(b.g[k])stone(b.g[k],atX(k),atY(k),b.pop.includes(k)&&t<2.5?0.4+t*0.24:1);
  rect(756,340,192,150,s.look.panel,18);text(s.w.goal,852,362,17,s.look.soft);piece(s.goal-1,852,416,34,0);text(s.names[s.goal-1],852,472,min(18,180/(s.names[s.goal-1].length*0.55)),s.look.ink);
}
function stone(v,x,y,z){
  tile(x,y,98*z,98*z,s.skin[(v-1)%s.skin.length],14,'',1);piece(v-1,x,y,36*z,0);
}`,
}

const shapes=[[0,0],[0,0,1,0],[0,0,0,1],[0,0,1,0,2,0],[0,0,0,1,0,2],[0,0,1,0,0,1],[0,0,1,0,1,1],[0,0,1,0,0,1,1,1],
  [0,0,0,1,1,1],[1,0,0,1,1,1],[0,0,1,0,2,0,1,1],[0,0,0,1,0,2,1,2],[1,0,1,1,1,2,0,2],[0,0,1,0,1,1,2,1],[1,0,2,0,0,1,1,1],
  [0,0,1,0,2,0,3,0],[0,0,0,1,0,2,0,3],[0,0,1,0,2,0,0,1,1,1,2,1],[0,0,1,0,2,0,0,1,1,1,2,1,0,2,1,2,2,2]]
const blocks:Kind={
  tools:['hint'],toolsAt:214,
  rules:()=>`// Lay the three shapes on the board. Full rows and columns disappear.
function deal(n){
  let b={g:Array(64).fill(0),hand:[null,null,null],sel:-1,drag:0,over:-1,held:-1,dealt:0,lines:0,want:2+s.round+floor(s.hard/2),gone:[],at:-9};
  s.b=b;s.spots=[];grid(8,8,52,258,298);
  for(let k=0;k<3;k++)spot(612,148+k*150,180,140,'take'+k);
  for(let k=0;k<s.hard;k++)b.g[dice(64)]=1+dice(s.mix.length);
  return true;
}
function cut(){
  // One new shape in each tick, and only one that fits somewhere.
  let b=s.b,k=b.hand.indexOf(null),n=dice(min(s.shapes.length,9+s.hard*2));
  if(!room(n))return;
  b.hand[k]={s:n,c:1+dice(s.mix.length)};
  if(k===2){b.dealt=1;stuck();}
}
function fits(n,at){
  let b=s.b,q=s.shapes[n],c=at%8,r=floor(at/8);
  if(c+q.w>8||r+q.h>8)return false;
  for(let j=0;j<q.c.length;j+=2)if(b.g[at+q.c[j]+q.c[j+1]*8])return false;
  return true;
}
function room(n){
  for(let k=0;k<64;k++)if(fits(n,k))return true;
  return false;
}
function stuck(){if(!s.b.hand.some(q=>q&&room(q.s)))finish(0);}
function corner(at){
  let b=s.b,q=b.sel<0?null:b.hand[b.sel];
  if(!q||at<0)return -1;
  let f=s.shapes[q.s],c=clamp(at%8-floor((f.w-1)/2),0,8-f.w),r=clamp(floor(at/8)-floor((f.h-1)/2),0,8-f.h);
  return r*8+c;
}
function play(at){
  let b=s.b;
  if(!b.dealt){cut();return;}
  for(let k=0;k<3;k++)if(at&&at.k==='take'+k&&b.hand[k]){b.sel=k;b.drag=i.tap?1:0;sound('step');return;}
  b.over=corner(i.click&&b.drag?cellAt(i.x,i.y-30):s.keys&&s.spots[s.cur]?s.spots[s.cur].n:-1);
  if(b.drag&&i.click){b.held=b.over;return;}
  if(b.drag){b.drag=0;let z=b.held;b.held=-1;if(z>=0)place(z);return;}
  if(at&&at.n>=0&&b.sel>=0)place(corner(at.n));
}
function place(z){
  let b=s.b,q=b.hand[b.sel];
  if(z<0||!q)return;
  if(!fits(q.s,z)){sound('glass');s.shake=4;return;}
  let f=s.shapes[q.s];
  for(let j=0;j<f.c.length;j+=2)b.g[z+f.c[j]+f.c[j+1]*8]=q.c;
  b.hand[b.sel]=null;b.sel=-1;spent();award(f.c.length,0);sound('hit');
  sweep();
  if(s.phase!==1)return;
  if(b.hand.every(v=>!v))b.dealt=0;else stuck();
}
function sweep(){
  let b=s.b,gone=[],n=0;
  for(let r=0;r<8;r++){
    let row=true,col=true;
    for(let c=0;c<8;c++){if(!b.g[r*8+c])row=false;if(!b.g[c*8+r])col=false;}
    if(row){n++;for(let c=0;c<8;c++)gone.push(r*8+c);}
    if(col){n++;for(let c=0;c<8;c++)gone.push(c*8+r);}
  }
  if(!n)return;
  for(let k of gone)b.g[k]=0;
  b.gone=gone;b.at=s.clock;b.lines+=n;
  good(atX(gone[4]),atY(gone[4]),n*n*20);
  if(b.lines>=b.want)solve();
}
// Clears the fullest row.
function aid(){
  let b=s.b,best=0,at=-1;
  for(let r=0;r<8;r++){let n=0;for(let c=0;c<8;c++)if(b.g[r*8+c])n++;if(n>best){best=n;at=r;}}
  if(at<0)return false;
  for(let c=0;c<8;c++)b.g[at*8+c]=0;
  showField(at*8+3);b.lines++;if(b.lines>=b.want)solve();
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,f=s.face;
  slab(258,298,432,432);
  for(let k=0;k<64;k++){
    if(b.g[k])cube(atX(k),atY(k),50,b.g[k]);
    else rect(atX(k)-24,atY(k)-24,48,48,f.dim.f+'44',8);
  }
  if(s.clock-b.at<9)for(let k of b.gone)circle(atX(k),atY(k),26-(s.clock-b.at)*3,s.look.accent);
  let q=b.sel<0?null:b.hand[b.sel];
  if(q&&b.over>=0){
    let g=s.shapes[q.s];
    for(let j=0;j<g.c.length;j+=2)rect(atX(b.over+g.c[j]+g.c[j+1]*8)-24,atY(b.over+g.c[j]+g.c[j+1]*8)-24,48,48,(fits(q.s,b.over)?s.look.good:s.look.bad)+'88',8);
  }
  for(let k=0;k<3;k++){
    let y=148+k*150,h=b.hand[k];
    rect(522,y-70,180,140,b.sel===k?s.look.accent:s.look.panel,18);
    if(b.sel===k)rect(526,y-66,172,132,s.look.panel,15);
    if(h){let g=s.shapes[h.s];for(let j=0;j<g.c.length;j+=2)cube(612+(g.c[j]-(g.w-1)/2)*32,y+(g.c[j+1]-(g.h-1)/2)*32,30,h.c);}
  }
  rect(756,340,192,100,s.look.panel,18);text(s.w.goal,852,364,17,s.look.soft);text(b.lines+' / '+b.want,852,404,34,s.look.accent);
}
function cube(x,y,z,c){
  let q=s.mix[(c-1)%s.mix.length];
  rect(x-z/2,y-z/2,z,z,s.look.shade,z*0.18);rect(x-z/2,y-z/2,z,z-4,q,z*0.18);rect(x-z*0.36,y-z*0.4,z*0.72,z*0.16,'#ffffff44',z*0.08);
}`,
}

const numbers:Kind={
  typing:true,tools:['hint'],toolsAt:186,
  rules:()=>`// Fill in the digits. Each stands once in every row, column and box.
function deal(n){
  let easy=s.hard<2,list=easy?s.small:s.grids,q=list[easy?dice(list.length):level(list.length)],z=easy?6:9,p=mixed([1,2,3,4,5,6,7,8,9].slice(0,z));
  let b={z:z,w:3,h:easy?2:3,sol:[],put:[],fix:[],sel:0,bad:'',badAt:-99,at:-99},row=order(z,b.h),col=order(z,3);
  for(let k=0;k<z*z;k++){
    let v=s.abc.indexOf(q[row[floor(k/z)]*z+col[k%z]]);
    b.sol.push(p[v%9]);b.fix.push(v<9?1:0);b.put.push(v<9?p[v]:0);
  }
  b.sel=b.fix.indexOf(0);
  s.b=b;s.spots=[];grid(z,z,easy?72:49,386,298);
  for(let k=0;k<z;k++)spot(790+k%3*62,264+floor(k/3)*62,58,58,''+(k+1));
  return true;
}
// Rows change places inside their box, and whole boxes too. The puzzle stays fair.
function order(z,h){
  let out=[],bands=[];
  for(let k=0;k<z/h;k++)bands.push(k);
  for(let t of mixed(bands)){
    let rows=[];
    for(let k=0;k<h;k++)rows.push(t*h+k);
    for(let k of mixed(rows))out.push(k);
  }
  return out;
}
function play(at){
  let b=s.b,k=typed()||(at&&at.n<0?at.k:'');
  if(at&&at.n>=0){b.sel=at.n;sound('step');return;}
  if(s.keys&&s.spots[s.cur]&&s.spots[s.cur].n>=0)b.sel=s.spots[s.cur].n;
  let v=k?s.abc.indexOf(k)-8:0;
  if(v<1||v>b.z||b.fix[b.sel])return;
  spent();
  if(b.sol[b.sel]===v)write(b.sel);
  else{b.bad=k;b.badAt=s.clock;miss(atX(b.sel),atY(b.sel));}
}
function write(k){
  let b=s.b;
  b.put[k]=b.sol[k];b.fix[k]=2;b.at=s.clock;b.new=k;
  good(atX(k),atY(k),10);
  if(!b.fix.includes(0))solve();
}
function aid(){
  let b=s.b,k=b.fix[b.sel]?b.fix.indexOf(0):b.sel;
  if(k<0)return false;
  b.sel=k;write(k);
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,l=s.look,f=s.face,z=s.cell,n=b.z,c0=b.sel%n,r0=floor(b.sel/n),same=b.put[b.sel];
  slab(386,298,z*n+16,z*n+16);
  for(let k=0;k<n*n;k++){
    let c=k%n,r=floor(k/n),x=atX(k),y=atY(k),near=c===c0||r===r0||floor(c/b.w)===floor(c0/b.w)&&floor(r/b.h)===floor(r0/b.h),bad=k===b.sel&&s.clock-b.badAt<16;
    let g=bad?f.bad:k===b.sel?f.accent:same&&b.put[k]===same?f.near:b.fix[k]===2?f.good:f.tile;
    if(k===b.sel||bad||same&&b.put[k]===same||b.fix[k]===2)rect(x-z/2+2,y-z/2+2,z-4,z-4,g.f,7);
    else if(near)rect(x-z/2+2,y-z/2+2,z-4,z-4,l.accent+'2c',7);
    if(b.put[k])text(''+b.put[k],x,y+1,z*0.62,g.t);
    else if(bad)text(b.bad,x,y+1,z*0.62,g.t);
  }
  let half=z*n/2;
  for(let k=0;k<=n;k++){
    line(386-half+k*z,298-half,386-half+k*z,298+half,k%b.w?f.dim.f+'88':l.rule,k%b.w?1:3);
    line(386-half,298-half+k*z,386+half,298-half+k*z,k%b.h?f.dim.f+'88':l.rule,k%b.h?1:3);
  }
  for(let k=0;k<n;k++){
    let q=s.spots[n*n+k],left=n-b.put.filter(v=>v===k+1).length;
    tile(q.x,q.y,58,58,left?f.tile:f.dim,12,''+(k+1),32);
  }
}`,
}

const match:Kind={
  tools:['hint'],toolsAt:186,
  rules:()=>`// Swap two neighbours to make a row of three. Four in a row leave a blast.
// b.stage: 0 waiting, 1 swapping, 2 bursting, 3 falling, 4 swapping back.
function deal(n){
  let b={g:[],p:Array(56).fill(0),y:Array(56).fill(0),m:Array(56).fill(0),kinds:min(s.pieces,s.hard>4?6:5),sel:-1,stage:0,t:0,a:0,z:0,chain:0,free:0,want:[]};
  for(let k=0;k<56;k++){
    let v=dice(b.kinds);
    while(k%8>1&&b.g[k-1]===v&&b.g[k-2]===v||k>15&&b.g[k-8]===v&&b.g[k-16]===v)v=(v+1)%b.kinds;
    b.g.push(v);
  }
  let first=dice(b.kinds),many=9+floor(s.hard*0.75);
  b.want=[{k:first,n:many},{k:(first+1+dice(b.kinds-1))%b.kinds,n:many}];
  s.b=b;s.spots=[];grid(8,7,62,386,298);
  s.stock=ceil((17+s.hard*0.75)*s.tuneMoves/100);
  return !!findMove();
}
function swapped(a,z){
  let b=s.b,v=b.g[a],p=b.p[a];
  b.g[a]=b.g[z];b.g[z]=v;b.p[a]=b.p[z];b.p[z]=p;
}
// How many equal ones stand in a line through this field.
function lineAt(k){
  let g=s.b.g,v=g[k],c=k%8,n=1,m=1;
  for(let j=1;j<=c&&g[k-j]===v;j++)n++;
  for(let j=1;c+j<8&&g[k+j]===v;j++)n++;
  for(let j=k-8;j>=0&&g[j]===v;j-=8)m++;
  for(let j=k+8;j<56&&g[j]===v;j+=8)m++;
  return max(n,m);
}
function findMove(){
  for(let k=0;k<56;k++)for(let d=1;d<3;d++){
    let q=beside(k,d);
    if(q<0||s.b.g[k]===s.b.g[q])continue;
    swapped(k,q);
    let ok=lineAt(k)>2||lineAt(q)>2;
    swapped(k,q);
    if(ok)return {a:k,z:q};
  }
  return null;
}
function near(a,z){
  for(let d=0;d<4;d++)if(beside(a,d)===z)return true;
  return false;
}
function change(a,z){
  let b=s.b;
  if(!touch(a)||!touch(z)){b.sel=-1;return;}
  swapped(a,z);b.a=a;b.z=z;b.sel=-1;b.stage=1;b.t=6;s.busy=1;sound('step');
}
function play(at){
  let b=s.b;
  if(b.stage){if(--b.t<=0)next();return;}
  if(at&&at.n>=0){
    if(b.sel>=0&&near(b.sel,at.n))change(b.sel,at.n);
    else b.sel=b.sel===at.n?-1:at.n;
    return;
  }
  if(i.click&&b.sel>=0){
    let q=cellAt(i.x,i.y);
    if(q>=0&&q!==b.sel&&near(b.sel,q))change(b.sel,q);
  }
}
function next(){
  let b=s.b;
  if(b.stage===4){b.stage=0;s.busy=0;return;}
  if(b.stage===2){fall();b.stage=3;b.t=8;return;}
  if(b.stage===1){
    b.chain=0;
    if(lineAt(b.a)<3&&lineAt(b.z)<3){
      swapped(b.a,b.z);b.stage=4;b.t=6;s.streak=0;s.did.miss++;sound('glass');
      return;
    }
    if(b.free)b.free=0;else spent();
  }
  if(pop()){b.stage=2;b.t=7;return;}
  if(b.want.every(q=>q.n<=0)){solve();b.stage=0;s.busy=0;return;}
  if(!findMove()){mixed(b.g);b.stage=3;b.t=4;b.chain=0;note(s.w.shuffle);return;}
  b.stage=0;s.busy=0;
}
function pop(){
  let b=s.b,m=Array(56).fill(0),n=0,mid=-1;
  for(let k=0;k<56;k++){
    if(k%8<6&&b.g[k]===b.g[k+1]&&b.g[k]===b.g[k+2]){m[k]=1;m[k+1]=1;m[k+2]=1;mid=k+1;}
    if(k<40&&b.g[k]===b.g[k+8]&&b.g[k]===b.g[k+16]){m[k]=1;m[k+8]=1;m[k+16]=1;mid=k+8;}
  }
  if(mid<0)return false;
  for(let k=0;k<56;k++)if(m[k]===1&&b.p[k]){
    let r=floor(k/8),c=k%8;
    for(let j=0;j<8;j++)m[r*8+j]=1;
    for(let j=0;j<7;j++)m[j*8+c]=1;
    s.shake=8;sound('power');
  }
  // The moved one of a line of four turns into a blast instead of leaving.
  if(b.chain===0)for(let k of [b.a,b.z])if(m[k]===1&&!b.p[k]&&lineAt(k)>3){m[k]=0;b.p[k]=1;count(b.g[k]);break;}
  for(let k=0;k<56;k++)if(m[k]){n++;b.p[k]=0;count(b.g[k]);}
  b.m=m;b.chain++;
  good(atX(mid),atY(mid),n*4*b.chain);
  return true;
}
function count(v){for(let q of s.b.want)if(q.k===v&&q.n>0)q.n--;}
function fall(){
  let b=s.b;
  for(let c=0;c<8;c++){
    let to=6;
    for(let r=6;r>=0;r--){
      let k=r*8+c,z=to*8+c;
      if(b.m[k])continue;
      b.g[z]=b.g[k];b.p[z]=b.p[k];b.y[z]=to-r;to--;
    }
    for(let r=to;r>=0;r--){let k=r*8+c;b.g[k]=dice(b.kinds);b.p[k]=0;b.y[k]=to+1;}
  }
  b.m=Array(56).fill(0);
}
function aid(){
  let b=s.b,q=b.stage?null:findMove();
  if(!q)return false;
  b.free=1;s.marks=[];showField(q.a);change(q.a,q.z);
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,l=s.look,z=s.cell,t=b.t;
  slab(386,298,z*8+14,z*7+14);
  for(let k=0;k<56;k++){
    let x=atX(k),y=atY(k),r=z*0.38;
    if((k%8+floor(k/8))%2===0)rect(x-z/2,y-z/2,z,z,s.face.dim.f+'44',6);
    if((b.stage===1||b.stage===4)&&(k===b.a||k===b.z)){let q=k===b.a?b.z:b.a;x+=(atX(q)-x)*t/6;y+=(atY(q)-y)*t/6;}
    if(b.stage===3)y-=b.y[k]*z*t/8;
    if(b.m[k])r*=t/7;
    if(y<81||r<2)continue;
    if(k===b.sel)rect(x-z/2+1,y-z/2+1,z-2,z-2,l.accent,10);
    if(b.p[k])circle(x,y,r*1.2+3*sin(s.clock*0.2),l.accent+'aa');
    piece(b.g[k],x,y,r,0);
  }
  rect(756,250,192,176,l.panel,18);text(s.w.goal,852,274,17,l.soft);
  for(let j=0;j<2;j++){let q=b.want[j];piece(q.k,804,322+j*66,24,0);text(q.n>0?q.n+'':'✓',880,322+j*66,30,q.n>0?l.ink:l.good);}
}`,
}
export const shapeData=shapes.map(c=>({w:1+Math.max(...c.filter((_,k)=>k%2===0)),h:1+Math.max(...c.filter((_,k)=>k%2)),c}))
export const logicKinds={push,sort,merge,blocks,numbers,match}
