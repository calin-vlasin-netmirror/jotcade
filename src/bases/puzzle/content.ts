import {foldLetter} from '../../creative/free/typing'
import type {Entry,Locale,Puzzle,PuzzleSpec} from './types'

// Turns the creator's words into what the game reads. Everything slow, such as
// laying out a crossword, happens here once and not while somebody plays.
export type Random=()=>number
export function randomFrom(text:string):Random{
  let seed=[...text].reduce((n,c)=>(n*31+c.codePointAt(0)!)%2147483647,7)||7
  return ()=>(seed=seed*16807%2147483647)/2147483647
}
const mixed=<T>(list:T[],random:Random)=>{
  const out=[...list]
  for(let k=out.length-1;k>0;k--){const j=Math.floor(random()*(k+1));[out[k],out[j]]=[out[j],out[k]]}
  return out
}
/** The letters that are compared and typed, or nothing for anything but one plain word. */
export function foldWord(word:string){
  const letters=[...word.normalize('NFC').toUpperCase()].map(foldLetter)
  return letters.every(letter=>letter.length===1&&/\p{L}/u.test(letter)&&!/[\u0590-\u08ff]/.test(letter))?letters.join(''):''
}
const upper=(word:string)=>word.normalize('NFC').toUpperCase()
const once=<T>(list:T[],key:(item:T)=>string)=>{const seen=new Set<string>();return list.filter(item=>{const k=key(item);return !!k&&!seen.has(k)&&!!seen.add(k)})}
const size=(list:Entry[])=>list.reduce((n,entry)=>n+entry.items.length,0)
/** Words that need only the given letters, each as often as it is there. */
function madeFrom(word:string,letters:string){
  const left=[...letters]
  return [...word].every(letter=>{const at=left.indexOf(letter);if(at<0)return false;left.splice(at,1);return true})
}
const rules:Record<Puzzle,{sift:(list:Entry[])=>Entry[];least:number;most:number;enough?:(list:Entry[])=>boolean;need:string}|null>={
  guess:{least:1,most:1,need:'at least 20 words with the same number of letters',enough:list=>size(list)>=20,sift:list=>{
    const words=once(list.flatMap(entry=>entry.items).filter(word=>/^.{4,7}$/u.test(foldWord(word))),foldWord)
    const counts=new Map<number,number>()
    for(const word of words)counts.set(foldWord(word).length,(counts.get(foldWord(word).length)??0)+1)
    const length=[...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]
    return words.length?[{name:list[0].name,items:words.filter(word=>foldWord(word).length===length).slice(0,90)}]:[]
  }},
  search:{least:3,most:12,need:'at least 3 themes with 6 words of 3 to 9 letters',sift:list=>list.map(entry=>({name:entry.name,
    items:once(entry.items.filter(word=>/^.{3,9}$/u.test(foldWord(word))),foldWord).slice(0,12)})).filter(entry=>entry.items.length>=6)},
  cross:{least:18,most:48,need:'at least 18 clues with one answer of 3 to 9 letters',sift:list=>once(list.filter(entry=>{
    const word=foldWord(entry.items[0]??'')
    return /^.{3,9}$/u.test(word)&&!foldWord(entry.name.replace(/[^\p{L}]/gu,'')).includes(word)
  }).map(entry=>({name:entry.name,items:[entry.items[0]]})),entry=>foldWord(entry.items[0]))},
  groups:{least:8,most:20,need:'at least 8 groups of 4 things',sift:list=>once(list.map(entry=>({name:entry.name,
    items:once(entry.items,item=>item.toLowerCase()).slice(0,6)})).filter(entry=>entry.items.length>=4),entry=>entry.name.toLowerCase())},
  wheel:{least:4,most:16,need:'at least 4 sets of letters with 5 words each',sift:list=>once(list.map(entry=>{
    const letters=foldWord(entry.name)
    const items=once([entry.name,...entry.items].filter(word=>foldWord(word).length>=3&&madeFrom(foldWord(word),letters)),foldWord).slice(0,14)
    return {name:entry.name,items:/^.{5,8}$/u.test(letters)?items:[]}
  }).filter(entry=>entry.items.length>=5),entry=>foldWord(entry.name))},
  quiz:{least:8,most:40,need:'at least 8 questions with 4 different answers',sift:list=>once(list.map(entry=>({name:entry.name,
    items:once(entry.items,item=>item.toLowerCase()).slice(0,4)})).filter(entry=>entry.items.length===4),entry=>entry.name.toLowerCase())},
  pairs:{least:6,most:24,need:'at least 6 pairs',sift:list=>once(once(list.map(entry=>({name:entry.name,items:entry.items.slice(0,1)}))
    .filter(entry=>entry.items.length&&entry.name.toLowerCase()!==entry.items[0].toLowerCase()),entry=>entry.name.toLowerCase()),entry=>entry.items[0].toLowerCase())},
  pipes:null,mirrors:null,lights:null,push:null,sort:null,merge:null,blocks:null,numbers:null,match:null,
}
/** Keeps the entries that work. Throws when too few are left. Boards have no content. */
export function siftContent(puzzle:Puzzle,list:Entry[]):Entry[]{
  const rule=rules[puzzle]
  if(!rule||puzzle==='pairs'&&!list.length)return []
  const kept=list.length?rule.sift(list).slice(0,rule.most):[]
  if(kept.length<rule.least||rule.enough&&!rule.enough(kept))throw Error('Give '+rule.need)
  return kept
}

export type Grid={c:number;r:number;w:[number,number,number,0|1][]}
/** Small crosswords. Each word is [entry, column, row, down]. */
export function crosswords(words:string[],random:Random,most=12):Grid[]{
  const uses=words.map(()=>0),grids:Grid[]=[],[wide,high]=[14,7]
  const layout=(order:number[]):Grid=>{
    const cells=new Map<number,string>(),put:Grid['w']=[],key=(x:number,y:number)=>(y+20)*100+x+20
    let box=[0,0,0,0]
    const add=(at:number,x:number,y:number,down:0|1)=>{
      const word=words[at]
      for(let j=0;j<word.length;j++)cells.set(key(x+(down?0:j),y+(down?j:0)),word[j])
      const [ex,ey]=[x+(down?0:word.length-1),y+(down?word.length-1:0)]
      box=put.length?[Math.min(box[0],x),Math.min(box[1],y),Math.max(box[2],ex),Math.max(box[3],ey)]:[x,y,ex,ey]
      put.push([at,x,y,down])
    }
    // A word may touch others only where the letters cross.
    const crossings=(word:string,x:number,y:number,down:0|1)=>{
      const [dx,dy]=down?[0,1]:[1,0],n=word.length
      if(Math.max(box[2],x+dx*(n-1))-Math.min(box[0],x)>=wide||Math.max(box[3],y+dy*(n-1))-Math.min(box[1],y)>=high)return 0
      if(cells.has(key(x-dx,y-dy))||cells.has(key(x+dx*n,y+dy*n)))return 0
      let hits=0
      for(let j=0;j<n;j++){
        const [u,v]=[x+dx*j,y+dy*j],there=cells.get(key(u,v))
        if(there!==undefined){if(there!==word[j])return 0;hits++}
        else if(cells.has(key(u+dy,v+dx))||cells.has(key(u-dy,v-dx)))return 0
      }
      return hits===n?0:hits
    }
    for(const at of order){
      const word=words[at]
      if(put.length>7)break
      if(!put.length){if(word.length>4)add(at,0,0,0);continue}
      let best:{x:number;y:number;down:0|1;rate:number}|undefined
      for(const [other,ox,oy,od] of put)for(let a=0;a<words[other].length;a++)for(let b=0;b<word.length;b++){
        if(words[other][a]!==word[b])continue
        const down=(1-od) as 0|1,x=od?ox-b:ox+a,y=od?oy+a:oy-b,hits=crossings(word,x,y,down)
        if(!hits)continue
        const spread=(Math.max(box[2],x)-Math.min(box[0],x))+2*(Math.max(box[3],y)-Math.min(box[1],y)),rate=hits*20-spread+random()*3
        if(!best||rate>best.rate)best={x,y,down,rate}
      }
      if(best)add(at,best.x,best.y,best.down)
    }
    return {c:box[2]-box[0]+1,r:box[3]-box[1]+1,w:put.map(([at,x,y,down])=>[at,x-box[0],y-box[1],down])}
  }
  for(let n=0;n<most;n++){
    let best:Grid|undefined,rate=-1
    for(let go=0;go<8;go++){
      // Words that were used least come first, so all of them get their turn.
      const order=mixed(words.map((_,k)=>k),random).sort((a,b)=>uses[a]-uses[b]||(words[b].length>4?1:0)-(words[a].length>4?1:0))
      const made=layout(order),value=made.w.length*4-made.w.reduce((sum,[at])=>sum+uses[at],0)
      if(value>rate){rate=value;best=made}
    }
    if(!best||best.w.length<4)break
    for(const [at] of best.w)uses[at]++
    grids.push(best)
    if(uses.every(k=>k>1))break
  }
  if(grids.length<3)throw Error('Give more words that share letters')
  return grids
}

/** A question or a goal in at most `most` lines of about the same length. */
export function broken(text:string,width:number,most:number){
  const lines=['']
  for(const word of text.split(' ')){
    const line=lines.at(-1)!
    if(line&&line.length+word.length+1>width&&lines.length<most)lines.push(word)
    else lines[lines.length-1]=line?line+' '+word:word
  }
  return lines
}
type Key=[string,number,number,number]
const latin:Partial<Record<Locale,string[]>>={fr:['AZERTYUIOP','QSDFGHJKLM','WXCVBN'],de:['QWERTZUIOP','ASDFGHJKL','YXCVBNM'],es:['QWERTYUIOP','ASDFGHJKLÑ','ZXCVBNM']}
/** The keyboard on screen: letter, centre and width of every key. */
export function keyboard(letters:string[],locale:Locale):Key[]{
  let lines=latin[locale]??['QWERTYUIOP','ASDFGHJKL','ZXCVBNM']
  if(letters.some(letter=>!lines.join('').includes(letter))){
    const all=[...new Set(letters)].sort((a,b)=>a.localeCompare(b)),per=Math.ceil(all.length/3)
    if(per>13)throw Error('These words use too many different letters for a keyboard')
    lines=[all.slice(0,per).join(''),all.slice(per,per*2).join(''),all.slice(per*2).join('')]
  }
  return lines.flatMap((line,row):Key[]=>{
    const last=row===2,step=Math.min(82,(last?690:916)/Math.max(1,line.length)),y=380+row*58
    const keys=[...line].map((letter,k):Key=>[letter,Math.round(480+(k-(line.length-1)/2)*step),y,Math.round(step-7)])
    return last?[['Enter',82,y,116],...keys,['Backspace',878,y,116]]:keys
  })
}

const each=(spec:PuzzleSpec)=>({easy:1.4,normal:1,hard:.78})[spec.level]*spec.tune.time/100
const quizRound=(count:number)=>Math.max(3,Math.min(5,Math.floor(count/3)))
/** The fields that only one puzzle needs. */
export function contentFields(spec:PuzzleSpec):Record<string,unknown>{
  const {puzzle,content}=spec,random=randomFrom(spec.title+puzzle)
  const words=content.flatMap(entry=>entry.items)
  switch(puzzle){
    case 'guess':{
      const list=mixed(words,random)
      return {list:list.map(foldWord),show:list.map(upper),len:foldWord(list[0]).length,pad:keyboard([...list.map(foldWord).join('')],spec.locale)}
    }
    case 'search':return {sets:content.map(entry=>({name:entry.name,list:entry.items.map(foldWord),show:entry.items.map(upper)})),
      wx:[1,0,1,1,-1,0,-1,-1],wy:[0,1,1,-1,0,-1,-1,1]}
    case 'cross':{
      const list=words.map(foldWord)
      return {list,show:words.map(upper),clues:content.map(entry=>entry.name),grids:crosswords(list,random),pad:keyboard([...list.join('')],spec.locale)}
    }
    case 'groups':return {packs:mixed(content,random).map(entry=>({name:entry.name,w:entry.items}))}
    case 'wheel':return {wheels:mixed(content,random).map(entry=>{
      // Short words come first. The word that uses every letter is always asked for.
      const [whole,...rest]=entry.items.map(word=>({t:foldWord(word),s:upper(word)})).sort((a,b)=>b.t.length-a.t.length)
      const list=[...rest.reverse().slice(0,3),whole,...rest.slice(3)]
      return {l:foldWord(entry.name),w:list.map(item=>item.t),s:list.map(item=>item.s)}
    })}
    case 'quiz':return {asks:mixed(content,random).map(entry=>({q:broken(entry.name,44,3),a:entry.items})),per:quizRound(content.length)}
    case 'pairs':return {pairs:content.length?mixed(content,random).map(entry=>[entry.name,entry.items[0]]):spec.pieces.map((_,k)=>[k,k])}
    default:return {}
  }
}
/** How many entries the game walks through, for the order in which they come. */
export const contentCount=(fields:Record<string,unknown>)=>{
  const list=['grids','sets','packs','wheels','asks','pairs','list'].map(name=>fields[name]).find(Array.isArray)
  return list?.length??1
}
/** The clock of one round in ticks. */
export function roundTicks(spec:PuzzleSpec){
  const seconds:Record<Puzzle,number>={guess:180,search:150,cross:260,groups:180,wheel:160,quiz:16*quizRound(spec.content.length),pairs:80,
    pipes:100,mirrors:80,lights:80,push:180,sort:150,merge:240,blocks:170,numbers:420,match:120}
  return Math.round(seconds[spec.puzzle]*each(spec))*30
}
