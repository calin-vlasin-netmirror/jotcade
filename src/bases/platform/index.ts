import type {CreativeProject} from '../../creative/types'
import {blend,changeSpec,choice,compact,composition,folded,hex,marker,quote,readSpec,record,rows,sealed,visible,whole,words} from '../common'
import {cast,intake,intakeTune,intakeTwist,intakeWords,noEvents,ownCalls,palette,round,runState,decorFigures,tidy} from '../kit'
import {everyone,teamState} from '../crew'
import {flowModule,foesModule,heroModule,worldModule} from './engine'
import {figureFor,intakeMaps,intakeModels} from '../place'
import {levelOf} from './levels'
import {cleanPlatformMap} from './route'
import {platformCatalog,platformNames} from './shapes'
import {twistModule} from './twist'
import {acts,bossActs,effects,events,floors,foeKinds,goals,hazards,hooks,leaps,motion,pits,rides,triggers,views,wordKeys,wordsFor,type PlatformSpec} from './types'
import {viewModules} from './views'

export * from './types'
export {ruleHint,twistApi} from './twist'
export {platformNames}
const ranges={foes:[40,200],dangers:[0,200],rise:[25,200],time:[40,400],power:[25,400]} as Record<keyof PlatformSpec['tune'],[number,number]>

/** Accepts untrusted JSON. Returns a complete game description or says what to change. */
export function cleanPlatform(value:unknown):PlatformSpec{
  const o=record(value,'the game')
  if(o.base!=='platform')throw Error('Use the platform base')
  const {part,common}=intake(o,platformNames),world=record(o.world,'the world'),act=record(o.act,'the action')
  const spec:PlatformSpec={
    base:'platform',...common,view:choice(o.view,views,'a view'),goal:choice(o.goal,goals,'a goal'),
    levels:whole(o.levels,1,5,'Levels'),count:whole(o.count,1,30,'The number to collect'),hearts:whole(o.hearts,1,9,'Hearts'),
    world:{floor:choice(world.floor,floors,'a ground'),pit:choice(world.pit,pits,'a depth'),ground:hex(world.ground,'the ground'),top:hex(world.top,'the upper edge'),
      pattern:hex(world.pattern,'the pattern'),pitColor:hex(world.pitColor,'the depth'),decor:rows(world.decor,3,3,'decorations').map(kind=>choice(kind,decorFigures,'a decoration')) as [string,string,string]},
    hero:{...part(o.hero,'the hero'),ride:choice(record(o.hero,'the hero').ride,rides,'how the hero moves')},
    leap:choice(o.leap,leaps,'a jump'),act:{act:choice(act.act,acts,'an action'),name:words(act.name,16,'the name of the action')},
    foes:rows(o.foes,0,4,'enemies').map((item,k)=>({...part(item,'enemy '+(k+1)),kind:choice(record(item,'an enemy').kind,foeKinds,'how enemy '+(k+1)+' behaves')})),
    boss:o.boss===null||o.boss===undefined?null:{...part(o.boss,'the boss'),act:choice(record(o.boss,'the boss').act,bossActs,'what the boss does')},
    hazards:rows(o.hazards,0,6,'dangers').map(item=>choice(item,hazards,'a danger')),
    prize:part(o.prize,'the prize'),door:part(o.door,'the exit'),
    twist:intakeTwist(o.twist,triggers,effects,hooks),tune:intakeTune(o.tune,ranges),words:intakeWords(o,wordKeys.length),
  }
  const problem=conflict(spec)
  if(problem)throw Error(problem)
  return {...spec,...intakeMaps(o.maps,spec.levels,(raw,on)=>cleanPlatformMap(spec,raw,on)),...intakeModels(o.models)}
}
/** Choices that do not work together. */
export function conflict(spec:PlatformSpec):string|undefined{
  const {goal,foes,boss,hazards,act,twist:{rule}}=spec
  if(boss&&goal==='run')return 'An endless run has no boss'
  if(boss?.act==='summon'&&!foes.length)return 'A boss that calls helpers needs an enemy'
  if(new Set(hazards).size!==hazards.length)return 'Name every danger once'
  if(foes.length&&foes.every(item=>item.kind==='spiky')&&act.act==='none')return 'Enemies with spikes need an action, or company without spikes'
  if(rule.on==='kill'&&!foes.length&&!boss)return 'A mechanic about beaten enemies needs enemies'
}

function initFile(spec:PlatformSpec,crew:number){
  const {world,level,look,goal,boss}=spec,flat=spec.view==='2d',w=wordsFor(spec),{speed,jump,fall}=motion(spec)
  const colors={...palette(world.ground,look,flat),pattern:world.pattern,top:visible(world.top,world.ground,1.25),under:blend(world.ground,'#05060c',.5),pit:world.pitColor,glow:blend(world.pitColor,'#ffffff',.45),
    steel:blend(world.ground,'#c8d2e0',.72),far:blend(world.ground,world.pattern,.5)+'55',dust:blend(world.top,'#ffffff',.5)}
  const {form,forms}=cast(spec.figures,[platformCatalog],flat,{},spec),dressed=(item:{figure:string;color:string;trim:string})=>({form:form(figureFor(spec,flat)(item)),a:item.color,b:item.trim})
  const hero=dressed(spec.hero),kinds=spec.foes.map(item=>({...dressed(item),kind:item.kind})),chief=boss&&{...dressed(boss),name:boss.name},prize=dressed(spec.prize),exit=dressed(spec.door)
  const levels=Array.from({length:spec.levels},(_,k)=>levelOf(spec,k))
  const how=w.move.length+w.jump.length+spec.act.name.length+w.own.length+20
  return `${marker}${JSON.stringify(spec).replace(/[\u2028\u2029]/g,' ')}
// Balance. Change these numbers freely.
s.speed=${speed};s.jump=${jump};s.fall=${fall};s.hp=${spec.hearts};s.most=${spec.hearts};s.count=${spec.count};
s.pace=${round({easy:.8,normal:1,hard:1.2}[level]*spec.tune.foes/100,3)};s.quick=${spec.tune.power/100};s.surge=${round({easy:.012,normal:.016,hard:.021}[level]*spec.tune.rise/100,4)};s.bossHp=${Math.round({easy:3,normal:4,hard:5}[level]*(crew?.5+crew*.5:1))};
// Words and colours.
s.title=${quote(spec.title)};
s.goalLine=${compact(folded(spec.objective))};
s.hint=${compact(folded(spec.twist.hint))};
s.w=${compact(w)};s.howSize=${Math.min(17,Math.floor(650/how/.54))};
s.look=${compact(colors)};
s.actName=${quote(spec.act.name)};
// Bodies.
s.forms=${compact(forms())};
s.hero=${compact(hero)};
s.kinds=${compact(kinds)};
s.chiefBody=${compact(chief)};
s.prize=${compact(prize)};s.exit=${compact(exit)};
// The levels. A solid is [kind, x, y, width, height, path x, path y, speed, phase]: 0 block, 1 ledge, 2 crumbling, 3 moving.
s.levels=[
${levels.map(item=>compact(item)).join(',\n')}
];
// The run.
${runState}
s.p=${body};
s.level=0;s.gate=0;s.all=0;s.ticks=0;s.hand=0;s.fuel=1;s.slow=0;s.pull=0;s.mid=225;s.jolt=0;s.chief=null;s.did=${noEvents(events)};${crew?'\n'+teamState(crew,body,['s.hero.a','s.hero.b'],{hp:'s.hp',most:'s.most',speed:'s.speed',jump:'s.jump',quick:'s.quick',fuel:'1',near:'[]',cx:'0',cy:'0',mid:'225',jolt:'0',shake:'0',pull:'0',push:'0',
    did:noEvents(events),tw:'null'}):''}
enter(0);${goal==='climb'?'\ns.cx=10;':''}
${crew?everyone('ownInit();'):'ownInit();'}`
}
const body='{x:0,y:0,vx:0,vy:0,face:1,on:1,ride:-1,wall:0,stun:0,dash:0,swing:0,sprung:0,buffer:0,coyote:0,more:0,fast:0,safe:0,ward:0,run:0}'
const start=(id:string)=>'function step_'+id+'(){\n'
/** `crew` builds the version for the players of a room. It is never saved. */
export function buildPlatform(input:PlatformSpec,crew=0):CreativeProject{
  const spec=cleanPlatform(input)
  const own=`${crew?'if(s.p.out)continue;\n  ':''}let d=s.did;
  ${ownCalls(events)}
  ownStep();
  s.push=0;`
  const systems=[
    {id:'play',label:'Running, jumping, enemies and levels',dependsOn:[],code:`s.clock++;
fade();
if(s.phase===0)opening();
else if(s.phase===1)playing();
else ending();
${crew?everyone('watch();'):'watch();'}`},
    {id:'own',label:spec.twist.name.replace(/[<>]/g,''),dependsOn:['play'],code:`if(s.phase===1&&s.gate<=0){
  ${crew?everyone(own):own}
}`},
  ]
  return sealed({version:1,format:spec.view,title:spec.title,objective:spec.objective,
    memory:`Made from the platform base: goal ${spec.goal}, ${spec.levels} levels, ground ${spec.world.floor}. Own mechanic: ${spec.twist.name}. ${spec.twist.hint}`,
    scenes:[],scripts:[{id:'init',source:initFile(spec,crew)},
      {id:'update',source:[composition(systems,[{actions:'a;wait 6',field:'s.phase',op:'gt',value:0}]),...systems.map(item=>'step_'+item.id+'();')].join('\n')},
      {id:'draw',source:'// Back to front: the ground, everything on it, the readouts.\nground();\nscene();\npanel();'},
      ...tidy([...systems.map(item=>({id:item.id,source:start(item.id)+item.code+'\n}'})),
        {id:'twist',source:twistModule(spec)},
        {id:'world',source:worldModule(spec,crew)},{id:'hero',source:heroModule(spec,crew)},{id:'enemies',source:foesModule(spec,crew)},{id:'flow',source:flowModule(spec,crew)},...viewModules(spec,crew)])]})
}
export const readPlatform=(project?:CreativeProject)=>readSpec(project,cleanPlatform,buildPlatform)
export const changePlatform=(project:CreativeProject,spec:PlatformSpec)=>changeSpec(project,spec,readPlatform,buildPlatform,twistModule)
