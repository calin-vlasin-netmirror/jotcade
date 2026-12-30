// A 3D model that the AI wrote as a short list of shapes, one line for each.
// The list is what gets stored. The game builds the surface from it, so a
// model takes a few kilobytes and can be changed again later.
export type Recipe={figure:1;name:string;lines:string[]}
export const recipeLimits={lines:120,line:480,bytes:15_000,name:40} as const

export type Vec=[number,number,number]
export const figureShapes=['ball','box','cone','ring','tube','lathe','plate','eyes','smile'] as const
export type FigureShape=typeof figureShapes[number]
export const limbs=['arm','leg','wing','tail','wheel','spin'] as const
export type Limb=typeof limbs[number]
export const sticks=['front','back','side','top','bottom'] as const
export type Stick=typeof sticks[number]
const styles={eyes:['round','dot','angry','sleepy','robot'],smile:['line','open','sad','teeth']} as const

export type Piece={
  shape:FigureShape
  /** Which part of the body moves it. Pairs of limbs carry a number. */
  bone:'body'|'head'|Limb; pair:number
  color:number; fade?:number; lid?:number
  at:Vec; size:Vec; turn:Vec
  /** Points of a tube: x, y, z and two radii. */
  path:number[][]
  /** Radius and height of a turned shape. */
  rings:number[][]
  /** Corners of a flat shape. */
  outline:number[][]
  depth:number; round:number; top:number
  style:string; soft:boolean; mirror:boolean; glow:boolean; loose:boolean; stick?:Stick
}

const number=/^[+-]?(?:\d+\.?\d*|\.\d+)$/
function numbers(text:string|undefined,least:number,most:number,limit:number){
  const parts=(text??'').split(',').filter(Boolean)
  if(parts.length<least||parts.length>most||!parts.every(p=>number.test(p)&&Math.abs(Number(p))<=limit))return
  return parts.map(Number)
}
const color=(text:string|undefined)=>/^#[0-9a-f]{6}$/i.test(text??'')?parseInt(text!.slice(1),16):
  /^#[0-9a-f]{3}$/i.test(text??'')?parseInt([...text!.slice(1)].map(c=>c+c).join(''),16):undefined
const boneName=/^(body|head|arm|leg|wing|tail|wheel|spin)([1-4])?$/
// Words that a model writer reaches for, although the guide names others.
const other:Record<string,string>={front:'leg1',back:'leg2',frontleg:'leg1',backleg:'leg2',hand:'arm',foot:'leg',torso:'body',neck:'head',fin:'wing',ear:'head',
  sphere:'ball',cylinder:'cone',torus:'ring',cube:'box',capsule:'tube',mouth:'smile',eye:'eyes'}

/** One line, or what is wrong with it. */
export function readLine(line:string):Piece|string{
  const words=line.trim().toLowerCase().replace(/\s*,\s*/g,',').split(/\s+/)
  const [first='',second='',third='']=words
  const shape=(other[first]??first) as FigureShape,bone=boneName.exec(other[second.replace(/[-_]?(left|right|l|r)$/,'')]??second.replace(/[-_]?(left|right)$/,''))
  if(!figureShapes.includes(shape))return 'unknown shape "'+first.slice(0,20)+'"'
  if(!bone)return 'unknown body part "'+second.slice(0,20)+'"'
  const paint=color(third)
  if(paint===undefined)return 'the third word must be a color such as #f2a65a'
  const piece:Piece={shape,bone:bone[1] as Piece['bone'],pair:Number(bone[2]??0),color:paint,at:[0,0,0],size:[10,10,10],turn:[0,0,0],path:[],rings:[],outline:[],
    depth:4,round:-1,top:first==='cylinder'?1:0,style:'',soft:false,mirror:false,glow:false,loose:false}
  let placed=false,sized=false
  for(let k=3;k<words.length;k++){
    const word=words[k],triple=()=>numbers(words[++k],3,3,400) as Vec|undefined
    const list=(least:number,most:number)=>{
      const rows:number[][]=[]
      while(k+1<words.length&&/^[+-]?[\d.]/.test(words[k+1])){
        const row=numbers(words[++k],least,most,400)
        if(!row)return
        rows.push(row)
      }
      return rows
    }
    if(word==='at'){const v=triple();if(!v)return 'write "at x,y,z"';piece.at=v;placed=true}
    else if(word==='size'){
      const v=numbers(words[++k],1,3,400)
      if(!v||v.some(n=>n<=0))return 'write "size width,height,depth"'
      piece.size=v.length===1?[v[0],v[0],v[0]]:v.length===2?[v[0],v[1],v[0]]:v as Vec
      sized=true
    }
    else if(word==='turn'||word==='rotate'){const v=triple();if(!v)return 'write "turn x,y,z" in degrees';piece.turn=v}
    else if(word==='path'){
      const rows=list(4,5)
      if(!rows||rows.length<2||rows.length>16||rows.some(r=>r[3]<0||(r[4]??0)<0))return 'write "path x,y,z,radius x,y,z,radius" with 2 to 16 points'
      piece.path=rows.map(r=>r.length===4?[...r,r[3]]:r)
    }
    else if(word==='rings'){
      const rows=list(2,2)
      if(!rows||rows.length<2||rows.length>16||rows.some(r=>r[0]<0))return 'write "rings radius,height radius,height" with 2 to 16 pairs'
      piece.rings=rows
    }
    else if(word==='outline'){
      const rows=list(2,2)
      if(!rows||rows.length<3||rows.length>32)return 'write "outline x,y x,y x,y" with 3 to 32 corners'
      piece.outline=rows
    }
    else if(word==='depth'||word==='round'||word==='top'){
      const v=numbers(words[++k],1,1,400)
      if(!v||v[0]<0)return 'write a number after "'+word+'"'
      piece[word]=v[0]
    }
    else if(word==='fade'||word==='lid'){const v=color(words[++k]);if(v===undefined)return 'write a color after "'+word+'"';piece[word]=v}
    else if(word==='style'){piece.style=words[++k]??''}
    else if(word==='stick'){const v=words[++k] as Stick;if(!sticks.includes(v))return 'stick to front, back, side, top or bottom';piece.stick=v}
    else if(word==='mirror'||word==='glow'||word==='loose'||word==='soft')piece[word]=true
    else return 'unknown word "'+word.slice(0,20)+'"'
  }
  if(shape==='tube'&&!piece.path.length)return 'a tube needs a path'
  if(shape==='lathe'&&!piece.rings.length)return 'a lathe needs rings'
  if(shape==='plate'&&!piece.outline.length)return 'a plate needs an outline'
  if(shape!=='tube'&&!placed)return 'say where it is with "at x,y,z"'
  if(!sized&&!['tube','lathe','plate'].includes(shape))return 'say how large it is with "size width,height,depth"'
  if(shape==='eyes'||shape==='smile'){
    if(!(styles[shape] as readonly string[]).includes(piece.style))piece.style=styles[shape][0]
    piece.stick??='front'
  }
  return piece
}

/** All readable lines, and the reasons why others were left out. */
export function readRecipe(lines:readonly string[]){
  const pieces:Piece[]=[],faults:string[]=[]
  for(const [k,line] of lines.entries()){
    if(!line.trim()||line.trim().startsWith('//'))continue
    const piece=readLine(line)
    if(typeof piece==='string')faults.push('Line '+(k+1)+': '+piece+'.')
    else pieces.push(piece)
  }
  return {pieces,faults}
}
const plain=(text:unknown,most:number):text is string=>typeof text==='string'&&text.length<=most&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/.test(text)
/** Everything that may be stored or built. Nothing in it can reach a script or an address. */
export function isRecipe(value:unknown):value is Recipe{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==3)return false
  const {figure,name,lines}=value as Recipe
  return figure===1&&plain(name,recipeLimits.name)&&!!name.trim()&&Array.isArray(lines)&&lines.length>0&&lines.length<=recipeLimits.lines&&
    lines.every(line=>plain(line,recipeLimits.line)&&typeof readLine(line)!=='string')&&
    new TextEncoder().encode(JSON.stringify(value)).length<=recipeLimits.bytes
}
/** A recipe from what the AI wrote. Unreadable lines are left out while the rest still makes a model. */
export function makeRecipe(name:unknown,written:unknown):{recipe?:Recipe;faults:string[]}{
  if(!Array.isArray(written))return {faults:['The list of shapes is missing.']}
  const faults:string[]=[],lines:string[]=[]
  for(const [k,item] of written.entries()){
    if(typeof item!=='string'){faults.push('Line '+(k+1)+': not a text.');continue}
    const line=item.replace(/\s+/g,' ').replace(/[<>]/g,'').trim()
    if(!line||line.startsWith('//')||line.startsWith('#'))continue
    const piece=line.length>recipeLimits.line?'too long':readLine(line)
    if(typeof piece==='string')faults.push('Line '+(k+1)+': '+piece+'.')
    else if(lines.length<recipeLimits.lines)lines.push(line)
  }
  const title=typeof name==='string'?name.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,recipeLimits.name):''
  const recipe:Recipe={figure:1,name:title||'3D model',lines}
  while(lines.length&&new TextEncoder().encode(JSON.stringify(recipe)).length>recipeLimits.bytes)lines.pop()
  return lines.length>=2&&faults.length<=Math.max(2,lines.length/4)?{recipe,faults}:{faults}
}
