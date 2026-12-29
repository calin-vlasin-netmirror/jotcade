import {flatFigure} from '../action/views'
import {quote} from '../common'
import type {Kind} from './kinds'
import {scenes,type PuzzleSpec} from './types'

const when=(test:unknown,text:string)=>test?text:''
const patterns:Record<typeof scenes[number],string>={
  plain:'',
  dots:'for(let c=0;c<14;c++)for(let r=0;r<8;r++)circle(c*74+r%2*37,r*76+10,(c*7+r*5)%4+3,l.far);',
  waves:`for(let r=0;r<7;r++){
    let y=96+r*76;
    for(let c=0;c<9;c++){let a=time*0.6+c*0.9+r;line(c*120-20,y+sin(a)*12,c*120+100,y+sin(a+0.9)*12,l.far,10);}
  }`,
  rays:'for(let k=0;k<14;k++){let a=k*0.4488+time*0.02;triangle(480,560,480+cos(a)*1100,560+sin(a)*1100,480+cos(a+0.2)*1100,560+sin(a+0.2)*1100,l.far);}',
  tiles:'for(let c=0;c<10;c++)for(let r=0;r<6;r++)if((c+r)%2===0)rect(c*96,r*90,96,90,l.far,0);',
  hills:`circle(820,110,58,l.sun);
  for(let k=0;k<6;k++)circle(k*210-40,560,170+k%3*36,l.far);
  for(let k=0;k<7;k++)circle(k*180+40,620,150+k%2*40,l.near);`,
}
// How a tile is made: how far its edge shows below, and how thick its border is.
const make={card:{drop:4,border:0,shine:1},glass:{drop:0,border:1.5,shine:1},neon:{drop:0,border:2.5,shine:0},paper:{drop:2.5,border:0,shine:0},block:{drop:5,border:2.5,shine:0}}

function toolsModule(spec:PuzzleSpec,kind:Kind){
  const {drop,border,shine}=make[spec.look.finish]
  return `${flatFigure}
// One of the game's own things. dim 2 shows it switched off.
function piece(n,x,y,r,dim,face){
  let q=s.forms[n];
  if(!q)return;
  if(q.k)sprite(q.k,x,y,r*2.3,dim?s.look.off:q.a,0);
  else figure(q.rows,x,y,r,dim?s.look.off:q.a,dim?s.look.dark:q.b,face||1,0,false,0,0,20);
  if(dim)circle(x,y,r*1.32,s.face.dim.f+'b8');
}
function tile(x,y,w,h,q,r,words,size){
  ${when(drop,`rect(x-w/2,y-h/2+${drop},w,h,q.e,r);`)}${when(border,`rect(x-w/2,y-h/2,w,h,q.e,r);`)}
  rect(x-w/2+${border},y-h/2+${border},w-${border*2},h-${border*2},q.f,max(1,r-${border}));${when(shine,`
  if(h>44)rect(x-w/2+r*0.6,y-h/2+3,w-r*1.2,3,'#ffffff30',2);`)}
  if(words)text(words,x,y+1,size,q.t);
}
function slab(x,y,w,h){rect(x-w/2-4,y-h/2-4,w+8,h+8,s.look.frame,20);rect(x-w/2,y-h/2,w,h,s.look.board,16);}
// For the game's own mechanic.
function ring(x,y,r,color){for(let k=0;k<12;k++)line(x+cos(k*0.5236)*r,y+sin(k*0.5236)*r,x+cos(k*0.5236+0.4)*r,y+sin(k*0.5236+0.4)*r,color,3);}
function disc(x,y,r,color){circle(x,y,r,color);}
function beam(x1,y1,x2,y2,color,width){line(x1,y1,x2,y2,color,width||4);}
function tag(words,x,y,size,color){text(words,clamp(x,40,920),clamp(y,20,524),size,color);}${when(kind.typing&&spec.puzzle!=='numbers'&&spec.puzzle!=='wheel',`
// The keyboard on screen. marks: 1 not there, 2 elsewhere, 3 right place.
function pad(marks){
  let f=s.face;
  for(let k=0;k<s.pad.length;k++){
    let q=s.pad[k],m=marks?marks[k]:0,wide=q[0].length>1;
    tile(q[1],q[2],q[3],50,m===3?f.good:m===2?f.part:m===1||wide?f.dim:f.key,9,q[0]==='Enter'?s.w.ok:q[0]==='Backspace'?'⌫':q[0],wide?20:26);
  }
}`)}`
}
function panelModule(spec:PuzzleSpec,kind:Kind){
  const {limit,twist}=spec,short=(text:string,room:number,most:number)=>Math.min(most,Math.floor(room/Math.max(1,text.length)/.55))
  return `// The background, the readouts, the title and the end.
function ground(){
  let l=s.look;
  ${(scenes as readonly string[]).includes(spec.look.scene)?`gradient(l.top,l.bottom);\n  ${patterns[spec.look.scene as typeof scenes[number]]}`:
    `backdrop('${spec.look.scene}');rect(0,0,960,540,l.veil,0);`}
}
function readouts(){
  let l=s.look,mid=480;
  rect(14,10,932,46,l.panel,16);
  text(s.w.round+' '+s.round+' / '+s.rounds,34,33,20,l.ink,'left');
  ${limit==='time'?`let secs=max(0,ceil(s.left/30));
  rect(330,26,220,14,l.dark,7);rect(330,26,max(8,220*clamp(s.left/max(1,s.full),0,1)),14,secs<11?l.bad:s.freeze>0?l.ink:l.accent,7);
  text(floor(secs/60)+':'+(secs%60<10?'0':'')+secs%60,590,33,22,secs<11&&s.clock%30<15?l.bad:l.ink);`:
  limit==='mistakes'?`for(let k=0;k<max(s.lives,s.most);k++)text('♥',480+(k-(max(s.lives,s.most)-1)/2)*30,34,26,k<s.lives?l.good:l.dark);`:
  limit==='moves'?`text(s.w.moves+' '+max(0,s.stock),480,33,22,s.stock<4?l.bad:l.ink);`:`text(s.w.moves+' '+s.moves,480,33,20,l.soft);`}
  if(s.shield>0)text('◆ '+s.shield,660,33,20,l.good);
  if(s.streak>2)text('×'+s.streak,730,33,20,l.good);
  text(s.points+'',926,33,24,l.accent,'right');
  rect(756,66,192,88,l.panel,16);
  text(${quote(twist.name)},852,88,${short(twist.name,180,17)},l.ink);
  if(s.tw.fill!==undefined){rect(772,110,160,12,l.dark,6);rect(772,110,max(8,160*clamp(s.tw.fill,0,1)),12,s.tw.fill>=1&&s.clock%16<8?l.ink:l.good,6);}
  ${when(spec.pieces.length&&!['pairs','pipes','mirrors','lights','push','sort','merge','blocks','match'].includes(spec.puzzle),'piece(0,852,136,13,0);')}
  for(let q of s.spots)if(q.k[0]==='#')tile(q.x,q.y,q.w,q.h,q.k==='#hint'&&!s.hints?s.face.dim:s.face.key,14,s.labels[q.k]+(q.k==='#hint'?'  '+s.hints:''),18);
}
function marks(){
  let l=s.look;
  for(let m of s.marks){
    let q=fieldOf(m.n);
    if(!q)continue;
    let r=clamp(min(q.w,q.h)*0.3,12,26);
    if(m.k==='star'){circle(q.x,q.y,r*1.3,l.dark+'99');sprite('star',q.x,q.y,r*2.3+2*sin(s.clock*0.2),l.accent,0);}
    else if(m.k==='lock'){rect(q.x-q.w/2,q.y-q.h/2,q.w,q.h,l.dark+'bb',10);rect(q.x-r*0.7,q.y-r*0.2,r*1.4,r,l.soft,4);ring(q.x,q.y-r*0.3,r*0.5,l.soft);}
    else{circle(q.x,q.y,r*1.15,l.bad);circle(q.x,q.y,r*0.9,l.dark);text(ceil(m.t/30)+'',q.x,q.y+1,r*1.2,l.ink);}
  }
  let c=s.keys?s.spots[s.cur]:null;
  if(c){let x=c.x-c.w/2-2,y=c.y-c.h/2-2,w=c.w+4,h=c.h+4;for(let k=0;k<2;k++){let q=k?l.ink:l.dark,e=k?3:6;line(x,y,x+w,y,q,e);line(x,y+h,x+w,y+h,q,e);line(x,y,x,y+h,q,e);line(x+w,y,x+w,y+h,q,e);}}
}
function sparks(){
  for(let q of s.fx){
    let a=q.t/24;
    if(q.k===0)burst(q.x,q.y,a,q.c,q.r,min(14,q.n));
    else if(q.k===1)ring(q.x,q.y,q.r*(0.4+0.6*a),q.c);
    else text(q.r,clamp(q.x,40,920),max(70,q.y-a*34),24,q.c);
  }
  if(s.shake>0){let c=s.look.bad;line(0,2,960,2,c,s.shake);line(0,538,960,538,c,s.shake);line(2,0,2,540,c,s.shake);line(958,0,958,540,c,s.shake);}
  let age=s.clock-s.noteAt;
  if(age<66&&s.note&&s.phase!==3){
    let size=min(26,420/(s.note.length*0.56)),y=age<6?-20+age*9:33;
    rect(250,y-25,460,50,s.look.deep,16);text(s.note,480,y,size,s.noteColor);
  }
}
function titleCard(){
  let l=s.look,n=min(5,s.forms.length);
  rect(142,56,676,408,l.accent,33);rect(146,60,668,400,l.deep,30);
  text(s.title,480,${spec.pieces.length?'188':'150'},${short(spec.title,620,46)},l.accent);
  for(let k=0;k<n;k++)piece(k,480+(k-(n-1)/2)*92,118+sin(time*2+k)*4,30,0);
  lines(s.goalLine,${spec.pieces.length?'238':'214'},20,l.ink);
  text(${quote(twist.name)},480,${spec.pieces.length?'290':'280'},22,l.good);
  lines(s.hint,${spec.pieces.length?'324':'316'},17,l.ink);
  for(let k=0;k<s.spots.length;k++){let q=s.spots[k];tile(q.x,q.y,q.w,q.h,q.k==='#daily'||s.spots.length<2?s.face.accent:s.face.key,24,q.k==='#daily'?s.w.daily:s.day?s.w.free:s.w.start,20);}
  text(s.w.tap,480,488,17,l.soft);
}
function lines(rows,y,size,color){
  for(let k=0;k<rows.length;k++)text(rows[k],480,y+(k-(rows.length-1)/2)*(size+5),size,color);
}
function endCard(){
  let l=s.look,y=250;
  rect(202,y-100,556,212,s.won?l.good:l.bad,31);rect(206,y-96,548,204,l.deep,28);
  text(s.won?s.w.won:s.w.lost,480,y-40,46,s.won?l.good:l.bad);
  text(s.points+'',480,y+18,40,l.accent);
  text(s.daily?s.w.tomorrow:s.w.round+' '+s.round+' / '+s.rounds,480,y+70,20,l.ink);
}`
}
export const viewModules=(spec:PuzzleSpec,kind:Kind)=>[
  {id:'shapes',source:toolsModule(spec,kind)},
  {id:'board',source:'// What the puzzle looks like.\n'+kind.board(spec)},
  {id:'panel',source:panelModule(spec,kind)}]
