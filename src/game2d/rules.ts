import { campaignLives, stageWorld, validStages, type StageSpec } from './stages'
import {validEnvironment,type StageEnvironment} from '../game3d/environment'
import {validSpatialEnvironment,type SpatialEnvironment} from '../game3d/spatialEnvironment'
import { bindEncounter } from './encounters'
import { BUY, carried, inventory, MAX_PURCHASES, purchase, type Inventory } from './shop'
import { ACCEPT, CHAIN, questDecision, startQuest, updateQuest, validQuestHistory, type Quest } from './quests'
import { validScene3D, type Scene3D } from '../game3d/spec'
import { createMaze, stepMaze, validMazeInput, MAZE_LIMIT, packMazeInput, type MazeState } from '../game3d/maze'
import { bindDepth, depthTouch, releaseAtGate } from '../game3d/physics'
import { validCoinArt, type CoinArt } from './coinArt'

// Jotcade 2D schema 1. Renderer, server replays and provider validation share the
// same integer simulation. Only these opcodes can manipulate a running world.
export const FRAME_RATE = 30
export const MAX_TICKS = 3600
export const MAX_CAMPAIGN_TICKS = 15 * 90 * FRAME_RATE
export const MAX_WORLD_BYTES = 16384
const themes = ['space', 'garden', 'neon', 'ocean', 'dusk'] as const
const shapes = ['ship', 'rock', 'star', 'orb', 'box', 'bar', 'diamond', 'heart',
  'bolt', 'drone', 'flower', 'key', 'gate', 'hero', 'coin', 'spike'] as const
export type Theme = typeof themes[number]
export type Shape = typeof shapes[number]
type Body = {
  id: string; shape: Shape; color: string; x: number; y: number
  w: number; h: number; vx: number; vy: number
}
export type Sprite = Body & { uid: number; z?:number; d?:number; vz?:number }
import {checkProject} from '../creative/project'
import {MAX_TICKS as CREATIVE_TICKS} from '../creative/tape'
import {validArena} from '../arena/spec'
export type WorldSpec = {
  arena?:import('../arena/types').ArenaSpec
  creative?:import('../creative/types').CreativeProject
  kind: 'world'; schema: 1; title: string; description: string; instructions: string
  // Missing on classic games. This is exclusively a rendering choice.
  style?: 'smooth'
  coinArt?: CoinArt
  // Presentation only. Omit for silent games, including all original drafts.
  audio?: 'music' | 'effects' | 'both'
  // Compact layouts share the same interpreter. No client-supplied stage skips.
  stages?: StageSpec[]
  environment?:StageEnvironment // Materialized stage for standalone play and cover rendering.
  scene3d?:Scene3D
  atmosphere?:SpatialEnvironment
  shop?: true
  quests?: true
  npcChat?: true
  mapWidth?:number
  mapHeight?:number
  background: string; theme: Theme; objects: (Body & { start: boolean })[]
  variables: string[]; rules: string[]
}
export type WorldFrame = {
  maze?:MazeState
  tick: number; status: 'running' | 'won' | 'lost' | 'error'; score: number
  stage?: number; stageTick?: number; stageScore?: number; stageCount?: number
  background: string; theme: Theme; objects: Sprite[]; variables: Record<string, number>
}

const string = { type: 'string' }
const integer = { type: 'integer' }
// Use the same small transport schema for creation and editing. The interpreter
// enforces the full grammar, numeric limits and cross-references below.
const strings = { type: 'array', items: string }
function schema<T extends Record<string, unknown>>(properties: T) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }
}
const bodySchema = schema({
  id: string, shape: { ...string, enum: shapes }, color: string, x: integer, y: integer,
  w: integer, h: integer, vx: integer, vy: integer, start: { type: 'boolean' },
})
export const WORLD_SCHEMA = schema({
  kind: { ...string, enum: ['world'] }, schema: { ...integer, enum: [1] },
  title: string, description: string, instructions: string, background: string,
  theme: { ...string, enum: themes }, objects: { type: 'array', items: bodySchema },
  variables: strings, rules: strings,
})
export const RULES_GUIDE = [
  '800x480, x right y down. Title 1-60 chars, description and instructions 1-180 each. Colors #RRGGBB.',
  '1-40 object types with unique ids. start true creates one at its center x,y. false defines a spawn template.',
  'w=1..800 h=1..480. Integers. vx,vy pixels/tick -60..60. 30 ticks/sec, timeout loses at 120s.',
  'Up to 12 global variables like ["lives=3","switches=0"]. Ids and variables lowercase ASCII letters then letters/digits/underscore, max 16.',
  'Variables must not shadow fields, inputs or commands. Each variable starts in [-1000000,1000000].',
  'Up to 48 rules of syntax: id [touch id] [if expression] => command; command. Omit [] brackets.',
  'Max 320 ASCII chars and 12 commands per rule. Expressions up to 64 tokens. x -800..1600 y -480..960 initially.',
  'Each tick moves objects by velocity, then runs rules in order for every matching instance. touch selects overlapping rectangles.',
  'Integer expressions: + - * / % == != < > <= >= && || ! parentheses abs(n) sign(n). True=1 false=0.',
  'Reads: tick starts 1, score starts 0, globals, rand (0..999), count.id, x y vx vy w h age a b. a,b start 0 per instance.',
  'Only touch rules can use other.x etc. Held inputs left right up down action secondary. New presses pressLeft pressRight pressUp pressDown pressAction pressSecondary.',
  'Commands: set FIELD EXPR, add FIELD EXPR (score, globals, x y vx vy a b or other.x etc), clamp, wrap, bounce, destroy, destroy other, win, lose.',
  'spawn TYPE X,Y,VX,VY creates an instance active next tick. Destroy expired objects. Maximum 72 live.',
  'Include controls and a reachable win or lose rule. Use a separate rule per condition. Examples:',
  'ship => add x (right-left)*7; add y (down-up)*7; clamp',
  'ship touch gem => add score 1; destroy other',
  'ship if action && tick%6==0 => spawn laser x,y-18,0,-11',
  'laser touch rock => add score 1; destroy',
  'laser if y<-20 => destroy',
  'ship if score>=8 => win',
].join('\n')

const LIMIT = 1_000_000
const MAX_ACTORS = 72
const MAX_WORK = 12_000
const MAX_RUN_WORK = 800_000
const numberIn = (n:unknown, lower:number, upper:number) =>
  typeof n === 'number' && Number.isInteger(n) && n >= lower && n <= upper
const within = (n:number, min=-LIMIT, max=LIMIT) => Math.max(min, Math.min(max,n))
const identifier = /^[a-z][a-z0-9_]{0,15}$/
const color = (s:unknown) => typeof s === 'string' && /^#[a-f\d]{6}$/i.test(s)
const controls = ['left','right','up','down','action','secondary']
const inputs = new Map<string,{ bit:number; edge:boolean }>()
controls.forEach((name,i) => {
  inputs.set(name, { bit:1<<i, edge:false })
  inputs.set('press' + name[0].toUpperCase() + name.slice(1), { bit:1<<i, edge:true })
})
const lockedNames = new Set(['age','score','tick','rand','abs','sign','count','other','constructor',
  'w','h','x','y','a','b','vx','vy',...controls])
const axes = ['x','y','vx','vy','a','b'] as const
type Axis = typeof axes[number]
type Actor = Sprite & { alive: boolean; age:number; a:number; b:number; group:Group }
type Group = { body:Body; actors:Actor[]; count:number }
type Op = (world:World, self:Actor, other:Actor)=>void
type Expr = (world:World, self:Actor, other:Actor)=>number
type Rule = { group:Group; target?:Group; spatial:boolean; guard:Expr; commands:Op[]; testCost:number; actionCost:number }
export type World = Omit<WorldFrame,'objects'> & {
  objects: Actor[]; groups: Map<string,Group>; rules: Rule[]
  depth?:ReturnType<typeof bindDepth>
  campaign?:WorldSpec; heldAtGate?: number
  shop?:true; decisions:number
  npcChat?:true
  mission?:Pick<Quest,'guide'|'kind'|'goal'|'points'|'coins'>
  width:number; height:number
  next: number; random: number; pending: Actor[]; mask: number; pressed: number; remainingWork:number
}

class WorldValidationError extends Error {}
function invalid(message:string):never { throw new WorldValidationError(message) }
function assert(ok:unknown,message:string):asserts ok {
  if (!ok) invalid(message)
}
function record(value:unknown, keys:string[]):value is Record<string, unknown> {
  return !!value && typeof value==='object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key=>Object.hasOwn(value,key))
}
function label(value:unknown,max:number) {
  return typeof value==='string' && value.length<=max && !!value.trim() &&
    !/[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(value)
}
function validateShape(value:unknown):asserts value is WorldSpec {
  const keys=[...WORLD_SCHEMA.required]
  if(value && typeof value==='object' && (Object.hasOwn(value,'creative')||Object.hasOwn(value,'arena'))){
    const arena=Object.hasOwn(value,'arena')
    assert(record(value,[...keys,arena?'arena':'creative']) && value.kind==='world' && value.schema===1 &&
      label(value.title,60) && label(value.description,180) && label(value.instructions,180) &&
      color(value.background) && value.theme==='space' &&
      [value.objects,value.variables,value.rules].every(a=>Array.isArray(a)&&!a.length),'Invalid Creative game.')
    if(arena){assert(validArena(value.arena),'Check the arena modules.');return}
    const [error]=checkProject(value.creative)
    assert(!error,error)
    return
  }
  if (value && typeof value==='object') {
    if(Object.hasOwn(value,'style'))keys.push('style')
    if(Object.hasOwn(value,'coinArt'))keys.push('coinArt')
    if(Object.hasOwn(value,'audio'))keys.push('audio')
    if(Object.hasOwn(value,'stages'))keys.push('stages')
    if(Object.hasOwn(value,'environment'))keys.push('environment')
    if(Object.hasOwn(value,'scene3d'))keys.push('scene3d')
    if(Object.hasOwn(value,'atmosphere'))keys.push('atmosphere')
    if(Object.hasOwn(value,'shop'))keys.push('shop')
    if(Object.hasOwn(value,'quests'))keys.push('quests')
    if(Object.hasOwn(value,'npcChat'))keys.push('npcChat')
    if(Object.hasOwn(value,'mapWidth'))keys.push('mapWidth','mapHeight')
  }
  assert(record(value,keys) && value.kind==='world' && value.schema===1 &&
    (!Object.hasOwn(value,'style') || value.style==='smooth') &&
    (!Object.hasOwn(value,'audio') || value.audio==='music' || value.audio==='effects' || value.audio==='both'),
    'Unknown 2D game format.')
  assert(!Object.hasOwn(value,'coinArt') || validCoinArt(value.coinArt),
    'Coin art needs three hex colors and a 12 by 12 grid using dots and digits 1–3 with at least eight painted cells.')
  assert(label(value.title,60) && label(value.description,180) && label(value.instructions,180),
    'Use a short title, description and instructions in plain text.')
  const spatial=Object.hasOwn(value,'scene3d')
  assert(!Object.hasOwn(value,'atmosphere') || (spatial && validScene3D(value.scene3d) && value.scene3d.route==='maze' && validSpatialEnvironment(value.atmosphere)), 'Check the maze scenery.')
  assert(!Object.hasOwn(value,'stages') || validStages(value.stages),'Check the stage layouts, objectives and time limits.')
  assert(spatial || !(value.stages as StageSpec[]|undefined)?.some(s=>s.environment),'Custom environments require a 3D platform adventure.')
  const large=Object.hasOwn(value,'mapWidth')
  assert(!Object.hasOwn(value,'environment') || (spatial && large && validEnvironment(value.environment)), 'Check the stage environment.')
  if(spatial && validScene3D(value.scene3d) && value.scene3d.route==='maze'){
    // This engine has its own bounded simulator. No platform scripts, stage
    // lists or caller-provided collision geometry can run alongside it.
    assert(!large && ['stages','shop','quests','npcChat','coinArt','style'].every(k=>!Object.hasOwn(value,k)) &&
      color(value.background) && themes.includes(value.theme as Theme) &&
      [value.objects,value.variables,value.rules].every(a=>Array.isArray(a) && a.length===0),
      'A bunker maze uses only its scene settings and built-in FPS controls.')
    return
  }
  assert(!spatial || (validScene3D(value.scene3d) && (large || !!(value.stages as StageSpec[]|undefined)?.[0]?.world)),
    '3D adventures require a valid scene and scrolling platform stages.')
  assert(!Object.hasOwn(value,'shop') || (value.shop===true && (large || !!(value.stages as StageSpec[]|undefined)?.[0]?.world)),
    'The coin shop needs a scrolling platform campaign.')
  assert(!Object.hasOwn(value,'quests') || (value.quests===true && (large || !!(value.stages as StageSpec[]|undefined)?.[0]?.world)),
    'The quest log needs a scrolling platform campaign.')
  assert(!Object.hasOwn(value,'npcChat') || (value.npcChat===true && value.quests===true),
    'Guide conversations require quests.')
  assert(!large || (!value.stages && numberIn(value.mapWidth,801,4200) && numberIn(value.mapHeight,480,1100)), 'Check map dimensions.')
  assert(color(value.background) && themes.includes(value.theme as Theme), 'Use a valid theme and a six-digit background color.')
  assert(Array.isArray(value.objects) && value.objects.length>=1 && value.objects.length<=(large?MAX_ACTORS:40),
    large?'Use 1 to 72 object types.':'Use 1 to 40 object types.')
  for (const body of value.objects) {
    assert(record(body, bodySchema.required) && typeof body.id==='string' && identifier.test(body.id) &&
      typeof body.start==='boolean' && shapes.includes(body.shape as Shape) && color(body.color),
      'Check each object’s name, start flag, shape and color.')
    assert(numberIn(body.w,1,800) && numberIn(body.h,1,480) && numberIn(body.x,-800,800+Number(value.mapWidth??800)) &&
      numberIn(body.y,-480,480+Number(value.mapHeight??480)) && numberIn(body.vx,-60,60) && numberIn(body.vy,-60,60),
      'Use whole numbers within the limits for object size, position and speed.')
  }
  assert(Array.isArray(value.variables) && value.variables.length<=12, 'Use up to 12 variables.')
  for (const v of value.variables) assert(typeof v==='string' && v.length<=40, 'Use short variable declarations.')
  assert(Array.isArray(value.rules) && value.rules.length>=1 && value.rules.length<=(large?80:48), large?'Use 1 to 80 rules.':'Use 1 to 48 rules.')
  for (const line of value.rules) assert(typeof line==='string' && /^[ -~]{1,320}$/.test(line), 'Use short, single-line rules.')
  // The Studio layer is validated independently with its own size budget.
  const core=spatial && validScene3D(value.scene3d) && value.scene3d.studio ?
    {...value,scene3d:{...value.scene3d,studio:undefined}}:value
  assert(new TextEncoder().encode(JSON.stringify(core)).byteLength <= MAX_WORLD_BYTES, 'This game is too large. Use fewer objects or rules.')
}

// Parse infix expressions into a bounded tree of pure numeric operations.
// Lookups bind to explicit simulation fields at compile time. There is no
// property navigation, host function lookup, recursion or generated source.
const operators = new Map<string,[number,(x:number,y:number)=>number]>([
  ['||',[1,(a,b)=>Number(!!a||!!b)]], ['&&',[2,(a,b)=>Number(!!a&&!!b)]],
  ['==',[3,(a,b)=>Number(a===b)]], ['!=',[3,(a,b)=>Number(a!==b)]],
  ['<',[4,(a,b)=>Number(a<b)]], ['>',[4,(a,b)=>Number(a>b)]],
  ['<=',[4,(a,b)=>Number(a<=b)]], ['>=',[4,(a,b)=>Number(a>=b)]],
  ['+',[5,(a,b)=>within(a+b)]], ['-',[5,(a,b)=>within(a-b)]],
  ['*',[6,(a,b)=>within(a*b)]], ['/',[6,(a,b)=>b?Math.trunc(a/b):0]], ['%',[6,(a,b)=>b?a%b:0]],
])
function groupOf(world:World,name:string) {
  return world.groups.get(name) ?? invalid('Reference to an unknown object type.')
}
function axis(name:string):name is Axis { return axes.includes(name as Axis) }
function reference(token:string, world:World, touch:boolean):Expr {
  if (/^\d+$/.test(token)) {
    const n=Number(token)
    assert(n<=LIMIT, 'Choose a smaller value.')
    return ()=>n
  }
  const input=inputs.get(token)
  if (input) return w=>Number(!!((input.edge?w.pressed:w.mask)&input.bit))
  if (token==='tick'||token==='score') return w=>w[token]
  if (token==='rand') return w=>{
    w.random=(Math.imul(w.random,1664525)+1013904223)>>>0
    return (w.random>>>8)%1000
  }
  if (Object.hasOwn(world.variables,token)) return w=>w.variables[token]
  if (token.startsWith('count.')) {
    const group=groupOf(world,token.slice(6))
    return ()=>group.count
  }
  const other=token.startsWith('other.')
  if (other && !touch) invalid('Use other only in a touch rule.')
  const key=other ? token.slice(6) : token
  assert(axis(key) || key==='w' || key==='h' || key==='age', 'Unknown field or variable in expression.')
  return (_,self,partner)=>(other?partner:self)[key]
}

function expression(source:string,world:World,touch:boolean,budget:{ cost:number; input:boolean }):Expr {
  const tokens=source.match(/[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-z][a-z0-9_]*)?|\d+|==|!=|<=|>=|&&|\|\||\S/g) ?? []
  assert(tokens.length>0 && tokens.length<=64, 'Use a shorter expression.')
  budget.cost+=tokens.length
  let pos=0
  function parse(min:number,depth:number): Expr {
    if (depth>12 || pos>=tokens.length) invalid('Incomplete or deeply nested expression.')
    const token=tokens[pos++]
    let left: Expr
    if (token==='(' || token==='abs' || token==='sign') {
      if (token!=='(' && tokens[pos++]!=='(') invalid('Use parentheses around the argument.')
      const inner=parse(0,depth+1)
      if (tokens[pos++]!==')') invalid('Missing closing parenthesis.')
      left=token==='(' ? inner : token==='abs' ? (...args)=>Math.abs(inner(...args)) : (...args)=>Math.sign(inner(...args))
    } else if (token==='-'||token==='!') {
      const right=parse(7,depth+1)
      left=token==='-' ? (...args)=>-right(...args) : (...args)=>Number(!right(...args))
    } else {
      if (inputs.has(token)) budget.input=true
      left=reference(token,world,touch)
    }
    for (;;) {
      const op=operators.get(tokens[pos])
      if (!op || op[0]<min) return left
      pos++
      const a:Expr=left
      const b=parse(op[0]+1,depth+1)
      const combine=op[1]
      left=(w,s,o)=>combine(a(w,s,o),b(w,s,o))
    }
  }
  const evaluate=parse(0,0)
  assert(pos===tokens.length, 'Unexpected expression token.')
  return evaluate
}

function instance(w:World, group:Group, x=group.body.x, y=group.body.y, vx=group.body.vx, vy=group.body.vy): Actor {
  return { ...group.body, x, y, vx:within(vx,-60,60), vy:within(vy,-60,60),
    uid:++w.next, a:0, b:0, age:0, alive:true, group }
}
function destroy(actor:Actor) {
  if (actor.alive) {
    actor.alive=false
    actor.group.count--
  }
}

type Flags = { input:boolean; finish:boolean; cost:number }
function command(source:string, world:World, touch:boolean, flags:Flags):Op {
  flags.cost++
  if (source==='win'||source==='lose') {
    flags.finish=true
    return w=>{w.status=source==='win'?'won':'lost'}
  }
  if (source==='destroy') return (_,s)=>destroy(s)
  if (source==='destroy other' && touch) return (_,s,o)=>destroy(o)
  if (source==='wrap') return (w,s)=>{
    s.x=((s.x%w.width)+w.width)%w.width
    s.y=((s.y%w.height)+w.height)%w.height
  }
  if (source==='clamp'||source==='bounce') return (w,s)=>{
    const width=Math.ceil(s.w/2), height=Math.ceil(s.h/2)
    const x=within(s.x,width,w.width-width), y=within(s.y,height,w.height-height)
    if (source==='bounce') {
      if (x!==s.x) s.vx=-s.vx
      if (y!==s.y) s.vy=-s.vy
    }
    s.x=x
    s.y=y
  }
  const spawn=/^spawn +([a-z][a-z0-9_]*)(?: +(.+))?$/.exec(source)
  if (spawn) {
    const group=groupOf(world,spawn[1])
    const params=spawn[2]?.split(',').map(s=>expression(s,world,touch,flags))
    assert(!params || params.length===4, 'Use spawn with a name and x,y,vx,vy.')
    flags.cost+=8
    return (w,s,o)=>{
      if (w.objects.length+w.pending.length>=MAX_ACTORS) return
      w.pending.push(params ? instance(w,group,params[0](w,s,o),params[1](w,s,o),params[2](w,s,o),params[3](w,s,o))
        : instance(w,group))
    }
  }
  const write=/^(set|add) +(\S+) +(.+)$/.exec(source)
  assert(write, 'Unknown command.')
  const add=write[1]==='add'
  const field=write[2]
  const expr=expression(write[3],world,touch,flags)
  if (field==='score') return (w,s,o)=>{w.score=within((add?w.score:0)+expr(w,s,o),0)}
  if (Object.hasOwn(world.variables,field)) return (w,s,o)=>{
    w.variables[field]=within((add?w.variables[field]:0)+expr(w,s,o))
  }
  const other=field.startsWith('other.')
  const key=other?field.slice(6):field
  assert((!other||touch) && axis(key), 'Unknown or read-only field.')
  const limit=key==='vx'||key==='vy'?60:LIMIT
  return (w,s,o)=>{
    const actor=other?o:s
    actor[key]=within((add?actor[key]:0)+expr(w,s,o),-limit,limit)
  }
}

function rule(source:string,w:World,flags:Flags):Rule {
  // A single bounded operation for the scrolling platformer. Only binds
  // fixed, already validated actors. Lift and patrol work is charged per tick.
  if(source==='hero => encounter'){
    const group=groupOf(w,'hero')
    const encounter=bindEncounter(w,destroy)
    assert(encounter,'Invalid scrolling encounter.')
    return {group,spatial:false,guard:()=>1,commands:[encounter.update],testCost:1,actionCost:encounter.cost}
  }
  const parts=source.split('=>')
  assert(parts.length===2, 'Use one => in each rule.')
  const head=/^([a-z][a-z0-9_]*)(?: +touch +([a-z][a-z0-9_]*))?(?: +if +(.+))?$/.exec(parts[0].trim())
  assert(head, 'Expected object, optional touch and optional if condition.')
  const group=groupOf(w,head[1])
  const target=head[2]?groupOf(w,head[2]):undefined
  flags.cost=1
  const guard=head[3]?expression(head[3],w,!!target,flags):()=>1
  const testCost=flags.cost
  const list=parts[1].trim().replace(/;$/,'').split(';')
  assert(list.length<=12, 'Use up to 12 commands per rule.')
  const commands=list.map(text=>command(text.trim(),w,!!target,flags))
  // A contact can move either participant before the next pair is checked.
  // Such rules must keep the original ordered, live scan.
  const spatial=!!target && !list.some(c=>/^(?:wrap|clamp|bounce|(?:set|add) +(?:other\.)?[xy])\b/.test(c.trim()))
  return { group,target,spatial,guard,commands,testCost,actionCost:flags.cost-testCost }
}

function activate(w:World,actor:Actor) {
  actor.group.actors.push(actor)
  actor.group.count++
  w.objects.push(actor)
}

export function createWorld(spec:WorldSpec):World {
  const template=compileWorld(spec)
  if(!spec.stages)return template
  // All compact layouts have passed validation. Only the active level
  // needs actors and compiled commands. Future stages contain no user code.
  return enterStage(spec,0,0,campaignLives(spec),0,0)
}

function enterStage(spec:WorldSpec,index:number,score:number,lives:number,tick:number,heldAtGate:number,bag?:Inventory,journal=0,questHistory=0,chainJournal=0):World {
  const scene=compileWorld(stageWorld(spec,index))
  scene.variables.lives=lives
  if(scene.mission)scene.variables.journal=journal
  if(scene.npcChat)Object.assign(scene.variables,{questHistory,chainJournal})
  if(scene.shop && bag){
    Object.assign(scene.variables,carried(bag))
    scene.variables.air+=bag.boots
  }
  return Object.assign(scene,{campaign:spec,stage:index+1,stageTick:0,stageScore:0,score,tick,heldAtGate})
}

// For replay from a server-verified gate crossing, never a client assertion.
export function restoreStage(spec:WorldSpec,index:number,score:number,lives:number,tick:number,heldAtGate:number,bag?:Inventory,journal?:number,questHistory?:number,chainJournal=0):World {
  compileWorld(spec)
  if(spec.quests)assert(numberIn(journal,0,2**index-1),'Invalid quest boundary.')
  if(spec.npcChat)assert(validQuestHistory(questHistory,index) && numberIn(chainJournal,0,2**index-1),'Invalid quest history.')
  if(spec.shop)assert(bag && bag.lives===lives && numberIn(bag.wallet,0,(spec.npcChat?38:spec.quests?28:23)*index) && numberIn(bag.guard,0,1) &&
    numberIn(bag.boots,0,1) && numberIn(bag.pull,0,2) && numberIn(bag.hearts,0,3),'Invalid shop boundary.')
  assert(spec.stages && numberIn(index,0,spec.stages.length-1) && numberIn(score,0,LIMIT) &&
    numberIn(lives,1,Math.min(99,campaignLives(spec)+(spec.shop?bag!.hearts:0))) &&
    numberIn(tick,0,inputLimit(spec)) && numberIn(heldAtGate,0,63),'Invalid stage boundary.')
  return enterStage(spec,index,score,lives,tick,heldAtGate,bag,journal,questHistory,chainJournal)
}

function compileWorld(spec:WorldSpec):World {
  validateShape(spec)
  const w:World = {
    ...(spec.shop && spec.mapWidth ? {shop:true as const}:{}),decisions:0,
    ...(spec.npcChat && spec.mapWidth ? {npcChat:true as const}:{}),
    width:spec.mapWidth??800,height:spec.mapHeight??480,
    tick:0,status:'running',score:0,next:0,mask:0,pressed:0,random:42,
    background:spec.background,theme:spec.theme,objects:[],pending:[],
    groups:new Map(),rules:[],variables:Object.create(null),remainingWork:MAX_RUN_WORK,
  }
  if(spec.scene3d?.maze){
    w.maze=createMaze(spec.scene3d.maze,spec.scene3d.seed)
    return w
  }
  if(w.shop)Object.assign(w.variables,carried(inventory(w.variables)))
  for (const declaration of spec.variables) {
    const match=/^([a-z][a-z0-9_]{0,15}) *= *(-?\d+)$/.exec(declaration.trim())
    assert(match && numberIn(Number(match[2]),-LIMIT,LIMIT) && !lockedNames.has(match[1]) &&
      !Object.hasOwn(w.variables,match[1]), 'Use unique variables like lives=3. Avoid input and field names.')
    w.variables[match[1]]=Number(match[2])
  }
  for (const {start,...body} of spec.objects) {
    assert(!w.groups.has(body.id),'Use a unique name for each object type.')
    const group:Group={body,actors:[],count:0}
    w.groups.set(body.id,group)
    if (start) activate(w,instance(w,group))
  }
  assert(w.objects.some(o=>o.x>=0 && o.x<=w.width && o.y>=0 && o.y<=w.height), 'Start with a visible object.')
  if(spec.quests && spec.mapWidth){
    assert(numberIn(w.variables.mission,1,15) && w.variables.region===Math.ceil(w.variables.mission/5) &&
      numberIn(w.variables.checkpoint,0,2) && numberIn(w.variables.collected,0,23),'Invalid quest stage.')
    startQuest(w)
  }
  if(spec.scene3d && spec.mapWidth){
    w.depth=bindDepth(w,spec.scene3d)
    assert(w.depth,'Check the 3D route and actors.')
  }
  const flags={input:false,finish:false,cost:0}
  w.rules=spec.rules.map((text,index)=>{
    try { return rule(text,w,flags) }
    catch (err) { return invalid('Rule '+(index+1)+'. '+(err instanceof WorldValidationError ? err.message:'Check rule syntax.')) }
  })
  assert(flags.input && flags.finish, 'Add player controls and a win or lose condition.')
  return w
}

function compact(actors:Actor[]) {
  let index=0
  for (const a of actors) if (a.alive) actors[index++]=a
  actors.length=index
}

function overlap(a:Actor,b:Actor) {
  return Math.abs(a.x-b.x)*2 < a.w+b.w && Math.abs(a.y-b.y)*2 < a.h+b.h && depthTouch(a,b)
}

// No events enqueue more work during a tick. Spawns are activated only at
// its end. A ceiling on pair tests and expression tokens bounds dense scenes.
export function tickWorld(w:World,mask:number) {
  if(w.status!=='running')return
  if(w.maze){
    if(!validMazeInput(mask)){w.status='error';return}
    stepMaze(w.maze,mask)
    w.tick=w.maze.tick
    w.score=w.maze.score
    w.status=w.maze.status==='playing'?'running':w.maze.status
    return
  }
  // A purchase or quest decision takes no game time. Accepting a chain
  // commits all three tape symbols at once.
  // No jump edge, enemy motion, timer or cooldown changes while paused.
  if(mask>=BUY){
    if(!Number.isInteger(mask) || !(mask>=ACCEPT?questDecision(w,mask):w.shop && purchase(w.variables,mask))){
      w.status='error'
      return
    }
    const symbols=mask>=CHAIN?3:1
    w.decisions+=symbols
    w.tick+=symbols
    return
  }
  if(!w.campaign){
    const skipped=w.decisions
    w.tick-=skipped
    tickScene(w,mask)
    w.tick+=skipped
    if(w.mission)updateQuest(w)
    return
  }
  // A player may still be steering into the previous gate. Only release
  // inputs held at the crossing, so a fresh tap works immediately. Replay
  // applies this same rule to the original keyboard or touch input tape.
  if(!numberIn(mask,0,63)){w.status='error';return}
  if(w.heldAtGate) {
    if(w.depth){
      const released=releaseAtGate(w.heldAtGate,mask)
      w.heldAtGate=released.held
      mask=released.mask
    }else{
      w.heldAtGate &= mask
      mask &= ~w.heldAtGate
    }
  }
  // The tape and displayed score are global. The rules of a level see its
  // own clock and points, just as they do when previewed in isolation.
  const tickOffset=w.tick-w.stageTick!,scoreOffset=w.score-w.stageScore!
  w.tick=w.stageTick!
  w.score=w.stageScore!
  tickScene(w,mask)
  w.stageTick=w.tick
  w.stageScore=w.score
  w.tick+=tickOffset
  w.score+=scoreOffset
  if(w.mission)updateQuest(w)
  if(!won(w) || w.stage!>=w.campaign.stages!.length)return
  Object.assign(w,enterStage(w.campaign,w.stage!,w.score,w.variables.lives,w.tick,mask,
    w.shop?inventory(w.variables):undefined,w.variables.journal,w.variables.questHistory,w.variables.chainJournal))
}

function won(w:World){return w.status==='won'}

// Bodies in each group have identical immutable dimensions. Index the
// rectangle of possible source centres in at most four cells per target.
// Each bucket preserves spawn order, including for same-group contacts.
function contactGrid(s:Group,t:Group) {
  const dx=(s.body.w+t.body.w)/2,dy=(s.body.h+t.body.h)/2
  const width=Math.max(64,dx*2),height=Math.max(64,dy*2)
  const cells=new Map<number,Actor[]>()
  for(const o of t.actors){
    if(!o.alive)continue
    const right=Math.floor((o.x+dx)/width),bottom=Math.floor((o.y+dy)/height)
    for(let y=Math.floor((o.y-dy)/height);y<=bottom;y++){
      for(let x=Math.floor((o.x-dx)/width);x<=right;x++){
        const key=y*65536+x,cell=cells.get(key)
        if(cell)cell.push(o)
        else cells.set(key,[o])
      }
    }
  }
  const empty:Actor[]=[]
  return (a:Actor)=>cells.get(Math.floor(a.y/height)*65536+Math.floor(a.x/width))??empty
}

function tickScene(w:World,mask:number) {
  if (w.status!=='running') return
  if (!numberIn(mask,0,63)) {w.status='error'; return}
  if(w.depth)mask=w.depth.move(w,mask)
  w.pressed=mask & ~w.mask
  w.mask=mask
  w.tick++
  for (const actor of w.objects) {
    actor.age++
    actor.x=within(actor.x+actor.vx)
    actor.y=within(actor.y+actor.vy)
    if(actor.vz && actor.id!=='hero')actor.z!+=actor.vz
  }
  const budget=Math.min(MAX_WORK,w.remainingWork)
  let work=budget-w.objects.length
  if (work<0) { w.status='error'; return }
  rules: for (const r of w.rules) {
    let nearby:ReturnType<typeof contactGrid>|undefined
    if(r.spatial && r.target && r.group.actors.length>=6 && r.target.actors.length>=8){
      work-=4*r.target.actors.length+r.group.actors.length
      if(work<0){w.status='error';break}
      nearby=contactGrid(r.group,r.target)
    }
    for (const s of r.group.actors) {
      if (!s.alive) continue
      if (!r.target) {
        work-=r.testCost
        if (work<0) {w.status='error'; break rules}
        if (!r.guard(w,s,s)) continue
        work-=r.actionCost
        if (work<0) {w.status='error'; break rules}
        for (const op of r.commands) {
          op(w,s,s)
          if (w.status!=='running') break rules
        }
      } else {
        for (const o of nearby?nearby(s):r.target.actors) {
          if (!s.alive) break
          if (--work<0) {w.status='error'; break rules}
          if (!o.alive || s===o || !overlap(s,o)) continue
          work-=r.testCost
          if (work<0) {w.status='error'; break rules}
          if (!r.guard(w,s,o)) continue
          work-=r.actionCost
          if (work<0) {w.status='error'; break rules}
          for (const op of r.commands) {
            op(w,s,o)
            if (w.status!=='running') break rules
          }
        }
      }
    }
  }
  w.remainingWork-=budget-work
  for (const g of w.groups.values()) if (g.count!==g.actors.length) compact(g.actors)
  compact(w.objects)
  for (const actor of w.pending) activate(w,actor)
  w.pending.length=0
  w.depth?.finish()
  if (w.status==='running' && (w.tick>=MAX_TICKS || !w.objects.length)) w.status='lost'
}

export function frame(w:World):WorldFrame {
  return {tick:w.tick,status:w.status,score:w.score,background:w.background,theme:w.theme,
    ...(w.maze ? {maze:w.maze}:{}),
    ...(w.stage ? {stage:w.stage,stageTick:w.stageTick,stageScore:w.stageScore,stageCount:w.campaign!.stages!.length}:{}),
    ...(!w.stage && (w.shop || w.mission) ? {stageTick:w.tick-w.decisions}:{}),
    variables:{...w.variables},objects:w.objects.map(({id,uid,shape,color,x,y,w,h,vx,vy,z,d,vz})=>
      ({id,uid,shape,color,x,y,w,h,vx,vy,...(z===undefined?{}:{z,d,vz})}))}
}

export function validateWorld(value:unknown):string|null {
  try {
    if(value && typeof value==='object' && (Object.hasOwn(value,'creative')||Object.hasOwn(value,'arena')))validateShape(value)
    else createWorld(value as WorldSpec)
    return null
  }
  catch (err) { return err instanceof WorldValidationError ? err.message : 'Check the game rules.' }
}

export function isWorldSpec(value:unknown):value is WorldSpec { return validateWorld(value)===null }

// HUD only. A plain tick deadline is guaranteed to run only if its actor
// starts in the world and no command can remove it, even conditionally.
export function timeLimitTicks(spec:WorldSpec):number {
  if(spec.scene3d?.maze)return MAZE_LIMIT
  if(spec.stages)return spec.stages.reduce((n,level)=>n+level.seconds*FRAME_RATE,0)
  const persistent=new Set(spec.objects.filter(o=>o.start).map(o=>o.id))
  for (const line of spec.rules) {
    const [head,body='']=line.split('=>')
    const [actor,contact,target]=head.trim().split(/ +/)
    for (const command of body.split(';')) {
      if (command.trim()==='destroy') persistent.delete(actor)
      if (contact==='touch' && command.trim()==='destroy other') persistent.delete(target)
    }
  }
  let limit=MAX_TICKS
  for (const line of spec.rules) {
    const deadline=/^([a-z][a-z0-9_]*) +if +tick *>= *(\d+) *=> *lose *;?$/.exec(line.trim())
    if (deadline && persistent.has(deadline[1]) && Number(deadline[2])>0) {
      limit=Math.min(limit,Number(deadline[2]))
    }
  }
  return limit
}

export function inputLimit(spec:WorldSpec){
  if(spec.creative)return CREATIVE_TICKS
  if(spec.scene3d?.maze)return MAZE_LIMIT
  // Each chain uses three accept symbols and up to three claims per stage.
  // Bonus coins can fund extra four-coin purchases.
  const claims=spec.npcChat?45:spec.quests?15:0
  return (spec.stages?Math.min(timeLimitTicks(spec),MAX_CAMPAIGN_TICKS):MAX_TICKS)+
    (spec.shop?MAX_PURCHASES+Math.ceil(5*claims/4):0)+2*claims
}

// A smoke check catches broken startup and excessive workloads. Success is
// never a claim that every possible combination of mechanics can be won.
export function checkWorld(spec:WorldSpec):{ok:boolean;reason?:string} {
  try {
    if(spec.creative||spec.arena){validateShape(spec);return {ok:true}}
    const w=createWorld(spec)
    for (let i=0;i<90 && w.status==='running';i++) {
      tickWorld(w,w.maze ? packMazeInput(1,0,i>30?2:0,0,i===5,false) : [0,18,24,1,4,32][Math.floor(i/15)])
    }
    if (w.status==='error') return {ok:false,reason:'Too much work in a single frame. Reduce spawns or collisions.'}
    if (w.tick<2) return {ok:false,reason:'This game ends before the player can act.'}
    return {ok:true}
  } catch (err) {
    return {ok:false,reason:err instanceof Error ? err.message : 'Check the game rules.'}
  }
}
