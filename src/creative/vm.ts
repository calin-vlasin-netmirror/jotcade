import type {Command,CreativeProject,Effect,GameEvent,ScriptInput} from './types'

export const scriptGuide = [
  'Use Jot scripts. One rule per line. Syntax: on EVENT [id] [if VAR == 1 and OTHER >= 2] -> ACTION; ACTION',
  'Examples: on touch key -> set found 1; hide key; open gate; sound power; message Vault unlocked',
  'on use console if found == 1 -> add power 1; color lamp #55ff77',
  'on touch exit if power >= 1 -> win',
  'Optional FPS loadout: on start -> weapon pistol; music battle',
  'on touch gun -> hide gun; weapon automatic; ammo 32; sound power',
  'weapon pistol|automatic changes the rate of fire and model, sharing ammo. music battle|stop controls the built-in score.',
  'Optional scene directives each on their own line, replacing ids with actual ids: // @scene intro firstSceneId (opening camera and briefing), // @scene push crateId (pushable cover), // @scene pulse lightId (pulsing light), // @scene embers entityId (sparks). Breakable crate example: on shoot crateId -> damage crateId 1. Preserve existing directives on edits.',
  'Events: start, second, enter [scene], jump, reload, shoot, hurt, touch [entity], use [entity], kill [guard], see [guard]. No id matches any. Use touch for pickups and exits, use for E-interactions.',
  'Rules run in file order. Variables start at 0 and persist across scenes. Read-only: seconds health ammo kills. Conditions compare integer literals or variables using == != >= <= > < with and. IDs must start with letter, max 32 alphanumerics/underscores.',
  'Actions: set/add/sub/mul VAR integer|variable; win; lose; message unquoted text; sound alarm|coin|power|shot|win; goto SCENE; heal N; ammo N; damage TARGET N; speed TARGET N; move TARGET x,z; color ENTITY #RRGGBB; open/close DOOR; hide/show/destroy/teleport/alert/spawn ENTITY.',
  'teleport takes the player to an entity. spawn shows an existing hidden entity. TARGET may be player. No loops or JavaScript. Require a reachable win rule.',
].join(' ')

export const identifier=(s:unknown):s is string=>typeof s==='string' && /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(s)
  && !Object.hasOwn(Object.prototype,s) && s!=='prototype' && s!=='player'
const events=new Set(['start','second','enter','jump','reload','shoot','hurt','touch','use','kill','see'])
const builtin=new Set(['seconds','health','ammo','kills'])
type Vars=Record<string,number>
type Context={input:ScriptInput;vars:Vars;out:Command[]}
type Value=(c:Context)=>number
type Rule={id:string;tests:((c:Context)=>boolean)[];actions:((c:Context)=>void)[]}
function fail(message:string):never {throw new Error(message)}
const amount=(n:number)=>Math.max(-1000000,Math.min(1000000,Math.trunc(n)))

// Compile a finite list of predicates and effects. There is no host language eval,
// property lookup, user-defined call stack, allocation opcode or network capability.
export function compileScripts(project:CreativeProject) {
  const ids=new Map(project.scenes.flatMap(s=>s.entities.map(e=>[e.id,e] as const)))
  const scenes=new Set(project.scenes.map(s=>s.id))
  const rules=new Map<GameEvent,Rule[]>()
  const writes=new Set<string>(),reads=new Set<string>()
  function value(s:string):Value{
    if(/^-?\d{1,7}$/.test(s))return ()=>amount(Number(s))
    if(builtin.has(s))return c=>Number(c.input[s as keyof ScriptInput])
    if(!identifier(s))fail('Expected an integer or variable, got '+s)
    reads.add(s)
    return c=>Object.hasOwn(c.vars,s)?c.vars[s]:0
  }
  function predicate(expression:string){
    const m=/^(\w+|-?\d+)\s*(==|!=|>=|<=|>|<)\s*(\w+|-?\d+)$/.exec(expression.trim())
    if(!m)fail('Invalid comparison '+expression)
    const a=value(m[1]),b=value(m[3])
    return (c:Context)=>{
      const x=a(c),y=b(c)
      switch(m[2]){
        case '==':return x===y
        case '!=':return x!==y
        case '>=':return x>=y
        case '<=':return x<=y
        case '>':return x>y
        default:return x<y
      }
    }
  }
  let win=false,total=0
  function action(source:string):(c:Context)=>void{
    const [op,key='',arg='',...rest]=source.split(/\s+/)
    if(['set','add','sub','mul'].includes(op)){
      if(!identifier(key)||builtin.has(key)||rest.length)fail('Invalid variable '+key)
      writes.add(key)
      const rhs=value(arg)
      return c=>{
        const x=c.vars[key]??0,y=rhs(c)
        c.vars[key]=amount(op==='set'?y:op==='add'?x+y:op==='sub'?x-y:x*y)
      }
    }
    let target=key,v=arg
    if(op==='message'){
      target=''
      v=source.slice(op.length).trim()
      if(!v || v.length>150 || /[<>\x00-\x1f]/.test(v))fail('Use a short plain-text message')
    }else{
      if(rest.length)fail('Too many arguments for '+op)
      const uint=(s:string,max:number)=>/^\d{1,4}$/.test(s)&&Number(s)<=max
      switch(op){
        case 'win':case 'lose':
          if(key)fail('No arguments after '+op)
          if(op==='win')win=true
          break
        case 'weapon':case 'music':
          if(arg || !(op==='weapon'?/^(pistol|automatic)$/:/^(battle|stop)$/).test(key))fail('Invalid '+op)
          v=key;target='';break
        case 'sound':case 'heal':case 'ammo':
          if(arg || (op==='sound'?!/^(alarm|coin|power|shot|win)$/.test(key):!uint(key,1000)))fail('Invalid '+op)
          v=key;target='';break
        case 'goto':
          if(arg || !scenes.has(key))fail('Unknown scene '+key)
          break
        case 'color':case 'move':case 'damage':case 'speed':
          if(!ids.has(key) && !(op!=='color' && key==='player'))fail('Unknown target '+key)
          if(op==='color' ? !/^#[0-9a-f]{6}$/i.test(arg) : op==='move' ? !/^\d{1,2}(\.\d{1,3})?,\d{1,2}(\.\d{1,3})?$/.test(arg) : !uint(arg,op==='speed'?12:1000))fail('Invalid value for '+op)
          break
        case 'open':case 'close':case 'hide':case 'show':case 'destroy':case 'teleport':case 'alert':case 'spawn':
          if(arg || !ids.has(key))fail('Unknown entity '+key)
          if((op==='open'||op==='close') && ids.get(key)?.kind!=='door')fail('Expected door '+key)
          break
        default:fail('Unknown action '+op)
      }
    }
    return c=>{c.out.push({effect:op as Effect,target,value:v})}
  }
  for(const file of project.scripts){
    for(const [i,raw] of file.source.split('\n').entries()){
      const line=raw.trim()
      if(!line||line.startsWith('//'))continue
      try{
        if(line.length>768)fail('Rule too long')
        const [head,tail,extra]=line.split('->')
        if(!tail||extra!==undefined)fail('Use one -> in each rule')
        const [trigger,test,more]=head.trim().split(/\s+if\s+/)
        const [on,event,id='',other]=trigger.split(/\s+/)
        if(on!=='on'||!events.has(event)||other||more!==undefined)fail('Invalid event '+trigger)
        if(id && id!=='*' && !(event==='enter'?scenes:ids).has(id))fail('Unknown trigger '+id)
        if(id && id!=='*'){
          if(['jump','second','start','reload','hurt'].includes(event))fail('Remove the id from on '+event)
          if((event==='kill'||event==='see')&&ids.get(id)?.kind!=='guard')fail('Use a guard id with on '+event)
        }
        const tests=test===undefined?[]:test.split(/\s+and\s+/).map(predicate)
        const actions=tail.trim().replace(/;$/,'').split(';').map(s=>action(s.trim()))
        total+=tests.length+actions.length
        if(tests.length>8 || actions.length>16 || total>512 || writes.size>128)fail('Script budget exceeded')
        const key=event as GameEvent
        const list=rules.get(key)??[]
        list.push({id:id==='*'?'':id,tests,actions})
        rules.set(key,list)
      }catch(error){fail(file.id+'.jot line '+(i+1)+': '+(error as Error).message)}
    }
  }
  if(!win)fail('Add a win rule')
  for(const name of reads)if(!writes.has(name))fail('Variable is never written: '+name)
  return (input:ScriptInput,vars:Vars)=>{
    const c:Context={input,vars,out:[]}
    for(const rule of rules.get(input.event)??[]){
      if(rule.id && rule.id!==(input.event==='enter'?input.scene:input.id))continue
      if(rule.tests.every(p=>p(c)))for(const fn of rule.actions)fn(c)
    }
    return c.out
  }
}
