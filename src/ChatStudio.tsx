import {tr} from './i18n/translate'
import { Fragment, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { WorldSpec } from './game2d/rules'
import { PromptBuilder, PromptEditor, StudioGuide } from './StudioGuide'
import {dedicatedEngine,nativeSuggestion,nativeDimension} from './director/engines'
import {planningHints} from './director/architecture'
import {remapControls} from './director/editScope'
import {keyboardHint} from './creative/free/keyboard'
import {MAX_CLOUD_BRIEF} from './director/types'
import {buildCeiling,ceilings,coins as amount,complexQuote,gameCeiling,heldNote,quoteFor} from './coins'
import {CoinQuote} from './CoinQuote'
import {SizeChoice} from './SizeChoice'
import {complexityOf} from './complexity'
import {modelName,requestText,sourceSize} from './modelTiers'
import {UserRequest} from './UserRequest'
import {conversationBrief,needsChoiceReview,studioIntent,needsPlan,asksForReview,seeds,freeAlternative,repairHint} from './studioFlow'
import type {BuildRecord} from './director/jobs'
import {BuildNotice,BuildTurn,useBuildNotices,playDuringBuild,openBuild,buildLabel as cloudLabel} from './director/BuildNotice'
import {pinIn} from './pin'
import {BuildPreviewStatus,useBuildPreview} from './director/BuildPreview'
import './studio-workbench.css'
import {workspaceTools,workspaceCommand,arenaCommand,type WorkspaceTool} from './creative/studioTools'
import {audioEdit} from './creative/audioDesign'
import {tideFoundry} from './creative/free/tideFoundry'
import {lightingEdit} from './graphicsDirector'
import {expeditionDrive} from './creative/free/expeditionDrive'
import { readComposer, saveComposer } from './studioJourney'
import {captureMetrics,captureFrame} from './production'
import {directorChecks,applyVisualFix} from './gameDirector'
import {lastCheck} from './arena/visualCheck'
const PinnedChecks=lazy(()=>import('./creative/ReleaseChecks').then(m=>({default:m.PinnedChecks})))
const GameDirectorPanel=lazy(()=>import('./GameDirectorPanel'))
const DeveloperPanel=lazy(()=>import('./development/DeveloperPanel'))
import {authorChecks} from './creative/authorChecks'
import {ControlsError,planSummary,suggestStudioEngine,resumeOffer,restoredBuild,promptForDraft} from './studioChat'
import {neonRift} from './creative/free/neonRift'
import {skyforge} from './creative/free/skyforge'
import {pearlbound} from './creative/free/pearlbound'
import pearlCover from './featured/pearlbound.webp'
import northlightCover from './creative/free/northlight-cover.webp'
import {lighthouse} from './creative/free/lighthouse'
import {beaconRush} from './creative/duo/beaconRush'
import './production.css'
const NewGame=lazy(()=>import('./NewGameStart').then(m=>({default:m.NewGame})))
const CoinWallet=lazy(()=>import('./CreatorPlans').then(m=>({default:m.CreatorPlans})))
const CloudStudio=lazy(()=>import('./director/CloudStudio'))
const CanvasDirector=lazy(()=>import('./creative/free/CanvasDirector'))
const MapEditor=lazy(()=>import('./creative/MapEditor'))
const AutoBalance=lazy(()=>import('./creative/AutoBalance'))
const FigureStudio=lazy(()=>import('./figures/FigureStudio'))
const AudioStudio=lazy(()=>import('./creative/AudioStudio'))
const Checkup=lazy(()=>import('./creative/Checkup'))
const Improve=lazy(()=>import('./creative/Improve'))
const Production=lazy(()=>import('./TeamReview'))
import {readScene,supportsStudio} from './studio3d/scene'
const VisualStudio=lazy(()=>import('./studio3d/Editor'))
const SceneEditor=lazy(()=>import('./creative/SceneEditor'))
import {arenaIdeas,arenaWorld,arenaPrompt,simulationCount} from './arena/project'
import {rosterNames} from './arena/catalog'
import frostCover from './arena/frostveil/art/cover.webp'
import riftCover from './featured/riftbound.webp'
const Director=lazy(()=>import('./arena/studio/Director'))
import {usePainter} from './arena/paint/usePainter'
const PaintStudio=lazy(()=>import('./arena/paint/PaintStudio'))
const PaintCard=lazy(()=>import('./arena/paint/PaintCard'))
import type {ArenaSpec} from './arena/types'
import {
  ArrowUpRight, Box, Check, ChevronDown, ChevronRight, CircleHelp, FolderOpen, Gamepad2, LoaderCircle, LockKeyhole,
  Map as MapIcon, MousePointer2, MousePointerClick, AudioLines, Gauge, ChartNoAxesColumn, Undo2, Users, WandSparkles, Maximize2, PencilLine, CircleAlert,
  ClipboardList, Layers, Globe, MessageCircle, Paintbrush, Palette, Plus, Scale, Send, SlidersHorizontal, Sparkles, Trees,
  Images,
} from 'lucide-react'
import { api, refused, type Draft, type Project } from './projects'
import { Brand, Modal, SceneArt } from './ui'
import {pinKey} from './creative/pins'
import { StudioPreview } from './StudioPreview'
import { ArtStudio, lookChanges } from './ArtStudio'
import { EnvironmentStudio } from './EnvironmentStudio'
import { environmentChanges, resetEnvironment, spatialChanges, spatialScopes } from './game3d/environmentUi'
import { artSlots, figureFits, isModelSlot, retainedArtwork, type Artwork } from './artwork'
import { galleryGames, worldGame } from './catalog'
import {TemplateStudio} from './ArtDirection'
import {activeKit,carryKit,templateDraft} from './artKits'
import { withStyle, type ArtStyle } from './game2d/appearance'
import { differences } from './StudioAI'
import { campaignSummary, EncounterSummary, RuleChanges } from './game2d/WorldSettings'
import { WorldArt } from './game2d/WorldArt'
import { puzzleSample, spaceSample } from './game2d/samples'
import { appendSuggestion, initialIdea, newThread, passPlaytest, postTurn, researchRecommendation, takePlaytest, type Action, type Balance, type CreativeFormat, type Dimension, type History, type Message } from './studioChat'
import { requestsResearch } from './studioIdeas'
import { StudioReply } from './StudioReply'
import type { Picks } from './NewGameStart'
import type { PlaytestReport } from './creative/playtest'
import { mazeAdventure, moonlitAdventure } from './game3d/adventure'
import { suggestsMaze3D } from './game3d/intent'
import { ProjectPanel } from './creative/ProjectPanel'
import { ProjectImport } from './creative/ProjectTools'
import { creativeWorld } from './creative/project'
import { blackout } from './creative/blackout'
import { orbit, rally } from './creative/free/examples'
import { relay } from './creative/free/relay'
import { tide } from './creative/free/tide'
import { worldDemo } from './creative/free/worldDemo'
import { physicsDemo } from './creative/free/physicsDemo'
import type { CreativeProject } from './creative/types'
import './studio.css'
import './chat-studio.css'
import './studio-journey.css'
import './studio-flow.css'

const linkedIdeas = [
  {name:'Dawn Archive', hint:'2D · Spend light to unlock a lift', text:'Make a 2D puzzle called Dawn Archive. Combine light collection and a locked lift in a glass library. A gathers one light, B spends two lights on a key, C rides the lift to win. Show light and key status. Block B without enough light and C without the key.'},
  {name:'Cloud Circuit', hint:'3D · Charge, freeze and cross', text:'Make a 3D puzzle called Cloud Circuit. Combine rain collection with a temporary bridge. A stores one rain charge. B spends two charges to freeze the bridge for five seconds. Hold Up for one second on the ice to cross and win. Show charge and ice time. No crossing after the ice melts.'},
  {name:'Night Orchard', hint:'2D · Harvest fruit to grow shields', text:'Build a 2D turn-based orchard at midnight. Combine farming with defence. Each turn, A grows one fruit or B spends two fruit to grow a shield. A storm hits every third turn. Lose one heart unless a shield absorbs the hit. Start with two hearts. Survive nine turns to win. Show fruit, shields, hearts and the next storm.'},
]
const ideas = [
  {name:'Star collector', hint:'Dodge rocks and find five stars', text:'Pilot a tiny ship with the arrow keys. Collect five stars and dodge drifting rocks.', spec:spaceSample},
  {name:'Garden puzzle', hint:'Push a crate to unlock the gate', text:'Move a little gardener around a grid. Push the crate onto a switch to open the garden gate.', spec:puzzleSample},
  {name:'Sunset sprint', hint:'Jump over crates before sunset', text:'Run through a sunset city. Tap to jump over crates and collect ten coins before time runs out.'},
]

const modes = {auto:'Auto','2d':'2D Game','3d':'3D Game',creative:'Creative'} as const
const modeDescriptions={
  auto:'Let Studio choose from your idea',
  '2d':'Side views and top-down games',
  '3d':'Platform adventures and mazes',
  creative:'Mix mechanics, plan a game and edit its rules',
}
const demo3d = moonlitAdventure()
const bunker = mazeAdventure()
const bunkerPrompt = 'Build Iron Bunker Maze, a first-person 3D FPS in a metallic bunker with branching corridors, 3 locked doors, 3 matching keycards, 4 guards, ammunition and an exit.'
const patrolPrompt = 'Build Iron Bunker Maze with 3 keycards and 4 guards that patrol the corridors, spot me and chase me through unlocked doors.'
const threeIdeas = [
  {name:'Moonlit rescue', text:'Create an original 3D fantasy platformer called Giovanni’s Moonlit Rescue with 15 stages, 3 worlds, moving ledges, a boss per world, boomerang, double jump, dash, shop and AI guides.'},
  {name:'Bunker FPS prompt', text:bunkerPrompt},
  {name:'Bunker patrols', text:patrolPrompt},
  {name:'Orbital crossing', text:'Build a sci-fi 3D platform adventure in space with metal platforms, a robot and a blaster. Give me 3 levels with patrols and a final boss.'},
  {name:'Sunset temple', text:'Build one easy 3D cartoon level. A red scout follows a straight trail of floating islands towards a temple at sunset. Include double jump and coins.'},
]
const formats = {auto:'Auto','2d':'2D','3d':'3D',fps:'FPS',arena:'MOBA'} as const
const formatHints = {
  arena:'Describe your 3D arena, teams, lanes and heroes. Try a dragon with a fire spell, a rainy forest at dusk or a duel under neon lights.',
  auto:'Describe how your rules work together. Include what the player does, what changes and how to win.',
  '2d':'Describe the look, controls and rules. Choose Build to play your first draft.',
  '3d':'Describe the camera, movement and goal. Choose Build to play your first draft.',
  fps:'Describe the rooms, characters and rules. Choose Build to explore your level.',
}
const starters = {
  '2d':{name:'Orbit',spec:creativeWorld(orbit),project:orbit},
  '3d':{name:'Rally',spec:creativeWorld(rally),project:rally},
  fps:{name:'Blackout',spec:creativeWorld(blackout),project:blackout},
}
const wordPrompt={name:'Bakery word of the day',text:'Make a daily word game set in a small bakery. Guess the hidden five letter word in six tries. Letters turn green in the right place and gold elsewhere. Everyone gets the same word each day. After every third try the baker whispers one letter.'}
const buildPrompt={name:'Tidal defence',text:'Make a tower defense game on a rocky coast at low tide. Crabs, gulls and a giant hermit crab march to the lighthouse. Build harpoons, cannons, foam jets and a bell tower that helps its neighbours. Every fifth wave the tide washes over the lowest fields.'}
const twoPrompts = [
  wordPrompt,
  {name:'Prism garden',text:'Build a 2D turn-based puzzle. Move a cursor over a 5×5 garden with the arrows. Action A toggles the flower under the cursor and its neighbours. Start with three cross patterns switched off. Light all flowers in six moves.'},
  buildPrompt,
  {name:'Neon rally',text:'Make a 2D table tennis game against an AI paddle. Hit the ball with the edge of your paddle to curve a shot. First to 7 wins. Show a neon trail and a rally counter.'},
]
const threePrompts = [
  {name:'Skyline circuit',text:'Make a 3D racing game with a chase camera. Steer a red car around a city circuit, pass glowing checkpoints in order and beat a rival over two laps. Show the speed and lap time.'},
  {name:'Marble run',text:'Build a 3D physics puzzle viewed from above. Tilt a board with the arrows, roll a marble around holes and collect three gems to open the goal. Losing a marble costs one of three lives.'},
  {name:'Cloud harbour',text:'Make an isometric 3D trading game. Pilot an airship between floating islands. Buy wind crystals at one port and sell at another. Track fuel, cargo and gold. Earn 100 gold before running out of fuel.'},
]
const fpsPrompts = [
  {name:'Iron Bunker blackout',text:'Build a first-person game called Iron Bunker Maze. In a metal bunker with guards, find a fuse, then use it at the generator to power up the exit. Make the light by the exit turn green. Show a hint if I arrive before restoring power.'},
  {name:'Ice station rescue',text:'Build a first-person rescue mission in an abandoned ice station. Find two stranded researchers. Have each of them give me a clue. When both are safe, unlock a shortcut to the evacuation dock.'},
  {name:'The crystal vault',text:'Build a first-person puzzle in a stone ruin. Make three glowing orbs activate in order, blue, gold, then red. Give a hint on a mistake and reset the sequence. Open the vault when the sequence is right.'},
]
const creativeIdeas = {auto:[buildPrompt,wordPrompt,fpsPrompts[0]],'2d':twoPrompts,'3d':threePrompts,fps:fpsPrompts,arena:arenaIdeas}
const powerPrompt='Add a backup generator to this bunker. Find a fuse and use it to repair the generator. Switch the exit light to green when it has power. Block victory until I restore power. Keep the existing map and guards.'

/** Only words about the heroes or their 3D models differ, so the match itself needs no check. */
const samePlay=(a:ArenaSpec,b:ArenaSpec)=>{const match=(spec:ArenaSpec)=>JSON.stringify({...spec,cast:undefined,modelSlots:undefined});return match(a)===match(b)}
/** What a creator calls the settings of a lane battle. Texts and 3D models have lines of their own, with the hero. */
const arenaParts:Record<Exclude<keyof ArenaSpec,'cast'|'modelSlots'>,string>={
  lanes:'Lanes',roads:'Lanes',towerPower:'Towers',waveSeconds:'Waves',rules:'Rules',teamSize:'Team size',difficulty:'Bot skill',minutes:'Minutes',
  startingGold:'Starting gold',fog:'Fog of war',heroes:'Heroes',customHeroes:'Heroes',customItems:'Shop',names:'Names',
  theme:'Region',weather:'Weather',timeOfDay:'Lighting',art:'Scenery',studio:'Scenery',terrain:'Terrain',removed:'Terrain',sculpt:'Terrain',
  mapEdits:'Map',visualEdits:'Map',meshEdits:'Map',
}
/** The parts of a lane battle that a preview changes. */
function ArenaChanges({before,after,other}:{before:ArenaSpec;after:ArenaSpec;other:boolean}) {
  const parts=[...new Set((Object.keys(arenaParts) as (keyof typeof arenaParts)[])
    .filter(key=>JSON.stringify(before[key])!==JSON.stringify(after[key])).map(key=>arenaParts[key]))]
  const text=(spec:ArenaSpec,id:string)=>JSON.stringify([spec.cast?.[id]?.title,spec.cast?.[id]?.story]),names=rosterNames(after)
  const told=after.heroes.filter(id=>text(before,id)!==text(after,id))
  return <>
    {told.length>0&&<p><b>Titles and stories</b> <bdi translate="no">{told.map(id=>names[id]).join(', ')}</bdi></p>}
    {parts.length>0?<p><b>Arena</b> {parts.map((part,i)=><Fragment key={part}>{i>0&&', '}<span>{part}</span></Fragment>)}</p>:
      !told.length&&!other&&<p><b>Arena</b> Title updated</p>}
  </>
}
function CreativeProgress({action,search}:{action:Action|'save';search:boolean}) {
  const [seconds,setSeconds]=useState(0)
  useEffect(()=>{
    const start=Date.now()
    const timer=setInterval(()=>setSeconds(Math.floor((Date.now()-start)/1000)),1000)
    return ()=>clearInterval(timer)
  },[])
  const label={discuss:search?'Searching the web…':'Thinking…',plan:'Preparing a plan…',build:'Building and playtesting…',save:'Saving private draft…'}[action]
  return <div className="creative-progress">
    <p className="chat-progress"><LoaderCircle aria-hidden="true" className="chat-spin"/>{label}<small aria-hidden="true">{seconds}s</small></p>
    {action==='build' && <p>Studio simulates player input and checks your prompt. If it finds a problem, it can try a fix and test again. Keep this tab open.</p>}
  </div>
}

type IntroProps={
  game?:Project
  dimension:Dimension
  format:CreativeFormat
  choose:(text:string)=>void
  disabled:boolean
  browse?:()=>void
  pictures?:()=>void
}
const modeHelp = {
  auto:import.meta.env.MODE==='staging'?'Describe the player, goal and challenge. Play the first draft while Studio tests and repairs it.':'Describe the player, goal and challenge. Studio picks the format for you.',
  '2d':'Design a side view or top-down game. Describe what moves and how to win.',
  '3d':'Make a platform adventure or a first-person maze. Describe the world and its goal.',
}
const editIdeas=[
  {name:'Tune difficulty',text:'How could I make the first 30 seconds friendlier without making the rest too easy?'},
  {name:'Clarify the goal',text:'Help players understand their goal in the first few seconds. Show a short, clear hint.'},
  {name:'Refresh the look',text:'Suggest three visual directions for this game. Keep the controls and rules unchanged.'},
]
function Intro({game,choose,dimension,format,disabled,browse,pictures}:IntroProps) {
  const maze=game && 'scene3d' in game.config ? game.config.scene3d?.maze : undefined
  const creative=dimension==='creative'
  const [mix,pickMix]=useState(false)
  const quick=!game && dimension==='auto'
  const [seed,nextSeed]=useState(()=>Math.floor(Math.random()*seeds.length))
  const presets=quick && mix ? linkedIdeas : game?editIdeas:creative?creativeIdeas[format]:dimension==='3d'?threeIdeas:ideas
  return <div className="chat-intro">
    <h2>{game?'What would you like to change?':creative&&format==='arena'?'Design a battle arena':
      creative&&format==='fps'?'Build a first-person world':'What do you want to make?'}</h2>
    <p>{game?'Ask for ideas or describe an edit. You can try changes before you save them.':
      creative?formatHints[format]:modeHelp[dimension]}</p>
    {pictures&&<button type="button" className="outline intro-pictures" disabled={disabled} onClick={pictures}><Images aria-hidden="true"/>Choose with pictures</button>}
    <div className="idea-heading">
      {quick ? <div className="idea-kind" role="group" aria-label="Prompt ideas">
        <button aria-pressed={!mix} onClick={()=>pickMix(false)}>Quick ideas</button>
        <button aria-pressed={mix} onClick={()=>pickMix(true)}>Linked rules</button>
      </div> : <span>{game?'Try an edit':'Try a prompt'}</span>}
      {browse && <button onClick={browse} aria-label="Browse examples" disabled={disabled}>Examples<ChevronRight aria-hidden="true"/></button>}
    </div>
    <div className="idea-list" role="group" aria-label="Example prompts">
      {maze && <button disabled={disabled} onClick={()=>choose(maze.behavior
        ?'Switch the guards back to stationary sentries. Keep the map and guard count.'
        :'Add guards that patrol the corridors, detect me and chase me through the maze. Keep the map.')}>
        <Sparkles aria-hidden="true"/>{maze.behavior?'Switch to stationary guards':'Add patrols and pursuit'}<ArrowUpRight aria-hidden="true"/>
      </button>}
      {presets.map(({name,text},i)=>
        <button key={name} title={text} aria-label={name} disabled={disabled} onClick={()=>choose(text)}>
          {dimension!=='3d'&&!game&&!creative&&!(quick&&mix)?<span className="idea-thumb">{ideas[i].spec?<WorldArt spec={ideas[i].spec}/>:<SceneArt/>}</span>:
            <Sparkles aria-hidden="true"/>}
          <span><bdi>{tr(name)}</bdi>{quick && <small>{(mix?linkedIdeas:ideas)[i].hint}</small>}</span>
          <ArrowUpRight aria-hidden="true"/>
        </button>)}
    </div>
    {quick&&<div className="flow-inspire"><button type="button" disabled={disabled} onClick={()=>{
        choose(seeds[seed]);nextSeed((seed+1)%seeds.length)
      }}><Sparkles aria-hidden="true"/>Surprise me</button>
      <button disabled={disabled} type="button" onClick={()=>choose('Suggest three original game ideas with very different controls, goals and art styles.')}><MessageCircle aria-hidden="true"/>Give me ideas</button></div>}
    {game?.prompt && <details><summary>Original idea</summary><p dir="auto">{game.prompt}</p></details>}
  </div>
}

type GalleryProps=Pick<IntroProps,'dimension'|'format'|'disabled'>&{
  sample:(config:WorldSpec,prompt:string)=>void
  startKit:(slug:string)=>void
  createProject:(project:CreativeProject)=>void
  arenaSample:()=>void
}
const moreStarters=([
  [expeditionDrive,'3D · Drive & defend'],[neonRift,'3D · Canyon racing'],[skyforge,'2D · Craft & defend'],[beaconRush,'3D · Custom Duo'],
  [tideFoundry,'2D · Colony strategy'],[relay,'2D · Co-op'],[tide,'2D · Physics'],[worldDemo,'3D · Open world'],[physicsDemo,'3D · Physics'],
] as const).map(([project,label])=>({project,label,spec:creativeWorld(project)}))
function StarterGallery({dimension,format,disabled,sample,startKit,createProject,arenaSample}:GalleryProps) {
  const creative=dimension==='creative'
  return <section className="studio-examples" tabIndex={-1} aria-label="Free examples">
    <div className="creative-examples">
      <h3>Start from a game</h3>
      {creative && format!=='arena' && <ProjectImport disabled={disabled} save={createProject}/>}
    </div>
    <p>Choose a game to save a private, editable copy. No AI needed.</p>
    <div className="creative-starters">
      {dimension!=='2d'&&(!creative||format==='3d'||format==='auto')&&
        <button aria-label="Try Northlight Keeper" onClick={()=>createProject(lighthouse)} disabled={disabled}>
          <img className="kit-starter" src={northlightCover} alt="" loading="lazy"/>
          <span>Northlight Keeper<small>3D · Sky rescue</small></span>
        </button>}
      {dimension!=='3d'&&(!creative||format==='2d'||format==='auto')&&
        <button aria-label="Try Pearlbound" onClick={()=>createProject(pearlbound)} disabled={disabled}>
          <img className="kit-starter" src={pearlCover} alt="" loading="lazy"/>
          <span>Pearlbound<small>2D · Reef dive</small></span>
        </button>}
      {!creative&&dimension!=='2d'&&<button aria-label="Try Duskline Outpost" disabled={disabled} onClick={()=>createProject(expeditionDrive)}>
        <WorldArt spec={moreStarters[0].spec}/><span>Duskline Outpost<small>3D · Drive & defend</small></span></button>}
      {!creative&&dimension!=='3d'&&<button aria-label="Try Tide Foundry" disabled={disabled} onClick={()=>createProject(tideFoundry)}>
        <WorldArt spec={moreStarters[4].spec}/><span>Tide Foundry<small>2D · Colony strategy</small></span></button>}
      {creative?<>{(format==='auto'||format==='arena') && <button aria-label="Try Riftbound" onClick={arenaSample} disabled={disabled}>
        <img className="kit-starter" src={riftCover} alt="" loading="lazy"/><span>Riftbound<small>MOBA</small></span>
      </button>}
        {format==='arena'&&<button aria-label="Try Frostveil" disabled={disabled}
          onClick={async()=>{const {frostSpec}=await import('./arena/frostveil/spec');sample(arenaWorld(frostSpec,'Frostveil'),'')}}>
          <img className="kit-starter" src={frostCover} alt="" loading="lazy"/><span>Frostveil<small>3D · 5v5 MOBA</small></span>
        </button>}
        {format!=='arena'&&(format==='auto'?Object.values(starters):[starters[format]]).map(({name,project,spec})=>
          <button key={name} aria-label={'Try '+name} onClick={()=>createProject(project)} disabled={disabled}>
            <WorldArt spec={spec}/><span>{name}<small>{formats[project.format??'fps']}</small></span>
          </button>)}
        {moreStarters.filter(({project})=>format==='auto'||format===project.format).map(({project,label,spec})=>
          <button key={project.title} aria-label={'Try '+project.title} onClick={()=>createProject(project)} disabled={disabled}>
            <WorldArt spec={spec}/><span>{project.title}<small>{label}</small></span>
          </button>)}
      </>:<>
        {dimension!=='2d' && <><button aria-label="Try Iron Bunker Maze" onClick={()=>sample(bunker,bunkerPrompt)} disabled={disabled}>
          <WorldArt spec={bunker}/><span>Iron Bunker Maze<small>3D · Shooter</small></span>
        </button>
        <button aria-label="Try Giovanni 3D" onClick={()=>sample(demo3d,threeIdeas[0].text)} disabled={disabled}>
          <WorldArt spec={demo3d}/><span>Giovanni 3D<small>3D · Platformer</small></span>
        </button></>}
        {dimension!=='3d' && galleryGames.filter(g=>!(worldGame(g.config)&&g.config.creative)).map(({slug,title})=><button key={slug} aria-label={'Try '+title}
          onClick={()=>startKit(slug)} disabled={disabled}>
          <img alt="" className="kit-starter" loading="lazy" src={'/brand/'+slug+'-hd.webp'}/>
          <span>{title}<small>HD · {slug==='pulse-patrol'?'Arcade':slug==='petal-post'?'Puzzle':'Runner'}</small></span>
        </button>)}
      </>}
    </div>
  </section>
}

function BlankPreview({building,failed,dimension,idea,format,phone,planned,goToChat,writing,review,asking,direct,job,openJob}:{
  review:boolean;asking:boolean;direct:boolean;job?:BuildRecord;openJob:()=>void
  building:boolean;failed:boolean;dimension:Dimension;idea:string;format:CreativeFormat;phone:boolean;planned:boolean;writing:boolean;goToChat:()=>void
}) {
  const cover=format==='auto' ? suggestsMaze3D(idea) ? 'fps' : /\b3[ -]?d\b/i.test(idea) ? '3d' : '2d' : format
  const action=dimension==='creative'?'Build':'Generate game'
  const status=(!writing||job?.status==='running')&&!failed&&!building?job:undefined
  const playable=status&&playDuringBuild(status)
  const waiting=building||status?.status==='running'&&!playable
  return <section className="studio-screen studio-welcome">
    <div className="screen-tools"><h2><Gamepad2 aria-hidden="true"/>Preview</h2>
      <span>{modes[dimension]}{dimension==='creative' && ' · '+formats[format]}</span>
    </div>
    <div className="empty-screen" data-format={dimension==='creative'?cover:undefined} aria-busy={waiting}>
      <div>{waiting?<LoaderCircle className="chat-spin" aria-hidden="true"/>:<span><LockKeyhole aria-hidden="true"/>Private draft</span>}
        <h3>{status?cloudLabel(status):direct&&!failed?'Ready to build?':building?'Building your game…':failed?'Let’s try again':review?'Ready to review?':asking?'Let’s explore your idea':planned?'Ready to build?':writing?'Ready for a playtest?':'Your first playtest'}</h3>
        <p>{playable?.tested?`Play tested v${playable.version} ${status?.status==='running'?'while work continues in the background.':'or view the paused build.'}`:
          playable?`Your private draft v${playable.version} is ready to play. Checks are still pending.`:
          status?status.status==='running'?'Your first playable draft will appear here. Tests and repairs continue in the background.':
            status.verifiedVersion?'Your tested version is available in build details.':'Open build details to see what happened and choose your next step.':
          direct&&!failed?'Choose Build game to start. AI Developer builds, tests and repairs your game in the background.':
          building?'Studio is preparing your first playable draft. Keep this tab open.':
          failed?'Check the message in Chat before trying again. Your idea is still there.':
          review?'Review the full brief and estimated usage before starting a background build.':
          asking?'Send your question for ideas. You decide when to turn the discussion into a game.':
          planned?'Choose '+action+' to turn the conversation into a playable game.':
          writing?'Choose '+action+' to make a private draft. You can play it here and request changes.':
          'Describe your game in Chat or start with a game below. You choose when to publish.'}</p>
        {playable&&<a className="primary" href={playable.href} onClick={openBuild}>Play draft</a>}
        {status&&<button className="recover-message" onClick={openJob}>View build<ArrowUpRight aria-hidden="true"/></button>}
        {failed&&!phone&&<button className="recover-message" onClick={goToChat}>Return to Chat<ArrowUpRight aria-hidden="true"/></button>}
      </div>
    </div>
    {phone&&!building&&<button className="outline back-to-composer" onClick={goToChat}><MessageCircle aria-hidden="true"/>Back to Chat</button>}
  </section>
}

export function NewStudio({owner}:{owner:string}) {
  const [game,setGame]=useState<Project>()
  const [saving,setSaving]=useState(false)
  // Promote the inline result in place. Replacing the ChatStudio component
  // would interrupt the player and drop anything the creator is typing.
  const follow=useCallback((next:Project)=>{
    setGame(previous=>previous&&(previous.id!==next.id||previous.version>next.version)?previous:next)
  },[])
  useEffect(()=>{
    if(game)window.history.replaceState(null,'','/studio/'+game.id)
  },[game?.id])
  const save:Props['save']=async({title,description,config,prompt,art,artwork,kit},chatCursor,localChange)=>{
    if(!game||saving)return false
    setSaving(true)
    try{
      const draft=carryKit({title,description,config,prompt,art,artwork,kit})
      const result=await api<{game:Project}>('/api/games/'+game.id,{version:game.version,draft,chatCursor,localChange})
      follow(result.game)
      return result.game
    }finally{setSaving(false)}
  }
  const template=new URLSearchParams(location.search).get('template')
  if(template)return <TemplateStudio slug={template}/>
  return <div className="page studio chat-workspace fresh">
    <header className="studio-nav">
      <Brand/><a href="/my-games"><FolderOpen aria-hidden="true"/>My Games</a><h1>{game?game.title+' · v'+game.version:'New game'}</h1>
      {game&&<a href={'/studio/'+game.id+'#preview'} onClick={openBuild}>Open editor</a>}
      <a className="outline" href="/studio"><Plus aria-hidden="true"/>New chat</a>
    </header>
    <ChatStudio owner={owner} game={game} busy={saving} followBuild={follow} save={save}/>
  </div>
}

type Props = {
  owner?:string; game?:Project; hidden?:boolean; suspended?:boolean; busy?:boolean
  followBuild?:(next:Project)=>void
  settings?:()=>void; lock?:(blocked:boolean)=>void; save?:(draft:Draft,chatCursor?:number,localChange?:{prompt:string;after:number})=>Promise<Project|false>
}

type Tab = 'chat'|'preview'
const tabs = ['chat','preview'] as const
const phoneQuery = '(max-width: 760px)'
const errorText = (error:unknown)=>error instanceof Error ? error.message : 'Could not connect. Please try again.'

import {optimizationKey,readOptimization} from './optimization'
export function ChatStudio({owner, game, hidden, suspended, busy, settings, lock, save, followBuild}:Props) {
  const [origin] = useState(()=>game?.id ?? newThread())
  const thread=game?.id??origin
  const [serverJob,setServerJob]=useState<string>()
  const [mode,setMode] = useState<Dimension>(()=>{
    try {
      const saved=new URLSearchParams(location.search).get('mode')??sessionStorage.getItem('jotcade.mode.'+thread)
      if(saved==='2d'||saved==='3d'||saved==='creative')return saved
    } catch { /* optional tab preference */ }
    return 'auto'
  })
  const [format,setFormat] = useState<CreativeFormat>(()=>{
    try {
      const saved=new URLSearchParams(location.search).get('format')??sessionStorage.getItem('jotcade.format.'+thread)
      if(saved==='2d'||saved==='3d'||saved==='fps'||saved==='arena')return saved
    } catch { /* optional tab preference */ }
    return 'auto'
  })
  const current=game && worldGame(game.config) ? game.config : undefined
  const maze=!!current?.scene3d?.maze
  const landscapes=current?.scene3d && !maze && !current.creative ? current.stages : undefined
  const spatial=useMemo(()=>spatialScopes(current),[current])
  const hasEnvironment=!!(landscapes?.length || spatial.length)
  const supportsModels=useMemo(()=>current && artSlots(current).some(isModelSlot),[current])
  const dimension = current?.creative || current?.arena ? 'creative' : game && !maze ? 'auto' : mode
  const creative=dimension==='creative'
  const promptLimit=creative ? 2400 : 500
  const savedEngine=game&&dedicatedEngine(game.config)
  const cloudEligible=import.meta.env.MODE==='staging'&&(!game||!!current?.creative?.format&&!current.creative.studio||!!savedEngine&&!(maze&&creative))
  const maximum=cloudEligible?MAX_CLOUD_BRIEF:game?promptLimit:2400
  const [tab,setTab] = useState<Tab>(()=>location.hash==='#preview'||!game&&new URLSearchParams(location.hash.slice(1)).get('preview')==='1'?'preview':'chat')
  const [phone,setPhone] = useState(()=>matchMedia(phoneQuery).matches)
  const [messages,setMessages] = useState<Message[]>([])
  const [cursor,setCursor] = useState(0)
  const [balance,setBalance] = useState<Balance>()
  // A reply carries the new balance, but not which AI service is connected.
  const receive=(next:Balance)=>setBalance(last=>({...next,claude:last?.claude,painter:last?.painter}))
  // Paints the heroes of a lane battle while the creator works on something else.
  const {painter,painting}=usePainter(game,!!current?.arena&&!!balance?.painter)
  const paid=painting?.orders
  useEffect(()=>{
    if(!paid)return
    let live=true
    void api<Balance>('/api/preview').then(next=>{if(live&&next.enabled)receive(next)}).catch(()=>{/* The next answer brings the balance. */})
    return ()=>{live=false}
  },[paid])
  // What paintings in progress hold comes back by itself, also when the page that ordered them was closed.
  const held=!!balance?.held
  useEffect(()=>{
    if(!held||hidden)return
    let live=true
    const timer=setInterval(()=>{
      if(!document.hidden)void api<Balance>('/api/preview').then(next=>{if(live&&next.enabled)receive(next)}).catch(()=>{/* The next look brings it. */})
    },20_000)
    return ()=>{live=false;clearInterval(timer)}
  },[held,hidden])
  const [used,setUsed]=useState<{coins?:number;model?:string}>()
  const [walletOpen,setWalletOpen]=useState(false)
  const [prompt,setPrompt] = useState(()=>game ? readOptimization(game.id) : initialIdea())
  useEffect(()=>{if(game)try{sessionStorage.removeItem(optimizationKey(game.id))}catch{}},[game?.id])
  const [searchOverride,setSearchOverride] = useState<boolean>()
  // A new game starts with pictures, unless an idea or an earlier chat came along.
  const [fresh]=useState(()=>!location.hash)
  const [pictures,setPictures]=useState(()=>!game&&!prompt&&location.pathname==='/studio/new'&&!location.search)
  const [picks,setPicks]=useState<Picks>({}),[step,setStep]=useState(0)
  const pictureRequest=useRef(''),written=useRef({from:'',text:''}),typed=useRef(prompt)
  typed.current=prompt
  // Text edited by hand returns as it was left, until a choice changes.
  const keepText=()=>{written.current={from:pictureRequest.current,text:typed.current}}
  const showText=()=>setPrompt(written.current.from===pictureRequest.current&&written.current.text||pictureRequest.current)
  // Each screen is a page of its own, so the back button of a phone works too.
  function turnPage(next:number|'write'){
    if(typeof next==='number'&&next<step&&window.history.state?.newGame===step){window.history.back();return}
    window.history.pushState({newGame:next},'',(next==='write'?'/studio':'/studio/new')+location.hash)
    setPictures(next!=='write')
    if(next==='write')showText()
    else if(!pictures)keepText()
    if(next==='write')requestAnimationFrame(()=>input.current?.focus({preventScroll:true}))
    else setStep(next)
  }
  useEffect(()=>{
    if(game)return
    const turned=(event:PopStateEvent)=>{
      const at:unknown=event.state?.newGame
      if(at==='write'||location.pathname!=='/studio/new'){if(pictures)showText();setPictures(false);return}
      if(!pictures)keepText()
      setStep(typeof at==='number'?at:0)
      setPictures(true)
      setPrompt(pictureRequest.current)
    }
    window.addEventListener('popstate',turned)
    return ()=>window.removeEventListener('popstate',turned)
  },[game,pictures])
  const [loading,setLoading] = useState(true)
  const [refresh,setRefresh] = useState(0)
  const [resume,setResume]=useState<ReturnType<typeof resumeOffer>>()
  const [catchUp,setCatchUp]=useState(false)
  const [restoring,setRestoring]=useState(false)
  // Keep the originating position with the proposal. A later history fetch
  // must not make this tab's older preview look like the newest build.
  const [buildOrigin,setBuildOrigin]=useState<{position:number;recoverable:boolean}>()
  const [restored,setRestored]=useState(false)
  const [unavailable,setUnavailable] = useState('')
  const [help,setHelp]=useState<'guide'|'prompt'|'editor'|'type'|'tools'>()
  const [brief,setBrief]=useState<string[]>()
  const [recovered,setRecovered]=useState(false)
  const composerReady=useRef(false)
  const [replaced,setReplaced]=useState<string>()
  const [error,setError] = useState<string|ControlsError>('')
  const [notice,setNotice] = useState('')
  const [working,setWorking] = useState<Action|'save'>()
  const [sending,setSending] = useState('')
  const [candidate,setCandidate] = useState<Draft>()
  const [figureNames,setFigureNames] = useState<Record<string,string>>({})
  const [previewReport,setPreviewReport]=useState<PlaytestReport>()
  const [savedReport,setSavedReport]=useState<{id:string;version:number;report:PlaytestReport}>()
  const [localPreview,setLocalPreview]=useState(false)
  const [artOpen,setArtOpen]=useState(false)
  const [cloudOpen,setCloudOpen]=useState<'guided'|'advanced'|'status'>()
  const [quickBuild,setQuickBuild]=useState(false)
  const [startingCloud,setStartingCloud]=useState(false)
  // Back to automatic after each build, so a higher price is always a fresh choice.
  const [complex,setComplex]=useState(false)
  const [previewOccupied,setPreviewOccupied]=useState(false)
  const [acceptedPreview,setAcceptedPreview]=useState<{jobId:string;version:number}>()
  const [filesOpen,setFilesOpen]=useState(false)
  const {cloudJob:tracked,cloudActive,setCloudActive,setCloudJob,track,leaveCloud}=useBuildNotices(owner,thread,game?.id,cloudEligible,serverJob)
  const cloudJob=useMemo(()=>tracked&&game&&tracked.projectId===game.id&&game.version>(tracked.currentVersion??tracked.version)
    ?{...tracked,currentVersion:game.version}:tracked,[tracked,game])
  function trackCloud(next:BuildRecord|undefined,submitted=false){
    track(next,submitted)
    if(submitted){
      setQuickBuild(false)
      setPrompt('');setError('');setBrief(undefined);setReplaced(undefined);setRecovered(false)
      setSearchOverride(undefined)
      if(next?.mode==='autonomous'){
        setCloudOpen(undefined)
        // On a phone, stay in chat for an edit until there is a new version.
        if(!game&&!document.hidden)setTab('preview')
        if(previewPane.current)previewPane.current.scrollTop=0
      }
    }
  }
  const [directorOpen,setDirectorOpen]=useState(false)
  const [developer,setDeveloper]=useState(false)
  const [visualOpen,setVisualOpen]=useState(false)
  const [scenePreview,setScenePreview]=useState(false)
  const [sceneOpen,setSceneOpen]=useState(false)
  const [reviewFrame,showTeam]=useState<{metrics:string;image:string}>()
  const [directorFrame,showDirector]=useState<string>()
  const [candidateIntent,setCandidateIntent]=useState('')
  const [simulations,runSimulations]=useState(0)
  const [directorTab,setDirectorTab]=useState<'Balance'>()
  const [environmentOpen,setEnvironmentOpen]=useState(false)
  const [selectedStage,setSelectedStage]=useState(0)
  const input = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const previewPane = useRef<HTMLElement>(null)
  const pending = useRef(false)
  const leaving = useRef(false)
  const [desk,setDesk]=useState<WorkspaceTool>(),[figure,setFigure]=useState<string>()
  // Without its painter this window is gone, and nothing else could close it.
  useEffect(()=>{if(desk==='heroes'&&!painter)setDesk(undefined)},[desk,painter])
  const [order,placeOrder]=useState<string>()
  const taken = startingCloud || !!cloudOpen || restoring || visualOpen || developer || !!working || !!candidate || artOpen || environmentOpen || directorOpen || sceneOpen || reviewFrame!==undefined || directorFrame!==undefined
  const blocked = taken || !!desk
  const regression=useMemo(()=>game&&candidate&&directorChecks(game.config,candidate.config,candidateIntent,previewReport),
    [game,candidate,candidateIntent,previewReport])
  const last = messages.at(-1)
  const text = prompt.trim()
  const idea=text||messages.findLast(m=>m.role==='user' && m.text!=='Make an implementation plan for the idea we just discussed.')?.text||''
  const combinedBrief=useMemo(()=>conversationBrief(messages,text,game?.version,MAX_CLOUD_BRIEF),[messages,text,game?.version])
  const authorPlan=!game?authorChecks(idea):undefined
  const recommended=!game&&(suggestStudioEngine(idea,dimension,format)||
    (combinedBrief.previous>0&&suggestStudioEngine(combinedBrief.text,dimension,format)))
  const retry=error instanceof ControlsError && error.after===cursor && error.version===game?.version?error:undefined
  const fallback=retry&&!game&&freeAlternative(idea+' '+(text?'':last?.text??''),retry.format)
  const retryStarter=fallback==='race'?neonRift:fallback==='rescue'?expeditionDrive:fallback==='dive'?pearlbound:fallback==='forge'?skyforge:undefined
  const search = searchOverride ?? requestsResearch(text)
  const searchAction=creative?'Search & build':'Search & generate'
  const planned = !cloudJob && (last?.action==='discuss'||(creative && last?.action==='plan')) && !text &&
    (!creative || last.version===game?.version)
  // Undefined for invited testers and on sites that do not use coins.
  const wallet=balance?.unlimited?undefined:balance?.coins
  // Without a chosen type the idea decides which engine gets the request, and with it the price.
  const lanes=!game&&!recommended&&format==='auto'&&(dimension==='auto'||creative)&&
    (arenaPrompt(text)||planned&&messages.some(m=>m.role==='user'&&arenaPrompt(m.text)))
  const asArena=!!current?.arena||(recommended?recommended.format==='arena':lanes||!game&&creative&&format==='arena')
  // A web search can bring back an idea for any of them.
  const asCreative=creative||!game&&(!!recommended||lanes||search)
  const talkPrice=asCreative?ceilings.creativeDiscuss:ceilings.discuss
  const chatPrice=search?ceilings.research:talkPrice
  // A web search that costs too much stops only the message. The other tools have prices of their own.
  const unavailableAI = busy || loading || !!unavailable || !balance?.enabled ||
    (!balance.unlimited && (!balance.remaining || cursor>=200 || wallet!==undefined&&wallet<talkPrice))
  const canOpenEnvironment=hasEnvironment && !busy && !loading && !unavailable && !working && !candidate && !artOpen
  const canGenerateEnvironment=!unavailableAI && !!(balance?.unlimited || (wallet===undefined?balance?.personalRemaining:wallet>=ceilings.environment))
  const quickLimit=recommended?2400:promptLimit
  const cloudType=current?.creative?.format??(dimension==='2d'||dimension==='3d'?dimension:creative&&format!=='auto'?format:
    recommended?recommended.format:'auto')
  const briefChecks=authorChecks(combinedBrief.text)
  const suggestedNative=!briefChecks?.format&&(!creative||format==='auto')?nativeSuggestion(combinedBrief.text):undefined
  const native=game?savedEngine:cloudType==='arena'||cloudType==='fps'?cloudType:
    suggestedNative&&(cloudType==='auto'||cloudType===nativeDimension(suggestedNative))?suggestedNative:undefined
  const overQuick=prompt.length>quickLimit
  const intent=studioIntent(text,!!planned)
  const reviewable=cloudEligible&&!(current?.arena&&simulationCount(text))&&!retry&&!search&&!authorPlan?.error&&!!combinedBrief.text
  const unresolvedChoice=cloudEligible&&needsChoiceReview(messages,text,game?.version)
  // Use the whole conversation even for short replies in Creative. Explicit
  // questions, local commands, web research and Quick keep their own routes.
  const offerDeveloper=reviewable&&(overQuick||needsPlan(text)||intent!=='chat'&&(!!text||planned))
  const preferDeveloper=offerDeveloper&&(overQuick||!quickBuild)
  const localLight=useMemo(()=>current?.creative?.format&&text&&!search&&!retry&&!overQuick&&!needsPlan(text)?
    lightingEdit(current.creative,text):undefined,[current,text,search,retry,overQuick])
  const attaching=!!cloudJob&&(cloudJob.status==='running'||(!game&&!!cloudJob.projectId)||
    !!game&&cloudJob.projectId===game.id&&game.version<(cloudJob.currentVersion??cloudJob.version))
  const locked = unavailableAI || blocked || overQuick || attaching
  const canSend = !locked && !!text && (wallet===undefined||wallet>=chatPrice)
  const canPlan = creative && !search && !locked && (!!text || (planned && last.action==='discuss'))
  const localKeys=useMemo(()=>current?.creative?.format&&text&&!search&&!retry&&!overQuick&&!needsPlan(text)?
    remapControls(text,current.creative):undefined,[current,text,search,retry,overQuick])
  // Numbers of a game from the action base. Its rules load only for such a game.
  const [quick,setQuick]=useState<typeof import('./bases/action/quick')>(),[desks,setDesks]=useState<typeof import('./bases/desk')>()
  const tuned=!!current?.creative?.scripts[0]?.source.startsWith('// @jotcade-base ')
  useEffect(()=>{
    let live=true
    if(tuned)void import('./bases/action/quick').then(rules=>{if(live)setQuick(rules)}).catch(()=>{/* The request goes to the AI instead. */})
    if(tuned)void import('./bases/desk').then(rules=>{if(live)setDesks(rules)}).catch(()=>{/* No map editor this time. */})
    return ()=>{live=false}
  },[tuned])
  const localNumbers=useMemo(()=>tuned&&quick&&current?.creative&&text&&!search&&!retry&&!overQuick&&!needsPlan(text)?
    quick.actionWords(current.creative,text):undefined,[tuned,quick,current,text,search,retry,overQuick])
  const instant=useMemo(()=>localKeys??localLight??localNumbers?.project??(current?.creative?.format&&text&&!search&&!retry&&!overQuick&&!needsPlan(text)?
    audioEdit(current.creative,text):undefined),[localKeys,localLight,localNumbers,current,text,search,retry,overQuick])
  const maps=useMemo(()=>tuned&&!!desks?.mapTable(current?.creative),[tuned,desks,current])
  const scaled=useMemo(()=>tuned&&!!desks&&!!current?.creative&&desks.canBalance(current.creative),[tuned,desks,current])
  const shortcut=search||retry||overQuick?undefined:current?.creative?.format?workspaceCommand(text,!!game?.live,maps,scaled,current.creative.format==='3d'):
    current?.arena?arenaCommand(text,!!painter):undefined
  const guided=preferDeveloper&&!instant&&!shortcut
  // Size, model and price of the build that the main button starts.
  const wanted=useMemo(()=>complexityOf(guided?combinedBrief.text:requestText(text||(game?'Apply the changes we just discussed.':'Build the game we just planned.'),messages),
    sourceSize(game?.config)),[guided,combinedBrief.text,text,game,messages])
  const searchPrice=search?ceilings.research:0
  const priced=balance&&(guided||asCreative)&&!instant&&!shortcut?{auto:quoteFor(wanted,balance,guided,searchPrice),large:complexQuote(balance,guided)}:undefined
  // A quick build of a lane battle has one size.
  const sizable=!search&&(guided||!asArena),larger=complex&&sizable
  const quote=larger?priced?.large:priced?.auto
  const flatPrice=quote||instant||shortcut?0:searchPrice+(game?current?ceilings.worldEdit:ceilings.runnerChat:ceilings.world)
  const affordsBuild=wallet===undefined?!!balance?.personalRemaining:quote?!!quote.tier:wallet>=flatPrice
  const buildPrice=quote?quote.tier?quote.most:0:flatPrice
  const directBuild=guided&&intent!=='chat'&&!error&&(!!balance?.unlimited||wallet!==undefined&&affordsBuild)&&!recovered&&!combinedBrief.omitted&&
    !unresolvedChoice&&!briefChecks?.format&&!briefChecks?.error&&!asksForReview(combinedBrief.text)&&
    !planningHints(combinedBrief.text).length&&cloudJob?.status!=='running'&&!!owner
  const canReview=guided&&!attaching&&!unresolvedChoice&&!blocked&&!loading&&!busy&&!unavailable&&!unavailableAI
  const askFirst=!guided&&!retry&&intent==='chat'&&!!text&&!instant&&!shortcut
  const canBuild = instant||shortcut ? !blocked&&!busy&&!loading&&!suspended&&!attaching : !unresolvedChoice&&!locked && (!!text || (planned && !search)) &&
    (balance?.unlimited || (affordsBuild && (!search || (balance.remaining>=2 && cursor<=196))))
  const occupied=!!(previewOccupied||filesOpen||blocked||busy||suspended||hidden||help)
  const keepTyping=!!(game&&prompt&&!(acceptedPreview&&acceptedPreview.jobId===cloudJob?.id&&acceptedPreview.version===cloudJob.version))
  // Heroes are painted for the saved game, so a new version of its own build opens behind that window. What was typed in the chat stays there.
  const holdPreview=!!(previewOccupied||filesOpen||taken||busy||suspended||hidden||help)||(desk?desk!=='heroes':keepTyping)
  const {saved,target}=useBuildPreview(cloudJob,game,holdPreview,followBuild)
  const pendingPreview=!!(cloudJob&&game&&target&&target.id===game.id&&target.version>game.version)
  const loadPreview=cloudJob&&pendingPreview&&!occupied&&keepTyping&&followBuild?()=>{
    setAcceptedPreview({jobId:cloudJob.id,version:cloudJob.version})
    if(phone)switchTab('preview')
  }:undefined
  const showing = candidate ?? saved
  const livePreview=!candidate&&saved&&(!game||target?.id===saved.id&&target.version>=saved.version)?saved:undefined
  const chatBuild=cloudJob?.mode==='autonomous'&&cloudJob.status!=='cancelled'&&
    (cloudJob.currentVersion===undefined||cloudJob.currentVersion===cloudJob.version)?cloudJob:undefined
  const savedTurn=chatBuild&&serverJob===chatBuild.id?
    messages.findLastIndex(m=>m.role==='user'&&m.action==='build'&&m.text===chatBuild.prompt):-1
  const project = showing && worldGame(showing.config) ? showing.config.creative : undefined
  const arena=showing && worldGame(showing.config) ? showing.config.arena : undefined
  const playtest=(project||arena) && working!=='build' && (candidate || !error)
    ? candidate ? previewReport : game && savedReport?.id===game.id && savedReport.version===game.version ? savedReport.report : undefined
    : undefined
  const audioChanged = game && candidate && worldGame(game.config) && worldGame(candidate.config)
    && game.config.audio!==candidate.config.audio
  const stagesChanged = game && candidate && worldGame(game.config) && worldGame(candidate.config)
    && JSON.stringify(game.config.stages)!==JSON.stringify(candidate.config.stages)
  const mobilePreview = phone && tab==='preview'

  function compareStyle(style:ArtStyle) {
    if (busy || working || !game || !showing || !worldGame(game.config) || !worldGame(showing.config)
        || style===(showing.config.style??'pixel')) return
    setError('')
    setNotice('')
    if (!scenePreview && localPreview && !audioChanged && !stagesChanged && style===(game.config.style??'pixel')) {
      setCandidate(undefined)
      setBuildOrigin(undefined)
      setLocalPreview(false)
      return
    }
    if (!candidate) setLocalPreview(true)
    setCandidate({...showing,config:withStyle(showing.config,style)})
  }

  useEffect(()=>{
    if (!game) window.history.replaceState(null,'',location.pathname+'#thread='+thread+(tab==='preview'?'&preview=1':''))
    else if (location.hash==='#preview') {
      const report=takePlaytest(game)
      if(report)setSavedReport({id:game.id,version:game.version,report})
      window.history.replaceState(null,'',location.pathname)
    }
    const query = matchMedia(phoneQuery)
    function resize(){
      const pane=previewPane.current
      if(query.matches&&pane&&(pane.contains(document.activeElement)||pane.querySelector('dialog[open],.free-player')))
        setTab('preview')
      setPhone(query.matches)
    }
    query.addEventListener('change',resize)
    return ()=>query.removeEventListener('change',resize)
  },[thread,game,tab])

  useEffect(()=>{
    if(!game||maze)try {sessionStorage.setItem('jotcade.mode.'+thread,dimension)} catch { /* optional */ }
  },[game,maze,dimension,thread])
  useEffect(()=>{
    if(!game && creative)try {sessionStorage.setItem('jotcade.format.'+thread,format)} catch { /* optional */ }
  },[game,creative,format,thread])

  useEffect(()=>{
    if (hidden) return
    let active=true
    setLoading(true)
    setUnavailable('')
    Promise.all([api<History>('/api/studio-chat/'+thread),api<Balance>('/api/preview')])
      .then(async([history,quota])=>{
        if (!active) return
        if(history.projectId&&history.projectId!==game?.id){
          if(game||!followBuild)throw new Error('Open the saved game to resume this conversation.')
          const saved=await api<{game:Project}>('/api/games/'+history.projectId)
          if(!active)return
          if(saved.game.id!==history.projectId)throw new Error('The saved game could not be matched to this conversation.')
          followBuild(saved.game)
        }
        if(history.buildId)setServerJob(history.buildId)
        setMessages(history.messages)
        const offer=resumeOffer(history,thread,game)
        setResume(offer)
        // On a phone the offer is in Chat, and the empty preview would hide it.
        if(offer?.position){setCatchUp(false);setError('');setTab('chat')}
        setCursor(history.cursor??history.messages.length)
        setBalance(quota)
      }).catch(reason=>{ if (active) setUnavailable(errorText(reason)) })
      .finally(()=>{ if (active) setLoading(false) })
    return ()=>{active=false}
  },[thread,refresh,hidden,game?.version])

  useEffect(()=>{
    if(!resume?.expires)return
    const timeout=window.setTimeout(()=>setResume(undefined),Math.max(0,resume.expires-Date.now()))
    return ()=>clearTimeout(timeout)
  },[resume])

  useEffect(()=>{
    // Wait for the server cursor. A successful turn may have completed during a refresh.
    if (!owner || loading || hidden || unavailable) return
    const scope={owner,thread,version:game?.version,cursor}
    if (!composerReady.current) {
      composerReady.current=true
      const draft=readComposer(scope,maximum)
      if(draft&&game&&prompt&&prompt!==draft.text)setReplaced(draft.text)
      if (!prompt&&draft) {
        setPrompt(draft.text)
        setSearchOverride(draft.search)
        setRecovered(true)
        return
      }
    }
    saveComposer(scope,{text:prompt,search:searchOverride})
  },[owner,thread,game?.version,cursor,hidden,loading,unavailable,maximum,prompt,searchOverride])

  useEffect(()=>{
    lock?.(blocked)
    if (!blocked) return
    const guard=(e:BeforeUnloadEvent)=>{
      if (!leaving.current) { e.preventDefault(); e.returnValue=true }
    }
    window.addEventListener('beforeunload',guard)
    return ()=>window.removeEventListener('beforeunload',guard)
  },[blocked,lock])

  useEffect(()=>{
    if (log.current) log.current.scrollTop=messages.length || sending || candidate || notice || error || chatBuild ? log.current.scrollHeight : 0
  },[messages,sending,candidate,mobilePreview,hidden,notice,dimension,error,chatBuild?.id,chatBuild?.status,chatBuild?.version])
  useEffect(()=>{
    if((candidate || previewReport) && previewPane.current)previewPane.current.scrollTop=0
  },[candidate,previewReport])

  async function saveNew(draft:Draft, example=false, report?:PlaytestReport, chatCursor?:number) {
    setWorking('save')
    setError('')
    try {
      const result=await api<{game:Project}>('/api/games',{draft,chatThread:example?undefined:thread,chatCursor})
      try {
        if(!example || !retry) {
          sessionStorage.removeItem('jotcade.mode.'+thread)
          sessionStorage.removeItem('jotcade.format.'+thread)
        }
      } catch { /* optional */ }
      if(report)passPlaytest(result.game,report)
      leaving.current=true
      const next='/studio/'+result.game.id+'#preview'
      // A starter is a separate draft. Leave the failed plan in browser history.
      if(example && retry)location.assign(next)
      else location.replace(next)
    } catch (reason) {
      setError(errorText(reason))
      setTab('chat')
      setWorking(undefined)
    }
  }

  async function dismiss(position:number) {
    const reply=await api<{discarded:true}>('/api/studio-chat/'+thread,{dismiss:position})
    if(!reply.discarded)throw new Error('Could not discard this backup. Check your connection.')
    setBuildOrigin(undefined)
    setResume(undefined)
  }

  async function resumePreview(position:number,restore:boolean) {
    if(blocked||busy||loading||pending.current||position!==cursor)return
    pending.current=true
    setRestoring(true)
    setError('')
    try{
      if(!restore){
        await dismiss(position)
        setNotice('Backup removed. Your saved games are unchanged.')
        return
      }
      const history=await api<History>('/api/studio-chat/'+thread)
      const {draft,intent,report}=restoredBuild(history,thread,position,game)
      const next=game?.kit?carryKit({...draft,kit:game.kit}):draft
      setCandidate(game?.artwork?{...next,artwork:retainedArtwork(draft.config,game.artwork)}:next)
      setBuildOrigin({position,recoverable:true})
      setRestored(true)
      setResume(undefined)
      setCandidateIntent(intent)
      setPreviewReport(report)
      setLocalPreview(false)
      setNotice('Preview restored. No new generation used.')
      setTab('preview')
    }catch(reason){
      setError(errorText(reason))
      setCatchUp(true)
    }finally{pending.current=false;setRestoring(false)}
  }

  async function send(action:Action,environmentRequest?:string,teamBrief?:string) {
    if (pending.current) return
    if(!game&&authorPlan&&(authorPlan.error||authorPlan.format)){
      const incompatible=creative&&(format==='arena'||format==='fps')
      if(authorPlan.error||incompatible){
        setError(authorPlan.error||'Choose Creative 2D or 3D for play checks.')
        setTab('chat')
        return
      }
    }
    if(current?.arena && !blocked && action!=='plan' && !search && simulationCount(text)){
      runSimulations(simulationCount(text))
      setDirectorOpen(true)
      setPrompt('')
      setNotice('Running a local bot simulation. No AI used.')
      return
    }
    if(current?.arena&&!blocked&&action!=='plan'&&shortcut==='balance'){
      setDirectorTab('Balance')
      setDirectorOpen(true)
      setPrompt('')
      return
    }
    if(teamBrief){
      if(!canGenerateEnvironment||action!=='build'||!reviewFrame||!game||teamBrief.length>promptLimit||!teamBrief.trim())return
      showTeam(undefined)
      setPrompt(teamBrief)
      setSearchOverride(false)
    }else if (environmentRequest) {
      if (!canOpenEnvironment || !environmentOpen || action!=='build' || environmentRequest.length>500) return
      if (!canGenerateEnvironment && !environmentRequest.endsWith(']: '+resetEnvironment)) return
      setEnvironmentOpen(false)
      setPrompt(environmentRequest)
      setSearchOverride(false)
    } else if (action==='build' ? !canBuild : action==='plan' ? !canPlan : !canSend) return
    if(shortcut&&action==='build'&&!environmentRequest&&!teamBrief){
      setPrompt('');setFigure(undefined);setDesk(shortcut);setError('');setNotice('');return
    }
    if(instant&&game&&current&&action==='build'&&!environmentRequest&&!teamBrief){
      if(localKeys===current.creative){setNotice('These controls are already active. No AI used.');return}
      const updateHelp=localKeys&&current.creative&&current.instructions===creativeWorld(current.creative).instructions
      setCandidate({...game,config:{...current,creative:instant,...(updateHelp?{instructions:creativeWorld(instant).instructions}:{})}})
      setCandidateIntent(text);setLocalPreview(true);setPreviewReport(undefined);setError('')
      setPrompt('');setTab('preview');setNotice(localKeys?'Controls preview ready. Only the key bindings changed. No AI used.':localLight?'Lighting preview ready. Your game rules are unchanged. No AI used.':localNumbers?'Balance preview ready. '+localNumbers.done.join('. ')+'. No AI used.':'Audio preview ready. Your game rules are unchanged. No AI used.')
      return
    }
    if(action==='build')leaveCloud()
    const request = teamBrief || environmentRequest || text || (action==='plan' ? 'Make an implementation plan for the idea we just discussed.' :
      game ? 'Apply the changes we just discussed.' : 'Build the game we just planned.')
    setRecovered(false)
    const repair=action==='build' && !environmentRequest && !teamBrief ? retry : undefined
    const combined=action==='build' && !repair && search && !environmentRequest && !teamBrief
    const large=action==='build'&&larger&&!environmentRequest&&!teamBrief
    // These two have another request than the one that the price was made for.
    const most=wallet===undefined||!quote?.tier||environmentRequest||teamBrief?undefined:buildCeiling(quote.tier)
    pending.current=true
    // A tool request takes over the composer. Keep an unsent message restorable,
    // unless the tool already used it as its own description.
    setReplaced((environmentRequest||teamBrief)&&text&&!request.includes(text)?prompt:undefined)
    setWorking(combined?'discuss':action)
    setCatchUp(false)
    setSending(request)
    setError('')
    setNotice('')
    try {
      // Editing an existing maze's scenery never converts it into a Creative project.
      const engine=maze && environmentRequest?'auto':recommended?'creative':dimension
      const pick=recommended?recommended.format:format
      let result=await postTurn(thread,cursor,combined?'discuss':action,request,game,repair||lanes?'creative':engine,
        repair?.format??(lanes?'arena':pick),environmentRequest||teamBrief?false:search ? true : searchOverride,repair,large,most)
      setSearchOverride(undefined)
      setResume(undefined)
      if (combined) {
        setMessages(result.messages)
        setCursor(result.cursor)
        receive(result.balance)
        const recommendation=researchRecommendation(result,request,game?.version)
        // A web suggestion may change the description, but never replace a
        // creator's explicit controls or introduce its own play checks.
        const checkLine=/^\s*play check [23]d\s*:/i
        const pinnedLines=request.split('\n').filter(s=>checkLine.test(s))
        const idea=recommendation?.split('\n').filter(s=>!checkLine.test(s)).concat(pinnedLines).join('\n').trim()
        if(idea&&idea.length>quickLimit){
          setPrompt(request)
          setSearchOverride(false)
          setNotice('Review the search reply. Your play checks are preserved in your original prompt.')
          return
        }
        if (!idea || !input.current?.isConnected || leaving.current) {
          setPrompt('')
          setNotice('Generation paused after search. Review the reply and choose what to build.')
          return
        }
        // Keep the full recommendation editable if the build fails. The
        // original request and cited answer are already saved in the thread.
        setPrompt(idea)
        setSending(idea)
        setWorking('build')
        result=await postTurn(thread,result.cursor,'build',idea,game,lanes?'creative':engine,lanes?'arena':pick,undefined,undefined,false,most)
      }
      setMessages(result.messages)
      setCursor(result.cursor)
      receive(result.balance);setUsed(result.used)
      setPrompt('')
      if(large)setComplex(false)
      setBrief(undefined)
      setSending('')
      if (action!=='build' && !phone) requestAnimationFrame(()=>input.current?.focus({preventScroll:true}))
      if (result.draft) {
        const draft = planned && !game
          ? {...result.draft,prompt:promptForDraft(result.draft.config,messages.find(m=>m.role==='user')?.text??request)} : result.draft
        // AI game edits replace the rules. Keep custom artwork for all slots the new rules still use.
        if(current && hasEnvironment && worldGame(draft.config)) {
          const affected=landscapes && draft.config.stages ? environmentChanges(landscapes,draft.config.stages)
            : spatialChanges(current,draft.config)
          setSelectedStage(affected[0]?.first ?? 0)
          if(previewPane.current)previewPane.current.scrollTop=0
        }
        const next=game?.kit?carryKit({...draft,kit:game.kit}):draft
        setCandidateIntent(planned?messages.findLast(m=>m.role==='user')?.text||request:request)
        setCandidate(game?.artwork ? {...next,artwork:retainedArtwork(draft.config,game.artwork)}:next)
        setPreviewReport(result.playtest)
        setBuildOrigin({position:result.cursor,recoverable:result.recoverable})
        setLocalPreview(!!game && result.local)
        setTab('preview')
        if (!game) await saveNew(draft,false,result.playtest,result.cursor)
      }
    } catch (reason) {
      setError(reason instanceof ControlsError ? reason : errorText(reason))
      if(reason instanceof ControlsError)setSearchOverride(false)
      else if(action==='build'&&/Connection lost|confirm the reply|timed out/i.test(errorText(reason)))setCatchUp(true)
      setTab('chat')
      setRefresh(value=>value+1)
    } finally {
      pending.current=false
      setSending('')
      if (!leaving.current) setWorking(undefined)
    }
  }

  async function decide(apply:boolean) {
    if (!candidate || busy || pending.current || working) return
    pending.current=true
    setError('')
    try {
      if (apply && !game) return await saveNew(candidate,false,previewReport,buildOrigin?.position)
      if (apply && save) {
        const localChange=localPreview&&candidateIntent&&!buildOrigin?{prompt:candidateIntent,after:cursor}:undefined
        const saved=await save(candidate,buildOrigin?.position,localChange)
        if(!saved)return
        leaveCloud()
        setSavedReport(previewReport ? {id:saved.id,version:saved.version,report:previewReport} : undefined)
      }
      if(!apply && buildOrigin?.recoverable){
        setRestoring(true)
        try{await dismiss(buildOrigin.position)}
        catch(reason){
          // An expired backup has already been removed. Never dismiss a newer one.
          if((reason as {status?:number})?.status!==409){
            setError('Could not discard your backup. Check your connection and try again.')
            return
          }
        }finally{setRestoring(false)}
      }
      if(!apply&&localPreview&&candidateIntent&&candidateIntent===candidateIntent.trim()&&
        current?.creative&&(remapControls(candidateIntent,current.creative)||lightingEdit(current.creative,candidateIntent)||quick?.actionWords(current.creative,candidateIntent)||audioEdit(current.creative,candidateIntent)))setPrompt(candidateIntent)
      setBuildOrigin(undefined)
      setRestored(false)
      setCandidate(undefined)
      setScenePreview(false)
      setPreviewReport(undefined)
      setCandidateIntent('')
      setLocalPreview(false)
      setNotice(apply ? 'Changes saved to your private draft.' : 'Preview discarded. Your draft is unchanged.')
    } catch(reason){setError(errorText(reason))}
    finally { pending.current=false }
  }

  function openPainter(hero?:string) {
    setFigure(hero)
    setDesk('heroes')
  }
  function previewPaintings({artwork,arena}:{artwork:Artwork;arena:ArenaSpec}) {
    if(!game||!current?.arena)return
    setDesk(undefined)
    // Pictures alone leave the rules as they are.
    setCandidate({...game,artwork,...(JSON.stringify(arena)===JSON.stringify(current.arena)?{}:{config:{...current,arena}})})
    setPreviewReport(undefined);setLocalPreview(false);setNotice('');setError('');setTab('preview')
  }

  function switchTab(next:Tab) {
    setTab(next)
    if (phone) document.getElementById('tab-'+next)?.focus()
  }

  function selectType(next:Dimension,pick:CreativeFormat='auto') {
    setHelp(undefined)
    setFormat(pick)
    chooseMode(next)
  }

  function useCreative() {
    selectType('creative',dimension==='2d'||dimension==='3d'?dimension:'auto')
    requestAnimationFrame(()=>input.current?.focus({preventScroll:true}))
  }

  function chooseMode(next:Dimension) {
    setMode(next)
    setQuickBuild(false)
    setError('')
    setNotice('')
    if (log.current) log.current.scrollTop=messages.length ? log.current.scrollHeight : 0
  }

  function choosePrompt(idea:string) {
    setRecovered(false)
    if (prompt && prompt!==idea) setReplaced(prompt)
    setSearchOverride(undefined)
    setPrompt(idea)
    setError('')
    if (help) requestAnimationFrame(()=>input.current?.focus({preventScroll:true}))
    else input.current?.focus({preventScroll:true})
  }

  function addSuggestion(idea:string) {
    if (blocked || busy || pending.current) return
    const next=appendSuggestion(prompt,idea,maximum)
    if (next===undefined) {
      setError('Shorten your message to fit this suggestion. Your text is unchanged.')
      return
    }
    if (prompt) setReplaced(prompt)
    setPrompt(next)
    setError('')
    setNotice('')
    input.current?.focus({preventScroll:true})
    requestAnimationFrame(()=>{
      const box=input.current
      if (box) {
        box.setSelectionRange(next.length,next.length)
        box.scrollTop=box.scrollHeight
      }
    })
  }

  function createProject(source:CreativeProject) {
    if(pending.current || blocked)return
    pending.current=true
    const config=creativeWorld(source)
    void saveNew({config,title:config.title,description:config.description,prompt:retry?idea:''},true)
      .finally(()=>{pending.current=false})
  }

  function previewScene(config:WorldSpec){
    if(!game)return
    setCandidate({...game,config});setScenePreview(true)
    setVisualOpen(false);setCandidateIntent('Studio scene edit')
    setPreviewReport(undefined);setLocalPreview(false);setTab('preview')
    setNotice(config.arena?'Battlefield preview ready. Apply changes to save a new version.':'3D scene preview · '+(readScene(config)?.nodes.length??0)+' objects.');setError('')
  }
  function previewProject(next:CreativeProject){
    if(!game)return
    const config=creativeWorld(next)
    const supported=[...artSlots(config),...Object.keys(game.artwork??{}).filter(slot=>figureFits(slot,config))]
    setCandidate({...game,config,...(game.artwork?{artwork:Object.fromEntries(Object.entries(game.artwork).filter(([key])=>supported.some(k=>k===key)))}:{})})
    setPreviewReport(undefined);setLocalPreview(true);setTab('preview');setSceneOpen(false);showTeam(undefined)
    setNotice('Preview ready. Apply to create a new version.');setError('')
  }
  function discussChange(request:string){
    setSceneOpen(false);showTeam(undefined);setTab('chat');choosePrompt(request)
  }
  async function keepPointed(next:CreativeProject,note:string){
    if(!game||!save||pending.current)return false
    pending.current=true;setError('')
    try{
      const saved=await save({...game,config:creativeWorld(next)},undefined,{prompt:note,after:cursor})
      if(!saved)return false
      leaveCloud()
      setNotice('Saved to your private draft. No AI used.')
      return true
    }catch{return false}
    finally{pending.current=false}
  }
  const now={keepPointed,discussChange,balance,messages,complex,version:game?.version,config:game?.config},live=useRef(now)
  live.current=now
  // The same object for the whole session, so a new price never restarts the game.
  const pointing=useMemo(()=>({
    keep:(next:CreativeProject,note:string)=>live.current.keepPointed(next,note),
    // On a phone the creator stays with the game. The new version opens there.
    ask(request:string){live.current.discussChange(request);setTab('preview');placeOrder(request)},
    quote(request:string){
      const {balance,config,messages,version,complex}=live.current
      // The same questions as for the button below the chat: a build in the background reads the whole
      // conversation, and a complex change that was chosen there counts here too.
      return balance&&(complex?complexQuote(balance,cloudEligible):quoteFor(complexityOf(
        cloudEligible?conversationBrief(messages,request,version,MAX_CLOUD_BRIEF).text:request,sourceSize(config)),balance,cloudEligible))
    },
  }),[cloudEligible])
  // A request from the game goes the same way as one from the button below the chat.
  useEffect(()=>{
    if(order===undefined||prompt!==order||loading)return
    placeOrder(undefined)
    primary()
  },[order,prompt,loading])
  const coming=!!cloudJob&&!!pinIn(cloudJob.prompt)&&cloudJob.projectId===game?.id&&cloudJob.status
  const came=useRef(coming)
  useEffect(()=>{
    // Only the chat says why a change did not arrive.
    if(came.current==='running'&&coming==='stopped')setTab('chat')
    came.current=coming
  },[coming])
  if (hidden) return null
  const few=(what:string,price:number)=>wallet!==undefined&&wallet<price?what+' needs up to '+amount(price)+' and you have '+amount(wallet)+'.':''
  const reason = unavailable || (loading ? '' : !balance?.enabled ? 'AI is unavailable right now.' :
    balance.unlimited ? '' : cursor>=200 ? 'This conversation has reached its limit of 100 requests.' :
    !balance.remaining ? 'The shared request limit resets at 00:00 UTC.' :
    wallet!==undefined ? few(search?'A web search':'A chat message',chatPrice) :
    !balance.personalRemaining ? 'You can still chat. Generation credits reset at 00:00 UTC.' : '')
  const missing=heldNote(chatPrice,wallet,balance?.held)
  const changes = game && candidate ? differences(game,{...candidate,version:game.version}) : []
  const environmentEdits=landscapes && candidate && worldGame(candidate.config) && candidate.config.stages
    ? environmentChanges(landscapes,candidate.config.stages) : []
  const spatialEdits=current && candidate && worldGame(candidate.config) ? spatialChanges(current,candidate.config) : []
  const environmentCount=environmentEdits.reduce((count,e)=>count+e.last-e.first+1,0)
  const artworkChanges = game && candidate ? lookChanges({artwork:game.artwork,arena:current?.arena},{artwork:candidate.artwork,arena},figureNames) : []
  const pinScope=pinKey(owner,game?.id)
  const review = candidate && !working && <div className="chat-review">
    <strong>{game ? 'Review your preview' : restored?'Recovered preview':'Draft not saved'}</strong>
    {pinScope&&project?.format&&<Suspense fallback={null}>
      <PinnedChecks project={project} pinScope={pinScope}/>
    </Suspense>}
    {!!regression?.warnings.length&&<p className="director-warning">Check {regression.warnings.length} potential regression{regression.warnings.length===1?'':'s'} in the summary before applying.</p>}
    {game && activeKit(game) && !activeKit(candidate) && <p>{candidate.kit?
      'Custom artwork takes priority. Remove it to use the HD kit again.':
      'The new objects or map need standard art. This version will drop the HD kit.'}</p>}
    <p>{localPreview&&project&&regression?.kept?'Try the preview. Your game rules are unchanged.':scenePreview?'Test your 3D scene. Apply changes saves it as a new version.':spatialEdits.length ?
      (maze?'Maze scenery updated.':project?.format==='3d'?'3D world scenery updated.':
        spatialEdits.length===1?'Map '+(spatialEdits[0].first+1)+' scenery updated.':spatialEdits.length+' maps updated.')+
        ' Play the preview to see the effects in motion.' :
      environmentCount ?
      (environmentCount===1?'Stage '+(environmentEdits[0].first+1)+' has a new environment.':environmentCount+' stages have new environments.')+
        ' Play the preview to see the effects in motion.' :
      artworkChanges.length && game?.config===candidate.config ?
      'Play the preview to check your artwork. Apply to save a new version.' :
      project && game ? (maze ?
      'Apply to save this Creative version. Your original maze stays in Versions.' :
      'Play the preview and inspect the project files. Apply to save a new version.') :
      stagesChanged && worldGame(candidate.config) ? (candidate.config.stages
      ? (candidate.config.stages[0].world ? campaignSummary(candidate.config.stages)+'. Pick a world to test a stage, or start at stage 1 for the full run.'
        : 'Start at stage 1 for the full run or test a later stage on its own.')
      : 'Apply to save the single-stage game as a new version.') :
      audioChanged && worldGame(candidate.config) ? (candidate.config.audio
      ? 'Select Play preview to hear the new audio.' : 'This preview has audio turned off.') :
      localPreview ? 'Private preview. Apply to save a new version.' :
      game ? 'Apply to save as a new version.' : 'Save this draft without another generation.'}</p>
    <div className="chat-buttons">
      <button className="outline" disabled={busy||restoring} onClick={()=>void decide(false)}>Discard</button>
      <button className="primary" disabled={busy||restoring} onClick={()=>void decide(true)}><Check aria-hidden="true"/>
        {game?'Apply changes':restored?'Save draft':'Retry save'}</button>
    </div>
  </div>

  const gallery = !saved && !cloudJob && !messages.length && !blocked && !sending && !retry &&
    <StarterGallery dimension={dimension} format={format} disabled={!!busy || loading} createProject={createProject}
      arenaSample={()=>saveExample(arenaWorld(),'')} sample={saveExample} startKit={slug=>{
        const draft=templateDraft(slug)
        if(!draft||pending.current||blocked||busy||loading)return
        pending.current=true
        void saveNew(draft,true).finally(()=>{pending.current=false})
      }}/>

  function saveExample(config:WorldSpec,prompt:string) {
    if (pending.current || blocked || busy || loading) return
    pending.current=true
    const {title,description}=config
    void saveNew({title,description,prompt,config},true).finally(()=>{pending.current=false})
  }
  const typeLabel=creative&&format!=='auto'?'Creative · '+formats[format]:modes[dimension]
  const buildLabel=creative?'Build':game?'Generate changes':'Generate game'
  const discussLabel=creative?'Discuss':'Send'
  const openCloud=(kind:'guided'|'advanced'|'status')=>setCloudOpen(kind)
  async function startDeveloper(){
    if(!directBuild||!canReview||pending.current)return
    pending.current=true
    setStartingCloud(true);setError('');setNotice('')
    try{
      const {build}=await api<{build:BuildRecord}>('/api/builds',{
        action:'start',mode:'autonomous',prompt:combinedBrief.text,chatThread:thread,chatCursor:cursor,
        ...(quote?.chosen?{size:'complex'}:{}),
        // The server refuses a higher price than the one shown.
        ...(wallet!==undefined&&quote?.tier?{coins:gameCeiling(quote.tier)}:{}),
        ...(game?{projectId:game.id,version:game.version}:{}),
        // Genre hints are useful in the picker, but must not lock a fresh
        // automatic build to a native template before reading the full brief.
        ...(!game&&dimension==='auto'&&(native||cloudType==='auto')
          ?{autoRoute:true,format:'auto',engine:'creative'}
          :{format:native?nativeDimension(native):cloudType,engine:native??'creative'}),
      })
      if(!leaving.current){trackCloud(build,true);setComplex(false)}
    }catch(reason){
      // A lost response may still have started a paid job. Never POST again automatically.
      // A refusal can also mean that there are fewer coins than the page knew.
      if(!leaving.current){setError(errorText(reason)+(refused(reason)?'':' Check My builds before trying again.'));setCloudActive(true);setTab('chat');setRefresh(value=>value+1)}
    }finally{pending.current=false;setStartingCloud(false)}
  }
  function primary(){
    if(guided){
      if(canReview){
        if(directBuild)void startDeveloper()
        else openCloud('guided')
      }
      return
    }
    if(askFirst)void send('discuss')
    else void send('build')
  }
  const showBuildHint=text && !guided && !authorPlan?.format && !search && !working && !error && !recovered
  const windows=<>
    {walletOpen&&<Suspense fallback={<p role="status">Loading coins…</p>}>
      <CoinWallet modal={()=>{setWalletOpen(false);setRefresh(value=>value+1)}}/></Suspense>}
    {cloudOpen&&<Suspense fallback={<p role="status">Loading build modes…</p>}>
      <CloudStudio funds={balance} recheck={()=>setRefresh(value=>value+1)} getCoins={wallet===undefined?undefined:()=>{setCloudOpen(undefined);setWalletOpen(true)}} game={game} chatThread={thread} chatCursor={cursor} allowAuto={dimension==='auto'} idea={combinedBrief.text} context={combinedBrief} quickLimit={quickLimit}
        guided={cloudOpen==='guided'} complex={complex} initial={cloudOpen==='status'?cloudJob:undefined} track={trackCloud}
        close={()=>setCloudOpen(undefined)} onChange={setCloudActive}
        format={cloudType==='fps'||cloudType==='arena'?nativeDimension(cloudType):cloudType} engine={native}
        onQuick={brief=>{setQuickBuild(true);setPictures(false);choosePrompt(brief);setCloudOpen(undefined);input.current?.focus()}}/>
    </Suspense>}
  </>
  // The balance is missing only before the first look. A later one must not close an open window.
  if(pictures&&cloudEligible&&!game&&!messages.length&&!cloudJob&&!candidate&&!working&&(fresh||!loading||!!balance))return <>
    <Suspense fallback={<p role="status">Loading…</p>}>
      <NewGame step={picks.choice?step:picks.kind?Math.min(step,1):0} go={turnPage} picks={picks} write={()=>turnPage('write')} send={primary}
        pick={(next,request)=>{setPicks(next);pictureRequest.current=request;setPrompt(request);setError('')}}
        getCoins={wallet===undefined?undefined:()=>setWalletOpen(true)} ready={canReview} direct={directBuild} starting={startingCloud} quote={quote}
        problem={(typeof error==='string'?error:error.message)||undefined} reason={reason||undefined}
        resume={resume?.thread&&!loading?()=>location.assign('/studio?resume=1#thread='+resume.thread):undefined}/>
    </Suspense>
    {windows}
  </>
  const paintCard=painter&&game&&current?.arena&&!loading&&!blocked&&!attaching&&!sending&&!retry&&<Suspense fallback={null}>
    <PaintCard game={game} painter={painter} open={()=>openPainter()} preview={previewPaintings}/></Suspense>
  return <main className="chat-layout">
    <div className="studio-tabs" role="tablist" aria-label="Studio">
      {tabs.map(t=><button key={t} role="tab" id={'tab-'+t} aria-controls={'pane-'+t}
        aria-selected={tab===t} tabIndex={tab===t?0:-1} onClick={()=>switchTab(t)}
        onKeyDown={e=>{
          if (['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
            e.preventDefault()
            switchTab(e.key==='Home'?'chat':e.key==='End'||t==='chat'?'preview':'chat')
          }
        }}>
        {t==='chat'?<><MessageCircle aria-hidden="true"/>Chat</>:<><Gamepad2 aria-hidden="true"/>Preview</>}
        {(candidate||livePreview&&t==='preview') && !working && tab!==t && <span className="tab-ready" aria-hidden="true"/>}
      </button>)}
    </div>
    <section id="pane-chat" className="studio-conversation" hidden={mobilePreview}
      role={phone?'tabpanel':undefined} aria-label="Studio chat">
      <div className="chat-heading">
        <span><Sparkles aria-hidden="true"/></span>
        <h2>Jotcade AI</h2>
        <small><LockKeyhole aria-hidden="true"/>Private</small>
        {game && current && supportsStudio(current)&&<button className="type-trigger" data-testid="studio3d-open"
          aria-haspopup="dialog" disabled={busy||blocked||loading||suspended} onClick={()=>setVisualOpen(true)}>
          <Box aria-hidden="true"/>3D Studio</button>}
        {!game && <button className="type-trigger" data-testid="game-type" data-mode={dimension}
          data-format={format} aria-haspopup="dialog" disabled={blocked} aria-label={'Game type, '+typeLabel}
          onClick={()=>setHelp('type')}>{typeLabel}<ChevronDown aria-hidden="true"/></button>}
        <button aria-label="Studio guide" title="How to use Studio" className="icon" aria-haspopup="dialog"
          onClick={()=>setHelp('guide')}><CircleHelp aria-hidden="true"/></button>
        {settings && <button aria-label="Game settings" title="Game settings" className="icon"
          disabled={busy||blocked} onClick={settings}><SlidersHorizontal aria-hidden="true"/></button>}
      </div>
      {maze && <div className="game-modes maze-modes" role="group" aria-label="Editing engine">
        <button disabled={blocked} aria-pressed={!creative} onClick={()=>chooseMode('auto')}>Classic</button>
        <button disabled={blocked} aria-pressed={creative} onClick={()=>chooseMode('creative')}>Creative</button>
      </div>}
      <div className="chat-feed" ref={log} role="log" aria-label="Conversation" aria-live="polite">
        {resume?.thread&&!loading&&!blocked&&!messages.length&&!prompt&&<div className="studio-resume" role="status">
          <strong>There’s an unsaved preview in another chat.</strong>
          <button className="outline" onClick={()=>location.assign('/studio?resume=1#thread='+resume.thread)}>Open previous chat</button>
        </div>}
        {!game&&!chatBuild&&cloudJob&&!messages.length&&<div className="turn user"><p dir="auto">{cloudJob.prompt}</p><small>Build request</small></div>}
        {!messages.length&&paintCard}
        {!chatBuild&&(game||!cloudJob)&&!messages.length && !sending && !working && !retry && <Intro key={dimension+format} game={game} dimension={dimension}
          format={current?.arena?'arena':format} choose={choosePrompt} disabled={!!busy || blocked}
          pictures={cloudEligible&&!game&&(!prompt.trim()||prompt===pictureRequest.current)?()=>turnPage(0):undefined}
          browse={phone && gallery?()=>{
            switchTab('preview')
            requestAnimationFrame(()=>{
              const examples=previewPane.current?.querySelector<HTMLElement>('.studio-examples')
              examples?.focus({preventScroll:true})
              examples?.scrollIntoView({block:'start'})
            })
          }:undefined}/>}
        {phone && !mobilePreview && creative && gallery}
        {messages.map((message,i)=>chatBuild&&savedTurn>=0&&i===savedTurn+1&&message.role==='assistant'&&
          message.action==='build'&&/^Saved private draft v\d+\.$/.test(message.text)?
          <BuildTurn key={i} job={chatBuild} saved open={()=>openCloud('status')} paint={painter&&!blocked&&!busy?()=>openPainter():undefined}/>:
          <div key={i} className={'turn '+message.role+(message.action==='plan'?' plan':'')}>
          {message.role==='assistant' && <strong>{message.action==='plan' ? <><ClipboardList aria-hidden="true"/>Implementation plan</> :
            <><Sparkles aria-hidden="true"/>Jotcade AI</>}</strong>}
          {message.role==='assistant' ? message.action==='plan' ?
            <details className="plan-details">
              <summary><span dir="auto">{planSummary(message.text)}</span>
                <b><span>View full plan</span><span>Hide full plan</span><ChevronDown aria-hidden="true"/></b>
              </summary>
              <StudioReply message={message} disabled={blocked || !!busy || loading} onChoose={addSuggestion}/>
            </details> : <StudioReply message={message} disabled={blocked || !!busy || loading} onChoose={addSuggestion}/>
            : <UserRequest text={message.text}/>}
          {message.role==='user' && message.action==='build' && <small>Generation request{message.version && ' · from v'+message.version}</small>}
        </div>)}
        {chatBuild&&savedTurn<0&&<BuildTurn job={chatBuild} saved={false} open={()=>openCloud('status')}/>}
        {!!messages.length&&paintCard}
        {creative && maze && !blocked && last?.action!=='plan' && <div className="maze-conversion">
          <p>Build starts from your maze layout. Review the new rules before saving a Creative version.</p>
          {!text && !planned && <button onClick={()=>choosePrompt(powerPrompt)}><Sparkles aria-hidden="true"/>Add a backup generator</button>}
        </div>}
        {sending && <div className="turn user"><UserRequest text={sending}/></div>}
        {working && (working==='build' && sending.startsWith('Environment [') ?
          <p className="chat-progress"><LoaderCircle aria-hidden="true" className="chat-spin"/>Preparing the environment preview…</p> :
          creative || recommended ? <CreativeProgress key={working} action={working} search={search}/> :
          <p className="chat-progress"><LoaderCircle aria-hidden="true" className="chat-spin"/>
            {working==='save'?'Saving private draft…':working==='discuss'?(search?'Searching the web…':'Thinking…'):'Building and checking your preview…'}</p>)}
        {candidate && game && <div className="change-summary" data-testid={environmentCount||spatialEdits.length?'environment-changes':undefined}>
          {changes.concat(artworkChanges).map(({label,from,to},i)=><p key={i}><b>{label}</b> {from} → {to}</p>)}
          {regression&&!(current?.arena&&arena&&samePlay(current.arena,arena))&&<div data-testid="director-checks">
            <p><b>Director checks</b> · {regression.kept?'Same gameplay signature':'Gameplay signature changed'}</p>
            {regression.warnings.map((line,i)=><p className="director-warning" key={i}>⚠ {line}</p>)}
          </div>}
          {current?.arena && arena?<ArenaChanges before={current.arena} after={arena} other={!!artworkChanges.length}/>:
          <RuleChanges before={game.config} after={candidate.config}/>} 
        </div>}
        {retry && <div className="playtest-help" role="alert">
          <strong><CircleAlert aria-hidden="true"/>Build needs another pass</strong>
          <p>{retry.message}</p>
          <p>Fix &amp; retry uses one new generation to test the same {planned?'plan':'idea'} again.</p>
          {planned && idea ? <button disabled={locked} onClick={()=>choosePrompt(idea)}><PencilLine aria-hidden="true"/>Edit idea</button> :
            text && <button aria-haspopup="dialog" disabled={!!working||busy} onClick={()=>setHelp('prompt')}>
              <WandSparkles aria-hidden="true"/>Refine prompt
            </button>}
          <p>{repairHint[retry.repair]}</p>
          {cloudEligible&&<button disabled={busy||loading||blocked} onClick={()=>openCloud('guided')}>Review a step-by-step build</button>}
          {retryStarter && <div className="starter-alternative">
            <p>Or start from a free, editable example.</p>
            <button disabled={busy||loading||blocked} onClick={()=>createProject(retryStarter)}>Try {retryStarter.title}<ChevronRight aria-hidden="true"/></button>
          </div>}
        </div>}
        {resume?.position&&resume.position===cursor&&resume.version===game?.version&&!blocked&&!loading&&
          <div className="studio-resume" role="status">
            <strong>Recover your last preview</strong>
            <p>No new generation needed. This backup expires at {new Date(resume.expires).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})} or when you send another message.</p>
            <div><button className="primary" disabled={busy} onClick={()=>void resumePreview(resume.position,true)}>Restore preview</button>
            <button className="outline" disabled={busy} onClick={()=>void resumePreview(resume.position,false)}>Dismiss</button></div>
          </div>}
        {restoring&&<p className="chat-notice" role="status">Checking backup…</p>}
        {notice && <p className="chat-notice" role="status">{notice}</p>}
      </div>
      <div className="chat-bottom">
        {cloudEligible&&cloudJob&&!cloudOpen&&!retry&&<BuildNotice job={cloudJob} change={setCloudJob} showing={livePreview?.version===cloudJob.version&&(!phone||mobilePreview)}
          preview={loadPreview??(lock&&livePreview?.version===cloudJob.version?()=>switchTab('preview'):undefined)}
          open={()=>openCloud('status')} dismiss={()=>trackCloud(undefined)}/>}
        {!cloudEligible&&game&&!working&&!review&&needsPlan(text)&&<button className="flow-convert" onClick={()=>setDeveloper(true)} disabled={!!busy||blocked}>
          <Layers aria-hidden="true"/>Extend a separate copy in Manual steps</button>}
        {error && !retry && <p className="chat-error" role="alert">{typeof error==='string'?error:'The conversation changed. Check the latest messages before building.'}
          {catchUp&&!unavailable&&!candidate&&<button disabled={blocked||loading} onClick={()=>setRefresh(n=>n+1)}>Check again</button>}
        </p>}
        {review || <div className="chat-compose" data-creative={creative}>
          {offerDeveloper&&!instant&&!shortcut&&!working?<div className="flow-choice">
            <span id="build-mode">{directBuild&&game?'Edit v'+game.version+(wallet===undefined?' · May use paid requests':' · AI Developer'):directBuild&&wallet===undefined?'AI Developer · Multiple paid requests':guided?'AI Developer · Build, test & repair':'Quick build · One generation'}</span>
            {directBuild&&<button type="button" disabled={blocked||busy} onClick={()=>openCloud('guided')}>Review build</button>}
            {!overQuick&&<button type="button" data-testid={guided?'quick-build':'use-developer'} disabled={blocked||busy}
              onClick={()=>setQuickBuild(guided)}>{guided?'Quick build':'Use AI Developer'}</button>}
          </div>:
          authorPlan?.format&&text&&!error&&!working?<p className="plan-ready">
            {authorPlan.error||(authorPlan.tests.length+' play check'+(authorPlan.tests.length===1?'':'s')+' before saving')}
          </p>:null}
          <div className="compose-writing">
          <textarea aria-label="Message Jotcade AI" placeholder={planned&&last.action==='plan'?'Describe a change to the plan…':game&&current?.creative?.format?'Describe a change or type / for tools…':game?'Ask a question or describe a change…':creative?'Describe the game, controls and goal…':'Type your game idea or ask a question…'}
            dir="auto" rows={3} ref={input} value={prompt} maxLength={maximum} disabled={!!working||startingCloud}
            onChange={e=>{setPrompt(e.target.value);setReplaced(undefined);setRecovered(false);setError('');if (!e.target.value) setSearchOverride(undefined)}}
            onKeyDown={e=>{
              if (!phone && e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                if((!text||retry)&&!e.ctrlKey&&!e.metaKey)return
                if(e.ctrlKey||e.metaKey||instant||shortcut||directBuild||(!search&&intent==='build'))primary()
                else if(guided&&canReview)openCloud('guided')
                else if(text)void send('discuss')
              }
            }}/>
          {prompt.length>90 || prompt.includes('\n') ? <button className="expand-message" title="Edit in a larger window"
            aria-haspopup="dialog" aria-label="Expand message" onClick={()=>setHelp('editor')} disabled={!!working || busy}>
            <Maximize2 aria-hidden="true"/>
          </button>:null}
          </div>
          {current?.creative?.format&&text.startsWith('/')&&!working&&!search&&<div className="studio-bench shortcuts" role="group" aria-label="Commands">
            {(Object.keys(workspaceTools) as WorkspaceTool[]).filter(k=>k!=='heroes'&&(k!=='improve'||game?.live)&&(k!=='map'||maps)&&(k!=='balance'||scaled)&&(k!=='figures'||supportsModels)).map(k=>
              <button type="button" key={k} disabled={blocked||!!busy} onClick={()=>{setDesk(k);setPrompt('')}}>{workspaceTools[k]}</button>)}
          </div>}
          <div className="composer-tools" role="group" aria-label="Studio shortcuts">
            <button className="search-toggle" aria-haspopup="dialog" aria-label="Tools" data-testid="studio-tools" disabled={!!working || busy}
              onClick={()=>setHelp('tools')}><SlidersHorizontal aria-hidden="true"/>Tools</button>
            <button className="search-toggle" data-testid="studio-search" aria-label="Search web"
              aria-pressed={search} aria-describedby={search?'search-hint':undefined}
              title="Search the web for game ideas and sources" disabled={!!working}
              onClick={()=>{setError('');setSearchOverride(!search)}}>
              <Globe aria-hidden="true"/><span>Search web</span>{search && <Check aria-hidden="true"/>}
            </button>
            <button className="search-toggle prompt-builder" aria-haspopup="dialog" aria-label="Prompt builder" data-tool="prompt"
              title="Write your prompt with guided questions" disabled={!!working || busy} onClick={()=>setHelp('prompt')}>
              <WandSparkles aria-hidden="true"/><span>Prompt builder</span>
            </button>
            {cloudEligible&&
              <button className="search-toggle build-modes" aria-haspopup="dialog" aria-label="Build modes" title="AI Game Developer, build modes and recent projects" disabled={!!working||busy}
                onClick={()=>openCloud('advanced')}><Layers aria-hidden="true"/><span>{cloudActive||cloudJob?.status==='running'?'My builds':'Developer'}</span></button>}
            {replaced && <button className="search-toggle" aria-label="Restore previous prompt"
              title="Restore previous prompt" onClick={()=>{setPrompt(replaced);setReplaced(undefined);setError('');input.current?.focus()}}>
              <Undo2 aria-hidden="true"/>
            </button>}
            {prompt.length>=Math.min(400,promptLimit*.8) && <small>{prompt.length}/{guided?MAX_CLOUD_BRIEF:quickLimit}</small>}
          </div>
          {unresolvedChoice&&<p className="choice-feedback" role="status">I couldn’t match this number to one option. Replace it with the idea you want to build.</p>}
          {recovered && text && <p className="action-hint" role="status">Unsent message restored in this tab.</p>}
          {overQuick&&!guided&&<small>{search?'Turn off Search web to review a long brief.':
            'Use AI Game Developer to review the full brief or shorten it for Quick Build.'}
          </small>}
          {search && <p id="search-hint">{wallet===undefined?discussLabel+' gets ideas with sources. '+searchAction+' builds the first idea using one chat and one generation.':
            discussLabel+' gets ideas with sources for up to '+amount(searchPrice)+'. '+searchAction+' also builds the first idea, for up to '+amount(quote?.most??flatPrice)+' in all.'}</p>}
          {showBuildHint &&
            <p className="action-hint" id="build-hint">{shortcut==='heroes'?'Opens a window. You see the price before anything is painted.':shortcut?'Opens locally · No AI used':localKeys?'Only controls will change · Free preview':localLight?'Only lighting will change · Free preview':localNumbers?'Only these numbers will change · Free preview':instant?'Only audio will change · Free preview':askFirst?'Ask for ideas without changing the game.'+(wallet===undefined||!buildPrice?'':' '+buildLabel+' uses up to '+amount(buildPrice)+'.'):studioIntent(text)==='build'?
                (phone?'': 'Enter to build · ')+(game?'Review changes before saving':'Private draft'+(wallet===undefined?' · 1 generation':flatPrice?' · Up to '+amount(flatPrice):'')):
                'Send to discuss or choose '+buildLabel+' to try it.'}</p>}
          {planned && !guided && !error && !working && !search && <p className="action-hint">{buildLabel} will use your conversation.
            {cloudEligible&&!!combinedBrief.text&&<button type="button" className="keep-brief" onClick={()=>openCloud('guided')}>Review brief</button>}</p>}
          {priced&&quote&&(!!text||planned)&&!askFirst&&!unresolvedChoice&&(wallet!==undefined||guided||intent!=='chat')&&<>
            {sizable&&!retry&&<SizeChoice auto={priced.auto} complex={priced.large} chosen={complex} choose={setComplex} disabled={!!busy||startingCloud} editing={!!game}/>}
            <CoinQuote quote={quote} editing={!!game} getCoins={wallet===undefined?undefined:()=>setWalletOpen(true)}/></>}
          <div className="chat-buttons" data-search={search} data-intent={askFirst?'chat':guided?'review':'build'}>
            <button className={askFirst?'primary':'outline'} aria-describedby={showBuildHint?'build-hint':undefined}
              title="Ask a question or discuss your idea" onClick={()=>void send('discuss')} disabled={!canSend}>
              {creative ? <MessageCircle aria-hidden="true"/> : <Send aria-hidden="true"/>}{discussLabel}
            </button>
            <button className={askFirst?'outline':'primary'} onClick={()=>guided?primary():void send('build')} disabled={guided?!canReview:!canBuild}
              title={shortcut?'Open Studio tool':instant?'Preview instantly without credits':directBuild?'Start in the background. Automatic repairs and reviews are included.':guided?'Review your brief and its price':game?'Try a playable change before saving':'Create a private, playable game'}
              aria-describedby={guided?'build-mode':search?'search-hint':showBuildHint?'build-hint':undefined}>
              <Sparkles aria-hidden="true"/>{shortcut?workspaceTools[shortcut]:localKeys?'Preview controls':localLight?'Preview lighting':localNumbers?'Preview balance':instant?'Preview audio':startingCloud?'Starting…':guided?directBuild?game?'Update game':'Build game':'Review build':retry?'Fix & retry':search ? searchAction : buildLabel}
            </button>
          </div>
        </div>}
        {reason && <div className="chat-error" role="status">{reason}
          {wallet!==undefined&&wallet<chatPrice&&(missing?' '+missing:<button onClick={()=>setWalletOpen(true)}>Get coins</button>)}
          <button onClick={()=>setRefresh(value=>value+1)} disabled={loading||blocked}>Refresh</button>
        </div>}
        <div className="chat-budget">
          {loading ? 'Checking availability…' : balance?.unlimited ? <>
            {localPreview ? 'This preview used no AI request.' : 'Test mode · No Jotcade limits · Costs tracked'}
            {!localPreview&&used?.model&&' · Built by '+modelName(used.model)}
          </> : wallet!==undefined ? <>
            <span>{amount(wallet)} <button type="button" onClick={()=>setWalletOpen(true)}>Get coins</button></span>
            <p>{localPreview?'This preview used no coins.':used?.coins?'Last request used '+amount(used.coins)+(used.model?' · '+modelName(used.model):'')+'.':
              (search?'A web search':'A chat message')+' uses up to '+amount(chatPrice)+'. Failed attempts are free.'}</p>
          </> : balance && <>
            <span>{balance.personalRemaining} {balance.personalRemaining===1?'credit':'credits'} · {balance.remaining} shared requests left</span>
            <p>{localPreview ? 'This preview used no requests or credits.' : creative ?
              'Discuss and Plan use chat requests. Build uses a generation credit.' :
              'Send uses 1 request, up to 10 chats a day. Each AI generation uses 1 request and 1 credit.'}</p>
          </>}
        </div>
      </div>
    </section>
    <section id="pane-preview" className="studio-playpane" ref={previewPane} hidden={phone&&!mobilePreview}
      role={phone?'tabpanel':undefined} aria-label="Studio preview">
      {showing ? <>
        {livePreview&&<BuildPreviewStatus game={livePreview} job={cloudJob} editor={!game} load={loadPreview} open={()=>openCloud(cloudJob?'status':'advanced')}/>}
        <StudioPreview onOccupied={setPreviewOccupied} onLook={game&&project?.format&&!blocked&&!busy?previewProject:undefined} onModels={project?.format==='3d'?kind=>{setFigure(kind);setDesk('figures')}:undefined} pinScope={pinScope} draft={showing} hidden={!!desk || visualOpen || !!help || reviewFrame!==undefined || directorFrame!==undefined || sceneOpen || directorOpen || artOpen || environmentOpen || suspended || (phone&&!mobilePreview)}
          pointing={game&&save&&project?.format&&(!blocked&&!busy&&!attaching||coming==='running')?pointing:undefined} coming={coming==='running'}
          bench={point=>game&&current?.arena&&!candidate?<div className="studio-bench" role="group" aria-label="Quick edits">
            {painter&&<button data-testid="paint-open" disabled={blocked||!!busy} onClick={()=>openPainter()}><Paintbrush/>{painting?.phase?painting.ready+' of '+painting.heroes+(painting.heroes===1?' hero ready':' heroes ready'):'Paint heroes'}</button>}
            <button disabled={blocked||!!busy} onClick={()=>setDirectorOpen(true)}><SlidersHorizontal/>Arena editor</button>
            <button disabled={blocked||!!busy} onClick={()=>{setDirectorTab('Balance');setDirectorOpen(true)}}><Scale/>Balance</button>
            <button disabled={blocked||!!busy} onClick={()=>{setFigure(undefined);setDesk('figures')}}><Box/>3D models</button>
          </div>:game&&project?.format&&!candidate&&<div className="studio-bench" role="group" aria-label="Quick edits">
            <button disabled={blocked||!!busy||attaching} onClick={point}><MousePointerClick/>Point and change</button>
            {maps&&<button disabled={blocked||!!busy} onClick={()=>setDesk('map')}><MapIcon/>Edit map</button>}
            {scaled&&<button disabled={blocked||!!busy} onClick={()=>setDesk('balance')}><Scale/>Balance</button>}
            {project.format==='3d'&&<button disabled={blocked||!!busy} onClick={()=>{setFigure(undefined);setDesk('figures')}}><Box/>3D models</button>}
            <button disabled={blocked||!!busy} onClick={()=>setDesk('canvas')}><MousePointer2/>Edit scene</button>
            <button disabled={blocked||!!busy} onClick={()=>setDesk('audio')}><AudioLines/>Audio</button>
            <button disabled={blocked||!!busy} onClick={()=>setDesk('checkup')}><Gauge/>Performance</button>
            {game.live&&<button disabled={blocked||!!busy} onClick={()=>setDesk('improve')}><ChartNoAxesColumn/>Improve</button>}
          </div>}
          initialStage={hasEnvironment ? selectedStage : undefined} onStageChange={hasEnvironment ? setSelectedStage : undefined}
          previewScenery={!!spatialEdits.length}
          project={saved && !candidate?{projectId:saved.id,version:saved.version}:undefined}
          playtest={playtest}
          onReview={game&&!candidate&&!blocked&&!busy ? message=>{
            switchTab('chat')
            addSuggestion(message)
            requestAnimationFrame(()=>input.current?.focus({preventScroll:true}))
          } : undefined}
          onStyle={game && !scenePreview && !project && !arena ? compareStyle : undefined} busy={busy || !!working}/>
        {mobilePreview && candidate && !working && <button className="outline review-on-phone"
          onClick={()=>switchTab('chat')}>Review in Chat<ChevronRight aria-hidden="true"/></button>}
        <div className="preview-metadata">
          <span>{candidate?'Proposed changes':'Draft v'+saved?.version}</span>
          <h3 dir="auto">{showing.title}</h3><p dir="auto">{project?.keyboard?keyboardHint(showing.description,project.keyboard):showing.description}</p>
          {arena && <p><b>{arena.heroes.length} heroes · {arena.lanes} {arena.lanes===1?'lane':'lanes'} · {arena.minutes} min</b> · Try 3D solo in the preview. Publish to host a 3D online match and invite friends.</p>}
          {project && <ProjectPanel collapsed onOccupied={setFilesOpen} project={project} before={candidate ? current?.creative : undefined} apply={game&&!blocked&&!busy?previewProject:undefined}/>}
          {worldGame(showing.config) && showing.config.stages && <EncounterSummary stages={showing.config.stages}/>}
          {worldGame(showing.config) && showing.config.shop && <p><b>In-game shop</b> · Spend coins and manage inventory across stages.</p>}
          {worldGame(showing.config) && showing.config.quests && <p><b>Quests and dialogue</b> · Talk to the guide for an optional quest in each stage.</p>}
          {worldGame(showing.config) && showing.config.npcChat && <p><b>AI guide chat</b> · {candidate?'Apply changes to chat with a guide.':'Open Talk, then AI chat to request a different quest.'}</p>}
          {game?.live && <a href={game.live.path} target="_blank" rel="noreferrer">View live release {game.live.number}
            <ArrowUpRight aria-hidden="true"/></a>}
        </div>
      </> : <BlankPreview direct={directBuild} job={cloudJob} openJob={()=>openCloud('status')} asking={askFirst} review={!!guided} building={working==='build'} failed={!!error} dimension={dimension} format={format}
        phone={phone} planned={!!planned && !search} writing={!!text} goToChat={()=>{
          switchTab('chat')
          if (!phone) input.current?.focus()
        }}
        idea={idea}/>}
      {(!phone || mobilePreview) && gallery}
    </section>
    {windows}
    {desk==='figures'&&game&&current&&<Suspense fallback={<p role="status">Opening tool…</p>}>
      <FigureStudio config={current} artwork={game.artwork} focus={figure} wallet={wallet} held={balance?.held} unavailable={!balance?.enabled||!!unavailable?'The AI is not available right now. You can still use the models you have.':undefined} close={()=>setDesk(undefined)}
        getCoins={()=>{setDesk(undefined);setWalletOpen(true)}} spent={()=>setRefresh(value=>value+1)}
        preview={({artwork,creative,slots,names})=>{
          setDesk(undefined);setFigureNames(names)
          const arena=current.arena&&slots?{...current.arena,modelSlots:slots}:undefined
          if(arena&&!Object.keys(slots!).length)delete (arena as {modelSlots?:object}).modelSlots
          setCandidate({...game,artwork,...(creative?{config:creativeWorld(creative)}:arena?{config:{...current,arena}}:{})})
          setPreviewReport(undefined);setLocalPreview(true);setNotice('');setError('');setTab('preview')
        }}/>
    </Suspense>}
    {desk==='heroes'&&painter&&game&&current?.arena&&<Suspense fallback={<p role="status">Opening tool…</p>}>
      <PaintStudio game={game} painter={painter} focus={figure} wallet={wallet} held={balance?.held} unavailable={!balance?.enabled||!!unavailable?'The AI is not available right now. You can still use the paintings you have.':undefined}
        close={()=>setDesk(undefined)} getCoins={()=>{setDesk(undefined);setWalletOpen(true)}} preview={previewPaintings}/>
    </Suspense>}
    {desk&&desk!=='figures'&&desk!=='heroes'&&game&&project?.format&&<Suspense fallback={<p role="status">Opening tool…</p>}>
      {desk==='map'&&<MapEditor project={project} artwork={game.artwork} close={()=>setDesk(undefined)}
        preview={next=>{setDesk(undefined);previewProject(next)}}/>}
      {desk==='balance'&&<AutoBalance project={project} close={()=>setDesk(undefined)}
        preview={next=>{setDesk(undefined);previewProject(next)}}/>}
      {desk==='canvas'&&<CanvasDirector project={project} artwork={game.artwork} close={()=>setDesk(undefined)}
        preview={next=>{setDesk(undefined);previewProject(next)}} discuss={request=>{setDesk(undefined);discussChange(request)}}/>}
      {desk==='audio'&&<AudioStudio project={project} prompt={text} close={()=>setDesk(undefined)}
        preview={next=>{setDesk(undefined);previewProject(next)}}/>}
      {desk==='checkup'&&<Checkup project={project} artwork={game.artwork} close={()=>setDesk(undefined)}
        discuss={request=>{setDesk(undefined);discussChange(request)}}/>}
      {desk==='improve'&&game.live&&<Improve game={game} project={project} close={()=>setDesk(undefined)}
        preview={next=>{setDesk(undefined);previewProject(next)}} discuss={request=>{setDesk(undefined);discussChange(request)}}/>}
    </Suspense>}
    {help==='type' && <Modal title="Game type" close={()=>setHelp(undefined)}>
      <div className="type-picker" role="group" aria-label="Generation mode">
        {(Object.keys(modes) as Dimension[]).map(mode=>
          <button key={mode} aria-label={modes[mode]} disabled={blocked}
            aria-pressed={dimension===mode && (mode!=='creative'||format==='auto')}
            onClick={()=>selectType(mode)}>
            <span>{modes[mode]}<small>{modeDescriptions[mode]}</small></span><Check aria-hidden="true"/>
          </button>)}
      </div>
      <h3 className="format-title">Choose a Creative format</h3>
      <p className="hint">Choose 2D or 3D to combine your own rules. FPS and MOBA use specialized controls and game systems.</p>
      <div className="type-picker formats" role="group" aria-label="Creative format">
        {(Object.keys(formats) as CreativeFormat[]).filter(value=>value!=='auto').map(value=>
          <button key={value} disabled={blocked} aria-pressed={creative&&value===format}
            onClick={()=>selectType('creative',value)}>{formats[value]}</button>)}
      </div>
    </Modal>}
    {help==='tools' && <Modal title="Studio tools" close={()=>setHelp(undefined)}>
      <div className="tool-picker" onClick={e=>{if((e.target as Element).closest('button'))setHelp(undefined)}}>
        {creative && <button aria-label="Plan" title="Create a written plan to review before building" onClick={()=>void send('plan')} disabled={!canPlan}>
          <ClipboardList aria-hidden="true"/><span>Plan<small>Use one chat request to outline the game first.</small></span>
        </button>}
        {cloudEligible&&<button aria-haspopup="dialog" disabled={busy||blocked||loading||suspended}
          onClick={()=>openCloud('guided')}><Layers aria-hidden="true"/><span>AI Game Developer<small>Build in the background and save each tested step.</small></span></button>}
        <button aria-haspopup="dialog" aria-label="Manual steps" data-testid="developer-open"
          title="Plan, test and save each step or convert a copy" disabled={busy||blocked||loading||suspended}
          onClick={()=>setDeveloper(true)}><WandSparkles aria-hidden="true"/><span>Manual steps<small>Write custom checks or convert a copy of your project in this tab.</small></span></button>
        <button data-testid="team-open" disabled={busy||blocked} aria-label="AI production team"
          onClick={()=>showTeam({metrics:captureMetrics(),image:captureFrame()})}><Users aria-hidden="true"/><span>AI team<small>Ask for feedback on design, art and gameplay.</small></span></button>
        {game&&<button aria-label="Game Director" data-testid="game-director" aria-haspopup="dialog"
          title="Review this game and plan your next edits" disabled={busy||blocked||loading} onClick={()=>showDirector(current?.arena?lastCheck(current.arena)?.image??'':captureFrame())}>
          <ClipboardList aria-hidden="true"/><span>Game Director<small>Save project instructions and review the next steps.</small></span></button>}
        {painter&&<button aria-haspopup="dialog" disabled={blocked||busy} onClick={()=>openPainter()}>
          <Paintbrush aria-hidden="true"/><span>Paint heroes<small>Give every hero a big picture, ability icons, a title and a story.</small></span></button>}
        {current?.arena && <button aria-label="Arena editor" data-testid="arena-director" onClick={()=>setDirectorOpen(true)} disabled={blocked||busy}>
          <SlidersHorizontal aria-hidden="true"/><span>Arena editor<small>Tune heroes, lanes and match rules.</small></span></button>}
        {current?.creative && !current.creative.format && <button aria-label="Scene editor" data-testid="scene-open"
          disabled={blocked||busy} onClick={()=>setSceneOpen(true)}><Box aria-hidden="true"/><span>Scene editor<small>Adjust the layout and objects.</small></span></button>}
        {game && <button aria-label={supportsModels?'Art Studio · 3D':'Art Studio'} className="art-open" data-testid="art-open" aria-haspopup="dialog"
          disabled={busy || !!working} title={supportsModels?'Use your message to generate 3D models or images, or reuse artwork':'Use your message as an image prompt or reuse artwork'}
          onClick={()=>setArtOpen(true)}>
          {supportsModels?<Box aria-hidden="true"/>:<Palette aria-hidden="true"/>}<span>Art Studio{supportsModels && ' · 3D'}
          <small>{supportsModels?'Create images and models or reuse your art.':'Create images or reuse your art.'}</small></span>
        </button>}
        {hasEnvironment && <button aria-label="Environment" className="environment-open" data-testid="environment-open"
          aria-haspopup="dialog" title="Design scenery, lighting and weather"
          disabled={!canOpenEnvironment} onClick={()=>setEnvironmentOpen(true)}>
          <Trees aria-hidden="true"/><span>Environment<small>Set the scenery, lighting and weather.</small></span>
        </button>}
      </div>
      {creative&&<p className="tools-help">Write your idea in Chat, then choose Plan to review it before building.</p>}
    </Modal>}
    {help==='guide' && <StudioGuide existing={!!game} creative={creative} close={()=>setHelp(undefined)}/>}
    {help==='editor' && <PromptEditor prompt={prompt} maximum={maximum} close={()=>setHelp(undefined)}
      insert={value=>{
        setHelp(undefined)
        if (value!==prompt) {
          setReplaced(prompt)
          setRecovered(false)
          setPrompt(value)
          setError('')
          if (!value) setSearchOverride(undefined)
        }
        requestAnimationFrame(()=>input.current?.focus({preventScroll:true}))
      }}/>}
    {help==='prompt' && <PromptBuilder
      testFormat={game?undefined:dimension==='creative'?format==='arena'||format==='fps'?undefined:format:dimension}
      existing={!!game} switchForRules={!game&&(dimension==='2d'||dimension==='3d')} prompt={prompt} parts={brief} limit={promptLimit} maximum={maximum} close={()=>setHelp(undefined)}
      insert={(value,fields,switchMode)=>{
        setHelp(undefined)
        setBrief(fields)
        const chosen=!game&&authorChecks(value).format
        if(chosen)selectType('creative',chosen)
        else if (switchMode && !game) useCreative()
        choosePrompt(value)
      }}/>}
    {visualOpen&&game&&current&&<Suspense fallback={<p role="status">Opening 3D Studio…</p>}>
      <VisualStudio game={game} world={current} preview={previewScene}
        close={()=>setVisualOpen(false)} refresh={()=>setRefresh(v=>v+1)}/>
    </Suspense>}
    {sceneOpen && project && game && <Suspense fallback={<p>Loading editor…</p>}>
      <SceneEditor project={project} artwork={game?.artwork} close={()=>setSceneOpen(false)} preview={previewProject} discuss={discussChange}/>
    </Suspense>}
    {reviewFrame!==undefined&&<Suspense fallback={<p>Loading team…</p>}>
      <Production thread={thread} cursor={cursor} metrics={reviewFrame.metrics} image={reviewFrame.image}
        build={canGenerateEnvironment?(brief=>void send('build',undefined,brief)):undefined} game={game} project={project}
        initial={prompt} limit={promptLimit} dimension={dimension} format={format} available={!unavailableAI}
        close={()=>showTeam(undefined)} useBrief={discussChange} preview={previewProject} refresh={()=>setRefresh(v=>v+1)}
        receive={r=>{setCursor(r.cursor);receive(r.balance);setMessages(r.messages)}}/>
    </Suspense>}
    {developer&&<Suspense fallback={<p>Opening Developer…</p>}>
      <DeveloperPanel game={game} initial={combinedBrief.text||text}
        format={creative?format:dimension==='3d'?'3d':'auto'} available={!unavailableAI}
        funds={balance} receive={receive} recheck={()=>setRefresh(v=>v+1)} getCoins={wallet===undefined?undefined:()=>setWalletOpen(true)}
        useCreative={value=>{if(!text)choosePrompt(value);if(!game&&!creative)useCreative()}}
        close={id=>{if(id){leaving.current=true
          if(game?.id===id){window.history.replaceState(null,'',location.pathname+'#preview');location.reload()}
          else location.replace('/studio/'+id+'#preview')}
          else{setDeveloper(false);setRefresh(v=>v+1)}}}/>
    </Suspense>}
    {directorFrame!==undefined&&game&&<Suspense fallback={<p>Opening Game Director…</p>}>
      <GameDirectorPanel game={game} initial={prompt} frame={directorFrame} available={!unavailableAI}
        previewFix={current?.arena?fix=>{
          const config={...current,arena:applyVisualFix(current.arena!,fix)}
          setCandidate({...game,config})
          setPreviewReport(undefined)
          setLocalPreview(true)
          showDirector(undefined)
          setTab('preview')
        }:undefined}
        close={()=>showDirector(undefined)} refresh={()=>setRefresh(v=>v+1)}
        choose={value=>{showDirector(undefined);discussChange(value)}}/>
    </Suspense>}
    {directorOpen && current?.arena && game && <Suspense fallback={<p>Loading editor…</p>}>
      <Director spec={current.arena} title={game.title} artwork={game.artwork} simulations={simulations} start={directorTab} close={()=>{runSimulations(0);setDirectorTab(undefined);setDirectorOpen(false);setNotice('')}}
        paint={painter?hero=>{runSimulations(0);setDirectorTab(undefined);setDirectorOpen(false);setNotice('');openPainter(hero)}:undefined}
        review={frame=>{runSimulations(0);setDirectorTab(undefined);setDirectorOpen(false);showDirector(frame)}} discuss={summary=>{
        setDirectorOpen(false)
        setDirectorTab(undefined)
        runSimulations(0)
        setNotice('')
        setTab('chat')
        choosePrompt(summary)
      }} preview={next=>{
        runSimulations(0)
        setDirectorTab(undefined)
        const config=arenaWorld(next,current.title)
        setCandidate({...game,config,artwork:game.artwork?retainedArtwork(config,game.artwork):undefined,
          description:game.description===current.description?config.description:game.description})
        setPreviewReport(undefined)
        setLocalPreview(true)
        setDirectorOpen(false)
        setTab('preview')
      }}/>
    </Suspense>}
    {environmentOpen && hasEnvironment && game && <EnvironmentStudio gameTitle={game.title} stages={landscapes} spatial={spatial}
      selected={selectedStage<(landscapes?.length??current?.creative?.scenes.length??1)?selectedStage:0} prompt={text} unavailable={canGenerateEnvironment?'':!unavailable&&balance?.enabled&&few('A new environment',ceilings.environment)||reason}
      onClose={()=>setEnvironmentOpen(false)} generate={request=>void send('build',request)}/>}
    {artOpen && game && <ArtStudio game={game} prompt={text} onClose={()=>setArtOpen(false)} onFigures={()=>{setArtOpen(false);setFigure(undefined);setDesk('figures')}} onPaint={painter?()=>{setArtOpen(false);openPainter()}:undefined}
      onPreview={(artwork,assignments)=>{
        setArtOpen(false)
        if(current?.arena&&assignments){
          const arena:typeof current.arena={...current.arena,modelSlots:assignments}
          if(!Object.keys(assignments).length)delete arena.modelSlots
          setCandidate({...game,artwork,config:{...current,arena}})
        }else setCandidate({...game,artwork})
        setPreviewReport(undefined)
        setLocalPreview(false)
        setNotice('')
        setError('')
        setTab('preview')
      }}/>}
  </main>
}
