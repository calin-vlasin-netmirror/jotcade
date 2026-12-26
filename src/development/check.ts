import {createFree,packFree} from '../creative/free/game'
import {customPlay} from '../creative/duo/custom'
import type {CreativeProject} from '../creative/types'
import {parseTest,numeric,visible,duoNumeric} from './testSyntax'
export {parseTest} from './testSyntax'
export type Verdict={ok:boolean;evidence:string}
const subject=(c:{op:string})=>!['clear','gradient','sky','camera','backdrop'].includes(c.op)
const compare=(actual:number,op:string,n:number)=>op==='>='?actual>=n:op==='<='?actual<=n:op==='<'?actual<n:op==='>'?actual>n:actual===n

export function runCheck(program:CreativeProject,expression:string):Verdict{
  const {sequence,test,duo}=parseTest(expression)
  if(duo){
    const game=customPlay(program)
    for(const {mask,partner,ticks} of sequence){
      for(let t=0;t<ticks&&game.result===undefined;t++)game.step(packFree(mask),packFree(partner!))
    }
    const {scores,result}=game.render(0)
    const outcome=result===0?'winner1':result===1?'winner2':result==='draw'?'tie':result==='won'?'win':result==='lost'?'lose':'running'
    const evidence='Tick '+game.tick+' · '+outcome+' · '+(scores.length===2?'P1 '+scores[0]+' · P2 '+scores[1]:'Team '+scores[0])
    if(test==='draw')return {ok:[0,1].every(seat=>{
      const frame=game.render(seat).frame
      return 'commands' in frame&&frame.commands.some(subject)
    }),evidence}
    const match=duoNumeric.exec(test)
    if(!match)return {ok:outcome===test,evidence}
    return {ok:scores.length===2&&compare(scores[match[1]==='p1'?0:1],match[2],Number(match[3])),evidence}
  }
  const game=createFree(program)
  game.frame()
  for(const {mask,ticks} of sequence){
    for(let t=0;t<ticks&&game.state.status==='running';t++){
      game.step(packFree(mask))
      if(game.state.tick%15===0)game.frame()
    }
  }
  const frame=game.frame()
  const evidence='Tick '+frame.tick+' · '+frame.status+' · score '+frame.score
  if(test==='draw'){
    const count=frame.commands.filter(subject).length
    return {ok:count>0,evidence:evidence+' · '+count+' foreground draw calls'}
  }
  if(['win','lose','running'].includes(test))return {ok:frame.status===({win:'won',lose:'lost',running:'running'} as Record<string,string>)[test],evidence}
  const match=visible.exec(test)
  if(match){
    const key=match[1].toLowerCase()
    const found=frame.commands.filter(c=>c.op===key||c.args.some(a=>typeof a==='string'&&a.toLowerCase()===key&&(key.startsWith('#')||['sprite','model'].includes(c.op)&&a===c.args[0]))).length
    return {ok:found>0,evidence:evidence+' · '+found+' matching draw calls'}
  }
  const [,name,op,number]=numeric.exec(test)!
  const {rows,hasWorld}=game.snapshot()
  const root=rows[0] as Record<string,unknown>
  const data=hasWorld&&Array.isArray(root.game)?rows[root.game[0]] as Record<string,unknown>:root
  const actual=name==='score'?frame.score:name==='stage'?game.currentStage():data[name.slice(6)]
  if(typeof actual!=='number'){
    const fields=Object.keys(data).filter(k=>/^[a-zA-Z_]\w{0,19}$/.test(k)&&typeof data[k]==='number').slice(0,4)
    return {ok:false,evidence:evidence+' · '+name+' = missing number'+
      (fields.length?'. Numeric fields include '+fields.map(k=>'state.'+k).join(', '):'. No numeric state fields detected')}
  }
  const n=Number(number)
  return {ok:compare(actual,op,n),evidence:evidence+' · '+name+' = '+actual}
}
export function checkAll(program:CreativeProject,tests:string[]){
  return tests.map(test=>{
    try{return runCheck(program,test)}
    catch(e){return {ok:false,evidence:e instanceof Error?e.message.slice(0,180):'Simulation stopped'}}
  })
}
