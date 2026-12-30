import {absent,packFree,type FreeSnapshot} from '../../src/creative/free/game'
import {groupGame,printOf,readBatch,rivalTicks,type Begin,type GroupMessage,type GroupMode,type RivalState} from '../../src/creative/duo/group'
import {HZ} from '../../src/creative/tape'
import type {CreativeProject} from '../../src/creative/types'
import type {DuoResult} from '../../src/creative/duo/protocol'
import {buildParty} from '../../src/bases/party'

export type GroupSave={crew:number;clock:number;runs:FreeSnapshot[];states?:('running'|'won'|'lost')[];project?:CreativeProject;first?:number;result?:DuoResult}
export type Group=ReturnType<typeof partyGroup>|ReturnType<typeof rivalGroup>
/** Rivals who are silent for this long no longer keep the others waiting. */
const patience=45*HZ,checkEvery=90

/** One world for everybody. Whoever is not there sleeps until they are back. */
function partyGroup(project:CreativeProject,crew:number,saved?:GroupSave){
  const own=saved?.project??buildParty(project,crew)
  if(!own)throw Error('This game is for one player')
  const game=groupGame(own,crew,saved?.runs[0]),held=Array<number>(crew).fill(packFree(0)),pressed=held.map(()=>[] as number[])
  let first=saved?.first,result=saved?.result,batch:number[][]=[]
  return {crew,
    get result(){return result},get tick(){return game.state.tick},
    begin:(seat:number):Begin=>({type:'begin',mode:'party',seat,crew,snapshot:game.snapshot(),project:own}),
    state:()=>({type:'state' as const,snapshot:game.snapshot()}),
    scores:()=>[game.state.score],states:()=>undefined as RivalState[]|undefined,
    back(seat:number){held[seat]=packFree(0);pressed[seat]=[]},
    receive(seat:number,data:string){
      if(!/^\d{1,8}$/.test(data)||Number(data)>0xffffff)return false
      if(pressed[seat].length<3)pressed[seat].push(Number(data))
      else pressed[seat][2]=Number(data)
      return true
    },
    /** One tick. Returns what everybody has to know. */
    advance(online:boolean[]):GroupMessage[]{
      if(result!==undefined)return []
      const all=held.map((bits,k)=>online[k]?held[k]=pressed[k].shift()??bits:absent)
      game.step(0,undefined,all);batch.push(all)
      const {tick,status}=game.state,champion=game.eventValue('champion'),line=game.eventValue('first')
      if(typeof champion==='number')first=champion
      else if(first===undefined&&typeof line==='number')first=line
      if(status!=='running')result=first!==undefined&&first>=0&&first<crew?first as DuoResult:status
      const check=tick%checkEvery===0
      if(batch.length<2&&!check&&result===undefined)return []
      const steps={type:'steps' as const,at:tick-batch.length,all:batch,...(check?{hash:printOf(game.snapshot())}:{})}
      batch=[]
      return [steps]
    },
    /** The keys that nobody has heard of yet, before a pause. */
    rest():GroupMessage[]{
      if(!batch.length)return []
      const steps={type:'steps' as const,at:game.state.tick-batch.length,all:batch}
      batch=[]
      return [steps]
    },
    save:():GroupSave=>({crew,clock:game.state.tick,runs:[game.snapshot()],project:own,first,result}),
  }
}

/** Everybody plays the same game alone. The first to win, or the most points. */
function rivalGroup(project:CreativeProject,crew:number,saved?:GroupSave){
  const runs=Array.from({length:crew},(_,k)=>{
    const game=groupGame(project,0,saved?.runs[k])
    if(saved?.states)game.state.status=saved.states[k]
    return {game,queue:[] as number[],quiet:0}
  })
  let clock=saved?.clock??0,result=saved?.result,online=Array<boolean>(crew).fill(true)
  const states=():RivalState[]=>runs.map(({game,quiet},k)=>game.state.status==='running'&&(!online[k]||quiet>patience)?'away':game.state.status)
  const scores=()=>runs.map(({game})=>game.state.score)
  /** The most points, and with equal points whoever lasted longer. */
  function best(seats=runs.map((_,k)=>k)):DuoResult{
    const [first,second]=seats.map(k=>({k,...runs[k].game.state})).sort((a,b)=>b.score-a.score||b.tick-a.tick)
    return second&&second.score===first.score&&second.tick===first.tick?'draw':first.k as DuoResult
  }
  function judge():DuoResult|undefined{
    const won=runs.map(({game},k)=>({k,game})).filter(({game})=>game.state.status==='won').sort((a,b)=>a.game.state.tick-b.game.state.tick)
    if(won.length)return won.length>1&&won[0].game.state.tick===won[1].game.state.tick?best(won.filter(run=>run.game.state.tick===won[0].game.state.tick).map(run=>run.k)):won[0].k as DuoResult
    if(clock>=rivalTicks)return best()
    const open=runs.filter(({game,quiet})=>game.state.status==='running'&&quiet<=patience)
    if(!open.length)return best()
    // The last one who still plays has won once nobody has more points.
    const last=open[0]?.game.state
    if(open.length===1&&runs.every(({game:{state}})=>state.score<=last.score&&state.tick<=last.tick))return runs.indexOf(open[0]) as DuoResult
  }
  return {crew,
    get result(){return result},get tick(){return clock},
    begin(seat:number):Begin{
      const run=runs[seat]
      if(run){run.queue=[];run.quiet=0}
      return {type:'begin',mode:'rivals',seat,crew,snapshot:(run??runs[0]).game.snapshot()}
    },
    state:()=>undefined,scores,states,
    back(seat:number){runs[seat].queue=[]},
    receive(seat:number,data:string){
      const keys=readBatch(data),{queue}=runs[seat]
      if(!keys||queue.length+keys.length>20*HZ)return false
      queue.push(...keys)
      return true
    },
    advance(here:boolean[]):GroupMessage[]{
      if(result!==undefined)return []
      online=here;clock++
      for(const run of runs){
        run.quiet++
        // Nobody plays faster than the clock, apart from a short delay on the way.
        for(let n=0;n<6&&run.queue.length&&run.game.state.status==='running'&&run.game.state.tick<clock+HZ;n++){run.game.step(run.queue.shift());run.quiet=0}
      }
      result=judge()
      return result!==undefined||clock%10===0?[{type:'scores',scores:scores(),states:states(),left:Math.ceil((rivalTicks-clock)/HZ)}]:[]
    },
    rest:():GroupMessage[]=>[],
    save:():GroupSave=>({crew,clock,runs:runs.map(({game})=>game.snapshot()),states:runs.map(({game})=>game.state.status),result}),
  }
}
/** Tries the shared world of a game for a few seconds, so that a room never opens for one that cannot be shared. */
export function partyRuns(project:CreativeProject){
  try{
    for(const crew of [2,4]){
      const own=buildParty(project,crew)
      if(!own)return false
      const game=groupGame(own,crew),keys=[2,18,16,64,1,33,32,8,0,130]
      for(let n=0;n<100&&game.state.status==='running';n++){
        game.step(0,undefined,Array.from({length:crew},(_,k)=>k===3&&n>50?absent:packFree(keys[(Math.floor(n/8)+k*3)%keys.length],200+n*5,300)))
        if(n%25===0)for(let seat=1;seat<=crew;seat++)game.frame(seat)
      }
      game.snapshot()
    }
    return true
  }catch{return false}
}
export const openGroup=(project:CreativeProject,mode:GroupMode,crew:number,saved?:GroupSave):Group=>
  mode==='party'?partyGroup(project,saved?.crew??crew,saved):rivalGroup(project,saved?.crew??crew,saved)
