import type {TokenUsage} from '../../src/admin-types'
import type {PlaytestReport} from '../../src/creative/playtest'
import {checkWorld,createWorld,tickWorld,type WorldSpec} from '../../src/game2d/rules'
import {MAZE_LIMIT,packMazeInput,solveMaze} from '../../src/game3d/maze'
import {applyMaze,prepareMaze} from '../maze'
import {allowTime} from '../claude'
import {answerSchema,fitAnswer} from '../fitAnswer'
import {PreviewError,requestStructured} from '../openai'
import {applySpatialResponse,prepareSpatial,spatialOnly} from '../spatial'
import type {DedicatedInput,DedicatedResult} from './dedicatedTypes'
import {withProjectContext} from './projectContext'

function fail(message:string):never{
  throw new PreviewError(422,message,'playtest')
}

// Replay packed player inputs through the same world interface as the game.
// An idle negative control catches auto-pickups and accidental auto-wins.
function playFps(config:WorldSpec):PlaytestReport{
  const {maze:options,seed}=config.scene3d!
  if(!options)fail('Missing maze settings.')
  const idle=createWorld(config),controls=createWorld(config)
  const held=idle.maze!,active=controls.maze!
  const starts=held.enemies.map(({x,z})=>({x,z}))
  const ammo=active.ammo
  for(let i=0;i<10;i++){
    tickWorld(idle,0)
    tickWorld(controls,packMazeInput(1,0,0,0,i===0))
  }
  if(idle.status!=='running'||idle.score!==0||held.doors.some(d=>d.open)||
    controls.status!=='running'||active.z>=held.z||active.ammo!==ammo-1||
    !active.keys[0].taken||!active.doors[0].open||controls.score!==100)
    fail('The FPS controls must move, fire and unlock the first door only after collecting its keycard.')
  const patrol=options.behavior==='patrol'
  const moved=held.enemies.some((g,i)=>g.x!==starts[i].x||g.z!==starts[i].z)
  if(held.enemies.length!==options.enemies||moved!==patrol)
    fail('The guards did not follow the selected patrol behavior.')

  const tape=solveMaze(options,seed)
  if(!tape.length||tape.length>MAZE_LIMIT)fail('No valid FPS route was found within the mission time limit.')
  const run=createWorld(config),maze=run.maze!
  for(const input of tape)tickWorld(run,input)
  const defeated=maze.enemies.filter(g=>!g.hp).length
  if(run.status!=='won'||run.tick!==tape.length||maze.hp<=0||maze.keys.length!==options.keys||
    maze.doors.length!==options.keys||maze.keys.some(k=>!k.taken)||maze.doors.some(d=>!d.open)||
    run.score!==250+100*options.keys+50*defeated)
    fail('The FPS playtest could not survive the route, unlock every door and reach the exit. Try another layout.')
  return {
    status:'passed',won:true,repaired:false,ticks:run.tick+idle.tick+controls.tick,runs:3,
    checks:[
      {origin:'proof',requirement:'FPS controls',status:'matched',
        evidence:'Forward + fire spent one round and opened door 1. Idle play left the door locked.'},
      {origin:'proof',requirement:'Guard behavior',status:'matched',
        evidence:held.enemies.length+' guards. '+(moved?'Patrol movement observed.':'No patrol movement.')},
      {origin:'specialist',requirement:'Specialist · qa',status:'matched',
        evidence:'Replay won in '+run.tick+' ticks with '+maze.hp+' HP. All '+options.keys+' doors open. '+run.score+' points.'},
    ],
  }
}

// A full native maze response includes unchanged settings. When editing an
// individual facet, do not let model drift replace unrelated tested settings.
function preserveSettings(change:string,base:WorldSpec,game:WorldSpec){
  const old=base.scene3d!,next=game.scene3d!
  const prev=old.maze!,maze=next.maze!
  change=change.replace(/\b(?:pastreaza|nu (?:schimba|modifica)|keep|preserve|do not (?:change|modify))\b.*?(?=$|[.;!?]|\b(?:then|but|add|set|change|update|give|apoi|dar|adauga|pune|seteaza|schimba|mareste|redu)\b)/g,' ')
  const seed=/\b(?:seed|reshuffl\w*|shuffl\w*|regener\w*|randomi[sz]\w*|new (?:map|layout|maze)|different (?:map|layout|maze)|(?:change|redesign) (?:the )?(?:map|layout|maze)|harta noua|alt\w* (?:harta|labirint)|schimba (?:harta|traseul|labirintul))\b/.test(change)
  const size=/\d\s*[x×]\s*\d|\b(?:size|resize|bigger|larger|smaller|expand\w*|dimensiun\w*|mai (?:mare|mic\w*)|mareste|micsoreaza)\b/.test(change)
  const keys=/\b(?:keys?|key[ -]?cards?|doors?|locks?|chei\w*|cheia|cartele\w*|cartela|carduri\w*|usi\w*|usa)\b/.test(change)
  const guards=/\b(?:enem\w*|guard\w*|sentr\w*|patrol\w*|chase\w*|peaceful|inamic\w*|gardien\w*|gardian\w*|santinel\w*|patrul\w*|urmar\w*|pasnic\w*)\b/.test(change)
  const ammo=/\b(?:ammo|ammunition|rounds?|bullets?|cartus\w*|gloante\w*|muniti\w*)\b/.test(change)
  if(!seed)next.seed=old.seed
  // Broad difficulty edits can change several settings at once. For languages
  // without a matched field the native edit still uses its current-state brief.
  if((seed||size||keys||guards||ammo)&&!/\b(?:easier|harder|difficult\w*|mai (?:usor|greu)|dificult\w*)\b/.test(change)){
    if(!size)maze.size=prev.size
    if(!keys)maze.keys=prev.keys
    if(!ammo)maze.ammo=prev.ammo
    if(!guards){
      maze.enemies=prev.enemies
      if(prev.behavior)maze.behavior=prev.behavior
      else delete maze.behavior
    }
  }
  if(next.seed===old.seed&&maze.size===prev.size&&maze.keys===prev.keys&&maze.ammo===prev.ammo&&
    maze.enemies===prev.enemies&&maze.behavior===prev.behavior&&JSON.stringify(game.atmosphere)===JSON.stringify(base.atmosphere))
    throw new PreviewError(422,'No gameplay or scenery changed in this maze step.','no_change')
}

export async function buildFpsStep(input:DedicatedInput,key:string,send:typeof fetch,
  onUsage:(usage:TokenUsage)=>void):Promise<DedicatedResult>{
  const {base,design,index,repair}=input
  const step=design.steps[index]
  if(!step||design.format!=='3d')throw new PreviewError(400,'Choose a 3D FPS step.')
  if(base&&(!('kind' in base)||base.scene3d?.route!=='maze'||!base.scene3d.maze||base.scene3d.studio||!checkWorld(base).ok))
    throw new PreviewError(400,'Choose a saved bunker maze to edit.')
  const context=JSON.stringify({
    title:design.title,acceptance:step.acceptance,step:index+1,
    decisions:input.memory?.decisions,mechanics:input.memory?.mechanics,
    notes:input.directorBrief,recovery:input.recovery,
    ...(design.steps.length===1?{brief:input.prompt}:{}),
  })
  const history=[{role:'assistant' as const,text:context}]
  let config:WorldSpec
  if(base&&(repair||spatialOnly(step.prompt))){
    // A visual repair is a scenery patch against the candidate. It cannot
    // reroll the map, remove guards or make the validated route easier.
    const change=repair?'Environment [Maze]: Improve visibility for this step. '+step.prompt+'\nReview: '+repair:step.prompt
    const request=prepareSpatial(change,base,history)
    config=applySpatialResponse(request,fitAnswer(answerSchema(request.body),await requestStructured(withProjectContext(request.body,input.priorRequests,26),allowTime(send,60000),key,send,onUsage)))
  }else{
    const request=prepareMaze(step.prompt,base,history)
    config=applyMaze(request,fitAnswer(answerSchema(request.body),await requestStructured(withProjectContext(request.body,input.priorRequests,26),allowTime(send,60000),key,send,onUsage)))
    if(base)preserveSettings(request.change,base,config)
    else config.title=design.title
  }
  if(!checkWorld(config).ok)throw new PreviewError(422,'The saved FPS step would not start.','rules')
  const {size,keys,enemies,behavior,ammo}=config.scene3d!.maze!
  return {config,playtest:playFps(config),mechanics:[
    size+'×'+size+' maze, seed '+config.scene3d!.seed,
    keys+' keycards and locked doors before extraction',
    enemies+' '+(behavior==='patrol'?'patrolling':'stationary')+' guards',
    ammo+' starting rounds and ammo pickups',
  ]}
}
