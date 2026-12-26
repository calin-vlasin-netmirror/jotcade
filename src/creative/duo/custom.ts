import {audioEvents} from '../free/audioEvents'
import {tokenizer} from 'acorn'
import type {CreativeProject} from '../types'
import {usedMechanics} from '../free/mechanics'
import {createFree,packFree,type FreeSnapshot} from '../free/game'
import {decode,encode,MAX_TICKS} from '../tape'
import type {DuoFrame,DuoResult} from './protocol'

// Reuse the runtime scanner so documentation, comments and strings never
// turn on seven-day storage. Hosts still have to choose this option.
export function supportsSharedWorld(project:CreativeProject){
  return !!project.format&&usedMechanics(project.scripts.map(s=>s.source).join('\n')).includes('persistent')
}

// Opt in explicitly. Comments, ordinary strings and old i.paired games must
// not switch the default multiplayer experience for a published release.
export function hasCustomDuo(project:CreativeProject){
  return !!project.format&&project.scripts.some(({source})=>{
    if(!source.includes('customDuo'))return false
    const stream=tokenizer(source,{ecmaVersion:2022})
    let wasInput=false,field=''
    for(const t of stream){
      const kind=t.type.label
      const value=source.slice(t.start,t.end)
      if(field==='.'&&kind==='name'&&value==='customDuo'||field==='['&&kind==='string'&&value.slice(1,-1)==='customDuo')return true
      field=wasInput?kind:''
      wasInput=kind==='name'&&value==='i'
    }
    return false
  })
}

export type CustomRecord={
  scores?:[number,number]
  status:'running'|'won'|'lost'
  tape:string
}

// Run once on the server. Only update() can decide scores and outcomes.
// The same deterministic simulation can replay a finished match locally.
export function customPlay(project:CreativeProject,snapshot?:FreeSnapshot,record?:CustomRecord,previous?:DuoResult){
  if(!hasCustomDuo(project))throw Error('Add i.customDuo to a 2D or 3D script first.')
  const game=createFree(project,'',snapshot,true,true)
  if(record)game.state.status=record.status
  let scores=record?.scores?.slice() as [number,number]|undefined,tape=record?.tape??'',result=previous
  const audio=audioEvents(game)
  function step(a:number,b:number){
    if(result!==undefined)return
    game.step(a,b)
    audio.capture()
    tape+=encode(a)+encode(b)
    for(const seat of [0,1] as const){
      const points=game.eventValue(seat===0?'duoP1':'duoP2')
      if(typeof points==='number'&&Number.isFinite(points)){
        scores??=[0,0]
        scores[seat]=Math.max(0,Math.min(999999999,Math.floor(points)))
      }
    }
    const winner=game.eventValue('duoWinner')
    if(winner===0||winner===1||winner===2)result=winner===0?'draw':winner===1?0:1
    else if(game.state.status!=='running')result=game.state.status
  }
  function render(seat:number):DuoFrame{
    return {type:'frame',frame:game.frame(seat+1),...audio.render(),scores:scores?[...scores]:[game.state.score],result}
  }
  return {paired:true,idle:packFree(0),render,step,
    get tick(){return game.state.tick},get result(){return result},
    snapshot:()=>({rounds:[game.snapshot()],result,custom:{tape,status:game.state.status,scores:scores&&[...scores] as [number,number]}})}
}

// Advance at most one tick per call. The UI never accepts uploaded replays
// or sends a replay score back to the server.
export function customReplay(project:CreativeProject,tape:string){
  if(!tape.length||tape.length%8||tape.length>MAX_TICKS*8||!/^[\w-]+$/.test(tape))throw Error('Invalid replay')
  const game=customPlay(project)
  return {length:tape.length/8,
    next(seat:number){
      const offset=game.tick*8
      if(offset>=tape.length||game.result!==undefined)throw Error('Replay ended')
      game.step(decode(tape,offset),decode(tape,offset+4))
      return game.render(seat)
    }}
}

// Solo validation cannot exercise the partner branch or P2's camera.
export function testCustomDuo(project:CreativeProject){
  if(!hasCustomDuo(project))return
  try{
    const game=customPlay(project)
    const render=()=>{
      for(const seat of [0,1]){
        if(JSON.stringify(game.render(seat)).length>96*1024)throw Error('Reduce the size of the multiplayer frame.')
      }
    }
    render()
    for(const [a,b] of [[0,0],[2,1],[16,32],[128,128],[4,8],[32,16],[64,64],[0,0]]){
      game.step(packFree(a,280,180),packFree(b,680,360))
      if(a===2||a===128)render()
      if(game.result!==undefined)break
    }
    render()
    game.snapshot()
  }catch(e){throw Error('Custom multiplayer: '+(e as Error).message)}
}
