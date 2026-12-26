import {decorations,environmentChoices,validEnvironment,type StageEnvironment} from '../src/game3d/environment'
import type {WorldSpec} from '../src/game2d/rules'
import type {StageSpec} from '../src/game2d/stages'
import {requestedChange} from './artDirection'
import {buildContext, PreviewError, structuredBody, type ChatHistory} from './openai'

const object=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const attributes={
  ...Object.fromEntries(Object.entries(environmentChoices).map(([k,options])=>[k,{
    type:[typeof options[0]==='number'?'integer':'string','null'],enum:[...options,null],
  }])),
  decor:{type:['array','null'],items:{type:'string',enum:decorations},maxItems:4},
  accent:{type:['string','null'],pattern:'^#[a-fA-F0-9]{6}$'},
}
export const environmentSchema={type:'array',maxItems:15,items:object({
  stages:{type:'array',items:{type:'integer',minimum:1,maximum:15},maxItems:15},...attributes,
})}
export const environmentGuide=[
  'Design original playable scenery. Output environments as visual changes only. Stages use absolute numbers starting at 1. Worlds group consecutive stages by five (world 2 = stages 6–10).',
  'Each entry covers the listed stages. Use stages:[] for one shared design across the entire selection. Group identical changes. For distinct worlds or levels create separate cohesive designs. One entry per group, no overlaps. Never target outside the selection.',
  'For a new landscape choose coherent biome, lighting, surface, landmark, vegetation, density (0 none to 3 dense), weather, intensity (1 light to 3 strong), mist (0 none to 3 thick), ornate accent hex, up to four unique decor details. Use moonlight for night. Fireflies can be decor with rain. For a minor change use null for each untouched field. A decor list replaces existing decor. Keep unrelated details. For an unsupported request use [].',
].join(' ')

export const environmentHeader=/^Environment \[(All stages|Stage \d+|World \d+)\]:\s*/i
export function wantsEnvironment(text:string){
  return environmentHeader.test(text) || /\b(?:environment\w*|scenery|landscape\w*|backdrop\w*|weather|rain(?:s|y|fall|ing|storm)?|snow\w*|fog\w*|mist(?:s|y)?|sandstorm\w*|embers?|firefl\w+|decor\w*|vegetati\w*|lighting|illumination|foliage|forest\w*|woods|woodland|pines?|trees?|mushrooms?|palms?|volcan\w*|tundra|desert\w*|meadow\w*|waterfalls?|lanterns|ruins?|lava|dawn|overcast|peisaj\w*|vreme\w*|meteo\w*|ploaie|plou\w*|ploi\w*|ninso\w*|ning\w*|nins\w*|zapada|ceata|cetos\w*|licuric\w*|padur\w*|copac\w*|arbor\w*|braz\w*|brad\w*|ciuperc\w*|palmier\w*|vulcan\w*|cascad\w*|felinar\w*|ruin\w*|ilumina\w*|lumina\w*|rasarit\w*|biom\w*)\b/.test(text) ||
    (/\b(?:stage|level|nivel(?:ul)?|stagiu(?:l)?|etapa|world|lumea?)\s*#?\d+\b/.test(text) &&
    /\b(?:night|moonlight|sunset|daytime|sky|atmospher\w*|noapte\w*|apus\w*|cer\w*|atmosfer\w*)\b/.test(text))
}

// The dedicated dialog is a hard scope boundary, even if the text also mentions
// other levels. For unambiguous numbered chat requests enforce that boundary too.
export function environmentSelection(stages:StageSpec[],text:string) {
  const header=text.match(environmentHeader)
  const request=(header?.[1]??text).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
    .replace(/\b(?:first world|prima lume)\b/g,'world 1')
    .replace(/\b(?:second world|a doua lume|lumea a doua)\b/g,'world 2')
    .replace(/\b(?:third world|a treia lume|lumea a treia)\b/g,'world 3')
    .replace(/\b(?:last world|ultima lume)\b/g,'world '+stages.at(-1)?.world)
    .replace(/\b(?:last (?:level|stage)|ultimul (?:nivel|stagiu))\b/g,'stage '+stages.length)
  const all=stages.map((_,i)=>i+1)
  const specified=new Set<number>()
  const matches=request.matchAll(/\b(stages?|levels?|nivel(?:ul|uri(?:le)?)?|stagi(?:u(?:l)?|i(?:le)?)|etap[ae]|worlds?|lum(?:ea?|i(?:le)?))\s*#?(\d+(?:\s*(?:[-–,]|si|and|to|pana la)\s*#?\d+)*)\b/g)
  for(const m of matches){
    const world=/^(?:world|lum)/.test(m[1])
    const numbers=m[2].split(/\s*(?:,|si|and)\s*#?/)
    for(const token of numbers){
      const [first,last=first]=token.split(/\s*(?:[-–]|to|pana la)\s*#?/).map(Number)
      if(first<1 || last<first || last>(world?(stages.at(-1)?.world??0):stages.length))
        throw new PreviewError(422,'Choose an existing world or stage.','environment_scope')
      const target=all.filter(k=>{
        const index=world?(stages[k-1].world??0):k
        return index>=first && index<=last
      })
      if(!target.length)throw new PreviewError(422,'Choose an existing world or stage.','environment_scope')
      target.forEach(k=>specified.add(k))
    }
  }
  const selected=specified.size?[...specified].sort((a,b)=>a-b):all
  return {selected,strict:!!header || !!specified.size || /\b(?:every|each|all|toate|fiecare)\b/.test(request)}
}

export function resetEnvironment(base:WorldSpec,prompt:string) {
  if(!base.scene3d || !base.stages || !environmentHeader.test(prompt) ||
    prompt.replace(environmentHeader,'')!=='Reset environment to default.')return
  const {selected}=environmentSelection(base.stages,prompt)
  const stages=base.stages.map((s,i)=>{
    if(!s.environment || !selected.includes(i+1))return s
    const {environment,...stage}=s
    return stage
  })
  return {...base,stages}
}

// Cosmetic edits have a separate, narrow response schema. In particular the
// provider cannot rename the game, change stage counts, remove quests or edit
// a single object in the physics simulation through this path.
export function prepareEnvironment(prompt:string,base:WorldSpec,history?:ChatHistory){
  const text=requestedChange(prompt,history)
  const selection=environmentSelection(base.stages!,text)
  const current=base.stages!.flatMap((s,i)=>selection.selected.includes(i+1)
    ? [{stage:i+1,world:s.world,theme:s.theme,environment:s.environment}]:[])
  const explicit=environmentHeader.test(prompt)
  const body=structuredBody({
    name:'jotcade_environment_v1',schema:object({environments:environmentSchema}),maxOutput:3200,
    instructions:[buildContext,environmentGuide,'Use selection as the authoritative list of allowed stage numbers. Cover the full selection when strict=true. Understand any language.'].join(' '),
    input:JSON.stringify({...selection,current,scene:base.scene3d,history:explicit?undefined:history,request:prompt}),
  })
  if(new TextEncoder().encode(body).length>26*1024)throw new PreviewError(413,'Shorten the environment prompt.','context')
  return {environmentOnly:true as const,base,body,selection,design:false}
}

export function sceneryOnly(text:string){
  if(environmentHeader.test(text))return true
  // Keep combined scenery and mechanics edits on the full adventure path.
  const action=text.replace(/\b(?:pastreaza|keep|preserve|fara sa schimbi|do not change|nu modifica|nu schimba)\b[^.,!?]*/g,'')
  return !/\b(?:enemies|enemy|inamic\w*|patrol\w*|boss\w*|jump\w*|sarit\w*|speed|lives|vieti|seconds?|secunde|dash|blaster|arme?|weapon\w*|coins?|moned\w*|abilit\w*|camera|shop|magazin\w*|quest\w*|misiun\w*|npc\w*|music\w*|muzic\w*|audio|sound\w*|hero|erou\w*|personaj\w*|route|trase\w*|difficulty|dificultat\w*|spikes?|moving|mobile|rename|redenum\w*|third.person|first.person|zigzag|doublejump)\b/.test(action)
}

function defaults(game:WorldSpec,stage:StageSpec):StageEnvironment{
  const scene=game.scene3d!
  const ocean=stage.theme==='ocean',space=stage.theme==='neon'||stage.theme==='space'
  return {biome:ocean?'coast':space?'cosmic':'meadow',lighting:scene.sky,surface:scene.surface,landmark:scene.landmark,
    vegetation:ocean?'palms':space?'crystals':'oaks',density:2,weather:'clear',intensity:1,mist:0,decor:[],accent:'#FFBB55'}
}

export function applyEnvironments(game:WorldSpec,plans:unknown,selection:{selected:number[];strict:boolean}){
  function invalid():never {throw new PreviewError(422,'Invalid environment.','environment')}
  if(!game.scene3d || !game.stages || !Array.isArray(plans) || !plans.length || plans.length>15)return invalid()
  const stages=game.stages.slice()
  const seen=new Set<number>()
  const keys=Object.keys(attributes)
  for(const entry of plans){
    if(!entry || typeof entry!=='object' || Array.isArray(entry) ||
       Object.keys(entry).length!==keys.length+1 || keys.some(k=>!Object.hasOwn(entry,k)) ||
       !Array.isArray(entry.stages) || entry.stages.length>15)return invalid()
    const values=Object.fromEntries(keys.filter(k=>entry[k]!==null).map(k=>[k,entry[k]]))
    if(!Object.keys(values).length)return invalid()
    for(const target of entry.stages.length?entry.stages:selection.selected){
      if(!selection.selected.includes(target) || !Number.isInteger(target) || seen.has(target))return invalid()
      const stage=stages[target-1]
      if(!stage)return invalid()
      const environment={...(stage.environment??defaults(game,stage)),...values}
      if(!validEnvironment(environment))return invalid()
      if(environment.vegetation==='none' || environment.density===0){
        if(values.vegetation && values.vegetation!=='none' && values.density==null)environment.density=2
        else {environment.vegetation='none'; environment.density=0}
      }
      stages[target-1]={...stage,environment}
      seen.add(target)
    }
  }
  if(selection.strict && seen.size!==selection.selected.length)return invalid()
  return {...game,stages}
}
