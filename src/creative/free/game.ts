import {libraryPoses} from '../../models3d/names'
import {paletteOf,recolor} from './palette'
import {swapModel,swapsOf} from './modelSwaps'
import {keyboardHint} from './keyboard'
import {compile,type Fields,type Scope,type Value,type Phase,type SharedHelpers} from './language'
import {assetKind,backdropKinds,surfaceKinds,drawApi,maxDrawCommands,modelKinds,spriteKinds,type FreeFrame,type DrawCommand,type DrawArg} from './api'
import {allowsEffects,allowsMusic,type CreativeProject} from '../types'
import {decode,MAX_TICKS,HZ} from '../tape'
import {drawEffects,effect} from './components'
import {parse} from 'acorn'
import {worldCalls,worldMemory} from './world'
import {worldSpec} from './worldTiles'
import {ecsMemory} from './ecs'
import {exactly} from './exact'
import {readDay,readLetter,usesToday,usesTyping} from './typing'

const buttons=['Left','Right','Up','Down','A','B','C','Click']
export function packFree(mask:number,x=480,y=270){
  const q=(n:number,size:number)=>Math.round(Math.max(0,Math.min(1,n/size))*255)
  return (mask&255)|(q(x,960)<<8)|(q(y,540)<<16)
}
export function validFreeTape(tape:unknown):tape is string{
  return typeof tape==='string'&&tape.length%4===0&&tape.length<=MAX_TICKS*4&&/^[\w-]*$/.test(tape)
}
function buttonsFor(bits:number,prior:number){
  const keys:Fields={x:((bits>>8)&255)*960/255,y:(bits>>16)*540/255}
  for(let j=0;j<8;j++){
    keys[buttons[j].toLowerCase()]=!!(bits&(1<<j))
    keys[j===7?'tap':'press'+buttons[j]]=!!(bits&~prior&(1<<j))
  }
  return keys
}
function input(bits:number,prior:number,partner?:number,oldPartner?:number,customDuo=false){
  const keys=buttonsFor(bits,prior)
  keys.paired=partner!==undefined
  keys.customDuo=customDuo
  keys.viewer=0
  keys.partner=buttonsFor(partner??packFree(0),oldPartner??packFree(0))
  return keys
}

// Save an object graph, not a tree. An inventory item may also be the equipped item.
// Preserve identity on resume without expanding shared subtrees into unbounded JSON.
type Atom=string|number|boolean|null|[number]
type Row=Atom[]|Record<string,Atom>
function packState(root:Fields,budget={entries:0,chars:0,size:0}){
  const ids=new Map<object,number>(),active=new Set<object>()
  const rows:Row[]=[]
  function visit(v:Value,depth:number):Atom{
    if(++budget.entries>8000||depth>24||budget.chars>48000)throw Error('Game state too large')
    if(v===undefined)throw Error('Cannot save undefined state. Initialize all fields.')
    if(typeof v==='string')budget.chars+=v.length
    if(!v||typeof v!=='object')return v
    if(active.has(v))throw Error('Cyclic game state')
    const known=ids.get(v)
    if(known!==undefined)return [known]
    const id=rows.length
    ids.set(v,id);active.add(v)
    const row:Row=Array.isArray(v)?[]:Object.create(null)
    rows.push(row)
    for(const key of Object.keys(v)){
      budget.chars+=key.length
      ;(row as Record<string,Atom>)[key]=visit((v as Fields)[key],depth+1)
    }
    active.delete(v)
    return [id]
  }
  visit(root,0)
  budget.size+=JSON.stringify(rows).length
  if(budget.size>96000||budget.chars>48000)throw Error('Saved state too large')
  return rows
}
function restore(rows:Row[]){
  const refs:Fields[]=rows.map(row=>Array.isArray(row)?[]:Object.create(null))
  rows.forEach((row,j)=>{
    for(const [key,value] of Object.entries(row)){
      refs[j][key]=Array.isArray(value)?refs[value[0]]:value
    }
  })
  return refs[0]
}
type EventValue=string|number|boolean|null
export type FreeSnapshot={tick:number;score:number;seed:number;prior:number;priorPartner?:number;rows:Row[];day?:number
  level?:number;levelStart?:number;events?:[string,EventValue][];hasWorld?:true;ecs?:Row[];track?:FreeFrame['track']
  /** What every player of a room held in the last tick. */
  priors?:number[]}
const three=new Set(['surface','camera','model','box','cone','cylinder','sphere','streamWorld'])
const signatures=new Map(Object.entries(drawApi).map(([key,spec])=>[key,{
  args:spec.replace(/[[\]]/g,'').split(','),min:spec.split('[')[0].split(',').length
}]))
function normalizeDraw(op:string,args:Value[]){
  // Resolve common unambiguous canvas conventions by argument type. Preserve
  // unknown assets and wrong arities as validation errors for the repair pass.
  if(op==='text'){
    if(typeof args[0]==='number'&&typeof args[1]==='number'&&typeof args[2]==='string')
      args.splice(0,3,args[2],args[0],args[1])
    if(args[5]==='middle')args[5]='center'
    if(args[5]==='start')args[5]='left'
    if(args[5]==='end')args[5]='right'
  }
  const at=op==='rect'?4:op==='line'?4:op==='sprite'?4:op==='model'?5:op==='text'?3:-1
  if(at>=0&&typeof args[at]===(op==='text'?'string':'number')&&typeof args[at+1]===(op==='text'?'number':'string'))
    [args[at],args[at+1]]=[args[at+1],args[at]]
  if((op==='sprite'||op==='model')&&typeof args[0]==='string'){
    args[0]=assetKind(args[0])
  }
}
function drawCommand(op:string,args:Value[],is3d:boolean):DrawCommand{
  // Two 3D endpoints and a color describe a world-space stroke, while
  // a line with four coordinates is still a HUD command. Align the local
  // Z axis to the segment using the scene renderer's YXZ rotation order.
  if(is3d&&op==='line'&&(args.length===7||args.length===8)){
    const points=args.slice(0,6)
    const swap=typeof args[6]==='number'&&typeof args[7]==='string'
    const width=swap?args[6]:args.length===7?0.035:args[7]
    const color=swap?args[7]:args[6]
    if(points.every((v):v is number=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1000000)&&
      typeof color==='string'&&typeof width==='number'&&width>0){
      const [x,y,z,x2,y2,z2]=points
      const dx=x2-x,dy=y2-y,dz=z2-z
      const yaw=Math.atan2(dx,dz),pitch=-Math.atan2(dy,Math.hypot(dx,dz))
      return drawCommand('box',[(x+x2)/2,(y+y2)/2,(z+z2)/2,width,width,Math.hypot(dx,dy,dz),color,yaw,pitch,0],true)
    }
  }
  // Both renderers implement a sky as a two-color background.
  if(op==='sky'&&!is3d)op='gradient'
  if((op==='sky'||op==='gradient')&&args.length===1)args.push(args[0])
  const spec=signatures.get(op)
  // World markers require a 3D camera, but cannot satisfy testProgram's
  // visible geometry check on their own.
  if(!spec||!is3d&&(three.has(op)||op==='worldLabel')||args.length<spec.min||args.length>spec.args.length)
    throw Error('Check '+op+' arguments or format. Expected '+op+'('+drawApi[op as keyof typeof drawApi]+'), got '+args.length+' arguments')
  if(op==='backdrop'){
    const theme=typeof args[0]==='string'?args[0].toLowerCase():''
    if(!backdropKinds.some(k=>k===theme))throw Error('Invalid backdrop argument theme. Choose '+backdropKinds.join(', '))
    return {op,args:[theme]}
  }
  if(op==='surface'){
    const key=typeof args[0]==='string'?args[0].toLowerCase():''
    const material=surfaceKinds.find(k=>k===key)
    if(!material)throw Error('Invalid surface argument material. Choose '+surfaceKinds.join(', '))
    // Exact box validation, coordinate order, units and transforms.
    const block=drawCommand('box',args.slice(1),is3d)
    return {...block,material}
  }
  if(op==='streamWorld'){
    const {seed,amplitude,biome}=worldSpec(args[0],args[1],args[2])
    return {op,args:[seed,amplitude,biome]}
  }
  normalizeDraw(op,args)
  const values:DrawArg[]=args.map((v,i)=>{
    const name=spec.args[i]
    if(name==='text'&&v!=null&&typeof v!=='object')return String(v)
    if(name==='kind'&&typeof v==='string'&&(op==='model'?modelKinds:spriteKinds).includes(v))return v
    if(name==='pose'&&typeof v==='string'){
      const pose=v.toLowerCase()
      if(!pose||libraryPoses.includes(pose))return pose
      throw Error('Invalid model pose '+v.slice(0,20)+'. Choose '+libraryPoses.join(', ')+' or an empty text')
    }
    if(name==='align'&&typeof v==='string'&&['left','right','center'].includes(v))return v
    if(/color$/i.test(name)&&typeof v==='string'&&v.length<=80&&/^(#[0-9a-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d,.%\s/+\-]+\))$/i.test(v))return v
    if(typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1000000&&!/color$|kind|align|pose/i.test(name))return v
    throw Error('Invalid '+op+' argument '+name+' (#'+(i+1)+', got '+typeof v+'). Expected '+op+'('+drawApi[op as keyof typeof drawApi]+')'+
      (name==='kind'?'. Allowed kinds: '+(op==='model'?modelKinds:spriteKinds).join(', '):''))
  })
  return {op,args:values}
}

/** The calls that led to a draw command, from the draw file inwards. Commands of one call share its object. */
export type Origin={call:string}[]
/** The input of a player who is not there. */
export const absent=-1
const mostRoom=2
/**
 * `crew` is the number of players of a room. Such a program keeps one body for each of them in `s.team`,
 * names in `s.perHero` the fields that belong to one player, and says with `emitEvent('seat',k)` whose turn it is:
 * then `s.p`, those fields and `i` are the ones of player k. -1 stands for everybody together.
 * `exact` makes the run the same in every browser, which rooms need because each screen computes it.
 */
export function createFree(p:CreativeProject,tape='',snapshot?:FreeSnapshot,paired=false,customDuo=false,origins?:Origin[],crew=0,exact=crew>0){
  if(!p.format||!validFreeTape(tape))throw Error('Invalid game or input')
  let seed=snapshot?.seed??123456789,prior=snapshot?.prior??packFree(0),phase:Phase='init'
  let priorPartner=snapshot?.priorPartner??(paired?packFree(0):undefined)
  let level=snapshot?.level??1,levelStart=snapshot?.levelStart??0
  const events=new Map<string,EventValue>(snapshot?.events)
  let commands:DrawCommand[]=[],cue='',decorSeed=0,source:number[]|undefined
  const palette=paletteOf(p.scripts.find(f=>f.id==='draw')?.source??'')
  const swaps=p.format==='3d'?swapsOf(p.scripts.find(f=>f.id==='draw')?.source??''):undefined
  const helpers:SharedHelpers=new Map()
  let resetCost=0,lastDrawCost=0
  let priors=snapshot?.priors??Array<number>(crew).fill(packFree(0)),seat=-1
  const hand=(bits:number,before:number)=>({...input(bits===absent?before&~255:bits,before),here:bits!==absent}) as Fields
  let hands=priors.map(bits=>hand(bits,bits)),together:Fields={}
  function sit(next:number){
    if(!Number.isInteger(next)||next<-1||next>=crew)throw Error('Use a seat of this room')
    const s=env.s,team=s.team as Fields[]|undefined,own=s.perHero as string[]|undefined
    if(!team||!own)throw Error('This game has no seats')
    if(next===seat)return
    if(seat>=0){const mine=team[seat].mine as Fields;for(const name of own)mine[name]=s[name]}
    seat=next
    env.i=next<0?together:hands[next]
    if(next<0)return
    const mine=team[next].mine as Fields
    s.p=team[next]
    for(const name of own)s[name]=mine[name]
  }
  const open:Origin=[]
  const state:Omit<FreeFrame,'commands'>={tick:snapshot?.tick??0,score:snapshot?.score??0,status:'running'}
  function render(name:string,args:Value[]){
    if(commands.length>=maxDrawCommands)throw Error('Reduce draw calls to '+maxDrawCommands)
    if(name==='backdrop'&&commands.some(c=>c.op===name))throw Error('Draw one backdrop per frame')
    if(name==='streamWorld'&&commands.some(c=>c.op===name))throw Error('Draw one streamed world per frame')
    const cmd=drawCommand(name,args,p.format==='3d')
    if(p.keyboard&&name==='text'&&typeof cmd.args[0]==='string')cmd.args[0]=keyboardHint(cmd.args[0],p.keyboard)
    if(swaps?.size)swapModel(cmd,swaps)
    if(palette)recolor(cmd,palette)
    commands.push(cmd)
    origins?.push(open.slice())
  }
  const saved:Fields=snapshot?restore(snapshot.rows):Object.create(null)
  const world=worldMemory(snapshot?.hasWorld?saved.directory as Fields:undefined)
  const ecs=ecsMemory(snapshot?.ecs?restore(snapshot.ecs):undefined)
  function savedState(){
    const budget={entries:0,chars:0,size:0}
    const rows=packState(world.pack(env.s),budget)
    return ecs.active?{rows,ecs:packState(ecs.pack(),budget)}:{rows}
  }
  if(snapshot?.track&&allowsMusic(p.audio))state.track=snapshot.track
  const typing=usesTyping(p),dated=usesToday(p)
  const env:Scope={...(origins?{trace(call){if(call===undefined)open.pop();else open.push({call})}}:{}),typed:'',today:snapshot?.day??0,s:snapshot?.hasWorld?saved.game as Fields:saved,i:input(prior,prior,priorPartner,priorPartner,customDuo),tick:state.tick,time:state.tick/HZ,...(crew?{room:mostRoom}:{}),...(exact?{exact}:{}),
    // The script sees tick 0 during reset's init. Cooldowns, like ECS, need
    // the continuous replay clock so newly started timers keep their duration.
    simulationTick:()=>state.tick,
    ecs:(name,args,spend)=>ecs.access(name,args,state.tick,spend),
    emit(name,args){
      if(worldCalls.includes(name))return world.access(name,args,state.tick,HZ)
      if(name==='music'){
        const [style,intensity=0.5]=args
        if(style==='off'){delete state.track;return}
        if((style!=='calm'&&style!=='drive'&&style!=='battle')||typeof intensity!=='number'||!Number.isFinite(intensity)||args.length>2)throw Error('Use music(calm, drive, battle or off, intensity)')
        if(allowsMusic(p.audio))state.track={style,intensity:Math.min(1,Math.max(0,intensity))}
        return
      }
      if(name==='stageTime')return (state.tick-levelStart)/HZ
      if(name==='stage'){
        if(args.length){
          const n=args[0]
          if(args.length!==1||typeof n!=='number'||!Number.isInteger(n)||n<1||n>256)throw Error('Use stage(1–256)')
          if(n!==level){level=n;levelStart=state.tick}
        }
        return level
      }
      if(name==='emitEvent'||name==='eventValue'){
        const [key,payload]=args
        if(crew&&key==='seat'&&name==='emitEvent'){sit(payload as number);return}
        if(typeof key!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(key))throw Error('Use a short event name')
        if(name==='eventValue')return events.get(key)??null
        if(args.length!==2||payload===undefined||payload!==null&&typeof payload==='object'||
          typeof payload==='string'&&payload.length>160||events.size>=32&&!events.has(key))throw Error('Use at most 32 events per tick with short scalar values')
        events.set(key,payload)
        return payload
      }
      if(phase==='draw'){
        // Procedural decorations must never advance the simulation's RNG.
        if(name==='rand'){
          decorSeed=(Math.imul(decorSeed,1664525)+1013904223)>>>0
          return decorSeed/4294967296
        }
        if(name==='score')return state.score
        if(drawEffects.includes(name))effect(name,args,p.format==='3d',(state.tick-levelStart)/HZ,render)
        else render(name,args)
        return
      }
      switch(name){
        case 'reset':{
          if(phase!=='update'||resetCost)throw Error('Only one reset per tick')
          phase='init'
          state.score=0;cue='';source=undefined;seed=123456789
          level=1;levelStart=state.tick;events.clear();world.clear();ecs.clear();delete state.track
          env.s=Object.create(null)
          const {i,tick,time,typed}=env
          env.typed=''
          env.i=input(packFree(0),0,env.i.paired?packFree(0):undefined,undefined,customDuo);env.tick=env.time=0
          resetCost=init()||1
          env.i=i;env.tick=tick;env.time=time;env.typed=typed
          phase='update'
          break
        }
        case 'rand':
          seed=(Math.imul(seed,1664525)+1013904223)>>>0
          return seed/4294967296
        case 'score':
          if(!args.length)return state.score
          if(typeof args[0]!=='number'||!Number.isFinite(args[0]))throw Error('Use score(number)')
          state.score=Math.max(0,Math.min(999999999,Math.floor(args[0])))
          break
        case 'win':case 'lose':
          if(state.status==='running')state.status=name==='win'?'won':'lost'
          break
        case 'sound':
          if(!allowsEffects(p.audio))break
          if(typeof args[0]==='string'&&['power','coin','alarm','win','shot','glass','jump','hit','heal','spark','step','engine','boom','swing','click'].includes(args[0])){
            cue=args[0]
            const xyz=args.slice(1)
            source=(xyz.length===2||xyz.length===3)&&xyz.every(Number.isFinite)?xyz as number[]:undefined
          }
          break
      }
    }}
  function file(id:Phase){
    try{
      const script=p.scripts.find(f=>f.id===id)
      if(!script)throw Error('Missing script')
      return compile(id,script.source,env,helpers)
    }catch(e){throw Error(id+'.js: '+(e as Error).message)}
  }
  // Validate all declarations, even unused ones. Helpers are then compiled
  // lazily into each calling phase with its own budget and permissions.
  if(p.scripts.length>3){
    try{
      const extra=p.scripts.slice(3)
      for(const f of extra)if(!parse(f.source,{ecmaVersion:2022}).body.length)throw Error('Empty module '+f.id)
      compile('module',extra.map(f=>f.source).join('\n'),env,helpers)
    }
    catch(e){throw Error('Modules: '+(e as Error).message)}
  }
  const init=file('init'),update=file('update'),draw=file('draw')
  together=env.i
  if(!snapshot){exactly(exact,init);if(crew)sit(-1);savedState()}
  /** `all` are the buttons of every player of a room; then `bits` does not count. */
  function step(bits=packFree(0),partner?:number,all?:number[]){
    if(state.status!=='running')return 0
    phase='update'
    resetCost=0
    events.clear()
    ecs.begin()
    if(dated&&!state.tick)env.today=readDay(bits)
    env.typed=typing?readLetter(bits):''
    // A typed key replaces the buttons of its tick and leaves the pointer alone.
    if(env.typed)bits=prior&~255
    if(crew){
      if(all?.length!==crew)throw Error('Every player of the room needs an input')
      hands=all.map((held,k)=>hand(held,priors[k]))
      priors=all.map((held,k)=>held===absent?priors[k]&~255:held)
      bits=priors.reduce((a,b)=>((a|b)&255)|(((b&128)?b:a)&0xffff00))
    }
    env.i=input(bits,prior,partner,priorPartner,customDuo)
    together=env.i
    priorPartner=partner
    prior=bits
    env.tick=++state.tick
    env.time=env.tick/HZ
    const cost=exactly(exact,update)
    if(crew)sit(-1)
    if(state.tick%30===0)savedState()
    if(state.tick>=MAX_TICKS&&state.status==='running')state.status='lost'
    return cost+resetCost
  }
  function frame(viewer?:number):FreeFrame{
    commands=[]
    if(origins)origins.length=0
    decorSeed=987654321
    phase='draw'
    if(crew){
      // Drawing for one player looks through that player's fields and leaves no trace in the shared state.
      const s=env.s,own=s.perHero as string[],body=s.p,before=own.map(name=>s[name])
      sit(Math.min(crew,Math.max(1,viewer??1))-1)
      env.i.viewer=seat+1
      try{lastDrawCost=draw()}finally{
        env.i.viewer=0;sit(-1);s.p=body
        own.forEach((name,k)=>{s[name]=before[k]})
      }
      return {...state,commands}
    }
    env.i.viewer=customDuo&&(viewer===1||viewer===2)?viewer:0
    try{lastDrawCost=draw()}finally{env.i.viewer=0}
    return {...state,commands}
  }
  function save():FreeSnapshot{return {tick:state.tick,score:state.score,seed,prior,...(env.today?{day:env.today}:{}),
    ...(level===1&&!levelStart?{}:{level,levelStart}),...(events.size?{events:[...events]}:{}),
    ...(world.active?{hasWorld:true}:{}),...(state.track?{track:state.track}:{}),
    ...(crew?{priors}:{}),...(priorPartner===undefined?{}:{priorPartner}),...savedState()}}
  let cost=0
  for(let n=state.tick*4;n<tape.length;n+=4){
    if(state.status!=='running')throw Error('Extra inputs after game over')
    cost+=step(decode(tape,n))
    if(cost>30000000)throw Error('Replay exceeds simulation budget')
  }
  cue='';source=undefined
  return {state,step,frame,snapshot:save,/** Only for pictures: the map editor looks at a place of its choice. */touch(change:(s:Fields)=>void){change(env.s)},takeSource(){const xyz=source;source=undefined;return xyz},eventValue:(key:string)=>events.get(key),currentStage:()=>level,drawCost:()=>lastDrawCost,takeCue(){const current=cue;cue='';return current}}
}

export function testProgram(p:CreativeProject){
  const sim=createFree(p)
  const visible=(f:FreeFrame)=>f.commands.some(c=>p.format==='3d'?three.has(c.op)&&c.op!=='camera':!['clear','gradient','backdrop'].includes(c.op))
  let seen=visible(sim.frame())
  for(let j=0;j<12;j++){
    sim.step()
    if(sim.state.status!=='running')throw Error('Game ends before the player can act')
  }
  seen=visible(sim.frame())||seen
  if(!seen)throw Error('Draw a visible '+p.format+' game')
  for(const mask of [2,6,8,1,16,1,32,64,128,0,128,4]){
    if(sim.state.status!=='running')break
    sim.step(packFree(mask,mask===128?450:320,260))
    if(mask===2||mask===16||mask===128)sim.frame()
  }
  sim.frame()
  sim.snapshot()
}
