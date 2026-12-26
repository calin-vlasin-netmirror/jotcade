import type {CreativeProject} from '../src/creative/types'
import type {Scenario} from './creativeScenarios'
import {checkProject} from '../src/creative/project'
import {applyCreative} from './creativeFiles'
import {missionMap,type Cell} from './missionMap'
import {missionProp} from './missionProps'
import {PreviewError} from './openai'

const plain=(s:string)=>s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
export function missionIntent(intent:string){
  const s=plain(intent)
  // Reserve this generator for a single, indoor, command-room extraction.
  // Other FPS requests and all edits use the general scene/script generator.
  return /\b(?:maze|labirint\w*)\b/.test(s)&&
    /\b(?:command (?:room|center|centre)|(?:camera|sala|centr\w+) (?:de )?comanda)\b/.test(s)&&
    /\b(?:document\w*|plans?|planuri\w*|files|ofiter\w*|officer)\b/.test(s)&&
    /\b(?:exit|extract\w*|escape|evac\w*|iesi\w*)\b/.test(s)&&
    /\b(?:single|one|un(?:ul)? singur|o singura|1)[ -]+(?:stag\w*|level|map|nivel|harta|misiune)\b/.test(s)&&
    !/\b(?:[2-9]\d*|two|three|doua|trei)\s+(?:stages|levels|maps|stagii|nivel\w*|harti)\b/.test(s)
}

const choice=(...values:string[])=>({type:'string',enum:values})
const amount=(maximum:number)=>({type:'integer',minimum:0,maximum})
const toggle={type:'boolean'}
const properties={
  result:choice('project','unsafe','rights','unsupported'),title:{type:'string'},
  size:choice('small','medium','large'),seed:amount(65535),
  objective:choice('documents','officer'),patrols:amount(8),medkits:amount(4),ammo:amount(4),
  automatic:toggle,music:toggle,pulse:toggle,
  material:choice('stone','metal','brick'),light:choice('amber','cold','red'),
}
export function missionRequest(policy:string){
  return {name:'jotcade_fps_mission_v1',
    schema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
    instructions:[policy,
      'Design one original first-person command bunker extraction. Choose a distinct title under 60 characters and a maze seed. Return project for supported original games. Use rights, unsafe or unsupported for refusals.',
      'The engine builds connected corridors, side rooms, a central command room, patrol combat, player health, starting pistol and locked extraction. Choose documents (destroy with Use) if alternatives are offered, or officer if required. Objective must precede extraction.',
      'Match the request, including size, automatic weapon pickup, ammo crates, medkits, pulsing lights and original tense background music. Choose stone for concrete. For medium guarded mazes prefer 4-6 patrols and 2-3 of each supply unless specified.',
    ].join(' ')}
}

const sizes={small:19,medium:23,large:27}
const lights={amber:'#FFAD58',cold:'#72CEFF',red:'#FF493C'}
function invalid():never{throw new PreviewError(422,'Invalid command mission settings.','rules')}

// Use the same input simulator as the reviewer. This verifies playability
// with real collision, live patrols and damage, without mutating the game.
export function missionRuns(project:CreativeProject):Scenario[]{
  const {spawn,entities,map}=project.scenes[0]
  const right=(entities.find(e=>e.id==='gun')?.x??Infinity)>spawn.x
  const stride=(n:number)=>Math.round(n*30/3.3)
  const up='up '+stride(2)
  const cross='up '+stride((map.length>>1)-5)
  const out=(right?'right ':'left ')+stride(4)
  const back=(right?'left ':'right ')+stride(4)
  const approach=[up,out,cross,back]
  const extract=[up,back,cross,out,up]
  const target=entities.some(e=>e.id==='archive')?[up,'use']:[entities.some(e=>e.id==='gun')?'fire 22':'fire 60',up]
  return [
    {name:'Exit before the objective',actions:[...approach,up,...extract].join(';'),expect:'running',score:0},
    {name:'Clear command and extract',actions:[...approach,...target,...extract].join(';'),expect:'won',score:0},
  ]
}

export function compileMission(raw:Record<string,unknown>,intent:string){
  if(raw.result!=='project')return applyCreative({result:raw.result})
  const {title,size,seed,objective,patrols,ammo,medkits,automatic,music,pulse,material,light}=raw
  const count=(n:unknown,max:number):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=max
  if(typeof title!=='string'||!count(seed,65535)||!count(patrols,8)||!count(medkits,4)||!count(ammo,4)||
    (objective!=='documents'&&objective!=='officer')||(material!=='stone'&&material!=='metal'&&material!=='brick')||
    (light!=='amber'&&light!=='cold'&&light!=='red')||(size!=='small'&&size!=='medium'&&size!=='large')||
    typeof automatic!=='boolean'||typeof music!=='boolean'||typeof pulse!=='boolean')invalid()
  const {map,mid,end,guards,gun,meds,ammo:supplies,lamps}=missionMap(sizes[size],seed)
  const words=plain(intent)
  const wartime=/\b(?:nazi\w*|wwii|ww2|world war (?:ii|2)|doilea razboi mondial)\b/.test(words)
  const banners=wartime&&/\b(?:svastic\w*|swastika\w*)\b/.test(words)&&
    !/\b(?:fara|without|no|exclude|avoid|evita|nu)\b.{0,45}\b(?:svastic\w*|swastika\w*)\b/.test(words)
  const accent=lights[light]
  const entities:string[]=[],art:string[]=[]
  const add=(id:string,kind:string,[x,z]:Cell,details:string)=>{
    entities.push(`${id} ${kind} ${x+.5} ${z+.5} ${details}`)
  }
  const files=objective==='documents'
  const task=files?'Destroy the plans (E)':'Eliminate the officer'
  const rules=[
    'on start -> weapon pistol; '+(music?'music battle; ':'')+'message '+(wartime?'Allied infiltration. ':'')+task+' in central command. Look for the lamps.',
    'on touch evac if cleared == 0 -> message Exit locked. '+task+' at central command first.',
    'on touch evac if cleared == 1 -> win',
  ]
  const unlock='set cleared 1; color evac #5DFFAB; color beacon #5DFFAB; sound power; message Command secured. Reach the green exit on the far side.'
  add('evac','exit',[mid,1],'#FF3838 width=0.94 height=2.1 depth=0.3 radius=0.46 | Extraction')
  add('beacon','light',[mid,1],'#FF3838 y=2.4 | Exit signal')
  if(files){
    add('archive','switch',[mid,mid],'#FFBE40 width=0.9 height=1.12 depth=0.64 radius=0.85 | Destroy plans')
    art.push(...missionProp('archive','archive'))
    rules.push('on touch archive -> message Press E to destroy the command documents.',
      'on use archive -> hide archive; '+unlock)
  }else{
    add('officer','guard',[mid,mid],'#A64236 speed=0 hp=5 yaw=180 height=1.55 | Command officer')
    rules.push('on kill officer -> '+unlock)
  }
  guards.slice(0,patrols).forEach((cell,i)=>{
    add('patrol'+i,'guard',cell,`#6C775D speed=1.32 hp=2 yaw=${(i%4)*90} height=1.48 | ${wartime?'Nazi':'Bunker'} patrol ${i+1}`)
  })
  if(automatic){
    add('gun','item',gun,'#51DFFA width=0.92 depth=0.28 height=0.53 radius=0.4 | Machine gun')
    art.push(...missionProp('gun','gun'))
    rules.push('on touch gun -> hide gun; weapon automatic; ammo 32; sound power; message Machine gun equipped. Hold fire for bursts.')
  }
  for(const [kind,points] of [['supply',supplies.slice(0,ammo)],['kit',meds.slice(0,medkits)]] as const){
    points.forEach((cell,i)=>{
      const id=kind+i,heal=kind==='kit'
      add(id,'item',cell,(heal?'#EF3339':'#FFB633')+' width=0.54 height=0.4 radius=0.38 | '+(heal?'First aid':'Ammunition'))
      art.push(...missionProp(id,kind))
      rules.push(`on touch ${id} -> hide ${id}; ${heal?'heal 40':'ammo 32'}; sound power; message ${heal?'First aid +40':'Ammo +32'}`)
    })
  }
  lamps.forEach((cell,i)=>{
    add('lamp'+i,'light',cell,(i===4?'#FFB145':accent)+' y=2.25 | Service lamp')
    if(pulse)art.push('// @scene pulse lamp'+i)
  })
  if(banners)for(const side of [-1,1]){
    const id=side===1?'eastFlag':'westFlag'
    add(id,'switch',[mid+side,mid-2.43],'#B21921 y=0.85 width=0.89 height=1.32 depth=0.1 | Enemy garrison banner')
    art.push(...missionProp(id,'banner'))
  }
  const project=applyCreative({
    result:'project',title,objective:task+' in the central command room, then reach the green extraction gate opposite your start.',
    memory:`Single-stage ${wartime?'WWII Allied':'covert'} bunker infiltration. Seed ${seed}. Keep the exit locked until central command is cleared.`,
    removeScenes:[],removeScripts:[],
    scenes:[{id:'bunker',name:'Command bunker',map,spawn:`${mid+.5} ${end+.5} 0`,wall:'#626666',floor:'#22262B',
      sky:'#0A1017',texture:material,entities,removeEntities:[]}],
    scripts:[{id:'mission',source:rules},...(art.length?[{id:'models',source:art}]:[])],
  })
  project.environments=[{id:'bunker',environment:{theme:'bunker',lighting:'emergency',material,
    vegetation:'none',density:0,weather:'clear',intensity:1,mist:1,decor:['vents','pipes','cables','lights'],accent}}]
  const errors=checkProject(project)
  if(errors.length)throw new PreviewError(422,errors[0],'rules')
  return project
}
