import {logicKinds} from './boards'
import type {Puzzle,PuzzleSpec} from './types'

// The rules and the drawing of each puzzle, as files of the creator's own game.
// Every one supplies deal, play, aid and board. All of them make puzzles that
// can be solved, because they start from the solution.
export type Tool='hint'|'undo'|'again'|'shuffle'
export type Kind={
  /** Arrows move something in the game instead of the cursor. */
  direct?:boolean
  /** Reads letters from a keyboard and shows one for touch. */
  typing?:boolean
  tools:Tool[];toolsAt:number
  rules:(spec:PuzzleSpec)=>string
  board:(spec:PuzzleSpec)=>string
  share?:string
}

const guess:Kind={
  typing:true,tools:['hint'],toolsAt:186,
  rules:spec=>`// Find the hidden word. Colours tell how close every letter is.
function deal(n){
  let at=pickOf(s.list.length);
  s.b={word:s.list[at],full:s.show[at],rows:[],now:[],m:Array(s.pad.length).fill(0),tip:Array(s.len).fill(''),over:0};
  s.spots=[];
  for(let q of s.pad)spot(q[1],q[2],q[3],54,q[0]);
  return true;
}
function play(at){
  let b=s.b,k=typed()||(at?at.k:'');
  if(b.over>0){
    if(--b.over>0)return;
    s.lives--;
    if(s.lives<=0)finish(0);else{s.turn++;begin();}
    return;
  }
  if(!k)return;
  if(k==='Backspace'){b.now.pop();sound('step');return;}
  if(k==='Enter'){
    if(b.now.length<s.len){note(s.w.short,s.look.bad);s.shake=6;return;}
    judge();
    return;
  }
  if(b.now.length<s.len&&s.pad.some(q=>q[0]===k)){b.now.push(k);sound('step');}
}
function judge(){
  let b=s.b,m=[],rest=[];
  for(let j=0;j<s.len;j++){let ok=b.now[j]===b.word[j];m.push(ok?3:1);if(!ok)rest.push(b.word[j]);}
  for(let j=0;j<s.len;j++)if(m[j]===1){let q=rest.indexOf(b.now[j]);if(q>=0){m[j]=2;rest.splice(q,1);}}
  for(let j=0;j<s.len;j++){let q=s.pad.findIndex(p=>p[0]===b.now[j]);if(q>=0)b.m[q]=max(b.m[q],m[j]);if(m[j]===3)b.tip[j]=b.now[j];}
  b.rows.push({t:b.now,m:m,at:s.clock});b.now=[];
  spent();
  if(m.every(v=>v===3)){s.streak++;s.did.good++;solve((s.tries-b.rows.length)*40);return;}
  s.did.miss++;sound(m.some(v=>v>1)?'spark':'glass');
  if(b.rows.length>=s.tries){b.over=80;s.streak=0;note(s.w.answer+' '+b.full,s.look.bad);sound('hit');}
}
function aid(){
  let b=s.b,j=b.tip.indexOf('');
  if(j<0||b.over)return false;
  b.tip[j]=b.word[j];
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,f=s.face,size=min(46,256/s.tries),x0=388-(s.len-1)*(size+4)/2;
  for(let r=0;r<s.tries;r++)for(let j=0;j<s.len;j++){
    let x=x0+j*(size+4),y=88+size/2+r*size-6,row=b.rows[r],age=row?s.clock-row.at-j*3:99;
    if(row&&age>=0)tile(x,y,size,(size-5)*(age<6?age/6:1),row.m[j]===3?f.good:row.m[j]===2?f.part:f.dim,8,row.t[j],size*0.6);
    else{
      let own=row?row.t[j]:r===b.rows.length?b.now[j]:'';
      tile(x,y,size,size-5,f.tile,8,own,size*0.6);
      if(!own&&r===b.rows.length&&b.tip[j])text(b.tip[j],x,y,size*0.5,s.look.soft);
    }
  }
  if(b.over)text(b.full,650,190,min(30,220/(b.full.length*0.55)),s.look.accent);
  pad(b.m);
}`,
  share:`function shareLine(){
  let line=s.won?s.b.rows.length+'/'+s.tries:'X/'+s.tries;
  for(let row of s.b.rows){line+='\\n';for(let v of row.m)line+=v===3?'🟩':v===2?'🟨':'⬛';}
  return line;
}`,
}

const search:Kind={
  tools:['hint'],toolsAt:214,
  rules:()=>`// Words hide in the grid. Drag along one, or choose its first and last letter.
function deal(n){
  let b=s.b;
  if(n===0){
    let set=s.sets[pickOf(s.sets.length)],order=[];
    for(let k=0;k<set.list.length;k++)order.push(k);
    s.b={name:set.name,set:set,order:mixed(order).slice(0,min(10,5+s.hard)),g:Array(108).fill(''),w:[],from:-1,to:-1};
    s.spots=[];grid(12,9,46,300,300);
    return false;
  }
  if(n<=b.order.length){
    let at=b.order[n-1],word=b.set.list[at],len=word.length,ways=s.hard<2?2:s.hard<4?4:8;
    for(let go=0;go<40;go++){
      let d=dice(ways),dx=s.wx[d],dy=s.wy[d];
      let x=dx>0?dice(13-len):dx<0?len-1+dice(13-len):dice(12),y=dy>0?dice(10-len):dy<0?len-1+dice(10-len):dice(9),ok=len<=(dy?9:12);
      for(let j=0;j<len&&ok;j++){let c=b.g[(y+dy*j)*12+x+dx*j];if(c!==''&&c!==word[j])ok=false;}
      if(!ok)continue;
      for(let j=0;j<len;j++)b.g[(y+dy*j)*12+x+dx*j]=word[j];
      b.w.push({t:word,full:b.set.show[at],a:y*12+x,z:(y+dy*(len-1))*12+x+dx*(len-1),f:0});
      break;
    }
    return false;
  }
  for(let k=0;k<108;k++)if(b.g[k]===''){let word=b.w[dice(b.w.length)].t;b.g[k]=word[dice(word.length)];}
  b.set=null;
  return true;
}
function play(at){
  let b=s.b,over=cellAt(i.x,i.y);
  if(at&&at.n>=0){
    if(b.from<0){b.from=at.n;b.to=-1;sound('step');}
    else if(b.from===at.n)b.from=-1;
    else trace(b.from,at.n);
    return;
  }
  if(b.from<0)return;
  if(i.click){if(over>=0&&over!==b.from)b.to=over;}
  else if(b.to>=0)trace(b.from,b.to);
}
function trace(a,z){
  let b=s.b,dx=z%12-a%12,dy=floor(z/12)-floor(a/12),n=max(abs(dx),abs(dy));
  b.from=-1;b.to=-1;
  if(dx&&dy&&abs(dx)!==abs(dy)){sound('glass');return;}
  let sx=sign(dx),sy=sign(dy);
  for(let w of b.w){
    if(w.f||w.t.length!==n+1)continue;
    let there=true,back=true;
    for(let j=0;j<=n;j++){
      let c=b.g[a+j*(sy*12+sx)];
      if(c!==w.t[j])there=false;
      if(c!==w.t[n-j])back=false;
    }
    if(!there&&!back)continue;
    w.f=s.b.w.filter(q=>q.f).length+1;w.a=a;w.z=z;
    good((atX(a)+atX(z))/2,(atY(a)+atY(z))/2,10+n*4);spent();
    if(b.w.every(q=>q.f))solve();
    return;
  }
  if(n>1)slip(atX(z),atY(z));
}
function aid(){
  let w=s.b.w.find(q=>!q.f);
  if(!w)return false;
  showField(w.a);
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,l=s.look;
  slab(300,300,568,430);
  for(let w of b.w)if(w.f)line(atX(w.a),atY(w.a),atX(w.z),atY(w.z),s.mix[w.f%s.mix.length]+'aa',36);
  if(b.from>=0){
    let z=b.to>=0?b.to:b.from;
    line(atX(b.from),atY(b.from),atX(z)+0.1,atY(z),l.accent+'99',36);
  }
  for(let k=0;k<108;k++)if(b.g[k])text(b.g[k],atX(k),atY(k),25,s.face.tile.t);
  slab(674,300,160,430);
  text(b.name,674,106,min(18,150/(b.name.length*0.55)),l.accent);
  for(let k=0;k<b.w.length;k++){
    let w=b.w[k],y=140+k*36;
    text(w.full,674,y,min(18,144/(w.full.length*0.56)),w.f?l.good:s.face.tile.t);
    if(w.f)line(610,y,738,y,l.good,2);
  }
}`,
}

const cross:Kind={
  typing:true,tools:['hint'],toolsAt:186,
  rules:()=>`// A small crossword. Choose a word, read its clue and type.
function deal(n){
  let g=s.grids[pickOf(s.grids.length)],b={w:[],sol:Array(g.c*g.r).fill(''),put:Array(g.c*g.r).fill(''),ok:Array(g.c*g.r).fill(0),at:0,pos:0,badAt:-99};
  s.b=b;s.spots=[];
  frame(g.c,g.r,min(40,min(560/g.c,240/g.r)),388,186);
  for(let q of g.w){
    let word=s.list[q[0]],cells=[];
    for(let j=0;j<word.length;j++){let k=q[2]*g.c+q[1]+(q[3]?j*g.c:j);cells.push(k);b.sol[k]=word[j];}
    b.w.push({c:cells,clue:s.clues[q[0]],full:s.show[q[0]],d:q[3],f:0});
  }
  for(let k=0;k<b.sol.length;k++)if(b.sol[k])spot(atX(k),atY(k),s.cell,s.cell,'',k);
  for(let q of s.pad)spot(q[1],q[2],q[3],54,q[0]);
  return true;
}
function pickWord(n){
  let b=s.b,w=b.w[n];
  b.at=n;b.pos=max(0,w.c.findIndex(c=>!b.put[c]));
}
function play(at){
  let b=s.b,k=typed()||(at&&at.n<0?at.k:''),w=b.w[b.at];
  if(at&&at.n>=0){
    let list=[];
    for(let j=0;j<b.w.length;j++)if(b.w[j].c.includes(at.n))list.push(j);
    b.at=list.length>1&&list.includes(b.at)?list[(list.indexOf(b.at)+1)%list.length]:list[0];
    b.pos=b.w[b.at].c.indexOf(at.n);sound('step');
    return;
  }
  if(!k)return;
  if(k==='Enter'){nextWord();return;}
  if(k==='Backspace'){
    if(!b.put[w.c[b.pos]]||b.ok[w.c[b.pos]])b.pos=max(0,b.pos-1);
    if(!b.ok[w.c[b.pos]])b.put[w.c[b.pos]]='';
    return;
  }
  if(w.f||!s.pad.some(q=>q[0]===k))return;
  if(!b.ok[w.c[b.pos]])b.put[w.c[b.pos]]=k;
  sound('step');
  let next=-1;
  for(let j=1;j<=w.c.length&&next<0;j++){let q=(b.pos+j)%w.c.length;if(!b.put[w.c[q]])next=q;}
  if(next>=0)b.pos=next;else check();
}
function nextWord(){
  let b=s.b;
  for(let j=1;j<=b.w.length;j++){let q=(b.at+j)%b.w.length;if(!b.w[q].f){pickWord(q);return;}}
}
function check(){
  let b=s.b,w=b.w[b.at],mid=w.c[floor(w.c.length/2)];
  if(!w.c.every(c=>b.put[c]===b.sol[c])){
    miss(atX(mid),atY(mid));b.badAt=s.clock;
    for(let c of w.c)if(!b.ok[c])b.put[c]='';
    if(s.phase===1)pickWord(b.at);
    return;
  }
  for(let c of w.c)b.ok[c]=1;
  for(let q of b.w)if(!q.f&&q.c.every(c=>b.ok[c]))q.f=1;
  good(atX(mid),atY(mid),20);spent();
  if(b.w.every(q=>q.f))solve();else nextWord();
}
function aid(){
  let b=s.b,w=b.w[b.at],c=w.c.find(q=>!b.ok[q]);
  if(c===undefined)return false;
  b.put[c]=b.sol[c];b.ok[c]=1;showField(c);
  if(w.c.every(q=>b.put[q]))check();else pickWord(b.at);
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,f=s.face,w=b.w[b.at];
  for(let k=0;k<b.sol.length;k++){
    if(!b.sol[k])continue;
    let mine=w.c.includes(k);
    tile(atX(k),atY(k),s.cell-3,s.cell-3,b.ok[k]?f.good:mine?s.clock-b.badAt<14?f.bad:k===w.c[b.pos]?f.accent:f.near:f.tile,5,b.put[k],s.cell*0.58);
  }
  rect(20,316,730,36,s.look.panel,12);
  let clue=(w.d?'↓ ':'→ ')+w.clue+' ('+w.c.length+')';
  text(clue,385,335,min(21,710/(clue.length*0.5)),s.look.ink);
  pad(null);
}`,
}

const groups:Kind={
  tools:['hint','shuffle'],toolsAt:214,
  rules:()=>`// Sixteen words hide four groups. Choose four that belong together.
function deal(n){
  let b={t:[],done:[],sel:[]},list=[],seen=[];
  s.b=b;
  let order=[pickOf(s.packs.length)],all=[];
  for(let k=0;k<s.packs.length;k++)all.push(k);
  for(let k of mixed(all))order.push(k);
  for(let at of order){
    let pack=s.packs[at];
    if(list.length>3)break;
    if(list.includes(at)||pack.w.some(w=>seen.includes(w)))continue;
    list.push(at);
    for(let w of pack.w)seen.push(w);
  }
  for(let g of list)for(let w of mixed(s.packs[g].w.slice()).slice(0,4))b.t.push({w:w,g:g});
  mixed(b.t);lay();
  return true;
}
function lay(){
  let b=s.b;
  s.spots=[];
  for(let k=0;k<b.t.length;k++)spot(24+(k%4+0.5)*181,72+(floor(k/4)+b.done.length+0.5)*86,174,78,'',k);
  spot(386,452,240,54,'ok');
}
function play(at){
  let b=s.b;
  if(!at)return;
  if(at.k==='ok'){
    if(b.sel.length<4){sound('glass');return;}
    submit();
    return;
  }
  let q=b.sel.indexOf(at.n);
  if(q>=0)b.sel.splice(q,1);else if(b.sel.length<4)b.sel.push(at.n);else{b.sel.shift();b.sel.push(at.n);}
  sound('step');
}
function submit(){
  let b=s.b,most=0,g=-1;
  for(let k of b.sel){let n=b.sel.filter(q=>b.t[q].g===b.t[k].g).length;if(n>most){most=n;g=b.t[k].g;}}
  spent();
  if(most<4){
    if(most===3)note(s.w.almost,s.look.bad);
    b.sel=[];miss(386,250);
    return;
  }
  found(g);
}
function found(g){
  let b=s.b;
  b.done.push({n:s.packs[g].name,w:b.t.filter(q=>q.g===g).map(q=>q.w)});
  b.t=b.t.filter(q=>q.g!==g);b.sel=[];lay();tools();
  good(386,72+(b.done.length-0.5)*86,40);
  if(!b.t.length)solve();
}
function scramble(){mixed(s.b.t);s.b.sel=[];}
function aid(){
  let b=s.b;
  if(!b.t.length)return false;
  let g=b.sel.length?b.t[b.sel[0]].g:b.t[0].g;
  b.sel=b.sel.filter(k=>b.t[k].g===g);
  for(let k=0;k<b.t.length;k++)if(b.t[k].g===g&&!b.sel.includes(k)){b.sel.push(k);if(b.sel.length>1)break;}
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,f=s.face;
  for(let k=0;k<b.done.length;k++){
    let q=b.done[k],y=72+(k+0.5)*86,list='';
    for(let w of q.w)list+=(list?' · ':'')+w;
    tile(386,y,716,78,s.skin[k%s.skin.length],14,'',1);
    text(q.n,386,y-14,min(24,680/(q.n.length*0.55)),s.skin[k%s.skin.length].t);
    text(list,386,y+18,min(18,690/(list.length*0.52)),s.skin[k%s.skin.length].t);
  }
  for(let k=0;k<b.t.length;k++){
    let q=s.spots[k],w=b.t[k].w,on=b.sel.includes(k);
    tile(q.x,q.y-(on?4:0),174,78,on?f.accent:f.tile,14,w,min(25,158/(w.length*0.58)));
  }
  if(b.t.length)tile(386,452,240,54,b.sel.length===4?f.good:f.dim,26,s.w.ok,24);
}`,
}

const wheel:Kind={
  typing:true,tools:['hint','shuffle'],toolsAt:214,
  rules:()=>`// Build words from the letters in the circle.
function deal(n){
  let q=s.wheels[pickOf(s.wheels.length)],b={l:[],w:[],more:[],pick:[],drag:0,okAt:-99};
  for(let k=0;k<q.l.length;k++)b.l.push(q.l[k]);
  let want=min(12,5+s.hard);
  for(let k=0;k<q.w.length;k++){
    if(k<want)b.w.push({t:q.w[k],full:q.s[k],f:0,open:0});else b.more.push(q.w[k]);
  }
  mixed(b.l);s.b=b;s.spots=[];
  for(let k=0;k<b.l.length;k++){let a=k*2*PI/b.l.length-PI/2;spot(606+cos(a)*112,304+sin(a)*112,76,76,'',k);}
  spot(536,488,130,48,'ok');spot(676,488,130,48,'clear');
  return true;
}
function play(at){
  let b=s.b,k=typed();
  if(k==='Enter'||at&&at.k==='ok'){submit();return;}
  if(at&&at.k==='clear'){b.pick=[];return;}
  if(k==='Backspace'){b.pick.pop();return;}
  if(k){
    let n=b.l.findIndex((c,j)=>c===k&&!b.pick.includes(j));
    if(n>=0){b.pick.push(n);sound('step');}
    return;
  }
  if(at&&at.n>=0){
    if(b.pick.length&&b.pick[b.pick.length-1]===at.n)b.pick.pop();
    else if(!b.pick.includes(at.n)){b.pick.push(at.n);sound('step');}
    b.drag=0;
    return;
  }
  if(i.click){
    let n=spotAt(i.x,i.y),q=n>=0?s.spots[n]:null;
    if(b.pick.length&&q&&q.n>=0&&!b.pick.includes(q.n)){b.pick.push(q.n);b.drag=1;sound('step');}
  }else if(b.drag){b.drag=0;submit();}
}
function submit(){
  let b=s.b,word='';
  for(let k of b.pick)word+=b.l[k];
  b.pick=[];
  if(word.length<3){if(word)note(s.w.short,s.look.bad);return;}
  let w=b.w.find(q=>q.t===word);
  if(w&&!w.f){w.f=1;b.okAt=s.clock;good(606,120,word.length*8);spent();if(b.w.every(q=>q.f))solve();return;}
  if(w){note(s.w.known,s.look.soft);return;}
  let m=b.more.indexOf(word);
  if(m>=0){b.more.splice(m,1);award(word.length*10,606,120);sound('power');return;}
  slip(606,120);
}
function scramble(){mixed(s.b.l);s.b.pick=[];}
function aid(){
  let w=s.b.w.find(q=>!q.f);
  if(!w)return false;
  w.open++;
  if(w.open>=w.t.length){w.f=1;if(s.b.w.every(q=>q.f))solve();}
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,f=s.face,l=s.look,word='';
  for(let k=0;k<b.w.length;k++){
    let w=b.w[k],x=28+floor(k/6)*214,y=106+k%6*74,n=w.t.length,size=min(32,204/n);
    for(let j=0;j<n;j++)tile(x+(j+0.5)*size,y,size-3,size+4,w.f?f.good:f.tile,5,w.f||j<w.open?w.t[j]:'',size*0.6);
  }
  circle(606,304,166,l.panel);
  for(let j=1;j<b.pick.length;j++){let p=s.spots[b.pick[j-1]],q=s.spots[b.pick[j]];line(p.x,p.y,q.x,q.y,l.accent,12);}
  if(b.pick.length&&i.click){let q=s.spots[b.pick[b.pick.length-1]];line(q.x,q.y,i.x,i.y,l.accent+'88',8);}
  for(let k=0;k<b.l.length;k++){let q=s.spots[k],on=b.pick.includes(k);tile(q.x,q.y,70,70,on?f.accent:f.tile,35,b.l[k],38);}
  for(let k of b.pick)word+=b.l[k];
  if(word){rect(606-word.length*17-14,92,word.length*34+28,50,l.accent,16);text(word,606,118,36,l.onAccent);}
  tile(536,488,130,48,b.pick.length>2?f.good:f.dim,22,s.w.ok,20);tile(676,488,130,48,f.dim,22,s.w.clear,18);
}`,
}

const quiz:Kind={
  tools:['hint'],toolsAt:214,
  rules:()=>`// Questions with four answers.
function deal(n){
  s.b={no:0,q:0,order:[],cut:[],picked:-1,t:0};
  s.spots=[];
  for(let k=0;k<4;k++)spot(204+k%2*364,322+floor(k/2)*116,350,102,'',k);
  ask();
  return true;
}
function ask(){
  let b=s.b;
  b.q=((s.turn+s.round-1)*s.per+b.no)*s.stride%s.asks.length;
  b.order=mixed([0,1,2,3]);b.cut=[];b.picked=-1;b.t=0;
}
function play(at){
  let b=s.b;
  if(b.t>0){
    if(--b.t>0)return;
    b.no++;
    if(b.no>=s.per)solve();else ask();
    return;
  }
  if(!at||at.n<0||b.cut.includes(at.n))return;
  b.picked=at.n;b.t=b.order[at.n]===0?26:52;spent();
  if(b.order[at.n]===0)good(at.x,at.y,20);else miss(at.x,at.y);
}
function aid(){
  let b=s.b;
  if(b.t||b.cut.length)return false;
  for(let k of mixed([0,1,2,3]))if(b.order[k]!==0&&b.cut.length<2)b.cut.push(k);
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,f=s.face,q=s.asks[b.q];
  slab(386,166,716,176);
  text(b.no+1+' / '+s.per,386,98,17,s.look.accent);
  for(let k=0;k<q.q.length;k++)text(q.q[k],386,172+(k-(q.q.length-1)/2)*36,q.q.length>2?25:29,s.face.tile.t);
  for(let k=0;k<4;k++){
    let p=s.spots[k],a=q.a[b.order[k]],right=b.order[k]===0;
    if(b.cut.includes(k))continue;
    tile(p.x,p.y,350,102,b.t&&right?f.good:b.picked===k?f.bad:f.tile,18,a,min(28,326/(a.length*0.54)));
  }
}`,
}

const pairs:Kind={
  tools:['hint'],toolsAt:214,
  rules:spec=>`// Find what belongs together.
function deal(n){
  let many=min(s.pairs.length,4+s.hard,12),b={c:[],a:-1,z:-1,t:0,left:many},order=[];
  s.b=b;s.spots=[];
  for(let k=0;k<many;k++){let p=pickOf(s.pairs.length,k);if(!order.includes(p))order.push(p);}
  b.left=order.length;
  for(let p of order){b.c.push({p:p,s:0,f:0,at:-99});b.c.push({p:p,s:1,f:0,at:-99});}
  mixed(b.c);
  let cols=b.c.length<9?4:b.c.length<16?5:6,rows=ceil(b.c.length/cols);
  for(let k=0;k<b.c.length;k++)spot(24+(k%cols+0.5)*724/cols,76+(floor(k/cols)+0.5)*448/rows,724/cols-10,448/rows-10,'',k);
  s.stock=ceil(b.left*${spec.hidden?'2.6':'1.5'}*s.tuneMoves/100)+2;
  return true;
}
function play(at){
  let b=s.b;
  if(b.t>0){
    if(--b.t===0){b.a=-1;b.z=-1;}
    return;
  }
  if(!at||at.n<0||b.c[at.n].f||at.n===b.a)return;
  b.c[at.n].at=s.clock;sound('step');
  if(b.a<0){b.a=at.n;return;}
  b.z=at.n;
  let p=b.c[b.a],q=b.c[b.z];
  if(p.p===q.p){
    p.f=1;q.f=1;b.a=-1;b.z=-1;b.left--;
    good(at.x,at.y,20);if(!b.left)solve();else spent();
  }else{b.t=${spec.hidden?30:16};slip(at.x,at.y);spent();}
}
function aid(){
  let b=s.b,k=b.a>=0?b.a:b.c.findIndex(q=>!q.f);
  if(k<0||b.t)return false;
  showField(b.c.findIndex((q,j)=>j!==k&&q.p===b.c[k].p));
  if(b.a<0){b.a=k;b.c[k].at=s.clock;}
  return true;
}`,
  board:spec=>`function board(){
  let b=s.b,f=s.face;
  for(let k=0;k<b.c.length;k++){
    let c=b.c[k],p=s.spots[k],up=c.f||k===b.a||k===b.z${spec.hidden?'':'||true'},turn=min(1,(s.clock-c.at)/6);
    if(c.f&&s.clock-c.at>20&&b.left)continue;
    tile(p.x,p.y,p.w*(up?turn:1),p.h,c.f?f.good:k===b.a||k===b.z?f.accent:up?f.tile:f.dim,14,'',1);
    if(!up){rect(p.x-p.w/2+9,p.y-p.h/2+9,p.w-18,p.h-18,s.look.accent+'55',9);sprite('star',p.x,p.y,min(p.w,p.h)*0.42,s.look.accent,0);continue;}
    ${spec.content.length?"let w=s.pairs[c.p][c.s];text(w,p.x,p.y,min(26,p.w*0.9/(w.length*0.56)),c.f?f.good.t:k===b.a||k===b.z?f.accent.t:f.tile.t);":'piece(s.pairs[c.p][0],p.x,p.y,min(p.w,p.h)*0.34,0);'}
  }
}`,
}

const pipes:Kind={
  tools:['hint'],toolsAt:214,
  rules:()=>`// Turn the pieces until everything is connected to the source.
function deal(n){
  if(n===0){
    let c=5+min(4,floor(s.hard*0.6)),r=4+min(2,floor(s.hard*0.4));
    s.spots=[];grid(c,r,min(104,min(700/c,444/r)),386,298);
    s.b={want:Array(c*r).fill(0),m:[],lit:[],src:floor(r/2)*c+floor(c/2),best:1,left:c*r-1,open:[],turnAt:Array(c*r).fill(-99)};
    s.b.open.push(s.b.src);
    return false;
  }
  // A tree grows from the source until it covers every field.
  let b=s.b,par=0;
  for(let go=0;go<14&&b.left>0;){
    let at=dice(10)<7?b.open.length-1:dice(b.open.length),k=b.open[at],ways=[];
    for(let d=0;d<4;d++){let q=beside(k,d);if(q>=0&&!b.want[q]&&q!==b.src)ways.push(d);}
    if(!ways.length){b.open.splice(at,1);continue;}
    let d=ways[dice(ways.length)],q=beside(k,d);
    b.want[k]+=1<<d;b.want[q]+=1<<(d+2)%4;b.open.push(q);b.left--;go++;
  }
  if(b.left>0)return false;
  for(let k=0;k<b.want.length;k++){
    let m=b.want[k],turns=dice(4);
    for(let j=0;j<turns;j++)m=turned(m);
    b.m.push(m);
    for(let t=m;t!==b.want[k];t=turned(t))par++;
  }
  b.open=[];
  s.stock=ceil(par*1.3*s.tuneMoves/100)+5;
  flow();
  return true;
}
function turned(m){return m<<1&15|m>>3;}
function flow(){
  let b=s.b,line=[b.src];
  b.lit=Array(b.m.length).fill(0);b.lit[b.src]=1;
  for(let j=0;j<line.length;j++){
    let k=line[j];
    for(let d=0;d<4;d++){
      if(!(b.m[k]&1<<d))continue;
      let q=beside(k,d);
      if(q>=0&&!b.lit[q]&&b.m[q]&1<<(d+2)%4){b.lit[q]=1;line.push(q);}
    }
  }
  return line.length;
}
function play(at){
  let b=s.b;
  if(!at||at.n<0)return;
  b.m[at.n]=turned(b.m[at.n]);b.turnAt[at.n]=s.clock;sound('step');spent();
  settle(at);
}
function settle(at){
  let b=s.b,n=flow();
  if(n>=b.m.length)solve();
  else if(n>=b.best+4){b.best=n;good(at.x,at.y,8);}
}
function aid(){
  let b=s.b,k=b.m.findIndex((m,j)=>m!==b.want[j]&&b.lit[j]);
  if(k<0)k=b.m.findIndex((m,j)=>m!==b.want[j]);
  if(k<0)return false;
  b.m[k]=b.want[k];b.turnAt[k]=s.clock;showField(k);settle(fieldOf(k));
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,l=s.look,z=s.cell;
  slab(386,298,s.gc*z+18,s.gr*z+18);
  for(let k=0;k<b.m.length;k++){
    let x=atX(k),y=atY(k),on=b.lit[k],m=b.m[k],ends=0,age=s.clock-b.turnAt[k],a=age<5?-(5-age)*0.31:0;
    if((k%s.gc+floor(k/s.gc))%2===0)rect(x-z/2,y-z/2,z,z,s.face.dim.f+'55',6);
    for(let d=0;d<4;d++)if(m&1<<d){ends++;line(x,y,x+sin(a+d*1.571)*z/2,y-cos(a+d*1.571)*z/2,l.shade,z*0.3);}
    for(let d=0;d<4;d++)if(m&1<<d)line(x,y,x+sin(a+d*1.571)*z/2,y-cos(a+d*1.571)*z/2,on?l.accent:l.off,z*0.18);
    if(k===b.src)piece(0,x,y,z*0.36,0);
    else if(ends===1){circle(x,y,z*0.31,on?l.good:l.shade);piece(1,x,y,z*0.26,0);}
    else circle(x,y,z*0.11,on?l.accent:l.off);
  }
}`,
}

const mirrors:Kind={
  tools:['hint'],toolsAt:214,
  rules:()=>`// Turn mirrors so the beam passes every crystal and reaches the last one.
// Fields: 0 empty, 1 mirror /, 2 mirror \\\\, 3 wall, 4 crystal, 5 goal.
function deal(n){
  s.spots=[];grid(9,6,74,408,298);
  let want=max(2,3+floor(s.hard*0.8)-floor(n/14)),b={};
  for(let go=0;go<4;go++){
    b={m:Array(54).fill(0),want:[],turns:[],row:dice(6),ray:[],hit:0,need:1,best:0};
    let used=Array(54).fill(0),pos=b.row*9,d=1,ok=true;
    for(let leg=0;leg<=want&&ok;leg++){
      let len=1+dice(3)+(leg?0:1);
      for(let j=0;j<len&&ok;j++){
        used[pos]=1;
        let q=beside(pos,d);
        if(q<0||used[q]>1||j===len-1&&used[q])ok=false;else pos=q;
      }
      if(!ok)break;
      used[pos]=2;
      if(leg===want){b.m[pos]=5;break;}
      let e=(d+(dice(2)?1:3))%4,q=beside(pos,e);
      if(q<0||used[q]>1){e=(e+2)%4;q=beside(pos,e);}
      if(q<0||used[q]>1){ok=false;break;}
      b.m[pos]=s.bend[d]===e?1:2;b.turns.push(pos);
      d=e;pos=q;
    }
    if(ok){finishRoom(b,used);return true;}
  }
  return false;
}
function finishRoom(b,used){
  let open=[],way=[],flips=0;
  for(let k=0;k<54;k++)if(!used[k])open.push(k);else if(used[k]===1&&k%9)way.push(k);
  mixed(open);mixed(way);
  for(let k=0;k<1+floor(s.hard/3)&&k<way.length;k++){b.m[way[k]]=4;b.need++;}
  b.want=b.m.slice();
  for(let k=0;k<3+floor(s.hard*0.6)&&k<open.length;k++)b.m[open[k]]=1+dice(2);
  for(let k=8;k<9+floor(s.hard/2)&&k<open.length;k++)b.m[open[k]]=3;
  for(let j=0;j<b.turns.length;j++)if(j===0||dice(10)<6){b.m[b.turns[j]]=3-b.m[b.turns[j]];flips++;}
  s.b=b;
  s.stock=ceil((flips*1.6+3)*s.tuneMoves/100);
  shine();
}
function shine(){
  let b=s.b,pos=b.row*9,d=1,goal=false;
  b.ray=[s.gx-24,atY(pos)];b.hit=0;b.lit=[];
  for(let j=0;j<90;j++){
    let v=b.m[pos];
    if(v===3){b.ray.push(atX(pos)-s.dx[d]*s.cell*0.4);b.ray.push(atY(pos)-s.dy[d]*s.cell*0.4);break;}
    if(v===4&&!b.lit.includes(pos)){b.lit.push(pos);b.hit++;}
    if(v===5){b.ray.push(atX(pos));b.ray.push(atY(pos));b.lit.push(pos);b.hit++;goal=true;break;}
    if(v===1||v===2){b.ray.push(atX(pos));b.ray.push(atY(pos));d=v===1?s.bend[d]:3-d;}
    let q=beside(pos,d);
    if(q<0){b.ray.push(atX(pos)+s.dx[d]*s.cell*0.5);b.ray.push(atY(pos)+s.dy[d]*s.cell*0.5);break;}
    pos=q;
  }
  return goal&&b.hit>=b.need;
}
function play(at){
  let b=s.b;
  if(!at||at.n<0||b.m[at.n]<1||b.m[at.n]>2)return;
  b.m[at.n]=3-b.m[at.n];sound('step');spent();
  settle(at);
}
function settle(at){
  let b=s.b;
  if(shine())solve();
  else if(b.hit>b.best){b.best=b.hit;good(at.x,at.y,15);}
}
function aid(){
  let b=s.b,k=b.turns.find(q=>b.m[q]!==b.want[q]);
  if(k===undefined)return false;
  b.m[k]=b.want[k];showField(k);settle(fieldOf(k));
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,l=s.look,z=s.cell;
  slab(408,298,s.gc*z+14,s.gr*z+16);
  for(let k=0;k<54;k++)if((k%9+floor(k/9))%2===0)rect(atX(k)-z/2,atY(k)-z/2,z,z,s.face.dim.f+'44',6);
  for(let k=0;k<54;k++)if(b.m[k]===3)tile(atX(k),atY(k),z-8,z-8,s.face.dim,10,'',1);
  for(let j=2;j<b.ray.length;j+=2){line(b.ray[j-2],b.ray[j-1],b.ray[j],b.ray[j+1],l.accent+'55',16);line(b.ray[j-2],b.ray[j-1],b.ray[j],b.ray[j+1],l.accent,6);line(b.ray[j-2],b.ray[j-1],b.ray[j],b.ray[j+1],'#ffffff',2);}
  for(let k=0;k<54;k++){
    let v=b.m[k],x=atX(k),y=atY(k);
    if(v===1||v===2){
      let e=v===1?-1:1;
      line(x-26,y-26*e+3,x+26,y+26*e+3,l.shade,11);line(x-26,y-26*e,x+26,y+26*e,'#dff4ff',9);line(x-24,y-24*e-2,x+24,y+24*e-2,'#ffffff',2);
    }else if(v>3){
      let on=b.lit.includes(k);
      circle(x,y,z*(v===5?0.42:0.34),on?l.good:l.shade);piece(1,x,y,z*(v===5?0.36:0.26),0);
    }
  }
  piece(0,s.gx-32,atY(b.row*9),z*0.4,0);
}`,
}

const lights:Kind={
  tools:['hint'],toolsAt:214,
  rules:()=>`// A press switches a field and its neighbours. Switch everything on.
function deal(n){
  let z=3+min(3,floor((s.hard+1)/2.5)),b={on:Array(z*z).fill(1),want:Array(z*z).fill(0),best:0,at:Array(z*z).fill(-99)},press=min(z*z-2,3+s.hard);
  s.b=b;s.spots=[];grid(z,z,min(118,444/z),386,298);
  for(let k=0;k<press;){let q=dice(z*z);if(!b.want[q]){push(q);k++;}}
  b.best=count();
  s.stock=ceil(press*1.8*s.tuneMoves/100)+3;
  return true;
}
function push(k){
  let b=s.b;
  b.want[k]=1-b.want[k];b.on[k]=1-b.on[k];b.at[k]=s.clock;
  for(let d=0;d<4;d++){let q=beside(k,d);if(q>=0){b.on[q]=1-b.on[q];b.at[q]=s.clock;}}
}
function count(){return s.b.on.filter(v=>v).length;}
function play(at){
  if(!at||at.n<0)return;
  push(at.n);sound('spark');spent();settle(at);
}
function settle(at){
  let b=s.b,n=count();
  if(n===b.on.length)solve();
  else if(n>b.best){b.best=n;good(at.x,at.y,8);}
}
function aid(){
  let k=s.b.want.indexOf(1);
  if(k<0)return false;
  showField(k);push(k);settle(fieldOf(k));
  return true;
}`,
  board:()=>`function board(){
  let b=s.b,z=s.cell;
  slab(386,298,s.gc*z+16,s.gr*z+16);
  for(let k=0;k<b.on.length;k++){
    let x=atX(k),y=atY(k),p=s.clock-b.at[k]<6?0.9:1;
    if(b.on[k])circle(x,y,z*0.55,s.look.accent+'33');
    tile(x,y,(z-10)*p,(z-10)*p,b.on[k]?s.face.accent:s.face.dim,16,'',1);
    piece(0,x,y,z*0.3*p,b.on[k]?0:2);
  }
}`,
}
export const kinds:Record<Puzzle,Kind>={guess,search,cross,groups,wheel,quiz,pairs,pipes,mirrors,lights,...logicKinds}
