import type {CreativeProject} from '../../creative/types'
import {blend,changeSpec,choice,compact,composition,contrast,folded,hex,marker,readSpec,record,rows,sealed,visible,whole,words,quote,type Raw} from '../common'
import {cast,decorFigures,flatDecor,intake,intakeTune,intakeTwist,intakeWords,noEvents,ownCalls,palette,round,runState,tidy} from '../kit'
import {everyone,teamState} from '../crew'
import {flatName,sceneryRole} from '../action/figures'
import {platformCatalog,platformNames} from '../platform/shapes'
import {figureFor,intakeMaps,intakeModels} from '../place'
import {flowModule,foesModule,heroModule,questModule,worldModule} from './engine'
import {cleanStoryMap} from './map'
import {twistModule} from './twist'
import {bossActs,edges,effects,events,floors,foeKinds,gifts,hooks,placeKinds,sources,tasks,triggers,uses,views,weapons,wordKeys,wordsFor,type Item,type Quest,type StorySpec} from './types'
import {materials,nameSize,viewModules} from './views'
import {demand,mainQuests,plan,sites} from './world'

export * from './types'
export {ruleHint,twistApi} from './twist'
/** People and animals who stand, from the platform base. */
export const storyNames=platformNames
const ranges={foes:[30,250],work:[25,300],power:[40,300]} as Record<keyof StorySpec['tune'],[number,number]>
export const limits={places:[2,6],people:[1,8],items:[0,10],recipes:[0,4],foes:[0,4],quests:[2,10],line:62,page:3} as const

/** Breaks a text into pages of short lines, because a game cannot measure text. */
export function pages(text:string,width=limits.line,most=limits.page){
  const lines:string[]=[]
  for(const word of text.split(' ')){
    const last=lines.length-1
    if(last>=0&&(lines[last]+' '+word).length<=width)lines[last]+=' '+word
    else lines.push(word)
  }
  return Array.from({length:Math.ceil(lines.length/most)},(_,k)=>lines.slice(k*most,k*most+most))
}
/** Accepts untrusted JSON. Returns a complete game description or says what to change. */
export function cleanStory(value:unknown):StorySpec{
  const o=record(value,'the game')
  if(o.base!=='story')throw Error('Use the story base')
  const {part,common,known}=intake(o,platformNames),hero=record(o.hero,'the hero'),decor=[...common.figures.map(item=>item.id),...decorFigures]
  const list=(value:unknown,[min,max]:readonly [number,number],name:string)=>rows(value,min,max,name)
  const places=list(o.places,limits.places,'places').map((item,k)=>{
    const raw=record(item,'place '+(k+1)),name='place '+(k+1)
    return {name:words(raw.name,24,'the name of '+name),kind:choice(raw.kind,placeKinds,'a shape for '+name),floor:choice(raw.floor,floors,'a ground for '+name),edge:choice(raw.edge,edges,'what surrounds '+name),
      ground:hex(raw.ground,'the ground of '+name),pattern:hex(raw.pattern,'the pattern of '+name),border:hex(raw.border,'the border of '+name),
      decor:rows(raw.decor,3,3,'decorations').map(kind=>choice(kind,decor,'a decoration')) as [string,string,string]}
  })
  const at=(value:unknown,count:number,name:string)=>whole(value,0,count-1,name)
  const people=list(o.people,limits.people,'people').map((item,k)=>{const raw=record(item,'person '+(k+1));return {...part(raw,'person '+(k+1)),place:at(raw.place,places.length,'The place of a person'),says:words(raw.says,130,'what person '+(k+1)+' says')}})
  const foes=list(o.foes,limits.foes,'enemies').map((item,k)=>{const raw=record(item,'enemy '+(k+1));return {...part(raw,'enemy '+(k+1)),place:at(raw.place,places.length,'The place of an enemy'),kind:choice(raw.kind,foeKinds,'how enemy '+(k+1)+' behaves')}})
  const boss=o.boss===null||o.boss===undefined?null:{...part(o.boss,'the boss'),place:at(record(o.boss,'the boss').place,places.length,'The place of the boss'),act:choice(record(o.boss,'the boss').act,bossActs,'what the boss does')}
  const items=list(o.items,limits.items,'things').map((item,k):Item=>{
    const raw=record(item,'thing '+(k+1)),from=choice(raw.from,sources,'where thing '+(k+1)+' comes from'),source=String(raw.source??'')
    return {...part(raw,'thing '+(k+1)),place:at(raw.place,places.length,'The place of a thing'),from,use:choice(raw.use,uses,'what thing '+(k+1)+' does'),
      source:from==='work'?choice(source,known,'a figure that gives thing '+(k+1)):from==='foe'?String(whole(Number(source),0,foes.length-1,'The enemy that drops thing '+(k+1))):'',
      line:typeof raw.line==='string'&&raw.line.trim()?words(raw.line,130,'the note about thing '+(k+1)):''}
  })
  const recipes=list(o.recipes,limits.recipes,'recipes').map(item=>{
    const raw=record(item,'a recipe')
    return {makes:at(raw.makes,items.length,'What a recipe makes'),needs:rows(raw.needs,1,3,'parts of a recipe').map(value=>{const need=record(value,'a part');return {item:at(need.item,items.length,'A part of a recipe'),count:whole(need.count,1,9,'The amount of a part')}})}
  })
  const quests=list(o.quests,limits.quests,'quests').map((item,k):Quest=>{
    const name='quest '+(k+1),raw=record(item,name),task=choice(raw.task,tasks,'a task for '+name)
    const target=task==='bring'?at(raw.target,items.length,'The thing of '+name):task==='meet'?at(raw.target,people.length,'The person of '+name):task==='beat'?whole(raw.target,boss?-1:0,foes.length-1,'The enemy of '+name):0
    const gift=choice(raw.gift,gifts,'a reward for '+name)
    return {title:words(raw.title,34,'the title of '+name),who:at(raw.who,people.length,'The person of '+name),main:raw.main===true,task,target,count:task==='bring'||task==='beat'&&target>=0?whole(raw.count,1,9,'The amount of '+name):1,
      ask:words(raw.ask,240,'what is said for '+name),done:words(raw.done,240,'what is said at the end of '+name),
      options:task==='answer'?rows(raw.options,2,4,'answers for '+name).map(value=>{const one=record(value,'an answer');return {text:words(one.text,46,'an answer'),reply:words(one.reply,130,'the reply to an answer'),good:one.good===true}}):[],
      gift,item:gift==='item'?at(raw.item,items.length,'The reward of '+name):0}
  })
  const spec:StorySpec={
    base:'story',...common,view:choice(o.view,views,'a view'),hearts:whole(o.hearts,1,9,'Hearts'),lives:whole(o.lives,0,9,'Second chances'),
    hero:{...part(o.hero,'the hero'),weapon:choice(hero.weapon,weapons,'a weapon'),act:words(hero.act,16,'the name of the action')},
    pal:o.pal===null||o.pal===undefined?null:part(o.pal,'the companion'),
    places,people,items,recipes,foes,boss,quests,ending:words(o.ending,60,'the last sentence'),
    twist:intakeTwist(o.twist,triggers,effects,hooks),tune:intakeTune(o.tune,ranges),words:intakeWords(o,wordKeys.length),
  }
  const problem=conflict(spec)
  if(problem)throw Error(problem)
  return {...spec,...intakeMaps(o.maps,places.length,(raw,on)=>cleanStoryMap(spec,raw,on)),...intakeModels(o.models)}
}
/** Reasons why a story could not be finished. */
export function conflict(spec:StorySpec):string|undefined{
  const {quests,items,recipes,foes,boss,hero,places,twist:{rule}}=spec,main=mainQuests(spec)
  if(!main.length)return 'A story needs a main quest'
  if(hero.weapon==='none'&&(boss||quests.some(quest=>quest.task==='beat')||items.some(item=>item.from==='foe')))return 'Beating enemies needs a weapon'
  if(boss&&!main.some(k=>quests[k].task==='beat'&&quests[k].target<0))return 'A boss needs a main quest'
  if(boss?.act==='summon'&&!foes.length)return 'A boss that calls helpers needs an enemy'
  if(rule.on==='kill'&&!foes.length&&!boss||rule.on==='hit'&&!foes.length&&!boss)return 'This mechanic needs enemies'
  if(rule.on==='make'&&!recipes.length)return 'A mechanic about making things needs a recipe'
  if(rule.on==='item'&&!items.length)return 'A mechanic about things needs things'
  if(quests.some(quest=>quest.task==='answer'&&!quest.options.some(option=>option.good)))return 'Every question needs a good answer'
  if(quests.some(quest=>quest.task==='meet'&&quest.target===quest.who))return 'Somebody else has to be met'
  if(places.some((_,k)=>k>0&&places.slice(0,k).some(place=>place.name===places[k].name)))return 'Every place needs its own name'
  for(const [k,item] of items.entries()){
    if(item.from==='made'&&!recipes.some(recipe=>recipe.makes===k))return 'Nothing says how to make '+item.name
    if(item.from!=='gift')continue
    // A gift exists once for every quest that gives it, and must be there before it is needed.
    const given=quests.flatMap((quest,n)=>quest.main&&quest.gift==='item'&&quest.item===k?[n]:[]),need=demand(spec,k),first=quests.findIndex(quest=>quest.task==='bring'&&quest.target===k)
    if(need>given.length)return item.name+' is needed more often than it is given'
    if(first>=0&&!given.some(n=>n<first))return item.name+' is needed before somebody gives it'
  }
  // Following the parts of a thing must never lead back to the thing itself.
  const loops=(item:number,seen:number[]):boolean=>seen.includes(item)||items[item].from==='made'&&recipes.filter(recipe=>recipe.makes===item).some(recipe=>recipe.needs.some(need=>loops(need.item,[...seen,item])))
  if(items.some((_,k)=>loops(k,[])))return 'A thing cannot be made of itself'
}

function initFile(spec:StorySpec,crew:number){
  const {places,level,look,people,items,foes,boss,quests,recipes,hero,pal,tune}=spec,flat=spec.view==='2d',w=wordsFor(spec),{toward}=plan(spec),laid=sites(spec)
  const colors=palette(blend(places[0].ground,'#1a2030',.35),look,flat)
  const bodies=cast(spec.figures,[platformCatalog],flat,{},spec),faces=flat?bodies:cast(spec.figures,[platformCatalog],true),icon=(name:string)=>faces.form(flatName(name))
  const dressed=(item:{figure:string;color:string;trim:string})=>({form:bodies.form(figureFor(spec,flat)(item)),a:item.color,b:item.trim,i:icon(item.figure)})
  const shown=(color:string)=>visible(color,colors.deep,4.6)
  const said=(text:string)=>pages(text)
  // What stands around a place outside its field.
  const rim=(k:number)=>{
    const {edge,decor}=places[k]
    if(edge!=='trees'&&edge!=='rocks')return -1
    const kind=decor.find(kind=>edge==='trees'?sceneryRole(kind).green||/tree|pine|spruce|oak|palm|cypress|bush|bamboo|cactus/.test(kind):/rock|boulder|crag|cliff/.test(kind))??(edge==='trees'?'tree':'rock')
    return bodies.form(flat?flatDecor(kind):kind)
  }
  const siteRows=laid.map((site,k)=>{
    const place=places[k],{gates}=site,wall=place.edge==='wall',dark=blend(place.border,'#05060c',.45)
    // The walls beside every gate, for 3D: middle x and z, width, depth, height.
    const walls=flat?[]:([[site.w+.15,0,2],[0,-.15,1],[-.15,0,2],[0,site.h+.15,1]] as const).flatMap(([wx,wz,along],side)=>{
      const long=along===1?site.w:site.h,gate=gates.find(g=>g[5]===side),cut=gate?gate[along===1?0:1]:-9,high=side===3?.3:wall?side===1?2.6:1.5:.35
      return (gate?[[0,cut-1.25],[cut+1.25,long]]:[[0,long]]).filter(([a,b])=>b-a>.2).map(([a,b])=>along===1?[round((a+b)/2),wz,round(b-a+(side===1?.3:0)),.3,high]:[wx,round((a+b)/2),.3,round(b-a),high])
    })
    return {n:site.name,w:site.w,h:site.h,f:floors.indexOf(place.floor),e:edges.indexOf(place.edge),k:place.kind==='road'||place.kind==='hall'?1:0,g:place.ground,p:place.pattern,b:place.border,d:dark,o:blend(place.ground,'#05060c',.5),
      c:contrast(blend(place.border,'#ffffff',.2),place.border)>1.3?blend(place.border,'#ffffff',.2):blend(place.border,'#ffffff',.4),l:blend(place.ground,place.pattern,.45),m:materials[place.floor],rim:rim(k),
      gates,walls,props:site.props.map(([kind,...rest])=>[bodies.form(String(kind)),...rest]),folk:site.folk,things:site.things.map(item=>[...item,0]),wells:site.wells.map(item=>[...item,0,3,0]),dens:site.dens.map(item=>[...item,0,0])}
  })
  const body=`{x:0,y:0,vx:0,vy:0,ang:1.57,face:1,walk:0,hp:${spec.hearts},max:${spec.hearts},safe:0,guard:0,fast:0,cool:0,swing:0,might:0}`
  const how=w.move.length+Math.max(w.act.length,hero.act.length)+w.bag.length+w.own.length+30
  return `${marker}${JSON.stringify(spec).replace(/[\u2028\u2029]/g,' ')}
// Balance. Change these numbers freely.
s.speed=0.135;s.lives=${spec.lives};s.toil=${Math.max(1,Math.round(2*tune.work/100))};s.force=${round(tune.power/100)};
s.pace=${round({easy:.8,normal:1,hard:1.15}[level]*(1+(tune.foes/100-1)*.4),3)};s.foeHp=${Math.max(1,round({easy:2,normal:3,hard:4}[level]*tune.foes/100*(crew?.8+crew*.2:1),1))};s.bossHp=${Math.max(3,Math.round({easy:9,normal:13,hard:18}[level]*tune.foes/100*(crew?.5+crew*.5:1)))};
// Words and colours.
s.title=${quote(spec.title)};
s.goalLine=${compact(folded(spec.objective))};
s.hint=${compact(folded(spec.twist.hint))};
s.ending=${quote(spec.ending)};s.bagName=${quote(w.bag.charAt(0).toUpperCase()+w.bag.slice(1))};
s.w=${compact(w)};s.howSize=${Math.min(17,Math.floor(650/how/.54))};
s.look=${compact(colors)};
// Bodies. s.forms are drawn in the world${flat?'':', s.icons in the readouts'}.
@forms@
s.hero=${compact(dressed(hero))};s.palBody=${compact(pal&&dressed(pal))};
// People, things, enemies. A text is a list of pages, a page is a list of lines.
s.people=[
${people.map(item=>compact({n:item.name,...dressed(item),c:shown(item.color),says:said(item.says)[0]})).join(',\n')}
];
s.items=[
${items.map((item,k)=>compact({n:item.name,...dressed(item),c:shown(item.color),use:uses.indexOf(item.use),from:sources.indexOf(item.from),of:item.from==='foe'?Number(item.source):-1,many:demand(spec,k)>1||item.from==='work'||item.from==='foe',
    place:item.from==='foe'?foes[Number(item.source)].place:item.place,line:item.line?said(item.line)[0]:[],src:item.from==='work'?bodies.form(item.source):0,sa:item.from==='work'?blend(item.color,places[item.place].pattern,.35):item.color})).join(',\n')}
];
s.kinds=${compact(foes.map(item=>({n:item.name,...dressed(item),kind:foeKinds.indexOf(item.kind)})))};
s.chief=${compact(boss&&{n:boss.name,...dressed(boss)})};
s.recipes=${compact(recipes.map(({makes,needs})=>({makes,needs:needs.map(({item,count})=>[item,count])})))};
// The story. task: 0 bring, 1 beat, 2 meet, 3 answer. gift: 1 heart, 2 power, 3 speed, 4 a thing.
s.quests=[
${quests.map(item=>compact({n:item.title,z:nameSize(item.title),who:item.who,main:item.main,task:tasks.indexOf(item.task),to:item.target,need:item.count,ask:said(item.ask),done:said(item.done),
    opts:item.options.map(({text,reply,good})=>({t:text,reply:said(reply)[0],good})),gift:gifts.indexOf(item.gift),item:item.item})).join(',\n')}
];
s.line=${compact(mainQuests(spec))};
// The places. A gate is [x, y, place, main quests before it opens, gate there, side]. A prop is [body, x, y, foot, size, colour, turn].
s.sites=[
${siteRows.map(item=>compact(item)).join(',\n')}
];
// The next place on the way from one place to another.
s.way=${compact(places.map((_,from)=>places.map((_,to)=>toward(from,to))))};
// The run.
${runState}
s.p=${body};
s.pal=${pal?'{x:0,y:0,face:1}':'null'};s.goal={on:0,make:-1,want:-1,place:0,x:0,y:0,ax:0,ay:0,text:''};
s.q=${compact(quests.map(()=>0))};s.qn=${compact(quests.map(()=>0))};s.bag=${compact(items.map(()=>0))};s.know=${compact(items.map(()=>0))};s.read=${compact(items.map(()=>0))};s.met=${compact(people.map(()=>0))};
${flat?'':'s.yaw=0;'}s.done=0;s.falls=0;s.wrong=0;s.path=0;s.ticks=0;s.gate=0;s.to=0;s.toGate=0;s.slow=0;s.pull=0;s.fleet=1;s.talk=null;s.menu=null;s.here=0;s.did=${noEvents(events)};
${crew?teamState(crew,body,['s.hero.a','s.hero.b'],{menu:'null',cx:'0',cy:'0',by:'-1',shake:'0',push:'0',did:noEvents(events),tw:'null'})+'\n':''}enter(0,-1);
${crew?everyone('ownInit();'):'ownInit();'}`.replace('@forms@',()=>`s.forms=${compact(bodies.forms())};${flat?'':`\ns.icons=${compact(faces.forms())};`}`)
}
const start=(id:string)=>'function step_'+id+'(){\n'
/** `crew` builds the version for the players of a room. It is never saved. */
export function buildStory(input:StorySpec,crew=0):CreativeProject{
  const spec=cleanStory(input)
  const own=`${crew?'if(s.menu||s.p.out)continue;\n  ':''}let d=s.did;
  ${ownCalls(events)}
  ownStep();
  s.push=0;`
  const systems=[
    {id:'play',label:'Places, people, quests and the bag',dependsOn:[],code:`s.clock++;
fade();
if(s.phase===0)opening();
else if(s.phase===1)playing();
else ending();
watch();`},
    {id:'own',label:spec.twist.name.replace(/[<>]/g,''),dependsOn:['play'],code:`if(s.phase===1&&s.gate<=0&&!s.talk${crew?'':'&&!s.menu'}){
  ${crew?everyone(own):own}
}`},
  ]
  return sealed({version:1,format:spec.view,title:spec.title,objective:spec.objective,
    memory:`Made from the story base: ${spec.places.length} places, ${spec.people.length} people, ${spec.quests.length} quests. Own mechanic: ${spec.twist.name}. ${spec.twist.hint}`,
    scenes:[],scripts:[{id:'init',source:initFile(spec,crew)},
      {id:'update',source:[composition(systems,[{actions:'a;wait 6',field:'s.phase',op:'gt',value:0}]),...systems.map(item=>'step_'+item.id+'();')].join('\n')},
      {id:'draw',source:'// Back to front: the ground, everything on it, the readouts.\nground();\nscene();\npanel();'},
      ...tidy([...systems.map(item=>({id:item.id,source:start(item.id)+item.code+'\n}'})),
        {id:'twist',source:twistModule(spec)},
        {id:'world',source:worldModule(spec,crew)},{id:'hero',source:heroModule(spec,crew)},...spec.foes.length||spec.boss?[{id:'enemies',source:foesModule(spec,crew)}]:[{id:'enemies',source:calm}],{id:'story',source:questModule(spec,crew)},{id:'flow',source:flowModule(spec,crew)},...viewModules(spec,crew)])]})
}
/** A story without enemies keeps the names that its own code may call. */
const calm=`// Nobody fights in this story.
function closest(x,y,range){return null;}
function wound(f,n,push){}
function pulse(range){spark(1,s.p.x,s.p.y,range,s.look.accent,20);}`
export const readStory=(project?:CreativeProject)=>readSpec(project,cleanStory,buildStory)
export const changeStory=(project:CreativeProject,spec:StorySpec)=>changeSpec(project,spec,readStory,buildStory,twistModule)
export type {Raw}
