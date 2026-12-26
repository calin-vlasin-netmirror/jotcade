import {parse} from 'acorn'
import type {CreativeProject} from '../src/creative/types'
import {moduleId} from '../src/creative/free/modules'
import {providerInteractionSchema,interactionGuide,providerInteraction,readProviderInteraction,type Interaction} from './creativeInteractions'
import {PreviewError} from './openai'

// An authoring format only. Games run with the normal interpreter, rollback,
// export and replay paths. No second runtime or arbitrary JS execution.
const id={type:'string',pattern:'^[a-z][a-z0-9_]{0,23}$'}
const list=(items:object,maxItems:number)=>({type:'array',items,maxItems})
const shape=(properties:Record<string,unknown>)=>({
  type:'object',properties,required:Object.keys(properties),additionalProperties:false,
})
const limit=12
// The same seven held keys and '+' notation as the replay tape. Edges,
// pointer actions and unconditioned updates remain single triggers.
const hold='(up|down|left|right|a|b|c)'
const triggerPattern='^(always|press(A|B|C|Up|Down|Left|Right)|tap|click|'+hold+'(\\+'+hold+'){0,6})$'
const trigger=new RegExp(triggerPattern)
const effectLines={...list({type:'string'},500),minItems:1}
const rule=shape({
  on:{type:'string',pattern:triggerPattern},when:{type:'string'},ticks:{type:'integer',minimum:1,maximum:54000},then:effectLines,
})
export const compositionSchema={anyOf:[{type:'null'},shape({
  systems:list(shape({id,label:{type:'string',pattern:'^[^<>]{1,96}$'},dependsOn:list(id,limit-1),update:rule}),limit),
  remove:list(id,limit),
  tests:{...list(providerInteractionSchema,4),minItems:1},
})]}

// For a clearly specified discrete keyboard objective the builder can
// only assert observable results with the stated buttons. Keep the full
// interpreter, existing saved checks and all creator-authored routes intact.
export function pressSchema(commands:string[],score:number,orderedCode=false){
  const keys=[...new Set(commands.flatMap(c=>[c,...c.split('+')]))].filter(key=>key!=='wait')
  // A native sequence already consumes the code keys. Expose those
  // buttons in replays but avoid a second set of competing press handlers.
  const handlers=orderedCode?commands.slice(-1):keys
  const triggers=handlers.map(key=>key.includes('+')?key:'press'+key[0].toUpperCase()+key.slice(1))
  const edgeRule=shape({...rule.properties,on:{type:'string',enum:['always',...triggers]},ticks:{type:'integer',enum:[1]}})
  const tests=shape({
    actions:{type:'array',minItems:1,maxItems:16,items:{type:'string',enum:[...keys,'wait']}},
    field:{type:'string',enum:['won','running','lost','score']},
    op:{type:'string',enum:['eq']},value:{type:'integer',enum:[...new Set([0,1,score])]},
  })
  const [empty,program]=compositionSchema.anyOf
  if(!('properties' in program))throw Error('Missing program schema')
  return {anyOf:[empty,shape({...program.properties,
    systems:list(shape({id,label:{type:'string',pattern:'^[^<>]{1,96}$'},dependsOn:list(id,limit-1),update:edgeRule}),orderedCode?limit-1:limit),
    tests:{...list(tests,4),minItems:2},
  }),...(orderedCode?[shape({kind:{type:'string',enum:['confirmCode']}})]:[])]}
}
export const compositionGuide=[
  'For every NEW program return composition, not null. For a composed edit keep composition. Null is for refusals, compact course data or edits to legacy non-composed code.',
  'Break the requested mechanics into 2-6 independently editable systems (up to 12). No genre menu. Name each with a unique lowercase id (avoid init, update, draw, title, memory, modules, version, result, format, scripts, scenes, prototype, constructor and objective) and plain label under 70 characters with no comparison symbols describing what it DOES. Each system.update defines a trigger and its effects. No function wrapper. It becomes a function module run automatically once per tick. Never call it yourself or put it in modules.',
  'update is {on,when,ticks,then}. on: pressA/pressB/pressC for separate presses, up/down/left/right or a/b/c for held keys, tap for pointer press, always for a condition. Join SIMULTANEOUS held keys with +, e.g. on:"up+b",ticks:12,when:"true". Test ["up+b 12"] for completion, ["up 12"] and ["up+b 11","up","up+b"] for blocked attempts. Never replace a required combination by one key in a success test. when is one pure expression like "s.open && tick<s.until". then contains effects. Never recheck the trigger in then. For movement, AI or simulation use on:always when:"true" ticks:1. For one press use on:pressA ticks:1.',
  'For "hold for N seconds" set on to the continuous key or combination, ticks:30*N as an integer, when to the prerequisite and then to completion (including score and win). No extra delays or distance checks. The engine counts each qualifying tick, fires once at the exact threshold and resets if ANY key or condition drops. Never recompute time or progress from position. For ticks>1 initialize s.held_ID=0 in init (ID = system id) and use only for drawing progress.',
  'Use init for all starting data, draw for the entire scene and feedback. The top-level update runs AFTER the systems, e.g. victory or score, or []. Use modules only for extra named helper functions. Use i.pressA, i.pressB, i.pressC for separate presses. One key held for N ticks never counts as N presses. Share state through s, actions through i. For instantaneous signals use emitEvent and eventValue. Locals belong to one system. No initialization inside update.',
  'dependsOn is a list of producer system ids whose outputs are needed first this tick. No cycles. Feedback loops use previous-tick state. Connect the systems in actual gameplay. Each resolved interaction must affect controls, cost, progress or consequences and be visible to the player. Use resource, exchange, ready, cooldown and once when appropriate.',
  'For timed rules count whole ticks, e.g. set the expiry to tick+durationTicks and use tick<expiry. One second of held input is 30 updates. Prefer integer tick counters over repeated fractional addition. Decide exactly when on the triggering tick you change counters. Test observable outcomes such as won or score after the complete input sequence, and the same outcome when a prerequisite is missing. For intermediate checks assert stable state, never a guessed countdown or a transient event. One action string like "a 3" is a hold, not three presses.',
  'On edits emit only changed systems with the same id and complete body. Use remove only when explicitly requested. Use ["a","wait","a"] for two presses. A blank update keeps the prior tail. Preserve tests unless controls change.',
  'The engine stage starts at 1 and changes only via stage(n). Only assert a stage number if the creator requested a level transition and the simulated inputs trigger it. Waves, scenery changes, time, s.stage and development steps do not advance stage. For a single course test a real player action and its effect or victory. Never guess when an idle player will advance.',
  'For a NEW game, remove must be []. Use [] for modules when no separate helpers are needed. Ensure every dependency refers to a valid system id. In 3D games distinguish ticks from seconds (one second is 30 ticks). Provide 1-4 deterministic tests for the composition, especially inputs that cause multiple rules to interact and a blocked action before its prerequisite. Use exact reachable values, not estimates. Prefer short action transitions from spawn, no unrequested timing demands. Do not change the game to satisfy a guessed path. Keep facts enforced by tests on repairs. '+interactionGuide,
].join('\n')

type Mechanic={id:string;label:string;dependsOn:string[]}
type System=Mechanic & {update:string[]}
type Composition={systems:System[];tests:Interaction[]}
const prefix='// @jotcade-composition-v1 '
const start=(id:string)=>'function step_'+id+'(){\n'
const calls=(systems:Mechanic[])=>systems.map(m=>'step_'+m.id+'();').join('\n')
function bad(msg:string):never{throw new PreviewError(422,'Composition: '+msg,'rules')}
function record(v:unknown):v is Record<string,unknown>{return !!v&&typeof v==='object'&&!Array.isArray(v)}
function readId(value:unknown){
  if(!moduleId(value))bad('Use a distinct lowercase system id of 1-24 characters.')
  return value
}
// Short input rules lower to regular project code. Count eligible frames
// rather than distance or fractional seconds so replay and saves agree.
function ruleLines(key:string,rule:Record<string,unknown>){
  const {on,when,ticks,then}=rule
  if(typeof on!=='string'||!trigger.test(on)||typeof when!=='string'||!when.trim()||when.length>512||
    typeof ticks!=='number'||!Number.isInteger(ticks)||ticks<1||ticks>54000||
    !Array.isArray(then)||!then.length||then.length>500||then.some(line=>typeof line!=='string')||
    Object.keys(rule).length!==4)bad('Check syntax of the trigger rule for '+key+'.')
  const keys=on.split('+')
  if(new Set(keys).size!==keys.length)bad('Check syntax of the trigger rule for '+key+'. Use each simultaneous key once.')
  if(ticks>1&&(on.startsWith('press')||on==='tap'))bad('Check syntax of the hold for '+key+'. Use a continuous button or always, not a press.')
  if(on==='always'&&ticks===1&&when.trim()==='true')return then
  const active=(on==='always'?'':keys.map(k=>'i.'+k+'&&').join(''))+'('+when+')'
  const held='s.held_'+key
  const lines=ticks===1?['if('+active+'){',...then,'}']:[
    'if('+active+'){',
    held+'=min('+ticks+'+1,('+held+'||0)+1);',
    'if('+held+'==='+ticks+'){',...then,'}',
    '}else{'+held+'=0;}',
  ]
  // A condition cannot break out of the guard and append more statements.
  try{
    const effects='function effects(){\n'+then.join('\n')+'\n}'
    const body=parse(effects,{ecmaVersion:2022}).body
    if(body.length!==1||body[0].type!=='FunctionDeclaration'||!body[0].body.body.length||body[0].end!==effects.length)throw Error()
    // Parse the expression on its own so unbalanced parentheses cannot
    // escape its group and bypass a required input with a second branch.
    const tree=parse('if('+when+'){}',{ecmaVersion:2022})
    const guard=tree.body[0]
    if(tree.body.length!==1||guard?.type!=='IfStatement'||guard.alternate||
      guard.consequent.type!=='BlockStatement'||guard.consequent.start!==when.length+4)throw Error()
  }catch{bad('Check syntax of the trigger condition and effects for '+key+'. Provide one expression and a nonempty list of statements.')}
  return lines
}
function readSystem(entry:unknown):System{
  if(!record(entry))bad('Use a system record.')
  const {dependsOn}=entry,id=readId(entry.id)
  const update=record(entry.update)?ruleLines(id,entry.update):entry.update
  const label=typeof entry.label==='string'?entry.label.replace(/(?:=|-)>/g,'→').replace(/>=/g,'≥').replace(/<=/g,'≤').replace(/\s+/g,' ').trim():''
  if(!label||label.length>100||/[<>\u0000-\u001f\u2028-\u202e]|https?:\/\/|www\./i.test(label))
    bad('Use a short plain label for '+id+'.')
  if(!Array.isArray(dependsOn)||dependsOn.length>=limit||new Set(dependsOn).size!==dependsOn.length)
    bad('Check dependency list for '+id+'.')
  if(!Array.isArray(update)||update.length>512||!update.every(x=>typeof x==='string'))
    bad('Provide individual update lines for '+id+'.')
  const lines=update.join('\n').replace(/\r\n?/g,'\n').split('\n')
  if(lines.length>512||lines.some(line=>/\bstep_[a-z0-9_]+\s*\(/.test(line)))bad('Use dependencies instead of calling generated systems directly.')
  const source=start(id)+lines.join('\n')+'\n}'
  let tree
  try{tree=parse(source,{ecmaVersion:2022})}catch{bad('Check syntax inside '+id+'. Write valid statements only, with matching parentheses and braces. No function wrapper.')}
  const first=tree.body[0]
  if(tree.body.length!==1||first?.type!=='FunctionDeclaration'||!first.body.body.length||first.end!==source.length)
    bad('Supply the complete nonempty body for '+id+' inside systems[].update. Move that rule out of the top-level update.')
  return {id,label:label.trim(),dependsOn:dependsOn.map(readId),update:lines}
}

// Stable topological order. A producer may appear later in the response.
// Feedback across frames lives in persistent state, never in this graph.
function ordered(systems:Map<string,System>){
  if(!systems.size||systems.size>limit)bad('Use 1-12 systems.')
  const pending=new Set(systems.keys()),result:System[]=[]
  for(const s of systems.values())for(const key of s.dependsOn)
    if(!systems.has(key))bad('Missing dependency '+key+' for '+s.id+'.')
  while(pending.size){
    const next=[...pending].find(k=>systems.get(k)!.dependsOn.every(d=>!pending.has(d)))
    if(!next)bad('Break the same-tick dependency cycle between '+[...pending].join(', ')+'.')
    pending.delete(next)
    result.push(systems.get(next)!)
  }
  return result
}
function readTests(raw:unknown){
  if(!Array.isArray(raw)||raw.length>4)bad('Use 1-4 short, deterministic input tests.')
  return raw.map(t=>readProviderInteraction(t)??bad('Invalid inputs or state field. '+interactionGuide.slice(0,240)))
}
const describe=({id,label,dependsOn}:Mechanic)=>({id,label,dependsOn})

// The wiring is stored alongside the executable calls, never taken on trust.
// Hand-edited files that no longer round trip are treated as ordinary code.
export function readComposition(p?:CreativeProject){
  if(!p?.format)return
  const update=p.scripts[1].source
  if(!update.startsWith(prefix))return
  try{
    const lines=update.split('\n')
    const header:unknown=JSON.parse(lines[0].slice(prefix.length))
    if(!record(header)||!Array.isArray(header.systems)||!header.systems.length||header.systems.length>limit)return
    const systems=new Map<string,System>()
    for(const entry of header.systems){
      if(!record(entry))return
      const key=readId(entry.id)
      const script=p.scripts.slice(3).find(f=>f.id===key)?.source
      if(systems.has(key)||!script?.startsWith(start(key))||!script.endsWith('\n}'))return
      systems.set(key,readSystem({...entry,update:script.slice(start(key).length,-2).split('\n')}))
    }
    const graph=ordered(systems)
    if(lines.slice(1,1+graph.length).join('\n')!==calls(graph))return
    return {systems:graph,tests:readTests(header.tests),tail:lines.slice(1+graph.length)}
  }catch{return}
}

export function authoringSnapshot<T extends {modules?:{id:string}[]}>(p:CreativeProject,snapshot:T){
  const graph=readComposition(p)
  if(!graph)return snapshot
  const {systems,tests,tail}=graph
  const source=systems.map(s=>({...s,update:{on:'always',when:'true',ticks:1,then:s.update}}))
  return {...snapshot,composition:{systems:source,tests:tests.map(providerInteraction),remove:[]},update:tail,
    modules:(snapshot.modules??[]).filter(m=>!systems.some(s=>s.id===m.id))}
}

export function expandComposition(response:Record<string,unknown>,current?:CreativeProject){
  if(response.result!=='project')return response
  const {composition:patch,...files}=response
  const prior=readComposition(current)
  if(patch==null){
    if(prior||(!current&&patch===null))bad('Supply systems and tests for this program.')
    return files
  }
  if(!record(patch)||!Array.isArray(patch.systems)||patch.systems.length>limit||
     !Array.isArray(patch.remove)||patch.remove.length>limit||!Array.isArray(files.update)||!Array.isArray(files.modules))
    bad('Supply systems, remove, tests, update and modules.')
  const byId=new Map(prior?.systems.map(s=>[s.id,s])),changed=new Set<string>()
  const helpers=files.modules
  const modules=[...helpers]
  for(const key of patch.remove.map(readId)){
    if(!byId.delete(key))bad('Can only remove an existing system.')
    changed.add(key)
    modules.push({id:key,source:[]})
  }
  for(const raw of patch.systems){
    const system=readSystem(raw),key=system.id
    if(changed.has(key)||(!byId.has(key)&&current?.scripts.some(f=>f.id===key)))bad('Duplicate system or module id '+key+'.')
    changed.add(key)
    byId.set(key,system)
    modules.push({id:key,source:[start(key).trimEnd(),...system.update,'}']})
  }
  for(const helper of helpers)if(record(helper)&&typeof helper.id==='string'&&byId.has(helper.id))
    bad('Use systems instead of modules to change '+helper.id+'.')
  const systems=ordered(byId)
  let tests=readTests(patch.tests)
  // Catch impossible builder assertions before pinning them for repairs.
  // This does not rewrite existing projects or user-supplied checks.
  if(!current&&tests.some(({field,op,value})=>field==='stage'&&(
    (op==='eq'&&(!Number.isInteger(value)||value<1||value>256))||
    (op==='lte'&&value<1)||(op==='lt'&&value<=1)||(op==='gte'&&value>256)||(op==='gt'&&value>=256)
  )))bad('Engine stage is always 1 to 256. Use s.stage for a declared custom counter, or verify the blocked action via score and won.')
  if(!tests.length&&prior)tests=prior.tests
  if(!tests.length)bad('Add a short deterministic interaction test from spawn.')
  const header=prefix+JSON.stringify({systems:systems.map(describe),tests})
  const tail=files.update.length?files.update:prior?.tail??(current?.scripts[1].source.split('\n')??[])
  if(tail.some((line:unknown)=>typeof line!=='string'||line.includes(prefix)||/\bstep_[a-z0-9_]+\s*\(/.test(line)))
    bad('Do not repeat generated dispatch code in update. Remove step_ calls and the header. Keep the individual system bodies.')
  return {...files,modules,update:[header,...calls(systems).split('\n'),...tail]}
}

// Only replace generated test metadata after independent replay. Never alter
// the gameplay, dispatch order or any creator-specified acceptance targets.
export function storeRetest(p:CreativeProject,tests:Interaction[]){
  const graph=readComposition(p)
  if(!graph)bad('Missing the original interaction tests.')
  const file=p.scripts[1]
  const header=prefix+JSON.stringify({systems:graph.systems.map(describe),tests:readTests(tests)})
  file.source=header+file.source.slice(file.source.indexOf('\n'))
}

export function mechanicLabels(graph:Composition){
  return graph.systems.map(describe)
}
