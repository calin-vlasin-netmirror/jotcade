import {parse,type AnyNode as Node,type CallExpression,type Comment,type Identifier} from 'acorn'
import {checkProject} from '../project'
import {MAX_TICKS} from '../tape'
import type {CreativeProject} from '../types'
import {actionDials,applyActionDials} from '../../bases/action/quick'
import {aimDials,applyAimDials} from '../../bases/aim/quick'
import {applyBuildDials,buildDials} from '../../bases/build/quick'
import {applyPlatformDials,platformDials} from '../../bases/platform/quick'
import {applyPuzzleDials,puzzleDials} from '../../bases/puzzle/quick'
import {applyRaceDials,raceDials} from '../../bases/race/quick'
import {applyStoryDials,storyDials} from '../../bases/story/quick'
import {coreScripts,maxModules,moduleId,sourceBudget,sourceSize} from './modules'

export type Dial={key:string;label:string;value:number;min:number;max:number;step:number;unit:string;inferred?:true}
type Slot={dial:Dial;file:number;start:number;end:number;precision?:number}
type Range=Pick<Dial,'min'|'max'|'step'>
const limit=999999,scale=10000
const decimal=/^(?:(?:0|[1-9]\d{0,5})(?:\.\d{1,4})?|\.\d{1,4})$/
const scaled=(n:number)=>Math.round(n*scale)
const scalar=(n:number)=>Number.isFinite(n)&&n>=0&&n<=limit&&scaled(n)/scale===n
const onGrid=(value:number,{min,max,step}:Range)=>scalar(value)&&min<=value&&value<=max&&
  (scaled(value)-scaled(min))%scaled(step)===0

function describe(key:string){
  const name=key.replace(/^tune(?=[A-Z])/,'')
  if(!/^[A-Za-z][A-Za-z0-9]{1,39}$/.test(key)||/^(?:prototype|constructor)$/i.test(name)||
    Object.hasOwn(Object.prototype,key))return
  const unit=name.endsWith('Ticks')?'ticks':name.endsWith('Points')?'pts':''
  const words=(name.replace(/(?:Ticks|Points)$/,'')||name)
    .replace(/([A-Z])([A-Z][a-z])/g,'$1 $2').replace(/([a-z\d])([A-Z])/g,'$1 $2')
  const label=words.charAt(0).toUpperCase()+words.slice(1).replace(/ [A-Z][a-z]/g,w=>w.toLowerCase())
  return {label,unit}
}

// Read only genuine, standalone line comments. A malformed or duplicated
// declaration must not silently fall back to an inferred, wider range.
function declarations(source:string,comments:Comment[]){
  const ranges=new Map<string,Range|null>()
  for(const c of comments){
    if(c.type!=='Line'||!/^@tune\b/.test(c.value.trimStart()))continue
    const [,key,...parts]=c.value.trim().split(/\s+/)
    const duplicate=ranges.has(key)
    ranges.set(key,null)
    if(duplicate||!key||parts.length!==3||!parts.every(p=>decimal.test(p)))continue
    const before=source.slice(source.lastIndexOf('\n',c.start)+1,c.start)
    if(before.trim())continue
    const [min,max,step]=parts.map(Number)
    const range={min,max,step}
    if([min,max,step].every(scalar)&&min<max&&step>0&&onGrid(max,range))ranges.set(key,range)
  }
  return ranges
}
function direct(n:Node){
  if(n.type==='MemberExpression'&&!n.computed&&!n.optional&&n.object.type==='Identifier'&&
    n.object.name==='s'&&n.property.type==='Identifier')return n.property.name
}
type Program=ReturnType<typeof parse>
function usage(trees:Program[]){
  const helpers=new Map<string,Node|null>()
  function register(name:string,fn:Node){helpers.set(name,helpers.has(name)?null:fn)}
  for(const [index,tree] of trees.entries()){
    if(index===2)continue
    for(const line of tree.body){
      if(line.type==='FunctionDeclaration'&&line.id)register(line.id.name,line)
      if(line.type==='VariableDeclaration')for(const d of line.declarations){
        if(d.id.type==='Identifier'&&(d.init?.type==='ArrowFunctionExpression'||d.init?.type==='FunctionExpression'))
          register(d.id.name,d.init)
      }
    }
  }
  const writes=new Map<string,number>(),reads=new Set<string>(),unsafe=new Set<string>()
  const startup=new WeakSet<Node>(),gameplay=new WeakSet<Node>()
  let ambiguous=false
  // Only helpers called from update are evidence of gameplay. In particular an
  // unused module, a declared intro helper or a HUD label is not a reason to edit.
  function phase(root:Node,init:boolean){
    const pending=new Set([root])
    function visit(n:Node,parent?:Node,index=false){
      if(parent&&(n.type==='FunctionDeclaration'||parent.type==='VariableDeclarator'&&
        (n.type==='ArrowFunctionExpression'||n.type==='FunctionExpression')))return
      if(n.type==='CallExpression'&&n.callee.type==='Identifier'){
        const calls=init?startup:gameplay
        calls.add(n)
        const fn=helpers.get(n.callee.name)
        if(fn)pending.add(fn)
        if(n.callee.name==='Array')index=true
      }
      // Do not guess what a shadowed or aliased state reference points to.
      if(n.type==='Identifier'&&n.name==='s'&&
        !(parent?.type==='MemberExpression'&&(parent.object===n||!parent.computed))&&
        !(parent?.type==='Property'&&parent.key===n&&!parent.computed&&!parent.shorthand))ambiguous=true
      if(n.type==='MemberExpression'&&n.object.type==='Identifier'&&n.object.name==='s'){
        const key=direct(n)
        const target=parent?.type==='AssignmentExpression'&&parent.left===n||parent?.type==='UpdateExpression'
        if(key){
          if(index||parent?.type==='MemberExpression'&&parent.object===n)unsafe.add(key)
          if(init&&target)writes.set(key,(writes.get(key)??0)+1)
          if(!init&&!target&&parent?.type!=='ExpressionStatement')reads.add(key)
        }else if(n.property.type==='Literal'&&typeof n.property.value==='string')unsafe.add(n.property.value)
        else if(init&&target)ambiguous=true
      }
      for(const value of Object.values(n)){
        if(Array.isArray(value)){
          for(const child of value)if(child?.type)visit(child,n,index)
        }else if(value?.type)visit(value,n,index||n.type==='MemberExpression'&&n.computed&&n.property===value)
      }
    }
    for(const node of pending)visit(node)
  }
  phase(trees[0],true)
  phase(trees[1],false)
  // A starting allowance can be copied into a live counter in init.
  const seeds=new Set<string>()
  for(const line of trees[0].body){
    if(line.type!=='ExpressionStatement'||line.expression.type!=='AssignmentExpression'||line.expression.operator!=='=')continue
    const dest=direct(line.expression.left),src=direct(line.expression.right)
    if(!dest||writes.get(dest)!==1)continue
    if(src&&seeds.has(src)&&reads.has(dest)&&!unsafe.has(dest))reads.add(src)
    if(line.expression.right.type==='Literal')seeds.add(dest)
  }
  const usable=(key:string)=>!ambiguous&&writes.get(key)===1&&reads.has(key)&&!unsafe.has(key)
  return {usable,startup,gameplay,ambiguous}
}

type Call=CallExpression&{callee:Identifier}
function method(n:Node|undefined):n is Call{
  return n?.type==='CallExpression'&&!n.optional&&n.callee.type==='Identifier'
}
function called(n:Node|undefined,name:string):n is Call{
  return method(n)&&n.callee.name===name
}
const clockOps=['startTimer','cooldown','timerExpired','ready','ticksLeft']

// For older scripts, offer only narrowly recognizable operations from the
// interpreter. No edits are inferred from bare numbers or translated prose.
function fallback(trees:Program[],used:ReturnType<typeof usage>):Slot[]{
  if(used.ambiguous)return []
  const winners=new WeakSet<Node>(),guarded=new WeakSet<Node>()
  const stores=new Map<string,Node>(),changed=new Set<string>(),shadowed=new Set<string>()
  const writers=new Map<string,number>(),readers=new Set<string>(),labels=new Set<number>()
  const candidates:{slot:Slot;timer?:string;requireRead?:boolean}[]=[]
  let scores=0,wins=0,unknownClock=false
  for(const line of trees[0].body){
    if(line.type!=='ExpressionStatement'||line.expression.type!=='AssignmentExpression')continue
    const {left,operator,right}=line.expression,store=direct(left)
    if(store&&operator==='='&&right.type==='ObjectExpression'&&!right.properties.length)stores.set(store,left)
  }
  function guard(test:Node){
    if(test.type==='LogicalExpression'){guard(test.left);guard(test.right)}
    else if(test.type==='CallExpression')guarded.add(test)
  }
  for(const [file,tree] of trees.entries()){
    function inspect(n:Node,parent?:Node,inText=false){
      if(n.type==='FunctionDeclaration'&&n.id)shadowed.add(n.id.name)
      if(n.type==='VariableDeclarator'&&n.id.type==='Identifier')shadowed.add(n.id.name)
      if(n.type==='Literal'){
        if(typeof n.value==='string'&&!/^#[a-f\d]{3,8}$/i.test(n.value)){
          for(const digits of n.value.match(/\d+/g)??[])labels.add(Number(digits))
        }
        // A second literal storing the same amount might be a score mirror.
        if(typeof n.value==='number'&&(inText||parent?.type==='AssignmentExpression'&&parent.right===n||
          parent?.type==='VariableDeclarator'&&parent.init===n))labels.add(n.value)
      }
      if(n.type==='IfStatement')guard(n.test)
      if(n.type==='Program'||n.type==='BlockStatement'){
        for(let i=1;i<n.body.length;i++){
          const a=n.body[i-1],b=n.body[i]
          if(a.type==='ExpressionStatement'&&b.type==='ExpressionStatement'&&
            called(a.expression,'score')&&called(b.expression,'win')&&!b.expression.arguments.length)
            winners.add(a.expression)
        }
      }
      if(n.type==='MemberExpression'&&n.object.type==='Identifier'&&n.object.name==='s'){
        // A clock must be a dedicated, unaliased record. Reads by the HUD
        // are fine. Direct writes to the record or its fields are ambiguous.
        const store=direct(n)??(n.property.type==='Literal'&&typeof n.property.value==='string'?n.property.value:undefined)
        const timerArg=method(parent)&&clockOps.includes(parent.callee.name)&&parent.arguments[0]===n
        if(store&&stores.has(store)&&stores.get(store)!==n&&!timerArg)changed.add(store)
      }
      if(method(n)&&(used.startup.has(n)||used.gameplay.has(n))){
        const name=n.callee.name,[first,second,third]=n.arguments
        const live=used.gameplay.has(n)&&!used.startup.has(n)
        function offer(key:string,label:string,amount:Node|undefined,timer?:string,requireRead=false){
          if(amount?.type!=='Literal'||typeof amount.value!=='number'||!/^\d{1,6}$/.test(amount.raw??''))return
          const value=amount.value,cap=timer?MAX_TICKS:limit
          if(value<1||value>cap)return
          const dial:Dial={key,label,value,min:Math.ceil(value/2),max:Math.min(cap,value*2),step:1,
            unit:timer?'ticks':'pts',inferred:true}
          candidates.push({slot:{file,start:amount.start,end:amount.end,dial},timer,requireRead})
        }
        if(name==='win')wins++
        if(name==='score'&&first&&!(n.arguments.length===1&&first.type==='Literal'&&first.value===0)){
          scores++
          if(live&&n.arguments.length===1&&winners.has(n))offer('victoryScore','Victory score',first)
        }
        const start=name==='startTimer',cool=name==='cooldown'
        if(start||cool||name==='timerExpired'||name==='ready'||name==='ticksLeft'){
          const store=first&&direct(first)
          const id=second?.type==='Literal'&&typeof second.value==='string'?second.value:''
          const text=describe(id)
          if(!store||!text||!stores.has(store)){
            if(start||cool)unknownClock=true
          }else{
            const token=store+'.'+id
            if(start||cool){
              writers.set(token,(writers.get(token)??0)+1)
              const allowed=start?file===0&&used.startup.has(n)&&parent?.type==='ExpressionStatement':live&&guarded.has(n)
              if(n.arguments.length===3&&allowed){
                const key=(start?'timer':'cooldown')+id[0].toUpperCase()+id.slice(1)
                offer(key,text.label+(start?' timer':' cooldown'),third,token,start)
              }
            }else if(live&&n.arguments.length===2&&parent?.type!=='ExpressionStatement')readers.add(token)
          }
        }
      }
      for(const value of Object.values(n)){
        if(Array.isArray(value)){
          for(const child of value)if(child?.type)inspect(child,n,inText||called(n,'text')&&child===n.arguments[0])
        }else if(value?.type)inspect(value,n,inText)
      }
    }
    inspect(tree)
  }
  const clocks=unknownClock||clockOps.some(k=>shadowed.has(k))
  const duplicates=new Map<string,number>()
  for(const {slot:{dial}} of candidates)duplicates.set(dial.key,(duplicates.get(dial.key)??0)+1)
  return candidates.filter(({slot:{dial},timer,requireRead})=>{
    if(duplicates.get(dial.key)!==1||labels.has(dial.value))return false
    if(!timer)return scores===1&&wins===1&&!shadowed.has('score')&&!shadowed.has('win')
    return !clocks&&!changed.has(timer.split('.')[0])&&writers.get(timer)===1&&(!requireRead||readers.has(timer))
  }).slice(0,8).map(c=>c.slot)
}

function slots(project:CreativeProject):Slot[]{
  const files=project.scripts
  if(project.format!=='2d'&&project.format!=='3d'||!Array.isArray(files)||files.length<3||files.length>3+maxModules||
    !files.every(({id,source},i)=>typeof source==='string'&&(i<3?id===coreScripts[i]:moduleId(id)))||
    new Set(files.map(f=>f.id)).size!==files.length||sourceSize(files)>sourceBudget)return []
  const comments:Comment[]=[],source=files[0].source
  if(!source.includes('@tune')&&!/tune[A-Z]/.test(source)&&!files.some(f=>/\b(?:score|startTimer|cooldown)\b/.test(f.source)))return []
  const trees=files.map((file,i)=>parse(file.source,{ecmaVersion:2022,allowReturnOutsideFunction:true,onComment:i===0?comments:undefined}))
  const ranges=declarations(source,comments)
  const used=usage(trees)
  const result:Slot[]=[]
  for(const line of trees[0].body){
    if(line.type!=='ExpressionStatement'||line.expression.type!=='AssignmentExpression'||line.expression.operator!=='=')continue
    const {left,right}=line.expression,key=direct(left)
    if(!key||!used.usable(key)||right.type!=='Literal'||typeof right.value!=='number')continue
    const name=describe(key),raw=source.slice(right.start,right.end),value=right.value
    if(!name||!decimal.test(raw)||source.slice(left.start,left.end).includes('\\'))continue
    let range=ranges.get(key),precision:number|undefined
    if(!ranges.size&&/^tune[A-Z][a-zA-Z0-9]+$/.test(key)){
      precision=raw.split('.')[1]?.length??0
      range={min:0,max:Math.min(limit,Math.max(10,Math.ceil(value*3))),step:1/10**precision}
    }
    if(!range||!onGrid(value,range))continue
    result.push({dial:{key,...name,value,...range},file:0,start:right.start,end:right.end,precision})
    if(result.length===8)break
  }
  return result.length||ranges.size?result:fallback(trees,used)
}

// Games of a tested base have their own dials, by name.
const boards=[[actionDials,applyActionDials],[puzzleDials,applyPuzzleDials],[buildDials,applyBuildDials],[raceDials,applyRaceDials],[platformDials,applyPlatformDials],[aimDials,applyAimDials],[storyDials,applyStoryDials]] as const
export function readDials(project:CreativeProject):Dial[]{
  try{
    for(const [read] of boards){const dials=read(project);if(dials)return dials}
    return slots(project).map(slot=>slot.dial)
  }
  catch{return []}
}

export function applyDials(project:CreativeProject,edits:ReadonlyMap<string,number>):CreativeProject{
  for(const [read,apply] of boards)if(read(project))return apply(project,edits)
  const changes=slots(project).filter(({dial})=>edits.has(dial.key))
  if(changes.length!==edits.size)throw Error('The available settings changed. Reopen the balance panel.')
  const scripts=project.scripts.slice()
  for(const {dial,file,start,end,precision} of changes.sort((a,b)=>b.start-a.start)){
    const value=edits.get(dial.key)!
    if(!onGrid(value,dial))throw Error(dial.label+' must be between '+dial.min+' and '+dial.max+' in steps of '+dial.step+'.')
    if(value===dial.value)continue
    const text=precision===undefined?String(value):value.toFixed(precision)
    const script=scripts[file],{source}=script
    scripts[file]={...script,source:source.slice(0,start)+text+source.slice(end)}
  }
  if(scripts.every((f,i)=>f===project.scripts[i]))throw Error('Change a setting before previewing.')
  const next={...project,scripts}
  const [issue]=checkProject(next)
  if(issue)throw Error(issue)
  return next
}
