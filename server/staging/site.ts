import {worldTiles} from './worldTiles'
import {interactionFailure} from '../interactionFailure'
import type {ExecutionContext,R2Bucket} from '@cloudflare/workers-types'
import {checkServices} from './operations'
import { timingSafeEqual } from 'node:crypto'
import { arenaRoute } from './arena'
import {arenaSummary} from '../../src/arena/project'
import {duoRoute} from './duo'
export {DuoRoom} from './duo'
export { ArenaRoom } from './arena'
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { readPromptBody,validFrame } from './promptRequest'
import {crew,reviewTask} from '../../src/production'
import { validChat } from './chat'
import { recoveryPayload } from './buildRecovery'
import { isDeveloperBuild } from '../../src/development/plan'
import {directorInsights,validDirectorReview} from '../../src/gameDirector'
import type {Experiment} from '../../src/optimization'
import {requestsResearch,readIdeas,type StudioIdeas} from '../../src/studioIdeas'
import { isWorldSpec, type WorldSpec } from '../../src/game2d/rules'
import { styleLabel } from '../../src/game2d/appearance'
import { audioLabel } from '../../src/game2d/audioSettings'
import { compatibilitySource } from '../../src/catalog'
import {shareCard} from './shareCards'
import {isPainting} from './heroOrders'
import {collectionOwner} from '../../src/creatorBrowse'
import { isRunnerConfig } from '../../src/game/engine'
import { PreviewError } from '../openai'
import {asksComplex} from '../../src/modelTiers'
import type {PlaytestReport} from '../../src/creative/playtest'
import {available,beginGoogle,deliver,finishGoogle,type Providers} from './providers'
import {errorOf,incidentURL,placeOf,runAlerts,slowStore,type Outside} from './alerts'
import {deployment,type Deployment,type DeploymentEnv} from './deployment'
export { StudioStore } from './accounts'
export {RecoveryDrill} from './backup'
import {backupRecord,dailyBackup} from './backup'

import { canonicalOrigin as origin, websocketOrigin, studioStoreName, productionBuild, commerceOpen } from '../deploymentTarget'
function describeEdit(before:WorldSpec,after:WorldSpec) {
  if(before.creative && after.creative && JSON.stringify(before.creative.environments)!==JSON.stringify(after.creative.environments) &&
     compatibilitySource(before)===compatibilitySource(after)){
    const changed=after.creative.environments?.filter(item=>JSON.stringify(item.environment)!==
      JSON.stringify(before.creative?.environments?.find(e=>e.id===item.id)?.environment))??[]
    const target=after.creative.format?'the 3D world':changed.length===1?'map '+(after.creative.scenes.findIndex(s=>s.id===changed[0].id)+1):changed.length+' maps'
    return 'New scenery for '+target+'. The layout and game rules are unchanged.'
  }
  if(after.creative){
    const {scenes,scripts}=after.creative
    const changes=scripts.filter(f=>before.creative?.scripts.find(old=>old.id===f.id)?.source!==f.source)
    if(after.creative.format)return 'Creative '+after.creative.format.toUpperCase()+' preview ready. '+
      (changes.length?'Updated '+changes.map(f=>f.id+'.js').join(', ')+'. ':'')+after.creative.objective
    const count=scenes.reduce((n,s)=>n+s.entities.length,0)
    return (before.creative?'Creative preview ready. ':'Converted the maze to a Creative preview. ')+scenes.length+(scenes.length===1?' scene, ':' scenes, ')+
      count+(count===1?' object. ':' objects. ')+
      (changes.length?'Updated '+changes.map(f=>f.id+'.jot').join(', ')+'. ':'')+after.creative.objective
  }
  if(after.scene3d?.maze){
    if(after.atmosphere && JSON.stringify(before.atmosphere)!==JSON.stringify(after.atmosphere) &&
      compatibilitySource(before)===compatibilitySource(after))
      return 'New maze scenery with '+after.atmosphere.theme+' styling and '+after.atmosphere.lighting+' lighting. The layout, guards and locks are unchanged.'
    const {size,keys,enemies,ammo,behavior}=after.scene3d.maze
    const transition=!before.scene3d?.maze
      ? 'This preview replaces the previous game with a single first-person maze. Previous platform abilities and quests do not carry over.'
      : compatibilitySource(before)===compatibilitySource(after)
        ? 'Only the title changed.' : 'Updated the first-person maze. Test it before applying.'
    const guards=enemies===0?'no guards':enemies+(behavior==='patrol'?' patrolling ':' stationary ')+(enemies===1?'guard':'guards')
    const pursuit=behavior==='patrol'?' Guards chase you on sight, then search your last known position.':''
    return transition+' '+size+'×'+size+' map, '+keys+(keys===1?' keycard and door, ':' keycards and matching doors, ')+
      guards+' and '+ammo+' starting rounds.'+pursuit+' '+after.instructions
  }
  const updates:string[]=[]
  if (JSON.stringify(before.coinArt)!==JSON.stringify(after.coinArt))
    updates.push(after.coinArt?'New collectible artwork is ready.':'Standard coins restored.')
  if (after.scene3d && !before.scene3d) updates.push('Converted to a 3D platform adventure. '+after.instructions)
  else if (after.scene3d && before.scene3d) {
    const keys = Object.keys(after.scene3d) as (keyof typeof after.scene3d)[]
    for (const key of keys) if (after.scene3d[key]!==before.scene3d[key])
      updates.push('Updated '+(key==='heroColor'?'hero color':key)+' to '+after.scene3d[key]+'.')
  }
  if(after.stages && JSON.stringify(before.stages)!==JSON.stringify(after.stages)){
    const changed=after.stages.flatMap((s,i)=>JSON.stringify(s)!==JSON.stringify(before.stages?.[i])?[i+1]:[])
    const scenery=after.stages.flatMap((s,i)=>JSON.stringify(s.environment)!==JSON.stringify(before.stages?.[i]?.environment)?[i+1]:[])
    if (scenery.length) updates.push('New scenery for stage'+(scenery.length>1?'s ':' ')+scenery.join(', ')+'.')
    if (changed.length!==scenery.length || before.stages?.length!==after.stages.length)
      updates.push(before.stages?.length===after.stages.length ? 'Updated stages '+changed.join(', ')+'.' : after.stages.length+' playable stages are ready.')
  }
  if (before.style!==after.style) updates.push('Art style changed to '+styleLabel(after.style)+'.')
  if (before.audio!==after.audio) updates.push(after.audio ? audioLabel(after.audio)+' enabled. Select Play preview to listen.' : 'Audio turned off.')
  if (before.background!==after.background || before.theme!==after.theme) updates.push('The scenery changed.')
  const art=(spec:WorldSpec)=>JSON.stringify(spec.objects.map(o=>[o.id,o.shape,o.color]))
  if (art(before)!==art(after)) updates.push('Object graphics changed.')
  if (compatibilitySource(before)!==compatibilitySource(after)) updates.push('Gameplay changed. Test the new version before applying it.')
  else if (updates.length) updates.push('Gameplay is unchanged.')
  else updates.push('Only the text changed. The artwork and gameplay are unchanged.')
  return updates.join(' ')
}
type Binding = { fetch(request: Request): Promise<Response> }
import {membershipRoute,webhook,type BillingEnv} from './billing'
import {creatorConnectRoute} from './creatorConnect'
import {payoutRoute} from './creatorPayouts'
import {refundRoute} from './connectRefunds'
import {checkout,planEvent,stagingCheckout,syncSponsor,type PlanEnv} from './planCheckout'
import {coinCheckout,coinEvent,coinSetup,managed,planStatus,type CoinEnv} from './coinShop'
import {compareCoins} from './coinCheck'
import {blenderRoute} from './blender'
import {askStore,mayBeHeavy} from './heavyWork'
import {publicQuestion,publicReads,shared} from './publicReads'
import {openSite} from './openAccess'
import {sceneRequest} from '../sceneEdit'
import {checkMapPatch,mapRequest,mapContext} from '../battlefieldEdit'
import {editScene} from '../../src/studio3d/commands'
import {readScene,withoutScene,writeScene,supportsStudio} from '../../src/studio3d/scene'
const reads=publicReads()
type Env = Providers & DeploymentEnv & BillingEnv & PlanEnv & CoinEnv & {
  BLENDER?:{fetch:(request:Request)=>Promise<Response>}
  BLENDER_URL?:string
  BLENDER_TOKEN?:string
  ART_BUCKET?:R2Bucket
  BACKUP_BUCKET?:R2Bucket
  DRILL?:{getByName(name:string):Binding}
  ARENA?: {getByName(name:string):Binding}
  DUO?: {getByName(name:string):Binding}
  ASSETS: Binding
  GENERATOR: Binding
  STUDIO: { getByName(name:string): Binding }
  STAGING_LOGIN?: string
  STAGING_TEST_MODE?: string
  STAGING_ACCESS?: string
  ACCESS_TEAM?: string
  ACCESS_AUD?: string
}
const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>()

// The private Worker tags failures. Only this fixed vocabulary and copy can
// reach Studio, even if the service returns a raw provider error or prompt.
const studioIssues = {
  painter:'Paint heroes, above the preview, makes painted pictures, titles and stories for your heroes.',
  unavailable:'The battle engine cannot do this yet. Try another change.',
  roster_full:'A MOBA holds up to ten new or changed heroes. Ask to replace one of them.',
  arena_request:'The model could not fit the request into this arena. Try building the MOBA first, then add a specific hero or world change.',
  arena_hero:'The model proposed an invalid hero or spell. Try requesting four skills per hero and a distinct name for each.',
  arena_item:'The proposed shop contains an invalid item or recipe. Try a standalone item with a gold cost and a stat bonus.',
  arena_map:'The proposed map could not be validated. Try fewer terrain objects or a different layout.',
  arena_roster:'The proposed roster contains a missing or duplicate hero. Try unique hero names or leave the roster open.',
  rights:'Familiar genres and original characters are welcome. Describe the mechanics you want and avoid exact copies of games, characters or artwork.',
  unsafe:'Choose a different game idea suitable for players.',
  unsupported:'Try a single-player 2D game, a 3D platform adventure with 1–15 stages or a first-person 3D maze.',
  maze_options:'Try one first-person bunker maze. Choose an odd size from 11 to 25, 1–3 keycards, 0–8 stationary or patrolling guards and 12–96 starting rounds.',
  environment:'The scenery could not be applied to the selected stages. Choose Environment and describe one setting, such as a snowy pine forest at dawn.',
  environment_scope:'Choose a stage or world already present in this adventure.',
  spatial:'Could not apply the scenery to your selection. Choose Environment and describe one setting, such as an icy bunker with blue lights.',
  spatial_scope:'Choose an existing map in Environment. A classic maze and a Creative 3D world each have a single environment.',
  declined:'The AI service declined this request. Try describing a different game idea.',
  rules:'The generated rules could not run. Try one movement mechanic and a clear win condition, then add more features in edits.',
  playtest:'The generated game failed its playtest. Try fewer obstacles and a simpler starting area.',
  no_change:'The proposed edit left the game unchanged. Describe one specific change to the current game.',
  incomplete:'The AI service returned an incomplete response. Try a shorter request or split the changes into smaller steps.',
  format:'Studio could not read the generated response. Try a simpler request.',
  rate:'The AI service reached a rate or usage limit. Try again later or ask the administrator to check it.',
  timeout:'The AI service took too long to respond. Try a smaller request.',
  provider:'The AI service could not complete the request. If this continues, ask the administrator to check the service.',
  quota:productionBuild?'The shared request limit resets at midnight UTC.':'All shared staging requests have been used. The limit resets at midnight UTC.',
  context:'This request and its conversation are too large. Shorten the request or start a new conversation.',
  paused:'AI requests are currently disabled. Ask the administrator to check availability.',
  duplicate:'This request was already submitted. Reload the conversation to check for a reply.',
  unknown:'Studio could not complete this request. Check the conversation and balance before trying again.',
}

// A fixed set of diagnostics. Never echo rejected script text or upstream errors.
const creativeProblems=[
  [/^Playtest behavior mismatch\. interaction(?:\||$)/,'playtest_interaction','A simulated action did not trigger the expected game rule. Describe the action, its cost and the result.'],
  [/^Composition: (?:Missing dependency|Break the same-tick|Check dependency list|Can only remove)/,'composition_link','A rule depends on a missing step or a cycle. State which result carries over to the next turn.'],
  [/^Composition: (?:Use a distinct|Duplicate system|Use systems instead)/,'composition_id','The generated system names were invalid. Try again with distinct names for the mechanics.'],
  [/^Composition: (?:Invalid inputs|Add a short|Use 1-4)/,'composition_test','The proposed test uses an invalid input or state value. Try a short sequence of keys and the expected outcome.'],
  [/^Composition: (?:Supply the complete|Provide individual|Check syntax|Do not repeat|Use dependencies instead)/,'composition_code','A generated system contained invalid code. Try building the same idea again.'],
  [/^Composition: /,'composition','The generated rules could not be connected. Specify which action happens first and what it unlocks.'],
  // Match the actual validator before broad words such as "spawn", "title"
  // or "object" that can also occur in generated names.
  [/^Modules: Unknown variable/i,'runtime_binding','A generated rule referenced data that was never initialized. Retry to rebuild the shared state.'],
  [/^Draw a visible (?:2d|3d) game/i,'drawing_empty','The scene has no visible playable objects. Retry with a visible character and goal.'],
  [/^(?:Expected (?:an array|a primitive value|object for)|Invalid array |Cyclic game state|Only write game state|Only init and update|Only update changes)/,'runtime_data','A generated rule used incompatible data. Retry to initialize and check the game state.'],
  [/^(?:String too long|Saved state too large|Array too long|Use dense arrays)/,'runtime_size','A saved value grew too large. Retry with compact game data.'],
  [/^(?:Only one reset|Use stage\(|Use score\(|Use music\(|Use a short event name)/,'runtime_effect','The game tried to apply an invalid effect. Retry to check each trigger.'],
  [/^(?:Game resources:|Modules:)/,'runtime_capacity','The generated parts could not fit together. Retry with fewer repeated objects and shorter helper files.'],
  [/^(?:Cannot save undefined state|Missing object for |Expected a finite number|Cannot read property)/,'runtime_state','A game rule used a value before it was ready. Retry with explicit starting values.'],
  [/^Supply the complete init/,'files','A required game file was incomplete. Retry with all three game files.'],
  [/^Game ends (?:at spawn|before the player can act)\b/,'early_end','The game ended before the player could act. Ask for a safe starting area.'],
  [/^(?:The player starts inside|Spawn must be on|Missing spawn for|Use spawn ")/,'spawn','The generated starting point is missing or blocked. Ask for an open starting room.'],
  [/^No path to exit\b/,'exit_path','The exit is unreachable even with the doors open. Ask for a continuous path from the start to the exit.'],
  [/^Move \S+ onto a floor cell in /,'placement','An object landed outside the walkable area. Try a wider corridor or more space around pickups.'],
  [/^(?:Use a supported texture and hex palette|Invalid object color on|Check kind, color and label on)/,'appearance','The generated scene used an invalid material, color or object. Try the default scenery first.'],
  [/^(?:Use one valid environment per map|Check the 3D environment settings)/,'environment','The generated environment did not fit the map. Try adding the scenery separately.'],
  [/^(?:Invalid text list|Invalid project files|Check the project files|Check scene files and names|Check the Studio 3D scene|Invalid script id)/,'scene_files','Some generated scene data was incomplete or malformed. Try generating the layout first.'],
  [/^Invalid simulation state/,'simulation','The generated movement produced an invalid game state. Try starting with basic movement.'],
  [/^(?:Invalid (?:backdrop|surface) argument|Draw one backdrop|Check (?:backdrop|surface) arguments)/,'drawing_material','One scene used an unsupported material or backdrop. Retry with a built-in style.'],
  [/^An opaque rectangle hides the opening playfield/,'hidden_playfield','The generated background hid the playing area. Ask for a clear view of the player at the start.'],
  [/^Choose the requested game format\./,'game_format','The generated game used the wrong format. Try specifying one game type.'],
  [/^Check the project audio setting/,'audio','The generated audio setting was invalid. Try adding sound after the first playable version.'],
  [/^(?:Too many linked Creative events|Creative command budget exceeded)/,'linked_events','Too many events triggered at once. Try a single action for each objective.'],
  [/^Playtest behavior mismatch\. deadline$/,'playtest_target','The specified controls did not meet the time and score target. Try adjusting the speed or travel distance.'],
  [/^Playtest prompt mismatch\. partition$/,'playtest_partition','The door did not separate two rooms. Try a continuous wall with one doorway.'],
  [/^Playtest prompt mismatch\. geometry$/,'playtest_geometry','The review flagged the layout or a blocked path. Specify what must be reachable before and after opening each route.'],
  [/^Playtest prompt mismatch\. trigger$/,'playtest_trigger','The review flagged an interaction. Specify what to collect, which control to use and what should change.'],
  [/^Playtest prompt mismatch\. feedback$/,'playtest_feedback','The review flagged missing or incorrect feedback. Describe when the player should see a hint.'],
  [/^Playtest prompt mismatch\. sound$/,'playtest_sound','The audio did not match the request. Specify silence or list the sounds you want to keep.'],
  [/^Playtest prompt mismatch\. points$/,'playtest_points','The review flagged the scoring rules. Try specifying points per action and the final total.'],
  [/^Playtest prompt mismatch\. appearance$/,'playtest_appearance','The review flagged a visual mismatch. Name the object and describe its intended appearance.'],
  [/^Playtest prompt mismatch\. input$/,'playtest_input','The review flagged a control mismatch. Describe the expected response to each input.'],
  [/^Playtest prompt mismatch\. ending$/,'playtest_ending','The review flagged the ending. Describe the exact condition to win or lose.'],
  [/^Playtest prompt mismatch/,'prompt_mismatch','The review still found a missing requirement. Try separating the change into smaller steps.'],
  [/^Playtest behavior mismatch/,'playtest_behavior','The controls did not produce the expected result during playtesting. Clarify the goal or controls.'],
  [/^Playtest runtime failure/,'playtest_runtime','The game stopped during simulated play. Try a simpler interaction.'],
  [/init\.js: Unknown variable/i,'init_variable','Initialize all starting values in init.js.'],
  [/draw\.js: Unknown variable/i,'draw_variable','Keep positions and visual settings on the shared game state.'],
  [/update\.js: Unknown variable/i,'update_variable','Keep shared simulation values on the game state.'],
  [/draw\.js: Unsupported draw call/i,'draw_call','Use the available drawing commands. Keep game actions in update.js.'],
  [/update\.js: Unsupported update call/i,'update_call','Use built-in controls and define helpers inside update.js.'],
  [/init\.js: Unsupported init call/i,'init_call','Use simple instructions to set the starting state.'],
  [/\.js: .*function|recursive|callback|direct API calls/i,'helper','Keep each helper in one file and use simple, non-recursive functions.'],
  [/\.js: .*unknown variable|\.js: .*unsupported .*call/i,'api','Use built-in functions and store shared values on the game state.'],
  [/\.js: .*unexpected token|\.js: .*unterminated|\.js: .*declared/i,'syntax','One file did not parse. Ask for a simpler version of the last mechanic.'],
  [/\.js: .*needs player input/i,'interaction','Specify the controls and how the player wins or earns points.'],
  [/invalid (rect|circle|line|text|triangle|model|sprite|box|camera|sky|sphere|cone|cylinder|clear|gradient) argument|arguments or format/i,'drawing','Use built-in sprites, models and colors for the chosen format.'],
  [/operation budget|draw calls|state too large/i,'complexity','Try fewer simultaneous actors or a smaller level.'],
  [/program|script file|constructor|unknown variable|expression|assignment|\.js:|invalid .*argument|operation budget|unsupported .*call/i,'program','The generated code could not run. Try one core mechanic and a clear win condition.'],
  [/decimal|Invalid object "|property|spawn "/i,'object_format','Check object coordinates and properties.'],
  [/duplicate|identifier|Invalid scene|unique scene|removal/i,'ids','Use distinct names for objects, scenes and scripts.'],
  [/script name|script files|unknown project|project version/i,'files','Use short names for the scenes and scripts.'],
  [/title|objective|notes|label/i,'copy','Try shorter names, mission goals and design notes.'],
  [/model|box, ball|bounds|greater upper|tint/i,'model','Try a simpler model with fewer parts.'],
  [/rectangular|border/i,'grid','The floor plan needs a closed border and equally sized rows.'],
  [/position|floor cell|spawn|path to exit|dimensions/i,'layout','Leave a clear starting point and an open path through each room.'],
  [/win rule/i,'objective','The generated game has no winning rule. Ask for a single action that wins the game.'],
  [/variable|integer|comparison/i,'counter','Use one named counter for each condition or timer.'],
  [/trigger|event|unknown entity|unknown target|expected door|unknown scene/i,'events','Make sure the trigger and its target refer to existing objects.'],
  [/argument|action|invalid value|invalid sound|invalid ammo|invalid heal/i,'action','Try a single interaction with a concrete effect.'],
  [/rule|\.jot|script/i,'script','Try describing one event and its outcome per sentence.'],
  [/KB|budget|too many/i,'size','Reduce the number of objects or split the changes into smaller requests.'],
] as const

function creativeFailure(problem:unknown,editing:boolean,format:unknown){
  const reason=typeof problem==='string'?problem.slice(0,500):''
  const drawing=/^(?:Check|Invalid) (rect|line|sprite|model|triangle|text|circle|clear|gradient|camera|box|sphere|sky|cylinder|cone) argument(?:s or format| (kind|color|x|y|z|text|size|align|radius|width|height|rotation|cornerRadius))?/.exec(reason)
  const outcome=editing?'Your saved draft is unchanged.':'No game was saved.'
  const observation=interactionFailure(reason,outcome)
  if(observation)return observation
  if(drawing)return {diagnostic:'drawing_'+drawing[1]+'_'+(drawing[2]??'args'),error:'Creative could not validate the '+drawing[1]+' drawing command. Try simplifying the artwork. '+outcome}
  const hit=creativeProblems.find(([match])=>match.test(reason))
  const suggestion=editing?'Try one change at a time.':
    format==='fps'?'Try generating the map and one objective first, then add enemies and equipment.':
    'Try generating one playable scene with one goal first, then add more features.'
  const subject=editing?'the proposed changes':'the first playable version'
  return {diagnostic:hit?.[1]??'project',error:'Creative could not validate '+subject+'. '+(hit?.[2]??suggestion)+' '+outcome}
}
function studioFailure(response:Response, remaining:unknown, unlimited:boolean, creative?:{problem:unknown;editing:boolean;format:unknown}, wallet=false) {
  const issue=response.headers.get('X-Jotcade-Issue')
  const code=issue && Object.hasOwn(studioIssues,issue) ? issue as keyof typeof studioIssues : 'unknown'
  // Metering, even when marked unknown, is attached only after the shared
  // request was reserved. Personal credits count successful builds only.
  const shared=response.headers.has('X-Jotcade-Metering') ? ' One shared request used.' : ''
  const detail=creative&&code==='rules'?creativeFailure(creative.problem,creative.editing,creative.format):undefined
  const message=detail?detail.error:unlimited && code==='quota' ? 'Studio is temporarily unavailable. Try again later.' :
    unlimited && code==='unknown' ? 'Studio could not complete this request. Check the conversation before trying again.' : studioIssues[code]
  return {code,...(detail&&{diagnostic:detail.diagnostic}),error:message+(unlimited?'':wallet?' No coins used.':' No generation credit used.'+shared),
    remaining:typeof remaining==='number' && Number.isSafeInteger(remaining) && remaining>=0 ? remaining : undefined}
}

// An incomplete Access configuration must never fall back to the temporary login.
async function verifyAccess(req: Request, env: Env) {
  if (!env.ACCESS_AUD || !env.ACCESS_TEAM || !/^[a-z0-9-]+$/.test(env.ACCESS_TEAM)) return false
  const token = req.headers.get('Cf-Access-Jwt-Assertion')
  if (!token) return false
  const issuer = 'https://' + env.ACCESS_TEAM + '.cloudflareaccess.com'
  let jwks = keys.get(issuer)
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer))
    keys.set(issuer, jwks)
  }
  await jwtVerify(token, jwks, {
    issuer, audience: env.ACCESS_AUD, algorithms: ['RS256'], requiredClaims: ['exp', 'sub'],
  })
  return true
}

async function verifyTemporary(req: Request, encoded?: string) {
  if (!encoded) return false
  const auth = req.headers.get('authorization')
  if (!auth || !/^Basic [a-z0-9+/=]{1,256}$/i.test(auth)) return false
  const { digest, expiresAt } = JSON.parse(encoded)
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now() ||
      typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) return false
  const raw = atob(auth.slice(6))
  const actual = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))
  const expected = Uint8Array.from(digest.match(/../g)!, pair => parseInt(pair, 16))
  return timingSafeEqual(new Uint8Array(actual), expected)
}

const embedRoute=/^\/embed\/(?:c\/)?[a-z0-9-]{1,64}$/
// Public storefront and contests. Selling stays off in the production build.
const marketPage=/^\/(?:campaigns|c\/[a-z0-9-]{1,64}|market(?:\/(?:by\/[a-z0-9_]{1,40}|[a-z0-9-]{1,64}))?)\/?$/
/** A build gives new content a new name, so a browser may keep these files for good. Everything else is asked for again. */
const lasting=/^\/(?:assets\/[\w.-]+-[\w-]{8}\.(?:css|js|woff2|png|webp|wav|aac)|models\/[a-z]+-[a-f0-9]{8}\.jcm)$/
const picturePath=/^\/api\/artwork\/[a-f0-9-]{36}$/
function secure(response: Response, simulation=false,embed=false,path='') {
  if(response.status===101)return response
  const headers = new Headers(response.headers)
  headers.set('Cache-Control', response.status===200&&lasting.test(path)&&!headers.get('Content-Type')?.includes('text/html') ? 'private, max-age=31536000, immutable' :
    // A browser keeps a picture, but asks every time whether it may still show it.
    [200,304].includes(response.status)&&picturePath.test(path)?'private, no-cache':'private, no-store')
  headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Referrer-Policy', 'no-referrer')
  headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  headers.set('Content-Security-Policy', simulation ?
    "default-src 'none'; connect-src 'none'; script-src 'none'; worker-src 'none'" :
    "default-src 'self'; connect-src 'self' "+websocketOrigin+"; worker-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
  if(embed&&response.ok)headers.set('Content-Security-Policy',headers.get('Content-Security-Policy')!.replace("frame-ancestors 'none'","frame-ancestors 'self' https:"))
  return new Response(response.body, { status: response.status, headers })
}

/** Counted for the owner. No visitor waits for it. */
const note=(env:Env,incident:{place:string;error:string})=>Promise.resolve()
  .then(()=>env.STUDIO.getByName(studioStoreName).fetch(new Request(incidentURL,{method:'POST',body:JSON.stringify(incident)}))).then(r=>r.body?.cancel(),()=>{})
async function route(req: Request, env: Env, keepBuildAlive?:()=>void, later:(work:Promise<unknown>)=>void=()=>{}) {
  const url = new URL(req.url)
  if (url.origin !== origin) return new Response('Not found', { status: 404 })
  const path = url.pathname
  const read = req.method === 'GET' || req.method === 'HEAD'
  if(read&&(path==='/portable-runtime.zip'||path==='/pocket-runtime.zip')&&!url.search)return env.ASSETS.fetch(new Request(origin+path,{method:req.method}))
  if(path==='/api/app-releases'){
    if(req.method!=='GET'||url.search)return new Response(null,{status:405})
    const current=deployment(env,'site')
    if(!current)return Response.json({releases:[]})
    const active=[current]
    try {
      // Service binding only. No visitor data, model call or usage reservation.
      const response=await env.GENERATOR.fetch(new Request('https://ai.internal/internal/deployment'))
      if(response.ok){
        const data=await response.json() as {active?:Deployment}
        if(data.active?.target==='ai')active.push(data.active)
      }
    } catch { /* If AI is offline the store still has the last known release. */ }
    return env.STUDIO.getByName(studioStoreName).fetch(new Request('https://studio.internal/internal/app-releases',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({active}),
    }))
  }
  const staticFile = /^\/(?:assets\/[\w.-]+\.(?:css|js|woff2|png|webp|wav|aac)|brand\/[\w-]+\.webp|art\/[\w-]+\.(?:webp|svg)|models\/[a-z]+-[a-f0-9]{8}\.jcm|jotcade\.svg)$/.test(path)
  const guestPage = /^\/(?:explore|dashboard|profile|library|verify-email|reset-password|kits(?:\/[a-z]{1,20})?|play\/(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32}))\/?$/.test(path)
  if(read&&marketPage.test(path)&&(commerceOpen||!path.startsWith('/market'))){
    const page=await env.ASSETS.fetch(new Request(origin+'/index.html',{method:req.method}))
    return shareCard(req,page,at=>env.STUDIO.getByName(studioStoreName).fetch(new Request('https://studio.internal'+at)))
  }
  if(read&&embedRoute.test(path)&&!url.search)return env.ASSETS.fetch(new Request(origin+'/index.html',{method:req.method}))
  if (read && (guestPage || staticFile)) {
    const page=await env.ASSETS.fetch(new Request(origin + (guestPage ? '/index.html' : path), { method: req.method }))
    return path.startsWith('/play/')?shareCard(req,page,at=>env.STUDIO.getByName(studioStoreName)
      .fetch(new Request('https://studio.internal'+at))):page
  }
  const guestApi = path === '/api/explore' || (req.method==='GET'&&!!collectionOwner(path)) ||
    /^\/api\/play\/(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32})$/.test(path) || /^\/api\/c\/[a-z0-9-]{1,64}$/.test(path) || (commerceOpen&&/^\/api\/market(?:\/[a-f0-9-]{36})?$/.test(path))
  const post = req.method === 'POST'
  const image=req.method==='GET' && !url.search && picturePath.test(path)
  let privateArt=false, tester=false
  const studio = (endpoint = path, internal?:object) => {
    const headers = new Headers()
    headers.set('X-Visitor', req.headers.get('CF-Connecting-IP') || 'local')
    if (!guestApi && (!image || privateArt)) headers.set('Cookie', req.headers.get('Cookie') || '')
    if (endpoint==='/api/artwork' && post) headers.set('Idempotency-Key',req.headers.get('Idempotency-Key')??'')
    if (image) headers.set('If-None-Match',req.headers.get('If-None-Match')??'')
    if (tester && (endpoint==='/api/signup' || endpoint==='/api/login')) headers.set('X-Tester','1')
    const sendBody = internal!==undefined || post && path === endpoint
    if (sendBody) headers.set('Content-Type',internal?'application/json':req.headers.get('Content-Type') || '')
    const ask=(extra:Record<string,string>={},text?:string)=>env.STUDIO.getByName(studioStoreName).fetch(new Request('https://studio.internal' + endpoint, {
      method: sendBody ? 'POST' : 'GET', headers:{...Object.fromEntries(headers),...extra},
      ...(sendBody ? { body: internal?JSON.stringify(internal):text??req.body, duplex: 'half' } : {}),
    }))
    // Passwords and finished rounds are checked here, so the store stays free for everybody else.
    if(sendBody&&!internal&&mayBeHeavy(endpoint))return askStore(req,ask)
    if(!sendBody&&shared.test(endpoint))return reads(endpoint,ask,()=>later(note(env,slowStore)))
    // What a creator or a moderator has just changed shows at once, at least here.
    if(sendBody&&/^\/api\/(?:games|admin|builds|market)(?:\/|$)/.test(endpoint))return ask().finally(reads.forget)
    return ask()
  }
  if(path==='/api/billing/webhook'&&post&&!url.search)
    return webhook(req,env,data=>studio('/internal/membership',data))
  if(path==='/api/billing/studio-webhook'&&post&&!url.search)
    return planEvent(req,stagingCheckout(env),data=>studio('/internal/studio-receipt',data))
  if(path==='/api/billing/coins-webhook'&&post&&!url.search)
    return coinEvent(req,coinSetup(env),data=>studio('/internal/coin-sale',data))
  if (post && req.headers.get('Origin') !== origin) {
    return Response.json({ error: 'Invalid request origin.' }, { status: 403 })
  }
  if(path==='/api/world/tiles'&&post&&!url.search)return worldTiles(req)
  if (path==='/api/arena')return arenaRoute(req,env)
  if (path==='/api/duo')return duoRoute(req,env)
  if (guestApi && !url.search && (req.method === 'GET' || post)) return studio()
  if(path==='/api/player/social'&&!url.search&&post)return studio()
  if(path==='/api/player/discover'&&!url.search&&post){
    // The feed and the scores of a game are the same for everybody who is not signed in.
    if(/__Host-jotcade=/.test(req.headers.get('Cookie')??'')||Number(req.headers.get('Content-Length')??1e9)>200)return studio()
    if(req.headers.get('Content-Type')?.split(';')[0].trim()!=='application/json')return studio()
    let question:unknown
    try{question=await req.json()}catch{/* The store explains what is wrong. */}
    const data=question&&typeof question==='object'&&!Array.isArray(question)?question:{}
    const key=publicQuestion(data)
    return key?reads(path+key,()=>studio(path,data),()=>later(note(env,slowStore))):studio(path,data)
  }
  const confirmCheckout=(data:{token:string;session:string})=>studio('/internal/connect-checkout',data)
  const sponsors=async(buyer:boolean)=>{
    const config=stagingCheckout(env)
    if(config&&req.headers.has('Cookie')){
      const pending=await studio('/internal/pending-sponsors',{buyer})
      if(pending.ok){
        const sessions=await pending.json() as {session:string;token:string}[]
        await Promise.all(sessions.map(s=>syncSponsor(config,s,data=>studio('/internal/studio-receipt',data))))
      }
    }
    return checkout(config,await studio(),fetch,confirmCheckout)
  }
  if(path==='/api/player/sponsors'&&!url.search&&post)return sponsors(true)
  if (path.startsWith('/api/reviews/')) {
    if (url.search || !/^\/api\/reviews\/[a-z0-9-]{1,64}(?:\/(start|finish|claim|issue))?$/.test(path)) {
      return Response.json({error:'Reviews are unavailable for this game.'},{status:404})
    }
    if (req.method!=='GET' && !post) return new Response(null,{status:405})
    return studio()
  }
  if(req.method==='GET' && path==='/api/auth/google')return beginGoogle(req,env,false)
  if(req.method==='GET' && path==='/api/auth/google/callback')return finishGoogle(req,env,studio)
  if(!url.search && /^\/api\/auth\/(?:options|identity|signup|attach|forgot|inspect|verify|reset)$/.test(path)){
    if(req.method!=='GET' && !post)return new Response(null,{status:405})
    return studio()
  }
  if (!url.search && /^\/api\/player\/(?:signup|login|logout|account\/delete|session|dashboard|profile|favorite|challenge|progress\/(?:[a-z0-9-]{1,64}|u\/[a-f0-9]{32}))$/.test(path)) {
    if(req.method!=='GET' && !post)return new Response(null,{status:405})
    return studio()
  }
  if(path==='/api/player/membership'&&post&&!url.search){
    if(!env.STRIPE_TEST_SECRET?.startsWith('sk_test_')||!env.STRIPE_TEST_SIGNING?.startsWith('whsec_'))
      return Response.json({enabled:false})
    return membershipRoute(env,await studio(),fetch,confirmCheckout)
  }
  if(path==='/api/player/sponsor'&&post&&!url.search){
    const copy=env.SPONSOR_COPY?.trim().slice(0,180)
    return Response.json({copy:copy||'Turn your next idea into a playable world.',demo:!copy})
  }
  if((path==='/api/player/store'||path==='/api/player/achievements') && !url.search && post)return studio()
  const access = env.ACCESS_TEAM !== undefined || env.ACCESS_AUD !== undefined
  let authenticated = false
  try {
    authenticated = access ? await verifyAccess(req, env) : await verifyTemporary(req, env.STAGING_LOGIN)
  } catch { /* Bad credentials and unavailable verification both deny access. */ }
  tester = authenticated
  if (!access && openSite(env)) authenticated = true
  if (image) {
    privateArt=authenticated
    return studio()
  }
  if (!authenticated) {
    // Do not challenge public game visitors for a staging password.
    if(path==='/api/npc')return Response.json({error:productionBuild?'AI chat requires private access. You can still use Talk.':'AI chat requires private staging access. You can still use Talk.'},{status:403})
    if (access || !env.STAGING_LOGIN) return new Response(productionBuild?'Private access required':'Private staging', { status: 403 })
    return new Response('Sign in to Jotcade staging.', {
      status: 401, headers: { 'WWW-Authenticate': 'Basic realm="Jotcade staging"' },
    })
  }
  if(path==='/api/blender'&&!url.search)return blenderRoute(req,env,()=>studio(post?'/internal/export':'/api/session'))
  if(path==='/api/studio/scene'&&post&&!url.search){
    let input
    try{input=await readPromptBody(req,false,true)}catch{return Response.json({error:'Check the scene request.'},{status:400})}
    const {projectId,version,prompt,sceneEdit,battlefield}=input
    const id=req.headers.get('Idempotency-Key')
    const validMap=mapRequest(battlefield)&&sceneEdit===undefined
    const validScene=sceneRequest(sceneEdit)&&Object.keys(sceneEdit).length===2&&battlefield===undefined
    if(typeof projectId!=='string'||projectId.length!==36||typeof version!=='number'||(!validMap&&!validScene)||prompt.length>1200)
      return Response.json({error:'Select a valid scene and describe one edit.'},{status:400})
    const reservation=await studio('/internal/reserve',{id,projectId,version,reviewer:true,director:true})
    if(!reservation.ok)return reservation
    let usage:unknown=null,result,message=''
    try{
      const {base}=await reservation.json() as {base?:{config:unknown}}
      if(!isWorldSpec(base?.config)||!supportsStudio(base.config))throw Error('Choose a 3D project.')
      const context=validMap&&base.config.arena?mapContext(base.config.arena,battlefield):undefined
      if(validMap&&!context)throw Error('Choose a battlefield.')
      const response=await env.GENERATOR.fetch(new Request('https://ai.internal/api/preview',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':id!},
        body:JSON.stringify({prompt,dimension:'creative',chat:{action:'discuss',history:[]},sceneEdit,battlefield:context}),
      }))
      const meter=response.headers.get('X-Jotcade-Metering')
      if(meter&&meter!=='unknown')usage=JSON.parse(meter)
      else if(!meter&&[400,409,413,415,429,503].includes(response.status))usage={inputTokens:0,cachedTokens:0,outputTokens:0}
      if(response.ok){
        const {patch}=await response.json() as {patch:unknown}
        if(context)result=checkMapPatch(context.arena,patch)
        else if(validScene)result=editScene(sceneEdit,patch)
      }else if(context&&response.status===422){
        const data=await response.json() as {error?:unknown}
        if(typeof data.error==='string')message=data.error.slice(0,160)
      }
    }catch{/* Reconcile provider usage even on invalid patches or interrupted requests. */}
    const settled=await studio('/internal/settle',{id,success:!!result,usage})
    if(!settled.ok||!result)return Response.json({error:message||'The scene was left unchanged. Try a smaller edit or check usage.'},{status:422})
    return Response.json(result)
  }
  if((path==='/api/team/review'||path==='/api/director')&&post&&!url.search){
    const director=path==='/api/director'
    let input
    try{input=await readPromptBody(req,false,true)}catch(e){
      return Response.json({error:'Provide a goal and an optional preview frame.'},{status:e instanceof PreviewError?e.status:400})
    }
    const {projectId,version,role,prompt,frame,metrics,insightRelease}=input
    if(typeof projectId!=='string'||projectId.length!==36||typeof version!=='number'||
      (director?Object.keys(input).some(k=>!['projectId','version','prompt','frame','insightRelease'].includes(k)):
        typeof role!=='number'||!Number.isInteger(role)||!crew[role])||prompt.length>1200||
      (insightRelease!==undefined&&(!director||typeof insightRelease!=='number'||!Number.isSafeInteger(insightRelease)||insightRelease<1))||
      (frame!==undefined&&((!director&&role!==3)||!validFrame(frame)))||
      (metrics!==undefined&&(typeof metrics!=='string'||metrics.length>200)))
      return Response.json({error:director?'Choose a saved game, a goal up to 1,200 characters and an optional JPEG.':
        'Choose a saved version and a reviewer. Only the art director accepts a JPEG.'},{status:400})
    const id=req.headers.get('Idempotency-Key')
    let playerResults
    if(director&&insightRelease!==undefined){
      // Refresh the owner's aggregates before reserving usage. Never accept
      // reported counts, player data or experiment settings from the browser.
      const lab=await studio('/api/games/insights',{action:'lab',project:projectId})
      if(!lab.ok)return lab
      playerResults=directorInsights(await lab.json() as Experiment)
      if(playerResults?.release!==insightRelease)
        return Response.json({error:'Player results changed. Reopen Director before sharing.'},{status:409})
    }
    const reservation=await studio('/internal/reserve',{id,projectId,version,reviewer:true,...(director?{director:true}:{})})
    if(!reservation.ok)return reservation
    let success=false,usage:unknown=null,reply:unknown
    try{
      const {base,brief,recent,plan}=await reservation.json() as {base:unknown;brief?:string;recent?:unknown;plan?:unknown}
      const response=await env.GENERATOR.fetch(new Request('https://ai.internal/api/preview',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':id!},
        body:JSON.stringify({base,dimension:'creative',chat:{action:'discuss',history:[]},frame,
          ...(director?{director:{brief,recent,plan,playerResults},prompt}:{prompt:reviewTask(role as number,prompt,'',metrics??'',2400)})}),
      }))
      const meter=response.headers.get('X-Jotcade-Metering')
      if(meter&&meter!=='unknown')usage=JSON.parse(meter)
      else if(!meter&&[400,409,413,415,429,503].includes(response.status))usage={inputTokens:0,cachedTokens:0,outputTokens:0}
      if(response.ok){
        const answer=await response.json() as {reply?:string;review?:unknown}
        reply=director?answer.review:answer.reply
      }
      success=director?validDirectorReview(reply,!!frame):typeof reply==='string'&&!!reply.trim()&&reply.length<=1000
    }catch{/* Keep uncertain provider charges available for reconciliation. */}
    const settled=await studio('/internal/settle',{id,success,usage})
    if(!settled.ok||!success)return Response.json({error:'Review interrupted. Check usage before retrying.'},{status:502})
    return Response.json({...(director?{review:reply}:{reply}),usage:(await settled.json() as {usage:unknown}).usage})
  }
  if (path==='/api/artwork' && !url.search) {
    if (!post && req.method!=='GET') return new Response(null,{status:405})
    const start=await studio()
    if (!post || start.status!==202) return start
    // When the page closes, Cloudflare gives this request about 30 seconds more. An
    // order that is ready by then is stored. Any other one ends without coins.
    keepBuildAlive?.()
    const {id,request}=await start.json() as {id:string;request:{slot:string;like?:string;base?:string}}
    // Nothing is spent until the AI service has the order. From then on only its receipt tells.
    const nothing={inputTokens:0,cachedTokens:0,outputTokens:0}
    let usage:unknown=nothing
    try {
      // The store checked whose painting this is. Without the one to change, the order makes no
      // sense. A 3D model that changes is part of its own order.
      const shown=isPainting(request.slot)?request.base??request.like:undefined
      const read=async()=>(await env.ART_BUCKET?.get('art/'+shown+'.webp'))?.arrayBuffer()
      const painting=shown?await read().catch(()=>undefined):undefined
      if(shown&&request.base&&!painting){
        await studio('/internal/settle',{id,usage,success:false})
        return Response.json({error:'This painting could not be loaded. Nothing was charged.'},{status:409})
      }
      const order=new Request('https://ai.internal/internal/artwork',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':id},
        body:JSON.stringify(painting?{...request,picture:{role:request.base?'now':'style',data:Buffer.from(painting).toString('base64')}}:request),
      })
      usage=null
      const response=await env.GENERATOR.fetch(order)
      const meter=response.headers.get('X-Jotcade-Metering')
      if (meter && meter!=='unknown') usage=JSON.parse(meter)
      else if (!meter && [400,409,429,503].includes(response.status)) usage=nothing
      const data=await response.json() as {image?:unknown;face?:unknown;cast?:unknown;model?:unknown;error?:string;note?:unknown}
      if (!response.ok) {
        await studio('/internal/settle',{id,usage,success:false})
        return Response.json({error:data.error||'Art generation is unavailable.'},{status:response.status})
      }
      // A drawing that somebody added is never stored. It ends with this request.
      const saved=await studio('/internal/artwork',request.slot==='figure'?{id,usage,recipe:data.model}:request.slot==='cast'?{id,usage,cast:data.cast??null}:
        {id,request,usage,image:data.image,model:data.model,face:data.face})
      if (saved.ok) return typeof data.note==='string'?Response.json({...await saved.json() as object,note:data.note},{status:saved.status}):saved
    } catch { /* Settle exactly once, even on an interrupted transfer. */ }
    await studio('/internal/settle',{id,usage,success:false})
    return Response.json({error:'Could not save the artwork. Check your library before trying again.'},{status:502})
  }
  if(req.method==='GET'&&!url.search&&/^\/api\/art-orders\/[a-f0-9-]{36}$/.test(path))return studio()
  if(path==='/api/npc' && !url.search){
    if(!post)return new Response(null,{status:405})
    const start=await studio()
    if(start.status!==202)return start
    const {request,npc}=await start.json() as {request:{id:string;prompt:string};npc:unknown}
    let usage:unknown=null,answer:{reply?:unknown;variant?:unknown;chain?:unknown}={}
    let issue:string|null=null
    try{
      const response=await env.GENERATOR.fetch(new Request('https://ai.internal/api/preview',{
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':request.id},
        body:JSON.stringify({prompt:request.prompt,npc}),
      }))
      issue=response.headers.get('X-Jotcade-Issue')
      const metering=response.headers.get('X-Jotcade-Metering')
      if(metering && metering!=='unknown')usage=JSON.parse(metering)
      else if(!metering && [400,409,413,415,429,503].includes(response.status)){
        usage={inputTokens:0,cachedTokens:0,outputTokens:0}
      }
      if(response.ok){
        const {reply,variant,chain}=await response.json() as {reply:unknown;variant:unknown;chain?:unknown}
        answer={reply,variant,chain}
      }
    }catch{ /* Settle even on a timeout. Never pass provider errors to a player. */ }
    const result=await studio('/internal/npc',{request,usage,...answer})
    if(result.status===502 && issue==='format')return Response.json({
      error:'The guide could not create a valid response for this stage. Try a simpler request. Your quests are unchanged.',
    },{status:502})
    if(result.status===502 && issue && ['rate','paused','timeout','declined','quota'].includes(issue)){
      return Response.json({error:studioIssues[issue as keyof typeof studioIssues]},{status:502})
    }
    return result
  }
  if(req.method==='GET' && path==='/api/creator/google')return beginGoogle(req,env,true)
  let unlimited=env.STAGING_TEST_MODE==='open'
  const testMode=!unlimited ? {} : openSite(env) ? {publicAccess:true} : {unlimited:true}
  if (!url.search && /^\/api\/studio-chat\/[a-f0-9-]{36}$/.test(path)) {
    return req.method==='GET' || post ? studio() : new Response(null,{status:405})
  }
  if(!url.search&&post&&(path==='/api/builds'||path==='/api/campaigns'))return studio()
  if(!url.search&&/^\/api\/games\/[a-f0-9-]{36}\/(director|development)$/.test(path)&&(post||req.method==='GET'))return studio()
  const provider = async () => {
    try {
      const check = await env.GENERATOR.fetch(new Request('https://ai.internal/api/preview'))
      const data = await check.json() as { enabled:boolean;remaining:number;claude?:boolean;painter?:boolean }
      if(check.ok && typeof data.enabled==='boolean' && Number.isInteger(data.remaining)) {
        return {available:true,enabled:data.enabled,remaining:data.remaining,...(data.claude===true?{claude:true}:{}),...(data.painter===true?{painter:true}:{})}
      }
    } catch { /* Keep pause available during an AI service outage. */ }
    return {available:false,enabled:false,remaining:0}
  }
  if(!url.search && /^\/api\/admin(?:\/(?:session|activate|verify|lock))?$/.test(path)) {
    if(!post && req.method!=='GET')return new Response(null,{status:405})
    const state=await studio()
    if(!state.ok||path!=='/api/admin')return state
    let health=null
    try{
      const record=await env.ART_BUCKET?.get('ops/'+studioStoreName+'/health.json')
      if(record){
        const {at,assets,service,checkpoint,latencyMs}=await record.json<{at:number;assets:boolean;service:boolean;checkpoint:boolean;latencyMs:number}>()
        if(Number.isSafeInteger(at)&&Number.isSafeInteger(latencyMs))health={at,assets:assets===true,service:service===true,checkpoint:checkpoint===true,latencyMs}
      }
    }catch{/* Retain access to incident controls even if storage is unavailable. */}
    const backup=await backupRecord(env,studioStoreName).catch(()=>null)
    return Response.json({...await state.json() as object,health,backup,provider:{...await provider(),...testMode}})
  }
  if (!url.search && /^\/api\/(?:signup|login|session|logout|account\/delete|games(?:\/manage|\/support|\/[a-f0-9-]{36}(?:\/(?:history|publish|unpublish|releases|rollback))?)?)$/.test(path)) {
    if (req.method !== 'GET' && !post) return new Response(null, { status: 405 })
    return studio()
  }
  if(!url.search&&post&&!productionBuild&&stagingCheckout(env)){
    if(path==='/api/games/connect')
      return creatorConnectRoute(env,await studio(),data=>studio('/internal/creator-connect',data))
    if(path==='/api/games/payouts')return payoutRoute(env,await studio())
    if(path==='/api/admin/refund'||path==='/api/games/refund')
      return refundRoute(env,await studio(),data=>studio('/internal/connect-refund',data))
  }
  if(path==='/api/games/exchange' && !url.search && post)return studio()
  if(path==='/api/creator/plans'&&!url.search&&post){
    const answer=await studio(),shop=coinSetup(env)
    if(shop&&answer.ok){
      const order=await answer.clone().json() as Parameters<typeof coinCheckout>[1]&{seller?:string;subscription?:string}
      if(order.action&&order.seller===managed)return coinCheckout(shop,order)
      if(order.subscription)return planStatus(shop,order)
    }
    return checkout(stagingCheckout(env),answer)
  }
  if(path==='/api/games/insights'&&!url.search&&post)return studio()
  if(path==='/api/games/sponsors'&&!url.search&&post)return sponsors(false)
  if((path==='/api/games/discover'||path==='/api/games/remix')&&!url.search&&post)return studio()
  if (path === '/api/preview' && !url.search) {
    if (req.method !== 'GET' && req.method !== 'POST') return new Response(null, { status: 405 })
    // Without the gate only invited creators keep open test mode.
    if(unlimited&&openSite(env))unlimited=(await (await studio('/internal/allowance')).json() as {unlimited?:boolean}).unlimited===true
    // Older clients need a positive numeric balance to enable the controls.
    // The explicit server flag is authoritative for Studio clients.
    const preview=(body:object,status=200)=>Response.json(unlimited ?
      {...body,personalRemaining:20,unlimited:true} : body,{status})
    const failure=async(response:Response)=>unlimited ? preview(await response.json() as object,response.status) : response
    if (!post) {
      const response=await studio('/internal/allowance')
      if(!response.ok)return failure(response)
      const {paused,personalRemaining,coins,held}=await response.json() as {paused:boolean;personalRemaining?:number;coins?:number;held?:number}
      const {enabled,remaining,claude,painter}=await provider()
      return preview({enabled:enabled&&!paused,remaining:paused?0:remaining,personalRemaining,coins,held,claude,painter})
    }
    const session = await studio('/api/session')
    if (!session.ok || !(await session.json() as {username?:string}).username) {
      return preview({error:'Log in before generating a game.'},401)
    }
    let input
    try { input=await readPromptBody(req) } catch(e) {
      if(e instanceof PreviewError)return preview({error:e.message},e.status)
      throw e
    }
    const {prompt,projectId,version,mode,dimension,format,size,coins:most}=input
    let chat=input.chat
    if(chat&&typeof chat==='object'&&!Array.isArray(chat)&&'action' in chat&&chat.action==='discuss'){
      const {search,...rest}=chat as Record<string,unknown>
      if(search!==undefined&&typeof search!=='boolean')return preview({error:'Invalid search preference.'},400)
      chat=(search??requestsResearch(prompt))?{...rest,search:true}:rest
    }
    if(format!==undefined&&(dimension!=='creative'||(format!=='2d'&&format!=='3d'&&format!=='fps'&&format!=='arena')))
      return preview({error:'Choose a supported Creative format.'},400)
    if(size!==undefined&&(!asksComplex(size)||dimension!=='creative'||format==='arena'||(input.chat as {action?:unknown}|undefined)?.action!=='build'))
      return preview({error:'Choose a complex build only for a new Creative version.'},400)
    // The price on the button. Without it, the strongest model that the coins pay for starts.
    if(most!==undefined&&(!Number.isSafeInteger(most)||Number(most)<1||dimension!=='creative'||(input.chat as {action?:unknown}|undefined)?.action!=='build'))
      return preview({error:'Reload the page and try again.'},400)
    const editing=projectId!==undefined || version!==undefined
    if (dimension==='creative' ? !chat : dimension!==undefined && (editing || (!chat && mode!=='world') || (dimension!=='3d' && dimension!=='2d')))
      return preview({error:'Choose a supported game mode for a new conversation.'},400)
    if (chat!==undefined && (!validChat(chat) || ((chat.action==='plan'||chat.repair)&&dimension!=='creative') || (editing ? chat.thread!==projectId :
      mode!==(chat.action==='build'?'world':undefined)))) {
      return preview({error:'Invalid Studio conversation.'},400)
    }
    if (Object.keys(input).length!==1+(chat?1:0)+(dimension?1:0)+(format?1:0)+(size?1:0)+(most===undefined?0:1)+(editing?2:mode==='world'?1:0) ||
        (editing && (typeof projectId!=='string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(projectId) ||
      typeof version!=='number' || !Number.isSafeInteger(version) || version<1))) {
      return preview({error:'Choose a saved game version for your edit.'},400)
    }
    const id=req.headers.get('Idempotency-Key')
    const reserve=await studio('/internal/reserve',{id,projectId,version,mode,chat,
      ...(dimension==='creative'?{dimension}:{}),...(size?{size}:{}),...(most===undefined?{}:{coins:most}),
      ...(chat?.action==='build' ? editing ? {prompt} : {brief:prompt} : {})})
    if(!reserve.ok)return failure(reserve)
    const reservation=await reserve.json() as {
      base?:{config:unknown};chat?:unknown;designBrief?:string;local?:{config:unknown;messages:unknown;cursor?:number};personalRemaining?:number;coins?:number;held?:number;tier?:string;wallet?:true
    }
    if (reservation.local) {
      const {remaining}=await provider()
      return preview({...reservation.local,version,remaining,personalRemaining:reservation.personalRemaining,coins:reservation.coins,held:reservation.held,local:true})
    }
    if(chat?.action==='build')keepBuildAlive?.()
    // Only the service binding can report usage. Never forward account cookies,
    // staging credentials or user-provided billing amounts to either service.
    let success=false
    let usage:unknown=null
    let settlement: {messages?:unknown;cursor?:number;recoverable?:true;personalRemaining?:number; coins?:number; held?:number; usage?:{inputTokens:number;outputTokens:number;costMicros:number;coins?:number;models?:{model:string}[]}}
    let recovery:ReturnType<typeof recoveryPayload>
    let result:Response
    let data:Record<string,unknown>
    let reply:string|undefined
    let ideas:StudioIdeas={}
    let conflict:Response|undefined
    try {
      const {base,chat:context}=reservation
      if(editing && !base) throw new Error('The saved draft is unavailable.')
      if(chat && !context) throw new Error('The conversation is unavailable.')
      result=await env.GENERATOR.fetch(new Request('https://ai.internal/api/preview', {
        method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':id!,...(reservation.tier?{'X-Jotcade-Tier':reservation.tier}:{})},
        body:JSON.stringify({prompt,base:isWorldSpec(base?.config)&&readScene(base.config)?{...base,config:withoutScene(base.config)}:base,
          mode,chat:context,dimension,format,designBrief:reservation.designBrief}),
      }))
      const metering=result.headers.get('X-Jotcade-Metering')
      if(metering && metering!=='unknown') usage=JSON.parse(metering)
      else if(!metering && [400,409,413,415,429,503].includes(result.status)) {
        usage={inputTokens:0,cachedTokens:0,outputTokens:0,...(chat?.search?{webSearchCalls:0}:{})}
      }
      data=await (chat && !result.ok ? result.json().catch(()=>({})) : result.json()) as Record<string,unknown>
      if (chat && result.ok) {
        if (chat.action!=='build') {
          if (typeof data.reply!=='string' || !data.reply.trim() || data.reply.length>(chat.action==='plan'?2000:1000)) throw Error('Invalid reply.')
          reply=data.reply
          if(chat.action==='discuss')ideas=readIdeas(data,reply)
          data={reply,remaining:data.remaining}
        } else if (mode==='world' || isWorldSpec(base?.config)) {
          const original=isWorldSpec(base?.config)?readScene(base.config):undefined
          if(original&&isWorldSpec(data.config)&&supportsStudio(data.config))data.config=writeScene(data.config,original)
          if (!isWorldSpec(data.config)) throw Error('Invalid game.')
          // A wish that the arena could not carry out has a check of its own. Balance is always open.
          const undone=data.config.arena?(data.playtest as PlaytestReport|undefined)?.checks.filter(c=>c.status==='unverified'&&c.requirement!=='Late game and balance')
            .map(c=>'“'+c.requirement+'”: '+c.evidence):undefined
          reply=data.config.arena ? arenaSummary(data.config.title,data.config.arena,isWorldSpec(base?.config)?base.config.arena:undefined,undone)
            : isWorldSpec(base?.config) ? describeEdit(base.config,data.config)
            : 'Your playable preview of “'+data.config.title+'” is ready. '+data.config.instructions
          const playtest=data.config.creative||data.config.arena?data.playtest as PlaytestReport|undefined:undefined
          if(data.config.creative && data.repaired===true)reply+=' An automatic repair passed validation.'
          if(playtest){
            const result=playtest.status==='passed'?'Checks passed.':'Some requirements remain unverified.'
            const summary=' Playtest · '+playtest.runs+' simulated runs. '+result+(playtest.won?' A win was observed.':'')
            reply=reply.slice(0,1000-summary.length)+summary
          }
          data={config:data.config,remaining:data.remaining,...(playtest?{playtest}:{})}
          if(!isDeveloperBuild(prompt))recovery=recoveryPayload(data)
        } else {
          if (!isRunnerConfig(data.config)) throw Error('Invalid game.')
          reply='Your updated runner is ready to preview. Review the changes before applying them.'
          if(isRunnerConfig(base?.config) && data.config.seed===base.config.seed && data.art!==undefined)
            recovery=recoveryPayload(data)
          data={config:data.config,art:data.art,remaining:data.remaining}
        }
      } else if (chat) {
        data=studioFailure(result,data?.remaining,unlimited,
          dimension==='creative'&&chat.action==='build'?{problem:data?.error,editing,format}:undefined,reservation.wallet)
      }
      success=result.ok
    } finally {
      const settled=await studio('/internal/settle',{id,success,usage,...(success && chat ? {chat,prompt,reply,version,...ideas,recovery}:{})})
      if (chat && settled.status===409) conflict=settled.clone()
      else if(!settled.ok)throw Error('Request accounting unavailable.')
      settlement=await settled.json() as typeof settlement
    }
    if (conflict) return failure(conflict)
    // Keep raw provider metering private. Only the current operation's aggregate
    // token count and estimated cost are shown to the creator.
    const {personalRemaining,coins,held,usage:measured,messages,cursor,recoverable}=settlement
    const receipt=measured && {tokens:measured.inputTokens+measured.outputTokens,costMicros:measured.costMicros,coins:measured.coins,
      ...(measured.models?.length?{model:[...new Set(measured.models.map(m=>m.model.replace(':long','')))].join('+')}:{})}
    return preview({...data,version,personalRemaining,coins,held,receipt,messages,cursor,recoverable},result.status)
  }
  if (!['GET', 'HEAD'].includes(req.method)) return new Response(null, { status: 405 })
  const frostveilPreview = !productionBuild && /^\/frostveil\/?$/.test(path)
  const contestPage = /^\/campaigns\/(?:mine|new|[a-f0-9-]{36})\/?$/.test(path)
  if (!frostveilPreview && !contestPage && !/^\/(?:admin\/?|my-games\/?|try\/?|terms|privacy|studio(?:\/(?:new|[a-f0-9-]{36}))?\/?)?$/.test(path)) {
    return new Response('Not found', { status: 404 })
  }
  return env.ASSETS.fetch(new Request(origin + '/index.html', { method: req.method }))
}

export default {
  async scheduled(event:unknown,env:Env){
    const at=(event as {scheduledTime?:number}|undefined)?.scheduledTime
    // Alerts run every hour, the checks and the copy every six.
    const full=typeof at!=='number'||new Date(at).getUTCHours()%6===0
    // A failed check never stops the backup, and the other way round.
    const [check,backup,sales]=full?await Promise.allSettled([checkServices(env,studioStoreName,origin),dailyBackup(env,studioStoreName),
      compareCoins(coinSetup(env),data=>env.STUDIO.getByName(studioStoreName).fetch(new Request('https://studio.internal/internal/coin-sale',
        {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})))]):[]
    if(sales?.status==='fulfilled'&&sales.value)console.info('Jotcade coin payments',sales.value)
    if(check?.status==='fulfilled'){
      const health=check.value
      if(health.budget==='warning'||health.budget==='full'||health.stale)console.warn('Jotcade usage review',health)
      else console.info('Jotcade health',health)
    }
    if(backup?.status==='fulfilled'&&backup.value)console.info('Jotcade backup',backup.value)
    const failed=[check,backup,sales].filter(r=>r?.status==='rejected').map(r=>String((r as PromiseRejectedResult).reason?.message))
    if(available(env).email)try{
      const outside:Outside={...(check?.status==='rejected'?{services:failed[0].slice(0,300)}:{}),
        // Staging can run without the second bucket. Production cannot.
        ...(env.BACKUP_BUCKET||productionBuild?{backup:await backupRecord(env,studioStoreName)}:{})}
      const sent=await runAlerts(env,studioStoreName,outside,mail=>deliver(env,mail))
      if(sent)console.info('Jotcade alerts sent',sent)
    }catch(e){failed.push('Alerts failed: '+errorOf(e))}
    if(failed.length)throw Error(failed.join(' · '))
  },
  async fetch(req: Request, env: Env, ctx?:Pick<ExecutionContext,'waitUntil'>) {
    try {
      const pathname=new URL(req.url).pathname
      // A tab may close after a paid reservation. Keep the same generation and
      // settlement alive within the Worker's grace period, without retrying it.
      const response:Promise<Response>=route(req,env,()=>ctx?.waitUntil(response.then(()=>{},()=>{})),work=>ctx?.waitUntil(work))
      return secure(await response, /^\/assets\/(?:simulation|creative|free|balance|lab)\.worker-[\w-]+\.js$/.test(pathname),embedRoute.test(pathname),pathname)
    } catch(error) {
      const place=placeOf(new URL(req.url).pathname),kind=errorOf(error)
      console.error('Jotcade request failed',place,kind)
      const noted=note(env,{place,error:kind})
      ctx?.waitUntil(noted)
      return secure(Response.json({ error: productionBuild?'Jotcade is temporarily unavailable.':'Staging is temporarily unavailable.' }, { status: 503 }))
    }
  },
}
