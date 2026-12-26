import type { Shape, Theme, WorldSpec } from './rules'
import {validEnvironment,type StageEnvironment} from '../game3d/environment'

// Coordinates are gameplay data. A stage can never introduce code, assets
// or further worlds. stageWorld materializes just one ordinary rule set.
export type StageSpec = {
  environment?:StageEnvironment
  world?:number
  mapWidth?:number
  mapHeight?:number
  enemies?:true
  moving?:true
  boss?:true
  powerups?:'both'|'shield'|'magnet'
  weapon?:'blaster'|'boomerang'
  doubleJump?:true
  dash?:true
  name:string
  theme:Theme
  platforms:[number,number][]
  width:number
  spikes:number[] // Gap indices, starting with the gap after ledge zero.
  required:number
  seconds:number
}

const worlds=[
  {name:'Moonlit Vale',stages:['Lantern Walk','Clover Ridge','Foxglove Steps','Willow Run','Moonflower Gate']},
  {name:'Sunken Coast',stages:['Low Tide','Sea Glass Bay','Reef Runner','Lighthouse Rise','The Last Ferry']},
  {name:'Starfall Heights',stages:['Cloud Terrace','Comet Trail','Eclipse Ridge','Orbit Crossing','The Heart of Dawn']},
]
export function worldName(id:number) { return worlds[id-1]?.name ?? 'World '+id }
const guardians=[
  {name:'Mossback',hp:3},{name:'Tideclaw',hp:4},{name:'Nova Warden',hp:5},
]
export function bossInfo(region:number) { return guardians[region-1]??guardians[0] }

// Hand-shaped elevation profiles. Interpolate between peaks in whole jump
// distances, so even the last climb stays inside the same jump envelope.
const profiles=[
  [0,3,1,4,6], [2,0,3,6,3], [0,2,5,2,6], [1,5,3,0,4], [0,4,1,5,3,6],
  [4,1,3,0,4,6], [0,3,6,4,1,5], [2,5,1,4,2,6], [0,4,2,6,3,1], [1,4,0,3,6,2],
  [0,3,1,4,6,2,5], [3,0,4,1,5,2,6], [1,5,2,6,3,0,4], [0,4,1,5,3,6,2], [0,4,2,6,2,4,6],
]
function scrollingStage(index:number,first:Theme):StageSpec {
  const group=Math.floor(index/5)
  const theme=[first,first==='ocean'?'garden':'ocean',first==='space'?'dusk':'space'][group] as Theme
  const peaks=profiles[index],length=18+Math.floor(index/2)
  const mapHeight=816+group*84
  const platforms:StageSpec['platforms']=[]
  let x=90
  for(let i=0;i<length;i++){
    const t=i*(peaks.length-1)/(length-1),k=Math.min(peaks.length-2,Math.floor(t))
    const elevation=peaks[k]+(t-k)*(peaks[k+1]-peaks[k])
    if(i)x+=132+6*((i*3+index)%5)
    platforms.push([x, mapHeight-78-Math.round(elevation*(58+group*5))])
  }
  const hazards=1+Math.floor(index/2)
  const spikes=Array.from({length:hazards},(_,i)=>Math.floor((i+1)*(length-1)/(hazards+1)))
  return {name:worlds[group].stages[index%5],theme,world:group+1,mapWidth:x+90,mapHeight,
    platforms,spikes,width:120-index*4,required:9+index,seconds:84-index*2}
}

const scenes:Record<Theme,{name:string;sky:string;stone:string}>={
  garden:{name:'Moonflower Rise',sky:'#143745',stone:'#7FE080'},
  ocean:{name:'Coral Crossing',sky:'#062D51',stone:'#62DDD7'},
  dusk:{name:'Ember Gorge',sky:'#291F42',stone:'#FFA871'},
  neon:{name:'Neon Switchbacks',sky:'#160E38',stone:'#B598FF'},
  space:{name:'Starlight Citadel',sky:'#100D32',stone:'#8DADFF'},
}

// With a 14 px/tick impulse and one unit of gravity, a jump climbs 105 px.
// The ledges narrow, the path grows, and the last rescue needs every coin.
const routes:Pick<StageSpec,'platforms'|'spikes'>[]=[
  {platforms:[[84,422],[210,380],[336,328],[462,282],[588,228],[714,178]],spikes:[]},
  {platforms:[[726,342],[570,406],[420,352],[270,276],[114,224],[228,154],[384,100]],spikes:[2]},
  {platforms:[[72,420],[228,362],[378,426],[534,360],[690,290],[660,208],[510,148],[354,92]],spikes:[1,3]},
  {platforms:[[378,450],[534,398],[696,336],[576,260],[420,304],[276,374],[120,296],[90,214],[246,138]],spikes:[0,4,7]},
  {platforms:[[714,438],[552,368],[396,434],[240,372],[78,332],[102,248],[258,172],[408,222],[564,178],[726,104]],spikes:[0,2,6,8]},
]

export function campaignStages(theme:Theme,count=5,scroll=count>5):StageSpec[] {
  if (!Number.isInteger(count) || count<(scroll?1:2) || count>15) throw Error('Choose up to fifteen stages.')
  if(scroll || count>5)return Array.from({length:count},(_,i)=>scrollingStage(i,theme))
  const themes=Object.keys(scenes) as Theme[]
  const start=themes.indexOf(theme)
  return routes.slice(0,count).map(({platforms,spikes},index)=>{
    const environment=themes[(start+index)%themes.length]
    return {
      theme:environment,name:scenes[environment].name,
      platforms:platforms.map(([x,y])=>[x,y]),spikes:[...spikes],
      width:120-index*12,required:[2,3,4,6,8][index],seconds:45-index*5,
    }
  })
}

const integer=(n:unknown,min:number,max:number):n is number=>
  typeof n==='number' && Number.isInteger(n) && n>=min && n<=max
const keys=['theme','name','platforms','width','spikes','required','seconds']
export function minStageSeconds(s:Pick<StageSpec,'platforms'|'world'|'boss'>) {
  return s.world?Math.ceil((s.platforms.length-1)*38/30)+1+(s.boss?7:0):15
}
function validStage(value:unknown):value is StageSpec {
  if (!value || typeof value!=='object' || Array.isArray(value)) return false
  const large=Object.hasOwn(value,'world')
  const fields=large?[...keys,'world','mapWidth','mapHeight']:keys
  const options=value as StageSpec
  if(Object.hasOwn(value,'environment')){
    if(!large || !validEnvironment(options.environment))return false
    fields.push('environment')
  }
  for(const key of ['enemies','moving','boss','doubleJump','dash'] as const){
    if(!Object.hasOwn(value,key))continue
    if(!large || options[key]!==true)return false
    fields.push(key)
  }
  if(Object.hasOwn(value,'powerups')){
    if(!large || !['both','shield','magnet'].includes(options.powerups!))return false
    fields.push('powerups')
  }
  if(Object.hasOwn(value,'weapon')){
    if(!large || !['blaster','boomerang'].includes(options.weapon!))return false
    fields.push('weapon')
  }
  if(Object.keys(value).length!==fields.length || !fields.every(k=>Object.hasOwn(value,k)))return false
  const {world,mapWidth,mapHeight}=value as StageSpec
  if(large && (!integer(world,1,3)||!integer(mapWidth,801,4200)||!integer(mapHeight,480,1100)))return false
  const {theme,name,width,platforms,spikes,required,seconds}=value as StageSpec
  if (typeof theme!=='string' || !Object.hasOwn(scenes,theme) ||
      typeof name!=='string' || !name.trim() || name.length>40 || !/^[\p{L}\p{M}\p{N} .,'’!&()-]+$/u.test(name) ||
      !Array.isArray(platforms) || platforms.length<(large?12:4) || platforms.length>(large?25:11) ||
      !integer(width,60,128) || !integer(required,1,platforms.length-2) || !integer(seconds,minStageSeconds(options),large?90:45) ||
      !Array.isArray(spikes) || spikes.length>(large?9:6) || new Set(spikes).size!==spikes.length) return false
  for (let i=0;i<platforms.length;i++) {
    const p=platforms[i]
    if (!Array.isArray(p) || p.length!==2 || !integer(p[0],width/2,(mapWidth??800)-width/2) || !integer(p[1],92,(mapHeight??480)-30))return false
    for(let j=0;j<i;j++){
      const other=platforms[j]
      if (Math.abs(p[0]-other[0])<width && Math.abs(p[1]-other[1])<20) return false
    }
    if (i>0) {
      const prev=platforms[i-1]
      if (Math.abs(p[0]-prev[0])>168 || Math.abs(p[1]-prev[1])>90)return false
      // A scrolling encounter needs one continuous outward route, including
      // when the creator has mirrored the map.
      if((options.enemies || options.moving || options.boss) &&
        (p[0]-prev[0])*Math.sign(platforms[1][0]-platforms[0][0])<126)return false
    }
  }
  for (const i of spikes) {
    if (!integer(i,0,platforms.length-2) || Math.abs(platforms[i][0]-platforms[i+1][0])<108) return false
  }
  return true
}

// A single scrolling level uses the same checkpoint and encounter format
// in both renderers. Compact single-screen games still use ordinary rules.
export function validStages(value:unknown):value is StageSpec[] {
  if(!Array.isArray(value) || value.length<1 || value.length>15 || !Array.from(value).every(validStage))return false
  if(value.length===1 && !value[0].world)return false
  return value[0].world ? value.every((s,i)=>s.world===1+Math.floor(i/5) &&
    (!s.boss || i===value.length-1 || value[i+1]?.world!==s.world)) :
    value.length<=routes.length && value.every(s=>!s.world)
}

export function campaignLives(spec:WorldSpec):number {
  for (const variable of spec.variables) {
    const match=/^lives *= *(\d+)$/.exec(variable.trim())
    if (match && integer(Number(match[1]),1,99)) return Number(match[1])
  }
  return 3
}

// Select different, well-spaced ledges for patrols and shuttles. Keep the
// spawn, both flags and the approach to the exit safe in either direction.
export function stageLayout(stage:StageSpec) {
  const {platforms,width}=stage,n=platforms.length
  const checkpoints=stage.world?[Math.floor(n/3),Math.floor(2*n/3)]:[]
  const arena=stage.boss?n-4:n
  const ledges=platforms.map(([x,y],i)=>({x,y:i<arena?y:platforms[arena][1],width,
    id:'path'+i,foe:false,checkpoint:checkpoints.indexOf(i)+1}))
  const count=1+(stage.world??1)
  const options=ledges.flatMap((p,i)=>i>0 && i<Math.min(arena-1,n-2) && !p.checkpoint ? [i]:[])
  function select(moving:boolean){
    for(let k=0;k<count && options.length;k++){
      const target=(k+(moving ? .32 : .72))*(arena-1)/count
      // Prefer a level or downhill approach for stomping. Keep the next
      // jump reachable even at the far end of a shuttle's travel.
      const cost=(i:number)=>Math.abs(i-target)+Math.max(0,(ledges[i-1].y-ledges[i].y)-(moving?48:25))*.13+
        (moving && (ledges[i-1].id.startsWith('lift')||ledges[i+1].id.startsWith('lift'))?6:0)
      options.sort((a,b)=>cost(a)-cost(b))
      const i=options.shift()!
      if(moving){
        ledges[i].id='lift'+i
        ledges[i].width=Math.max(64,Math.min(width,94))
      }else ledges[i].foe=true
    }
  }
  if(stage.enemies)select(false)
  if(stage.moving)select(true)
  // Stretch the last four ledges into one continuous arena. Their original
  // centres still determine the coin positions and the exit.
  if(stage.boss)for(let i=arena;i<n;i++){
    const x=platforms[i][0],sign=Math.sign(x-platforms[i-1][0])
    const a=i===arena?x-sign*Math.floor(width/2):Math.round((x+platforms[i-1][0])/2)
    const b=i===n-1?x+sign*Math.floor(width/2):Math.round((x+platforms[i+1][0])/2)
    ledges[i].x=Math.round((a+b)/2)
    ledges[i].width=Math.abs(a-b)+2
  }
  return {ledges,arena,checkpoints}
}

export function stageWorld(spec:WorldSpec,index:number):WorldSpec {
  const {stages}=spec
  if (!stages || !stages[index])throw Error('Choose an existing stage.')
  const stage=stages[index]
  const {platforms,spikes,width,seconds,theme,required}=stage
  const bounds=(stage.mapWidth??800)-16,fall=(stage.mapHeight??480)+20
  const {ledges,arena,checkpoints}=stageLayout(stage)
  const shop=!!(spec.shop && stage.world)
  const quests=!!(spec.quests && stage.world)
  const equipped=!!(shop||stage.powerups||stage.weapon||stage.doubleJump||stage.dash)
  const jumps=stage.doubleJump?'1':'0'
  const air=shop?jumps+'+boots':jumps
  const dynamic=stage.enemies||stage.moving||stage.boss||equipped
  const {sky,stone}=scenes[theme]
  const final=index===stages.length-1
  const [startX,startY]=platforms[0]
  const endX=platforms[platforms.length-1][0],endY=ledges[ledges.length-1].y
  const facing=Math.sign(endX-startX)
  const player=spec.objects.find(o=>o.id==='hero' || o.id==='player') ??
    spec.objects.find(o=>o.shape==='hero' && o.id!=='goal')
  const objects:WorldSpec['objects']=[]
  function add(id:string,shape:Shape,color:string,x:number,y:number,w:number,h:number,vy=0,vx=0) {
    objects.push({id,shape,color,x,y,w,h,vx,vy,start:true})
  }
  const rules=[
    'hero if tick>='+seconds*30+' => lose',
    'hero => add x (right-left)*6; set a 0',
    ...(dynamic?['hero => encounter']:[]),
    'hero if x<16 => set x 16',
    'hero if x>'+bounds+' => set x '+bounds,
    ...ledges.map(({id,checkpoint:mark})=>{
      return 'hero touch '+id+' if vy>=0 && y+h/2-vy<=other.y-other.h/2 => set y other.y-(other.h+h)/2; set vy 0; set a 1'+
        (mark?' ; add checkpoint (checkpoint<'+mark+')*('+mark+'-checkpoint)':'')
    }),
    'hero => add vy 1',
    'hero if b>0 => add b -1',
    'hero if pressAction || pressUp => set b 4',
    ...(stage.doubleJump||shop?['hero if a => set air '+air,
      'hero if !a && air && (pressAction || pressUp) => set vy -13; add air -1; set leap 9; set b 0']:[]),
    'hero if a && b => set vy -14; set b 0',
  ]
  ledges.forEach(({x:centre,y,width:span,id,foe,checkpoint:mark},i)=>{
    const x=platforms[i][0]
    add(id,'bar',stone,centre,y,span,20,0,id.startsWith('lift')?(i%2===0?1:-1)*facing*(stage.world===3?2:1):0)
    if(mark){
      add('flag'+mark,'flower','#B7FF40',x-Math.floor(width/2)+10,y-47,20,74)
    }
    if (i && i<platforms.length-1) {
      add('prize'+i,'coin','#FFC744',x,y-44,26,26)
      if(!equipped)rules.push('hero touch prize'+i+' => add score 10; add collected 1; destroy other')
    }
    if(foe)add('foe'+i,'drone','#F35A64',x,y-22,30,24,0,(i%2===0?1:-1)*facing*(stage.world===1?1:2))
  })
  for(const i of spikes) {
    if(i>=arena)continue
    const [x,y]=platforms[i], [nx,ny]=platforms[i+1]
    add('thorn'+i,'spike','#FF567C',Math.round((x+nx)/2),Math.max(y,ny)-24,30,32)
    if(!shop && stage.powerups!=='shield' && stage.powerups!=='both')rules.push('hero touch thorn'+i+' => set y '+(fall+10))
  }
  if(stage.powerups){
    // The regular coin remains collectible. Offset the pickup along the
    // route so the two icons are both visible on a narrow ledge.
    const pickup=(id:string,i:number,color:string)=>{
      const [x]=platforms[i]
      add(id,'diamond',color,x+facing*34,ledges[i].y-52,32,32)
    }
    if(stage.powerups!=='magnet')pickup('ward',1,'#38E8FF')
    if(stage.powerups!=='shield')pickup('magnet',Math.floor(platforms.length/2),'#FF71A5')
  }
  if(stage.weapon==='blaster')add('shot','bolt','#FFE281',-200,0,26,16)
  if(stage.weapon==='boomerang')add('boomerang','bolt','#FFA743',-200,0,28,28)
  if(stage.boss){
    add('boss','drone','#D4518C',endX-facing*175,endY-40,70,60,0,-facing*(1+stage.world!))
    add('wave','bolt','#FF8B42',-200,endY-20,26,20)
  }
  // A fall keeps the coins already collected. Only a genuine goal contact
  // with the current stage's quota met can trigger a transition or victory.
  for(const [n,ledge] of [0,...checkpoints].entries()){
    const [x,y]=platforms[ledge]
    rules.push('hero if y>'+fall+(stage.world?' && checkpoint=='+n:'')+' => add lives -1; set x '+x+'; set y '+(y-30)+'; set vy 1; set b 0'+
      (stage.dash?'; set burst 0':'')+(stage.doubleJump||shop?'; set air '+air+'; set leap 0':''))
  }
  rules.push('hero if lives<=0 => lose',
    'hero touch goal if collected>='+required+(stage.boss?' && count.boss==0':'')+' => add score 100; win')
  add('goal',final?'heart':'gate',final?'#FF447C':'#FC9CFE',endX,endY-38,44,48)
  add('hero',player?.shape??'hero',player?.color??'#FF9B49',startX,startY-30,32,40,1)
  return {
    kind:'world',schema:1,title:spec.title,description:spec.description,
    ...(spec.style ? {style:spec.style}:{}),...(spec.audio ? {audio:spec.audio}:{}),
    ...(stage.world?{mapWidth:stage.mapWidth,mapHeight:stage.mapHeight}:{}),
    ...(spec.scene3d?{scene3d:spec.scene3d}:{}),
    ...(stage.environment?{environment:stage.environment}:{}),
    ...(spec.coinArt?{coinArt:spec.coinArt}:{}),
    ...(shop?{shop:true as const}:{}),...(quests?{quests:true as const}:{}),
    ...(quests && spec.npcChat?{npcChat:true as const}:{}),
    theme,background:sky,objects,variables:['lives='+campaignLives(spec),'collected=0',...(stage.world?['checkpoint=0']:[]),
      ...(dynamic||quests||spec.scene3d?['region='+stage.world]:[]),...(quests?['mission='+(index+1)]:[]),
      ...(stage.boss?['arena='+platforms[arena][0]]:[]),
      ...(stage.doubleJump||shop?['air='+jumps,'leap=0']:[]),...(stage.dash?['burst=0']:[])],rules,
    instructions:spec.scene3d?['WASD or arrows to move. Space to jump.',stage.weapon?'F to fire.':'',stage.dash?'Shift to dash.':'',
      'Collect '+required+(required===1?' coin':' coins')+(stage.boss?', defeat '+bossInfo(stage.world!).name:'')+' and reach the '+(final?'heart.':'gate.')].filter(Boolean).join(' '):
      equipped?[(stage.doubleJump?'Tap Jump or press Up twice.':'Tap Jump or press Up.'),stage.weapon?'Hold Fire (F).':'',stage.dash?'Tap Dash (Shift or X).':'',
      stage.boss?'Defeat '+bossInfo(stage.world!).name+'.':'','Collect '+required+(required===1?' coin':' coins')+' and reach the '+(final?'heart.':'gate.')].filter(Boolean).join(' '):
      dynamic?'Jump with Up or Action. '+(stage.moving?'Ride moving ledges. ':'')+(stage.enemies?'Stomp enemies. ':'')+
      (stage.boss?'Jump over waves and stomp '+bossInfo(stage.world!).name+' '+bossInfo(stage.world!).hp+' times. ':'')+
      'Collect '+required+(required===1?' coin':' coins')+' and reach the '+(final?'heart.':'gate.'):
      'Move left or right. Jump with Up or Action. Collect '+required+(required===1?' coin':' coins')+
      (final?' and reach the heart.':' and reach the gate.')+(spikes.length?' Avoid spikes.':''),
  }
}
