import {parse} from 'acorn'

// The renderer respects draw order. Some generated files choose a panorama
// and immediately bury it under an opaque fallback. Only remove constant
// fallbacks on generation or an explicit Studio background switch. Keep dynamic lighting,
// conditional scenes, handmade scripts and requested color backgrounds intact.
export function exposeBackdrop(source:string,intent:string){
  if(!source.includes('backdrop')||!/(?:clear|sky|gradient|rect)\s*\(/.test(source)||
    /#[a-f0-9]{3,8}\b|\b(?:gradient|solid colou?r|flat colou?r|monocrom|uniform|uni)\b/i.test(intent))return source
  let selected=false
  const cuts:{start:number;end:number}[]=[]
  try{
    const body=parse(source,{ecmaVersion:2022,allowReturnOutsideFunction:true}).body
    for(const stmt of body){
      if(stmt.type==='EmptyStatement')continue
      if(stmt.type!=='ExpressionStatement'||stmt.expression.type!=='CallExpression'||stmt.expression.callee.type!=='Identifier')break
      const {callee,arguments:args}=stmt.expression
      if(callee.name==='camera')continue
      if(callee.name==='backdrop'){
        if(selected||args.length!==1||args[0].type!=='Literal')return source
        selected=true
        continue
      }
      if(callee.name==='rect'){
        // Only a literal, square-cornered, opaque fill of the entire viewport.
        // Smaller panels, translucent tints and animated masks are intentional.
        if(!selected||(args.length!==5&&args.length!==6)||
          ![0,0,960,540].every((n,i)=>args[i].type==='Literal'&&args[i].value===n)||
          (args.length===6&&(args[5].type!=='Literal'||args[5].value!==0))||
          args[4].type!=='Literal'||typeof args[4].value!=='string'||
          !/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{6}ff)$/i.test(args[4].value))break
        cuts.push(stmt)
        continue
      }
      if(!['clear','gradient','sky'].includes(callee.name))break
      if(!args.length||!args.every(a=>a.type==='Literal'&&typeof a.value==='string'&&/^#[a-f0-9]{3,8}$/i.test(a.value)))return source
      if(selected)cuts.push(stmt)
    }
  }catch{return source}
  for(const {start,end} of cuts.reverse())source=source.slice(0,start)+';'+source.slice(end)
  return source
}
