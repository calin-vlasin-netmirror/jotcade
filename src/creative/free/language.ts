import {parse, type AnyNode as Node} from 'acorn'
import {drawApi} from './api'
import {ecsCalls,ecsReads} from './ecs'
import {resourceCall,resourceCalls,resourceReads} from './resources'
import {mechanicCall,mechanicWrites} from './mechanics'
import {advanceSequence,readPressSequence} from './pressSequence'
import {advancePattern,readPattern} from './advancePattern'
import {component,physical,mutators,reservedCalls,sceneCalls,drawEffects,readonlyScene} from './components'

// The parser only supplies an AST. These closures, built from a positive list of
// node types, never invoke a value obtained from the program or a property lookup.
type Scalar=number|string|boolean|null|undefined
export type Value=Scalar|Value[]|Fields
export interface Fields {[name:string]:Value}
type Eval=()=>Value
type Target={read:()=>Value;write:(value:Value)=>void}
type Line=()=>void|'break'|'continue'|'return'
type Routine=(params:Value[])=>Value
type HelperNode=Extract<Node,{type:'FunctionDeclaration'|'ArrowFunctionExpression'|'FunctionExpression'}>
export type SharedHelpers=Map<string,HelperNode>
export type Phase='init'|'update'|'draw'
export type Scope={s:Fields;i:Fields;tick:number;time:number;emit:(name:string,args:Value[])=>Value
  simulationTick?:()=>number
  /** The key typed in this tick, and the UTC day of the round. */
  typed?:string;today?:number
  /** Studio only. Opens with the text of a helper or draw call and closes without one. */
  trace?:(call?:string)=>void
  ecs?:(name:string,args:Value[],spend:(n:number)=>void)=>Value
  /** Rooms only: how much more a game for several players may do in one tick. */
  room?:number
  /** Rooms only: rounds what browsers compute differently in the last digits, so every screen shows the same game. */
  exact?:boolean}

function fail(reason:string):never{throw Error(reason)}
function number(v:Value){
  if(typeof v==='number'&&Number.isFinite(v))return v===0?0:v
  if(typeof v==='boolean')return +v
  return fail('Expected a finite number')
}
function scalar(v:Value):Scalar{
  if(v!==null&&typeof v==='object')fail('Expected a primitive value')
  return v
}
function bounded(v:string){
  if(v.length>512)fail('String too long')
  return v
}
function field(v:Value){
  if(typeof v==='number'&&Number.isSafeInteger(v))return String(v)
  if(typeof v!=='string'||v.length>80||v==='__proto__'||v==='prototype'||v==='constructor')
    fail('Invalid property name')
  return v
}
function read(v:Value,k:string):Value{
  if(v==null)fail('Missing object for .'+k)
  if(typeof v==='string')return k==='length'?v.length:/^\d{1,6}$/.test(k)?v[Number(k)]:undefined
  if(typeof v!=='object')fail('Expected object for .'+k)
  return Object.hasOwn(v,k)?(v as Fields)[k]:undefined
}
const math:Record<string,(...args:number[])=>number>={
  abs:Math.abs,sqrt:Math.sqrt,hypot:Math.hypot,sin:Math.sin,cos:Math.cos,tan:Math.tan,
  atan2:Math.atan2,atan:Math.atan,acos:Math.acos,asin:Math.asin,sign:Math.sign,
  pow:Math.pow,min:Math.min,max:Math.max,round:Math.round,floor:Math.floor,ceil:Math.ceil,
  trunc:Math.trunc,log:Math.log,exp:Math.exp,clamp:(v,l,h)=>Math.max(l,Math.min(h,v)),
}
/** Browsers may differ in the last digit of these. */
const rough=new Set(['hypot','sin','cos','tan','atan2','atan','acos','asin','pow','log','exp'])
const operators:Record<string,(a:Value,b:Value)=>Value>={
  '+':(a,b)=>typeof a==='string'||typeof b==='string'?bounded(String(scalar(a))+String(scalar(b))):number(number(a)+number(b)),
  '-':(a,b)=>number(number(a)-number(b)), '*':(a,b)=>number(number(a)*number(b)),
  '/':(a,b)=>number(number(a)/number(b)), '%':(a,b)=>number(number(a)%number(b)),
  '**':(a,b)=>number(number(a)**number(b)),
  '&':(a,b)=>number(a)&number(b),'|':(a,b)=>number(a)|number(b),'^':(a,b)=>number(a)^number(b),
  '<<':(a,b)=>number(a)<<number(b),'>>':(a,b)=>number(a)>>number(b),'>>>':(a,b)=>number(a)>>>number(b),
  '==':(a,b)=>a===b,'===':(a,b)=>a===b,'!=':(a,b)=>a!==b,'!==':(a,b)=>a!==b,
  '>':(a,b)=>number(a)>number(b),'<':(a,b)=>number(a)<number(b),
  '>=':(a,b)=>number(a)>=number(b),'<=':(a,b)=>number(a)<=number(b),
}
const constants:Fields={dt:1/30,PI:Math.PI,W:960,H:540,undefined}
const allowedOps=['rand','score','sound','win','lose']
export function compile(phase:Phase|'module',source:string,env:Scope,shared:SharedHelpers=new Map()){
  const ast=parse(source,{ecmaVersion:2022,allowReturnOutsideFunction:true,...(env.trace?{directSourceFile:source}:{})})
  // Only the declaration is shared. Compile used helpers in the caller's
  // scope with its own capabilities and budget, never capture startup locals.
  if(phase==='module'){
    if(!ast.body.length)fail('A module must export at least one function')
    for(const fn of ast.body){
      if(fn.type!=='FunctionDeclaration'||!fn.id)fail('Modules only contain named function declarations')
      const name=fn.id.name
      if(shared.size>=128)fail('Use at most 128 module helpers')
      // Earlier projects may define helpers that predate these draw primitives.
      if(shared.has(name)||Object.hasOwn(math,name)||(!['streamWorld','surface','backdrop','worldLabel'].includes(name)&&Object.hasOwn(drawApi,name))||allowedOps.includes(name)||reservedCalls.includes(name)
        ||['s','i','tick','time','init','reset','restart','Array','String','Number','Boolean'].includes(name))
        fail('Choose a distinct module function name for '+name)
      shared.set(name,fn)
    }
  }
  if(phase==='init')for(const line of ast.body){
    if(line.type==='FunctionDeclaration'&&line.id){
      if(shared.has(line.id.name))fail('Duplicate function '+line.id.name)
      shared.set(line.id.name,line)
    }
    if(line.type==='VariableDeclaration')for(const d of line.declarations)
      if(d.id.type==='Identifier'&&(d.init?.type==='ArrowFunctionExpression'||d.init?.type==='FunctionExpression')){
        if(shared.has(d.id.name))fail('Duplicate function '+d.id.name)
        shared.set(d.id.name,d.init)
      }
  }
  let slots=0,depth=0,loops=0,remaining=0,hasInput=false,hasGoal=false
  const vars:Value[]=[]
  const names=[new Map<string,number>()]
  const functions=[new Map<string,{run?:Routine}>()]
  let returned:Value,callDepth=0
  function slot(name:string){
    for(let k=names.length-1;k>=0;k--){
      const at=names[k].get(name)
      if(at!==undefined)return at
    }
    return fail('Unknown variable '+name)
  }
  function declare(id:Node){
    if(id.type!=='Identifier')fail('Use simple variable names')
    const group=names.at(-1)!
    if(group.has(id.name))return group.get(id.name)!
    group.set(id.name,slots)
    return slots++
  }
  function spend(n=1){
    remaining-=n
    if(remaining<0)fail('Operation budget exceeded in '+phase+'. Reduce loop lengths.')
  }
  let temporary=new WeakSet<object>()
  function owned<T extends Fields|Value[]>(v:T):T{
    if(phase==='draw')temporary.add(v)
    return v
  }
  function writable(o:Value):asserts o is Fields|Value[]{
    if(!o||typeof o!=='object'||o===env.i||o===env.i.partner||phase==='draw'&&!temporary.has(o))
      fail('Only write game state in init or update')
  }
  function key(n:Node,computed:boolean):()=>string{
    if(!computed&&n.type==='Identifier'){const k=field(n.name);return ()=>k}
    if(n.type==='Literal'&&(typeof n.value==='string'||typeof n.value==='number')){
      const k=field(n.value);return ()=>k
    }
    const run=expr(n)
    return ()=>field(run())
  }
  function target(n:Node):()=>Target{
    if(n.type==='Identifier'){
      const id=slot(n.name)
      return ()=>({read:()=>vars[id],write:v=>{vars[id]=v}})
    }
    if(n.type!=='MemberExpression')fail('Invalid assignment')
    const object=expr(n.object),property=key(n.property,n.computed)
    return ()=>{
      const obj=object(),k=property()
      writable(obj)
      return {read:()=>read(obj,k),write:v=>{
        if(Array.isArray(obj)){
          if(k==='length'&&typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=obj.length){obj.length=v;return}
          if(!/^(0|[1-9]\d{0,3})$/.test(k)||+k>obj.length||+k>=1024)fail('Invalid array index or length')
          obj[+k]=v
        }else obj[k]=v
      }}
    }
  }
  // A function is a compiler entry, never a program value. Each one gets
  // lexical slots and shares its caller's budget. Re-entry is not allowed.
  function routine(fn:Extract<Node,{type:'FunctionDeclaration'|'ArrowFunctionExpression'|'FunctionExpression'}>):Routine{
    if(fn.async||('generator' in fn&&fn.generator)||fn.params.length>16)fail('Use simple synchronous helpers')
    const start=slots,outerLoops=loops
    names.push(new Map());loops=0
    const params=fn.params.map(declare)
    const body=fn.body.type==='BlockStatement'?stmt(fn.body):null
    const expression=body?undefined:expr(fn.body)
    const end=slots
    names.pop();loops=outerLoops
    let active=false
    return values=>{
      spend(1+end-start)
      if(active||callDepth>=16)fail('Avoid recursive calls')
      const saved=returned
      returned=undefined;active=true;callDepth++
      for(let j=start;j<end;j++)vars[j]=undefined
      params.forEach((id,j)=>{vars[id]=values[j]})
      try{
        if(expression)return expression()
        body!()
        return returned
      }finally{active=false;callDepth--;returned=saved}
    }
  }
  // Which line drew this? Only the point tool of the Studio asks.
  function traced(n:Node,run:Eval):Eval{
    const {trace}=env,text=trace&&(n as {sourceFile?:string}).sourceFile?.slice(n.start,n.end)
    return trace&&text?()=>{trace(text);try{return run()}finally{trace()}}:run
  }
  function call(n:Extract<Node,{type:'CallExpression'}>):Eval{
    const fn=n.callee
    if(n.arguments.length>32)fail('Too many arguments')
    if(fn.type==='MemberExpression'&&fn.property.type==='Identifier'&&!fn.computed&&
      ['some','every','forEach','map','filter','find','findIndex','reduce'].includes(fn.property.name)){
      const name=fn.property.name
      const object=expr(fn.object),arg=n.arguments[0]
      if(!arg||(arg.type!=='ArrowFunctionExpression'&&arg.type!=='FunctionExpression'))fail('Use an inline callback')
      const invoke=routine(arg),initial=n.arguments[1]?expr(n.arguments[1]):null
      if(n.arguments.length>(name==='reduce'?2:1))fail('Too many callback arguments')
      return ()=>{
        const a=object()
        if(!Array.isArray(a))fail('Expected an array')
        const len=a.length,output=owned<Value[]>([])
        let acc=initial?initial():a[0]
        spend(len)
        for(let j=name==='reduce'&&!initial?1:0;j<len;j++){
          const value=a[j]
          const v=invoke(name==='reduce'?[acc,value,j,a]:[value,j,a])
          if(name==='map')output.push(v)
          if(name==='filter'&&v)output.push(value)
          if(name==='every'&&!v)return false
          if(name==='some'&&v)return true
          if(name==='find'&&v)return value
          if(name==='findIndex'&&v)return j
          if(name==='reduce')acc=v
        }
        if(name==='findIndex')return -1
        if(name==='every'||name==='some')return name==='every'
        if(name==='map'||name==='filter')return output
        if(name==='reduce')return acc
      }
    }
    const args=n.arguments.map(expr)
    let name:string
    if(fn.type==='Identifier'){
      name=fn.name
      for(let k=functions.length-1;k>=0;k--){
        const helper=functions[k].get(name)
        if(helper)return traced(n,()=>helper.run!(args.map(f=>f())))
      }
      if(shared.has(name)){
        const helper:{run?:Routine}={}
        functions[0].set(name,helper)
        return traced(n,()=>helper.run!(args.map(f=>f())))
      }
      if(phase==='update'&&!args.length&&['reset','init','restart'].includes(name))return ()=>env.emit('reset',[])
      if(name==='String')return ()=>bounded(String(scalar(args[0]?.())))
      if(name==='Number')return ()=>number(Number(scalar(args[0]?.())))
      if(name==='Boolean')return ()=>!!args[0]?.()
      if(name==='Array'&&args.length===1)return ()=>{
        const len=number(args[0]())
        if(!Number.isInteger(len)||len<0||len>1024)fail('Invalid array length')
        spend(len)
        return owned(Array<Value>(len).fill(null))
      }
    }
    else if(fn.type==='MemberExpression'&&!fn.computed&&fn.property.type==='Identifier'){
      name=fn.property.name
      if(fn.object.type!=='Identifier'||fn.object.name!=='Math'){
        if(!['push','pop','splice','shift','unshift','indexOf','includes','slice','fill','reverse'].includes(name))fail('Unknown array method '+name)
        const object=expr(fn.object)
        return ()=>{
          const a=object(),values=args.map(f=>f())
          if(!Array.isArray(a))fail(name+' needs an array')
          spend(name==='pop'||name==='push'?1:a.length)
          if(name==='indexOf')return a.indexOf(values[0])
          if(name==='includes')return a.includes(values[0])
          if(name==='slice')return owned(a.slice(values.length?number(values[0]):0,values.length>1?number(values[1]):a.length))
          writable(a)
          if(name==='fill')return a.fill(values[0],values.length>1?number(values[1]):0,values.length>2?number(values[2]):a.length)
          if(name==='reverse')return a.reverse()
          if(name==='pop')return a.pop()
          if(name==='shift')return a.shift()
          if(name==='splice'){
            const result=owned(a.splice(number(values[0]),values.length===1?a.length:number(values[1]),...values.slice(2)))
            if(a.length>1024)fail('Array too long')
            return result
          }
          if(a.length+values.length>1024)fail('Array too long')
          return name==='push'?a.push(...values):a.unshift(...values)
        }
      }
      if(name==='random')name='rand'
      if(!Object.hasOwn(math,name)&&name!=='rand')fail('Unknown Math method')
    }else fail('Use direct API calls')
    if(Object.hasOwn(math,name)){
      const f=math[name]
      if(env.exact&&rough.has(name))return ()=>number(Math.fround(f(...args.map(run=>number(run())))))
      return ()=>number(f(...args.map(run=>number(run()))))
    }
    if(name==='pressSequence'){
      if(phase!=='update'&&phase!=='module')fail('Use pressSequence in update')
      if(args.length!==2)fail('Use pressSequence(index, notes)')
      hasInput=true
      const notes=n.arguments[1]
      const literal=notes.type==='Literal'?readPressSequence(notes.value):undefined
      return ()=>{
        const index=args[0]()
        spend(8)
        if(literal)return advanceSequence(index,literal,env.i)
        const source=args[1]()
        if(typeof source==='string')spend(source.length)
        return advanceSequence(index,readPressSequence(source),env.i)
      }
    }
    if(name==='advancePattern'){
      if(args.length!==3)fail('Use advancePattern(index, symbol, pattern)')
      const pattern=n.arguments[2]
      const literal=pattern.type==='Literal'?readPattern(pattern.value):undefined
      return ()=>{
        const index=args[0](),symbol=args[1]()
        spend(8)
        if(literal)return advancePattern(index,symbol,literal)
        const source=args[2]()
        if(typeof source==='string')spend(source.length)
        return advancePattern(index,symbol,readPattern(source))
      }
    }
    const writes=mechanicWrites.get(name)
    if(writes){
      if(phase==='draw'&&writes.length)fail('Only init and update change game mechanics')
      return ()=>{
        const values=args.map(f=>f())
        for(const index of writes)writable(values[index])
        return mechanicCall(name,values,env.simulationTick?.()??env.tick,spend,phase==='init',writable)
      }
    }
    if(resourceCalls.includes(name)){
      const mutable=!resourceReads.includes(name)
      if(phase==='draw'&&mutable)fail('Only init and update change game resources')
      return ()=>{
        const values=args.map(f=>f())
        if(mutable)writable(values[0])
        return resourceCall(name,values,env.simulationTick?.()??env.tick,spend)
      }
    }
    if(ecsCalls.includes(name)){
      if(phase==='draw'&&!ecsReads.includes(name))fail('Only init and update change entities')
      return ()=>{
        if(!env.ecs)fail('Entities unavailable')
        const v=env.ecs(name,args.map(f=>f()),spend)
        if(v&&typeof v==='object')owned(v)
        return v
      }
    }
    if(name==='typed'||name==='today'){
      if(args.length)fail('Use '+name+'() without arguments')
      if(name==='typed'){
        if(phase==='draw')fail('Read typed() in update')
        hasInput=true
      }
      return ()=>{spend(2);return name==='typed'?env.typed??'':env.today??0}
    }
    if(physical.includes(name)){
      const mutable=mutators.includes(name)
      if(mutable&&phase==='draw')fail('Only update changes physics')
      return ()=>{
        const values=args.map(f=>f())
        if(mutable)writable(values[0])
        if((name==='stepBodies'||name==='stepBodies3D')&&Array.isArray(values[0])){
          if(values[0].length>24)fail('Use at most 24 rigid bodies')
          for(const b of values[0])writable(b)
        }
        const v=component(name,values,spend)
        if(v&&typeof v==='object')owned(v)
        return v
      }
    }
    if(sceneCalls.includes(name)||drawEffects.includes(name)){
      // Open-ended programs declare a live progress signal instead of adding
      // a synthetic score. Only literal sandbox events reading state count.
      if(name==='emitEvent'&&phase==='update'&&n.arguments.length===2&&
          n.arguments[0].type==='Literal'&&n.arguments[0].value==='sandbox'&&
          n.arguments[1].type==='MemberExpression'){
        let root:Node=n.arguments[1]
        while(root.type==='MemberExpression')root=root.object
        if(root.type==='Identifier'&&root.name==='s')hasGoal=true
      }
      const visual=drawEffects.includes(name)
      if(phase==='draw'&&!visual&&(!readonlyScene.includes(name)||name==='stage'&&args.length))fail('Only update changes scenes')
      if(phase!=='draw'&&phase!=='module'&&visual)fail(name+' is a draw effect')
      const run=()=>{spend(name==='worldHeight'?64:visual?32:4);return env.emit(name,args.map(f=>f()))}
      return visual?traced(n,run):run
    }
    if(phase==='module'?!Object.hasOwn(drawApi,name)&&!allowedOps.includes(name):
      phase==='draw'?!Object.hasOwn(drawApi,name)&&name!=='rand'&&!(name==='score'&&!args.length):!allowedOps.includes(name))
      fail('Unsupported '+phase+' call '+name)
    if(name==='win'||name==='lose'||name==='score')hasGoal=true
    const run=()=>env.emit(name,args.map(f=>f()))
    return Object.hasOwn(drawApi,name)?traced(n,run):run
  }
  function expr(n:Node):Eval{
    if(++depth>72)fail('Simplify nested expressions')
    const run=expression(n)
    depth--
    return ()=>{spend();return run()}
  }
  function expression(n:Node):Eval{
    switch(n.type){
      case 'Literal':{
        const v=n.value
        if(typeof v==='bigint'||typeof v==='object'&&v!==null)fail('Unsupported literal')
        if(typeof v==='number')number(v)
        if(typeof v==='string')bounded(v)
        return ()=>v
      }
      case 'Identifier':{
        const name=n.name
        if(names.some(group=>group.has(name))){
          const id=slot(name)
          return ()=>vars[id]
        }
        if(name==='i')hasInput=true
        if(name==='i'||name==='s'||name==='tick'||name==='time')return ()=>env[name]
        if(Object.hasOwn(constants,name))return ()=>constants[name]
        return fail('Unknown variable '+name)
      }
      case 'MemberExpression':{
        if(n.object.type==='Identifier'&&n.object.name==='Math'&&!n.computed&&n.property.type==='Identifier'&&n.property.name==='PI')return ()=>Math.PI
        const object=expr(n.object),k=key(n.property,n.computed)
        return ()=>read(object(),k())
      }
      case 'ArrayExpression':{
        if(n.elements.length>1024)fail('Array too long')
        const values=n.elements.map(item=>item?expr(item):fail('Use dense arrays'))
        return ()=>owned(values.map(f=>f()))
      }
      case 'ObjectExpression':{
        const pairs=n.properties.map(p=>{
          if(p.type!=='Property'||p.kind!=='init'||p.method)fail('Use plain objects')
          return {k:key(p.key,p.computed),v:expr(p.value)}
        })
        return ()=>{
          const obj:Fields=owned(Object.create(null))
          for(const {k,v} of pairs)obj[k()]=v()
          return obj
        }
      }
      case 'CallExpression':return call(n)
      case 'AssignmentExpression':{
        const ref=target(n.left),right=expr(n.right),op=n.operator.slice(0,-1)
        if(op&&!Object.hasOwn(operators,op))fail('Unsupported assignment')
        return ()=>{
          const t=ref(),v=op?operators[op](t.read(),right()):right()
          t.write(v)
          return v
        }
      }
      case 'UpdateExpression':{
        const ref=target(n.argument)
        return ()=>{
          const t=ref(),old=number(t.read()),v=old+(n.operator==='++'?1:-1)
          t.write(v);return n.prefix?v:old
        }
      }
      case 'ConditionalExpression':{
        const test=expr(n.test),yes=expr(n.consequent),no=expr(n.alternate)
        return ()=>test()?yes():no()
      }
      case 'UnaryExpression':{
        const a=expr(n.argument)
        if(n.operator==='!')return ()=>!a()
        if(n.operator==='-')return ()=>number(-number(a()))
        if(n.operator==='+')return ()=>number(a())
        if(n.operator==='~')return ()=>~number(a())
        return fail('Unsupported unary operator')
      }
      case 'LogicalExpression':{
        const a=expr(n.left),b=expr(n.right)
        return n.operator==='&&'?()=>a()&&b():n.operator==='||'?()=>a()||b():()=>a()??b()
      }
      case 'BinaryExpression':{
        if(!Object.hasOwn(operators,n.operator))fail('Unsupported operator')
        const a=expr(n.left),b=expr(n.right),op=env.exact&&n.operator==='**'?(x:Value,y:Value)=>number(Math.fround(number(x)**number(y))):operators[n.operator]
        return ()=>op(a(),b())
      }
      case 'SequenceExpression':{
        const parts=n.expressions.map(expr)
        return ()=>{let v:Value;for(const part of parts)v=part();return v}
      }
      case 'TemplateLiteral':{
        const parts=n.expressions.map(expr)
        return ()=>{
          let str=bounded(n.quasis[0].value.cooked??'')
          for(let j=0;j<parts.length;j++)str=bounded(str+String(scalar(parts[j]()))+(n.quasis[j+1].value.cooked??''))
          return str
        }
      }
      default:return fail('Unsupported expression '+n.type)
    }
  }
  function stmt(n:Node):Line{
    if(++depth>72)fail('Simplify nested blocks')
    const run=statement(n)
    depth--
    return ()=>{spend();return run()}
  }
  function statement(n:Node):Line{
    switch(n.type){
      case 'Program':case 'BlockStatement':{
        names.push(new Map())
        const table=new Map<string,{run?:Routine}>()
        functions.push(table)
        for(const line of n.body)if(line.type==='FunctionDeclaration'){
          if(!line.id||table.has(line.id.name))fail('Use distinct function names')
          table.set(line.id.name,{})
        }
        const lines=n.body.filter(line=>line.type!=='FunctionDeclaration').map(stmt)
        for(const line of n.body)if(line.type==='FunctionDeclaration')table.get(line.id!.name)!.run=routine(line)
        names.pop();functions.pop()
        return ()=>{for(const line of lines){const stop=line();if(stop)return stop}}
      }
      case 'EmptyStatement':return ()=>{}
      case 'ExpressionStatement':{
        const evalExpr=expr(n.expression)
        return ()=>{evalExpr()}
      }
      case 'VariableDeclaration':{
        const defs=n.declarations.flatMap(d=>{
          if(d.id.type==='Identifier'&&(d.init?.type==='ArrowFunctionExpression'||d.init?.type==='FunctionExpression')){
            functions.at(-1)!.set(d.id.name,{run:routine(d.init)})
            return []
          }
          return [{id:declare(d.id),init:d.init?expr(d.init):undefined}]
        })
        return ()=>{for(const d of defs)vars[d.id]=d.init?.()}
      }
      case 'IfStatement':{
        const test=expr(n.test),yes=stmt(n.consequent),no=n.alternate?stmt(n.alternate):null
        return ()=>test()?yes():no?.()
      }
      case 'ForOfStatement':{
        if(n.left.type!=='VariableDeclaration'||n.left.declarations.length!==1||n.await)fail('Use for (let item of array)')
        const array=expr(n.right)
        names.push(new Map());loops++
        const id=declare(n.left.declarations[0].id),body=stmt(n.body)
        names.pop();loops--
        return ()=>{
          const items=array()
          if(!Array.isArray(items))fail('Expected an array in for of')
          for(const item of items){
            vars[id]=item
            const stop=body()
            if(stop==='break')break
            if(stop==='return')return stop
          }
        }
      }
      case 'ForStatement':case 'WhileStatement':{
        names.push(new Map());loops++
        const init=n.type==='ForStatement'&&n.init?(n.init.type==='VariableDeclaration'?stmt(n.init):expr(n.init)):null
        const test=n.test?expr(n.test):null,incr=n.type==='ForStatement'&&n.update?expr(n.update):null
        const body=stmt(n.body)
        names.pop();loops--
        return ()=>{
          init?.()
          while(!test||test()){
            const stop=body()
            if(stop==='break')break
            if(stop==='return')return stop
            incr?.()
          }
        }
      }
      case 'ReturnStatement':{
        const value=n.argument?expr(n.argument):null
        return ()=>{returned=value?.();return 'return'}
      }
      case 'BreakStatement':case 'ContinueStatement':
        if(!loops||n.label)fail('Invalid loop control')
        return ()=>n.type==='BreakStatement'?'break':'continue'
      default:return fail('Unsupported statement '+n.type)
    }
  }
  const run=stmt(ast)
  for(const [name,helper] of functions[0])helper.run=routine(shared.get(name)!)
  if(phase==='update'&&(!hasInput||!hasGoal))fail('Update needs player input and a score, win or loss condition, or emitEvent("sandbox",s.progress) for open-ended play')
  if(slots>1024)fail('Too many variables')
  const budget=(phase==='init'?100000:phase==='draw'?65000:40000)*(env.room??1)
  return ()=>{
    vars.fill(undefined)
    remaining=budget
    if(phase==='draw')temporary=new WeakSet()
    run()
    return budget-remaining
  }
}
