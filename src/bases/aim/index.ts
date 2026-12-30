import type {CreativeProject} from '../../creative/types'
import {blend,changeSpec,choice,compact,composition,folded,hex,marker,quote,readSpec,record,rows,sealed,visible,whole,words} from '../common'
import {cast,intake,intakeTune,intakeTwist,intakeWords,noEvents,ownCalls,palette,runState,decorFigures,tidy} from '../kit'
import {flowModule,physicsModule,worldModule} from './engine'
import {aimCatalog,aimNames} from './shapes'
import {cleanStageMap} from './map'
import {chosenBody,figureFor,intakeMaps,intakeModels} from '../place'
import {stageOf} from './stages'
import {twistModule} from './twist'
import {acts,effects,events,fitting,floors,goals,hazards,hooks,mostCount,triggers,upright,useful,views,wordKeys,wordsFor,type AimSpec} from './types'
import {howLength,rolls,viewModules} from './views'

export * from './types'
export {ruleHint,twistApi} from './twist'
export {aimNames}
const ranges={size:[60,180],moves:[0,250],time:[40,400],sight:[0,300]} as Record<keyof AimSpec['tune'],[number,number]>

/** Accepts untrusted JSON. Returns a complete game description or says what to change. */
export function cleanAim(value:unknown):AimSpec{
  const o=record(value,'the game')
  if(o.base!=='aim')throw Error('Use the aim base')
  const {part,common}=intake(o,aimNames),world=record(o.world,'the world'),rival=o.rival===null||o.rival===undefined?null:part(o.rival,'the rival')
  const spec:AimSpec={
    base:'aim',...common,view:choice(o.view,views,'a view'),goal:choice(o.goal,goals,'a goal'),
    levels:whole(o.levels,1,5,'Stages'),shots:whole(o.shots,1,20,'Throws'),count:whole(o.count,1,20,'What a stage asks for'),hearts:whole(o.hearts,1,9,'Tries'),
    world:{floor:choice(world.floor,floors,'a ground'),ground:hex(world.ground,'the ground'),top:hex(world.top,'the edge'),pattern:hex(world.pattern,'the pattern'),wall:hex(world.wall,'the walls'),
      decor:rows(world.decor,3,3,'decorations').map(kind=>choice(kind,decorFigures,'a decoration')) as [string,string,string]},
    hero:part(o.hero,'the player'),
    balls:rows(o.balls,1,4,'balls').map((item,k)=>({...part(item,'ball '+(k+1)),act:choice(record(item,'a ball').act,acts,'what ball '+(k+1)+' does')})),
    marks:rows(o.marks,1,4,'targets').map((item,k)=>part(item,'target '+(k+1))),rival,
    hazards:rows(o.hazards,0,8,'obstacles').map(item=>choice(item,hazards,'an obstacle')),
    twist:intakeTwist(o.twist,triggers,effects,hooks),tune:intakeTune(o.tune,ranges),words:intakeWords(o,wordKeys.length),
  }
  const problem=conflict(spec)
  if(problem)throw Error(problem)
  return {...spec,...intakeMaps(o.maps,spec.levels,(raw,on)=>cleanStageMap(spec,raw,on)),...intakeModels(o.models)}
}
/** Choices that do not work together. */
export function conflict(spec:AimSpec):string|undefined{
  const {goal,count,shots,hazards,balls,rival}=spec
  if(rival&&goal!=='slide')return 'A rival needs stones that slide to a circle'
  const odd=hazards.find(name=>!fitting[goal].includes(name))
  if(odd)return `There is no ${odd} in this kind of game`
  if(new Set(hazards).size!==hazards.length)return 'Name every obstacle once'
  const act=balls.find(item=>!useful[goal].includes(item.act))
  if(act)return `A ball cannot ${act.act} in this kind of game`
  if(goal!=='golf'&&count>mostCount[goal])return `A stage can ask for ${mostCount[goal]} at most`
  if((goal==='hoop'||goal==='targets')&&shots<count)return 'Give at least as many throws as hits are needed'
  if(goal==='slide'&&!rival&&count>shots*3)return 'So many points need more stones'
}

function initFile(spec:AimSpec){
  const {world,look,goal,level,tune}=spec,flat=spec.view==='2d',w=wordsFor(spec),up=upright(spec)
  const wall=visible(world.wall,world.ground,1.3),stone=blend(blend(world.wall,'#8d93a1',.7),'#20222c',.12)
  const colors={...palette(world.ground,look,flat),pattern:world.pattern,top:visible(world.top,world.ground,1.2),wall,wall2:blend(wall,'#05060c',.35),wood:wall,wood2:blend(wall,'#ffffff',.35),
    rock:stone,rock2:blend(stone,'#ffffff',.3),glass:blend(world.wall,'#cfefff',.72),steel:blend(world.ground,'#c8d2e0',.72),dust:blend(world.top,'#ffffff',.5),
    sand:'#e6cf95',sand2:'#c4a868',water:'#2f8fd0',ice:'#cdeefb'}
  const {form,forms}=cast(spec.figures,[aimCatalog],flat,{},spec),dressed=(item:{figure:string;color:string;trim:string})=>({form:form(figureFor(spec,flat)(item)),a:item.color,b:item.trim,round:rolls(item.figure)&&(flat||!chosenBody(spec,item.figure))?1:0})
  const hero=dressed(spec.hero),kit=spec.balls.map(item=>({...dressed(item),act:item.act})),targets=spec.marks.map(dressed),foe=spec.rival&&dressed(spec.rival)
  const stages=Array.from({length:spec.levels},(_,k)=>stageOf(spec,k))
  return `${marker}${JSON.stringify(spec).replace(/[\u2028\u2029]/g,' ')}
// Balance. Change these numbers freely.
s.hp=${spec.hearts};s.most=${spec.hearts};s.view9=${Math.max(1,Math.round({easy:15,normal:11,hard:7}[level]*(up?1:1.3)*tune.sight/100))};
// Words and colours.
s.title=${quote(spec.title)};
s.goalLine=${compact(folded(spec.objective))};
s.hint=${compact(folded(spec.twist.hint))};
s.w=${compact(w)};s.howSize=${Math.min(17,Math.floor(650/howLength(spec,w)/.54))};
s.look=${compact(colors)};
// Bodies.
s.forms=${compact(forms())};
s.hero=${compact(hero)};
s.kit=${compact(kit)};
s.targets=${compact(targets)};
s.foe=${compact(foe)};
// The stages. A wall is [kind, x, y, half width, half height, path x, path y, speed, phase].
s.stages=[
${stages.map(item=>compact(item)).join(',\n')}
];
// The run.
${runState}
s.gate=0;s.skip=0;s.slow=0;s.pull=0;s.grow=0;s.see=0;s.mid=${up?306:0};s.jolt=0;s.gx=0;s.gy=0;${upright(spec)?'':`s.yaw=${goal==='slide'||goal==='pins'?'-PI/2':'0'};`}
s.did=${noEvents(events)};${goal==='topple'?'\ns.land=rigidBody(12,2,80,4,0);s.land.friction=0.8;':'\ns.land=0;'}
enter(0);
ownInit();`
}
const start=(id:string)=>'function step_'+id+'(){\n'
export function buildAim(input:AimSpec):CreativeProject{
  const spec=cleanAim(input)
  const systems=[
    {id:'play',label:'Aiming, throwing and stages',dependsOn:[],code:`s.clock++;
fade();
if(s.phase===0)opening();
else if(s.phase===1)playing();
else ending();
watch();`},
    {id:'own',label:spec.twist.name.replace(/[<>]/g,''),dependsOn:['play'],code:`if(s.phase===1&&s.gate<=0){
  let d=s.did;
  ${ownCalls(events)}
  ownStep();
  s.push=0;
}`},
  ]
  return sealed({version:1,format:spec.view,title:spec.title,objective:spec.objective,
    memory:`Made from the aim base: ${spec.goal}, ${spec.levels} stages, ${spec.shots} throws each. Own mechanic: ${spec.twist.name}. ${spec.twist.hint}`,
    scenes:[],scripts:[{id:'init',source:initFile(spec)},
      {id:'update',source:[composition(systems,[{actions:'a;wait 6',field:'s.phase',op:'gt',value:0}]),...systems.map(item=>'step_'+item.id+'();')].join('\n')},
      {id:'draw',source:'// Back to front: the field, everything on it, the readouts.\nground();\nscene();\npanel();'},
      ...tidy([...systems.map(item=>({id:item.id,source:start(item.id)+item.code+'\n}'})),
        {id:'twist',source:twistModule(spec)},
        {id:'world',source:worldModule(spec)},{id:'physics',source:physicsModule(spec)},{id:'flow',source:flowModule(spec)},...viewModules(spec)])]})
}
export const readAim=(project?:CreativeProject)=>readSpec(project,cleanAim,buildAim)
export const changeAim=(project:CreativeProject,spec:AimSpec)=>changeSpec(project,spec,readAim,buildAim,twistModule)
