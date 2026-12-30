import type {CreativeProject} from '../../creative/types'
import {blend,changeSpec,choice,compact,composition,contrast,folded,hex,light,marker,quote,readSpec,record,rows,visible,whole,words} from '../common'
import {cast,intake,intakeTune,intakeTwist,intakeWords,noEvents,ownCalls,palette,round,runState,seeded,decorFigures,flatDecor,hasFront,tidy} from '../kit'
import {everyone,teamState} from '../crew'
import {jumbled} from '../mix'
import {cupModule,cupOwn,cupState,floorsOf,intakeCup,onRound,pointsOf,roundFile} from './cup'
import {driveModule,flowModule,has,othersModule,powerModule,trackModule} from './engine'
import {vehicleCatalog,vehicleNames,vehicleSolids} from './shapes'
import {spot,trackOf,type Track} from './tracks'
import {twistModule} from './twist'
import {acts,cameras,edges,effects,events,flatCamera,floors,fragile,fuels,goals,hooks,lengths,moves,rides,roads,shapes,styles,triggers,widths,wordKeys,wordsFor,type RaceSpec} from './types'
import {viewModules} from './views'

export * from './types'
export {cupKeys,parts} from './cup'
export {cupApi,ruleHint,twistApi} from './twist'
export {vehicleNames}
const ranges={speed:[50,160],rivals:[40,150],dangers:[0,250],time:[40,400],power:[25,400]} as Record<keyof RaceSpec['tune'],[number,number]>

/** Accepts untrusted JSON. Returns a complete game description or says what to change. */
export function cleanRace(value:unknown):RaceSpec{
  const o=record(value,'the game')
  if(o.base!=='race')throw Error('Use the race base')
  const {part,common}=intake(o,vehicleNames),track=record(o.track,'the track'),pads=record(o.pads,'the pads')
  const spec:RaceSpec={
    base:'race',...common,camera:choice(o.camera,cameras,'a camera'),goal:choice(o.goal,goals,'a goal'),
    laps:whole(o.laps,1,9,'Laps'),place:whole(o.place,1,3,'The place that wins'),count:whole(o.count,1,60,'The number to collect'),hearts:whole(o.hearts,1,9,'Hearts'),
    track:{shape:choice(track.shape,shapes,'a track'),length:choice(track.length,lengths,'a length'),width:choice(track.width,widths,'a width'),edge:choice(track.edge,edges,'an edge'),
      floor:choice(track.floor,floors,'a ground'),road:choice(track.road,roads,'a road'),ground:hex(track.ground,'the ground'),pattern:hex(track.pattern,'the pattern'),
      path:hex(track.path,'the road'),kerb:hex(track.kerb,'the kerb'),decor:rows(track.decor,3,3,'decorations').map(kind=>choice(kind,decorFigures,'a decoration')) as [string,string,string]},
    hero:{...part(o.hero,'the vehicle'),ride:choice(record(o.hero,'the vehicle').ride,rides,'how it drives')},
    rivals:rows(o.rivals,0,7,'rivals').map((item,k)=>({...part(item,'rival '+(k+1)),style:choice(record(item,'a rival').style,styles,'how rival '+(k+1)+' drives')})),
    traffic:rows(o.traffic,0,3,'kinds of traffic').map((item,k)=>({...part(item,'traffic '+(k+1)),move:choice(record(item,'traffic').move,moves,'how traffic '+(k+1)+' moves')})),
    blocks:rows(o.blocks,0,3,'obstacles').map((item,k)=>part(item,'obstacle '+(k+1))),
    prize:o.prize===null||o.prize===undefined?null:part(o.prize,'the prize'),
    pads:{boost:whole(pads.boost,0,3,'Boosts'),slick:whole(pads.slick,0,3,'Slippery spots'),ramp:whole(pads.ramp,0,3,'Ramps')},
    powers:rows(o.powers,1,4,'powers').map((item,k)=>{const raw=record(item,'power '+(k+1));return {act:choice(raw.act,acts,'what power '+(k+1)+' does'),name:words(raw.name,16,'the name of power '+(k+1))}}),
    fuel:choice(o.fuel,fuels,'how the power fills'),
    twist:intakeTwist(o.twist,triggers,effects,hooks),...o.cup===null||o.cup===undefined?{}:{cup:intakeCup(o.cup)},tune:intakeTune(o.tune,ranges),words:intakeWords(o,wordKeys.length),
  }
  const problem=conflict(spec)
  if(problem)throw Error(problem)
  return spec
}
/** Choices that do not work together. */
export function conflict(spec:RaceSpec):string|undefined{
  const {goal,rivals,place,prize,traffic,blocks,fuel,powers,cup}=spec
  if(goal==='race'&&!rivals.length)return 'A race needs at least one rival'
  if(goal==='race'&&place>rivals.length)return 'The place that wins must leave a place that loses'
  if(cup&&goal!=='race')return 'Only races against rivals can make a cup'
  if(goal==='trial'&&rivals.length)return 'A time trial has no rivals'
  if((goal==='collect'||goal==='deliver')&&!prize)return 'Describe what is collected or delivered'
  if(goal==='survive'&&!rivals.length&&!traffic.length&&!blocks.length)return 'A game about survival needs hunters, traffic or obstacles'
  if(fuel==='prize'&&!prize)return 'A power that fills with prizes needs a prize'
  if(fuel!=='box'&&powers.length>1)return 'Only boxes give more than one power'
  if(fuel==='box'&&powers.some(item=>item.act==='drift'))return 'A box cannot give the drift'
}

type Thing={k:string;d:number;o:number;x:number;y:number;a:number;on:number;n:number}
/** What lies on the road and stands beside it. The same title always gives the same track. */
export function layout(spec:RaceSpec,track:Track){
  const random=seeded(spec.title+'things'),{length,width,rows,gap}=track,{pads,blocks,prize,goal,fuel}=spec
  const slots=Math.floor((length-gap*9)/13),free=Array.from({length:slots},(_,k)=>gap*6+k*13),things:Thing[]=[]
  const bend=(d:number)=>[0,1,2].reduce((sum,j)=>sum+Math.abs(rows[(Math.floor(d/gap)+j)%rows.length][3]),0)
  const put=(k:string,d:number,o:number,n=0)=>{const at=spot(track,d,o);things.push({k,d:round(d),o:round(o),x:round(at.x),y:round(at.y),a:round(at.a,3),on:0,n})}
  const take=(straight:boolean)=>{
    if(!free.length)return
    const tries=jumbled(free,random).slice(0,straight?free.length:4)
    const d=straight?tries.sort((a,b)=>bend(a)-bend(b))[Math.floor(random()*Math.min(3,tries.length))]:tries[0]
    free.splice(free.indexOf(d),1)
    return d
  }
  const size={short:.75,medium:1,long:1.35}[spec.track.length],many=(n:number)=>Math.round(n*size)
  const side=(part:number)=>(random()<.5?-1:1)*width*part*(.5+random()*.5)
  for(let n=0;n<many(pads.ramp);n++){const d=take(true);if(d!==undefined)put('ramp',d,side(.2))}
  for(let n=0;n<many(pads.boost*1.4);n++){const d=take(true);if(d!==undefined)put('boost',d,side(.28))}
  if(fuel==='box')for(let n=0;n<many(3);n++){const d=take(false);if(d!==undefined)for(const o of [-.28,0,.28])put('box',d,o*width)}
  if(prize&&goal!=='deliver'){
    const want=goal==='collect'?Math.min(28,Math.max(10,Math.round(spec.count*1.3))):many(12),group=goal==='collect'?2:3
    for(let n=0;n<want;){const d=take(false),o=side(.3);if(d===undefined)break;for(let j=0;j<group&&n<want;j++,n++)put('prize',d+j*4-2,o)}
  }
  const danger=spec.tune.dangers/100*{easy:.7,normal:1,hard:1.3}[spec.level]
  for(let n=0;n<Math.round(many(pads.slick*1.4)*Math.min(1.5,danger));n++){const d=take(false);if(d!==undefined)put('slick',d,side(.28))}
  if(blocks.length)for(let n=0;n<Math.round(many(6)*danger);n++){const d=take(false);if(d===undefined)break;put('block',d,side(.36),n%blocks.length)}
  const clear=(x:number,y:number,room:number)=>rows.every(p=>Math.hypot(p[0]-x,p[1]-y)>width/2+room)
  const decor:{k:string;x:number;y:number;z:number;c:string;r:number}[]=[],flat=flatCamera(spec.camera),signs:number[][]=[]
  const tints=[spec.look.good,spec.look.accent,spec.track.kerb]
  for(let d=0,n=0;d<length&&decor.length<64;d+=8.5)for(const side of [-1,1]){
    n++
    const along=d+random()*7,at=spot(track,along,side*(width/2+4+random()**2*24)),big=random(),turn=random()*6.28,middle=spot(track,along,0),kind=spec.track.decor[n*7%3]
    if(clear(at.x,at.y,3.4))decor.push({k:flat?flatDecor(kind):kind,x:round(at.x,1),y:round(at.y,1),z:flat?Math.round(44+big*34):round(3+big*4.2,1),c:blend(spec.track.pattern,tints[n%3],.35+big*.4),r:round(hasFront(kind)?Math.atan2(at.x-middle.x,at.y-middle.y):turn,1)})
  }
  let last=-99
  if(!flat)for(let k=0;k<rows.length&&signs.length<9;k++){
    const next=[0,1,2,3].reduce((sum,j)=>sum+rows[(k+j)%rows.length][3],0)
    if(Math.abs(next)<.62||k-last<6)continue
    const turn=next>0?1:-1,at=spot(track,(k+3)*gap,-turn*(width/2+2.6))
    if(clear(at.x,at.y,1)){signs.push([round(at.x,1),round(at.y,1),round(rows[k][2],2),turn]);last=k}
  }
  return {things,decor,signs}
}

const dash=(road:RaceSpec['track']['road'],path:string)=>road==='asphalt'?light(path)>.35?blend(path,'#05060c',.35):blend(path,'#ffffff',.6):road==='dirt'||road==='wood'?blend(path,'#05060c',.22):blend(path,'#ffffff',.4)
/** Everything about one track that the first file needs: its colours, what lies there, and where everybody starts. */
function stage(spec:RaceSpec){
  const {track,goal,level,look}=spec,flat=flatCamera(spec.camera),road=trackOf(spec),{things,decor,signs}=layout(spec,road)
  const path=contrast(track.path,track.ground)>=1.3?track.path:visible(track.path,track.ground,1.35),colors={...palette(track.ground,look,flat),
    pattern:track.pattern,path,kerb:visible(track.kerb,path,1.5),edge:blend(path,light(path)>.4?'#05060c':'#ffffff',.3),lane:dash(track.road,path),under:blend(track.ground,'#05060c',.45),
    dust:blend(track.ground,'#ffffff',.35),slick:blend(path,'#05060c',.6),shine:blend(path,look.accent,.5)}
  const danger=spec.tune.dangers/100*{easy:.7,normal:1,hard:1.25}[level]*(goal==='survive'?1:.75),random=seeded(spec.title+'cars')
  const cars=spec.traffic.length?Array.from({length:Math.round(road.length/{narrow:85,normal:62,wide:48}[track.width]*danger)},(_,k)=>{
    const d=round(road.length*.14+(k+random()*.5)*road.length*.84/Math.max(1,Math.round(road.length/{narrow:85,normal:62,wide:48}[track.width]*danger))),n=k%spec.traffic.length
    return {n,d,o:round((spec.traffic[n].move==='against'?-1:1)*road.width*(.14+random()*.18)),t:round(random()*6),x:0,y:0,a:0,off:0}
  }):[]
  const hunt=fragile(spec),rowsAhead=hunt?0:Math.ceil(spec.rivals.length/2),begin=-(5+rowsAhead*5.5)
  const cells=spec.rivals.map((_,k)=>hunt?{run:-(34+k*11),o:round((k%2?1:-1)*road.width*.2)}:{run:-(5+Math.floor(k/2)*5.5),o:round((k%2?1:-1)*road.width*.22)})
  const rivals=cells.map(({run,o},n)=>{const at=spot(road,run,o);return {n,d:run,run,o,to:o,x:round(at.x),y:round(at.y),a:round(at.a,3),v:0,spin:0,slow:0,boost:0,whirl:0,wait:200+n*60,end:0,lead:1}})
  const start=spot(road,begin,0),step=Math.ceil(road.rows.length/36),shown=road.rows.filter((_,k)=>k%step===0)
  const xs=road.rows.map(p=>p[0]),ys=road.rows.map(p=>p[1]),wide=Math.max(...xs)-Math.min(...xs),tall=Math.max(...ys)-Math.min(...ys)
  const mz=round(Math.min(118/wide,84/tall),4),mx=round(877-(Math.max(...xs)+Math.min(...xs))/2*mz,1),my=round(66-(Math.max(...ys)+Math.min(...ys))/2*mz,1)
  return {road,things,decor,signs,path,colors,rivals,start,mx,my,mz,
    cars:cars.map(item=>({...item,...(({x,y})=>({x:round(x),y:round(y)}))(spot(road,item.d,item.o))})),map:shown.flatMap(p=>[round(mx+p[0]*mz,1),round(my+p[1]*mz,1)]),
    // The player, with the way that is still missing to the line.
    player:{x:round(start.x),y:round(start.y),a:round(start.a,3),v:0,vx:0,vy:0,k:((Math.floor(begin/road.gap)%road.rows.length)+road.rows.length)%road.rows.length,o:0,d:round(road.length+begin),run:round(begin),st:0,up:0,air:0,full:1,boost:0,safe:0,
      ward:0,bump:0,slick:0,spin:0,whirl:0,slide:0,fall:0,lost:0,back:0}}
}
/** A further race of the cup, as the garage puts it in place. */
function nextStage(spec:RaceSpec,k:number,floors:readonly string[]){
  const {road,things,decor,signs,colors,rivals,cars,map,mx,my,mz,player}=stage(onRound(spec,spec.cup!.rounds[k],k+2))
  return {look:colors,floor:floors.indexOf(spec.cup!.rounds[k].floor),track:road.rows,gap:road.gap,long:road.length,things,decor,signs,map,mx,my,mz,p:player,rivals,cars}
}
/** The way that is still missing to the line at the start. */
const beginOf=(spec:RaceSpec)=>-(5+(fragile(spec)?0:Math.ceil(spec.rivals.length/2))*5.5)
/** The player at the start of a further race, for the players of a room. */
const fresh=(spec:RaceSpec)=>'let p=s.p;'+Object.entries(stage(spec).player).filter(([name])=>!['x','y','a','k','d','o','run'].includes(name)).map(([name,value])=>`p.${name}=${value};`).join('')
function initFile(spec:RaceSpec,crew:number){
  const {goal,level,hero}=spec,flat=flatCamera(spec.camera),{road,things,decor,signs,path,colors,rivals,start,cars,map,mx,my,mz,player}=stage(spec)
  const {form,forms}=cast(spec.figures,[vehicleCatalog],flat,vehicleSolids),dressed=(item:{figure:string;color:string;trim:string},ground=path)=>({form:form(item.figure),a:visible(item.color,ground,1.5),b:item.trim})
  const w=wordsFor(spec),top=round({grip:.8,slide:.82,heavy:.74,swift:.88}[hero.ride]*spec.tune.speed/100,3)
  const driver={...dressed(hero)}
  const racers=spec.rivals.map((item,k)=>({...dressed(item),name:item.name,style:item.style,fast:round({steady:1,sprinter:.98,rammer:.98,drifter:1,tricky:.98}[item.style]-k*.022,3),
    care:item.style==='drifter'?.95:item.style==='steady'?1.25:1.45,lane:round(k%2?.55-k*.12:-.55+k*.12)}))
  const drivers=spec.traffic.map((item,k)=>({...dressed(item),move:item.move,fast:round(1-k*.14)}))
  // How long a lap takes, for the clock.
  const lap=road.length/(top*30*.86),ease={easy:1.3,normal:1.1,hard:.96}[level],placed=things.filter(item=>item.k==='prize').length
  const seconds=(goal==='trial'?spec.laps*lap*1.2*ease+3:goal==='collect'?Math.max(1,spec.count*1.3/Math.max(1,placed))*lap*1.7*ease+10:lap*.8*ease+16)*spec.tune.time/100
  const how=w.steer.length+w.brake.length+spec.powers[0].name.length+w.own.length+24
  const most=spec.cup?spec.prize?Math.max(3,Math.round(things.filter(item=>item.k==='prize').length*spec.laps*.7)):Math.max(3,pointsOf(spec)[0]):0
  return `${marker}${JSON.stringify(spec).replace(/[\u2028\u2029]/g,' ')}
// Balance. Change these numbers freely.
s.top=${top};s.pace=${round({easy:.9,normal:1.02,hard:1.08}[level]*(goal==='race'?1:goal==='survive'?.91:.83)*spec.tune.rivals/100,3)};s.quick=${spec.tune.power/100};
s.laps=${spec.laps};s.least=${spec.place};s.count=${crew&&goal==='collect'?Math.round(spec.count*(.6+crew*.4)):spec.count};s.hp=${spec.hearts+(crew?1:0)};s.most=${spec.hearts+(crew?1:0)};s.left=${Math.round(seconds*30)};s.extra=${Math.round(lap*.6*ease*30*spec.tune.time/100)};
// Words and colours.
s.title=${quote(spec.title)};
s.goalLine=${compact(folded(spec.objective))};
s.hint=${compact(folded(spec.twist.hint))};
s.w=${compact(w)};s.howSize=${Math.min(17,Math.floor(650/how/.54))};
s.look=${compact(colors)};
s.powers=${compact(spec.powers.map(item=>item.name))};
// Vehicles and things.
s.forms=${'@forms@'};
s.hero=${compact(driver)};
s.racers=${compact(racers)};
s.drivers=${compact(drivers)};
s.blocks=${compact(spec.blocks.map(item=>dressed(item)))};
s.prize=${spec.prize?compact(dressed(spec.prize)):'null'};
// The track: x, y, direction and bend, every s.gap units.
s.track=${compact(road.rows)};
s.gap=${road.gap};s.long=${road.length};s.wide=${road.width};
s.things=${compact(things)};
s.decor=${compact(decor)};s.signs=${compact(signs)};
s.map=${compact(map)};s.mx=${mx};s.my=${my};s.mz=${mz};
// The run.
${runState}
s.p=${compact(player)};
s.rivals=${compact(rivals)};
s.cars=${compact(cars)};
s.shots=[];s.mines=[];s.stop=null;s.fuel=${spec.fuel==='time'?.5:0};s.hold9=-1;s.back=${goal==='collect'?300:500};
s.go=0;s.hand=0;s.ticks=0;s.lap=0;s.done=0;s.got=0;s.at9=0;s.did=${noEvents(events)};
s.eye=${round(start.a,3)};s.cx=${round(start.x)};s.cy=${round(start.y)};s.fov=58;s.mid=206;s.yaw=${spec.camera==='chase3d'?'-(s.eye+PI/2)':0};s.rot=${spec.camera==='turn2d'?'-PI/2-s.eye':0};s.cr=cos(s.rot);s.sr=sin(s.rot);
${goal==='deliver'?'nextStop();':''}
${spec.cup?(floorsOf(spec).length>1?'s.floor=0;\n':'')+cupState(spec,most,crew):''}${crew?`s.grace=0;s.ahead=0;
${teamState(crew,compact(player),['s.hero.a','s.hero.b'],{hp:'s.hp',most:'s.most',fuel:'s.fuel',hold9:'-1',hand:'0',lap:'0',at9:'0',push:'0',eye:'s.eye',cx:'s.cx',cy:'s.cy',fov:'58',mid:'206',yaw:'s.yaw',rot:'s.rot',cr:'s.cr',sr:'s.sr',shake:'0',
    did:noEvents(events),tw:'null',...spec.cup?cupOwn(spec,most):{}})}
lineup(${beginOf(spec)});
${everyone('ownInit();')}`:'ownInit();'}`.replace('@forms@',()=>compact(forms()))
}
const start=(id:string)=>'function step_'+id+'(){\n'
/** `crew` builds the version for the players of a room. It is never saved. */
export function buildRace(input:RaceSpec,crew=0):CreativeProject{
  const spec=cleanRace(input)
  const own=`${crew?'if(s.p.out||s.p.end)continue;\n  ':''}let d=s.did;
  ${ownCalls(events)}
  ownStep();
  s.push=0;`
  const systems=[
    {id:'drive_',label:'Driving, laps and powers',dependsOn:[],code:`s.clock++;
fade();
if(s.phase===0)opening();
else if(s.phase===1)racing();${spec.cup?'\nelse if(s.phase===3)garage();':''}
else ending();
${crew?everyone('watch();'):'watch();'}`},
    {id:'road',label:'Rivals, traffic and things on the road',dependsOn:['drive_'],code:`if(s.phase===1&&s.go<=0){
  others();
  things();
}`},
    {id:'own',label:spec.twist.name.replace(/[<>]/g,''),dependsOn:['road'],code:`if(s.phase===1&&s.go<=0){
  ${crew?everyone(own):own}
}`},
  ]
  return {version:1,format:flatCamera(spec.camera)?'2d':'3d',title:spec.title,objective:spec.objective,
    memory:`Made from the race base: goal ${spec.goal}, track ${spec.track.shape}, camera ${spec.camera}. Own mechanic: ${spec.twist.name}. ${spec.twist.hint}`,
    scenes:[],scripts:[{id:'init',source:initFile(spec,crew)},
      {id:'update',source:[composition(systems,[{actions:'a;wait 6',field:'s.phase',op:'gt',value:0}]),...systems.map(item=>'step_'+item.id+'();')].join('\n')},
      {id:'draw',source:'// Back to front: the ground, everything on it, the readouts.\nground();\nscene();\npanel();'},
      ...tidy([...systems.map(item=>({id:item.id,source:start(item.id)+item.code+'\n}'})),
        {id:'twist',source:twistModule(spec)},
        {id:'track',source:trackModule(spec,crew)},{id:'driving',source:driveModule(spec,crew)},{id:'powers_',source:powerModule(spec,crew)},
        {id:'others_',source:othersModule(spec,crew)},{id:'flow',source:flowModule(spec,crew)},...spec.cup?[{id:'cup',source:cupModule(spec,crew,crew?fresh(spec):'',''+beginOf(spec))},...spec.cup.rounds.map((_,k)=>roundFile(nextStage(spec,k,floorsOf(spec)),k))]:[],...viewModules(spec,crew)])]}
}
export const readRace=(project?:CreativeProject)=>readSpec(project,cleanRace,buildRace)
export const changeRace=(project:CreativeProject,spec:RaceSpec)=>changeSpec(project,spec,readRace,buildRace,twistModule)
export {has}
