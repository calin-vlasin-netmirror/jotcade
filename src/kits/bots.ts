import {createFree,packFree,type FreeSnapshot} from '../creative/free/game'
import type {CreativeProject} from '../creative/types'
import {kitOf,type KitId} from './index'
import type {Fields} from '../creative/free/language'

// Test players. They read the simulation state, then act through the same
// inputs a person has. Reaction delays keep them close to a decent player.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type State=any
export type Move={mask?:number;x?:number;y?:number}
type Bot=(s:State,tick:number,memory:Record<string,number>)=>Move
const L=1,R=2,U=4,D=8,A=16,tap=128

function state(rows:FreeSnapshot['rows']):State{
  const refs:Fields[]=rows.map(row=>Array.isArray(row)?[]:{}) as Fields[]
  rows.forEach((row,j)=>{for(const [key,value] of Object.entries(row))refs[j][key]=Array.isArray(value)?refs[value[0]]:value})
  return refs[0]
}
const closest=<T,>(list:T[],cost:(item:T)=>number)=>list.reduce<T|undefined>((best,item)=>best===undefined||cost(item)<cost(best)?item:best,undefined)
const bots:Record<KitId,Bot>={
  catch(s){
    const danger=s.items.find((o:State)=>o.k===2&&o.y>300&&o.y<486&&Math.abs(o.x-s.x)<100)
    if(danger)return {mask:danger.x>s.x&&s.x>90||s.x>870?L:R}
    const next=closest(s.items.filter((o:State)=>o.k<2&&o.y<470),(o:State)=>-o.y)as State
    return !next||Math.abs(next.x-s.x)<20?{}:{mask:next.x>s.x?R:L}
  },
  pop(s,tick,m){
    const k=s.spots.findIndex((p:State)=>(p.k===0||p.k===2)&&p.full-p.left>9)
    if(k<0||tick<(m.next??0))return {}
    m.next=tick+7
    return {mask:tap,x:s.spots[k].x,y:s.spots[k].y}
  },
  lanes(s,tick,m){
    const blocked=(l:number)=>s.items.some((o:State)=>o.k===2&&o.l===l&&o.p>.35&&o.p<.94)
    const gain=(l:number)=>s.items.filter((o:State)=>o.k!==2&&o.l===l&&o.p>.4&&o.p<.86).length
    const lane=[0,1,2].filter(l=>!blocked(l)).sort((a,b)=>gain(b)-gain(a)||Math.abs(a-s.lane)-Math.abs(b-s.lane))[0]
    if(lane===undefined||lane===s.lane||tick<(m.next??0))return {}
    m.next=tick+3
    return {mask:lane>s.lane?R:L}
  },
  glide(s,tick,m){
    const gate=closest(s.gates.filter((g:State)=>g.x>170),(g:State)=>g.x)as State
    const aim=(gate?.y??270)+22
    if(s.y<aim||s.v<-2||tick<(m.next??0))return {}
    m.next=tick+4
    return {mask:A}
  },
  bricks(s,tick){
    const ball=closest([...s.balls,...s.drops.map((d:State)=>({...d,vy:5}))].filter((b:State)=>b.vy>0),(b:State)=>-b.y)as State
    const x=ball?ball.x+Math.sin(tick/23)*50:480
    return Math.abs(x-s.x)<10?{}:{mask:x>s.x?R:L}
  },
  stack(s,tick,m){
    const top=s.tower[s.tower.length-1],speed=Math.min(18,12+s.floor*.2)
    const off=s.bx+s.dir*speed-top.x
    if(s.wait||Math.abs(off)>speed*.62||tick<(m.next??0))return {}
    m.next=tick+6
    return {mask:A}
  },
  swap(s,tick,m){
    if(s.mode!==0||s.move<0||tick<(m.next??0))return {}
    m.next=tick+9
    const at=(k:number)=>({mask:tap,x:235+k%8*70,y:127+Math.floor(k/8)*70})
    if(s.pick<0){m.side=0;return at(s.move)}
    // The state names one tile. Try the neighbour on the right, then below.
    const col=s.move%8,down=m.tried===tick-1||m.last===s.move&&m.phase===1
    m.phase=m.last===s.move?1-(m.phase??1):0
    m.last=s.move
    return at(down||col===7?s.move+8:s.move+1)
  },
  memory(s,tick,m){
    s.open.forEach((o:number,k:number)=>{if(o)m['c'+k]=s.cards[k]+1})
    if(s.found===0&&s.open.every((o:number)=>!o)&&m.cleared!==1){for(const k of Object.keys(m))if(k[0]==='c')delete m[k];m.cleared=1}
    if(s.found>0)m.cleared=0
    if(s.wait||tick<(m.next??0))return {}
    m.next=tick+11
    const closed=s.open.flatMap((o:number,k:number)=>o?[]:[k])as number[]
    const known=(k:number)=>m['c'+k]
    let k:number|undefined
    if(s.first>=0)k=closed.find(j=>known(j)===s.cards[s.first]+1)
    else k=closed.find(a=>known(a)&&closed.some(b=>b!==a&&known(b)===known(a)))
    k??=closed.find(j=>!known(j))??closed[0]
    if(k===undefined)return {}
    const cols=s.cards.length===12?4:s.cards.length===20?5:6,rows=s.cards.length/cols
    const w=cols===4?168:cols===5?142:126,h=cols===4?136:102
    return {mask:tap,x:480+(k%cols-(cols-1)/2)*w,y:306+(Math.floor(k/cols)-(rows-1)/2)*h}
  },
  snake(s){
    if(s.turns.length)return {}
    const head=s.body[0]
    const free=(x:number,y:number)=>x>=0&&y>=0&&x<24&&y<11&&!s.body.slice(0,-1).some((b:State)=>b.x===x&&b.y===y)
    const room=(x:number,y:number)=>{
      const seen=new Set([x+y*24]),list=[[x,y]]
      for(const [a,b] of list){
        if(list.length>s.body.length+8)break
        for(const [u,v] of [[a+1,b],[a-1,b],[a,b+1],[a,b-1]])if(free(u,v)&&!seen.has(u+v*24)){seen.add(u+v*24);list.push([u,v])}
      }
      return list.length
    }
    const goal=s.gold.left>40?s.gold:s.food
    const options=[[1,0,R],[-1,0,L],[0,1,D],[0,-1,U]].filter(([x,y])=>!(x===-s.dx&&y===-s.dy)&&free(head.x+x,head.y+y))
      .map(([x,y,mask])=>({mask,same:x===s.dx&&y===s.dy,room:Math.min(s.body.length+4,room(head.x+x,head.y+y)),
        far:Math.abs(goal.x-head.x-x)+Math.abs(goal.y-head.y-y)}))
    options.sort((a,b)=>b.room-a.room||a.far-b.far||Number(b.same)-Number(a.same))
    return options[0]&&!options[0].same?{mask:options[0].mask}:{}
  },
  quiz(s){
    const q=s.quiz[s.deck[s.n]]
    if(s.picked>=0||s.shown<75)return {}
    const k=s.order.indexOf(q.r)
    return {mask:tap,x:k%2?714:246,y:k<2?324:440}
  },
}
export type Result={status:string;score:number;tick:number;tape:number[];update:number;draw:number;commands:number}
/** Plays one round. `start` changes the deal, `idle` only begins the round. */
export function playKit(id:KitId,project:CreativeProject,{start=12,idle=false,check=true}={}):Result{
  const sim=createFree(project),memory:Record<string,number>={},tape:number[]=[]
  const out={update:0,draw:0,commands:0}
  const first=kitOf(id).begin.includes('pressA')?A:kitOf(id).begin.includes('pressLeft')?L:tap
  let last=0
  for(let t=1;t<9000&&sim.state.status==='running';t++){
    let move:Move={}
    if(t===start)move={mask:first}
    else if(t>start+1&&!idle)move=bots[id](state(sim.snapshot().rows),t,memory)
    // Every action is a fresh press, except held movement.
    const presses=(move.mask??0)&(tap|A)&&last&(tap|A)?0:move.mask??0
    last=presses
    const bits=packFree(presses,move.x??480,move.y??270)
    tape.push(bits)
    out.update=Math.max(out.update,sim.step(bits))
    if(check&&t%5===0){
      const frame=sim.frame()
      out.draw=Math.max(out.draw,sim.drawCost());out.commands=Math.max(out.commands,frame.commands.length)
    }
  }
  return {...sim.state,...out,tape}
}
