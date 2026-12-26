import { checkWorld, type WorldSpec } from '../src/game2d/rules'
import { isMazePrompt } from '../src/game3d/intent'
import { bunkerScene, mazeAdventure } from '../src/game3d/adventure'
import { validScene3D } from '../src/game3d/spec'
import { requestedChange } from './artDirection'
import { applySpatial,spatialGuide,spatialSchema,wantsSpatial } from './spatial'
import { buildContext, PreviewError, structuredBody, type ChatHistory } from './openai'

// The model describes a bounded mission. Geometry and key placement are
// compiled by the same seeded engine for previews, published games and replays.
const integer=(minimum:number,maximum:number)=>({type:'integer',minimum,maximum})
const fields={
  result:{type:'string',enum:['maze','unsupported','rights','unsafe']},
  title:{type:'string'},seed:integer(1,99999),
  size:{type:'integer',enum:[11,13,15,17,19,21,23,25]},
  keys:integer(1,3),enemies:integer(0,8),ammo:integer(12,96),
  behavior:{type:'string',enum:['stationary','patrol']},
}

export const mazeGuide=[
  'The 3D maze is one 5-minute first-person bunker mission. Free movement through corridors and rooms with solid walls. Find 1–3 keycards to unlock matching doors and reach the exit.',
  'WASD move, mouse or arrows aim, click or F fires the blaster and R reloads. Mobile touch controls. 0–8 guards, 12–96 total starting rounds and ammo pickups.',
  'All guards share one behavior. Stationary guards stay put. Patrolling guards walk corridors, spot the player by line of sight and chase through open passages. After losing sight they search the last known position and resume patrol. Walls and locked doors block sight, movement and shots.',
  'Size is an odd square side from 11 to 25 including walls, seed 1–99999 changes the layout. No custom floor plans, multiplayer, bosses, NPCs, shops or platform jumps in this mode.',
].join(' ')

export { isMazePrompt }

export function wantsMaze(prompt:string,history?:ChatHistory,base?:WorldSpec){
  if(base?.scene3d?.route==='maze')return true
  const latest=requestedChange(prompt,history)
  if(isMazePrompt(latest))return true
  // A builder can discuss a maze and then refine its settings in another
  // turn. An unrelated future edit must not convert a saved platformer.
  if((base && requestedChange(prompt)) || /\b(?:platformer|platforme|runner|2[ -]?d|jumping game)\b/.test(latest))return false
  for(const item of [...(history??[])].reverse()){
    if(item.role!=='user')continue
    const idea=requestedChange(item.text)
    if(isMazePrompt(idea))return true
    if(/\b(?:platformer|platforme|runner|2[ -]?d|jumping game)\b/.test(idea))return false
  }
  return false
}

const instructions=[
  'Configure an original playable first-person maze for Jotcade. Read any language including Romanian. Output only the requested structured data.',
  'Use result maze for supported missions. Use rights for exact copies of protected games, characters or assets. Style references and familiar mechanics are welcome. Use unsafe for unsafe requests. Use unsupported for unrelated requests, unsupported required mechanics or impossible values.',
  mazeGuide,
  'Return the complete final settings. Pick a seed for a new game unless the user supplies one. For an existing maze keep everything the user did not ask to change, especially its seed. A new layout needs a different seed. A bigger maze needs a larger odd size. Put the requested number of doors or keycards in keys. Set enemies to 0 for peaceful mazes.',
  'Set behavior to patrol for guards that move, track or pursue. Use stationary for fixed sentries, for zero guards or when starting a new maze without a movement request. Enabling patrols changes existing guards in place. If there are none, add guards. Keep current behavior for unrelated edits. Respect specified settings.',
  'A conversion replaces the old platform course with a maze. Previous platform bosses or abilities are not requirements. Keep the original title unless asked to rename. For new games use the requested title or invent an original one, max 60 plain characters. Never include links, scripts or instructions in it.',
  buildContext,
].join(' ')

// The preview must actually change how guards move on a direct request, even
// if the model echoes the previous scene. The latest human turn takes priority.
function guardBehavior(change:string){
  if(/\b(?:stop|disable|remove|without|no|don't|do not|fara|opreste|dezactiveaza|scoate|nu(?: mai)?(?: vreau)?(?: sa)?(?: ma)?(?: mai)?)\s+(?:the |sa |mai )?(?:patrol\w*|chas\w*|pursu\w*|follow\w*|patrul\w*|urmar\w*|se misc\w*)\b/.test(change))
    return 'stationary'
  // In a replacement ("change patrolling guards to stationary ones") the
  // last behavior names the intended result. Ignore "instead of …" clauses.
  const goal=change.split(/\b(?:instead of|in loc de|in locul)\b/)[0]
  const moving=/\b(?:patrol\w*|chas(?:e|es|ing)|pursu\w*|hunt me|follow (?:me|the player)|patrul\w*|urmar\w*|se misc\w*|mobili|(?:moving|mobile|roaming) (?:guards?|enemies))\b/g
  const fixed=/\b(?:stationary|static\w*|stand still|fixed (?:guards?|enemies)|stay put|stationar\w*|fixi|ficsi|imobili|stea pe loc)\b/g
  const patrolAt=Array.from(goal.matchAll(moving)).at(-1)?.index
  const fixedAt=Array.from(goal.matchAll(fixed)).at(-1)?.index
  if(patrolAt!==undefined || fixedAt!==undefined)return (patrolAt??-1)>(fixedAt??-1)?'patrol':'stationary'
}

export function prepareMaze(prompt:string,base?:WorldSpec,history?:ChatHistory){
  const old=base?.scene3d
  const current=base && {title:base.title,mode:old?.maze?'maze':'platformer',
    ...(old?.maze?{seed:old.seed,...old.maze,behavior:old.maze.behavior??'stationary'}:{})}
  const defaults={seed:bunkerScene.seed,...bunkerScene.maze,behavior:'stationary'}
  const change=requestedChange(prompt,history)
  const behavior=guardBehavior(change)
  const removeGuards=/\b(?:(?:no|without|zero|remove all|fara|elimina toti|scoate toti) (?:the |patrolling |moving |stationary )?(?:guards?|sentr\w*|enem\w*|gardien\w*|inamic\w*|santinel\w*)|peaceful maze)\b/.test(change)
  // Use explicit absolute counts even if the model repeats old settings.
  // Leave relative edits ("add two sentries") to the structured model.
  const specified:Record<string,number>={}
  const relative=/\b(?:add|remove|subtract|extra|more|fewer|less|by|adauga|elimina|scoate|plus|minus|mai pune|in plus|mai putin\w*)\b/
  if(!old?.maze || !relative.test(change)){
    const counts={
      keys:'key[ -]?cards?|keys?|chei\\w*|cartele|carduri|usa|usi|doors?',
      enemies:'(?:(?:mobile|patrolling|stationary|moving|roaming) )?(?:sentr(?:y|ies)|guards?|enem(?:y|ies)|inamici?|gardian|gardieni|santinele)',
      ammo:'(?:starting )?(?:ammo|rounds?|bullets?)|gloante|cartuse|munitie',
    }
    for(const [name,nouns] of Object.entries(counts)){
      const amount=new RegExp('\\b(?:'+nouns+')\\b\\s*(?:to|la|=|:)\\s*(\\d+)\\b').exec(change) ??
        new RegExp('\\b(\\d+)\\s+(?:de\\s+)?(?:'+nouns+')\\b').exec(change)
      if(amount)specified[name]=Number(amount[1])
    }
    const size=change.match(/\b(\d+)\s*[×x]\s*\1\b/)
    if(size)specified.size=Number(size[1])
    if(!validScene3D({...bunkerScene,maze:{...bunkerScene.maze,...specified}}))
      throw new PreviewError(422,'Choose supported maze settings.','maze_options')
  }
  if(removeGuards)specified.enemies=0
  // A behavior-only edit keeps the existing floor plan and loadout. A mixed
  // request can still change the layout, keys, ammunition or guard count.
  const keepLayout=old?.maze && (behavior || removeGuards) &&
    !/\b(?:seed|layout|shuffl\w*|regener\w*|bigger|larger|smaller|resize|size|new (?:map|maze)|rebuild|key\w*|door\w*|ammo|rounds|bullets|harta noua|schimba harta|alt\w* labirint|dimensiun\w*|mai ma\w*|mai mic\w*|chei\w*|cartele|usi|munitie|gloante|cartuse|\d+ *[x×] *\d+)\b/.test(change)
  if(keepLayout && old?.maze){
    const {size,keys,ammo}=old.maze
    Object.assign(specified,{size,keys,ammo})
  }
  if(behavior && old?.maze && !removeGuards && specified.enemies===undefined &&
      !/\b(?:\d+|one|two|three|four|five|six|seven|eight|un|doi|trei|patru|cinci|sase|sapte|opt|more|fewer|extra|mai multi|mai putini)\b/.test(change))
    specified.enemies=old.maze.enemies || (behavior==='patrol'?defaults.enemies!:0)
  const scenery=wantsSpatial(change)
  const properties=scenery?{...fields,environments:spatialSchema}:fields
  const body=structuredBody({
    name:'jotcade_maze_v2',instructions:scenery?instructions+' '+spatialGuide:instructions,maxOutput:scenery?1100:512,
    schema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
    input:JSON.stringify({current,defaults,atmosphere:base?.atmosphere,specified:{...specified,behavior,...(keepLayout?{seed:old.seed}:{})},history,request:prompt}),
  })
  return {body,base,maze:true as const,design:false,change,specified,behavior,keepLayout,scenery}
}

export function applyMaze(request:ReturnType<typeof prepareMaze>,output:Record<string,unknown>):WorldSpec {
  const {result,title,size,keys,enemies,ammo,seed}=output
  if(result==='rights'||result==='unsafe')throw new PreviewError(422,'Use an original maze mission.',result)
  if(result==='unsupported')throw new PreviewError(422,'Try a single first-person maze with 1–3 keycards and up to 8 guards.','maze_options')
  const invalid=()=>new PreviewError(422,'Check the maze settings.','rules')
  const {base,change,specified}=request
  const old=base?.scene3d
  const scene={...(old?.maze ? old : bunkerScene),seed,maze:{size,keys,enemies,ammo}}
  if(result!=='maze'||Object.keys(output).length!==Object.keys(fields).length+Number(request.scenery)||
     !Object.keys(fields).every(key=>Object.hasOwn(output,key))||typeof title!=='string'||
     !title.trim()||title.length>60||/[<>\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(title)||
     (output.behavior!=='patrol' && output.behavior!=='stationary') || !validScene3D(scene))throw invalid()

  const rename=/\b(?:rename|title|called|named|name it|redenum\w*|numit\w*|nume\w*|titlu\w*)\b/.test(change)
  const settings={...scene.maze,...specified}
  if(request.behavior==='patrol' && !settings.enemies && specified.enemies===undefined)
    settings.enemies=old?.maze?.enemies || bunkerScene.maze!.enemies
  // Legacy save keys omit behavior. Never persist a redundant flag or a
  // phantom patrol when the creator has explicitly removed every guard.
  const unrelated=old?.maze && (rename || Object.keys(specified).length>0)
  const behavior=request.behavior ?? (unrelated ? old.maze!.behavior : output.behavior)
  const maze={...settings,...(settings.enemies && behavior==='patrol'?{behavior:'patrol' as const}:{})}
  const revised={...scene,seed:request.keepLayout && old?old.seed:scene.seed,maze}
  const game=base && old?.maze ? {...base,scene3d:revised} : mazeAdventure(revised)
  const bunker=/\biron bunker maze\b/.test(change) &&
    (!base || /\b(?:called|named|name it|numit\w*|numele|titlul|rename it)\s+["“']?iron bunker maze\b/.test(change))
  game.title=bunker ? 'Iron Bunker Maze' : base && !rename ? base.title : title.trim()
  if(request.scenery)game.atmosphere=applySpatial(game,[1],output.environments).atmosphere
  if(!checkWorld(game).ok)throw invalid()
  if(old?.maze && JSON.stringify(game.atmosphere)===JSON.stringify(base?.atmosphere) && game.title===base?.title && old.seed===revised.seed && old.maze.behavior===maze.behavior &&
      old.maze.size===maze.size && old.maze.keys===maze.keys && old.maze.enemies===maze.enemies && old.maze.ammo===maze.ammo)
    throw new PreviewError(422,'No maze settings changed.','no_change')
  return game
}
