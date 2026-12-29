import {backdropKinds,spriteKinds} from '../../creative/free/api'
import type {CreativeProject} from '../../creative/types'
import {armStats,armsModule,heroModule,stageModule,type Plan} from './engine'
import {figureCatalog,figureNames,readPart,spriteFigures,type Row} from './figures'
import {actStats,chiefModule,flies,foesModule,isWeapon,roundsModule} from './foes'
import {twistModule} from './twist'
import {acts,bossMoves,cameras,cardIds,defaultTune,effects,fields,finishes,flatCamera,floors,goals,huds,levels,locales,moods,
  rhythms,skills,triggers,tuneKeys,weapons,wordKeys,wordsFor,type Act,type ActionSpec,type CardId,type Figure,type Hooks,type Weapon} from './types'
import {viewModules} from './views'

export * from './types'
export {figureCatalog,figureNames,sceneryFigures,spriteFigures} from './figures'
export {twistApi} from './twist'

const unsafe=/[<>\x00-\x1f\x7f-\x9f\u2028-\u202e\u2066-\u2069\ud800-\udfff]/u
const fail=(message:string):never=>{throw new Error(message)}
type Raw=Record<string,unknown>
const record=(value:unknown,name:string):Raw=>value&&typeof value==='object'&&!Array.isArray(value)?value as Raw:fail('Describe '+name)
function words(value:unknown,max:number,name:string){
  if(typeof value!=='string')return fail('Write '+name)
  const text=value.normalize('NFC').replace(/\s+/g,' ').trim()
  if(!text||text.length>max||unsafe.test(text)||text.includes('[['))return fail(name+' needs 1 to '+max+' plain characters')
  return text
}
function choice<T extends string>(value:unknown,list:readonly T[],name:string):T{
  return list.find(item=>item===value)??fail('Choose '+name+': '+list.join(', '))
}
function whole(value:unknown,min:number,max:number,name:string){
  return typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=max?value:fail(name+' must be a whole number from '+min+' to '+max)
}
const hex=(value:unknown,name:string)=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value.toLowerCase():fail('Use a six digit hex colour for '+name)
const rows=(value:unknown,min:number,max:number,name:string)=>Array.isArray(value)&&value.length>=min&&value.length<=max?value as unknown[]:fail('Give '+min+' to '+max+' '+name)
export const hookLimits={lines:60,chars:2400}
function hooks(value:unknown):Hooks|null{
  if(value===null||value===undefined)return null
  const raw=record(value,'the code of the own mechanic')
  let total=0
  const read=(name:keyof Hooks)=>rows(raw[name]??[],0,hookLimits.lines,'code lines for '+name).map(line=>{
    if(typeof line!=='string'||/[\r\n\u2028\u2029]/.test(line)||line.length>300)return fail('Write one statement per line in '+name)
    total+=line.length
    return line
  })
  const code={init:read('init'),step:read('step'),kill:read('kill'),hurt:read('hurt'),wave:read('wave'),draw:read('draw')}
  if(total>hookLimits.chars*3)return fail('Shorten the code of the own mechanic')
  return total?code:null
}

/** Accepts untrusted JSON. Returns a complete game description or says what to change. */
export function cleanAction(value:unknown):ActionSpec{
  const o=record(value,'the game')
  const figures:Figure[]=rows(o.figures,0,10,'own figures').map((item,k)=>{
    const raw=record(item,'figure '+(k+1)),id=String(raw.id??'').toLowerCase()
    if(!/^[a-z][a-z0-9]{1,15}$/.test(id)||figureNames.includes(id)||spriteKinds.includes(id))
      return fail('Name own figures with 2 to 16 letters that no other figure uses')
    const parts=rows(raw.parts,2,14,'parts for '+id).map(String)
    parts.forEach(readPart)
    return {id,turn:raw.turn===true,parts}
  })
  if(new Set(figures.map(item=>item.id)).size<figures.length)fail('Use each figure name once')
  const known=[...figures.map(item=>item.id),...figureNames,...spriteFigures]
  const figure=(v:unknown,name:string)=>known.find(id=>id===v)??fail('Choose a figure for '+name)
  const look=record(o.look,'the look'),hero=record(o.hero,'the player'),twist=record(o.twist,'the own mechanic'),relic=record(o.relic,'the relic')
  const goal=choice(o.goal,goals,'a goal'),camera=choice(o.camera,cameras,'a camera')
  const foes=rows(o.foes,2,6,'enemy types').map((item,k)=>{
    const f=record(item,'enemy '+(k+1)),name=words(f.name,28,'the name of enemy '+(k+1))
    return {name,figure:figure(f.figure,name),act:choice(f.act,acts,'a behaviour for '+name),color:hex(f.color,name),trim:hex(f.trim,name),
      size:whole(f.size,1,5,'The size of '+name),tough:whole(f.tough,1,5,'The toughness of '+name),speed:whole(f.speed,1,5,'The speed of '+name)}
  })
  if(foes.every(foe=>foe.act==='nest'))foes[0].act='chaser'
  const b=o.boss===null||o.boss===undefined?null:record(o.boss,'the boss')
  const core=goal==='defend'?record(o.core,'what the player defends'):null
  const rule=record(twist.rule,'the rule of the own mechanic')
  const cards=rows(o.cards,5,12,'upgrades').map((item,k)=>{
    const c=record(item,'upgrade '+(k+1))
    return {id:choice<CardId|Weapon>(c.id,[...cardIds,...weapons],'upgrade '+(k+1)),name:words(c.name,22,'the name of upgrade '+(k+1))}
  })
  const tune={...defaultTune}
  if(o.tune!==undefined){
    const raw=record(o.tune,'the balance')
    for(const key of tuneKeys)if(raw[key]!==undefined)tune[key]=whole(raw[key],25,400,key)
  }
  const locale=choice(o.locale,locales,'a language')
  return {base:'action',title:words(o.title,46,'Title'),objective:words(o.objective,110,'Objective'),locale,camera,goal,
    rhythm:choice(o.rhythm,rhythms,'a rhythm'),field:choice(o.field,fields,'a field'),
    waves:whole(o.waves,2,12,'Waves'),seconds:whole(o.seconds,45,240,'Seconds'),level:choice(o.level,levels,'a difficulty'),
    look:{floor:choice(look.floor,floors,'a ground pattern'),finish:choice(look.finish,finishes,'a finish'),hud:choice(look.hud,huds,'a layout'),
      backdrop:choice(look.backdrop,backdropKinds,'a backdrop'),ground:hex(look.ground,'the ground'),pattern:hex(look.pattern,'the pattern'),
      ink:hex(look.ink,'the text'),accent:hex(look.accent,'the accent'),danger:hex(look.danger,'danger'),good:hex(look.good,'help'),
      decor:rows(look.decor,0,4,'decorations').map(kind=>choice(kind,spriteFigures,'a decoration')),music:choice(look.music,moods,'music')},
    hero:{name:words(hero.name,28,'the name of the player'),figure:figure(hero.figure,'the player'),color:hex(hero.color,'the player'),trim:hex(hero.trim,'the player'),
      hp:whole(hero.hp,1,12,'Player health'),speed:whole(hero.speed,1,5,'Player speed'),glide:hero.glide===true,
      weapon:choice(hero.weapon,weapons,'a weapon'),shot:hex(hero.shot,'the shots'),
      skill:choice(hero.skill,skills,'a skill'),skillName:words(hero.skillName,22,'the name of the skill')},
    foes,boss:b&&{name:words(b.name,28,'the name of the boss'),figure:figure(b.figure,'the boss'),color:hex(b.color,'the boss'),trim:hex(b.trim,'the boss'),
      moves:[...new Set(rows(b.moves,1,5,'boss moves').map(move=>choice(move,bossMoves,'a boss move')))]},
    core:core&&{name:words(core.name,28,'the name of the core'),figure:figure(core.figure,'the core'),color:hex(core.color,'the core')},
    relic:{name:words(relic.name,28,'the name of the relic'),figure:figure(relic.figure,'the relic'),color:hex(relic.color,'the relic')},
    cards:cards.filter((c,k)=>cards.findIndex(other=>other.id===c.id)===k),figures,
    twist:{name:words(twist.name,26,'the name of the own mechanic'),hint:words(twist.hint,80,'one line about the own mechanic'),
      rule:{on:choice(rule.on,triggers,'a cause'),every:whole(rule.every,1,30,'The amount of the cause'),effect:choice(rule.effect,effects,'an effect')},
      code:hooks(twist.code)},
    tune,words:locale==='custom'?rows(o.words,wordKeys.length,wordKeys.length,'interface words').map(v=>words(v,44,'the interface words')):[]}
}

// Colours stay as the creator chose them, unless a body could not be seen.
const channel=(v:number)=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4
const rgb=(color:string)=>[1,3,5].map(at=>parseInt(color.slice(at,at+2),16))
const light=(color:string)=>{const [r,g,b]=rgb(color).map(channel);return .2126*r+.7152*g+.0722*b}
const contrast=(a:string,b:string)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)}
const blend=(a:string,b:string,part:number)=>{const x=rgb(a),y=rgb(b);return '#'+x.map((v,k)=>Math.round(v+(y[k]-v)*part).toString(16).padStart(2,'0')).join('')}
function visible(color:string,ground:string,least:number){
  const goal=light(ground)>.3?'#0b0d16':'#ffffff'
  for(let part=0;part<=.8;part+=.1){const next=blend(color,goal,part);if(contrast(next,ground)>=least)return next}
  return blend(color,goal,.8)
}
const gains:Record<CardId,string>={dmg:'+24%',rate:'+20%',speed:'+12%',hp:'+1 ♥',heal:'♥ 100%',more:'+1',pierce:'+1',size:'+25%',crit:'+12% ×2.5',pull:'+70',ward:'+2',regen:'♥ …',skill:'-25%',twist:'+1'}
const spare:[CardId,string][]=[['dmg','Power'],['rate','Speed fire'],['hp','Vitality'],['speed','Swift'],['ward','Ward'],['size','Impact']]
const bulletArms:Weapon[]=['blaster','spread','boomerang','seeker']

// Depth of each part in 3D, so an eye sits on the face and not inside it.
function deepen(list:Row[],turn:boolean):Row[]{
  const solids:{x:number;y:number;r:number;z:number}[]=[]
  return list.map((row,k)=>{
    const [shape]=row,n=row.slice(3) as number[]
    const [x,y]=shape===2?[(n[0]+n[2]+n[4])/3,(n[1]+n[3]+n[5])/3]:shape===3?[(n[0]+n[2])/2,(n[1]+n[3])/2]:n
    let z=k*.012
    for(const solid of solids){
      const d=Math.hypot(solid.x-x,solid.y-y)
      if(d<solid.r)z=Math.max(z,solid.z+Math.sqrt(solid.r**2-d**2)*(shape===0&&n[2]>.3?.35:.9))
    }
    if(shape===0)solids.push({x,y,r:n[2],z})
    if(shape===1)solids.push({x,y,r:Math.min(n[2],n[3])*(turn?.32:.42),z})
    return [...row,Math.round(z*100)/100]
  })
}
const quote=(value:unknown)=>JSON.stringify(value).replace(/[\u2028\u2029]/g,' ')
/** One line of the title card, or two of about the same length. */
function folded(line:string){
  if(line.length<=54)return [line]
  const spaces=[...line].flatMap((letter,k)=>letter===' '?[k]:[])
  const cut=spaces.sort((a,b)=>Math.abs(a-line.length/2)-Math.abs(b-line.length/2))[0]
  return cut?[line.slice(0,cut),line.slice(cut+1)]:[line]
}
const compact=(value:unknown)=>quote(value).replace(/"([a-zA-Z_]\w*)":/g,'$1:')

function initFile(plan:Plan){
  const {spec}=plan,{look,hero,camera,goal}=spec,flat=flatCamera(camera),walk=camera==='side2d',rain=camera.startsWith('scroll')
  const ground=look.ground
  // One look at the title decides where props and pillars stand.
  let seed=[...spec.title].reduce((n,c)=>(n*31+c.codePointAt(0)!)%2147483647,7)
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const small=spec.rhythm==='duel'
  const [fw,fh]=walk?[1720,540]:rain?[960,540]:small?[1000,640]:[1360,880]
  const every=(name:string)=>[...spec.figures,...figureCatalog].find(item=>item.id===name)
  const used:string[]=[]
  const form=(name:string)=>{
    const at=used.indexOf(name)
    return at<0?used.push(name)-1:at
  }
  form(hero.figure)
  const rhythm={steady:{hp:1,r:1,v:1},swarm:{hp:.5,r:.86,v:1.05},duel:{hp:2.7,r:1.3,v:1.05},ambush:{hp:.8,r:1,v:.95},march:{hp:.8,r:.95,v:.9}}[spec.rhythm]
  const ease={easy:.78,normal:1,hard:1.15}[spec.level]
  // The plain ones come first, so every round adds something new.
  const order:Act[]=['chaser','weaver','splitter','charger','ghost','bomber','shooter','orbiter','brute','nest']
  const foes=[...spec.foes].sort((a,b)=>order.indexOf(a.act)-order.indexOf(b.act))
  const kinds=foes.map(foe=>{
    const base=actStats[foe.act]
    return {k:foe.act,name:foe.name,form:form(foe.figure),color:visible(foe.color,ground,flat&&!walk?1.9:1.3),trim:foe.trim,
      hp:Math.round(base.hp*(.55+foe.tough*.15)*rhythm.hp*ease),v:Math.round(base.v*(.7+foe.speed*.1)*rhythm.v*100)/100*spec.tune.foeSpeed/100,
      r:Math.round(base.r*(.73+foe.size*.09)*rhythm.r),mass:base.mass,points:base.points,fly:flies(spec,foe.act)}
  })
  const mini={...kinds[0],k:'mini',hp:actStats.mini.hp,v:actStats.mini.v*spec.tune.foeSpeed/100,r:actStats.mini.r,mass:actStats.mini.mass,points:5,fly:!walk}
  const chief=spec.boss&&{name:spec.boss.name,form:form(spec.boss.figure),color:visible(spec.boss.color,ground,flat&&!walk?1.9:1.3),trim:spec.boss.trim,
    hp:Math.round((430+95*spec.waves)*ease)}
  const homeForm=spec.core?form(spec.core.figure):0,relicForm=goal==='harvest'?form(spec.relic.figure):0
  const cards=spec.cards.filter(c=>c.id!=='pierce'||plan.arms.some(arm=>bulletArms.includes(arm)))
  for(const [id,name] of spare)if(cards.length<5&&!cards.some(c=>c.id===id))cards.push({id,name})
  const deck=cards.map(c=>({id:c.id,name:c.name,gain:isWeapon(c.id)?'★':gains[c.id as CardId],lv:0,top:['heal','pull','pierce'].includes(c.id)?2:isWeapon(c.id)?3:4}))
  const forms=used.map(name=>{
    const own=every(name)
    if(!own)return {k:name,turn:['ship','car','fish','boat'].includes(name),rows:[]}
    const parts=own.parts.map(readPart)
    return {k:'',turn:own.turn,rows:flat?parts:deepen(parts,own.turn)}
  })
  const deep=light(look.ground)>.25?blend(look.ground,'#05060c',.72):blend(look.ground,'#05060c',.55)
  const ink=visible(look.ink,deep,7),accent=visible(look.accent,deep,4.5),good=visible(look.good,deep,4.5),danger=visible(look.danger,deep,3.6)
  const colors={ground:look.ground,pattern:look.pattern,ink,accent,danger,good,shot:visible(hero.shot,ground,1.4),
    deep,pale:'#fff8ec',soft:blend(ink,deep,.32),panel:`rgba(${rgb(blend(deep,'#05060c',.25)).join(',')},0.88)`}
  const start=walk?[fw/2,fh-120]:rain?[480,410]:goal==='defend'?[fw/2,fh/2+90]:[fw/2,fh/2]
  const home=goal!=='defend'?null:walk?{x:fw/2,y:fh-104,r:46}:rain?{x:480,y:498,r:40}:{x:fw/2,y:fh/2,r:46}
  const shelves=walk?[{x:-60,y:fh-60,w:fw+120},...[0,1,2,3,4,5].map(k=>({x:Math.round(120+k*265+random()*50),y:Math.round(fh-150-(k%3)*78-random()*20),w:Math.round(150+random()*80)}))]:[]
  const spread=(min:number)=>{
    for(let n=0;n<20;n++){
      const x=Math.round(90+random()*(fw-180)),y=Math.round(90+random()*(fh-180))
      if(Math.hypot(x-start[0],y-start[1])>min)return {x,y}
    }
    return {x:90,y:90}
  }
  const open=!walk&&!rain
  const rocks=spec.field==='pillars'&&open?Array.from({length:small?4:7},()=>({...spread(150),r:Math.round(30+random()*16)})):[]
  const pools=spec.field==='pools'&&open?Array.from({length:small?3:6},()=>({k:'pool',...spread(190),r:Math.round(48+random()*26),n:0,t:0,d:0})):[]
  // Props frame the field. Only a few small ones stand where the fight is.
  const rim=(k:number)=>{
    const along=random(),deep=26+random()*50
    return [{x:Math.round(60+along*(fw-120)),y:Math.round(deep)},{x:Math.round(60+along*(fw-120)),y:Math.round(fh-deep)},
      {x:Math.round(deep),y:Math.round(60+along*(fh-120))},{x:Math.round(fw-deep),y:Math.round(60+along*(fh-120))}][k%4]
  }
  const decor=look.decor.length?Array.from({length:walk?14:open?22:12},(_,k)=>{
    const kind=look.decor[k%look.decor.length],inner=open&&k>17,z=Math.round((walk?44:inner?26:48)+random()*(walk?34:inner?10:30))
    const at=walk?{x:Math.round((k+.5)*fw/14+random()*40),y:0}:rain?{x:Math.round(k%2?40+random()*110:810+random()*110),y:k*62}:inner?spread(130):rim(k)
    return {k:kind,...at,z,c:blend(look.pattern,k%3?look.accent:look.good,.35+random()*.3)}
  }):[]
  const arm=(id:Weapon)=>({d:armStats[id].damage,n:armStats[id].every})
  const stats=Object.fromEntries(plan.arms.map(id=>[id,arm(id)]))
  const strong={easy:28,normal:22,hard:18}[spec.level]
  const heroHp=Math.max(1,hero.hp+(spec.level==='easy'?2:spec.level==='normal'?1:0))
  return `${marker}${JSON.stringify(spec).replace(/[\u2028\u2029]/g,' ')}
// Balance. Change these numbers freely.
s.tuneHeroSpeed=${Math.round((3.9+hero.speed*.55)*spec.tune.heroSpeed)/100};
s.tuneDamage=${spec.tune.damage};
s.tuneFoeHealth=${spec.tune.foeHealth};
s.tuneFoeCount=${Math.round(spec.tune.foeCount*{easy:.82,normal:1,hard:1.12}[spec.level])};
s.tuneBossHealth=${spec.tune.bossHealth};
// Words and colours.
s.title=${quote(spec.title)};
s.goalLine=${compact(folded(spec.objective))};
s.hint=${compact(folded(spec.twist.hint))};
s.w=${compact(wordsFor(spec))};
s.look=${compact(colors)};
s.heroColor=${quote(visible(hero.color,ground,flat&&!walk?2.2:1.4))};s.heroTrim=${quote(hero.trim)};
// Bodies, enemies, weapons and upgrades.
s.forms=${compact(forms)};
s.kinds=${compact(kinds)};
s.mini=${compact(mini)};
s.colors=${compact(kinds.map(kind=>kind.color))};
s.chief=${chief?compact(chief):'null'};
s.stats=${compact(stats)};
s.deck=${compact(deck)};
// The field.
s.fw=${fw};s.fh=${fh};s.shelves=${compact(shelves)};s.rocks=${compact(rocks)};s.decor=${compact(decor)};
s.home=${home?compact({...home,a:visible(spec.core!.color,ground,flat&&!walk?1.9:1.3),b:blend(spec.core!.color,light(spec.core!.color)>.35?'#3a1d10':'#ffffff',.42),hp:strong,max:strong,flash:0}):'null'};s.homeForm=${homeForm};s.coreName=${quote(spec.core?.name??'')};
s.relicForm=${relicForm};s.relicColor=${quote(visible(spec.relic.color,ground,1.8))};s.want=${spec.waves*6};s.relics=0;
// The run.
s.p={x:${start[0]},y:${start[1]},vx:0,vy:0,r:18,hp:${heroHp},max:${heroHp},ang:-PI/2,aim:-PI/2,face:1,safe:0,ward:0,dash:0,shell:0,cool:0,full:1,down:0,ground:false,jumps:2};
s.power={dmg:1,rate:${spec.tune.fireRate/100},speed:1,size:1,pull:80,crit:0,more:0,pierce:0,regen:0,skill:1};
s.arms=[{k:'${hero.weapon}',lv:1,t:0,d:${arm(hero.weapon).d},n:${arm(hero.weapon).n}}];
s.foes=[];s.shots=[];s.darts=[];s.drops=[];s.fx=[];s.fallen=[];s.zones=${compact(pools)};
s.cell=120;s.cols=[];for(let k=0;k<${Math.ceil(fw/120)};k++)s.cols.push([]);
s.phase=0;s.clock=0;s.wait=0;s.camp=0;s.guard=0;s.wave=0;s.waves=${spec.waves};s.left=${spec.seconds*30};s.queue=0;s.gap=0;s.rest=0;s.sent=0;s.bossDue=0;s.tough=1;s.hold=0;s.won=0;
s.points=0;s.streak=0;s.lastKill=-99;s.defeated=0;s.xp=0;s.need=9;s.level=1;s.offer=[];s.pick=0;s.born=1;s.seed=4711;
s.cx=${Math.max(0,Math.min(fw-960,start[0]-480))};s.cy=${Math.max(0,Math.min(fh-540,start[1]-270))};s.jx=0;s.jy=0;s.shake=0;s.road=0;s.slow=0;s.spin=0;s.slash=0;s.ray=0;s.ring=${Math.round(Math.hypot(fw,fh)/2)};
s.lure=null;s.mark=null;s.open=0;s.walked=0;s.stillFor=0;s.ouch=0;s.gathered=0;s.grazed=0;s.twistWave=0;
s.note='';s.noteAt=-99;s.noteColor=s.look.accent;
twistStart();`
}
export const marker='// @jotcade-base '
const start=(id:string)=>'function step_'+id+'(){\n'
export function buildAction(input:ActionSpec):CreativeProject{
  const spec=cleanAction(input)
  const arms=[...new Set([spec.hero.weapon,...spec.cards.map(c=>c.id).filter(isWeapon) as Weapon[]])]
  const plan:Plan={spec,acts:[...new Set(spec.foes.map(foe=>foe.act))] as Act[],arms}
  const shrinking=spec.field==='shrinking'&&!spec.camera.startsWith('scroll')&&spec.camera!=='side2d'
  const systems=[
    {id:'pace',label:'Clock, camera and effects',dependsOn:[],code:`s.clock++;
s.road+=${spec.rhythm==='swarm'?5:4};
for(let q of s.fx)q.t++;
if(s.clock%10===0)s.fx=s.fx.filter(q=>q.t<q.n);
follow();`},
    {id:'hero',label:'Player, aim, weapons and skill',dependsOn:['pace'],code:`if(s.phase===1){
  steer();
  arms();
}`},
    {id:'enemies',label:'Enemies, shots, zones and pickups',dependsOn:['hero'],code:`if(s.phase===1){
  think();
  flyShots();
  flyDarts();
  zones();
  drops();
  fallen();${shrinking?`
  s.ring=max(210,s.ring-0.16);
  if(s.clock%30===0&&hypot(s.p.x-s.fw/2,s.p.y-s.fh/2)>s.ring)hurt(1);`:''}
}`},
    {id:'own',label:spec.twist.name.replace(/[<>]/g,''),dependsOn:['enemies'],code:`if(s.phase===1){
  if(s.wave!==s.twistWave){s.twistWave=s.wave;twistWave();}
  if(s.ouch)twistHurt();
  for(let f of s.fallen)twistKill(f);
  twistStep();
  s.ouch=0;s.fallen=[];
}`},
    {id:'rounds_flow',label:'Rounds, upgrades and endings',dependsOn:['own'],code:`if(s.phase===0)opening();
else if(s.phase===1)rounds();
else if(s.phase===2)choosing();
else ending();`},
  ]
  const tests=[{actions:'right;wait 2;right 20',field:'s.p.x',op:'gt',value:spec.camera.startsWith('scroll')?500:spec.camera==='side2d'?880:spec.rhythm==='duel'?520:700}]
  const header='// @jotcade-composition-v1 '+JSON.stringify({systems:systems.map(({id,label,dependsOn})=>({id,label,dependsOn})),tests})
  return {version:1,format:flatCamera(spec.camera)?'2d':'3d',title:spec.title,objective:spec.objective,
    memory:`Made from the action base: ${spec.camera}, ${spec.goal}, ${spec.rhythm}. Own mechanic: ${spec.twist.name}. ${spec.twist.hint}`,
    scenes:[],scripts:[
      {id:'init',source:initFile(plan)},
      {id:'update',source:[header,...systems.map(item=>'step_'+item.id+'();')].join('\n')},
      {id:'draw',source:'// Back to front: the ground, everything that moves, the readouts.\nground();\nscene();\npanel();'},
      ...systems.map(item=>({id:item.id,source:start(item.id)+item.code+'\n}'})),
      {id:'twist',source:twistModule(spec)},
      {id:'stage_tools',source:stageModule(plan)},{id:'player',source:heroModule(plan)},{id:'arms',source:armsModule(plan)},
      {id:'foes',source:foesModule(plan)},{id:'chief',source:chiefModule(plan)},{id:'rounds',source:roundsModule(plan)},
      ...viewModules(spec),
    ]}
}
/** Studio keeps the chosen colours, music and light as comments around the drawing. */
const dressed=(source:string,made:string)=>
  /^(?:\/\/ @jotcade-[a-z]+-v1 [^\n]*\n)*/.exec(source)![0]+made+/(?:\n\/\/ @jotcade-[a-z]+-v1 [^\n]*)*$/.exec(source)![0]
const same=(file:{id:string;source:string},made:{id:string;source:string})=>file.id===made.id&&
  (file.source===made.source||file.id==='twist'||file.id==='draw'&&file.source===dressed(file.source,made.source))
/**
 * The description of a project that the base still understands. The file of the
 * own mechanic may be edited by hand, every other file must be as it was made.
 */
export function readAction(project?:CreativeProject):ActionSpec|undefined{
  const line=project?.scripts[0]?.source.split('\n',1)[0]
  if(!project||!line?.startsWith(marker)||line.length>16_000)return
  try{
    const spec=cleanAction(JSON.parse(line.slice(marker.length))),made=buildAction(spec).scripts
    if(made.length===project.scripts.length&&made.every((file,k)=>same(project.scripts[k],file)))return spec
  }catch{/* An edited header only means that the quick settings are not available. */}
}
/** Applies new choices. A hand-written own mechanic, the keys, the colours, the light and the music stay. */
export function changeAction(project:CreativeProject,spec:ActionSpec):CreativeProject{
  const next=buildAction(spec),before=readAction(project)
  if(!before)return next
  const own=project.scripts.find(file=>file.id==='twist')!
  const kept=own.source!==twistModule(before)&&JSON.stringify(before.twist)===JSON.stringify(spec.twist)
  return {...project,...(before.title===spec.title?{}:{title:next.title}),...(before.objective===spec.objective?{}:{objective:next.objective}),
    scripts:next.scripts.map(file=>file.id==='twist'&&kept?own:file.id==='draw'?{...file,source:dressed(project.scripts[2].source,file.source)}:file)}
}
