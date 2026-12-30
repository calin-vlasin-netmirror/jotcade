import {createFree,packFree} from '../../creative/free/game'
import {packDay,packLetter} from '../../creative/free/typing'
import type {CreativeProject} from '../../creative/types'
import {readState} from '../action/pilot'
import {buildPuzzle,cleanPuzzle} from './index'
import type {Puzzle,PuzzleSpec} from './types'

// A test player for the puzzle base. It reads the board, needs about as long as
// a person for every move and uses the same taps and keys, so a win proves that
// the puzzle can be solved within its limits.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
export type PuzzleResult={status:'running'|'won'|'lost';tick:number;score:number;round:number;moves:number;lives:number
  update:number;draw:number;commands:number;events:Record<string,unknown>;tape:number[]}
const [left,right,up,down,click]=[1,2,4,8,128]
const arrows=[up,right,down,left]
/** Ticks that a person thinks before a move. */
const thought:Record<Puzzle,number>={guess:240,search:210,cross:12,groups:300,wheel:150,quiz:120,pairs:45,pipes:18,mirrors:70,lights:55,push:12,sort:50,merge:14,blocks:60,numbers:150,match:70}

export function flyPuzzle(project:CreativeProject,{skill=2,limit=30_000,look=0,day=0,pace=1,seed:own=0}={}):PuzzleResult{
  const sim=createFree(project),puzzle=(/"puzzle":"(\w+)"/.exec(project.scripts[0].source)?.[1]??'quiz') as Puzzle
  const out={update:0,draw:0,commands:0},tape:number[]=[],events:Record<string,unknown>={}
  let at=[480,270],line:number[]=day?[packDay(day)]:[],wait=4,seed=77+own*7919,round=0,words:string[]=[]
  const random=()=>(seed=seed*16807%2147483647)/2147483647
  const some=<T>(list:T[])=>list[Math.floor(random()*list.length)]
  const tap=(x:number,y:number)=>{at=[x,y];line.push(packFree(click,x,y),packFree(0,x,y),packFree(0,x,y))}
  const press=(bits:number)=>line.push(packFree(bits,at[0],at[1]),packFree(0,at[0],at[1]))
  const type=(text:string[])=>{for(const letter of text)line.push(packLetter(letter==='Enter'?'\r':letter),packFree(0,at[0],at[1]))}
  const field=(s:State,n:number)=>{const q=s.spots.find((q:State)=>q.n===n);if(q)tap(q.x,q.y)}
  const button=(s:State,k:string)=>{const q=s.spots.find((q:State)=>q.k===k);if(q)tap(q.x,q.y)}
  const beside=(s:State,k:number,d:number)=>d===0?k-s.gc:d===1?(k%s.gc<s.gc-1?k+1:-1):d===2?(k+s.gc<s.gc*s.gr?k+s.gc:-1):k%s.gc?k-1:-1

  const moves:Record<Puzzle,(s:State,b:State)=>void>={
    guess(s,b){
      if(b.over>0)return
      if(!b.rows.length)words=s.list
      // Only words that agree with every colour so far.
      const judge=(word:string,guess:string[])=>{
        const m:number[]=guess.map((c,j)=>c===word[j]?3:1),rest=[...word].filter((c,j)=>c!==guess[j])
        guess.forEach((c,j)=>{if(m[j]===1&&rest.includes(c)){m[j]=2;rest.splice(rest.indexOf(c),1)}})
        return m.join()
      }
      words=words.filter(word=>b.rows.every((row:State)=>judge(word,row.t)===row.m.join()))
      type([...some(skill>1||random()<.6?words:s.list as string[]),'Enter'])
    },
    search(s,b){const w=b.w.find((w:State)=>!w.f);if(w){field(s,w.a);field(s,w.z)}},
    cross(s,b){
      const w=b.w[b.at],k=w.c[b.pos]
      if(w.f){type(['Enter']);return}
      type([skill<2&&random()<.03?some(s.pad.filter((q:State)=>q[0].length===1) as string[][])[0]:b.sol[k]])
    },
    groups(s,b){
      const g=b.t[0].g
      for(const k of b.sel)if(b.t[k].g!==g){field(s,k);return}
      const next=b.t.findIndex((q:State,k:number)=>q.g===g&&!b.sel.includes(k))
      if(b.sel.length<4)field(s,next);else button(s,'ok')
      wait=b.sel.length?-1:wait
    },
    wheel(s,b){const w=b.w.find((w:State)=>!w.f);if(w)type([...w.t,'Enter'])},
    quiz(s,b){if(!b.t)field(s,skill<2&&random()<.12?b.order.indexOf(1):b.order.indexOf(0))},
    pairs(s,b){
      if(b.t)return
      const a=b.a>=0?b.a:b.c.findIndex((c:State)=>!c.f),z=b.c.findIndex((c:State,k:number)=>k!==a&&c.p===b.c[a].p)
      const hidden=project.scripts[0].source.includes('"hidden":true')
      if(b.a<0)field(s,a)
      else field(s,hidden&&random()<.35?some([...b.c.keys()].filter(k=>k!==a&&!b.c[k].f)):z)
    },
    pipes(s,b){const k=b.m.findIndex((m:number,j:number)=>m!==b.want[j]);if(k>=0)field(s,k)},
    mirrors(s,b){const k=b.turns.find((k:number)=>b.m[k]!==b.want[k]);if(k!==undefined)field(s,k)},
    lights(s,b){const k=b.want.indexOf(1);if(k>=0)field(s,k)},
    push(s,b){
      if(b.walk.length)return
      if(b.off){button(s,'#undo');return}
      const v=b.way[b.done],k=Math.floor(v/4),d=v%4,behind=beside(s,k,(d+2)%4)
      if(b.p===behind)press(arrows[d]);else field(s,behind)
    },
    sort(s,b){
      if(b.off){button(s,'#undo');return}
      if(b.sel>=0){field(s,b.sel);return}
      const v=b.way[b.done];field(s,Math.floor(v/10));field(s,v%10)
    },
    merge(s,b){press(arrows[slideWell(b.g,s.chain,skill>1?3:1)])},
    blocks(s,b){
      if(!b.dealt)return
      let best:{k:number;cell:number;rate:number}|undefined
      b.hand.forEach((h:State,k:number)=>{
        if(!h)return
        const shape=s.shapes[h.s]
        for(let r=0;r+shape.h<=8;r++)for(let c=0;c+shape.w<=8;c++){
          const rate=placeWell(b.g,shape.c,r*8+c)
          if(rate!==undefined&&(!best||rate>best.rate))best={k,rate,cell:(r+Math.floor((shape.h-1)/2))*8+c+Math.floor((shape.w-1)/2)}
        }
      })
      if(best){button(s,'take'+best.k);field(s,best.cell)}
    },
    numbers(s,b){
      const k=b.fix.indexOf(0)
      if(k<0)return
      field(s,k);type([String(skill<2&&random()<.05?b.sol[k]%b.z+1:b.sol[k])])
    },
    match(s,b){
      if(b.stage)return
      let best:[number,number]|undefined,rate=0
      for(let k=0;k<56;k++)for(const d of [1,2]){
        const q=beside(s,k,d);if(q<0||b.g[q]===b.g[k])continue
        const g=[...b.g];[g[k],g[q]]=[g[q],g[k]]
        const value=burst(g,b.want,b.p)
        if(value>rate){rate=value;best=[k,q]}
      }
      if(best){if(b.sel>=0)field(s,b.sel);field(s,best[0]);field(s,best[1])}
    },
  }
  for(let t=1;t<=limit&&sim.state.status==='running';t++){
    if(!line.length&&--wait<=0){
      wait=Math.max(3,Math.round(thought[puzzle]*pace/2))
      const s=readState(sim.snapshot())
      if(s.phase===0)tap(s.spots[day?0:s.spots.length-1]?.x??480,s.spots[0]?.y??404)
      else if(s.phase===1&&s.ready&&skill){
        const mark=s.marks.find((m:State)=>m.k!=='lock')
        if(s.round!==round){round=s.round;words=[]}
        // Marks that a mechanic put on the board come first, like for a person.
        if(mark&&!['push','merge','blocks'].includes(puzzle)&&random()<.5)field(s,mark.n)
        else moves[puzzle](s,s.b)
        if(wait>0)wait=Math.max(3,Math.round(thought[puzzle]*pace))
      }
    }
    const pack=line.shift()??packFree(0,at[0],at[1])
    tape.push(pack)
    out.update=Math.max(out.update,sim.step(pack))
    for(const name of ['daily','share']){const value=sim.eventValue(name);if(value!==undefined&&value!==null)events[name]=value}
    if(look&&t%look===0){
      const frame=sim.frame()
      out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)
    }
  }
  const s=readState(sim.snapshot())
  return {...sim.state,...out,round:s.round,moves:s.moves,lives:s.lives,events,tape}
}

function slid(g:number[],d:number,chain:number){
  const out=Array(16).fill(0) as number[];let gain=0,moved=false
  const cell=(r:number,k:number)=>d===3?r*4+k:d===1?r*4+3-k:d===0?k*4+r:(3-k)*4+r
  for(let r=0;r<4;r++){
    let n=0,last=0
    for(let k=0;k<4;k++){
      const v=g[cell(r,k)];if(!v)continue
      if(last===v&&v<chain){out[cell(r,n-1)]=v+1;last=0;gain+=2**v;moved=true}
      else{out[cell(r,n)]=v;last=v;if(n!==k)moved=true;n++}
    }
  }
  return {out,gain,moved}
}
/** The direction that keeps the board open and the greatest things in one corner. */
function slideWell(g:number[],chain:number,depth:number){
  const weight=[16,15,14,13,9,10,11,12,8,7,6,5,1,2,3,4]
  const rate=(b:number[])=>b.reduce((n,v,k)=>n+2**v*weight[k]/4+(v?0:14),0)
  const look=(b:number[],left:number):number=>{
    let best=-1e9
    for(let d=0;d<4;d++){
      const {out,gain,moved}=slid(b,d,chain);if(!moved)continue
      let value=gain
      if(left>1){
        // The worst of a few places for the next new thing.
        const open=out.flatMap((v,k)=>v?[]:[k]).filter((_,k)=>k%3===0),list=open.map(k=>{const next=[...out];next[k]=1;return look(next,left-1)})
        value+=list.length?list.reduce((a,b)=>a+b,0)/list.length:rate(out)
      }else value+=rate(out)
      best=Math.max(best,value)
    }
    return best<-1e8?-1e5:best
  }
  let best=0,most=-1e18
  for(let d=0;d<4;d++){
    const {out,gain,moved}=slid(g,d,chain);if(!moved)continue
    const value=gain+(depth>1?look(out,depth-1):rate(out))
    if(value>most){most=value;best=d}
  }
  return best
}
function placeWell(g:number[],shape:number[],at:number){
  const next=[...g]
  for(let j=0;j<shape.length;j+=2){const k=at+shape[j]+shape[j+1]*8;if(next[k])return
    next[k]=1}
  const rowsFull=Array.from({length:8},(_,r)=>r).filter(r=>next.slice(r*8,r*8+8).every(Boolean)),colsFull=Array.from({length:8},(_,c)=>c).filter(c=>next.every((v,k)=>k%8!==c||v))
  for(const r of rowsFull)next.fill(0,r*8,r*8+8)
  for(const c of colsFull)for(let r=0;r<8;r++)next[r*8+c]=0
  // Smooth areas are worth more than single holes.
  let edges=0
  for(let k=0;k<64;k++){if(k%8<7&&!!next[k]!==!!next[k+1])edges++;if(k<56&&!!next[k]!==!!next[k+8])edges++}
  return (rowsFull.length+colsFull.length)*24-edges-next.filter(Boolean).length*.6
}
function burst(g:number[],want:State[],blast:number[]){
  const m=new Set<number>()
  for(let k=0;k<56;k++){
    if(k%8<6&&g[k]===g[k+1]&&g[k]===g[k+2])[k,k+1,k+2].forEach(q=>m.add(q))
    if(k<40&&g[k]===g[k+8]&&g[k]===g[k+16])[k,k+8,k+16].forEach(q=>m.add(q))
  }
  let value=0
  for(const k of m)value+=1+(want.some(q=>q.k===g[k]&&q.n>0)?5:0)+(blast[k]?12:0)
  return value
}

export type FairPuzzle={spec:PuzzleSpec;project:CreativeProject;tries:number;fair:boolean;win?:PuzzleResult}
/** Plays the whole puzzle. Adds time, moves or tries in small steps until it can be won. */
export function balancePuzzle(input:PuzzleSpec,most=5,budget=90_000,make=buildPuzzle):FairPuzzle{
  let spec=cleanPuzzle(input),project=make(spec),left=budget
  for(let tries=1;;tries++){
    // Without a clock the same moves count, however long somebody thinks.
    const run=flyPuzzle(project,{look:40,limit:Math.min(left,40_000),pace:spec.limit==='time'?1:.25})
    left-=run.tick
    if(run.status==='won'||tries>=most||left<=4000)return {spec,project,tries,fair:run.status==='won',win:run.status==='won'?run:undefined}
    const {time,moves}=spec.tune
    spec=spec.limit==='time'?{...spec,tune:{...spec.tune,time:Math.min(400,Math.round(time*1.35))}}:
      spec.limit==='moves'?{...spec,tune:{...spec.tune,moves:Math.min(400,Math.round(moves*1.2))}}:
      {...spec,rounds:Math.max(1,spec.rounds-2),tune:{...spec.tune,tries:Math.min(6,spec.tune.tries+1)}}
    project=make(spec)
  }
}
