import {compact,choice,hex,record,rows,whole,words,type Raw} from '../common'
import {everyone} from '../crew'
import {decorFigures,wordBook,type Locale} from '../kit'
import {floors,shapes,type RaceSpec} from './types'

// A cup: two to four races on different tracks, points for every place, one
// table, and a garage between the races. It is data like the rest of a racing
// game, so a championship needs no program of its own.
export const parts=['speed','grip','power'] as const
export type Round={name:string;shape:typeof shapes[number];floor:typeof floors[number];ground:string;pattern:string;path:string;kerb:string;decor:[string,string,string]}
export type Cup={
  /** The name of the first track. The others bring their own. */
  name:string;rounds:Round[]
  /** For the first, second, third place and so on. Empty means the usual ones. */
  points:number[]
  shop:{name:string;part:typeof parts[number];price:number;gain:number}[]
  levels:number;words:string[]
}
export const cupKeys=['race','next','garage','table','you','full','help'] as const
const book=wordBook(cupKeys,{
  en:'Race|Next race|Garage|Standings|You|Max|← → choose · Space confirm',
  ro:'Cursa|Cursa următoare|Garaj|Clasament|Tu|Maxim|← → alege · Space confirmă',
  es:'Carrera|Siguiente carrera|Taller|Clasificación|Tú|Máximo|← → elegir · Espacio confirmar',
  fr:'Course|Course suivante|Garage|Classement|Toi|Maximum|← → choisir · Espace valider',
  de:'Rennen|Nächstes Rennen|Garage|Wertung|Du|Maximum|← → wählen · Leertaste bestätigen',
})
const wordsOf=(locale:Locale,cup:Cup)=>book({locale:locale==='custom'&&cup.words.length!==cupKeys.length?'en':locale,words:cup.words})
const usual=[10,7,5,3,2,1,0,0]
export const pointsOf=({cup,rivals}:RaceSpec,people=1)=>Array.from({length:rivals.length+people},(_,k)=>(cup!.points.length?cup!.points:usual)[k]??0)

export function intakeCup(value:unknown):Cup{
  const o=record(value,'the cup'),name=(raw:Raw,what:string)=>words(raw.name,22,what)
  const points=rows(o.points,0,8,'points').map(n=>whole(n,0,100,'Points'))
  if(points.some((n,k)=>k&&n>points[k-1]))throw Error('A better place must not give fewer points')
  return {name:name(o,'the name of the first track'),
    rounds:rows(o.rounds,1,3,'further tracks').map((item,k)=>{
      const raw=record(item,'track '+(k+2))
      return {name:name(raw,'the name of track '+(k+2)),shape:choice(raw.shape,shapes,'a track'),floor:choice(raw.floor,floors,'a ground'),ground:hex(raw.ground,'the ground'),
        pattern:hex(raw.pattern,'the pattern'),path:hex(raw.path,'the road'),kerb:hex(raw.kerb,'the kerb'),
        decor:rows(raw.decor,3,3,'decorations').map(kind=>choice(kind,decorFigures,'a decoration')) as Round['decor']}
    }),
    points,shop:rows(o.shop,0,3,'improvements').map((item,k)=>{
      const raw=record(item,'improvement '+(k+1))
      return {name:words(raw.name,18,'the name of improvement '+(k+1)),part:choice(raw.part,parts,'what improvement '+(k+1)+' does'),price:whole(raw.price,1,99,'A price'),gain:whole(raw.gain,2,40,'An improvement')}
    }),
    levels:whole(o.levels,1,4,'Levels'),words:o.words===undefined?[]:rows(o.words,0,cupKeys.length,'words').map(v=>words(v,44,'the words of the cup'))}
}
/** The same game on one of its further tracks. */
export const onRound=(spec:RaceSpec,round:Round,k:number):RaceSpec=>
  ({...spec,title:spec.title+k,track:{...spec.track,shape:round.shape,floor:round.floor,ground:round.ground,pattern:round.pattern,path:round.path,kerb:round.kerb,decor:round.decor}})
/** Every kind of ground in the game, once. */
export const floorsOf=({track,cup}:RaceSpec)=>[...new Set([track.floor,...cup?.rounds.map(item=>item.floor)??[]])]

/** What the first file says about the cup. Nothing in the garage costs more than one good race can bring. */
const shopOf=(cup:Cup,most:number)=>compact(cup.shop.map(({name,part,price,gain})=>({name,part,price:Math.min(price,most),gain,got:0})))
/** What every player of a room has alone in a cup. */
export const cupOwn=(spec:RaceSpec,most:number)=>({got:'0',total:'0',won9:'0',shop:shopOf(spec.cup!,most),money:'0',spent:'0',sel:'0',no9:'0',top:'s.top',grip:'1',force:'1',quick:'s.quick',drove:'0',ready9:'0'})
export function cupState(spec:RaceSpec,most:number,crew=0){
  const cup=spec.cup!
  return `// The cup. The tracks of the later races are in files of their own.
s.names=${compact([cup.name,...cup.rounds.map(item=>item.name)])};s.round=0;
s.prizes=${compact(pointsOf(spec,crew||1))};s.total=0;s.sums=${compact(spec.rivals.map(()=>0))};s.table=[];s.won9=0;
s.shop=${shopOf(cup,most)};s.levels=${cup.levels};s.money=0;s.spent=0;s.sel=0;s.wait9=0;s.no9=0;
s.first=s.top;s.field=s.top;s.grip=1;s.force=1;s.quick0=s.quick;s.drove=0;${crew?'s.ready9=0;':''}
s.c=${compact(wordsOf(spec.locale,cup))};
`
}
/** One file for each later race. As a function it stays out of the saved state until the race starts. */
export const roundFile=(round:object,k:number)=>({id:'round_'+(k+2),source:`// Track ${k+2} of the cup, and where everybody starts there.
function round_${k+2}(){
  return ${compact(round)};
}`})
/** `fresh` is the code that gives s.p its values for a new race, and `begin` where the first one starts. */
export function cupModule(spec:RaceSpec,crew=0,fresh='',begin=''){
  const {prize,look,fuel}=spec,rounds=spec.cup!.rounds
  return `// The cup: points, the table, the garage and the way to the next race.
${crew?`function over(){
  let rows=[],drove=0;
  for(let q of s.team)drove+=q.mine.drove;
  if(!drove&&!s.drove){finish(0);return;}
  for(let r of s.rivals){let at=rank9(r);s.sums[r.n]+=s.prizes[at-1];rows.push({n:r.n,sum:s.sums[r.n],won:s.prizes[at-1],at:at});}
  ${everyone(`let at=rank();
  s.won9=s.prizes[at-1];s.total+=s.won9;s.points+=s.won9*20;s.ready9=0;s.sel=0;s.shake=0;
  ${prize?'s.money=s.got-s.spent;':'s.money+=s.won9;'}
  rows.push({n:-1-k9,sum:s.total,won:s.won9,at:at});`)}
  // The best sum first. With the same sum the better place in this race counts.
  s.table=[];
  for(let k=0;k<rows.length;k++){
    let best=null;
    for(let q of rows)if(q&&!q.in9&&(!best||q.sum>best.sum||q.sum===best.sum&&q.at<best.at))best=q;
    best.in9=1;s.table.push(best);
  }
  let won=0,first=-1;
  for(let k=s.table.length-1;k>=0;k--)if(s.table[k].n<0){seat(-1-s.table[k].n);s.at9=k+1;first=s.p.id;if(k<s.least)won=1;}
  if(s.round>=s.names.length-1){emitEvent('champion',first);finish(won);s.hold=170;return;}
  s.phase=3;s.wait9=0;s.fx=[];score(max(0,floor(s.points)));sound('win');
}
function garage(){
  let open=0;
  s.wait9++;
  ${everyone(`if(s.ready9)continue;
  s.p.gone=i.here?0:s.p.gone+1;
  shop9();
  if(s.p.gone>=60||s.wait9>1500)s.ready9=1;
  if(!s.ready9)open++;`)}
  if(!open)nextRace();
}`:`function over(){
  let p=s.p,mine=s.done+1,rows=[];
  if(!s.drove){finish(0);return;}
  for(let r of s.rivals){
    let at=r.end;
    if(!at){at=s.done+2;for(let q of s.rivals)if(!q.end&&q.run>r.run)at++;}
    s.sums[r.n]+=s.prizes[at-1];
    rows.push({n:r.n,sum:s.sums[r.n],won:s.prizes[at-1],at:at});
  }
  s.won9=s.prizes[mine-1];s.total+=s.won9;s.points+=s.won9*20;
  rows.push({n:-1,sum:s.total,won:s.won9,at:mine});
  ${prize?'s.money=s.got-s.spent;':'s.money+=s.won9;'}
  // The best sum first. With the same sum the better place in this race counts.
  s.table=[];
  for(let k=0;k<rows.length;k++){
    let best=null;
    for(let q of rows)if(q&&!q.in9&&(!best||q.sum>best.sum||q.sum===best.sum&&q.at<best.at))best=q;
    best.in9=1;s.table.push(best);
  }
  s.at9=1;
  for(let k=0;k<s.table.length;k++)if(s.table[k].n<0)s.at9=k+1;
  if(s.round>=s.names.length-1){finish(s.at9<=s.least?1:0);s.hold=170;return;}
  s.phase=3;s.wait9=0;s.sel=0;s.fx=[];s.shake=0;score(max(0,floor(s.points)));sound('win');
}`}
function cost(q){return round(q.price*(1+0.75*q.got));}
// Cards of the garage stand below each other, and the way on is under them.
function cardAt(k){return k<s.shop.length?{y:134+k*92,h:82}:{y:s.shop.length?140+k*92:398,h:52};}
function ${crew?'shop9':'garage'}(){
  let n=s.shop.length,go=i.pressA;${crew?'':'\n  s.wait9++;'}
  if(s.no9>0)s.no9--;
  if(s.wait9<24)return;
  if(i.pressLeft||i.pressUp){s.sel=(s.sel+n)%(n+1);sound('click');}
  if(i.pressRight||i.pressDown){s.sel=(s.sel+1)%(n+1);sound('click');}
  if(i.tap)for(let k=0;k<=n;k++){let q=cardAt(k);if(i.x>${spec.cup!.shop.length?500:300}&&i.x<${spec.cup!.shop.length?900:660}&&i.y>q.y&&i.y<q.y+q.h){s.sel=k;go=1;}}
  if(!go)return;
  if(s.sel===n){${crew?"s.ready9=1;sound('power');":'nextRace();'}return;}
  let q=s.shop[s.sel];
  if(q.got>=s.levels||s.money<cost(q)){s.no9=14;sound('hit');return;}
  s.spent+=cost(q);s.money-=cost(q);q.got++;sound('power');
}
function nextRace(){
  let q=${rounds.map((_,k)=>(k<rounds.length-1?`s.round===${k}?`:'')+`round_${k+2}()`).join(':')};
  s.round++;
  s.look=q.look;s.track=q.track;s.gap=q.gap;s.long=q.long;s.things=q.things;s.decor=q.decor;s.signs=q.signs;s.map=q.map;s.mx=q.mx;s.my=q.my;s.mz=q.mz;${floorsOf(spec).length>1?'s.floor=q.floor;':''}
  ${crew?'':'s.p=q.p;'}s.rivals=q.rivals;s.cars=q.cars;s.shots=[];s.mines=[];s.fx=[];${crew?`s.done=0;s.grace=0;s.ahead=0;s.field=s.first*(1+0.02*s.round);
  lineup(${begin});
  ${everyone(`${fresh}
  s.lap=0;s.hand=0;s.at9=0;`)}
  for(let k9=0;k9<s.team.length;k9++){
  seat(k9);`:''}s.fuel=${fuel==='time'?.5:0};s.hold9=-1;s.push=0;${crew?'':'\n  s.lap=0;s.done=0;s.hand=0;s.eye=q.p.a;s.cx=q.p.x;s.cy=q.p.y;'}
  let up={speed:0,grip:0,power:0};
  for(let b of s.shop)up[b.part]+=b.got*b.gain/100;
  // The rivals get a little better from race to race.
  s.top=s.first*(1+up.speed);s.grip=1+up.grip;s.force=1+up.power;s.quick=s.quick0*s.force;${crew?'\n  watch();\n  }':'s.field=s.first*(1+0.02*s.round);'}
  s.phase=1;s.go=75;s.clock=1;s.note='';music('${look.music}',0.4);${crew?'':'watch();'}
}`
}
/** The table on the left and the garage on the right, or only the table at the end. */
export function cupPanel(spec:RaceSpec,crew=0){
  const shop=spec.cup!.shop.length>0,x=shop?60:300,w=shop?400:360
  return `function cupHead(words,more){
  let l=s.look;
  rect(60,18,840,60,l.panel,18);
  text(words,84,48,26,l.accent,'left');text(more,876,48,20,l.ink,'right');
}
function tableOf(x,w,y){
  let l=s.look,n=s.table.length,h=min(40,floor(${shop?300:246}/n));
  rect(x,y,w,n*h+52,l.panel,18);text(s.c.table,x+20,y+26,20,l.soft,'left');
  for(let k=0;k<n;k++){
    let q=s.table[k],v=y+52+k*h+h/2-6,me=${crew?'q.n===-1-s.p.id':'q.n<0'},c=me?l.accent:l.ink,z=${crew?'q.n<0?{a:s.team[-1-q.n].a9,b:s.team[-1-q.n].b9}':'me?s.hero'}:s.racers[q.n];
    if(me)rect(x+8,v-h/2+2,w-16,h-4,l.dark,10);
    text(k+1+'',x+30,v,20,c);circle(x+58,v,9,z.a);circle(x+58,v,4,z.b);
    text(me?s.c.you:${crew?"q.n<0?'P'+(-q.n):":''}z.name,x+78,v,18,c,'left');text('+'+q.won,x+w-86,v,16,l.soft,'right');text(q.sum+'',x+w-24,v,22,c,'right');
  }
}
function pitCard(){
  let l=s.look,n=s.shop.length;
  cupHead(s.c.race+' '+(s.round+1)+' / '+s.names.length+' · '+s.names[s.round],s.w.place+' '+s.at9+' / '+s.table.length);
  tableOf(${x},${w},92);${shop?`
  rect(490,92,410,34+n*92,l.panel,18);text(s.c.garage,510,114,20,l.soft,'left');circle(824,114,8,l.accent);text(s.money+'',${880},114,24,s.no9>0&&s.no9%6<3?l.danger:l.accent,'right');
  for(let k=0;k<n;k++){
    let q=s.shop[k],b=cardAt(k),full=q.got>=s.levels,on=s.sel===k,dear=s.money<cost(q);
    if(on)rect(498,b.y-3,394,b.h+6,s.no9>0?l.danger:l.accent,16);
    rect(501,b.y,388,b.h,l.deep,14);
    text(q.name,518,b.y+27,20,l.ink,'left');text('+'+q.gain+'%',518,b.y+58,17,l.good,'left');
    for(let j=0;j<s.levels;j++)rect(590+j*30,b.y+50,24,12,j<q.got?l.good:l.dark,4);
    text(full?s.c.full:cost(q)+'',872,b.y+42,full?17:26,full?l.good:dear?l.soft:l.accent,'right');
  }`:''}
  let b=cardAt(n),on=s.sel===n;
  if(on)rect(${shop?497:297},b.y-3,${shop?396:366},b.h+6,l.ink,18);
  rect(${shop?500:300},b.y,${shop?390:360},b.h,on?l.accent:l.deep,16);text(s.c.next,${shop?695:480},b.y+b.h/2,23,on?l.onAccent:l.ink);
  rect(300,488,360,32,l.panel,12);text(s.c.help,480,504,16,l.soft);${crew?`
  // Who is ready for the next race.
  for(let k=0;k<s.team.length;k++){let v=k===s.p.id?s.ready9:s.team[k].mine.ready9;circle(700+k*40,504,15,v?s.hues[k]:l.deep);text(v?'✓':k+1+'',700+k*40,505,15,v?'#10121c':s.hues[k]);}`:''}
}
function cupEnd(){
  let l=s.look,c=s.won?l.good:l.danger;
  if(!s.table.length){endCard('');return;}
  rect(200,18,560,96,c,28);rect(204,22,552,88,l.deep,25);
  text(s.won?s.w.won:s.w.lost,480,52,34,c);text(s.w.place+' '+s.at9+' / '+s.table.length+' · '+floor(s.points),480,90,20,l.ink);
  tableOf(270,420,128);
}`
}
/** In which race the player is, under the clock. */
export const roundLine="let where=s.c.race+' '+(s.round+1)+' / '+s.names.length+' · '+s.names[s.round];\n  rect(480-where.length*4.3-14,60,where.length*8.6+28,24,l.panel,10);text(where,480,72,14,l.soft);"
