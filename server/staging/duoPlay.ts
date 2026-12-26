import {createFree,packFree,type FreeSnapshot} from '../../src/creative/free/game'
import {audioEvents} from '../../src/creative/free/audioEvents'
import {duelPlay} from './duel'
import {skirmish} from './skirmish'
import {createCreative,type CreativeSnapshot} from '../../src/creative/physics'
import {encode,validCreativeTape} from '../../src/creative/tape'
import type {CreativeProject} from '../../src/creative/types'
import type {DuoMode,DuoFrame,DuoResult} from '../../src/creative/duo/protocol'
import {customPlay,hasCustomDuo,type CustomRecord} from '../../src/creative/duo/custom'

export type DuoSnapshot={rounds:(FreeSnapshot|CreativeSnapshot)[];result?:DuoResult;battle?:import('../../src/creative/duo/skirmish').Battle;custom?:CustomRecord}
export function validControl(bits:unknown,fps:boolean):bits is number{
  return typeof bits==='number'&&Number.isInteger(bits)&&bits>=0&&bits<=0xffffff&&(!fps||validCreativeTape(encode(bits)))
}
function unpack(bits:number){
  const signed=(at:number,n:number)=>(bits<<(32-n-at))>>(32-n)
  return {forward:signed(0,3)/3,right:signed(3,3)/3,turn:signed(6,7)/2,look:signed(13,7)/2,
    fire:!!(bits&1<<20),jump:!!(bits&1<<21),use:!!(bits&1<<22),reload:!!(bits&1<<23)}
}
// Driver handles movement, jumping and use. Gunner handles aim, fire and reload.
export const crewInput=(a:number,b:number)=>(a&0x60003f)|(b&0x9fffc0)
// Existing projects can be shared with zero changes. Projects referencing
// i.partner or i.paired explicitly get independent gamepads instead.
const combine=(a:number,b:number)=>((a|b)&255)|(((b&128)?b:a)&0xffff00)
export function duoPlay(project:CreativeProject,mode:DuoMode,saved?:DuoSnapshot){
  if(mode==='custom'){
    const game=customPlay(project,saved?.rounds[0] as FreeSnapshot|undefined,saved?.custom,saved?.result)
    const run:Omit<typeof game,'snapshot'>&{snapshot:()=>DuoSnapshot}=game
    return run
  }
  if(mode==='skirmish')return skirmish(saved)
  if(mode==='duel')return duelPlay(project,unpack,saved)
  const versus=mode==='versus',format=project.format
  const paired=!!format&&!versus&&!hasCustomDuo(project)&&project.scripts.some(s=>/\bi\s*(?:\.\s*|\[\s*['"])(?:partner|paired)\b/.test(s.source))
  const idle=format?packFree(0):0
  const runs=Array.from({length:versus?2:1},(_,i)=>{
    if(format){
      const free=createFree(project,'',saved?.rounds[i] as FreeSnapshot|undefined,paired)
      const events=audioEvents(free)
      return {state:free.state,snapshot:free.snapshot,render:()=>free.frame(),audio:events.render,
        advance:(a:number,b:number)=>{free.step(versus||paired?a:combine(a,b),paired?b:undefined);events.capture()}}
    }
    const fps=createCreative(project,'',saved?.rounds[i] as CreativeSnapshot|undefined)
    return {state:fps.state,snapshot:fps.snapshot,render:()=>fps.state,audio:()=>({cue:''}),
      advance:(a:number,b:number)=>fps.step(unpack(versus?a:crewInput(a,b)))}
  })
  let result=saved?.result
  const step=(a:number,b:number)=>{
    if(result!==undefined)return
    runs[0].advance(a,b)
    const left=runs[0].state
    if(!versus){
      if(left.status!=='running')result=left.status
      return
    }
    runs[1].advance(b,a)
    const right=runs[1].state
    if(left.status!==right.status)result=left.status==='won'||right.status==='lost'?0:1
    else if(left.status!=='running')result=left.score===right.score?'draw':left.score>right.score?0:1
  }
  const render=(seat:number):DuoFrame=>{
    const active=runs[versus?seat:0]
    return {type:'frame',frame:active.render(),...active.audio(),scores:runs.map(r=>r.state.score),result}
  }
  return {paired,idle,step,render,get tick(){return runs[0].state.tick},get result(){return result},
    snapshot:():DuoSnapshot=>({rounds:runs.map(r=>r.snapshot()),result})}
}
