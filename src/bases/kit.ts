import {amount} from './amounts'
import {backdropKinds} from '../creative/free/api'
import type {Dial} from '../creative/free/tuning'
import type {CreativeProject} from '../creative/types'
import {figureCatalog,figureNames as actionNames,flatDecor,flatName,hasFront,libraryBody,libraryFigures,libraryScenery,ownFigures,readPart,sceneryFigures,spriteFigures} from './action/figures'
import {deepen} from './action/index'
import type {Figure} from './action/types'
import {flatFigure,solidFigure} from './action/views'
import {chosenBody,type WithModels} from './place'
import {blend,choice,codeLines,contrast,hex,light,quote,record,rgb,rows,visible,whole,words,type Raw} from './common'

// Shared by the race, platform and aim bases: the parts of a description that
// every game has, readable colours, bodies, effects, cards and the one
// mechanic that belongs to a single game.
export const finishes=['soft','flat','neon','paper'] as const
export const locales=['en','ro','es','fr','de','custom'] as const
export const levels=['easy','normal','hard'] as const
export const moods=['calm','drive','battle'] as const
export type Locale=typeof locales[number]
export type Level=typeof levels[number]
export type Part={name:string;figure:string;color:string;trim:string}
export type Look={ink:string;accent:string;good:string;danger:string;finish:typeof finishes[number];backdrop:string;music:typeof moods[number]}
export type Twist<T extends string=string,E extends string=string,H extends string=string>={name:string;hint:string;rule:{on:T;every:number;effect:E};code:Record<H,string[]>|null}
export type Common={title:string;objective:string;locale:Locale;level:Level;look:Look;figures:Figure[];words:string[]}
export const hookLimits={lines:60,chars:2400}

/** Reads the parts that all descriptions share. `extra` are the figures that a base adds. */
export function intake(o:Raw,extra:readonly string[]){
  const figures=ownFigures(o.figures)
  if(figures.some(item=>extra.includes(item.id)))throw Error('Name own figures with names that no other figure uses')
  const known=[...figures.map(item=>item.id),...extra,...actionNames,...spriteFigures,...libraryFigures]
  const look=record(o.look,'the look')
  return {
    known,
    part(value:unknown,name:string):Part{
      const raw=record(value,name)
      return {name:words(raw.name,20,'the name of '+name),figure:choice(raw.figure,known,'a figure for '+name),color:hex(raw.color,name),trim:hex(raw.trim,'the trim of '+name)}
    },
    common:{
      title:words(o.title,46,'Title'),objective:words(o.objective,110,'The goal'),locale:choice(o.locale,locales,'a language'),level:choice(o.level,levels,'a difficulty'),
      look:{ink:hex(look.ink,'the text'),accent:hex(look.accent,'the accent'),good:hex(look.good,'help'),danger:hex(look.danger,'danger'),
        finish:choice(look.finish,finishes,'a finish'),backdrop:choice(look.backdrop,backdropKinds,'a backdrop'),music:choice(look.music,moods,'the music')},
      figures,
    } satisfies Omit<Common,'words'>,
  }
}
export function intakeTwist<T extends string,E extends string,H extends string>(value:unknown,triggers:readonly T[],effects:readonly E[],hooks:readonly H[]):Twist<T,E,H>{
  const twist=record(value,'the own mechanic'),rule=record(twist.rule,'the rule of the own mechanic')
  return {name:words(twist.name,26,'the name of the own mechanic'),hint:words(twist.hint,90,'one line about the own mechanic'),
    rule:{on:choice(rule.on,triggers,'a cause'),every:whole(rule.every,1,60,'The amount of the cause'),effect:choice(rule.effect,effects,'an effect')},
    code:codeLines(twist.code,hooks,hookLimits)}
}
export const intakeWords=(o:Raw,count:number)=>o.locale==='custom'?rows(o.words,count,count,'interface words').map(v=>words(v,110,'the interface words')):[]
export function intakeTune<K extends string>(value:unknown,ranges:Record<K,[number,number]>):Record<K,number>{
  const tune=record(value,'the balance')
  return Object.fromEntries(Object.entries<[number,number]>(ranges).map(([key,[min,max]])=>[key,whole(tune[key]??100,min,max,key)])) as Record<K,number>
}
export const wordBook=<K extends string>(keys:readonly K[],table:Record<string,string>)=>({locale,words}:{locale:Locale;words:string[]})=>{
  const list=locale==='custom'?words:table[locale].split('|')
  return Object.fromEntries(keys.map((key,k)=>[key,list[k]])) as Record<K,string>
}

/** The colours of a game: as chosen, and adjusted only where something could not be read. */
export function palette(ground:string,look:Look,flat:boolean){
  const deep=light(ground)>.25?blend(ground,'#05060c',.76):blend(ground,'#05060c',.6)
  const ink=visible(look.ink,deep,7),accent=visible(look.accent,deep,4.5),good=visible(look.good,deep,4.5),danger=visible(look.danger,deep,3.6)
  const readable=(color:string)=>contrast('#ffffff',color)>=4.5?'#ffffff':'#10121c'
  return {ground,ink,accent,good,danger,deep,dark:blend(deep,'#05060c',.5),pale:'#fff8ec',soft:blend(ink,deep,.3),
    panel:flat?`rgba(${rgb(blend(deep,'#05060c',.2)).join(',')},0.86)`:`rgba(${rgb(blend(deep,'#05060c',.2)).join(',')},0.9)`,onAccent:readable(accent),onGood:readable(good)}
}

/** A body in space: what it is made of, seen from behind. x right, y up, z back, all from -1 to 1. */
export type Solid=Record<string,string[]>
const solidShapes={box:6,ball:4,wheel:5,nose:5,post:5} as const,inks=['body','trim','dark','light']
export function readSolid(line:string):(number|string)[]{
  const list=line.split(' '),shape=list[0] as keyof typeof solidShapes,count=solidShapes[shape],color=inks.indexOf(list[1+count])
  return [Object.keys(solidShapes).indexOf(shape),color<0?list[1+count]:color,...list.slice(1,1+count).map(Number)]
}
/** Collects the figures that a game uses and gives each a place in s.forms. */
export function cast(own:Figure[],catalogs:Figure[][],flat:boolean,solids:Solid={},chosen:WithModels={}){
  const used:string[]=[],catalog=[...own,...catalogs.flat(),...figureCatalog]
  return {
    form(name:string){const at=used.indexOf(name);return at<0?used.push(name)-1:at},
    forms:()=>used.map(name=>{
      const model=flat?undefined:chosenBody(chosen,name)
      if(model)return {...model,turn:false,rows:[],s:[]}
      const mine=own.some(item=>item.id===name),lib=flat||mine?0:libraryBody(name)
      if(lib)return {k:name,lib,turn:false,rows:[],s:[]}
      if(!mine&&!catalog.some(item=>item.id===name))name=flatName(name)
      const found=catalog.find(item=>item.id===name)
      if(!found)return {k:name,turn:false,rows:[],s:[]}
      const parts=found.parts.map(readPart),solid=flat||own.includes(found)?undefined:solids[name]
      return {k:'',turn:found.turn,rows:flat?parts:solid?[]:deepen(parts,found.turn),s:solid?.map(readSolid)??[]}
    }),
  }
}

/** Chance, messages, effects and points. Every base starts with these. */
export const toolSource=`function luck(){
  s.seed=s.seed*16807%2147483647;
  return s.seed/2147483647;
}
function dice(n){return min(n-1,floor(luck()*n));}
function note(words,color){s.note=words;s.noteAt=s.clock;s.noteColor=color||s.look.accent;}
// k: 0 burst, 1 ring, 2 text, 3 bolt to (r,q), 4 smoke
function spark(k,x,y,r,c,n,q){
  if(s.fx.length>34)s.fx.shift();
  s.fx.push({k:k,x:x,y:y,r:r,c:c,n:n||16,t:0,q:q||0});
}
function fade(){
  for(let q of s.fx)q.t++;
  if(s.clock%6===0)s.fx=s.fx.filter(q=>q.t<q.n);
  if(s.shake>0)s.shake--;
}
function gain(n,x,y){
  s.points+=n;score(max(0,floor(s.points)));
  if(x!==undefined)spark(2,x,y,'+'+n,s.look.accent,28);
}
function finish(won){
  if(s.phase===2)return;
  s.phase=2;s.won=won;s.hold=won?75:85;
  if(won)s.points+=200;
  score(max(0,floor(s.points)));sound(won?'win':'alarm');
}
function ending(){
  if(--s.hold<=0){if(s.won)win();else lose();}
}`
export const runState="s.phase=0;s.clock=0;s.seed=4711;s.fx=[];s.points=0;s.shake=0;s.won=0;s.hold=0;s.push=0;s.note='';s.noteAt=-99;s.noteColor=s.look.accent;"

export type Plane='floor'|'wall'
/**
 * The drawing tools in 2D and in 3D. Places are in units of the game. In 2D
 * the base gives seenX(x,y), seenY(x,y) and seenA(angle). In 3D the ground of
 * a game is the floor, or a wall that the player looks at from the side.
 */
export function bodySource({flat,plane,zoom,finish,room=20}:{flat:boolean;plane:Plane;zoom:number;finish:Look['finish'];room?:number}){
  if(flat)return `${flatFigure}// room is how many parts may be drawn, so a full field stays fast.
function stand(form,x,y,r,a,b,face,head,flash,room,lift){
  let u=seenX(x,y),v=seenY(x,y),e=r*${zoom},h=(lift||0)*${zoom};
  if(u<-70||u>1030||v<-70||v>610)return;
  room=room||${room};
  ${finish==='neon'?"circle(u,v-h,e*1.6,a+'26');":plane==='wall'?'':"circle(u+e*0.12+h*0.3,v+(form.turn?e*0.18:e*0.86),e*(form.turn?0.98:0.72),'#00000030');"}
  if(form.k){sprite(form.k,u,v-h,e*2.7,flash?'#ffffff':a,form.turn?seenA(head)+PI/2:0);return;}
  ${finish==='paper'?'if(room>5)figure(form.rows,u,v-h,e*1.2,a,b,face,seenA(head),form.turn,0,2.5,room);':''}figure(form.rows,u,v-h,e*1.2,a,b,face,seenA(head),form.turn,flash,0,room);
}
function disc(x,y,r,color){circle(seenX(x,y),seenY(x,y),r*${zoom},color);}
function orb(x,y,r,color,lift){let v=seenY(x,y)-(lift||0)*${zoom};circle(seenX(x,y),v,r*${zoom},color);circle(seenX(x,y)-r*${zoom*.3},v-r*${zoom*.35},r*${zoom*.28},'#ffffffaa');}
function ring(x,y,r,color){
  let u=seenX(x,y),v=seenY(x,y),e=r*${zoom},n=e>70?20:10;
  for(let k=0;k<n;k++)line(u+cos(k*6.283/n)*e,v+sin(k*6.283/n)*e,u+cos((k+0.7)*6.283/n)*e,v+sin((k+0.7)*6.283/n)*e,color,3);
}
function beam(x1,y1,x2,y2,color,width){line(seenX(x1,y1),seenY(x1,y1),seenX(x2,y2),seenY(x2,y2),color,width||4);}
function tag(words,x,y,size,color){text(words,clamp(seenX(x,y),50,910),clamp(seenY(x,y),90,520),size||20,color||s.look.ink);}
function splash(x,y,age,color,r,n){burst(seenX(x,y),seenY(x,y),age,color,r*${zoom},n);}`
  const at=(x:string,y:string,h:string)=>plane==='floor'?`${x},${h},${y}`:`(${x})*${zoom},-(${y})*${zoom},${h}`
  const size=(r:string)=>plane==='floor'?r:`${r}*${zoom}`
  const rim=(a:string,r:string,h:string)=>plane==='floor'?at(`x+cos(${a})*${r}`,`y+sin(${a})*${r}`,h):`(x+cos(${a})*${r})*${zoom},-(y+sin(${a})*${r})*${zoom},${h}`
  return `${plane==='floor'?solidFigure:''}// A body that always faces the camera. yaw is where the camera stands.
function upright(rows,x,y,z,r,a,b,face,yaw,flash,room){
  let t=time*9+x,c=cos(yaw),n=sin(yaw);
  for(let j=0;j<rows.length&&j<room;j++){
    let q=rows[j],m=q[1],mx=0,my=0,g=1,k=q[0],e=q[q.length-1]*r;
    let ink=flash?'#ffffff':q[2]===0?a:q[2]===1?b:q[2]===2?s.look.deep:q[2]===3?s.look.pale:q[2];
    if(m===1)my=sin(t*0.5)*0.07;
    else if(m===2)my=sin(t*1.7)*0.13;
    else if(m===3){mx=cos(t*2)*0.09;my=sin(t*2)*0.09;}
    else if(m===4)g=1+sin(t*0.7)*0.08;
    else if(m===5)my=sin(t+q[3]*6)*0.13;
    let px=(q[3]+mx)*face,py=q[4]+my;
    if(k===3){px=q[3]*face;py=q[4];}
    let u=x+px*r*c+e*n,v=y-py*r,w=z-px*r*n+e*c;
    if(k===0)sphere(u,v,w,q[5]*r*g,ink);
    else if(k===1)box(u,v,w,q[5]*r,q[6]*r,min(q[5],q[6])*r*0.8,ink,yaw);
    else if(k===3){let qx=(q[5]+mx)*face*r,qy=(q[6]+my)*r;line(u,v,w,x+qx*c+e*n,y-qy,z-qx*n+e*c,ink,q[7]*r);}
    else{
      let qx=(q[5]+mx)*face,qy=q[6]+my,sx=(px+qx)/2,sy=(py+qy)/2,wx=(q[7]+mx)*face,wy=q[8]+my,dx=wx-sx,dy=sy-wy,ox=(sx+wx)/2*r;
      cone(x+ox*c+e*n,y-(sy+wy)/2*r,z-ox*n+e*c,hypot(qx-px,qy-py)/2*r,hypot(dx,dy)*r,ink,yaw,0,-atan2(dx,dy));
    }
  }
}
// A body with a front, built from boxes, wheels and balls.
function solid(rows,x,y,z,r,yaw,a,b,flash){
  let c=cos(yaw),n=sin(yaw);
  for(let q of rows){
    let ink=flash?'#ffffff':q[1]===0?a:q[1]===1?b:q[1]===2?'#20222c':q[1]===3?s.look.pale:q[1];
    let u=x+(q[2]*c+q[4]*n)*r,v=y+q[3]*r,w=z+(q[4]*c-q[2]*n)*r;
    if(q[0]===0)box(u,v,w,q[5]*r,q[6]*r,q[7]*r,ink,yaw);
    else if(q[0]===1)sphere(u,v,w,q[5]*r,ink);
    else if(q[0]===2)cylinder(u,v,w,q[5]*r,q[6]*r,ink,yaw,0,PI/2);
    else if(q[0]===3)cone(u,v,w,q[5]*r,q[6]*r,ink,yaw,-PI/2,0);
    else cylinder(u,v,w,q[5]*r,q[6]*r,ink);
  }
}
// room is how many parts may be drawn, so a full field stays fast.
function stand(form,x,y,r,a,b,face,head,flash,room,lift){
  let h=lift||0;
  room=room||${room};
${plane==='floor'?`  cylinder(x,0.09,y,r*0.95,0.02,s.look.deep);
  if(form.lib){model(form.k,x,h+r*1.25,y,r*2.5,a,form.lib===2?s.yaw+PI:-(head+PI/2),flash?'hit':'');return;}
  if(form.k){model(form.k,x,h+r*1.05,y,r*2.1,flash?'#ffffff':a,form.k==='car'||form.k==='ship'||form.k==='boat'?-(head+PI/2):s.yaw);return;}
  if(form.s.length){solid(form.s,x,h,y,r,-(head+PI/2),a,b,flash);return;}
  if(form.turn)figure(form.rows,x,y,r*1.15,a,b,face,head,1,flash,h+r*0.45,room);
  else upright(form.rows,x,h+r*1.1,y,r*1.1,a,b,face,s.yaw,flash,room);`:
`  if(form.lib){model(form.k,(x)*${zoom},r*${.15*zoom}-(y)*${zoom},0,r*${2.3*zoom},a,form.lib===2?PI:face<0?2.07:-2.07,flash?'hit':'');return;}
  if(form.k){model(form.k,${at('x','y','0')},r*${2.1*zoom},flash?'#ffffff':a,face<0?0.5:-0.5);return;}
  upright(form.rows,${at('x','y','h')},r*${1.15*zoom},a,b,face,0,flash,room);`}
}
function disc(x,y,r,color){cylinder(${at('x','y',plane==='floor'?'0.12':'-0.3')},${size('r')},0.05,color${plane==='floor'?'':',0,PI/2,0'});}
function orb(x,y,r,color,lift){sphere(${plane==='floor'?'x,(lift||0)+r,y':`${at('x','y','lift||0')}`},${size('r')},color);}
function ring(x,y,r,color){
  let n=r${plane==='floor'?'':'*'+zoom}>3?20:10;
  for(let k=0;k<n;k++)line(${rim('k*6.283/n','r',plane==='floor'?'0.2':'0.4')},${rim('(k+0.7)*6.283/n','r',plane==='floor'?'0.2':'0.4')},color,0.1);
}
function beam(x1,y1,x2,y2,color,width){if(abs(x1-x2)+abs(y1-y2)>${plane==='floor'?.05:2})line(${at('x1','y1',plane==='floor'?'0.6':'0.3')},${at('x2','y2',plane==='floor'?'0.6':'0.3')},color,(width||4)*0.03);}
function tag(words,x,y,size,color){worldLabel(words,${at('x','y',plane==='floor'?'2.6':'0.8')},size||20,color||s.look.ink);}
function splash(x,y,age,color,r,n){burst3D(${at('x','y',plane==='floor'?'0.7':'0.5')},age,color,${size('r')},n);}`
}
/** Effects, the title card, messages and the end card. */
export const cardSource=(spec:{title:string;twist:{name:string}},how:string)=>{
  const fit=(length:number,room:number,most:number)=>Math.min(most,Math.floor(room/Math.max(1,length)/.56))
  return `function sparks(){
  for(let q of s.fx){
    let a=q.t/q.n;
    if(a>=1)continue;
    if(q.k===1)ring(q.x,q.y,q.r*(0.3+0.7*a),q.c);
    else if(q.k===2)tag(q.r,q.x,q.y,20+4*sin(a*3.1),q.c);
    else if(q.k===3)beam(q.x,q.y,q.r,q.q,q.c,7*(1-a)+1);
    else if(q.k===4)disc(q.x,q.y,q.r*(0.5+a),q.c);
    else splash(q.x,q.y,a,q.c,q.r,q.n>24?14:8);
  }
}
function toast(y){
  let l=s.look,age=s.clock-s.noteAt;
  if(age<56&&s.note){
    let w=min(560,s.note.length*13+44),v=age<5?y-26+age*5:y;
    rect(480-w/2,v-20,w,40,l.panel,16);text(s.note,480,v+1,min(22,(w-24)/(s.note.length*0.56)),s.noteColor);
  }
}
// The title stands over the first picture of the game.
function titleCard(){
  let l=s.look;
  rect(130,24,700,78,l.accent,28);rect(134,28,692,70,l.deep,25);
  text(s.title,480,64,${fit(spec.title.length,640,42)},l.accent);
  rect(130,312,700,212,l.accent,28);rect(134,316,692,204,l.deep,25);
  lines(s.goalLine,343,20,l.ink);
  text(${quote(spec.twist.name)},480,383,19,l.good);
  lines(s.hint,412,15,l.ink);
  rect(340,437,280,44,l.accent,22);text(s.w.start,480,460,23,l.onAccent);
  text(${how},480,503,s.howSize,l.soft);
}
function lines(list,y,size,color){
  for(let k=0;k<list.length;k++)text(list[k],480,y+(k-(list.length-1)/2)*(size+5),size,color);
}
function endCard(more){
  let l=s.look,c=s.won?l.good:l.danger;
  rect(256,176,448,170,c,28);rect(260,180,440,162,l.deep,25);
  text(s.won?s.w.won:s.w.lost,480,222,40,c);
  if(more)text(more,480,270,22,l.ink);
  text(floor(s.points)+'',480,310,28,l.accent);
}
// A small meter with its name.
function gauge(x,y,w,part,words,color,ready){
  let l=s.look;
  text(words,x,y,15,ready?color:l.soft,'left');
  rect(x,y+11,w,9,l.dark,4);rect(x,y+11,max(6,w*clamp(part,0,1)),9,ready&&s.clock%16<8?l.ink:color,4);
}`
}

const upper=(name:string)=>name[0].toUpperCase()+name.slice(1)
/** Calls the mechanic for what happened since the last tick, so its code never runs in the middle of a rule. */
export const ownCalls=(events:readonly string[])=>events.map(key=>`for(let k=0;k<3&&d.${key}>0;k++){d.${key}--;own${upper(key)}();}`).join('\n  ')
export const noEvents=(events:readonly string[])=>'{'+events.map(key=>key+':0').join(',')+'}'
/** The mechanic that belongs to one game only, or its simple rule when there is no code or it does not run. */
export function ownModule(twist:Twist,events:readonly string[],results:Record<string,string>){
  const {name,hint,rule:{on,every,effect},code}=twist,indent=(lines:string[]=[])=>lines.map(line=>'  '+line).join('\n')
  const head='// '+(name+'. '+hint).replace(/[\r\n]+/g,' ')+'\n// s.tw is its own memory. s.tw.fill (0 to 1) shows on the meter.\n'
  const memory='s.tw={fill:0,n:0,on:0};'
  if(code)return head+[`function ownInit(){\n  ${memory}\n  let t=s.tw;\n${indent(code.init)}\n}`,
    ...['step',...events,'draw'].map(key=>`function own${upper(key)}(){\n  let t=s.tw;\n${indent(code[key])}\n}`)].join('\n')
  const timed=on==='time'||on==='button',ticks=every*30
  return head+`function ownInit(){
  ${memory}
}
function ownStep(){
  let t=s.tw,go=0;
  ${timed?`if(t.n<${ticks})t.n++;\n  t.fill=t.n/${ticks};\n  if(t.n>=${ticks}${on==='button'?'&&s.push':''}){t.n=0;go=1;}`:
    `t.fill=min(1,t.n/${every});\n  if(t.n>=${every}){t.n-=${every};go=1;}`}
  if(go){
    note(${quote(name)});
    ${results[effect]}
    sound('power');
  }
}
${events.map(id=>`function own${upper(id)}(){${on===id?'\n  s.tw.n++;\n':''}}`).join('\n')}
function ownDraw(){}`
}
/** One line that explains a rule. Causes and effects are lists in the order of the names. */
export function ruleLine(twist:Twist,locale:Locale,triggers:readonly string[],effects:readonly string[],say:Record<string,[on:string,effect:string]>){
  const [on,effect]=(say[locale]??say.en).map(list=>list.split('|')),{rule}=twist
  return amount(on[triggers.indexOf(rule.on)],rule.every)+': '+effect[effects.indexOf(rule.effect)]+'.'
}

/** The Balance sliders of a base. They change a description, never a program. */
export function dialsOf<T extends {tune:object}>(options:{
  read:(project:CreativeProject)=>T|undefined
  change:(project:CreativeProject,spec:T)=>CreativeProject
  names:Record<string,string>
  ranges:Record<string,[min:number,max:number,unit:string]>
  offered:(spec:T,key:string)=>boolean
}){
  const {read,change,names,ranges,offered}=options,moved='The available settings changed. Reopen the balance panel.'
  const keys=(spec:T)=>Object.keys(names).filter(key=>offered(spec,key))
  const tuned=(spec:T,key:string)=>Object.hasOwn(spec.tune,key)
  return {
    dials(project:CreativeProject):Dial[]|undefined{
      const spec=read(project)
      return spec&&keys(spec).map(key=>{
        const [min,max,unit]=ranges[key]
        return {key,label:names[key],value:(tuned(spec,key)?spec.tune:spec)[key as never] as number,min,max,step:1,unit}
      })
    },
    apply(project:CreativeProject,edits:ReadonlyMap<string,number>):CreativeProject{
      const before=read(project)
      if(!before)throw Error(moved)
      let spec=before
      for(const [key,value] of edits){
        if(!keys(before).includes(key))throw Error(moved)
        const [min,max]=ranges[key]
        if(!Number.isInteger(value)||value<min||value>max)throw Error(names[key]+' must be between '+min+' and '+max+' in steps of 1.')
        spec=tuned(spec,key)?{...spec,tune:{...spec.tune,[key]:value}}:{...spec,[key]:value}
      }
      if(JSON.stringify(spec)===JSON.stringify(before))throw Error('Change a setting before previewing.')
      return change(project,spec)
    },
  }
}
/** No empty lines from parts that a game does not use. */
export const tidy=(files:{id:string;source:string}[])=>files.map(({id,source})=>({id,source:source.replace(/[ \t]+$/gm,'').replace(/\n{2,}/g,'\n').trim()}))
export const seeded=(text:string)=>{let seed=[...text].reduce((n,c)=>(n*31+c.codePointAt(0)!)%2147483647,7)||7;return ()=>(seed=seed*16807%2147483647)/2147483647}
export const round=(value:number,places=2)=>Math.round(value*10**places)/10**places
/** What may stand beside the way or in the background. */
export const decorFigures=[...spriteFigures,...libraryScenery]
export {figureCatalog,flatDecor,hasFront,spriteFigures}
/** One decoration of a list as [kind, turn] for a flat game or a game in 3D. */
export const decorAt=(kind:string,flat:boolean,turn:number):[string,number]=>[flat?flatDecor(kind):kind,hasFront(kind)?3.14:turn]
const wider=['oak','spruce','palmtree','deadtree','cactus','shrub','tulip','toadstools','boulder','rocks','crystals','logs','haybale','torch','lamppost','signpost','tombstone','fountain','tent','stall','cottage','windmill','watchtower','ruin','column'].filter(kind=>decorFigures.includes(kind))
/** The scenery that a person can add to a map by hand: what the game has already, then more. In a flat game many kinds share a drawing. */
export function sceneryChoices(own:string[],flat:boolean,shown=(kind:string)=>flat?flatDecor(kind):kind):{kind:string;more:boolean}[]{
  const first=[...new Set(own.map(shown))]
  return [...first.map(kind=>({kind,more:false})),...(flat?sceneryFigures:wider).filter(kind=>!first.includes(kind)).map(kind=>({kind,more:true}))]
}
