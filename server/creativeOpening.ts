import {parse} from 'acorn'
import type {DrawCommand} from '../src/creative/free/api'
export {exposeBackdrop} from '../src/creative/free/opening'

// A full-screen hit flash with no alpha can hide the entire scene on input,
// even if the initial frame looked correct. Only adjust literal flash tints
// in new AI drawings. Menus, transitions and existing games are untouched.
export function softenFlash(source:string,intent:string){
  if(!/flash/i.test(source)||!source.includes('rect')||
     /(?:opaque|full[- ]screen|opac|tot ecranul|ecran complet)/i.test(intent))return source
  try{
    const statements=parse(source,{ecmaVersion:2022,allowReturnOutsideFunction:true}).body
    let output=source
    for(const stmt of statements.reverse()){
      if(stmt.type!=='IfStatement'||stmt.alternate)continue
      const test=source.slice(stmt.test.start,stmt.test.end)
      if(!/^s(?:\.\w+)*\.\w*flash(?:Timer|Time|Ticks)?(?:\s*>\s*0)?$/i.test(test))continue
      const branch=stmt.consequent
      const line=branch.type==='BlockStatement'&&branch.body.length===1?branch.body[0]:branch
      if(line.type!=='ExpressionStatement'||line.expression.type!=='CallExpression')continue
      const {callee,arguments:args}=line.expression
      if(callee.type!=='Identifier'||callee.name!=='rect'||args.length!==5||
        ![0,0,960,540].every((n,i)=>args[i].type==='Literal'&&args[i].value===n))continue
      const color=args[4]
      if(color.type!=='Literal'||typeof color.value!=='string'||
        !/^#(?:[\da-f]{3}|[\da-f]{6}(?:ff)?)$/i.test(color.value))continue
      const rgb=color.value.length===4?color.value.replace(/[\da-f]/gi,'$&$&'):color.value.slice(0,7)
      output=output.slice(0,color.start)+JSON.stringify(rgb+'26')+output.slice(color.end)
    }
    return output
  }catch{return source}
}

// Only a fresh generated file with an impossible literal angle qualifies.
// Keep valid, dynamic, conditional and creator-authored views intact.
export function recoverCamera(source:string){
  if(!source.includes('camera'))return source
  try{
    const statements=parse(source,{ecmaVersion:2022,allowReturnOutsideFunction:true}).body
    const calls=statements.flatMap(s=>s.type==='ExpressionStatement'&&s.expression.type==='CallExpression'&&
      s.expression.callee.type==='Identifier'?[{name:s.expression.callee.name,args:s.expression.arguments}]:[])
    const cameras=calls.filter(c=>c.name==='camera')
    if(cameras.length!==1)return source
    const args=cameras[0].args
    const angle=args[6]
    if(args.length!==7||angle.type!=='Literal'||angle.value!==0)return source
    const fix=source.slice(0,angle.start)+'55'+source.slice(angle.end)
    const anchors=calls.filter(c=>c.name==='worldLabel')
    if(anchors.length<2)return fix
    // An X-axis opening of a full orbit stacks left/right destinations. A
    // shallow swing from +Z keeps the two anchor labels facing the player.
    const x=args[0],z=args[2]
    if(x.type!=='BinaryExpression'||z.type!=='BinaryExpression'||x.operator!=='*'||z.operator!=='*'||
       x.left.type!=='Literal'||typeof x.left.value!=='number'||x.left.value<1||
       z.left.type!=='Literal'||z.left.value!==x.left.value||
       x.right.type!=='CallExpression'||z.right.type!=='CallExpression'||
       x.right.callee.type!=='Identifier'||x.right.callee.name!=='cos'||
       z.right.callee.type!=='Identifier'||z.right.callee.name!=='sin'||
       x.right.arguments.length!==1||z.right.arguments.length!==1||
       ![args[3],args[5]].every(a=>a.type==='Literal'&&a.value===0))return fix
    const a=x.right.arguments[0],b=z.right.arguments[0]
    const expr=source.slice(a.start,a.end)
    if(expr!==source.slice(b.start,b.end)||!/^s\.[a-zA-Z_]\w*$/.test(expr))return fix
    const radius=x.left.value
    return fix.slice(0,x.start)+radius+'*sin(0.22*sin('+expr+'))'+fix.slice(x.end,z.start)+
      radius+'*cos(0.22*sin('+expr+'))'+fix.slice(z.end)
  }catch{return source}
}

// Only check initial AI proposals. A creator may deliberately cover a complex
// scene with a modal later in play, or choose to import an older project.
export function hiddenPlayfield(commands:DrawCommand[]){
  const tiles:{x:number;y:number;size:number}[]=[]
  let covered=0
  for(const {op,args:a} of commands){
    if(op==='rect'){
      const [x,y,w,h]=a.map(Number)
      if(w*h>960*540*.1&&w>0&&h>0&&/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(a[4]))){
        const inset=Number(a[5])||0
        let hidden=0
        for(const t of tiles)if(t.x-t.size>=x+inset&&t.x+t.size<=x+w-inset&&t.y-t.size>=y+inset&&t.y+t.size<=y+h-inset)hidden++
        if(hidden>=12&&hidden>=tiles.length*.7)covered=tiles.length
      }
      if(w>=22&&h>=22&&Math.max(w,h)<200&&Math.min(w,h)>.6*Math.max(w,h))
        tiles.push({x:x+w/2,y:y+h/2,size:Math.min(w,h)/2})
    }
    if(op==='sprite'&&Number(a[3])>=24)tiles.push({x:Number(a[1]),y:Number(a[2]),size:Number(a[3])/2})
    if(op==='circle'&&Number(a[2])>=16&&Number(a[2])<=70)tiles.push({x:Number(a[0]),y:Number(a[1]),size:Number(a[2])})
  }
  return covered>0&&tiles.length-covered<4
}
