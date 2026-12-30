import {createFree,packFree,type FreeSnapshot} from '../free/game'
import {audioEvents} from '../free/audioEvents'
import {decode,encode,HZ} from '../tape'
import {dayNumber,packDay,usesToday,usesTyping} from '../free/typing'
import type {CreativeProject} from '../types'
import type {DuoFrame,DuoMode,DuoResult} from './protocol'

// Rooms for two to four players. The room server runs the game and every screen
// runs it too, so only the keys travel. In a party all play in one world: the
// server collects the keys of each tick and hands them out. Rivals each play
// their own run at once, and the server plays their keys again to keep score.
export const mostSeats=4
export type GroupMode='party'|'rivals'
export const isGroup=(mode:DuoMode|undefined):mode is GroupMode=>mode==='party'||mode==='rivals'
/** Rivals have this many ticks. Then the most points win. */
export const rivalTicks=10*60*HZ
export const batchTicks=4
export type RivalState='running'|'won'|'lost'|'away'
export type Begin={type:'begin';mode:GroupMode;seat:number;crew:number;snapshot:FreeSnapshot;project?:CreativeProject}
export type Steps={type:'steps';at:number;all:number[][];hash?:number}
export type Resync={type:'state';snapshot:FreeSnapshot}
export type Scores={type:'scores';scores:number[];states:RivalState[];left:number}
export type Over={type:'over';result:DuoResult;scores:number[];states?:RivalState[]}
export type GroupMessage=Begin|Steps|Resync|Scores|Over

/** A short print of a state. Two screens that agree have the same one. */
export function printOf(snapshot:FreeSnapshot){
  const text=JSON.stringify(snapshot)
  let h=2166136261
  for(let k=0;k<text.length;k++)h=Math.imul(h^text.charCodeAt(k),16777619)
  return h>>>0
}
export const groupGame=(project:CreativeProject,crew:number,snapshot?:FreeSnapshot)=>createFree(project,'',snapshot,false,false,undefined,crew,true)

/** The game on one screen. `press` takes the keys, `advance` the time that has passed, `frame` is the picture. */
export function groupScreen(begin:Begin,project:CreativeProject,send:(data:string)=>void){
  const party=begin.mode==='party',source=begin.project??project,crew=party?begin.crew:0,looksOn=begin.seat>=begin.crew
  let game=groupGame(source,crew,begin.snapshot),audio=audioEvents(game)
  let queue:number[][]=[],clock=0,asked=0,over=false
  const prints=new Map<number,number>()
  let held=packFree(0),box=''
  const typing=usesTyping(source),dated=usesToday(source)
  const pressed:number[]=[]
  function sync(){
    if(asked)return
    asked=3*HZ;send('sync')
  }
  function step(all?:number[]){
    if(all)game.step(0,undefined,all)
    else{
      const next=pressed.shift(),letter=typing&&next!==undefined&&(next&255)===15
      if(next!==undefined&&!letter)held=next
      // The first word of a daily puzzle says which day it is.
      const bits=dated&&!game.state.tick?packDay(dayNumber()):letter?next:held
      game.step(bits)
      box+=encode(bits)
    }
    audio.capture()
    const {tick}=game.state,wanted=prints.get(tick)
    if(wanted===undefined)return
    prints.delete(tick)
    if(printOf(game.snapshot())!==wanted)sync()
  }
  const flush=()=>{if(box){send('r'+box);box=''}}
  return {
    looksOn,
    get tick(){return game.state.tick},
    get status(){return game.state.status},
    get waiting(){return queue.length},
    press(bits:number){
      if(looksOn)return
      if(party)send(String(bits))
      else if(pressed.length<(typing?12:3))pressed.push(bits)
      else pressed[pressed.length-1]=bits
    },
    receive(m:Steps|Resync|Over){
      if(m.type==='over'){over=true;return}
      if(m.type==='state'){
        const behind=m.snapshot.tick-game.state.tick
        queue=behind>=0?queue.slice(behind):[]
        game=groupGame(source,crew,m.snapshot);audio=audioEvents(game);asked=0;prints.clear()
        return
      }
      const next=game.state.tick+queue.length,skip=next-m.at
      if(skip<0)return sync()
      if(skip<m.all.length)queue.push(...m.all.slice(skip))
      if(m.hash!==undefined&&m.at+m.all.length>game.state.tick)prints.set(m.at+m.all.length,m.hash)
    },
    /** Plays what is due after `ms` more milliseconds. Returns how many ticks that were. */
    advance(ms:number){
      let n=0
      clock+=Math.min(ms,250)*HZ/1000
      if(asked)asked=Math.max(0,asked-ms*HZ/1000)
      if(party){
        // A screen that was away or slow catches up quickly, and one that is a little late plays a bit faster.
        if(queue.length>20||over)clock=Math.max(clock,Math.min(queue.length,40))
        else if(queue.length>5)clock+=.15
        while(clock>=1&&queue.length&&game.state.status==='running'){clock--;n++;step(queue.shift()!)}
        if(!queue.length)clock=Math.min(clock,1)
        return n
      }
      if(over||looksOn){clock=0;return 0}
      while(clock>=1&&n<5){
        clock--
        if(game.state.status!=='running')break
        n++;step()
        if(box.length>=batchTicks*4)flush()
      }
      if(game.state.status!=='running')flush()
      if(n===5)clock=0
      return n
    },
    frame():DuoFrame{
      return {type:'frame',frame:game.frame(party?looksOn?1:begin.seat+1:undefined),...audio.render(),scores:[game.state.score]}
    },
    print:()=>printOf(game.snapshot()),
  }
}
/** The keys in one message of a rival. */
export const readBatch=(data:string)=>/^r(?:[\w-]{4}){1,40}$/.test(data)?Array.from({length:(data.length-1)/4},(_,k)=>decode(data,1+k*4)):undefined
