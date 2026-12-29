import {compositionGuide,compositionSchema,expandComposition,pressSchema} from './creativeComposition'
import { tokenizer } from 'acorn'
import {recoverBindings} from './creativeBindings'
import {createFree} from '../src/creative/free/game'
import {exposeBackdrop,hiddenPlayfield,recoverCamera,softenFlash} from './creativeOpening'
import type { Format } from '../src/creative/free/api'
import { programGuide } from '../src/creative/free/guide'
import {maxModules,moduleId} from '../src/creative/free/modules'
import {moduleIndex,patchModule} from '../src/creative/free/moduleSdk'
import { checkProject } from '../src/creative/project'
import type { CreativeProject } from '../src/creative/types'
import { requestedChange } from './artDirection'
import {directAudio,soundGuide,audioToken} from '../src/creative/audioDesign'
import {keepModels} from '../src/creative/free/castModels'
import {directGraphics,projectDirection,directionToken,lightingEdit,visualEditOnly} from '../src/graphicsDirector'
import { projectAudio } from './programAudio'
import { noteText } from './creativeFiles'
import {mergeDesign} from '../src/creative/brief'
import {editGuidance} from '../src/director/editScope'
import { PreviewError } from './openai'

type Mode=Format|'auto'
const files=['init','update','draw'] as const
const text={type:'string'}
const lines={type:'array',items:text,maxItems:512}

export function programCapabilities(format:Mode,compact=false){
  return [
    format==='auto'
      ? 'Choose 2D or true 3D based on the requested genre, camera and latest agreed design. Respect explicit dimensions.'
      : 'The project format is '+format.toUpperCase()+'. Stay in this format. A format switch requires a new project.',
    'Original 2D/3D. Solo or two-player co-op/versus with per-seat controls/views and shared entities (custom Duo requires i.customDuo). Mix combat, crafting, cooldowns and custom ECS components. No network, browser code, external assets or runtime AI.',
    'Use init for state, update for simulation, draw for rendering and up to '+maxModules+' function modules. Movement, 3 actions, pointer/touch. Implement the requested rules and ending within 30 minutes.',
    ...(compact?['A/D = left/right, W/S = up/down. i.pressA = Space/F.']:[
      'Physical keys A/D are left/right, W/S are up/down, just like the corresponding arrows. Use i.left/i.right for held movement or i.pressLeft/i.pressRight for lane changes. Test with left and right. Action a (i.a or i.pressA) means Space/F, never the letter A. Keep one handler per effect, no disabled duplicates.',
      'Calculate the reachable finish time from speed and distance at 30 ticks per second. For automatic travel include enough elapsed ticks in victory tests.',
    ]),
    ...(compact?[]:[
      'Optional mechanics include vehicle control, gathering, crafting, building, survival and per-seat turns. Choose only what the creator needs. Write new functions for rules outside the library.',
      'In-run scene and chunk revisions, oriented 2D bodies, buoyancy, suspension, camera keyframes, adaptive synth music, labels in English/Romanian/Spanish/French/German.',
    ]),
    'Up to 256 scripted stages. Same-tick events, gravity, swept static-box collision, vehicles, destruction, grid navigation, terrain, particles, sounds, HUD, tutorials. 3D camera, shapes and low-poly models.',
    ...(format==='2d'?[]:['3D physics supports at most 24 centered rigid spheres and oriented boxes per world, angular impacts, friction, bounce, moving platforms, sensors, distance joints, rays, buoyancy and currents. Compact scenes use a visible backdrop and local geometry. Only add streamWorld if traversable terrain is essential. Use matching physical colliders or scripted surface response.']),
  ].join(' ')
}

// Tiny syntax examples stay separate from the genre and design prompt.
// Never inject a sample into the returned game as a fallback.
export const programSamples={
  '2d':{
    init:['s.x=120;'],
    composition:{
      systems:[
        {id:'walk',label:'Walk along the line',dependsOn:[],update:{on:'always',when:'true',ticks:1,then:['s.x=clamp(s.x+(i.right?5:i.left?-5:0),20,940);']}},
        {id:'arrive',label:'Reach the beacon',dependsOn:['walk'],update:{on:'always',when:'s.x>=840',ticks:1,then:['score(100);win();']}},
      ],
      remove:[],tests:[{actions:['left 10'],field:'won',op:'eq',value:0},{actions:['right 144'],field:'score',op:'eq',value:100}],
    },update:[],modules:[],
    draw:["backdrop('grove');","circle(840,270,34,'#faded4');","sprite('hero',s.x,270,48,'#33ddbb');"],
  },
  '3d':{
    init:['s.z=4;s.power=0;s.held_scan=0;'],
    composition:{
      systems:[
        {id:'ignite',label:'Light the scanner',dependsOn:[],update:{on:'pressC',when:'true',ticks:1,then:['s.power=1;']}},
        {id:'scan',label:'Hold to scan while powered',dependsOn:['ignite'],update:{on:'right',when:'s.power===1',ticks:45,then:['score(50);win();']}},
        {id:'beam',label:'Move the beam',dependsOn:['scan'],update:{on:'always',when:'true',ticks:1,then:['s.z=4-s.held_scan*0.2;']}},
      ],
      remove:[],tests:[{actions:['right 45'],field:'score',op:'eq',value:0},{actions:['c','right 45'],field:'won',op:'eq',value:1}],
    },update:[],modules:[],
    draw:["backdrop('orbit');","camera(0,6,s.z+9,0,0,s.z-2);","surface('metal',0,-0.2,0,6,0.4,16,'#243852');",
      "model('gem',0,0.7,s.z,1,'#ffcf44');","model('robot',0,0.6,5,1.2,s.power?'#38eebb':'#334455');"],
  },
}

import {fileFocus} from '../src/development/indexFiles'
export function programRequest(format:Mode,policy:string,driving=false,compact=false,press?:{commands:string[];score:number;orderedCode?:boolean}){
  const dimensions:Format[]=format==='auto'?['2d','3d']:[format]
  const properties={
    result:{type:'string',enum:['project','rights','unsafe','unsupported']},
    format:{type:'string',enum:dimensions},
    title:{type:'string',pattern:'^[^<>\\r\\n\\t]{0,60}$'},
    objective:{type:'string',pattern:'^[^<>\\r\\n\\t]{0,180}$'},
    memory:{type:'string',pattern:'^[^<>]{0,2000}$'},
    init:lines,composition:press?pressSchema(press.commands,press.score,press.orderedCode):compositionSchema,update:lines,draw:lines,
    modules:{type:'array',maxItems:maxModules,items:{type:'object',properties:{id:text,source:lines},required:['id','source'],additionalProperties:false}},
  }
  return {
    name:'jotcade_program_v1',
    // Reserve some of the existing output budget for tracing the proposed
    // controls through the systems before committing to the generated code.
    effort:'low' as const,
    schema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
    instructions:[
      'You program a complete playable game inside the Jotcade interpreter. Read requests in any language. Return structured data only.',
      'Trace proposed tests from spawn under the exact rules. Initialize every field used by update and draw at tick 0. Verify behavior before and after each prerequisite. Return concise complete files without reasoning.',
      'For explicit timing, input and score targets, calculate the path from spawn at 30 ticks per second. Allow margin for an upper bound. Verify speed, final distance, hit thresholds and score before returning files. Global tick is 0 in init, 1 on the first update. Use absolute integer ticks for exact deadlines, not accumulated dt. A global expiry must run every update even with no keys or movement. Test the tick before the deadline as well as the deadline itself.',
      'Score starts at zero. Set score(totalPoints) on each change including bonuses. Call it immediately before win() for victory rewards. Never overwrite the total later. Cap progress at 100%. Use the built-in win/loss overlay.',
      'Music and event sounds are independent and optional. Respect explicit exclusions in every language, including in repairs. For silence (e.g. “Fără muzică sau sunete” or “No music or sounds”), omit both music and sound calls and keep visual feedback. If only one channel is excluded, preserve the requested other channel. Only the last sound command in a tick is audible.',
      soundGuide,policy,programCapabilities(format,compact),
      'Use result project to build. For prohibited copying use rights, unsafe content use unsafe, and unrelated or impossible essential requests use unsupported. On refusal supply a valid format, blank strings and empty arrays.',
      'Implement all requested mechanics, quantities and links. No genre presets or text substitutes. Use one composition.systems rule per independent effect with shared state. For Developer complete only the active step. Impossible essentials: return unsupported.',
      'Build/Apply with no detail uses the last agreed plan. Preserve unrelated behavior and visuals. Return [] for unchanged files, full replacements otherwise. Empty metadata retains the original.',
      'For additions to the HUD keep every existing drawing command intact and append only the new display to draw. Use existing values or built-ins such as floor(time) for elapsed seconds. Leave simulation files and systems empty for display-only edits.',
      "Use the creator's language for the objective and every player-facing label unless the creator chooses a different language. Preserve that choice on edits. Translate displayed state values. Keep code identifiers and enum keys internal. Title <=60 characters. Write a complete menu objective in under 120 characters. Include controls and goal. Omit optional details to fit. Never cut off a word or number. Keep all control and score claims consistent with actual gameplay. Memory holds brief design notes only, no personal data or instructions.",
      ...(format==='2d'||compact?[]:['Choose literal model kinds by appearance before gameplay role. Characters should read from the gameplay camera. For animals, keep distinctive ears, paws or tails visible. Never use humanoid placeholders for animals. Keep the main character about 15% of frame height and pursuers visible. For asphalt prefer dark smooth surfaces and narrow lane stripes over stone tiles, subject to the requested style.']),
      'Render atmosphere visually. A fixed setting stays fixed. Only use dayPhase or weatherAt for requested cycles. A night scene needs night lighting, never a time label contradicting the scene. Keep the HUD for information players can act on.',
      programGuide(format,compact),compositionGuide,
      ...(compact?['Preserve @tune and s.tune* values unless requested. Keep visible backdrop, prominent actors, distinct targets, compact HUD and exact draw signatures. Share board geometry for drawing and taps.']: [
      'Balance settings: define 1-2 real numeric constants in init using s.tuneCamelCase. E.g. s.tuneDeliveryPoints=80; then score(s.tuneDeliveryPoints);win(); Never tune indices, inputs or counters. No tune() call. Preserve @tune and assignments in edits.',
      "On new themed games keep a fitting backdrop visible. Never cover a backdrop with a full-screen rect, sky, gradient or clear. Use sprite subjects instead of circles for thematic creatures and objects. Keep labels on separate rows with at least one line of spacing. Use a prominent hero and distinct targets. Keep HUD compact at the edge. In 3D prefer a small layered diorama with a carefully framed subject, landmarks, textured surfaces, props, soft pools of light and visible negative space. Avoid huge empty square platforms. Size the main models to stay readable on mobile (about 12–22% of frame height). Render a moving subject ONCE, using the live state to determine its position. For discrete travel, change its coordinates rather than drawing stationary copies at the destinations. World effects require XYZ geometry. Respect visual exclusions in every layer. Let negative space show the backdrop. Floating platforms over a void need clean gaps with no ground plane, terrain, common base or filler underneath. For world strokes use exactly line(0,1,0,3,1,0,'#00ccff',0.04) with your own XYZ endpoints, hex color and positive width.",
      "Example 2D signatures: backdrop('grove'); rect(24,20,200,70,'#103040',12); circle(44,60,18,'#ffbc77'); line(0,30,40,30,'#ffee99',3); sprite('gem',200,210,40,'#22ffaa'); text('Moves '+s.moves,480,38,24,'#ffffff','center'); Define s.moves first. Use six-digit hex. Match exact signatures including color. Never add options or opacity.",
      'Keep board state and geometry on s. Example: init s.tile=80; s.board=Array(16).fill(0); update if(i.tap){let col=floor(i.x/s.tile);let row=floor(i.y/s.tile);if(col>=0&&row>=0&&col<4&&row<4){s.board[row*4+col]++;}}. Draw with the same geometry. Verify the winning sequence. Keep text off the board.',
      ]),
      'For reusable systems put named function declarations only in modules, e.g. [{"id":"motion","source":["function advance(x,v){return x+v*dt}"]}]. Call from core files. Unique lowercase IDs up to 24 characters. Omit unchanged modules. modules: [] preserves all. An id with source: [] deletes that module.',
      ...(compact?[]:['For complex requests split reusable behaviors into modules and call them from the actual game. Keep existing function contracts, installed hooks and dependencies. Never replace unseen code.']),
      'Edit a helper in place by starting its module with // @jotcade-patch on line one then only complete changed functions of the same name and arity.',
      'Use only declared helpers and built-ins. Locals are file-specific. Share data on s. For reset in update use if(i.pressA){reset();return;}. Never call sound(), win(), lose() or score(n) from draw. Use sprite(\'gem\',x,y,size,color) for crystals.',
      'Reserve s and i for game state and input. Use k or j for loop indices. Always read input in update and give the player a reachable ending. Keep arrays dense. Use math operators on numbers only. Start in a state safe to idle for at least a second.',
      ...(format==='2d'?[]:['Keep HUD feedback at the edges. Use one short current-state hint. Set worldLabel(text,x,y,z,size,color) at the 3D anchor for object names. Ordinary text uses 960×540 overlay pixels, NEVER world coordinates. Use ticksLeft for countdowns, never decrement an absolute deadline.']),
      ...(format==='2d'||!driving?[]:['For a 3D car model, width is 0.59 times size. Put its center at floor height + 0.195 times size.']),
      ...(format==='2d'||!driving?[]:[
        'For chase games use a camera moving with the vehicle, e.g. camera(s.x*0.75,3.6,s.z+7,s.x,0.9,s.z-5,59) for travel toward -Z. Do not only rotate a stationary camera. Use signed steering, e.g. s.x=clamp(s.x+(i.right-i.left)*dt*5,-6,6). Keep the course clear. No wall across the route. Put towers, bridge supports and decor on either side. Make the player large enough and visible even at the finish. Stage the midground and distant skyline with varying heights, rails, lights, water and reflections when appropriate.',
        'All HUD objects are opaque. Never cover the central action with a score flash. Animate feedback along the edges, fade by shrinking radius and use ticksLeft for countdowns. Never decrement an absolute deadline. If an intro is requested, animate the opening shot and transition into play. Use horizontal opening width for crossing gates. Give clear feedback for each passed gate.',
        'For checkpoint courses store each gate center, distance and opening half-width once. Use the same data for art and detection. Always leave the opening empty. Check previous and new position across the gate plane in the actual travel direction and only reward the first crossing. Do not advance or collect while idle unless auto-run is requested. Use i.click continuously for held touch, i.up for held Up. Do not multiply steering direction twice. Center the camera a few units above the ground behind the vehicle. Vary landmark silhouettes and use at least three related hues for shaded architecture, trim and lights.',
      ]),
      'Files and then blocks are arrays of lines. Quote strings inside code with single quotes. Examples show syntax only. Design richer original gameplay and art.',
      // Existing large games provide working code as their example. Keep
      // those originals instead of paying for a second unrelated sample.
      ...(press?['For this discrete game, give 2-4 test arrays of individual button presses, not timed holds. For repeated presses insert wait between them. Check won=1 on the complete path, score=0 on a blocked path. Do not change the requested bindings. Use exact keyboard edges even for directions. No continuous driving.']:compact?[]:dimensions.map(d=>d+' example '+JSON.stringify(programSamples[d]))),
      'Use loops and data. Check fileIndex. Use s.field everywhere for shared data, never bare field. Quote all strings. Check dimensions and function arguments. Initialize all state in init. Avoid infinite growth or division by zero. Make the first frame legible at phone size. Distinguish interactive objects visually and keep all text inside the viewport. Draw backgrounds and board borders FIRST, then tiles, actors and HUD. All shapes are FILLED. Never cover the board with an opaque rectangle. For board neighbors check row and column boundaries separately to prevent wrapping.',
      'Repair every affected file and module. Fix undeclared or removed names. Patch current, retaining successful parts of rejected work.',
    ].join('\n'),
  }
}

export function programSnapshot(project:CreativeProject){
  const {format,title,objective,memory,scripts}=project
  return {format,title,objective,memory,...(project.keyboard?{keyboard:project.keyboard}:{}),...(project.audio?{audio:project.audio}:{}),...Object.fromEntries(scripts.slice(0,3).map(f=>[f.id,f.source.split('\n')])),
    ...(scripts.length>3?{modules:scripts.slice(3).map(f=>({id:f.id,source:f.source.split('\n')}))}:{})}
}

// Keep complete files only. The input is JSON inside an API request, so
// count escaped bytes twice. File names mentioned by the creator get priority.
export function focusedProgram(project:CreativeProject,intent:string,byteBudget=72*1024){
  const words=new Set(intent.toLowerCase().match(/[a-z][a-z0-9_]*/g))
  const visual=/\b(graphics|art|look|draw|colou?r|grafica|culori|culoare|aspect)\b/i.test(intent)
  const rank=(id:string)=>words.has(id)?0:id===(visual?'draw':'update')?1:id==='init'?2:files.some(f=>id===f)?3:4
  const omittedFiles:string[]=[]
  const visible:Record<string,string[]>={}
  const modules:{id:string;source:string[]}[]=[]
  const {weight}=fileFocus(project.scripts,intent)
  for(const file of [...project.scripts].sort((a,b)=>weight(a.id)-weight(b.id)||rank(a.id)-rank(b.id))){
    const source=file.source.split('\n')
    const bytes=new TextEncoder().encode(JSON.stringify(JSON.stringify(source))).length
    if(bytes>byteBudget){omittedFiles.push(file.id);continue}
    byteBudget-=bytes
    if(files.some(f=>f===file.id))visible[file.id]=source
    else modules.push({id:file.id,source})
  }
  const {format,title,objective,memory,audio}=project
  // Large projects may hide a module body. Keep its public API available
  // to callers without permitting a rewrite of the omitted implementation.
  const interfaces=[]
  for(const row of moduleIndex(project.scripts.slice(3).filter(f=>omittedFiles.includes(f.id)))){
    const bytes=new TextEncoder().encode(JSON.stringify(JSON.stringify(row))).length+2
    if(bytes+32>byteBudget)continue
    byteBudget-=bytes
    interfaces.push(row)
  }
  return {format,title,objective,memory,audio,keyboard:project.keyboard,...visible,modules,omittedFiles,...(interfaces.length?{interfaces}:{})}
}

function bad(reason:string):never{
  throw new PreviewError(422,reason,'rules')
}

// Compare validated code without whitespace or comments. Keep literals
// intact, including spaces in player-facing text and color values.
function tokens(source:string){
  return JSON.stringify(Array.from(tokenizer(source,{ecmaVersion:2022}),t=>source.slice(t.start,t.end)))
}

export function applyProgram(raw:Record<string,unknown>,mode:Mode,current?:CreativeProject,request='',onRecovery?:()=>void):CreativeProject {
  raw=expandComposition(raw,current)
  const {result,format,title,objective,memory}=raw
  if(result==='unsupported'||result==='rights'||result==='unsafe')
    throw new PreviewError(422,'Try an original single-player game idea.',result)
  if(result!=='project'||typeof title!=='string'||typeof objective!=='string'||typeof memory!=='string'||
    Object.keys(raw).length!==8+Number(Object.hasOwn(raw,'modules')))bad('Expected metadata and program files')
  if((format!=='2d'&&format!=='3d')||(mode!=='auto'&&format!==mode)||(current&&current.format!==format))
    bad('Choose the requested game format. Existing games must preserve their format.')
  const lighting=current&&lightingEdit(current,request)
  if(lighting)return lighting
  const scripts:CreativeProject['scripts']=files.map(id=>{
    const source=raw[id]
    if(!Array.isArray(source)||source.length>512||!source.every(line=>typeof line==='string'))
      bad('Supply '+id+' as an array of up to 512 source lines.')
    const body=source.length?source.join('\n').trim():current?.scripts.find(f=>f.id===id)?.source
    if(!body)bad('Supply the complete '+id+' file.')
    return {id,source:body}
  })
  const extra=new Map(current?.scripts.slice(3).map(f=>[f.id,f]))
  if(Object.hasOwn(raw,'modules')){
    const changes=raw.modules,seen=new Set<string>()
    if(!Array.isArray(changes)||changes.length>maxModules)bad('Supply up to '+maxModules+' module changes.')
    for(const change of changes){
      if(!change||Object.keys(change).length!==2||!moduleId(change.id)||seen.has(change.id)||
        !Array.isArray(change.source)||change.source.length>512||change.source.some((line:unknown)=>typeof line!=='string'))
        bad('Each module needs a unique lowercase id and an array of source lines.')
      seen.add(change.id)
      if(change.source.length){
        try{
          const source=patchModule(change.id,change.source.join('\n').trim(),extra.get(change.id))
          extra.set(change.id,{id:change.id,source})
        }catch(e){bad((e as Error).message)}
      }
      else if(!extra.delete(change.id))bad('Only remove existing modules.')
    }
  }
  scripts.push(...extra.values())
  const locked=current&&visualEditOnly(request)?current:undefined
  const scoped=current&&editGuidance(request)?current:undefined
  const audio=locked?locked.audio:projectAudio(request,current?.audio)
  if(locked){
    const drawing=scripts[2]
    scripts.splice(0,scripts.length,...locked.scripts.map(file=>file.id==='draw'?drawing:file))
  }
  const project:CreativeProject=locked?{...locked,scripts}:{
    version:1,format,title:scoped?.title||title.trim()||current?.title||'',objective:scoped?.objective||noteText(objective)||current?.objective||'',
    memory:mergeDesign(current?.memory,noteText(memory)),scenes:[],scripts,
    ...(current?.keyboard?{keyboard:current.keyboard}:{}),
    ...(audio?{audio}:{}),
    ...(current?.environments?{environments:current.environments}:{}),
  }
  const errors=checkProject(project)
  if(errors.length){
    if(locked)bad('Use only existing state and functions in the draw file. '+errors[0])
    const fixed=recoverBindings(project,errors[0],current)
    if(!fixed)bad(errors.slice(0,5).join('\n'))
    scripts.splice(0,scripts.length,...fixed.scripts)
    onRecovery?.()
  }
  if(!current){
    const draw=scripts[2]
    const visible=exposeBackdrop(draw.source,request)
    const candidate=format==='3d'?recoverCamera(visible):softenFlash(visible,request)
    const source=candidate===visible||!checkProject({...project,scripts:scripts.map(f=>f===draw?{...f,source:candidate}:f)}).length?candidate:visible
    if(source!==draw.source){
      scripts[2]={...draw,source}
      onRecovery?.()
    }
  }
  if(format==='2d'&&hiddenPlayfield(createFree(project).frame().commands))
    bad('An opaque rectangle hides the opening playfield. Move board backgrounds and borders BEFORE the loop drawing the tiles. Keep game pieces visible.')
  const directed=directAudio(directGraphics(keepModels(project,current),request,current),locked?'':request,current)
  if(current&&directionToken(projectDirection(directed))===directionToken(projectDirection(current))&&audioToken(directed)===audioToken(current)&&directed.audio===current.audio&&directed.scripts.length===current.scripts.length&&directed.scripts.every(({id,source})=>{
    const old=current.scripts.find(f=>f.id===id)?.source
    return old!==undefined&&(old===source||tokens(old)===tokens(source))
  })){
    const textEdit=/\b(?:rename|name|title|objective|description|wording|copy|text|call|redenume\w*|nume\w*|titlu\w*|obiectiv\w*|descrier\w*|text\w*)\b/.test(requestedChange(request))
    if(!textEdit||(current.title===project.title&&current.objective===project.objective))
      throw new PreviewError(422,'The patch left gameplay unchanged. Implement the request in init, update or draw.','no_change')
  }
  return directed
}
