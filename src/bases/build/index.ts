import {backdropKinds,spriteKinds} from '../../creative/free/api'
import type {CreativeProject} from '../../creative/types'
import {figureCatalog,figureNames as actionNames,flatDecor,flatName,libraryBody,libraryFigures,libraryNature,ownFigures,readPart,sceneryFigures,spriteFigures} from '../action/figures'
import {deepen} from '../action/index'
import {blend,changeSpec,choice,codeLines,compact,composition,contrast,folded,hex,light,marker,quote,readSpec,record,rgb,rows,sealed,visible,whole,words} from '../common'
import {fights,flowModule,foesModule,toolsModule,worksModule} from './engine'
import {cleanGroundMap} from './map'
import {cols,layout} from './maps'
import {intakeMaps,intakeModels,chosenBody} from '../place'
import {buildingCatalog,buildingNames} from './shapes'
import {twistModule} from './twist'
import {armed,bossActs,defaultTune,effects,finishes,floors,foeKinds,foeStats,goals,hooks,levels,locales,powers,roles,shapes,trades,triggers,tuneKeys,views,wordKeys,wordsFor,
  type Building,type BuildSpec,type FoeKind,type Role} from './types'
import {cardStep,nameSizes,viewModules} from './views'

export * from './types'
export {ruleHint,twistApi} from './twist'
export {fights} from './engine'
export const figureNames=[...buildingNames,...actionNames]
export {sceneryFigures}
export const hookLimits={lines:60,chars:2400}
const ranges:Record<keyof typeof defaultTune,[number,number]>={foeHealth:[25,400],foeCount:[25,300],foeSpeed:[40,250],damage:[25,400],income:[25,400],target:[20,400],time:[40,400],core:[25,500]}

/** Accepts untrusted JSON. Returns a complete game description or says what to change. */
export function cleanBuild(value:unknown):BuildSpec{
  const o=record(value,'the game')
  if(o.base!=='build')throw Error('Use the building base')
  const figures=ownFigures(o.figures)
  if(figures.some(item=>buildingNames.includes(item.id)))throw Error('Name own figures with names that no other figure uses')
  const known=[...figures.map(item=>item.id),...figureNames,...spriteFigures,...libraryFigures]
  const part=(raw:Record<string,unknown>,name:string)=>({name:words(raw.name,20,'the name of '+name),figure:choice(raw.figure,known,'a figure for '+name),
    color:hex(raw.color,name),trim:hex(raw.trim,'the trim of '+name)})
  const map=record(o.map,'the map'),look=record(o.look,'the look'),twist=record(o.twist,'the own mechanic'),rule=record(twist.rule,'the rule of the own mechanic'),tune=record(o.tune,'the balance')
  const goods=rows(o.goods,1,4,'goods').map((item,k)=>{const raw=record(item,'good '+(k+1));return {name:words(raw.name,14,'the name of good '+(k+1)),color:hex(raw.color,'good '+(k+1))}})
  const list=rows(o.buildings,3,8,'buildings'),decor=rows(map.decor,2,2,'decorations').map(kind=>choice(kind,[...spriteFigures,...libraryNature],'a decoration')) as [string,string]
  const buildings=list.map((item,k):Building=>{
    const raw=record(item,'building '+(k+1)),name='building '+(k+1)
    return {...part(raw,name),role:choice(raw.role,roles,'a role for '+name),price:whole(raw.price,1,3,'The price of '+name),
      makes:whole(raw.makes,-1,goods.length-1,'What '+name+' makes'),needs:whole(raw.needs,-1,goods.length-1,'What '+name+' needs'),near:whole(raw.near,-1,list.length-1,'What '+name+' stands beside')}
  })
  const foes=rows(o.foes,0,6,'enemy types').map((item,k)=>{const raw=record(item,'enemy '+(k+1));return {...part(raw,'enemy '+(k+1)),kind:choice(raw.kind,foeKinds,'a kind for enemy '+(k+1))}})
  const locale=choice(o.locale,locales,'a language')
  const spec:BuildSpec={
    base:'build',title:words(o.title,46,'Title'),objective:words(o.objective,110,'The goal'),locale,view:choice(o.view,views,'a view'),goal:choice(o.goal,goals,'a goal'),
    waves:whole(o.waves,0,15,'Waves'),minutes:whole(o.minutes,2,12,'Minutes'),level:choice(o.level,levels,'a difficulty'),
    map:{shape:choice(map.shape,shapes,'a map'),floor:choice(map.floor,floors,'a ground'),ground:hex(map.ground,'the ground'),pattern:hex(map.pattern,'the pattern'),path:hex(map.path,'the way'),
      decor,richName:words(map.richName,18,'the name of the rich ground'),rich:hex(map.rich,'the rich ground')},
    look:{ink:hex(look.ink,'the text'),accent:hex(look.accent,'the accent'),good:hex(look.good,'help'),danger:hex(look.danger,'danger'),
      finish:choice(look.finish,finishes,'a finish'),backdrop:choice(look.backdrop,backdropKinds,'a backdrop'),music:choice(look.music,['calm','drive','battle'],'the music')},
    goods,core:part(record(o.core,'the core'),'the core'),buildings,foes,
    boss:o.boss===null||o.boss===undefined?null:{...part(record(o.boss,'the boss'),'the boss'),act:choice(record(o.boss,'the boss').act,bossActs,'what the boss does')},
    figures,
    twist:{name:words(twist.name,26,'the name of the own mechanic'),hint:words(twist.hint,90,'one line about the own mechanic'),
      rule:{on:choice(rule.on,triggers,'a cause'),every:whole(rule.every,1,60,'The amount of the cause'),effect:choice(rule.effect,effects,'an effect')},
      code:codeLines(twist.code,hooks,hookLimits)},
    tune:Object.fromEntries(tuneKeys.map(key=>[key,whole(tune[key]??defaultTune[key],...ranges[key],key)])) as BuildSpec['tune'],
    words:locale==='custom'?rows(o.words,wordKeys.length,wordKeys.length,'interface words').map(v=>words(v,110,'the interface words')):[],
  }
  const problem=conflict(spec)
  if(problem)throw Error(problem)
  return {...spec,...intakeMaps(o.maps,1,(raw,on)=>cleanGroundMap(spec,raw,on)),...intakeModels(o.models)}
}
/** Choices that do not work together. */
export function conflict(spec:BuildSpec):string|undefined{
  const {buildings,goods,goal,waves,foes,map}=spec,roles=buildings.map(item=>item.role)
  if(goal==='waves'&&!waves)return 'A game about waves needs at least one wave'
  if(waves&&!foes.length)return 'Describe the enemies of the waves'
  if(!waves&&(foes.length||spec.boss))return 'Enemies need waves'
  if((map.shape==='none')!==!waves)return 'Use the map none exactly when there are no waves'
  if(waves&&!roles.some(role=>armed(role)&&role!=='trap'))return 'Waves need a building that shoots'
  if(foes.some(foe=>foe.kind==='flyer')&&!roles.some(role=>armed(role)&&role!=='trap'&&role!=='cannon'))return 'Flying enemies need a building that reaches them'
  if(!waves&&roles.some(armed))return 'Without enemies no building may shoot'
  if(goal==='people'&&!roles.includes('home'))return 'Residents need a building with the role home'
  if(goal==='stock'&&!buildings.some(item=>item.makes===goods.length-1&&item.role!=='home'))return 'Some building must make the last good'
  if(goal==='stock'&&goods.length<2)return 'A game about stock needs a good besides the money'
  const made=new Set([0]),left=[...buildings]
  for(const item of buildings){
    if(!trades(item.role)&&(item.makes>=0||item.needs>=0))return 'Only maker, works and home make or need goods'
    if((item.role==='maker'||item.role==='works')&&item.makes<0)return 'Say what each maker and works makes'
    if(item.role==='maker'&&item.needs>=0)return 'A maker needs nothing'
    if(item.role==='works'&&item.needs<0)return 'A works needs a good'
    if(item.role==='home'&&item.makes>=0)return 'A home makes residents, not goods'
    if(item.needs===0)return 'No building may need the money itself'
    if(item.needs>=0&&item.needs===item.makes)return 'A building cannot need what it makes'
  }
  for(let round=0;round<8;round++)for(const item of left)if(trades(item.role)&&item.makes>=0&&(item.needs<0||made.has(item.needs)))made.add(item.makes)
  const missing=buildings.find(item=>item.needs>=0&&!made.has(item.needs))
  if(missing)return 'Nothing makes what '+missing.name+' needs'
  if(goods.some((_,k)=>k&&!made.has(k)))return 'Some building must make every good'
}
const foeOrder:FoeKind[]=['walker','runner','swarm','flyer','shield','brute','splitter','healer','ghost']

function initFile(spec:BuildSpec){
  const {map,look,goal,level}=spec,plan=layout(spec),flat=spec.view==='2d',fight=fights(spec)
  const deep=light(map.ground)>.25?blend(map.ground,'#05060c',.76):blend(map.ground,'#05060c',.6)
  const ink=visible(look.ink,deep,7),accent=visible(look.accent,deep,4.5),good=visible(look.good,deep,4.5),danger=visible(look.danger,deep,3.6)
  const readable=(ground:string)=>contrast('#ffffff',ground)>=4.5?'#ffffff':'#10121c'
  const plate=blend(map.ground,light(map.ground)>.2?'#05060c':'#ffffff',.3)
  const path=contrast(map.path,map.ground)>=1.25?map.path:visible(map.path,map.ground,1.3)
  const colors={ground:map.ground,pattern:map.pattern,path,edge:blend(path,'#05060c',.42),grid:blend(map.ground,'#05060c',.16),plate,rich:visible(map.rich,map.ground,1.7),richDark:blend(map.rich,map.ground,.6),
    ink,accent,good,danger,deep,dark:blend(deep,'#05060c',.5),pale:'#fff8ec',soft:blend(ink,deep,.3),off:blend(plate,'#8a8f99',.6),panel:flat?blend(deep,'#ffffff',.07):`rgba(${rgb(blend(deep,'#05060c',.2)).join(',')},0.9)`,
    onAccent:readable(accent),onGood:readable(good)}
  const used:string[]=[],form=(name:string)=>{const at=used.indexOf(name);return at<0?used.push(name)-1:at}
  const goods=spec.goods.map(item=>({name:item.name,c:visible(item.color,deep,3)}))
  const w=wordsFor(spec),strength=[.72,1,1.36],dear=[.75,1,1.32]
  const kinds=spec.buildings.map((item,k)=>{
    const base=powers[item.role],power=Math.round(base.damage*strength[item.price-1]*10)/10,info:[string,string][]=[]
    if(item.makes>=0)info.push([w.income+' '+goods[item.makes].name,goods[item.makes].c])
    if(item.role==='home')info.push([w.people,good])
    if(item.needs>=0)info.push([w.needs+' '+goods[item.needs].name,goods[item.needs].c])
    if(armed(item.role))info.push(['⚔ '+Math.round(power*(item.role==='beam'?30:30/base.rest)*10)/10,''],['◎ '+base.range,''])
    if(item.near>=0&&item.near!==k)info.push([w.boost+' '+spec.buildings[item.near].name,''])
    return {name:item.name,role:item.role,cost:Math.round(base.cost*dear[item.price-1]/5)*5,range:base.range,power,
      rest:trades(item.role)?Math.round(base.rest/dear[item.price-1]):base.rest,trade:trades(item.role)?1:0,makes:Math.max(0,item.makes),needs:item.needs,near:item.near,
      form:form(item.figure),a:visible(item.color,plate,1.5),b:item.trim,info:info.slice(0,3)}
  })
  const foes=[...spec.foes].sort((a,b)=>foeOrder.indexOf(a.kind)-foeOrder.indexOf(b.kind)).map(item=>{
    const base=foeStats[item.kind]
    return {name:item.name,kind:item.kind,hp:base.hp,speed:base.speed,size:base.size,bite:base.bite,pay:base.pay,many:base.many,form:form(item.figure),a:visible(item.color,path,1.6),b:item.trim}
  })
  const boss=spec.boss&&{name:spec.boss.name,kind:'boss',hp:430+spec.waves*34,speed:.5,size:.58,bite:8,pay:60,many:1,form:form(spec.boss.figure),a:visible(spec.boss.color,path,1.6),b:spec.boss.trim}
  const home={form:form(spec.core.figure),a:visible(spec.core.color,map.ground,1.5),b:spec.core.trim}
  const catalog=[...spec.figures,...buildingCatalog,...figureCatalog]
  const forms=used.map(id=>{
    const mine=spec.figures.some(item=>item.id===id),lib=flat||mine?0:libraryBody(id),name=mine||catalog.some(item=>item.id===id)?id:flatName(id)
    const own=catalog.find(item=>item.id===name)
    // The list below the map shows a detailed model as a drawing.
    const chosen=flat?undefined:chosenBody(spec,id)
    if(chosen||lib)return {k:chosen?.k??id,lib:chosen?.lib??lib,turn:false,rows:own?.parts.map(readPart)??[]}
    if(!own)return {k:name,turn:false,rows:[]}
    const parts=own.parts.map(readPart)
    return {k:'',turn:own.turn,rows:flat?parts:deepen(parts,own.turn)}
  })
  // The ways as straight pieces, so they cost few drawing commands.
  const roads:number[][]=[]
  if(map.shape!=='open')for(const way of plan.ways){
    let from=[way[0],way[1]]
    for(let k=2;k<way.length;k+=2){
      const turn=k+2>=way.length||(way[k+2]-way[k]!==way[k]-way[k-2])||(way[k+3]-way[k+1]!==way[k+1]-way[k-1])
      if(!turn)continue
      const piece=[from[0]+.5,from[1]+.5,way[k]+.5,way[k+1]+.5]
      if(!roads.some(road=>road.join()===piece.join()))roads.push(piece)
      from=[way[k],way[k+1]]
    }
  }
  if(!flat)for(const road of roads)for(const at of [0,1])road[at]=Math.max(.5,Math.min(at?8.5:14.5,road[at]))
  const at=(k:number)=>[k%cols+.5,Math.floor(k/cols)+.5]
  const lodes=plan.cells.flatMap((cell,k)=>cell===3?[at(k)]:[])
  const {decor}=plan
  const ease={easy:.78,normal:1,hard:1.2}[level],purse={easy:190,normal:160,hard:140}[level]+(fight?0:60)
  const life=Math.max(1,Math.round({easy:25,normal:20,hard:15}[level]*spec.tune.core/100))
  const target=Math.max(3,Math.round(spec.minutes*(goal==='people'?fight?8:16:fight?10:28)*{easy:.75,normal:1,hard:1.2}[level]*spec.tune.target/100))
  return `${marker}${JSON.stringify(spec).replace(/[\u2028\u2029]/g,' ')}
// Balance. Change these numbers freely.
s.foeHealth=${Math.round(ease*spec.tune.foeHealth)/100};s.foeCount=${spec.tune.foeCount/100};s.foeSpeed=${spec.tune.foeSpeed/100};
s.damage=${spec.tune.damage/100};s.income=${spec.tune.income/100};
s.life=${life};s.most=${life};s.target=${target};s.left=${Math.round(spec.minutes*18*spec.tune.time)};s.waves=${spec.waves};
// Words and colours.
s.title=${quote(spec.title)};
s.goalLine=${compact(folded(spec.objective))};
s.hint=${compact(folded(spec.twist.hint))};
s.w=${compact(w)};
s.look=${compact(colors)};
// Goods, buildings and enemies.
s.goods=${compact(goods)};s.have=${compact(goods.map((_,k)=>k?4:purse))};
s.forms=${compact(forms)};${flat?'':`s.flat=${compact(forms.map((item,k)=>item.k&&spriteKinds.includes(item.k)?item.k:item.lib&&spriteKinds.includes(flatName(used[k]))?flatName(used[k]):''))};`}
s.kinds=${compact(kinds)};
s.sizes=${compact(nameSizes(spec))};s.step=${cardStep(spec)};s.riseSize=${Math.min(15,Math.floor(150/(w.upgrade.length+5)/.56))};
s.breeds=${compact(foes)};
s.chief=${boss?compact(boss):'null'};
s.home=${compact(home)};
// The map. grid: 0 free, 1 way, 2 scenery, 3 rich ground, 4 core.
s.grid=${compact(plan.cells)};
s.ways=${compact(plan.ways)};s.gates=${compact(plan.gates)};s.core=${plan.core};
s.roads=${compact(roads)};s.lodes=${compact(lodes)};s.decor=${compact(decor)};
s.at=[];for(let k=0;k<${plan.cells.length};k++)s.at.push(-1);
// The run.
s.built=[];s.foes=[];s.shells=[];s.fallen=[];s.fx=[];s.queue=[];s.coming=[];s.did={kill:0,leak:0,build:0,upgrade:0,wave:0,make:0};s.flow=null;
s.phase=0;s.clock=0;s.seed=4711;s.wave=0;s.break=${fight?goal==='waves'?600:Math.round(spec.minutes*1800/(spec.waves+1)):0};s.hush=0;s.hold=0;s.won=0;s.points=0;s.shake=0;s.ids=0;s.room=34;
s.sel=-1;s.card=0;s.cur=${7+4*cols};s.keys=0;s.push9=0;s.push=0;s.px=-1;s.py=-1;s.folk=0;s.count=0;s.kills=0;s.lastX=7.5;s.lastY=4.5;
s.rich=0;s.sale=0;s.boost=0;s.bounty=0;s.note='';s.noteAt=-99;s.noteColor=s.look.accent;${flat?'':'s.eye={x:2.15,y:17.02,z:9.87};'}
settle();${map.shape==='open'?'s.flow=routes(-1);':''}${fight?'s.coming=plan(1);':''}
ownInit();`
}
const start=(id:string)=>'function step_'+id+'(){\n'
export function buildBuild(input:BuildSpec):CreativeProject{
  const spec=cleanBuild(input),fight=fights(spec),works=worksModule(spec),shells=works.includes('function shellsFly')
  const news=[...([['kill',4],['leak',3],['build',2],['wave',1],['make',4]] as const).map(([key,most])=>
    `for(let k=0;k<${most}&&d.${key}>0;k++){d.${key}--;own${key[0].toUpperCase()+key.slice(1)}();}`),
    ...(spec.twist.rule.on==='upgrade'&&!spec.twist.code?['if(d.upgrade>0){d.upgrade--;s.tw.n++;}']:[])].join('\n  ')
  const systems=[
    {id:'play',label:'Choosing, building and waves',dependsOn:[],code:`s.clock++;
for(let q of s.fx)q.t++;
if(s.clock%6===0)s.fx=s.fx.filter(q=>q.t<q.n);
if(s.shake>0)s.shake--;
if(s.sale>0)s.sale--;
if(s.bounty>0)s.bounty--;
if(s.boost>0)s.boost--;
if(s.phase===0)opening();
else if(s.phase===1)playing();
else ending();`},
    {id:'works',label:'Buildings, goods and towers',dependsOn:['play'],code:`if(s.phase===1){
  buildings();${shells?'\n  shellsFly();':''}
}`},
    ...(fight?[{id:'enemies',label:'Enemies on their way',dependsOn:['works'],code:'if(s.phase===1)march();'}]:[]),
    {id:'own',label:spec.twist.name.replace(/[<>]/g,''),dependsOn:[fight?'enemies':'works'],code:`if(s.phase===1){
  let d=s.did;
  ${news}
  ownStep();
  s.push=0;
}`},
  ]
  return sealed({version:1,format:spec.view,title:spec.title,objective:spec.objective,
    memory:`Made from the building base: goal ${spec.goal}, map ${spec.map.shape}, ${spec.waves} waves. Own mechanic: ${spec.twist.name}. ${spec.twist.hint}`,
    scenes:[],scripts:[
      {id:'init',source:initFile(spec)},
      {id:'update',source:[composition(systems,[{actions:'a;wait 6',field:'s.phase',op:'gt',value:0}]),...systems.map(item=>'step_'+item.id+'();')].join('\n')},
      {id:'draw',source:'// Back to front: the map, everything on it, the readouts.\nground();\nif(s.phase>0)scene();\npanel();'},
      ...systems.map(item=>({id:item.id,source:start(item.id)+item.code+'\n}'})),
      {id:'twist',source:twistModule(spec)},
      {id:'tools',source:toolsModule(spec)},
      ...(fight?[{id:'foes',source:foesModule(spec)}]:[]),
      {id:'buildings_',source:works},
      {id:'flow',source:flowModule(spec)},
      ...viewModules(spec),
    // No empty lines from parts that a game does not use.
    ].map(({id,source})=>({id,source:source.replace(/[ \t]+$/gm,'').replace(/\n{2,}/g,'\n').trim()}))})
}
export const readBuild=(project?:CreativeProject)=>readSpec(project,cleanBuild,buildBuild)
export const changeBuild=(project:CreativeProject,spec:BuildSpec)=>changeSpec(project,spec,readBuild,buildBuild,twistModule)
export type {Role}
