// Makes the hand-checked rooms, tubes and number grids of the puzzle base.
// Every level is solved here, so a game never has to search for a solution.
// Run: node scripts/puzzle-levels.mjs
import {writeFileSync} from 'node:fs'

let seed=20261229
const random=()=>(seed=seed*16807%2147483647)/2147483647
const dice=n=>Math.floor(random()*n)
const mixed=list=>{for(let k=list.length-1;k>0;k--){const j=dice(k+1);[list[k],list[j]]=[list[j],list[k]]}return list}
const letter=n=>String.fromCharCode(48+n)

// Pushing. Rooms of 9 by 7 fields. Starts at the goals and pulls the boxes back
// as far as possible, so the start is the hardest position of the room.
const cols=9,rows=7,steps=[-cols,1,cols,-1]
const beside=(k,d)=>d===1&&k%cols===cols-1||d===3&&k%cols===0?-1:k+steps[d]<0||k+steps[d]>=cols*rows?-1:k+steps[d]
function area(from,wall,boxes){
  const seen=new Uint8Array(63);seen[from]=1
  const line=[from];let low=from
  for(const k of line)for(let d=0;d<4;d++){const q=beside(k,d);if(q>=0&&!wall[q]&&!seen[q]&&!boxes.includes(q)){seen[q]=1;line.push(q);if(q<low)low=q}}
  return {seen,low}
}
function room(many){
  const wall=new Uint8Array(63)
  for(let k=0;k<63;k++)if(k<cols||k>=54||k%cols===0||k%cols===8)wall[k]=1
  for(let n=5+dice(6);n>0;n--)wall[10+dice(7)+dice(5)*cols]=1
  const floor=[...wall.keys()].filter(k=>!wall[k])
  if(floor.length<18)return
  const start=area(floor[0],wall,[])
  if(floor.some(k=>!start.seen[k]))return
  const goals=mixed([...floor]).slice(0,many).sort((a,b)=>a-b)
  const known=new Map(),line=[]
  const add=(boxes,man,back)=>{
    const {seen,low}=area(man,wall,boxes),key=boxes.join()+'/'+low
    if(known.has(key))return
    known.set(key,back);line.push({boxes,seen,low,key})
  }
  for(const k of floor)if(!goals.includes(k))add(goals,k,null)
  let last
  for(let at=0;at<line.length&&at<60000;at++){
    const {boxes,seen,key}=last=line[at]
    for(let b=0;b<many;b++)for(let d=0;d<4;d++){
      // The box moved in direction d to get here. Pull it back.
      const from=beside(boxes[b],(d+2)%4),man=from<0?-1:beside(from,(d+2)%4)
      if(man<0||wall[from]||wall[man]||boxes.includes(from)||boxes.includes(man)||!seen[from])continue
      const next=boxes.map((q,j)=>j===b?from:q).sort((x,y)=>x-y)
      add(next,man,{key,from,d})
    }
  }
  if(line.length>=60000)return
  const way=[]
  for(let back=known.get(last.key);back;back=known.get(back.key))way.push(letter(back.from)+back.d)
  if(last.boxes.some(k=>goals.includes(k)))return
  const man=mixed([...last.seen.keys()].filter(k=>last.seen[k]))[0]
  const map=[...wall.keys()].map(k=>wall[k]?'#':goals.includes(k)?'+':last.boxes.includes(k)?'o':k===man?'@':'.').join('')
  // The player may start on a goal field, which the map cannot show.
  return map.includes('@')?{map,way:way.join('')}:undefined
}
function rooms(many,least,most,count){
  const found=[]
  for(let go=0;go<60000&&found.length<count;go++){
    const made=room(many),length=(made?.way.length??0)/2
    if(length>=least&&length<=most)found.push(made)
  }
  if(found.length<count)throw Error('Only '+found.length+' rooms with '+many+' boxes')
  return found.sort((a,b)=>a.way.length-b.way.length)
}

// Sorting. Tubes hold four things, the last letter lies on top.
function tubes(colors){
  const all=mixed(Array.from({length:colors*4},(_,k)=>'abcdefg'[k%colors]))
  const start=[...Array.from({length:colors},(_,k)=>all.slice(k*4,k*4+4).join('')),'','']
  if(start.some(t=>/(.)\1\1/.test(t)))return
  const breaks=list=>list.reduce((n,t)=>n+[...t].filter((c,k)=>k&&c!==t[k-1]).length,0)
  const bottoms=list=>{const low=list.filter(Boolean).map(t=>t[0]);return low.length-new Set(low).size}
  const rate=list=>breaks(list)+bottoms(list)
  const done=list=>list.every(t=>!t||t.length===4&&/^(.)\1*$/.test(t))
  const heaps=Array.from({length:120},()=>[]),seen=new Set()
  heaps[rate(start)].push({list:start,way:'',n:0})
  for(let f=0,looked=0;f<120&&looked<250000;){
    const item=heaps[f].pop()
    if(!item){f++;continue}
    const key=[...item.list].sort().join('/')
    if(seen.has(key))continue
    seen.add(key);looked++
    if(done(item.list))return {tubes:start.slice(0,colors).join('/'),way:item.way}
    for(let a=0;a<start.length;a++){
      const from=item.list[a];if(!from)continue
      const top=from.at(-1);let size=1
      while(from.at(-1-size)===top)size++
      for(let b=0,empty=false;b<start.length;b++){
        const to=item.list[b]
        if(a===b||to.length>3||to&&to.at(-1)!==top)continue
        if(!to){if(empty||size===from.length)continue;empty=true}
        const n=Math.min(size,4-to.length),list=item.list.slice()
        list[a]=from.slice(0,-n);list[b]=to+top.repeat(n)
        const next={list,way:item.way+a+b,n:item.n+1}
        const cost=next.n+rate(list)
        if(cost<120)heaps[cost].push(next)
        if(cost<f)f=cost
      }
    }
  }
}
function stands(colors,count){
  const found=[]
  while(found.length<count){const made=tubes(colors);if(made)found.push(made)}
  return found.sort((a,b)=>a.way.length-b.way.length)
}

// Numbers. A given digit is a letter (a is 1), a hidden one stays a digit.
function solutions(grid,size,w,h,most){
  const full=(1<<size)-1,row=Array(size).fill(0),col=Array(size).fill(0),box=Array(size).fill(0)
  const boxOf=k=>Math.floor(Math.floor(k/size)/h)*(size/w)+Math.floor(k%size/w)
  const open=[]
  grid.forEach((v,k)=>{if(!v)open.push(k);else{const m=1<<v-1;row[Math.floor(k/size)]|=m;col[k%size]|=m;box[boxOf(k)]|=m}})
  let count=0,answer
  const go=()=>{
    let best=-1,few=99,mask=0
    for(let j=0;j<open.length;j++){
      const k=open[j];if(grid[k])continue
      const free=full&~(row[Math.floor(k/size)]|col[k%size]|box[boxOf(k)])
      let n=0;for(let m=free;m;m&=m-1)n++
      if(n<few){few=n;best=k;mask=free}
    }
    if(best<0){count++;answer??=[...grid];return count>=most}
    const r=Math.floor(best/size),c=best%size,b=boxOf(best)
    const list=mixed(Array.from({length:size},(_,v)=>v).filter(v=>mask>>v&1))
    for(const v of list){
      const m=1<<v
      grid[best]=v+1;row[r]|=m;col[c]|=m;box[b]|=m
      if(go())return true
      grid[best]=0;row[r]&=~m;col[c]&=~m;box[b]&=~m
    }
    return false
  }
  go()
  return {count,answer}
}
function numbers(size,w,h,givens){
  const {answer}=solutions(Array(size*size).fill(0),size,w,h,1),grid=[...answer]
  let left=size*size
  for(const k of mixed([...grid.keys()])){
    if(left<=givens)break
    const v=grid[k];grid[k]=0
    if(solutions([...grid],size,w,h,2).count>1)grid[k]=v;else left--
  }
  return left<=givens?answer.map((v,k)=>grid[k]?'abcdefghi'[v-1]:v).join(''):undefined
}
function grids(size,w,h,givens,count){
  const found=[]
  while(found.length<count){const made=numbers(size,w,h,givens);if(made)found.push(made)}
  return found
}

const levels={
  push:[...rooms(2,6,11,14),...rooms(3,12,20,16),...rooms(3,21,34,14)],
  sort:[...stands(4,10),...stands(5,12),...stands(6,12),...stands(7,12)],
  small:grids(6,3,2,14,8),numbers:[...grids(9,3,3,40,6),...grids(9,3,3,34,6),...grids(9,3,3,29,6)],
}
const lines=list=>'[\n'+list.map(item=>'  '+(typeof item==='string'?`'${item}'`:'['+Object.values(item).map(v=>`'${v.replace(/\\/g,'\\\\')}'`).join(',')+']')+',').join('\n')+'\n]'
writeFileSync(new URL('../src/bases/puzzle/levels.ts',import.meta.url),`// Made by scripts/puzzle-levels.mjs, easiest first. Every level is solved there.
/** Rooms of 9 by 7: # wall, @ player, o thing to push, + its place. Then the pushes: field (character code - 48) and direction. */
export const pushLevels:[string,string][]=${lines(levels.push)}
/** Tubes with the last letter on top, then the moves from tube to tube. Two empty tubes are added. */
export const sortLevels:[string,string][]=${lines(levels.sort)}
/** Number grids of 6 by 6 and 9 by 9. Letters are given digits, a is 1. */
export const smallGrids=${lines(levels.small)}
export const numberGrids=${lines(levels.numbers)}
`)
console.log(Object.entries(levels).map(([k,v])=>k+' '+v.length).join(', '))
