import {backdropKinds,spriteKinds} from '../../creative/free/api'
import type {CreativeProject} from '../../creative/types'
import {figureCatalog,figureNames,ownFigures,readPart,type Row} from '../action/figures'
import {blend,changeSpec,choice,codeLines,compact,composition,contrast,folded,hex,light,marker,quote,readSpec,record,rgb,rows,sealed,visible,whole,words} from '../common'
import {shapeData} from './boards'
import {contentCount,contentFields,randomFrom,roundTicks,siftContent} from './content'
import {flowModule,toolsModule,twistModule} from './engine'
import {kinds} from './kinds'
import {numberGrids,pushLevels,smallGrids,sortLevels} from './levels'
import {defaultTune,effects,finishes,fitting,hooks,isWordPuzzle,levels,limits,locales,pieceRoles,puzzles,scenes,triggers,tuneKeys,wordKeys,wordsFor,
  type Puzzle,type PuzzleSpec} from './types'
import {viewModules} from './views'

export * from './types'
export {ruleHint,twistApi} from './engine'
export {siftContent} from './content'
export {figureNames} from '../action/figures'
export {spriteKinds} from '../../creative/free/api'

export const hookLimits={lines:60,chars:2400}
const ranges:Record<keyof typeof defaultTune,[number,number]>={time:[25,400],tries:[-2,6],moves:[50,400],points:[10,500]}

/** Accepts untrusted JSON. Returns a complete puzzle or says what to change. */
export function cleanPuzzle(value:unknown):PuzzleSpec{
  const o=record(value,'the game')
  if(o.base!=='puzzle')throw Error('Use the puzzle base')
  const puzzle=choice(o.puzzle,puzzles,'a puzzle'),locale=choice(o.locale,locales,'a language')
  const figures=ownFigures(o.figures),known=[...figures.map(item=>item.id),...figureNames,...spriteKinds]
  const look=record(o.look,'the look'),twist=record(o.twist,'the own mechanic'),rule=record(twist.rule,'the rule of the own mechanic'),tune=record(o.tune,'the balance')
  const {least,most,roles}=pieceRoles[puzzle],content=rows(o.content,0,48,'entries')
  const pictures=puzzle==='pairs'&&!content.length
  const spec:PuzzleSpec={
    base:'puzzle',title:words(o.title,60,'Title'),objective:words(o.objective,200,'The goal'),locale,puzzle,
    limit:choice(o.limit,limits,'a limit'),level:choice(o.level,levels,'a level'),rounds:whole(o.rounds,1,12,'Rounds'),
    daily:o.daily===true,hidden:puzzle==='pairs'&&o.hidden===true,
    look:{scene:choice(look.scene,[...scenes,...backdropKinds],'a background'),top:hex(look.top,'the top of the background'),bottom:hex(look.bottom,'the bottom of the background'),
      tile:hex(look.tile,'the tiles'),ink:hex(look.ink,'the letters'),accent:hex(look.accent,'the accent'),good:hex(look.good,'right answers'),bad:hex(look.bad,'mistakes'),
      finish:choice(look.finish,finishes,'a finish'),music:choice(look.music,['calm','drive','battle'],'the music')},
    pieces:rows(o.pieces,pictures?6:least,most,'pieces: '+roles).map((item,k)=>{
      const raw=record(item,'piece '+(k+1))
      return {name:words(raw.name,24,'the name of piece '+(k+1)),figure:choice(raw.figure,known,'a figure for piece '+(k+1)),color:hex(raw.color,'piece '+(k+1)),trim:hex(raw.trim,'the trim of piece '+(k+1))}
    }),
    figures,
    content:content.map((item,k)=>{
      const raw=record(item,'entry '+(k+1))
      return {name:words(raw.name,puzzle==='quiz'?120:puzzle==='cross'?80:puzzle==='pairs'?16:32,'the name of entry '+(k+1)),
        items:rows(raw.items,1,puzzle==='guess'?90:14,'items for entry '+(k+1)).map(v=>words(v,puzzle==='quiz'?40:puzzle==='pairs'?16:puzzle==='groups'?14:24,'an item of entry '+(k+1)))}
    }),
    twist:{name:words(twist.name,26,'the name of the own mechanic'),hint:words(twist.hint,80,'one line about the own mechanic'),
      rule:{on:choice(rule.on,triggers,'a cause'),every:whole(rule.every,1,40,'The amount of the cause'),effect:choice(rule.effect,effects,'an effect')},
      code:codeLines(twist.code,hooks,hookLimits)},
    tune:Object.fromEntries(tuneKeys.map(key=>[key,whole(tune[key]??defaultTune[key],...ranges[key],key)])) as PuzzleSpec['tune'],
    words:locale==='custom'?rows(o.words,wordKeys.length,wordKeys.length,'interface words').map(v=>words(v,48,'the interface words')):[],
  }
  if(!fitting[puzzle].includes(spec.limit))throw Error('Choose a limit for '+puzzle+': '+fitting[puzzle].join(', '))
  if(JSON.stringify(siftContent(puzzle,spec.content))!==JSON.stringify(spec.content))throw Error('Some entries do not fit this puzzle')
  return spec
}

// How many parts of a figure a board full of them can draw.
const partsFor:Partial<Record<Puzzle,number>>={match:7,lights:9,pipes:7,sort:11}
function trimmed(list:Row[],room:number){
  if(list.length<=room)return list
  const area=(row:Row)=>{const n=row.slice(3) as number[];return row[0]===0?n[2]*n[2]*3:row[0]===1?n[2]*n[3]:row[0]===2?.5:n[4]*Math.hypot(n[2]-n[0],n[3]-n[1])}
  const kept=new Set([...list].sort((a,b)=>area(b)-area(a)).slice(0,room))
  return list.filter(row=>kept.has(row))
}
const digits=(level:[string,string],kind:'push'|'sort')=>kind==='push'?
  {m:level[0],w:Array.from({length:level[1].length/2},(_,k)=>(level[1].charCodeAt(k*2)-48)*4+Number(level[1][k*2+1]))}:
  {t:level[0].split('/'),w:Array.from({length:level[1].length/2},(_,k)=>Number(level[1].slice(k*2,k*2+2)))}
/** Every game gets its own part of the levels, still from easy to hard. */
function shareOf<T>(list:T[],count:number,title:string){
  const random=randomFrom(title),left=list.map((_,k)=>k)
  while(left.length>count)left.splice(Math.floor(random()*left.length),1)
  return left.map(k=>list[k])
}
function coprime(length:number){
  const common=(a:number,b:number):number=>b?common(b,a%b):a
  for(let step=Math.max(1,Math.round(length*.38));;step++)if(common(step,length)===1)return step
}
const lives:Partial<Record<Puzzle,number>>={guess:2,cross:5,groups:4,quiz:3,numbers:4}
const dailyRounds=(spec:PuzzleSpec)=>spec.puzzle==='guess'||spec.puzzle==='cross'||spec.puzzle==='numbers'||spec.puzzle==='search'?1:Math.min(3,spec.rounds)

function initFile(spec:PuzzleSpec){
  const {look,puzzle}=spec,word=isWordPuzzle(puzzle)||puzzle==='numbers'
  const deep=blend(look.bottom,'#05060c',light(look.bottom)>.25?.74:.55),board=word?look.tile:blend(deep,look.tile,.12)
  const readable=(ground:string)=>contrast(look.ink,ground)>=4.5?look.ink:contrast('#ffffff',ground)>=4.5?'#ffffff':'#10121c'
  const neon=look.finish==='neon',ink=visible(look.ink,deep,7),accent=visible(look.accent,deep,4.5),good=visible(look.good,deep,4.5),bad=visible(look.bad,deep,3.6)
  const face=(f:string,own=true)=>neon?{f:blend(f,'#05060c',.72),e:f,t:visible(own?f:look.ink,blend(f,'#05060c',.72),7)}:
    {f,e:look.finish==='paper'?blend(f,'#3a3226',.35):blend(f,look.finish==='glass'?'#ffffff':'#05060c',.38),t:readable(f)}
  const dim=word?blend(look.tile,deep,.55):blend(deep,look.tile,.34)
  const faces={tile:{...face(look.tile,false),...(neon?{e:blend(look.tile,look.ink,.4)}:{})},key:face(word?look.tile:blend(look.tile,deep,.25),false),dim:face(dim,false),good:face(look.good),bad:face(look.bad),accent:face(look.accent),
    near:face(blend(look.tile,look.accent,.45)),part:face('#dba12c')}
  const palette=['#ff6b6b','#ffd166','#2ed3a2','#4dabf7','#b197fc','#ff922b','#f783ac'].map(c=>blend(c,look.accent,.12))
  const mix=puzzle==='blocks'?spec.pieces.map(piece=>visible(piece.color,board,1.6)):palette
  // A light thing stands on a dark tile, so it keeps its own colour.
  const chain=puzzle==='merge'?spec.pieces.map(({color},k)=>{
    const tone=blend(blend(look.tile,look.accent,k/spec.pieces.length*.7),'#05060c',k%2*.12)
    return contrast(color,tone)>=1.7?tone:blend(tone,light(tone)>.2?deep:'#ffffff',.62)
  }):palette
  const ground=(k:number)=>puzzle==='merge'?chain[k]:puzzle==='pairs'?look.tile:board
  const forms=spec.pieces.map((piece,k)=>{
    const own=[...spec.figures,...figureCatalog].find(item=>item.id===piece.figure)
    const a=visible(piece.color,ground(k),1.7)
    return own?{k:'',a,b:piece.trim,rows:trimmed(own.parts.map(readPart),partsFor[puzzle]??20)}:{k:piece.figure,a,b:piece.trim,rows:[]}
  })
  const base=contentFields(spec),count=contentCount(base),name=spec.title+puzzle
  const only:Partial<Record<Puzzle,()=>Record<string,unknown>>>={
    push:()=>({rooms:shareOf(pushLevels,26,name).map(level=>digits(level,'push'))}),
    sort:()=>({stands:shareOf(sortLevels,26,name).map(level=>digits(level,'sort')),abc:[...'abcdefg']}),
    merge:()=>({chain:spec.pieces.length,names:spec.pieces.map(piece=>piece.name),goal:4}),
    blocks:()=>({shapes:shapeData}),
    numbers:()=>({small:shareOf(smallGrids,6,name),grids:shareOf(numberGrids,14,name),abc:[...'abcdefghi123456789']}),
    match:()=>({pieces:spec.pieces.length}),
    pairs:()=>({tuneMoves:spec.tune.moves}),
    mirrors:()=>({bend:[1,0,3,2],dx:[0,1,0,-1],dy:[-1,0,1,0]}),
  }
  const extra=only[puzzle]?.()??{}
  const hearts=Math.max(1,(lives[puzzle]??3)+(puzzle==='guess'?0:spec.level==='easy'?1:spec.level==='hard'?-1:0)+(puzzle==='guess'?0:spec.tune.tries))
  const rounds=puzzle==='merge'?Math.min(spec.rounds,spec.pieces.length-4):spec.rounds
  const colors={top:look.top,bottom:look.bottom,ink,accent,good,bad,deep,dark:blend(deep,'#05060c',.45),pale:'#fff8ec',soft:blend(ink,deep,.32),off:blend(board,readable(board),.42),
    onAccent:readable(accent),shade:'#00000055',panel:`rgba(${rgb(deep).join(',')},0.86)`,veil:`rgba(${rgb(deep).join(',')},0.45)`,board,frame:blend(board,readable(board),.28),
    rule:visible(look.accent,board,2.4),far:blend(look.bottom,look.accent,.12),near:blend(look.bottom,look.good,.16),sun:blend(look.top,'#fff3c4',.6)}
  const fields=(list:Record<string,unknown>)=>Object.entries(list).map(([key,item])=>`s.${key}=${compact(item)};`).join('\n')
  return `${marker}${JSON.stringify(spec).replace(/[\u2028\u2029]/g,' ')}
// Balance. Change these numbers freely.
s.full=${roundTicks(spec)};
s.lives=${hearts};s.most=${hearts};
s.tries=${Math.max(4,Math.min(8,6+(spec.level==='easy'?1:spec.level==='hard'?-1:0)+spec.tune.tries))};
s.hints=${{easy:5,normal:3,hard:2}[spec.level]};
s.tuneMoves=${Math.round(spec.tune.moves*{easy:1.3,normal:1,hard:.86}[spec.level])};
s.tunePoints=${spec.tune.points};
s.limit='${spec.limit}';s.rounds=${rounds};
// Words and colours.
s.title=${quote(spec.title)};
s.goalLine=${compact(folded(spec.objective))};
s.hint=${compact(folded(spec.twist.hint))};
s.w=${compact(wordsFor(spec))};
s.labels={'#hint':s.w.hint,'#undo':s.w.undo,'#again':s.w.again,'#shuffle':s.w.shuffle};
s.look=${compact(colors)};
s.face=${compact(faces)};
s.mix=${compact(mix)};
s.skin=${compact((puzzle==='merge'?chain:palette).map(f=>face(f)))};
// The things on the board.
s.forms=${compact(forms)};
${fields({...base,...extra})}
s.stride=${coprime(count)};
// The run.
s.b=null;s.spots=[];s.marks=[];s.fx=[];s.used=[];s.keep=null;s.did={good:0,miss:0,move:0,round:0};
s.phase=0;s.clock=0;s.round=0;s.turn=0;s.day=0;s.daily=0;s.seed=4711;s.hard=0;s.ready=0;s.deal=0;s.hold=0;s.won=0;s.busy=0;
s.points=0;s.streak=0;s.moves=0;s.stock=1;s.left=s.full;s.shield=0;s.freeze=0;s.twice=0;s.shake=0;s.cur=0;s.keys=0;
s.gx=0;s.gy=0;s.gc=1;s.gr=1;s.cell=40;s.note='';s.noteAt=-99;s.noteColor=s.look.accent;
ownInit();`
}
const start=(id:string)=>'function step_'+id+'(){\n'
export function buildPuzzle(input:PuzzleSpec):CreativeProject{
  const spec=cleanPuzzle(input),kind=kinds[spec.puzzle]
  const salt=1+Math.floor(randomFrom(spec.title+spec.puzzle)()*9000)
  const systems=[
    {id:'play',label:'Rounds, rules and answers',dependsOn:[],code:`s.clock++;
if(s.phase===0)opening();
else if(s.phase===1)playing();
else if(s.phase===2){if(--s.hold<=0){if(s.round>=s.rounds)finish(1);else{s.round++;begin();}}}
else ending();`},
    {id:'own',label:spec.twist.name.replace(/[<>]/g,''),dependsOn:['play'],code:`if(s.phase===1&&s.ready){
  if(s.did.round){s.did.round=0;ownRound();}
  if(s.did.good){s.did.good=0;ownGood();}
  if(s.did.miss){s.did.miss=0;ownMiss();}
  if(s.did.move){s.did.move=0;ownMove();}
  if(s.phase===1)ownStep();
}`},
    {id:'effects',label:'Sparks and short effects',dependsOn:['own'],code:`for(let q of s.fx)q.t++;
if(s.clock%8===0)s.fx=s.fx.filter(q=>q.t<24);
if(s.twice>0)s.twice--;
if(s.shake>0)s.shake--;`},
  ]
  const share=kind.share??`function shareLine(){
  let line='';
  for(let k=1;k<=s.rounds;k++)line+=s.won||k<s.round?'🟩':k===s.round?'🟥':'⬜';
  return line+' '+s.points;
}`
  return sealed({version:1,format:'2d',title:spec.title,objective:spec.objective,
    memory:`Made from the puzzle base: ${spec.puzzle}, limit ${spec.limit}${spec.daily?', with a puzzle of the day':''}. Own mechanic: ${spec.twist.name}. ${spec.twist.hint}`,
    scenes:[],scripts:[
      {id:'init',source:initFile(spec)},
      {id:'update',source:[composition(systems,[{actions:'a;wait 6',field:'s.round',op:'gt',value:0}]),...systems.map(item=>'step_'+item.id+'();')].join('\n')},
      {id:'draw',source:`// Back to front: the background, the board, the readouts and effects.
ground();
if(s.phase===0)titleCard();
else{
  readouts();
  if(s.ready){board();marks();ownDraw();}
  sparks();
  if(s.phase===3)endCard();
}`},
      ...systems.map(item=>({id:item.id,source:start(item.id)+item.code+'\n}'})),
      {id:'twist',source:twistModule(spec)},
      {id:'tools',source:toolsModule()},
      {id:'puzzle',source:kind.rules(spec)},
      {id:'flow',source:flowModule(spec,kind,{daily:Math.min(rounds(spec),dailyRounds(spec)),salt})+'\n'+share},
      ...viewModules(spec,kind),
    ]})
}
const rounds=(spec:PuzzleSpec)=>spec.puzzle==='merge'?Math.min(spec.rounds,spec.pieces.length-4):spec.rounds
export const readPuzzle=(project?:CreativeProject)=>readSpec(project,cleanPuzzle,buildPuzzle)
export const changePuzzle=(project:CreativeProject,spec:PuzzleSpec)=>changeSpec(project,spec,readPuzzle,buildPuzzle,twistModule)
