import type { TokenUsage } from '../src/admin-types'
import { checkWorld, type WorldSpec } from '../src/game2d/rules'
import { campaignLives, campaignStages, type StageSpec } from '../src/game2d/stages'
import { defaultScene3D, sceneChoices, validScene3D } from '../src/game3d/spec'
import { instructions3d, moonlitAdventure } from '../src/game3d/adventure'
import { buildContext, PreviewError, requestStructured, structuredBody, type ChatHistory } from './openai'
import { requestedChange } from './artDirection'
import { applyFeatures, featureRequest } from './campaignFeatures'
import { isJumper, requestedStages, stageSummary } from './campaign'
import { applyStageResponse, scrollingFields } from './openaiStages'
import { coinInstructions, coinSchema, readCoinDesign, wantsCoinDesign, withCoinDesign } from './coinDesign'
import { applyMaze, isMazePrompt, prepareMaze, wantsMaze } from './maze'
import {applyEnvironments, environmentGuide, environmentHeader, environmentSchema, environmentSelection, prepareEnvironment, sceneryOnly, wantsEnvironment} from './environment'

export function wantsAdventure(prompt:string,history?:ChatHistory,editing=false) {
  const latest=requestedChange(prompt,history)
  const mode=(text:string)=>{
    const clean=text.replace(/\b(?:not|no|without|fara|nu(?: mai)?(?: vreau)?|instead of|din|from) (?:un joc |in )?([23])[ -]?d\b/g,(_,n)=>n==='3'?'2d':'3d')
    if (/\b2[ -]?d\b/.test(clean) && !/\b(?:to|into|in|la) 3[ -]?d\b/.test(clean))return '2d'
    if (isMazePrompt(clean)||/\b(?:3[ -]?d|tridimensional\w*|three[ -]dimensional)\b/.test(clean))return '3d'
  }
  const direct=mode(latest)
  if(direct || editing)return direct==='3d'
  // A follow-up such as "add a tower too" should retain an agreed dimension.
  for(const item of [...(history??[])].reverse())if(item.role==='user'){
    const prior=mode(requestedChange(item.text))
    if(prior)return prior==='3d'
  }
  return false
}

const object=(properties:Record<string,unknown>)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const choice=(...values:string[])=>({type:'string',enum:values})
const integer=(minimum:number,maximum:number)=>({type:'integer',minimum,maximum})
const sceneFields={
  ...Object.fromEntries(Object.entries(sceneChoices).map(([key,values])=>[key,choice(...values)])),
  seed:integer(1,99999), heroColor:{type:'string',pattern:'^#[0-9A-Fa-f]{6}$'},
}
const toggle={type:'boolean'}
const shape={
  result:choice('adventure','unsupported','rights','unsafe'),
  title:{type:'string'},description:{type:'string'},scene:object(sceneFields),
  count:integer(1,15),lives:integer(1,9),audio:choice('music','effects','both','off'),
  shop:toggle,quests:toggle,npcChat:toggle,
  changes:{type:'array',items:object({...scrollingFields,stage:integer(-5,15)})},
}
const instructions=[
  'Create or edit an original playable 3D platform adventure in Jotcade. Understand requests in any language. Output only the structured plan. Never return code or links.',
  'Return adventure when supported. Use rights for recreating copyrighted games, protected assets or recognizable protected characters. Style references and shared mechanics are welcome. Invent original designs. Use unsafe for unsafe requests, unsupported for unrelated genres and impossible mechanics.',
  'Three-dimensional jumps across floating islands, movement along and across the path, collect coins, activate flags, defeat guardians and reach the exit. Each map has two checkpoint flags and 16 to 23 coins. Last exit is a heart. No vehicles, multiplayer, free roaming or uploads.',
  'Use short original title (60 characters max) and plain description (160 max). Use existing text on edits unless asked to change it. Use a six-digit hex heroColor. Choose style, camera, route, sky, hero, landmark, surface and integer seed. Keep seed stable on edits unless explicitly changing terrain.',
  'Return full scene, audio, lives, stage count and feature booleans. Preserve existing choices except as requested. Conversion to 3D keeps current progression. 1 to 15 progressively harder stages, grouped in worlds of 5. Count is total stages. For 3 worlds use 15. For one short level use 1.',
  'Shop includes inventory, upgrades paid in coins. Quests enable NPC dialogue, choices and rewards. npcChat requires quests and enables free conversation, memory and linked missions. For guided AI adventures enable both.',
  'Changes is an ordered array of stage overrides. Use [] if none. For all stages set stage=0, all world finales -1, last stage -2, world 1 -3, world 2 -4, world 3 -5. Positive numbers select just that stage. Prefer grouped edits. Do not repeat an entry per stage for shared settings.',
  'Unscoped abilities like double jump apply to every level. If a final boss and a global ability are both requested, use two overrides, stage 0 for the ability and stage -2 for the boss.',
  'Null and keep leave individual settings alone. Mirror false unless requested. Stage names max 40 letters, numbers or spaces. Width 60–128, required coins 1–16 or up to available, seconds minSeconds to 90 (use 60–90 for new maps). Boss only on finales, moving means moving platforms, enemies patrol, doubleJump, dash, weapons and pickups work on any stage. For new games choose suitable options, e.g. enable doubleJump. Unspecified mechanics start off.',
  'In edits preserve current features unless requested otherwise. Use actual settings for questions and never substitute text changes for gameplay.', buildContext,
].join(' ')

export function prepareAdventure(prompt:string, base?:WorldSpec, history?:ChatHistory){
  if(base?.scene3d && base.stages && environmentHeader.test(prompt))return prepareEnvironment(prompt,base)
  if(wantsMaze(prompt,history,base))return prepareMaze(prompt,base,history)
  if(base && !isJumper(base))throw new PreviewError(422,'Convert a platformer or start a new 3D game.','unsupported')
  const count=requestedStages(prompt,history)
  const text=requestedChange(prompt,history)
  const scenery=wantsEnvironment(text)
  const resize=/\b(?:resize|extend|expand|increase|reduce|truncate|mareste|extinde|redu|scurteaza|schimba numarul)\b/.test(text)
  if(scenery && base?.scene3d && base.stages && sceneryOnly(text) && (!resize || count===undefined || base.stages.length===count))
    return prepareEnvironment(prompt,base,history)
  if(count!==undefined && (count<1||count>15))throw new PreviewError(422,'Use 1–15 stages.','unsupported')
  const current=base && {
    title:base.title,description:base.description,scene:base.scene3d,theme:base.theme,
    lives:campaignLives(base),count:base.stages?.length??1,audio:base.audio??'off',
    shop:!!base.shop,quests:!!base.quests,npcChat:!!base.npcChat,
    stages:stageSummary(base)?.map(({mission,region,mapWidth,mapHeight,...stage})=>stage),
  }
  const design=wantsCoinDesign(prompt,history)
  const features=featureRequest(text)
  const preserve=!!base?.scene3d && !features && count===undefined &&
    /\b(?:keep|preserve|pastreaza|nu schimba|nu modifica)\b.{0,60}\b(?:gameplay\w*|mecanic\w*|mechanics|regulile)\b/.test(text)
  const fields={...shape,...(design?{coinArt:coinSchema}:{}),...(scenery?{environments:environmentSchema}:{})}
  const body=structuredBody({
    name:'jotcade_3d_v1',instructions:[instructions,design?coinInstructions:'',scenery?environmentGuide+
      ' Use environments for scenery, including all weather and biome requests. Keep global scene settings intact on edits to individual stages.':''].join(' '),schema:object(fields),maxOutput:3200,
    input:JSON.stringify({current,history,request:prompt,requestedTotal:count}),
  })
  if(new TextEncoder().encode(body).length>26*1024)throw new PreviewError(413,'Try a shorter request.','context')
  return {body,base,count,design,fields,features,preserve,scenery,text}
}

function invalid():never {throw new PreviewError(422,'Check your 3D game settings.','rules')}
function exact(input:Record<string,unknown>,fields:object){
  return Object.keys(input).length===Object.keys(fields).length && Object.keys(fields).every(key=>Object.hasOwn(input,key))
}
const selected=(id:number,i:number,levels:StageSpec[])=>id===0 || (id>0 ? i+1===id :
  id===-1 ? levels[i].world!==levels[i+1]?.world : id===-2 ? i===levels.length-1 : levels[i].world===-id-2)

export function applyAdventure(request:ReturnType<typeof prepareAdventure>, output:Record<string,unknown>):WorldSpec {
  if('maze' in request)return applyMaze(request,output)
  if('environmentOnly' in request){
    if(!output || Object.keys(output).length!==1)throw new PreviewError(422,'Check the environment.','environment')
    const proposal=applyEnvironments(request.base,output.environments,request.selection)
    if(!checkWorld(proposal).ok)throw new PreviewError(422,'The proposed environment is too large.','environment')
    if(JSON.stringify(proposal)===JSON.stringify(request.base))throw new PreviewError(422,'Environment unchanged.','no_change')
    return proposal
  }
  const {result,title,description,scene,changes,lives,audio,shop,quests,npcChat}=output
  if(result==='rights'||result==='unsafe'||result==='unsupported')
    throw new PreviewError(422,'Use an original 3D platform adventure.',result)
  if(result!=='adventure'||!exact(output,request.fields)||!validScene3D(scene)||scene.route==='maze'||typeof title!=='string'||typeof description!=='string'||
      !Number.isInteger(output.count)||Number(output.count)<1||Number(output.count)>15||
      !Number.isInteger(lives)||Number(lives)<1||Number(lives)>9||typeof shop!=='boolean'||typeof quests!=='boolean'||
      typeof npcChat!=='boolean'||!Array.isArray(changes)||changes.length>32||
      typeof audio!=='string'||!shape.audio.enum.includes(audio))return invalid()
  const count=request.count??Number(output.count)
  const {base}=request
  const template=moonlitAdventure()
  const theme=base?.theme??(scene.style==='sci-fi'?'space':scene.sky==='sunset'?'dusk':'garden')
  // Preserve hand-authored scrolling geometry. Only rebuild short, screen-sized
  // routes on conversion. A resized world's guardian follows its last gate.
  const stages=campaignStages(theme,count,true).map((initial,i)=>{
    const old=base?.stages?.[i]
    const stage={...(old?.world?old:initial)}
    if(old && !old.world){stage.name=old.name;stage.theme=old.theme}
    // Preserve the field order for unchanged maps. Studio compares the
    // serialized level data when describing a preview to its creator.
    if((i===count-1 || i%5===4) && base?.stages?.some(s=>s.world===stage.world && s.boss))stage.boss=true
    else delete stage.boss
    return stage
  })
  const merged=new Map<number,Record<string,unknown>>()
  for(const patch of changes){
    if(!patch || typeof patch!=='object' || Array.isArray(patch) || !exact(patch,scrollingFields) ||
       !Number.isInteger(patch.stage) || patch.stage< -5 || patch.stage>count || typeof patch.mirror!=='boolean')return invalid()
    let matched=false
    for(const [index,stage] of stages.entries()){
      if(!selected(patch.stage,index,stages))continue
      matched=true
      const finale=stage.world!==stages[index+1]?.world
      if(patch.stage>0 && patch.boss===true && !finale)return invalid()
      const prev=merged.get(index)
      const next={...patch,stage:index+1}
      if(prev)for(const key of Object.keys(next)){
        if(next[key]===null || next[key]==='keep' || (key==='mirror' && !next[key]))next[key]=prev[key]
      }
      if(!finale)next.boss=null
      merged.set(index,next)
    }
    if(!matched)return invalid()
  }
  const spec:WorldSpec={
    kind:'world',schema:1,title:title.trim(),description:description.trim(),instructions:instructions3d,
    theme,background:base?.background??template.background,scene3d:{...defaultScene3D,...scene},
    variables:['lives='+lives],objects:template.objects,rules:template.rules,stages,
    ...(shop?{shop:true}:{}),...(quests||npcChat?{quests:true}:{}),...(npcChat?{npcChat:true}:{}),
  }
  const art=request.design?readCoinDesign(output.coinArt):base?.coinArt
  let proposal=applyStageResponse(withCoinDesign(spec,art),{result:'edit',lives:null,audio,artStyle:'keep',changes:[...merged.values()]})
  // Explicit player instructions win over a generated patch. In particular
  // a global ability must not become available only in a boss arena.
  if(request.features){
    const applied=applyFeatures(proposal.stages!,request.features)
    if(!applied.stages)return invalid()
    proposal.stages=applied.stages
    for(const key of ['shop','quests','npcChat'] as const){
      if(request.features[key])proposal[key]=true
      else if(request.features[key]===false)delete proposal[key]
    }
  }else if(request.preserve && base?.scene3d){
    proposal.stages=base.stages
    proposal.variables=base.variables
    proposal.scene3d={...scene,route:base.scene3d.route,seed:base.scene3d.seed}
    for(const key of ['shop','quests','npcChat'] as const){
      if(base[key])proposal[key]=true
      else delete proposal[key]
    }
  }
  if(request.scenery)
    proposal=applyEnvironments(proposal,output.environments,environmentSelection(proposal.stages!,request.text))
  if(!checkWorld(proposal).ok)return invalid()
  if(base?.scene3d){
    // Ignore JSON property order, but preserve stage and platform order.
    const serialized=(config:WorldSpec)=>JSON.stringify(config,(_,v)=>v && typeof v==='object' && !Array.isArray(v)?
      Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)
    if(serialized(proposal)===serialized(base))throw new PreviewError(422,'No 3D settings changed.','no_change')
  }
  return proposal
}

export async function generateAdventure(request:ReturnType<typeof prepareAdventure>, key:string, send:typeof fetch,
  onUsage:(usage:TokenUsage)=>void){
  const data=await requestStructured(request.body,60000,key,send,onUsage)
  return applyAdventure(request,data)
}
