import {amount} from '../amounts'
import {quote} from '../common'
import type {PuzzleSpec} from './types'
import type {Kind} from './kinds'

// The part every puzzle shares: rounds, limits, hints, the cursor, scoring and
// the two ways to start. Only the rules of one puzzle are added to it.
export function toolsModule(){
  return `// Shared tools. s.b is the puzzle on the board, s.spots everything that can be chosen.
function luck(){
  s.seed=s.seed*16807%2147483647;
  return s.seed/2147483647;
}
function dice(n){return min(n-1,floor(luck()*n));}
function mixed(list){
  for(let k=list.length-1;k>0;k--){let j=dice(k+1),v=list[k];list[k]=list[j];list[j]=v;}
  return list;
}
// A level that suits the round. The list goes from easy to hard.
function level(len){
  let w=max(3,floor(len*0.3)),low=floor((len-w)*s.hard/8),at=low;
  for(let k=0;k<12;k++){at=low+dice(w);if(!s.used.includes(at))break;}
  s.used.push(at);if(s.used.length>6)s.used.shift();
  return at;
}
// Walks through the content, so a word returns only after all others were used.
function pickOf(len,step){return (s.turn+s.round-1+(step||0))*s.stride%len;}
function note(words,color){s.note=words;s.noteAt=s.clock;s.noteColor=color||s.look.accent;}
// k: 0 burst, 1 ring, 2 text
function spark(k,x,y,r,c,n){
  if(s.fx.length>18)s.fx.shift();
  s.fx.push({k:k,x:x,y:y,r:r,c:c,n:n,t:0});
}
function award(points,x,y){
  let n=round(points*(s.twice>0?2:1)*s.tunePoints/100);
  s.points+=n;score(s.points);
  if(x)spark(2,x,y,'+'+n,s.look.accent,32);
}
function good(x,y,points){
  s.streak++;s.did.good++;
  award((points||10)+min(10,s.streak-1)*2,x,y);
  if(x)spark(0,x,y,60,s.look.good,18);
  sound('coin');
}
// A mistake. Returns false when a shield took it.
function miss(x,y){
  if(s.shield>0){s.shield--;sound('glass');if(x)spark(1,x,y,50,s.look.accent,16);return false;}
  s.streak=0;s.did.miss++;s.shake=8;sound('hit');
  if(x)spark(1,x,y,44,s.look.bad,16);
  if(s.limit==='mistakes'){s.lives--;if(s.lives<=0)finish(0);}
  return true;
}
// A wrong try. It only costs something when mistakes are counted.
function slip(x,y){
  if(s.limit==='mistakes')return miss(x,y);
  s.streak=0;s.did.miss++;s.shake=5;sound('glass');
  if(x)spark(1,x,y,40,s.look.bad,14);
  return true;
}
function spent(){s.moves++;s.did.move++;if(s.limit==='moves')s.stock--;}
function solve(points){
  if(s.phase!==1)return;
  s.phase=2;s.hold=48;s.keys=0;
  award(100+20*s.round+(points||0)+(s.limit==='time'?floor(s.left/30)*2:0)+(s.limit==='moves'?s.stock*5:0),480,250);
  for(let k=0;k<5;k++)spark(0,240+k*120,150+dice(200),90,s.mix[k%s.mix.length],26);
  note(s.w.solved,s.look.good);sound('win');
}
function finish(won){
  if(s.phase===3)return;
  s.phase=3;s.won=won;s.hold=won?60:80;s.shake=won?0:14;s.marks=[];
  if(won)award(s.lives>0&&s.limit==='mistakes'?s.lives*50:50);
  sound(won?'win':'alarm');
}
function addTime(seconds){
  if(s.limit==='time'){s.left=min(s.full*2,s.left+seconds*30);note('+'+seconds+' s',s.look.good);}
  else award(seconds*4,480,120);
}
function heart(n){
  if(s.limit==='mistakes'&&s.lives<9){s.lives+=n;note('+'+n+' ♥',s.look.good);}
  else if(s.limit==='moves'){s.stock+=3*n;note('+'+3*n,s.look.good);}
  else award(30*n,480,120);
}
function spot(x,y,w,h,k,n){s.spots.push({x:x,y:y,w:w,h:h,k:k,n:n===undefined?-1:n});}
function spotAt(x,y){
  for(let k=0;k<s.spots.length;k++){
    let q=s.spots[k];
    if(abs(x-q.x)<=q.w/2&&abs(y-q.y)<=q.h/2)return k;
  }
  return -1;
}
// A square board of cells, numbered from the top left.
function frame(c,r,size,x,y){s.gc=c;s.gr=r;s.cell=size;s.gx=x-c*size/2;s.gy=y-r*size/2;}
function grid(c,r,size,x,y){
  frame(c,r,size,x,y);
  for(let k=0;k<c*r;k++)spot(atX(k),atY(k),size,size,'',k);
}
function atX(k){return s.gx+(k%s.gc+0.5)*s.cell;}
function atY(k){return s.gy+(floor(k/s.gc)+0.5)*s.cell;}
function cellAt(x,y){
  let c=floor((x-s.gx)/s.cell),r=floor((y-s.gy)/s.cell);
  return c<0||r<0||c>=s.gc||r>=s.gr?-1:r*s.gc+c;
}
// The neighbour of a cell. d: 0 up, 1 right, 2 down, 3 left.
function beside(k,d){
  let c=k%s.gc;
  if(d===0)return k-s.gc;
  if(d===1)return c<s.gc-1?k+1:-1;
  if(d===2)return k+s.gc<s.gc*s.gr?k+s.gc:-1;
  return c>0?k-1:-1;
}
// Marks that the game's own mechanic puts on fields: star, lock or bomb.
function markField(kind,seconds){
  let free=s.spots.filter(q=>q.n>=0&&!s.marks.some(m=>m.n===q.n));
  if(!free.length||s.marks.length>5)return;
  s.marks.push({n:free[dice(free.length)].n,k:kind,t:seconds*30});
}
function fieldOf(n){return s.spots.find(q=>q.n===n)||null;}
function showField(n){let q=fieldOf(n);if(q){spark(1,q.x,q.y,min(q.w,q.h)*0.8,s.look.good,30);spark(0,q.x,q.y,50,s.look.good,20);}}
// Takes the mark from a field. Returns false when the field is locked.
function touch(n){
  let m=s.marks.findIndex(q=>q.n===n);
  if(m<0)return true;
  if(s.marks[m].k==='lock'){sound('glass');s.shake=4;return false;}
  let q=fieldOf(n);
  award(s.marks[m].k==='star'?60:25,q.x,q.y);spark(1,q.x,q.y,60,s.look.accent,18);sound('power');s.marks.splice(m,1);
  return true;
}
function steer(dx,dy){
  let from=s.spots[s.cur]||s.spots[0],best=1e9,at=s.cur;
  for(let k=0;k<s.spots.length;k++){
    let q=s.spots[k],x=q.x-from.x,y=q.y-from.y,along=x*dx+y*dy;
    if(k===s.cur||along<6)continue;
    let cost=along+abs(x*dy)*2.4+abs(y*dx)*2.4;
    if(cost<best){best=cost;at=k;}
  }
  s.cur=at;
}`
}
export function flowModule(spec:PuzzleSpec,kind:Kind,numbers:{daily:number;salt:number}){
  return `// From the title card to the last round.
function chosen(){
  if(i.tap){
    let n=spotAt(i.x,i.y);
    s.keys=0;
    if(n<0)return null;
    s.cur=n;return s.spots[n];
  }${kind.direct?'\n  if(s.phase===1)return null;':''}
  let dx=i.pressRight-i.pressLeft,dy=i.pressDown-i.pressUp;
  if(dx||dy){
    if(s.keys)steer(dx,dy);else s.keys=1;
    return null;
  }
  if(!i.pressA||!s.spots.length)return null;
  if(!s.keys){s.keys=1;s.cur=min(s.cur,s.spots.length-1);return s.phase===0?s.spots[0]:null;}
  return s.spots[s.cur]||null;
}
function opening(){
  if(!s.spots.length){
    s.day=${spec.daily?'today()':'0'};
    if(s.day){spot(334,404,280,54,'#daily');spot(626,404,280,54,'#free');}
    else spot(480,404,300,54,'#free');
  }
  let at=chosen();
  if(!at&&!s.day&&i.tap)at=s.spots[0];
  if(!at)return;
  s.daily=at.k==='#daily'?1:0;
  s.seed=1+(s.daily?s.day*48271+${numbers.salt}:tick*48271)%2147483646;
  luck();luck();luck();
  if(s.daily)s.rounds=${numbers.daily};
  s.turn=s.daily?s.day*s.rounds:dice(5000);
  s.used=[];s.keep=null;
  s.phase=1;s.round=1;begin();
  sound('power');music('${spec.look.music}',0.4);
}
function begin(){
  s.phase=1;s.ready=0;s.deal=0;s.spots=[];s.marks=[];s.cur=0;s.keys=0;s.moves=0;s.did.round=1;
  s.hard=${{easy:0,normal:2,hard:4}[spec.level]}+min(4,floor((s.round-1)*4/max(3,s.rounds-1)));
}
function tools(){
${kind.tools.map((name,k)=>`  spot(852,${kind.toolsAt+k*54},184,46,'#${name}');`).join('\n')}
}
// The puzzle is laid out over a few ticks, so a large one never stops the game.
function playing(){
  if(!s.ready){
    if(deal(s.deal++)){
      s.ready=1;s.left=s.full;tools();
      note(s.w.round+' '+s.round+' / '+s.rounds);
    }
    return;
  }
  let at=chosen();
  if(at&&at.n>=0&&!touch(at.n))at=null;
  if(at&&at.k==='#hint'){
    if(s.hints>0&&aid()){s.hints--;sound('spark');}else sound('glass');
    at=null;
  }${kind.tools.includes('undo')?`else if(at&&at.k==='#undo'){back();sound('step');at=null;}`:''}${kind.tools.includes('again')?`else if(at&&at.k==='#again'){again();sound('step');at=null;}`:''}${kind.tools.includes('shuffle')?`else if(at&&at.k==='#shuffle'){scramble();sound('step');at=null;}`:''}
  if(s.phase===1)play(at);
  if(s.phase!==1)return;
  for(let k=s.marks.length-1;k>=0;k--){
    let m=s.marks[k];
    if(--m.t>0&&fieldOf(m.n))continue;
    s.marks.splice(k,1);
    if(m.t<=0&&m.k==='bomb'){let q=fieldOf(m.n);if(q)miss(q.x,q.y);}
  }
  if(s.phase!==1)return;
  if(s.limit==='time'){
    if(s.freeze>0)s.freeze--;
    else if(--s.left<=0)finish(0);
    else if(s.left<=150&&s.left%30===0)sound('step');
  }
  if(s.limit==='moves'&&s.stock<=0&&!s.busy)finish(0);
}
function ending(){
  if(--s.hold>0)return;
  if(s.daily)emitEvent('daily',s.won?1:0);
  emitEvent('share',shareLine());
  if(s.won)win();else lose();
}`
}

const indent=(lines:string[])=>lines.map(line=>'  '+line).join('\n')
const causes=(every:number)=>({
  good:`if(t.n>=${every}){t.n=0;go=1;}`,miss:`if(t.n>=${every}){t.n=0;go=1;}`,move:`if(t.n>=${every}){t.n=0;go=1;}`,round:'if(t.n){t.n=0;go=1;}',
  streak:`t.fill=min(1,s.streak/${every});if(s.streak>=${every}&&s.streak!==t.at){t.at=s.streak;if(s.streak%${every}===0)go=1;}`,
  time:`t.n++;t.fill=t.n/${every*30};if(t.n>=${every*30}){t.n=0;go=1;}`,
  button:`if(t.n<${every*30})t.n++;t.fill=t.n/${every*30};if(i.click&&i.x>756&&i.y>66&&i.y<150&&t.n>=${every*30}){t.n=0;go=1;}`,
})
const results:Record<PuzzleSpec['twist']['rule']['effect'],string>={
  points:'s.twice=300;',time:'addTime(8);',heart:'heart(1);',hint:"if(aid())sound('spark');",freeze:'if(s.limit===\'time\')s.freeze=240;else award(40,480,120);',
  shield:'s.shield=min(3,s.shield+1);',star:"markField('star',14);",lock:"markField('lock',6);",bomb:"markField('bomb',12);",
}
/** The mechanic that belongs to one game only, or its simple rule when the code does not run. */
export function twistModule({twist:{name,hint,rule,code}}:PuzzleSpec){
  const head='// '+(name+'. '+hint).replace(/[\r\n]+/g,' ')+'\n// s.tw is its own memory. s.tw.fill (0 to 1) shows on the meter.\n'
  const part=(id:string,lines:string[])=>`function own${id}(){\n  let t=s.tw,b=s.b;\n${indent(lines)}\n}`
  if(code)return head+[
    `function ownInit(){\n  s.tw={fill:0,n:0,on:0};\n  let t=s.tw;\n${indent(code.init)}\n}`,
    part('Step',code.step),part('Good',code.good),part('Miss',code.miss),part('Move',code.move),part('Round',code.round),part('Draw',code.draw),
  ].join('\n')
  const counts=['good','miss','move'].includes(rule.on)
  return head+`function ownInit(){
  s.tw={fill:0,n:0,on:0,at:0};
}
function ownStep(){
  let t=s.tw,go=0;
  ${counts?`t.fill=min(1,t.n/${rule.every});`:''}
  ${causes(rule.every)[rule.on]}
  if(go){
    note(${quote(name)});
    ${results[rule.effect]}
  }
}
function ownGood(){${rule.on==='good'?'\n  s.tw.n++;\n':''}}
function ownMiss(){${rule.on==='miss'?'\n  s.tw.n++;\n':''}}
function ownMove(){${rule.on==='move'?'\n  s.tw.n++;\n':''}}
function ownRound(){${rule.on==='round'?'\n  s.tw.n=1;\n':''}}
function ownDraw(){}`
}
/** What a game's own code can use. The same text guides the model and a person. */
export const twistApi=[
  'State: s.spots [{x,y,w,h,n}] everything on screen that can be chosen, n>=0 is a field of the board (x,y is its centre), s.round, s.rounds, s.streak (right moves in a row), s.moves, s.lives, s.left (ticks of the clock), s.stock (moves left), s.shield, s.clock (ticks, 30 per second), i.click, i.x, i.y.',
  't is s.tw, the memory of your mechanic: add your own fields in init. Set t.fill from 0 to 1 to show the meter.',
  'Actions: award(points,x,y), addTime(seconds), heart(1) gives a try or moves, aid() makes one right move for free, markField("star"|"lock"|"bomb",seconds) puts a mark on a random field: a star pays, a lock blocks, a bomb costs a mistake unless it is chosen in time, s.twice=ticks doubles points, s.freeze=ticks stops the clock, s.shield+=1 forgives the next mistake, note(text,color), sound("coin"|"power"|"glass"|"spark"|"alarm"), dice(n) random whole number below n.',
  'Draw only with ring(x,y,radius,color), disc(x,y,radius,color), beam(x1,y1,x2,y2,color,width), tag(text,x,y,size,color). Colours: s.look.accent, good, bad, ink.',
].join('\n')
/** A sentence for the simple rule, used when the written mechanic did not run. */
const said={
  en:{cause:{good:'Every # right moves',miss:'After # mistakes',move:'Every # moves',time:'Every # seconds',streak:'# right in a row',round:'In every round',button:'Tap the meter when it is full'},
    effect:{points:'double points for a while',time:'more time',heart:'an extra try',hint:'a free hint',freeze:'the clock stops',shield:'the next mistake is forgiven',star:'a star appears, tap it',lock:'one field is locked',bomb:'a bomb appears, tap it in time'}},
  ro:{cause:{good:'La fiecare # mutări bune',miss:'După # greșeli',move:'La fiecare # mutări',time:'La fiecare # secunde',streak:'# corecte la rând',round:'În fiecare rundă',button:'Atinge bara când e plină'},
    effect:{points:'puncte duble o vreme',time:'mai mult timp',heart:'o încercare în plus',hint:'un indiciu gratuit',freeze:'ceasul se oprește',shield:'următoarea greșeală e iertată',star:'apare o stea, atinge-o',lock:'un câmp se blochează',bomb:'apare o bombă, atinge-o la timp'}},
  es:{cause:{good:'Cada # aciertos',miss:'Tras # errores',move:'Cada # movimientos',time:'Cada # segundos',streak:'# aciertos seguidos',round:'En cada ronda',button:'Toca la barra cuando esté llena'},
    effect:{points:'puntos dobles un rato',time:'más tiempo',heart:'un intento más',hint:'una pista gratis',freeze:'el reloj se para',shield:'se perdona el próximo error',star:'aparece una estrella, tócala',lock:'se bloquea una casilla',bomb:'aparece una bomba, tócala a tiempo'}},
  fr:{cause:{good:'Tous les # bons coups',miss:'Après # erreurs',move:'Tous les # coups',time:'Toutes les # secondes',streak:'# bons coups de suite',round:'À chaque manche',button:'Touche la jauge pleine'},
    effect:{points:'points doublés un moment',time:'plus de temps',heart:'un essai de plus',hint:'un indice gratuit',freeze:'le temps s’arrête',shield:'la prochaine erreur est pardonnée',star:'une étoile apparaît, touche-la',lock:'une case se bloque',bomb:'une bombe apparaît, touche-la à temps'}},
  de:{cause:{good:'Alle # richtigen Züge',miss:'Nach # Fehlern',move:'Alle # Züge',time:'Alle # Sekunden',streak:'# richtige in Folge',round:'In jeder Runde',button:'Tippe auf die volle Leiste'},
    effect:{points:'eine Weile doppelte Punkte',time:'mehr Zeit',heart:'ein Versuch mehr',hint:'ein Tipp gratis',freeze:'die Uhr steht still',shield:'der nächste Fehler zählt nicht',star:'ein Stern erscheint, tippe ihn an',lock:'ein Feld wird gesperrt',bomb:'eine Bombe erscheint, tippe rechtzeitig'}},
}
export function ruleHint(locale:PuzzleSpec['locale'],{on,every,effect}:PuzzleSpec['twist']['rule']){
  const words=said[locale==='custom'?'en':locale]
  return amount(words.cause[on],every)+': '+words.effect[effect]+'.'
}
