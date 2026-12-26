import {PreviewError} from './openai'
import {programRequest} from './creativeProgram'
import type {Scenario} from './creativeScenarios'
import {projectAudio} from './programAudio'
import {allowsMusic,allowsEffects,type CreativeProject} from '../src/creative/types'

const choice=(...values:string[])=>({type:'string',enum:values})
const integer=(minimum:number,maximum:number)=>({type:'integer',minimum,maximum})
const color={type:'string',pattern:'^#[0-9a-fA-F]{6}$'}
const fields={
  vehicle:choice('car','ship'),setting:choice('crystals','forest','city','alpine'),surface:choice('water','road','ice'),
  gates:integer(1,24),points:integer(1,10000),introSeconds:integer(0,5),seconds:integer(3,120),
  music:choice('drive','battle','calm','off'),gateSound:{type:'boolean'},sky:color,horizon:color,ground:color,landmark:color,
  trim:color,gate:color,player:color,span:integer(3,8),bridges:{type:'boolean'},
}

export function gateCourseIntent(intent:string){
  const t=intent.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
  return /\b(?:gate[s]?|checkpoints?|porti(?:le)?|poarta)\b/.test(t)&&
    /\b(?:car|ship|boat|hovercraft|spaceship|nava|masina|barca|vehicul)\b/.test(t)&&
    /\b(?:aligned|straight|center|centre|aliniate|drept|centru|centrul)\b/.test(t)
}

// The model can still choose normal files for any project needing more rules.
// A course uses validated data only and becomes ordinary editable scripts.
export function courseRequest(mode:'auto'|'3d',policy:string){
  const base=programRequest(mode,policy,true)
  const properties={...base.schema.properties,result:choice('course','project','rights','unsafe','unsupported'),
    course:{anyOf:[{type:'null'},{type:'object',properties:fields,additionalProperties:false,required:Object.keys(fields)}]}}
  return {...base,schema:{...base.schema,properties,required:Object.keys(properties)},
    instructions:base.instructions+'\nFor a straight 3D course through aligned gates, use result course and format 3d. Only choose course when ALL mechanics fit those parameters, otherwise use result project with composition and course null. For course set composition null. Choose the course data, title, English objective and memory. Use [] for init, update, draw and modules. The engine compiles a playable game with a moving rear chase camera, keys and continuous touch, signed left/right steering, illuminated gates, a clear route, skyline, optional overhead bridges and a cinematic title intro. Choose the central vehicle, theme, materials and original hex palette. Use alpine for combined crystal peaks and pine trees. Choose a dark ground for a night road, as lighting brightens the ground. The vehicle moves while Up or touch is held. All gates must be crossed. points is per gate. span is opening width. seconds includes the intro and describes time from start holding Up to finish. Include an intro only when requested. If the requested rules do not fit this mechanic, use result project with ordinary complete files and course null. For refusals always use course null.'+
      '\nFor a course, music controls the adaptive track and gateSound controls the pickup cue. Set music to off when music is excluded. Set gateSound to false when effects are excluded. For silence set both music to off and gateSound to false.'}
}

// A compiled track is stored as ordinary editable scripts. Offer the data
// editor only if recompiling reproduces *every* file. Handwritten changes,
// custom modules and future compiler variants keep the full script editor.
export function editableCourse(project:CreativeProject){
  if(project.format!=='3d'||project.scripts.length!==3)return
  const [init,update,draw]=project.scripts.map(f=>f.source)
  const settings=init.match(/s\.count=(\d+);s\.half=([\d.]+);s\.points=(\d+);s\.start=(\d+);s\.duration=(\d+);/)
  if(!settings)return
  const [,count,half,points,start,duration]=settings.map(Number)
  const [landmark,trim,gate,player]=init.match(/#[a-f0-9]{6}/gi)??[]
  const [sky,horizon,ground]=Array.from(draw.matchAll(/"(#[a-f0-9]{6})"/gi),m=>m[1])
  const data={
    gates:count,span:half*2,points,introSeconds:start/30,seconds:(start+duration)/30,
    landmark,trim,gate,player,sky,horizon,ground,
    music:init.match(/music\("(\w+)"/)?.[1]??'off',gateSound:update.includes("sound('coin')"),
    vehicle:draw.includes('model("ship",')?'ship':'car',bridges:draw.includes('let q=13-j*26'),
    setting:draw.includes("model('tree'")?(draw.includes('x-side*h')?'alpine':'forest'):draw.includes('h*0.88')?'city':'crystals',
    // The road and ice templates share geometry and take their color from ground.
    surface:draw.includes('2+j%4')?'water':'road',
  }
  try{
    const raw=compileCourse({result:'course',format:'3d',title:project.title,course:data}) as Record<string,unknown>
    if(project.scripts.every(({id,source})=>Array.isArray(raw[id])&&raw[id].join('\n').trim()===source))return data
  }catch(error){
    if(!(error instanceof PreviewError))throw error
  }
}

export function compileCourse(raw:Record<string,unknown>,request='',current?:CreativeProject,goal?:Scenario){
  const {course,...rest}=raw
  if(raw.result!=='course')return rest
  const invalid=()=>new PreviewError(422,'Use valid course settings, six digit hex colors and a positive driving duration.','rules')
  if(raw.format!=='3d'||typeof raw.title!=='string'||typeof course!=='object'||Array.isArray(course)||!course)throw invalid()
  const c={...course} as Record<string,unknown>
  // Constrain the parameters, then compile movement, triggers and HUD
  // together. Never adjust a result or an arbitrary user script to pass.
  if(goal?.actions.startsWith('up ')){
    if(goal.atTick&&goal.atTick%30===0)c.seconds=goal.atTick/30
    if(goal.perGate&&goal.finalScore){
      c.points=goal.perGate
      c.gates=goal.finalScore/goal.perGate
    }
  }
  for(const [key,spec] of Object.entries(fields)){
    const v=c[key]
    if('enum' in spec?typeof v!=='string'||!spec.enum.includes(v):
      'minimum' in spec?typeof v!=='number'||!Number.isInteger(v)||v<spec.minimum||v>spec.maximum:
      'pattern' in spec?typeof v!=='string'||!/^#[a-f0-9]{6}$/i.test(v):typeof v!=='boolean')throw invalid()
  }
  const count=Number(c.gates),intro=Number(c.introSeconds),duration=Number(c.seconds)
  if(duration-intro<2)throw invalid()
  const distance=count*26
  const ship=c.vehicle==='ship',water=c.surface==='water'
  const offset=ship?1.04:.58
  const color=(field:string)=>JSON.stringify(c[field])
  const audio=projectAudio(request,current?.audio)
  const score=c.music==='off'||!allowsMusic(audio)?'':"music("+color('music')+",0.18+0.8*s.hits/s.count);"
  const trees="model('tree',x,h/2,q,h,s.ink);"
  const city="box(x,h/2,q,3,h,4,s.ink);box(x,h*0.88,q,3.1,0.26,4.1,s.light);"
  const crystals="box(x,h*0.35,q,2,h*0.7,2,s.ink,0.6,0,side*0.1);cone(x-side*h*0.045,h*0.85,q,1.44,h*0.34,s.light);"
  const scenery=c.setting==='forest'?trees:c.setting==='city'?city:
    c.setting==='alpine'?'if(j%2===0){'+trees+'}else{'+crystals+'}':crystals
  const init=`s.x=0;s.d=0;s.hits=0;s.bank=0;s.pop=-5;
s.count=${count};s.half=${Number(c.span)/2};s.points=${c.points};s.start=${intro*30};s.duration=${(duration-intro)*30};s.held=0;
s.ink=${color('landmark')};s.light=${color('trim')};s.gold=${color('gate')};s.paint=${color('player')};
${score}`
  const update=`if(tick<=s.start)return;
let steer=(i.right?1:0)-(i.left?1:0);
s.bank=s.bank*0.74+steer*0.26;
s.x=clamp(s.x+steer*0.15,-5.4,5.4);
if(i.up||i.click)s.held++;
s.d=${distance}*s.held/s.duration;
if(s.d>=(s.hits+1)*26){
  if(abs(s.x)>s.half){lose();return;}
  s.hits++;score(s.hits*s.points);s.pop=time;${c.gateSound&&allowsEffects(audio)?"sound('coin');":''}
  ${score}
  if(s.hits===s.count)win();
}`
  const draw=`sky(${color('sky')},${color('horizon')});
let z=-s.d;
let intro=clamp((s.start-tick)/max(1,s.start),0,1);
camera(s.x*0.74+intro*4,3.4+intro*3,z+6.9+intro*3,s.x*0.7,1.2,z-6,55);
sphere(16,14,z-83,9,'#ffeca6');
box(0,-0.2,z-48,240,0.35,140,${color('ground')});
for(let j=0;j<16;j++){
  let q=z+9-j*7+s.d%7;
  for(let side of [-1,1]){
    let h=4+(j*5+(side+1)*2+floor(s.d/7)*3)%8;
    let x=side*(10+j%3*1.45);
    if(j>5)cone(side*(30+j%4*6),4,z+9-j*7,10,h*1.8,s.ink);
    box(side*6.5,0.15,q,0.34,0.3,7,s.ink);
    box(side*6.5,0.34,q,0.15,0.08,6.5,s.light);
    ${scenery}
    ${water?"box(side*(2+j%4),0.015,q,0.05,0.02,1+j%3,s.light);":"box(side*4,0.02,q,0.13,0.04,3,s.light);"}
  }
}
${c.bridges?"for(let j=1;j<=s.count;j++){let q=13-j*26;if(q>z+4||q<z-90)continue;box(0,7,q,24,0.7,2,s.ink);box(0,6.62,q,24,0.08,1.8,s.light);for(let side of [-1,1])box(8*side,3.5,q,0.65,7,1.6,s.ink);}":""}
for(let j=s.hits;j<min(s.count,s.hits+4);j++){
  let q=-(j+1)*26;
  for(let side of [-1,1]){
    let x=(s.half+0.17)*side;
    box(x,2.2,q,0.34,4.4,0.65,s.gold);
    box(x,2.2,q+0.34,0.11,4.2,0.04,'#fffad7');
    box(x,0.3,q,0.8,0.6,1.2,s.ink);
  }
  box(0,4.4,q,s.half*2+0.68,0.36,0.65,s.gold);
  box(0,4.4,q+0.34,s.half*2,0.08,0.04,'#fffbee');
}
let y=${offset}${ship?'+sin(time*3)*0.06':''};
model(${color('vehicle')},s.x,y,z,2.9,s.paint,-s.bank*0.24);
${ship?"for(let side of [-1,1])box(s.x+0.36*side,y-0.15,z+1.55,0.12,0.1,0.88+0.16*sin(time*20),s.light);":""}
if(intro<=0){
  rect(22,22,192,46,'#132444',12);
  text('GATE  '+s.hits+' / '+s.count,118,45,21,s.gold);
  rect(262,32,436,8,'#21354c',4);
  rect(262,32,1+435*s.d/${distance},8,s.paint,4);
  if(s.held===0){rect(304,448,352,44,'#132444',12);text('HOLD UP OR TOUCH',480,470,20,'#ffffff');}
  if(time-s.pop<0.7)text('+'+s.points,855,50,28,s.gold);
}
${intro?"cinematic(time,"+intro+","+JSON.stringify(raw.title||current?.title||'')+",0.28);":""}`
  delete rest.composition
  return {...rest,result:'project',init:init.split('\n'),update:update.split('\n'),draw:draw.split('\n'),modules:[]}
}
