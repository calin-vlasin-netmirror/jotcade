import type { WorldSpec } from '../game2d/rules'
import {createMaze} from '../game3d/maze'
import type {CreativeProject,Entity,SceneFile} from './types'
import {identifier} from './vm'
import {free} from './collision'
import {createCreative} from './physics'
import {modelRecipes} from './recipes'
import {testProgram} from './free/game'
import {testCustomDuo} from './duo/custom'
import {coreScripts,maxModules,moduleId,sourceBudget,sourceSize,projectBytes} from './free/modules'
import {validKeyboard} from './free/keyboard'
import {validSpatialMaps} from '../game3d/spatialEnvironment'
import {readBrief,briefLimit,notesLimit} from './brief'

const kinds=new Set(['crate','door','guard','item','switch','light','exit','npc','orb','pillar','platform','glass','hazard'])
const color=(s:string)=>typeof s==='string' && /^#[0-9a-fA-F]{6}$/.test(s)
const plain=(s:string,max:number)=>typeof s==='string' && s.length<=max && !/[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(s)
const inRange=(n:number,min:number,max:number)=>Number.isFinite(n)&&n>=min&&n<=max
function exact(o:unknown,names:string){
  const fields=names.split(' ')
  return o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===fields.length&&fields.every(k=>Object.hasOwn(o,k))
}
function requireOk(ok:unknown,message:string):asserts ok {
  if(!ok)throw new Error(message)
}

function validateScene(s:SceneFile,ids:Set<string>){
  requireOk(exact(s,'id name map spawn wall floor sky texture entities')&&identifier(s.id)&&plain(s.name,60)&&s.name.trim(),'Check scene files and names')
  requireOk([s.wall,s.floor,s.sky].every(color)&&['metal','stone','grid','wood','brick','ice'].includes(s.texture),'Use a supported texture and hex palette in '+s.id)
  const map=s.map
  requireOk(Array.isArray(map)&&inRange(map.length,5,64)&&typeof map[0]==='string'&&inRange(map[0].length,5,64)
    &&map.every((r,i)=>typeof r==='string'&&r.length===map[0].length&&/^#[.#]+#$/.test(r)&&(i!==0&&i!==map.length-1||!r.includes('.'))),
    'Use a rectangular 5–64 cell map, # border and . floors for '+s.id)
  const {spawn}=s
  const inside=(x:number,z:number)=>inRange(x,1,map[0].length-1)&&inRange(z,1,map.length-1)&&map[Math.floor(z)]?.[Math.floor(x)]==='.'
  requireOk(exact(spawn,'x z yaw')&&inside(spawn.x,spawn.z)&&inRange(spawn.yaw,-360,360),'Spawn must be on a floor cell in '+s.id)
  // Deliberately optimistic topology test. A scripted door can open or be destroyed.
  const stride=map[0].length,cell=(p:{x:number;z:number})=>Math.floor(p.z)*stride+Math.floor(p.x)
  const reached=new Set([cell(spawn)])
  for(const p of reached)for(const d of [1,-1,stride,-stride]){
    const n=p+d
    if(map[Math.floor(n/stride)][n%stride]==='.')reached.add(n)
  }
  requireOk(Array.isArray(s.entities)&&s.entities.length<=100,'Too many objects in '+s.id)
  for(const e of s.entities){
    requireOk(exact(e,'id kind x z y width depth height color label yaw speed hp radius')&&identifier(e.id)&&!ids.has(e.id),'Use unique object identifiers in '+s.id)
    ids.add(e.id)
    requireOk(kinds.has(e.kind)&&color(e.color)&&plain(e.label,60),'Check kind, color and label on '+e.id)
    requireOk(inside(e.x,e.z),'Move '+e.id+' onto a floor cell in '+s.id)
    requireOk(inRange(e.y,0,12)&&[e.width,e.depth,e.height].every(v=>inRange(v,.05,16))&&inRange(e.yaw,-360,360)&&
      inRange(e.speed,0,12)&&inRange(e.hp,1,1000)&&inRange(e.radius,.1,8),'Invalid object dimensions or properties on '+e.id)
    if(e.kind==='exit')requireOk(reached.has(cell(e)),'No path to exit '+e.id+' even with doors open')
  }
}

import {validStudioScene} from '../studio3d/scene'

export function checkProject(value:unknown):string[]{
  try{
    const p=value as CreativeProject
    const program=p?.format==='2d'||p?.format==='3d'
    const audio=program&&p.audio!==undefined
    const keyboard=program&&p.keyboard!==undefined
    requireOk(exact(p,'version title objective memory scenes scripts'+(program?' format':'')+(audio?' audio':'')+
      (keyboard?' keyboard':'')+(p?.environments!==undefined?' environments':'')+(p?.studio!==undefined?' studio':''))&&p.version===1,'Unsupported project version')
    requireOk(!keyboard||validKeyboard(p.keyboard),'Check keyboard controls')
    requireOk(!audio||p.audio==='silent'||p.audio==='no-effects'||p.audio==='no-music','Check the project audio setting')
    requireOk(plain(p.title,60)&&p.title.trim()&&plain(p.objective,180)&&p.objective.trim()&&typeof p.memory==='string'&&
      plain(p.memory.replace(/[\n\r\t]/g,' '),briefLimit+notesLimit+64),'Check title, objective or design notes')
    const {brief,notes}=readBrief(p.memory)
    requireOk(brief.length<=briefLimit&&notes.length<=notesLimit,'Check title, objective or design notes')
    if(p.studio!==undefined)requireOk(p.format!=='2d'&&validStudioScene(p.studio),'Check the Studio 3D scene')
    const byteLimit=p.format?projectBytes:60000
    requireOk(new TextEncoder().encode(JSON.stringify(p.studio?{...p,studio:undefined}:p)).length<=byteLimit,'Project exceeds '+byteLimit/1000+' KB')
    if(program){
      requireOk(Array.isArray(p.scenes)&&!p.scenes.length&&Array.isArray(p.scripts)&&inRange(p.scripts.length,3,3+maxModules)&&
        p.scripts.every((f,j)=>exact(f,'id source')&&(j<3?f.id===coreScripts[j]:moduleId(f.id))&&typeof f.source==='string'&&
          f.source.trim()&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/.test(f.source)),
        'Provide init, update and draw in order, then up to '+maxModules+' lowercase modules.')
      requireOk(new Set(p.scripts.map(f=>f.id)).size===p.scripts.length,'Use unique script and module names')
      requireOk(sourceSize(p.scripts)<=sourceBudget,'Program exceeds '+sourceBudget+' characters')
      requireOk(validSpatialMaps(p),'Check the 3D environment settings')
      testProgram(p)
      testCustomDuo(p)
      return []
    }
    requireOk(Array.isArray(p.scenes)&&inRange(p.scenes.length,1,8)&&Array.isArray(p.scripts)&&inRange(p.scripts.length,1,16),'Use 1–8 scenes and 1–16 script files')
    const ids=new Set<string>()
    for(const s of p.scenes)validateScene(s,ids)
    requireOk(validSpatialMaps(p),'Use one valid environment per map')
    requireOk(ids.size<=200&&new Set(p.scenes.map(s=>s.id)).size===p.scenes.length,'Use unique scene IDs and at most 200 objects')
    for(const f of p.scripts)requireOk(exact(f,'id source')&&identifier(f.id)&&typeof f.source==='string'&&f.source.trim()
      &&f.source.length<=8000&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\u202a-\u202e\u2066-\u2069]/.test(f.source),'Check each script name and source (max 8000 characters)')
    requireOk(new Set(p.scripts.map(s=>s.id)).size===p.scripts.length,'Use unique script IDs')
    modelRecipes(p)
    const game=createCreative(p)
    requireOk(free(p.scenes.find(s=>s.id===game.state.scene)!.map,game.state.entities,game.state.x,game.state.y,game.state.z),
      'The player starts inside a wall or a solid object. Move the spawn to a clear floor cell.')
    for(let i=0;i<32&&game.state.status==='running';i++)game.step()
    requireOk(game.state.status==='running'&&Number.isFinite(game.state.x+game.state.z),'Game ends at spawn before the player can act')
    // Exercise input-dependent event chains. Finishing during active play is legal.
    for(let i=0;i<36&&game.state.status==='running';i++){
      game.step({forward:i<20?1:0,right:i>=20?1:0,fire:i===1,reload:i===3,jump:i===4,use:i%8===0})
    }
    requireOk(Number.isFinite(game.state.x+game.state.z+game.state.y+game.state.hp),'Invalid simulation state')
    return []
  }catch(error){return [(error as Error).message||'Check the project files']}
}

export function projectFiles(p:CreativeProject){
  const {scenes,scripts,...manifest}=p
  return [
    {path:'game.json',content:JSON.stringify({...manifest,memory:undefined,scenes:scenes.map(s=>s.id),scripts:scripts.map(f=>f.id)},null,2)},
    {path:'design.md',content:p.memory},
    ...scenes.map(s=>({path:'scenes/'+s.id+'.json',content:JSON.stringify(s,null,2)})),
    ...scripts.map(f=>({path:'scripts/'+f.id+(p.format?'.js':'.jot'),content:f.source})),
  ]
}

export {creativeWorld} from './world'

export function fromBunker(world:WorldSpec):CreativeProject{
  const scene=world.scene3d
  if(!scene?.maze)throw new Error('Select a first-person maze')
  const m=createMaze(scene.maze,scene.seed)
  const map=Array.from({length:m.size},(_,i)=>m.walls.slice(i*m.size,(i+1)*m.size).map(w=>w?'#':'.').join(''))
  const entities:Entity[]=[]
  const add=(kind:Entity['kind'],id:string,label:string,point:{x:number;z:number},color:string,props:Partial<Entity>={})=>{
    entities.push({id,kind,x:point.x,z:point.z,y:0,width:.42,height:.6,depth:.42,hp:1,radius:.62,speed:0,yaw:0,color,label,...props})
  }
  const lines:string[]=[]
  const colors=['#35DAFF','#FFBE38','#DE79FF']
  m.doors.forEach((door,i)=>{
    const n=i+1
    add('door','gate'+n,'Gate '+n,door,colors[i],{width:door.axis==='x'?1:.18,depth:door.axis==='z'?1:.18,height:2.6})
    add('item','card'+n,'Access card '+n,m.keys[i],colors[i])
    add('item','ammo'+n,'Ammo',m.ammoPacks[i],'#BCD7E3')
    lines.push('on touch card'+n+' -> hide card'+n+'; open gate'+n+'; set access'+n+' 1; sound power; message Gate '+n+' unlocked',
      'on touch ammo'+n+' -> hide ammo'+n+'; ammo 12; sound coin')
  })
  m.enemies.forEach((guard,i)=>add('guard','guard'+(i+1),'Sentry',guard,'#FF556E',{height:1.5,speed:guard.mode?1.5:0,hp:2}))
  add('exit','exit','Evacuation',m.exit,'#64FF97',{height:1.9})
  lines.push('on touch exit if '+m.keys.map((_,i)=>'access'+(i+1)+' == 1').join(' and ')+' -> win')
  return {version:1,title:world.title,objective:world.description||'Find the cards and reach the exit.',
    ...(world.atmosphere?{environments:[{id:'bunker',environment:world.atmosphere}]}:{}),
    memory:'Imported Iron Bunker layout. Keep door and access card pairs unless requested.',
    scenes:[{id:'bunker',name:'Iron Bunker',map,spawn:{x:m.x,z:m.z,yaw:0},wall:'#536882',floor:'#24374A',sky:'#081221',texture:'metal',entities}],
    scripts:[{id:'mission',source:lines.join('\n')}]}
}
