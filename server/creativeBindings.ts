import {parse,type AnyNode as Node} from 'acorn'
import type {CreativeProject} from '../src/creative/types'
import {drawApi} from '../src/creative/free/api'
import {checkProject} from '../src/creative/project'

export function missingName(reason:string){
  return /^(?:init\.js|update\.js|draw\.js|Modules): Unknown variable ([A-Za-z_]\w{0,47})$/.exec(reason)?.[1]
}

// A local correction must be provable from an unconditional initialization,
// not a guessed default. Only generated code reaches this module. Imported
// projects and the runtime always retain their original lexical rules.
function qualify(project:CreativeProject,name:string,base?:CreativeProject):CreativeProject|undefined{
  if(['__proto__','prototype','constructor','s','i','window','document','globalThis','process'].includes(name))return
  const scripts=project.scripts.slice()
  let initialized=Infinity,count=0,ambiguous=false
  for(const [index,file] of scripts.entries()){
    const ast=parse(file.source,{ecmaVersion:2022,allowReturnOutsideFunction:true})
    if(index===0){
      for(const line of ast.body){
        if(line.type!=='ExpressionStatement')continue
        const expr=line.expression
        if(expr.type!=='AssignmentExpression'||expr.operator!=='=')continue
        const left=expr.left
        if(left.type==='MemberExpression'&&!left.computed&&left.object.type==='Identifier'&&
          left.object.name==='s'&&left.property.type==='Identifier'&&left.property.name===name){
          initialized=line.end
          break
        }
      }
      if(!Number.isFinite(initialized))return
    }
    const positions:number[]=[]
    function visit(n:Node,parent?:Node,depth=0){
      if(ambiguous||count>48)return
      if(depth>72){ambiguous=true;return}
      if(n.type==='Identifier'&&n.name===name){
        if(parent?.type==='MemberExpression'&&!parent.computed&&parent.property===n)return
        if(parent?.type==='Property'&&!parent.computed&&parent.key===n&&!parent.shorthand)return
        if(!parent||parent.type==='VariableDeclarator'&&parent.id===n||
          parent.type==='Property'&&parent.shorthand||parent.type==='CallExpression'&&parent.callee===n||
          parent.type==='FunctionDeclaration'||parent.type==='FunctionExpression'||parent.type==='ArrowFunctionExpression'||
          (index===0&&n.start<initialized)||file.source.slice(n.start,n.end)!==name){
          ambiguous=true
          return
        }
        positions.push(n.start)
        count++
        return
      }
      for(const child of Object.values(n)){
        if(Array.isArray(child)){
          for(const next of child)if(next?.type)visit(next,n,depth+1)
        }else if(child?.type)visit(child,n,depth+1)
      }
    }
    visit(ast)
    if(ambiguous||count>48)return
    if(positions.length){
      if(base?.scripts.some(f=>f.id===file.id&&f.source===file.source))return
      let source=file.source
      for(const pos of positions.sort((a,b)=>b-a))source=source.slice(0,pos)+'s.'+source.slice(pos)
      scripts[index]={...file,source}
    }
  }
  if(count)return {...project,scripts}
}

export function recoverBindings(project:CreativeProject,reason:string,base?:CreativeProject){
  const seen=new Set<string>()
  let draft=project
  try{
    for(let j=0;j<4;j++){
      const name=missingName(reason)
      if(!name||seen.has(name))return
      seen.add(name)
      const next=qualify(draft,name,base)
      if(!next)return
      const [failure]=checkProject(next)
      if(!failure)return next
      reason=failure
      draft=next
    }
  }catch{/* Keep the original validation finding for the model's repair. */}
}

export function repairAdvice(problem:string,format?:unknown){
  const op=/^(?:Invalid|Check) ([A-Za-z]+) arguments?\b/.exec(problem)?.[1]
  if(op&&Object.hasOwn(drawApi,op)&&op!=='surface'&&op!=='backdrop'){
    const spec=drawApi[op as keyof typeof drawApi]
    const advice='Review every call, including loops, helpers and the initial frame. Use '+op+'('+spec+'). Optional trailing arguments go last. Use finite numbers and quoted hex colors, no options object or extra alpha.'
    if((op==='sprite'||op==='model')&&/argument kind\b/.test(problem))
      return advice+' Inspect every kind including conditionals and arrays. Use ONLY the listed built-in names. For custom objects assemble the requested silhouette from '+(op==='model'?'box, cylinder, cone and sphere':'rect, line and circle')+' calls. Keep all controls and state unchanged.'
    if(op!=='line'||format!=='3d')return advice
    return advice+' That signature is for screen space only. A world stroke takes 7 or 8 arguments: line(x1,y1,z1,x2,y2,z2,color,width). Use a positive numeric width, e.g. 0.04. Check both endpoints, remove zero-width strokes and do not pass vectors.'
  }
  if(missingName(problem))return [
    'A bare name is undefined in its file. Trace every variable across init, draw and each module.',
    'Initialize persistent data as s.field in init, then use s.field everywhere. A local let or const cannot cross files or systems.',
    'Check for unquoted labels, colors and material names. Define loop indices with let. Do not invent placeholder state.',
  ].join(' ')
  if(/^(?:Expected (?:a finite number|an array|an object|a primitive value)|Missing object for |Cannot save undefined)/.test(problem))
    return 'Trace each missing value from tick zero. Initialize every field on s before use. Check indices and types, including draw before input. Use finite numbers and valid arrays.'
  if(/^(?:Draw a visible|An opaque rectangle|Draw one backdrop|Invalid (?:surface|backdrop)|Check (?:surface|backdrop))/.test(problem))
    return 'Start draw with one backdrop only. Use a compact visible play area and draw the character and pickups on top. 3D needs a world object. Only use documented material and backdrop names.'
  if(/^(?:Game state too large|Cyclic game state|Operation budget exceeded|Reduce draw calls|Saved state too large|String too long)/.test(problem))
    return 'Reduce iteration counts and decorative objects. Save only compact progress and generate scenery from loops. Retain all mechanics.'
  return ''
}
